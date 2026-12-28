import MarksList from './MarksList';
import Outline from './Outline';
import { FindBar } from './FindBar';
import PasteBar from './PasteBar';
import { TextBoxPlacer } from './TextBox';
import { blocksAt, keepPlaces, placeBetween, putAt, step } from '../between';
import { Player, useRecStart } from './RecPanel';
import { takeDraft, type Recording } from '../recorder';
import { setNoteTranscripts } from '../wordcheck';
import { engine as sttEngine, getAuto as sttAuto, modelReady, transcribeLater, type Segment } from '../transcribe';
import { addFile, getFile } from '../files';
import { openMarks } from '../marks';
import RichText from './RichText';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
const DeckView = lazy(() => import('./Deck').then((m) => ({ default: m.DeckView })));
const MathPanel = lazy(() => import('./MathPanel'));
import { canSpeak, speak } from '../speak';
import { undoGroupNow } from '../undogroup';
import { closeVersion, compactInk, convertFormat, flushVersions, openNote, db, firstLine, hasInk, newInkBlock, normInk, noteText, purgeNotes, saveNote, uid, type Block, type ChecklistBlock, type InkBlock as InkBlockT, type Note, type PageItem } from '../db';
import { scrollerOf } from '../scroll';
import { releaseZoomGate, zoomGate, clampZoom, getZoomPrefs } from '../zoom';
import type { Stroke } from '../ink';
import { ArrowDown, ArrowDownToLine, ArrowUp, Volume2, Network, Plus, Sparkles, MessageCircleQuestion, Search, ListTree, SpellCheck, AudioLines, FileAudio, Calculator, MoreVertical, Code2, Globe, Link2, ListChecks, PenLine, Sheet, Type, History as HistoryIcon, FolderInput, ArrowLeft, Home, FileDown, ImageDown, Lock, LockOpen, Palette, Pin, Star, Share2, ShieldCheck, ShieldOff, Trash2, X, Tag, Bell, ScrollText } from 'lucide-react';
const MindMap = lazy(() => import('./MindMap'));
import { gemmaAvailable } from '../gemma';
// PDF / image export is loaded only when the user exports (it is large).
const exp = () => import('../exporter');
import { useSecure } from '../secure';
import { COLORS } from './colors';
import InkBlock, { runSPenAction } from './InkBlock';
import { toolKey } from '../shortcuts';
import { currentCase, currentTool, getTools, onSPen, selectTool, shiftItems, shiftStrokes, spenSwitch, toolOfKind } from '../ink';
import { getGestures, type GestureAction } from '../gestures';
import InkToolbar from './InkToolbar';
import Ruler from './Ruler';
import { LinkChip, Tabs } from './LinkChip';
import { CodeEditor, TableEditor } from './Blocks';
import WebSnapshot, { snapshotPage } from './WebSnapshot';
import { isVideo, linkClipboard, normalizeUrl } from '../links';
import { hwAvailable } from '../textrec';
import { hwSig, queueHw, recognizeNote, setOpenNote } from '../hwindex';
import { MoveSheet } from './Folders';
import History from './History';
import { InsertPageSheet, PageGrid, PageScroller, PageSidebar, useCurrentPage } from './PageNav';
import { ask, confirmAsk, notify, toast, toastUndo } from '../dialogs';
import { getNoteHomeOn } from '../access';
import { sanitizeHtml } from '../textfmt';
import { onBackKey } from '../backkey';
import { $t, locale } from '../i18n';
import { TextIn, TextArea } from './TextField';
import { getOrgs } from '../orgs';
import { textOn } from '../contrast';

/** One page as it was; entries with the same group are undone together (e.g. "Cancella tutto" on many pages). */
type UndoEntry = { blockId: string; pageId: string; strokes: Stroke[]; items?: PageItem[]; group?: string };

export interface EditorPaneProps {
  /** 'side' = second note shown beside the main one (no tool bar of its own). */
  pane?: 'main' | 'side';
  tabs?: string[];
  onTab?: (id: string) => void;
  onCloseTab?: (id: string) => void;
  onSplit?: (id: string) => void;
  /** Straight to the main screen (the «Home» button beside the back arrow). */
  onHome?: () => void;
}


/** On Android the S Pen also produces touch events: those are the pen, not fingers. */
const isStylus = (t: Touch) => (t as Touch & { touchType?: string }).touchType === 'stylus';
/** When the pen last touched the page (any pane): the hand resting while writing must not move the page.
 * Hovering does not count: the pen is held just above the screen while the other hand pinches or taps. */
let lastPenAt = -1e9;
/** When and where each touch on the screen started, to tell a resting hand from the fingers of a gesture. */
const touchStarts = new Map<number, { t: number; x: number; y: number }>();
if (typeof window !== 'undefined') {
  const mark = (e: PointerEvent) => { if (e.pointerType === 'pen' && (e.type !== 'pointermove' || e.buttons)) lastPenAt = performance.now(); };
  addEventListener('pointerdown', mark, true); addEventListener('pointermove', mark, true);
  addEventListener('touchstart', (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) touchStarts.set(t.identifier, { t: performance.now(), x: t.clientX, y: t.clientY }); }, { capture: true, passive: true });
  const gone = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) touchStarts.delete(t.identifier); };
  addEventListener('touchend', gone, { capture: true, passive: true }); addEventListener('touchcancel', gone, { capture: true, passive: true });
}
/**
 * The fingers of a gesture among the touches on the screen: not the pen, not a large contact (palm, wrist),
 * and not a contact that was already resting, still, well before the last finger came down.
 */
const gestureFingers = (list: TouchList): Touch[] => {
  const all = Array.from(list).filter((t) => !isStylus(t) && Math.max(t.radiusX || 0, t.radiusY || 0) <= 22);
  if (all.length < 2) return all;
  const t0 = (t: Touch) => touchStarts.get(t.identifier)?.t ?? 0;
  const newest = Math.max(...all.map(t0));
  return all.filter((t) => {
    const s = touchStarts.get(t.identifier);
    return !s || newest - s.t < 500 || Math.hypot(t.clientX - s.x, t.clientY - s.y) > 14;
  });
};

/** Where each open note was left (zoom and scroll), so going back to its tab shows the same place at once. */
const placeOf = new Map<string, { zoom: number; top: number; left: number }>();

export default function Editor({ id, onBack, pane = 'main', tabs = [], onTab, onCloseTab, onSplit, onHome }: { id: string; onBack: () => void } & EditorPaneProps) {
  const side = pane === 'side';
  const [note, setNote] = useState<Note | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [calc, setCalc] = useState(false);
  // "Cerca nella nota": from the menu or Ctrl+F (Cmd+F) in the note shown on the left / alone.
  const [find, setFind] = useState(false);
  useEffect(() => {
    if (pane === 'side') return;
    const f = (e: KeyboardEvent) => {
      // P, G, L, E pick the tool on a handwritten page (Impostazioni → Funzioni → Scorciatoie da tastiera).
      if (document.querySelector('.ink-sheet') && toolKey(e)) { e.preventDefault(); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'f') { e.preventDefault(); setFind(true); return; }
      // Ctrl+Z / Ctrl+Y (Ctrl+Maiusc+Z) on the PC: undo and redo the handwriting. In a text field the
      // keys keep undoing the typing, as usual.
      if (k !== 'z' && k !== 'y') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      gestureRun.current(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [pane]);
  const [panel, setPanel] = useState<'none' | 'menu' | 'color' | 'tags' | 'secure' | 'export' | 'move' | 'history' | 'marks' | 'outline'>('none');
  const [exporting, setExporting] = useState('');
  // 1.9.08: the Android back key closes the panel under the top bar (Condividi, Colore, Etichette, Indice…)
  // instead of leaving the note with the panel still open.
  useEffect(() => { if (panel === 'none') return; return onBackKey(() => { setPanel('none'); return true; }); }, [panel]);
  const sec = useSecure();
  const [inkId, setInkId] = useState<string | undefined>();
  const curPageInfo = useCurrentPage(inkId);
  const [player, setPlayer] = useState(false);
  const recoveredRef = useRef(false);
  useRecStart(side ? '' : id); // the tool bar (and its microphone) belongs to the main pane
  // While the audio plays, the page follows the writing.
  useEffect(() => {
    const f = (e: Event) => {
      const el = mainRef.current; if (!el) return;
      const sc = scrollerOf(el), dy = (e as CustomEvent<{ dy: number }>).detail.dy;
      if (sc) sc.scrollBy({ top: dy, behavior: 'smooth' }); else window.scrollBy({ top: dy, behavior: 'smooth' });
    };
    addEventListener('rec-follow', f);
    return () => removeEventListener('rec-follow', f);
  }, []);
  // Text of a recording arriving from the transcriber: it goes into this note if it is open.
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ noteId: string; recId: string; segs: Segment[]; handled: boolean; done: boolean }>).detail;
      if (d.noteId !== id) return;
      d.handled = true;
      // The precise text replaces the live one as it arrives; the rest of the live text stays until then.
      const merged = (r: { transcript?: Segment[]; liveText?: boolean }) => {
        if (!r.liveText || d.done) return d.segs;
        const upTo = d.segs.length ? d.segs[d.segs.length - 1].t1 : 0;
        return [...d.segs, ...(r.transcript ?? []).filter((x) => x.t0 >= upTo)];
      };
      update((n) => ({ blocks: n.blocks.map((b) => (b.type !== 'ink' || !b.audio?.some((r) => r.id === d.recId) ? b : { ...b, audio: b.audio.map((r) => (r.id === d.recId ? { ...r, transcript: merged(r), liveText: r.liveText && !d.done } : r)) })) }));
    };
    addEventListener('transcript', f);
    return () => removeEventListener('transcript', f);
  }, [id]);
  // A recording that has just ended (from the bar or from the notification) goes into this note.
  const savedRef = useRef<(r: Recording) => void>(() => {});
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ noteId: string; r: Recording; handled: boolean }>).detail;
      if (d.noteId !== id) return;
      d.handled = true;
      savedRef.current(d.r);
    };
    addEventListener('rec-saved', f);
    return () => removeEventListener('rec-saved', f);
  }, [id]);
  const [activeInk, setActiveInk] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoEntry[]>([]);
  const [redo, setRedo] = useState<UndoEntry[]>([]);
  const pending = useRef<Note | null>(null);
  const undoRef = useRef<() => void>(() => {});
  const timer = useRef<number>();
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const freeScrollRef = useRef(getGestures().freeScroll);
  zoomRef.current = zoom;
  const mainRef = useRef<HTMLElement>(null);
  const [sidebar, setSidebar] = useState(() => { try { return localStorage.getItem('pageSidebar') === '1'; } catch { return false; } });
  // 1.9.07: the page list opens on the side away from the pen case, so the case never covers the thumbnails.
  const [sideFlip, setSideFlip] = useState(false);
  useEffect(() => {
    if (!sidebar) return;
    const t = setTimeout(() => {
      const r = document.querySelector('.pencase')?.getBoundingClientRect();
      const lefty = document.documentElement.classList.contains('lefty');
      setSideFlip(!!r && r.width > 0 && (lefty ? r.right > innerWidth - 220 : r.left < 220));
    }, 0);
    return () => clearTimeout(t);
  }, [sidebar]);
  const toggleSidebar = () => setSidebar((v) => { try { localStorage.setItem('pageSidebar', v ? '0' : '1'); } catch { /* ignore */ } return !v; });

  const restored = useRef(false);
  // Where the note is now (kept while scrolling and zooming), for when its tab is opened again.
  useEffect(() => {
    let raf = 0;
    const save = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      if (!restored.current) return; // not yet back at the remembered place
      const pages = document.querySelector<HTMLElement>(`[data-note="${id}"] .ink-pages`);
      if (!pages) return;
      const sc = scrollerOf(pages);
      placeOf.set(id, { zoom: zoomRef.current, top: sc && sc !== document.scrollingElement ? sc.scrollTop : scrollY, left: pages.scrollLeft });
    }); };
    addEventListener('scroll', save, { capture: true, passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener('scroll', save, { capture: true }); };
  }, [id]);
  // Coming back: the same zoom and place, once the pages are laid out.
  useEffect(() => {
    if (!note || restored.current) return;
    restored.current = true;
    const pl = placeOf.get(id);
    if (!pl) return;
    if (pl.zoom !== 1) { zoomRef.current = pl.zoom; setZoom(pl.zoom); }
    let n = 0;
    const go = () => {
      const pages = document.querySelector<HTMLElement>(`[data-note="${id}"] .ink-pages`);
      if (!pages) { if (n++ < 20) requestAnimationFrame(go); return; }
      const sc = scrollerOf(pages);
      if (sc && sc !== document.scrollingElement) sc.scrollTop = pl.top; else window.scrollTo(0, pl.top);
      pages.scrollLeft = pl.left;
      // The pages may still be growing (PDF pages measured): try again until the place is reached.
      const now = sc && sc !== document.scrollingElement ? sc.scrollTop : scrollY;
      if (Math.abs(now - pl.top) > 2 && n++ < 20) requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  }, [note]);

  useEffect(() => {
    db.notes.get(id).then(async (n) => {
      if (!n) return setNote(null);
      try { setNote(compactInk(await openNote(n))); } catch { onBack(); } // encrypted and the folder is locked
    });
  }, [id]);

  // Another screen changed this note (for example a back-link was added): reload it.
  useEffect(() => {
    const f = (e: Event) => {
      if ((e as CustomEvent).detail !== id || pending.current) return;
      // 1.9.07: checked again when the note has been read: something typed meanwhile (the title…) is not lost.
      db.notes.get(id).then(async (n) => { if (!n) return; const o = compactInk(await openNote(n)); if (!pending.current) setNote(o); });
    };
    addEventListener('note-updated', f);
    return () => removeEventListener('note-updated', f);
  }, [id]);
  // Android: recognise the handwriting in the background so it can be searched (also from the PC).
  // The open note is read here; when it closes it goes to the background queue (hwindex) in case it
  // was left before its writing was read.
  useEffect(() => { setOpenNote(id); return () => { setOpenNote(null); queueHw(id); }; }, [id]);
  useEffect(() => {
    if (!note || !hwAvailable()) return;
    const t = setTimeout(async () => {
      try {
        const done = await recognizeNote(note);
        if (!done) return;
        const byId = new Map(done.blocks.flatMap((b) => (b.type === 'ink' ? normInk(b as InkBlockT).pages : [])).map((p) => [p.id, p]));
        update((n) => ({ blocks: n.blocks.map((x) => {
          if (x.type !== 'ink') return x;
          const nb = normInk(x as InkBlockT);
          return { ...nb, pages: nb.pages.map((q) => { const r = byId.get(q.id); return r && r.hwSig === hwSig(q) ? { ...q, hw: r.hw, hwSig: r.hwSig } : q; }) };
        }) }));
      } catch (e) { console.warn('handwriting', e); }
    }, 3000);
    return () => clearTimeout(t);
  }, [note]);
  // Text found with the lasso can be added to the note.
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail as { note: string; text: string; html?: string }; if (d.note === id) update((n) => ({ blocks: [...n.blocks, { id: uid(), type: 'text', text: d.text, ...(d.html ? { html: sanitizeHtml(d.html) } : {}) }] })); };
    addEventListener('append-text', f);
    return () => removeEventListener('append-text', f);
  }, [id]);

  // Show the spot a link points to.
  useEffect(() => {
    const f = (e: Event) => {
      const t = (e as CustomEvent).detail as { note: string; page?: string };
      if (t.note !== id) return;
      setTimeout(() => {
        const el = t.page ? document.querySelector<HTMLElement>(`[data-page-id="${t.page}"]`) : null;
        if (!el) return;
        // Only the note's own scroller moves (scrollIntoView also scrolled the whole app up, out of the screen).
        let sc: HTMLElement | null = el.parentElement;
        while (sc && sc !== document.body && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
        if (sc && sc !== document.body) sc.scrollTo({ top: sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8, behavior: 'smooth' });
        else {
          // The app scrolls as a whole: the page goes just under the bars that stay at the top.
          const bars = [...document.querySelectorAll<HTMLElement>('.screen > .bar, .editor > .panel, .ink-topbar.at-top')].map((b) => b.getBoundingClientRect().bottom).filter((b) => b > 0 && b < innerHeight / 2);
          const top = Math.max(0, ...bars) + 8;
          const se = document.scrollingElement || document.documentElement;
          se.scrollTo({ top: se.scrollTop + el.getBoundingClientRect().top - top, behavior: 'smooth' });
        }
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1600);
      }, 250);
    };
    addEventListener('goto', f);
    return () => removeEventListener('goto', f);
  }, [id]);
  // A search result in a recording: the player opens at that minute.
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ note: string; rec: string; t: number }>).detail;
      if (d.note !== id) return;
      setPlayer(true);
      setTimeout(() => dispatchEvent(new CustomEvent('rec-seek', { detail: { rec: d.rec, t: Math.max(0, d.t - 1500) } })), 400);
    };
    addEventListener('open-rec', f);
    return () => removeEventListener('open-rec', f);
  }, [id]);

  const flush = (): Promise<unknown> => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return Promise.resolve();
    pending.current = null;
    // If saving fails (storage full…), the change is kept to be saved again at the next change or flush.
    return saveNote(p).catch((e) => { if (!pending.current) pending.current = p; console.error(e); });
  };
  // Save when leaving the editor or when the app goes to the background.
  useEffect(() => {
    const onHide = () => { if (document.hidden) { void flush(); flushVersions(); } };
    // Closing the window (PC) or the page: saved at once, not 400 ms later.
    const onLeave = () => { void flush(); flushVersions(); };
    document.addEventListener('visibilitychange', onHide);
    addEventListener('pagehide', onLeave);
    addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      removeEventListener('pagehide', onLeave);
      removeEventListener('beforeunload', onLeave);
      // Don't keep notes that were opened and left empty: checked only after the last change is saved,
      // or a note left right after its first stroke could be read still empty and deleted.
      void flush().then(() => db.notes.get(id)).then((n) => {
        if (n && !n.deletedAt && !n.purged && !n.enc && !n.title.trim() && !n.tags.length && !noteText(n).trim() && !hasInk(n)) {
          // Never synced yet: just drop it. Otherwise delete it everywhere.
          n.dirty && n.createdAt === n.updatedAt ? db.notes.delete(n.id) : purgeNotes([n]);
        }
      });
    };
  }, [id]);

  // S Pen button pressed (reported by the Android app): instant actions run once, here.
  useEffect(() => onSPen((down) => spenSwitch(down, () => undoRef.current())), []);

  /** Zoom keeping the page point under (cx, cy) on screen where it is. */
  // The anchor is measured on the page under the point (not on the whole strip of pages): the gaps between
  // pages and the side margins do not grow with the zoom, the page itself does, exactly.
  const anchor = useRef<{ inner: HTMLElement; pages: HTMLElement; ref: HTMLElement; ox: number; oy: number; cx: number; cy: number; k: number; pinch?: boolean; after?: () => void } | null>(null);
  const pageAtY = (pages: HTMLElement, cy: number) => {
    let best: HTMLElement | null = null, bd = Infinity;
    pages.querySelectorAll<HTMLElement>('.page-wrap').forEach((w) => { const r = w.getBoundingClientRect(); const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0; if (d < bd) { bd = d; best = w; } });
    return best ?? pages.querySelector<HTMLElement>('.ink-pages-inner')!;
  };
  const zoomAt = (z: number, cx = innerWidth / 2, cy = innerHeight / 2, target?: HTMLElement | null) => {
    const nz = clampZoom(z);
    if (nz === zoomRef.current) return;
    const pages = target ?? document.querySelector<HTMLElement>('.ink-pages');
    const inner = pages?.querySelector<HTMLElement>('.ink-pages-inner');
    if (pages && inner) {
      const ref = pageAtY(pages, cy);
      const r = ref.getBoundingClientRect();
      anchor.current = { inner, pages, ref, ox: cx - r.left, oy: cy - r.top, cx, cy, k: nz / zoomRef.current };
      zoomGate.busy = true;
    }
    setZoom(nz);
  };
  // PC: Ctrl + mouse wheel (or touchpad pinch) zooms the handwritten pages at the pointer; Ctrl + / Ctrl − / Ctrl 0
  // from the middle of the screen. Without this the browser zoomed the whole app instead.
  const zoomAtRef = useRef(zoomAt);
  zoomAtRef.current = zoomAt;
  useEffect(() => {
    if (pane === 'side') return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey || !document.querySelector(`[data-note="${id}"] .ink-pages`)) return;
      e.preventDefault();
      if (getZoomPrefs().locked) return;
      zoomAtRef.current(zoomRef.current * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 300), e.clientX, e.clientY);
    };
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !document.querySelector(`[data-note="${id}"] .ink-pages`)) return;
      const k = e.key;
      if (k !== '+' && k !== '=' && k !== '-' && k !== '0') return;
      e.preventDefault();
      if (getZoomPrefs().locked) return;
      zoomAtRef.current(k === '0' ? 1 : zoomRef.current * (k === '-' ? 1 / 1.25 : 1.25));
    };
    addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', key);
    return () => { removeEventListener('wheel', wheel); removeEventListener('keydown', key); };
  }, [pane, id]);
  /** The whole page on screen (height and width), centred: for reading a page or a PDF slide at a glance. */
  const fitPage = () => {
    const pages = document.querySelector<HTMLElement>('.ink-pages');
    if (!pages) return;
    const wrap = pageAtY(pages, innerHeight / 2);
    const sheet = wrap.querySelector<HTMLElement>('.ink-sheet') ?? wrap;
    const r = sheet.getBoundingClientRect(), pr = pages.getBoundingClientRect();
    const top = Math.max(0, pr.top), bottom = Math.min(innerHeight, pr.bottom);
    const k = Math.min((bottom - top - 24) / r.height, (pr.width - 16) / r.width);
    if (!(k > 0)) return;
    zoomAt(zoomRef.current * k, innerWidth / 2, r.top + r.height / 2);
    // Once the pages have their new size, bring the page to the middle of the screen.
    setTimeout(() => sheet.scrollIntoView({ block: 'center', inline: 'center' }), 60);
  };
  /** The page exactly as wide as the screen (no margins left and right), keeping the point in the middle in view. */
  const fitWidth = () => {
    const pages = document.querySelector<HTMLElement>('.ink-pages');
    if (!pages) return;
    const wrap = pageAtY(pages, innerHeight / 2);
    const sheet = wrap.querySelector<HTMLElement>('.ink-sheet') ?? wrap;
    const r = sheet.getBoundingClientRect(), pr = pages.getBoundingClientRect();
    const k = pr.width / r.width;
    if (!(k > 0) || Math.abs(k - 1) < 0.005) return;
    zoomAt(zoomRef.current * k, pr.left + pr.width / 2, innerHeight / 2);
    setTimeout(() => { const r2 = sheet.getBoundingClientRect(); pages.scrollLeft += r2.left - pages.getBoundingClientRect().left; }, 60);
  };
  // Runs after the pages got their new size, before the screen is painted: put the anchored point
  // back under the fingers, drop the temporary enlargement, then let the pages draw once.
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    if (a.pinch) { a.inner.style.transform = ''; a.inner.style.transformOrigin = ''; a.inner.style.willChange = ''; }
    const r = a.ref.getBoundingClientRect();
    a.pages.scrollLeft += r.left + a.ox * a.k - a.cx;
    const dy = r.top + a.oy * a.k - a.cy;
    const sc = scrollerOf(a.pages);
    if (sc) sc.scrollTop += dy; else window.scrollBy(0, dy);
    releaseZoomGate();
    a.after?.();
  }, [zoom]);

  // Without free scrolling a page that fits the screen must not move sideways at all (a few pixels of
  // overflow let it slide "halfway"): sideways scrolling only when the page is really wider than the screen.
  useLayoutEffect(() => {
    if (freeScrollRef.current) return;
    const check = () => document.querySelectorAll<HTMLElement>('.ink-pages').forEach((el) => {
      const over = el.scrollWidth - el.clientWidth;
      el.classList.toggle('no-x', over <= 6);
      if (over <= 6) el.scrollLeft = 0;
    });
    check();
    const t = setTimeout(check, 120);
    addEventListener('resize', check);
    return () => { clearTimeout(t); removeEventListener('resize', check); };
  });
  const hasNoteG = !!note;
  // Finger taps on the pages: 2 fingers, 3 fingers, double tap (actions chosen in Settings).
  const gestureRun = useRef<(a: GestureAction) => void>(() => {});
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    // Every touch is followed on its own, so a hand resting on the screen (the wrist while holding the pen)
    // does not spoil the taps of the other fingers: a tap is made of the fingers that came down together
    // and lifted soon without moving; resting contacts (large, or already down before) are simply left out.
    type T = { t0: number; x: number; y: number; moved: boolean; rest: boolean; end?: number };
    const live = new Map<number, T>();
    let group: number[] = [], lastTap = 0, lx = 0, ly = 0, penDown = false, penAt = -1e9;
    // Only the pen touching the screen counts (not hovering: the pen is held above the page while tapping).
    const onPen = (e: PointerEvent) => {
      if (e.pointerType !== 'pen') return;
      if (e.type === 'pointerdown') penDown = true;
      if (e.type === 'pointerup' || e.type === 'pointercancel') penDown = false;
      if (penDown || e.type !== 'pointermove') penAt = performance.now();
    };
    const big = (t: Touch) => Math.max(t.radiusX || 0, t.radiusY || 0) > 22;
    const resting = () => Array.from(live.values()).some((v) => v.rest);
    const forgetGone = (now: TouchList) => {
      const ids = new Set(Array.from(now).map((t) => t.identifier));
      // (A finger of a tap that already lifted, waiting for the others, has its end and stays.)
      for (const [id, v] of [...live]) if (!ids.has(id) && v.end === undefined) live.delete(id);
      group = group.filter((id) => live.has(id));
    };
    const onStart = (e: TouchEvent) => {
      // Contacts the browser no longer lists are gone (their touchend never reached us, e.g. the touched element
      // was rebuilt while the finger moved): kept, they turned into a "resting hand" that blocked every later
      // one-finger scroll for good.
      forgetGone(e.touches);
      // (Typing in a block between the pages, or in a text box, is not a gesture on the page.)
      if (!(e.target as Element).closest?.('.ink-pages') || (e.target as Element).closest('.between-gap, .tbox-edit, .tbox-bar')) return;
      const now = performance.now();
      // A finger that stays down longer than a tap becomes a resting contact.
      for (const [id, v] of live) if (!v.rest && now - v.t0 > 250) { v.rest = true; group = group.filter((g) => g !== id); }
      for (const t of Array.from(e.changedTouches)) {
        const rest = isStylus(t) || big(t);
        live.set(t.identifier, { t0: now, x: t.clientX, y: t.clientY, moved: false, rest });
        if (rest) continue;
        // A new tap starts when no tap finger is down; fingers landing within a moment join it.
        if (group.length && now - (live.get(group[0])?.t0 ?? 0) > 200) group = [];
        group.push(t.identifier);
      }
    };
    const onMove = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        const v = live.get(t.identifier);
        if (!v) continue;
        if (Math.hypot(t.clientX - v.x, t.clientY - v.y) > 14) v.moved = true;
        if (big(t)) v.rest = true;
      }
      forgetGone(e.touches);
      if (!live.size) return;
      // The hand resting on the screen while writing must not scroll the page (sideways or up and down):
      // a large contact alone, or one finger right after the pen was used, does not move the page.
      const pen = Array.from(e.touches).some(isStylus);
      const one = e.touches.length === 1 && (resting() || performance.now() - penAt < 700);
      if (e.cancelable && (pen || one)) e.preventDefault();
    };
    const onEnd = (e: TouchEvent) => {
      const now = performance.now();
      for (const t of Array.from(e.changedTouches)) { const v = live.get(t.identifier); if (v) v.end = now; }
      const fingers = group.map((id) => live.get(id)).filter((v): v is T => !!v);
      // Clean up the contacts that lifted (resting ones too) once the tap is decided.
      const forget = () => { for (const t of Array.from(e.changedTouches)) if (!group.includes(t.identifier)) live.delete(t.identifier); };
      if (!fingers.length || fingers.some((v) => v.end === undefined)) { forget(); return; }
      // All the tap's fingers lifted: was it a tap? Short, not moved, not a resting contact, not with the pen on the page.
      const quick = fingers.every((v) => !v.rest && !v.moved && v.end! - v.t0 < 300) && now - fingers[0].t0 < 350 && !penDown && now - penAt > 250;
      const n = fingers.length, x = fingers[0].x, y = fingers[0].y;
      for (const id of group) live.delete(id);
      group = [];
      forget();
      if (!quick) { lastTap = 0; return; }
      const g = getGestures();
      if (n === 2) { lastTap = 0; gestureRun.current(g.two); }
      // Reading / concentration mode: a tap with three fingers brings the bars back.
      else if (n === 3 && document.documentElement.classList.contains('reading')) document.documentElement.classList.remove('reading');
      else if (n === 3) { lastTap = 0; gestureRun.current(g.three); }
      else if (n === 1 && !getTools().fingerDraws) {
        // Double tap with one finger (only when the finger does not draw): two short taps, close in time and place.
        if (lastTap && now - lastTap < 350 && Math.hypot(x - lx, y - ly) < 48) { lastTap = 0; gestureRun.current(g.double); }
        else { lastTap = now; lx = x; ly = y; }
      }
    };
    const onCancel = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) live.delete(t.identifier); group = group.filter((id) => live.has(id)); };
    const penEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
    for (const k of penEvents) addEventListener(k, onPen, true);
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onCancel);
    return () => {
      el.removeEventListener('touchstart', onStart); el.removeEventListener('touchmove', onMove); el.removeEventListener('touchend', onEnd); el.removeEventListener('touchcancel', onCancel);
      for (const k of penEvents) removeEventListener(k, onPen, true);
    };
  }, [hasNoteG]);
  const [freeScroll, setFreeScroll] = useState(getGestures().freeScroll);
  freeScrollRef.current = freeScroll;
  const [grid, setGrid] = useState(false);
  const insRef = useRef<(d: { kind: string; ink: string; page: string }) => void>(() => {});
  useEffect(() => { const f = (e: Event) => insRef.current((e as CustomEvent).detail); addEventListener('insert-between', f); return () => removeEventListener('insert-between', f); }, []);
  const [insPage, setInsPage] = useState<'before' | 'after' | null>(null);
  useEffect(() => { const f = (e: Event) => setInsPage((e as CustomEvent).detail === 'before' ? 'before' : 'after'); addEventListener('insert-page', f); return () => removeEventListener('insert-page', f); }, []);
  useEffect(() => { const f = () => setGrid(true); addEventListener('page-grid', f); return () => removeEventListener('page-grid', f); }, []);
  useEffect(() => { const f = () => setFreeScroll(getGestures().freeScroll); addEventListener('gestures-changed', f); return () => removeEventListener('gestures-changed', f); }, []);
  // With free scrolling the pages start centred; you can then move them in any direction.
  // A note opened again keeps the place where the sheet was left (also sideways): centring it then took the
  // sheet back to the middle every time; only a note seen for the first time, or turning the switch on, centres it.
  const freeWas = useRef(freeScroll);
  useLayoutEffect(() => {
    const turnedOn = freeScroll && !freeWas.current;
    freeWas.current = freeScroll;
    if (!freeScroll || !hasNoteG) return;
    if (!turnedOn && placeOf.has(id)) return;
    const t = setTimeout(() => document.querySelectorAll<HTMLElement>(`[data-note="${id}"] .ink-pages`).forEach((el) => { el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; }), 50);
    return () => clearTimeout(t);
  }, [freeScroll, hasNoteG, id]);

  // Two-finger pinch: while the fingers move, the pages are one picture that is enlarged and moved
  // with the fingers (cheap, smooth); when they lift, the pages are laid out at the new zoom and
  // redrawn sharp, with the point that was under the fingers still under them.
  const hasNote = !!note;
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    type G = { d: number; z: number; pages: HTMLElement; inner: HTMLElement; sc: HTMLElement | null; px: number; py: number;
      l0: number; t0: number; sl0: number; st0: number; sy0: number; mx: number; my: number; k: number; raf: number; ref: HTMLElement; wx: number; wy: number;
      /** Pages' box on screen and the page's left / width inside the pages (for keeping it centred). */
      pl: number; pw: number; qx: number; qw: number; busy?: boolean; last: number; timer: number; many?: boolean };
    let g: G | null = null;
    /** Start (or start again, after a sharp redraw in the middle of the gesture) from the layout as it is now. */
    const seed = (pages: HTMLElement, inner: HTMLElement, mx: number, my: number, d: number, old?: G): G => {
      const r = inner.getBoundingClientRect();
      const sc = scrollerOf(pages);
      const ref = pageAtY(pages, my), rr = ref.getBoundingClientRect();
      const sheet = (ref.querySelector<HTMLElement>('.ink-sheet') ?? ref).getBoundingClientRect();
      const pr = pages.getBoundingClientRect();
      return { d, z: zoomRef.current, pages, inner, sc, px: mx - r.left, py: my - r.top, l0: r.left, t0: r.top,
        sl0: pages.scrollLeft, st0: sc?.scrollTop ?? 0, sy0: scrollY, mx, my, k: 1, raf: 0, ref, wx: mx - rr.left, wy: my - rr.top,
        pl: pr.left, pw: pages.clientWidth, qx: sheet.left - r.left, qw: sheet.width, last: old?.last ?? performance.now(), timer: 0 };
    };
    const dist = (t: Touch[]) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t: Touch[]) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
    const paint = () => {
      if (!g) return;
      g.raf = 0;
      // Where the pages are laid out now (the browser may still be scrolling them a little).
      const sl = g.pages.scrollLeft - g.sl0, st = (g.sc ? g.sc.scrollTop : scrollY) - (g.sc ? g.st0 : g.sy0);
      const left = g.l0 - sl, top = g.t0 - st;
      let tx = g.mx - g.px * g.k - left;
      const ty = g.my - g.py * g.k - top;
      // Without free scrolling the page stays centred from the start (not around the fingers, then moved):
      // narrower than the screen it sits in the middle; wider, its edges never leave the screen's edges.
      if (!freeScrollRef.current) {
        const W = g.qw * g.k;
        const atFingers = g.mx - (g.px - g.qx) * g.k;
        const want = W <= g.pw ? g.pl + (g.pw - W) / 2 : Math.min(g.pl, Math.max(g.pl + g.pw - W, atFingers));
        tx = want - left - g.qx * g.k;
      }
      g.inner.style.transform = `translate(${tx}px, ${ty}px) scale(${g.k})`;
    };
    const onStart = (e: TouchEvent) => {
      // Two fingers, also with the wrist resting on the screen (it is left out); zoom locked: they still move the page.
      const f = gestureFingers(e.touches);
      if (f.length !== 2 || g) return;
      // The pen plus the resting hand is not a two-finger gesture; nor are two touches right after writing.
      if (Array.from(e.touches).some(isStylus) || performance.now() - lastPenAt < 500) return;
      const pages = (e.target as Element).closest?.('.ink-pages') as HTMLElement | null;
      const inner = pages?.querySelector<HTMLElement>('.ink-pages-inner');
      if (!pages || !inner) return;
      e.preventDefault(); // the browser must not scroll the page while we zoom it
      const [mx, my] = mid(f);
      g = seed(pages, inner, mx, my, dist(f));
      zoomGate.busy = true;
      dispatchEvent(new Event('ink-pinch'));
      inner.style.transformOrigin = '0 0';
      // Only while the fingers move: keeping this on all the time made huge zoomed pages run out of graphics memory.
      inner.style.willChange = 'transform';
    };
    /** Where the page is painted now, as the anchor of a layout at the new zoom (no jump when it is redrawn). */
    const anchorNow = (cur: G, nz: number, after?: () => void) => {
      const rr = cur.ref.getBoundingClientRect(); // includes the temporary enlargement
      anchor.current = { inner: cur.inner, pages: cur.pages, ref: cur.ref, ox: cur.wx, oy: cur.wy, cx: rr.left + cur.wx * cur.k, cy: rr.top + cur.wy * cur.k, k: nz / cur.z, pinch: true, after };
    };
    // While the fingers are still on the screen the pages are laid out and redrawn sharp at the zoom reached,
    // when the fingers pause a moment and every half second of movement: no long blurry stretch until release.
    const midCommit = () => {
      const cur = g;
      if (!cur || cur.busy) return;
      if (cur.raf) { cancelAnimationFrame(cur.raf); paint(); }
      const nz = clampZoom(cur.z * cur.k);
      if (nz === cur.z) return;
      cur.busy = true;
      anchorNow(cur, nz, () => {
        if (g !== cur) return; // fingers lifted meanwhile: the layout above already finished everything
        const d = cur.d * cur.k;
        g = seed(cur.pages, cur.inner, cur.mx, cur.my, d, cur);
        g.last = performance.now();
        cur.inner.style.transformOrigin = '0 0';
        cur.inner.style.willChange = 'transform';
      });
      setZoom(nz);
    };
    const onMove = (e: TouchEvent) => {
      const f = g ? gestureFingers(e.touches) : [];
      if (!g || f.length !== 2) return;
      e.preventDefault();
      [g.mx, g.my] = mid(f);
      if (g.busy) return;
      g.k = getZoomPrefs().locked ? 1 : clampZoom(g.z * (dist(f) / g.d)) / g.z;
      if (Math.abs(g.k - 1) > 0.01) zoomGate.busy = true;
      if (!g.raf) g.raf = requestAnimationFrame(paint);
      clearTimeout(g.timer);
      if (Math.abs(g.k - 1) > 0.02) {
        // 1.9.07: in a long note (a 500-page PDF) a sharp redraw lays out every page again: there it waits for the
        // fingers to pause, and the movement itself stays a smooth stretch (it went at 4–16 frames a second).
        const long = (g.many ??= g.inner.querySelectorAll('.page-wrap').length > 24);
        if (!long && performance.now() - g.last > 500 && Math.abs(g.k - 1) > 0.15) midCommit();
        else g.timer = window.setTimeout(midCommit, long ? 260 : 140);
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (!g || gestureFingers(e.touches).length >= 2) return;
      // The last finger position may not be painted yet: paint it now, so the page ends where the fingers are.
      clearTimeout(g.timer);
      const done = g;
      g = null;
      // A sharp redraw is under way: it already puts the pages where the fingers left them.
      if (done.busy) return;
      if (done.raf) { cancelAnimationFrame(done.raf); g = done; paint(); g = null; }
      const nz = clampZoom(done.z * done.k);
      if (nz === done.z) {
        // Only moved: keep the pages where the fingers left them, as a scroll.
        const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(done.inner.style.transform);
        done.inner.style.transform = ''; done.inner.style.transformOrigin = ''; done.inner.style.willChange = '';
        if (m) { done.pages.scrollLeft -= +m[1]; if (done.sc) done.sc.scrollTop -= +m[2]; else window.scrollBy(0, -+m[2]); }
        releaseZoomGate();
        return;
      }
      // Lay out at the new zoom: the point (px, py) of the old layout must end under the fingers' last midpoint.
      anchorNow(done, nz);
      setZoom(nz);
    };
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart); el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd); el.removeEventListener('touchcancel', onEnd);
    };
  }, [hasNote]);
  useEffect(() => () => { if (zoomGate.busy) releaseZoomGate(); }, []);

  const update = (patch: Partial<Note> | ((n: Note) => Partial<Note>)) => {
    setNote((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
      // Blocks between the pages follow the pages: one whose page is deleted goes after the page before it.
      next.blocks = keepPlaces(prev.blocks, next.blocks);
      pending.current = next;
      window.clearTimeout(timer.current);
      // A very long handwritten note takes long to save (it is copied whole): it is saved after a longer pause,
      // so the copy does not stop the pen between one stroke and the next. Leaving or hiding the app saves at once.
      let strokes = 0;
      for (const b of next.blocks) if (b.type === 'ink') for (const pg of (b as InkBlockT).pages ?? []) strokes += pg.strokes.length;
      timer.current = window.setTimeout(flush, Math.min(3000, 400 + strokes / 12));
      return next;
    });
  };

  const noteRef = useRef(note);
  noteRef.current = note;
  // "Cancella tutto" (eraser options): all the writing and drawings of the note, or only its tape. One undo.
  useEffect(() => {
    const f = async (ev: Event) => {
      const what = (ev as CustomEvent<{ what: 'all' | 'tape' }>).detail.what;
      const n = noteRef.current;
      if (!n) return;
      const keep = (s: Stroke) => (what === 'tape' ? s.tool !== 'tape' : false);
      let count = 0;
      for (const b of n.blocks) if (b.type === 'ink') for (const p of normInk(b).pages) { count += p.strokes.filter((s) => !keep(s)).length; if (what === 'all') count += (p.items ?? []).length; }
      if (!count) { notify(what === 'tape' ? $t("In questa nota non c’è nastro.") : $t("Non c’è niente da cancellare.")); return; }
      if (!(await confirmAsk(what === 'tape' ? $t("Togliere tutto il nastro da questa nota?") : $t("Cancellare tutto quello che è scritto e disegnato in questa nota (scrittura, forme, nastro, post-it, immagini)? Il testo digitato e i PDF restano.")))) return;
      const group = uid(), entries: UndoEntry[] = [];
      const blocks = n.blocks.map((b) => {
        if (b.type !== 'ink') return b;
        const blk = normInk(b);
        return { ...blk, pages: blk.pages.map((p) => {
          const strokes = p.strokes.filter(keep), items = what === 'all' ? undefined : p.items;
          if (strokes.length === p.strokes.length && items === p.items) return p;
          entries.push({ blockId: blk.id, pageId: p.id, strokes: p.strokes, items: p.items, group });
          return { ...p, strokes, items };
        }) };
      });
      update(() => ({ blocks }));
      setUndo((s) => [...s.slice(-99), ...entries]); setRedo([]);
      toastUndo(what === 'tape' ? $t("Nastro tolto") : $t("Nota cancellata"), () => undoRef.current());
    };
    addEventListener('ink-clear', f);
    return () => removeEventListener('ink-clear', f);
  }, []);
  if (!note) return <div className="screen"><header className="bar"><button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button></header></div>;

  // By id on the latest note: right even for a block that was not drawn again (code blocks, tables).
  // Its place between the pages is the note's: a late save of the text must not put a block just moved back where it was.
  const setBlockById = (b: Block) => update((n) => ({ blocks: n.blocks.map((x) => { if (x.id !== b.id) return x; const { at: _at, ...rest } = b; return (x.at ? { ...rest, at: x.at } : rest) as Block; }) }));
  const removeById = (id: string) => update((n) => {
    const blocks = n.blocks.filter((x) => x.id !== id);
    return { blocks: blocks.length ? blocks : [{ id: uid(), type: 'text', text: '' }] };
  });
  const addBlock = (b: Block) => { setJustAdded(b.id); update({ blocks: [...note.blocks, b] }); };

  // «Inserisci» > a typed block after the page on screen.
  insRef.current = (d) => {
    if (!note.blocks.some((b) => b.id === d.ink)) return;
    const b: Block = d.kind === 'table' ? { id: uid(), type: 'table', header: true, rows: [['', '', ''], ['', '', ''], ['', '', '']] }
      : d.kind === 'code' ? { id: uid(), type: 'code', lang: localStorage.getItem('lastLang') || 'python', code: '' }
        : d.kind === 'checklist' ? { id: uid(), type: 'checklist', items: [{ id: uid(), text: '', done: false }] } : { id: uid(), type: 'text', text: '' };
    setJustAdded(b.id);
    update((n) => ({ blocks: putAt([...n.blocks, b], b.id, { ink: d.ink, page: d.page }) }));
    setTimeout(() => mainRef.current?.querySelector(`[data-between="${b.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
  };

  // Ink changes arrive from pointer events, so update by id on the latest state.
  const setInk = (b: InkBlockT, u?: { pageId: string; strokes: Stroke[]; items?: PageItem[] }, shift?: { pageId: string; dx: number; dy: number }) => {
    update((n) => ({ blocks: n.blocks.map((x) => (x.id === b.id ? b : x)) }));
    // The infinite canvas grew to the left or upwards: what undo / redo would bring back moves with it.
    const mv = (e: UndoEntry): UndoEntry => (shift && e.blockId === b.id && e.pageId === shift.pageId
      ? { ...e, strokes: shiftStrokes(e.strokes, shift.dx, shift.dy), items: shiftItems(e.items, shift.dx, shift.dy) } : e);
    if (shift) { setUndo((s) => s.map(mv)); setRedo((s) => s.map(mv)); }
    const ug = undoGroupNow();
    if (u) { setUndo((s) => [...s.slice(-99), { blockId: b.id, ...u, ...(ug ? { group: ug } : {}) }]); setRedo([]); } // u is already in the new place
    else {
      // Writing changed without an undo step (pages moved, a table…): "Ripeti" would put back an older page over it.
      const old = note?.blocks.find((x) => x.id === b.id);
      if (old && old.type === 'ink' && old.pages.some((p) => { const q = b.pages.find((x) => x.id === p.id); return !q || q.strokes !== p.strokes || q.items !== p.items; })) setRedo([]);
    }
  };
  const swapStrokes = (from: UndoEntry[], to: (f: (e: UndoEntry[]) => UndoEntry[]) => void, setFrom: (f: (e: UndoEntry[]) => UndoEntry[]) => void) => {
    const last = from[from.length - 1];
    if (!last) return;
    // The last entry, with the others of its group.
    let k = from.length - 1;
    if (last.group) while (k > 0 && from[k - 1].group === last.group) k--;
    const batch = from.slice(k);
    setFrom((s) => s.slice(0, k));
    const back: UndoEntry[] = [];
    let blocks = note.blocks;
    for (const e of batch) {
      const raw = blocks.find((x) => x.id === e.blockId);
      if (!raw || raw.type !== 'ink') continue;
      const blk = normInk(raw);
      const page = blk.pages.find((p) => p.id === e.pageId);
      if (!page) continue;
      back.push({ blockId: blk.id, pageId: page.id, strokes: page.strokes, items: page.items, ...(e.group ? { group: e.group } : {}) });
      const nb = { ...blk, pages: blk.pages.map((p) => (p.id === page.id ? { ...p, strokes: e.strokes, items: e.items } : p)) };
      blocks = blocks.map((x) => (x.id === blk.id ? nb : x));
    }
    if (!back.length) return;
    to((s) => [...s, ...back]);
    const nbs = blocks;
    update(() => ({ blocks: nbs }));
  };
  undoRef.current = () => swapStrokes(undo, setRedo, setUndo);
  gestureRun.current = (a: GestureAction) => {
    const st = getTools();
    const pc = currentCase(st);
    if (a === 'undo') swapStrokes(undo, setRedo, setUndo);
    else if (a === 'redo') swapStrokes(redo, setUndo, setRedo);
    else if (a === 'previous') runSPenAction('previous', () => {});
    else if (a === 'eraser') {
      const cur = currentTool(st);
      const er = toolOfKind('eraser', st);
      if (cur?.kind === 'eraser') { if (st.prevToolId) selectTool(st.prevToolId); } else if (er) selectTool(er.id);
    } else if (a === 'reading') document.documentElement.classList.toggle('reading');
    else if (a === 'toolbar') dispatchEvent(new Event('toolbar-toggle'));
  };
  const firstInkId = note.blocks.find((b) => b.type === 'ink')?.id;
  if ((activeInk ?? firstInkId) !== inkId) queueMicrotask(() => setInkId(activeInk ?? firstInkId));
  const inkBlocks = note.blocks.filter((b): b is InkBlockT => b.type === 'ink');
  const curRaw = inkBlocks.find((b) => b.id === activeInk) ?? inkBlocks[0];
  const currentInk = curRaw && normInk(curRaw);
  const curPage = curPageInfo.page;
  const recs: Recording[] = inkBlocks.flatMap((b) => b.audio ?? []);
  // What was said in this note's recordings: the word check uses it to suggest the word written in a hurry.
  setNoteTranscripts(Object.fromEntries(recs.filter((r) => r.transcript?.length).map((r) => [r.id, r.transcript!])));
  const addRec = (r: Recording) => update((n) => {
    const first = n.blocks.find((b) => b.type === 'ink');
    if (!first) return {};
    return { blocks: n.blocks.map((b) => (b.id !== first.id || b.type !== 'ink' ? b : { ...b, audio: [...(b.audio ?? []).filter((x) => x.id !== r.id), r] })) };
  });
  const autoTranscribe = async (r: Recording) => {
    if (!sttEngine || !sttAuto() || !(await modelReady())) return;
    const blob = await getFile(r.file);
    if (blob) transcribeLater({ recId: r.id, noteId: note.id, blob, prompt: note.title, file: r.file });
  };
  /** Audio or video from elsewhere (a lesson recorded with another app, a video call): into the note, with its text. */
  const importAudio = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'audio/*,video/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.webm,.mp4,.mov,.mkv';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      const file = await addFile(f, f.type || 'application/octet-stream');
      const dur = await new Promise<number>((res) => { const a = document.createElement(f.type.startsWith('video') ? 'video' : 'audio'); a.preload = 'metadata'; a.onloadedmetadata = () => { res(isFinite(a.duration) ? a.duration * 1000 : 0); URL.revokeObjectURL(a.src); }; a.onerror = () => res(0); a.src = URL.createObjectURL(f); });
      const r: Recording = { id: Math.random().toString(36).slice(2, 10), file, mime: f.type, start: f.lastModified || Date.now(), dur: Math.round(dur), title: f.name.replace(/\.[^.]+$/, '') };
      addRec(r);
      setPlayer(true);
      void autoTranscribe(r);
    };
    inp.click();
  };
  savedRef.current = (r: Recording) => { addRec(r); setPlayer(true); void autoTranscribe(r); };
  const delRec = (rid: string) => update((n) => ({ blocks: n.blocks.map((b) => (b.type !== 'ink' || !b.audio?.some((x) => x.id === rid) ? b : { ...b, audio: b.audio.filter((x) => x.id !== rid) })) }));
  // A recording cut short by the app closing: it is put back in its note.
  if (!recoveredRef.current) {
    recoveredRef.current = true;
    void takeDraft().then((d) => {
      if (!d) return;
      const { note: nid, ...r } = d;
      if (nid === note.id) addRec(r);
      else void db.notes.get(nid).then(async (n) => { if (!n) return; const o = await openNote(n); const first = o.blocks.find((b) => b.type === 'ink'); if (first && first.type === 'ink') { first.audio = [...(first.audio ?? []), r]; await saveNote(o); } });
    });
  }

  const toTrash = async () => {
    await flush();
    await saveNote({ ...note, deletedAt: Date.now() });
    // 1.9.07: the note goes to the bin with a way back (before, nothing said where it went).
    const id0 = note.id;
    toast($t("Nota spostata nel cestino"), { label: $t("Annulla"), run: () => { void db.notes.get(id0).then(async (n) => { if (n) await saveNote({ ...(await openNote(n)), deletedAt: null }); }); } });
    onBack();
  };
  const deleteForever = async () => {
    if (!(await confirmAsk($t("Eliminare definitivamente questa nota?")))) return;
    pending.current = null;
    await purgeNotes([note]);
    onBack();
  };

  const inTrash = !!note.deletedAt;

  const drawBlock = (b: Block) => (
          b.type === 'text' ? (
            <RichText key={b.id} block={b} autoFocus={justAdded === b.id || (note.blocks.length === 1 && !note.title && !b.text)}
              onChange={(nb) => setBlockById(nb)}
              onRemove={note.blocks.length > 1 ? () => removeById(b.id) : undefined} />
          ) : b.type === 'ink' ? (
            <InkBlock key={b.id} block={b} zoom={zoom} noteId={note.id} noteTitle={note.title} onChange={setInk} onRemove={() => removeById(b.id)} onActivate={() => setActiveInk(b.id)} onUndo={() => undoRef.current()} between={note.blocks.some((x) => x.at?.ink === b.id) ? (page) => { const list = blocksAt(note.blocks, b.id, page); return list.length ? list.map((x) => movable(x)) : null; } : undefined} />
          ) : b.type === 'table' ? (
            <TableEditor key={b.id} block={b} autoFocus={justAdded === b.id} onChange={(nb) => setBlockById(nb)} onRemove={() => removeById(b.id)} />
          ) : b.type === 'code' ? (
            <CodeEditor key={b.id} block={b} autoFocus={justAdded === b.id} onChange={setBlockById} onRemove={() => removeById(b.id)} />
          ) : b.type === 'web' ? (
            <WebSnapshot key={b.id} block={b} noteId={note.id} onRemove={() => removeById(b.id)} />
          ) : b.type === 'cards' ? (
            <Suspense key={b.id} fallback={null}><DeckView note={note} block={b} onChange={(nb) => setBlockById(nb)} /></Suspense>
          ) : b.type === 'mind' ? (
            <Suspense key={b.id} fallback={null}><MindMap block={b} autoFocus={justAdded === b.id} onChange={(nb) => setBlockById(nb)} onRemove={() => removeById(b.id)} /></Suspense>
          ) : b.type === 'link' ? (
            <LinkChip key={b.id} label={b.label} url={b.url} target={b.target} onRemove={() => removeById(b.id)} />
          ) : (
            <Checklist key={b.id} block={b} autoFocus={justAdded === b.id || (note.blocks.length === 1 && !note.title && b.items.length === 1 && !b.items[0].text)} onChange={(nb) => setBlockById(nb)} onRemove={() => removeById(b.id)} />
          )
  );
  // 1.9.08: blocks between the pages (and those under them, which can go up there): a small bar while they are in use.
  const moveBlock = (id: string, dir: -1 | 1 | 0) => {
    update((n) => ({ blocks: (dir ? step(n.blocks, id, dir) : putAt(n.blocks, id, null)) ?? n.blocks }));
    // The block is drawn again in its new place: it takes the focus back, so its bar stays for the next step.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = mainRef.current?.querySelector<HTMLElement>(`[data-between="${id}"]`);
      if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }));
  };
  const deleteBlock = (b: Block) => {
    const at = note.blocks.indexOf(b);
    removeById(b.id);
    toast($t("Blocco eliminato"), { label: $t("Annulla"), run: () => update((n) => (n.blocks.some((x) => x.id === b.id) ? {} : { blocks: [...n.blocks.slice(0, at), b, ...n.blocks.slice(at)] })) });
  };
  const movable = (b: Block) => {
    const placed = !!placeBetween(note.blocks, b), can = (d: -1 | 1) => !inTrash && !!step(note.blocks, b.id, d);
    return (
      <div key={b.id} className={placed ? 'between' : 'between under'} data-between={b.id} tabIndex={-1}>
        {drawBlock(b)}
        {!inTrash && (
          <div className="between-bar" role="toolbar" aria-label={$t("Posizione del blocco")} onMouseDown={(e) => e.preventDefault()}>
            <button disabled={!can(-1)} onClick={() => moveBlock(b.id, -1)} title={$t("Sposta più su tra le pagine")} aria-label={$t("Sposta più su tra le pagine")}><ArrowUp size={16} /></button>
            {placed && <button disabled={!can(1)} onClick={() => moveBlock(b.id, 1)} title={$t("Sposta più giù tra le pagine")} aria-label={$t("Sposta più giù tra le pagine")}><ArrowDown size={16} /></button>}
            {placed && <button onClick={() => moveBlock(b.id, 0)} title={$t("Metti sotto tutte le pagine")} aria-label={$t("Metti sotto tutte le pagine")}><ArrowDownToLine size={16} /></button>}
            {placed && <button onClick={() => deleteBlock(b)} title={$t("Elimina il blocco")} aria-label={$t("Elimina il blocco")}><Trash2 size={16} /></button>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div data-note={note.id} className={`screen editor c-${note.color}${sidebar && currentInk ? ' with-sidebar' + (sideFlip ? ' side-flip' : '') : ''}${freeScroll ? ' free-scroll' : ''}`}>
      <header className="bar">
        {/* La freccia indietro faceva la stessa cosa della casetta accanto: resta solo se la casetta non c'è. */}
        {(side || !onHome || !getNoteHomeOn()) && <button className="icon" onClick={onBack} aria-label={side ? $t("Chiudi nota affiancata") : $t("Indietro")}>{side ? <X size={20} /> : <ArrowLeft size={22} />}</button>}
        {!side && onHome && getNoteHomeOn() && <button className="icon note-home" onClick={onHome} title={$t("Schermata principale")} aria-label={$t("Schermata principale")}><Home size={20} /></button>}
        {!side && tabs.length >= 1 ? <Tabs ids={tabs} current={id} currentTitle={note.encrypt ? $t("Nota privata") : note.title || firstLine(note)} onTab={onTab} onClose={onCloseTab} onSplit={onSplit} /> : <span className="spacer" />}
        {inTrash ? (
          <>
            <button className="text-btn" onClick={() => update({ deletedAt: null })}>{$t("Ripristina")}</button>
            <button className="text-btn danger" onClick={deleteForever}>{$t("Elimina")}</button>
          </>
        ) : (
          <>
            {note.pinned && <span className="pin-flag" title={$t("Fissata in alto")}><Pin size={15} fill="currentColor" /></span>}
            <button className={note.fav ? 'icon star-on' : 'icon'} onClick={() => update({ fav: !note.fav })} aria-pressed={!!note.fav}
              title={note.fav ? $t("Togli dalle preferite") : $t("Aggiungi alle preferite")} aria-label={note.fav ? $t("Togli dalle preferite") : $t("Aggiungi alle preferite")}><Star size={20} fill={note.fav ? 'currentColor' : 'none'} /></button>
            <button className={panel === 'menu' ? 'icon on' : 'icon'} onClick={() => setPanel(panel === 'menu' ? 'none' : 'menu')} title={$t("Altre azioni")} aria-label={$t("Altre azioni")}><MoreVertical size={20} /></button>
          </>
        )}
      </header>

      {panel === 'menu' && (
        <div className="note-menu-backdrop" onPointerDown={() => setPanel('none')}>
          <div className="note-menu" onPointerDown={(e) => e.stopPropagation()}>
            {/* 1.9.02: the four most used actions on top, then the rest in groups; each item only where it makes sense. */}
            <div className="note-menu-quick">
              <button onClick={() => setPanel('export')}><Share2 size={20} /><span>{$t("Condividi")}</span></button>
              <button onClick={() => { setPanel('none'); setFind(true); }}><Search size={20} /><span>{$t("Cerca")}</span></button>
              {!note.secure && <button onClick={() => setPanel('move')}><FolderInput size={20} /><span>{$t("Sposta")}</span></button>}
              <button onClick={() => { update({ pinned: !note.pinned }); setPanel('none'); }} className={note.pinned ? 'on' : ''} aria-pressed={!!note.pinned} title={note.pinned ? $t("Non tenere più in alto") : $t("Fissa in alto")}><Pin size={20} fill={note.pinned ? 'currentColor' : 'none'} /><span>{$t("Fissa")}</span></button>
            </div>
            <p className="note-menu-group">{$t("Organizza")}</p>
            <button onClick={() => setPanel('tags')}><Tag size={18} />{$t("Etichette")}</button>
            <button onClick={() => setPanel('color')}><Palette size={18} />{$t("Colore")}</button>
            {(note.secure || (sec.config && sec.unlocked)) && <button onClick={() => setPanel('secure')}><ShieldCheck size={18} />{$t("Privacy")}</button>}
            {currentInk && <button onClick={() => setPanel('marks')}><Bell size={18} />{$t("Promemoria")}{openMarks(note) > 0 && <span className="menu-count">{openMarks(note)}</span>}</button>}
            {gemmaAvailable() && <>
              <p className="note-menu-group">{$t("Studia")}</p>
              <button onClick={() => { setPanel('none'); flush(); void import('../aiassist').then((m) => { const t = m.noteTextParts(note); if (m.noteText(note).trim().length < 40) notify($t("In questa nota c’è troppo poco testo da riassumere (la scrittura a mano viene letta dopo qualche secondo)."));
                else dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'riassunto', text: t, note: note.id } })); }); }}><ScrollText size={18} />{$t("Riassunto della nota")}</button>
              <button onClick={() => { setPanel('none'); flush(); setTimeout(() => dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'quiz', note: note.id } })), 450); }}><ListChecks size={18} />{$t("Quiz dalla nota")}</button>
              <button onClick={() => { setPanel('none'); dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'ask', note: note.id } })); }}><MessageCircleQuestion size={18} />{$t("Chiedi alle tue note")}</button>
            </>}
            <p className="note-menu-group">{$t("In questa nota")}</p>
            <button onClick={() => setPanel('outline')}><ListTree size={18} />{$t("Indice")}</button>
            {canSpeak() && !note.enc && <button onClick={() => { setPanel('none'); flush(); void import('../aiassist').then((m) => { const t = [note.title, m.noteText(note)].filter((x) => x.trim()).join('.\n\n');
              if (t.trim().length < 2) notify($t("In questa nota non c’è ancora testo da leggere (la scrittura a mano viene letta dopo qualche secondo)."));
              else void speak(t, { title: note.title || $t("Senza titolo") }); }); }}><Volume2 size={18} />{$t("Leggi ad alta voce")}</button>}
            {recs.length > 0 && <button onClick={() => { setPanel('none'); setPlayer(true); }}><AudioLines size={18} />{$t("Registrazioni")}<span className="menu-count">{recs.length}</span></button>}
            {currentInk && <button onClick={() => { setPanel('none'); importAudio(); }}><FileAudio size={18} />{$t("Importa audio o video")}</button>}
            {currentInk && hwAvailable() && <button onClick={() => { setPanel('none'); dispatchEvent(new Event('word-check-all')); }}><SpellCheck size={18} />{$t("Controlla le parole scritte")}</button>}
            {/* Handwritten notes have it in the tool bar (or in "Altro"): here only for text notes. */}
            {!(currentInk && !side) && <button onClick={() => { setPanel('none'); setCalc(true); }}><Calculator size={18} />{$t("Calcolatrice")}</button>}
            <button onClick={() => setPanel('history')}><HistoryIcon size={18} />{$t("Cronologia versioni")}</button>
            <button className="danger note-menu-trash" onClick={toTrash}><Trash2 size={18} />{$t("Sposta nel cestino")}</button>
          </div>
        </div>
      )}
      {panel === 'color' && (
        <div className="panel colors">
          {COLORS.map((c) => (
            <button key={c.id} className={`swatch c-${c.id}${note.color === c.id ? ' on' : ''}`} title={c.label} aria-label={c.label} onClick={() => update({ color: c.id })} />
          ))}
        </div>
      )}
      {find && <FindBar note={note} onClose={() => setFind(false)} />}
      {!side && <PasteBar />}
      {!side && <TextBoxPlacer />}
      {panel === 'outline' && <Outline note={note} onClose={() => setPanel('none')} onRenamePage={(pageId, title) => {
        update({ blocks: note.blocks.map((b) => (b.type !== 'ink' ? b : { ...b, pages: b.pages.map((p) => (p.id !== pageId ? p : { ...p, title: title || undefined })) })) });
      }} />}
      {panel === 'tags' && <TagPanel tags={note.tags} onChange={(tags) => update({ tags })} />}
      {panel === 'marks' && <MarksList note={note} pageId={currentInk?.pages[Math.min(curPageInfo.page, currentInk.pages.length - 1)]?.id} onClose={() => setPanel('none')} onToggle={(pageId, id) => {
        update({ blocks: note.blocks.map((b) => (b.type !== 'ink' ? b : { ...b, pages: b.pages.map((p) => (p.id !== pageId ? p : { ...p, items: (p.items ?? []).map((i) => (i.id === id ? { ...i, done: !i.done } : i)) })) })) });
      }} />}
      {panel === 'history' && <History noteId={note.id} onClose={() => setPanel('none')} onRestore={async (v) => { await flush(); await closeVersion(note.id); const back = { ...note, title: v.title, blocks: v.blocks, tags: v.tags }; setNote(back); pending.current = back; void flush(); setPanel('none'); }} />}
      {panel === 'move' && <MoveSheet note={note} onMove={(folder) => { update({ folder }); setPanel('none'); }} onClose={() => setPanel('none')} />}
      {panel === 'export' && (
        <div className="panel">
          <button className="btn" disabled={!!exporting} onClick={async () => {
            setExporting($t("Creo il PDF…"));
            try { flush(); await (await exp()).shareFile(await (await exp()).notePdf(note), note.title, 'pdf'); setExporting(''); } catch (e) { setExporting($t("Errore: ") + (e instanceof Error ? e.message : String(e))); }
          }}><FileDown size={16} /> {$t("PDF di tutta la nota")}</button>
          {currentInk && (
            <button className="btn" disabled={!!exporting} onClick={async () => {
              setExporting($t("Creo l’immagine…"));
              try { await (await exp()).shareFile(await (await exp()).pagePng(currentInk, Math.min(curPage, currentInk.pages.length - 1)), $t('{0} - pagina {1}', [note.title || $t('Nota'), curPage + 1]), 'png'); setExporting(''); }
              catch (e) { setExporting($t("Errore: ") + (e instanceof Error ? e.message : String(e))); }
            }}><ImageDown size={16} /> {$t("Pagina {0} come immagine", [curPage + 1])}</button>
          )}
          <button className="btn" disabled={!!exporting} onClick={async () => { setExporting($t("Creo il documento Word…")); try { flush(); const { noteDocx } = await import('../docexport'); await (await exp()).shareFile(await noteDocx(note), note.title, 'docx'); setExporting(''); } catch (e) { setExporting($t("Errore: ") + (e instanceof Error ? e.message : String(e))); } }}><FileDown size={16} /> {$t("Word (.docx)")}</button>
          <details className="export-more">
            <summary>{$t("Altri formati")}</summary>
          <button className="btn" disabled={!!exporting} onClick={async () => { setExporting($t("Creo la pagina web…")); try { flush(); const { noteHtml } = await import('../docexport'); await (await exp()).shareFile(new Blob([await noteHtml(note)], { type: 'text/html' }), note.title, 'html'); setExporting(''); } catch (e) { setExporting($t("Errore: ") + (e instanceof Error ? e.message : String(e))); } }}><FileDown size={16} /> {$t("Pagina web (.html)")}</button>
          <button className="btn" disabled={!!exporting} onClick={async () => { flush(); const { noteMd } = await import('../docexport'); await (await exp()).shareFile(new Blob([await noteMd(note)], { type: 'text/markdown' }), note.title, 'md'); }}><FileDown size={16} /> {$t("Markdown (.md)")}</button>
          <button className="btn" disabled={!!exporting} onClick={async () => { const { noteTxt } = await import('../docexport'); await (await exp()).shareFile(new Blob([noteTxt(note)], { type: 'text/plain' }), note.title, 'txt'); }}><FileDown size={16} /> {$t("Testo semplice (.txt)")}</button>
          </details>
          <span className="muted small">{exporting || $t("PDF, Word e pagina web mantengono caratteri, colori, grassetto, allineamento ed elenchi. Le pagine a mano mantengono il formato reale (A4, A3…). Dal menu di condivisione puoi salvare, inviare o stampare.")}</span>
        </div>
      )}
      {panel === 'secure' && (
        <div className="panel">
          {!note.secure ? (
            <button className="btn" onClick={() => { update({ secure: true, encrypt: !!sec.config?.encryptNew }); setPanel('none'); }}><ShieldCheck size={16} /> {$t("Sposta nella cartella sicura")}</button>
          ) : (
            <>
              <button className="btn" onClick={() => update({ encrypt: !note.encrypt })}>
                {note.encrypt ? <><LockOpen size={16} /> {$t("Non cifrare")}</> : <><Lock size={16} /> {$t("Cifra questa nota")}</>}
              </button>
              <button className="btn" onClick={() => { update({ secure: false, encrypt: false }); setPanel('none'); }}><ShieldOff size={16} /> {$t("Togli dalla cartella sicura")}</button>
              <span className="muted small">{note.encrypt ? $t("Cifrata: illeggibile senza il codice, anche sul server.") : $t("Nascosta e protetta dal codice, ma non cifrata.")}</span>
            </>
          )}
        </div>
      )}

      <main className="page" ref={mainRef}>
        {/* A long title goes on more lines (on the phone it was cut); Enter goes on to the text, a title has no line breaks. */}
        <TextArea rows={1} ref={grow} className="title" enterKeyHint="next" placeholder={$t("Titolo")} aria-label={$t("Titolo")} value={note.title}
          onChange={(e) => { const t = e.target.value.replace(/\s*\n\s*/g, ' '); if (t !== e.target.value) e.target.value = t; grow(e.target); update({ title: t }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (mainRef.current?.querySelector('.text-block, .check-text') as HTMLElement | null)?.focus(); } }} />
        {note.blocks.map((b, i) => (placeBetween(note.blocks, b) ? null : b.type !== 'ink' && !inTrash && note.blocks.slice(0, i).some((x) => x.type === 'ink' && x.format !== 'infinite') ? movable(b) : drawBlock(b)))}
        {/* One quiet "+ Aggiungi" under the note; the eight kinds of block appear only when asked for (1.9.03). */}
        {!inTrash && !note.blocks.some((b) => b.type === 'cards') && !addOpen && (
          <div className="add-row closed">
            <button className="text-btn add-more" onClick={() => setAddOpen(true)} aria-expanded={false}><Plus size={16} /> {$t("Aggiungi")}</button>
          </div>
        )}
        {!inTrash && !note.blocks.some((b) => b.type === 'cards') && addOpen && (
          <div className="add-row" onClick={(e) => { if ((e.target as HTMLElement).closest('.text-btn')) setAddOpen(false); }}>
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'text', text: '' })}><Type size={16} /> {$t("Testo")}</button>
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'checklist', items: [{ id: uid(), text: '', done: false }] })}><ListChecks size={16} /> {$t("Checklist")}</button>
            <button className="text-btn" onClick={() => { const b = newInkBlock(); addBlock(b); setActiveInk(b.id); }}><PenLine size={16} /> {$t("A mano")}</button>
            <button className="text-btn" onClick={async () => {
              if (linkClipboard && await confirmAsk($t("Inserire il collegamento a \"{0}\"?", [linkClipboard.label]))) { addBlock({ id: uid(), type: 'link', target: linkClipboard.target, label: linkClipboard.label }); return; }
              const u = await ask($t("Indirizzo del sito o del video (es. youtube.com/…)"));
              if (!u?.trim()) return;
              const url = normalizeUrl(u);
              addBlock({ id: uid(), type: 'link', url, label: (await ask($t("Testo del collegamento"), isVideo(url) ? $t("Guarda il video") : url.replace(/^https?:\/\//, ''))) || url });
            }}><Link2 size={16} /> {$t("Link")}</button>
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'table', header: true, rows: [['', '', ''], ['', '', ''], ['', '', '']] })}><Sheet size={16} /> {$t("Tabella")}</button>
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'code', lang: localStorage.getItem('lastLang') || 'python', code: '' })}><Code2 size={16} /> {$t("Codice")}</button>
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'mind', nodes: [{ id: uid(), text: note.title || '', parent: null }] })}><Network size={16} /> {$t("Mappa")}</button>
            <button className="text-btn" onClick={async () => {
              const u = await ask($t("Indirizzo della pagina web da salvare nella nota"));
              if (!u) return;
              try { addBlock(await snapshotPage(normalizeUrl(u))); } catch (e) { void notify($t("Non riesco a salvare la pagina: ") + (e instanceof Error ? e.message : String(e))); }
            }}><Globe size={16} /> {$t("Pagina web")}</button>
          </div>
        )}
        <p className="muted small">{$t("Modificata")} {new Date(note.updatedAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</p>
      </main>
      {player && recs.length > 0 && <Player recs={recs} noteId={note.id} noteTitle={note.title}
        onUpdate={(nr) => update((n) => ({ blocks: n.blocks.map((b) => (b.type !== 'ink' || !b.audio?.some((r) => r.id === nr.id) ? b : { ...b, audio: b.audio.map((r) => (r.id === nr.id ? nr : r)) })) }))}
        onSummary={(rid, text) => update((n) => ({ blocks: n.blocks.map((b) => (b.type !== 'ink' || !b.audio?.some((r) => r.id === rid) ? b : { ...b, audio: b.audio.map((r) => (r.id === rid ? { ...r, summary: text } : r)) })) }))} onDelete={(rid) => { delRec(rid); if (recs.length <= 1) setPlayer(false); }} onClose={() => setPlayer(false)} />}
      {calc && <Suspense fallback={null}><MathPanel onClose={() => setCalc(false)} /></Suspense>}
      {currentInk && !side && <Ruler />}
      {currentInk && !side && currentInk.pages.length > 1 && <PageScroller blockId={currentInk.id} count={currentInk.pages.length} />}
      {currentInk && grid && <PageGrid block={currentInk} onChange={(b) => setInk(b)} onClose={() => setGrid(false)} />}
      {currentInk && insPage && currentInk.format !== 'infinite' && <InsertPageSheet block={currentInk} where={insPage} onChange={(b) => setInk(b)} onClose={() => setInsPage(null)} />}
      {currentInk && sidebar && <PageSidebar block={currentInk} onChange={(b) => setInk(b)} onClose={toggleSidebar} />}
      {!inTrash && currentInk && !side && (
        <InkToolbar sheet={currentInk}
          onSheet={(paper, format, landscape, custom) => setInk(currentInk.pages.some((pg) => pg.bg) || format === currentInk.format && landscape === !!currentInk.landscape && JSON.stringify(custom) === JSON.stringify(currentInk.custom) ? { ...currentInk, paper } : { ...convertFormat(currentInk, format, landscape, custom), paper })}
          onBlock={(b) => setInk(b)}
          sidebar={sidebar} onSidebar={toggleSidebar}
          zoom={zoom} onZoom={(z) => zoomAt(z)} onFitPage={fitPage} onFitWidth={fitWidth}
          canUndo={undo.length > 0} canRedo={redo.length > 0}
          onUndo={() => undoRef.current()} onRedo={() => swapStrokes(redo, setUndo, setRedo)} onFind={() => setFind(true)} />
      )}
    </div>
  );
}

/** A text box as tall as its text (long checklist items wrap instead of being cut). */
const grow = (el: HTMLTextAreaElement | null) => { if (!el) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
function Checklist({ block, onChange, onRemove, autoFocus }: { block: ChecklistBlock; onChange: (b: ChecklistBlock) => void; onRemove: () => void; autoFocus?: boolean }) {
  const [focusId, setFocusId] = useState<string | null>(autoFocus ? block.items[0]?.id ?? null : null);
  const setItems = (items: ChecklistBlock['items']) => onChange({ ...block, items });
  const ordered = [...block.items.filter((i) => !i.done), ...block.items.filter((i) => i.done)];

  return (
    <div className="block checklist">
      {ordered.map((it) => (
        <div key={it.id} className={it.done ? 'check done' : 'check'}>
          <input type="checkbox" checked={it.done} aria-label={$t("Fatto")}
            onChange={() => setItems(block.items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))} />
          <TextArea rows={1} ref={grow} className="check-text" data-id={it.id} value={it.text} placeholder={$t("Elemento")} autoFocus={focusId === it.id}
            onChange={(e) => { grow(e.target); setItems(block.items.map((x) => (x.id === it.id ? { ...x, text: e.target.value.replace(/\n/g, ' ') } : x))); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const nid = uid();
                const idx = block.items.findIndex((x) => x.id === it.id);
                const items = [...block.items];
                items.splice(idx + 1, 0, { id: nid, text: '', done: false });
                setFocusId(nid);
                setItems(items);
              } else if (e.key === 'Backspace' && !it.text) {
                e.preventDefault();
                const idx = block.items.findIndex((x) => x.id === it.id);
                const items = block.items.filter((x) => x.id !== it.id);
                // The cursor goes to the item above (the keyboard stays open on a phone).
                if (items.length) { const to = items[Math.max(0, idx - 1)]; setItems(items); requestAnimationFrame(() => { const el = document.querySelector<HTMLTextAreaElement>(`.check-text[data-id="${to.id}"]`); el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); }); } else onRemove();
              }
            }} />
          <button className="icon small" aria-label={$t("Rimuovi")} onClick={() => {
            const items = block.items.filter((x) => x.id !== it.id);
            items.length ? setItems(items) : onRemove();
          }}><X size={16} /></button>
        </div>
      ))}
      <button className="text-btn" onClick={() => { const nid = uid(); setFocusId(nid); setItems([...block.items, { id: nid, text: '', done: false }]); }}>{$t("+ Elemento")}</button>
    </div>
  );
}

function TagPanel({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [v, setV] = useState('');
  const add = () => {
    const t = v.trim().replace(/^#/, '').toLowerCase();
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setV('');
  };
  return (
    <div className="panel tags">
      {tags.map((t) => (
        <button key={t} className="chip tag-on" style={(() => { const m = getOrgs().tags[t]; return m ? { background: m.color, color: textOn(m.color), borderColor: m.color } : undefined; })()} onClick={() => onChange(tags.filter((x) => x !== t))} title={$t("Rimuovi")}>#{t} <X size={12} /></button>
      ))}
      <TextIn autoFocus placeholder={$t("Nuova etichetta")} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} onBlur={add} />
    </div>
  );
}
