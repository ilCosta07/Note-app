import { getAccess } from '../access';
import { FilePlus2, Mic, LockOpen as Unlock, Palette, Move, TextSearch, SquarePlus } from 'lucide-react';
import { getGestures, setGestures } from '../gestures';
import { useRecorder } from '../recorder';
import { MARK_KINDS, MARK_SIZE } from '../marks';
import { MarkIcon } from './MarkIcon';
import type { LineType } from '../ink';
import { SHAPE_GROUPS, shapeIconPath, shapeLabel, type ShapeId } from '../shapes';
import { Capacitor } from '@capacitor/core';
import { floatFile, floatUrl } from '../floatwin';
import { autoInk } from '../paper';
import { setTextSel, useTextSel } from '../textsel';
import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onBackKey } from '../backkey';
import { colorName } from './colors';
const MathPanel = lazy(() => import('./MathPanel'));
import { Triangle, Hand, PenLine as PenLineIcon, PenLine, ZoomIn, Timer as TimerIcon, LayoutGrid, ArrowDown, ArrowUp, BookOpen, ClipboardPaste, Maximize2, Ruler, Image as ImageIcon, MoreHorizontal, SlidersHorizontal, ChevronDown, ChevronUp, Copy, Eye, EyeOff, GripVertical, Grid3x3, Layers, Lock, Minimize2, Minus, PanelLeft, Plus, Redo2, RotateCw, Trash2, Undo2, X } from 'lucide-react';
import { uid } from '../db';
import { useCurrentPage } from './PageNav';
import type { InkBlock, PageItem } from '../db';
import { getZoomPrefs, setZoomPrefs, useZoomPrefs } from '../zoom';
import {
  addTool, caseFull, caseFullMsg, MAX_CASE_TOOLS, moveTool, drawStroke, isShared, keepExtra, pickExtra, toolOfKind, getSPenMode, getTools, setSPenMode, toolUnits, type DrawKind, PRESSURE_KINDS, currentCase, currentTool, fmtMm, fmtPx, fmtSize, KINDS, onSPen, PALETTE, rememberColor, removeTool, selectTool,
  setTools, SPEN_ACTIONS, updateCase, updateTool, useTools, type Kind, type PenCase, type PenTool,
} from '../ink';
import { paperLabel, type PageFormat, type PaperSpec } from '../paper';
import { KindIcon, PenArt, SizeDot } from './icons';
import { More, Opt, Seg } from './ui';
import { toggleMeasure, useRuler } from '../ruler';
import { BAR_SPLIT, TOOL_GROUPS, barZone, toolInfo, useBar } from '../toolbar';
import { maybeTour } from './Tutorial';
import { ProtractorIcon, TOOL_ICONS } from './ToolbarSettings';
import { getMag, setMag, useMag } from '../magnifier';
import { FN_COLORS, newPlane, niceStep, planeIconSvg, planeRange, type PlaneSpec } from '../plane';
import { getSignature, useSignature } from '../signature';
import { SignaturePad, SignaturePreview } from './SignaturePad';
import { STICKY_COLORS } from './Items';
import { startTextBox } from '../textbox';
import { clipboard, getPasteBarOn, setPasteBarOn } from './Selection';
import { getLassoMode, setLassoMode } from '../geometry';
import { getLinkOpen, isVideo, linkClipboard, normalizeUrl, setLinkClipboard, setLinkOpen } from '../links';
import Highlights from './Highlights';
import { PenTool as PenToolIcon, Calculator, ChartSpline, Check, Highlighter, Globe, Link2, Search, Signature, Type, Sheet as SheetIcon, Code2, ListChecks, TextSelect, PictureInPicture2, Film } from 'lucide-react';
/** The note a handwriting block belongs to (read from the editor on screen). */
const noteIdOf = (blockId: string) => document.querySelector(`.ink-pages[data-block="${blockId}"]`)?.closest('[data-note]')?.getAttribute('data-note') ?? '';
import ColorWheel from './ColorWheel';
import { HeadSlider } from './HeadSlider';
import { Slider } from './Slider';
import { getPageView, setPageView } from '../pageview';
import { parseFn } from '../fnplot';
import { tiltSupported, HL_ALPHA, TAPE_PATTERNS, type TapePattern, getLaser, setLaser, type LaserPrefs } from '../ink';
import { SheetEditor } from './PaperEditor';
import { ask, choose, confirmAsk, notify, toast } from '../dialogs';
import { $t, decSep } from '../i18n';
import { TextIn } from './TextField';

interface Props {
  sheet: InkBlock | null;
  onSheet: (paper: PaperSpec, format: PageFormat, landscape: boolean, custom?: { w: number; h: number }) => void;
  onBlock: (b: InkBlock) => void;
  sidebar: boolean;
  onSidebar: () => void;
  zoom: number;
  onZoom: (z: number) => void;
  /** Fit the whole page on screen. */
  onFitPage?: () => void;
  onFitWidth?: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** More tools added by the editor (timer, page grid, …), shown in the bar or in "Altro". */
  extraItems?: BarItem[];
  /** Opens «Cerca nella nota» (the words in the note, also handwritten and in PDFs). */
  onFind?: () => void;
}


type Sheet = 'none' | 'tool' | 'case' | 'paper' | 'zoom' | 'layers' | 'more' | 'customize' | 'extend' | 'insert' | 'search' | 'link' | 'plane' | 'signature' | 'planeData' | 'highlights' | 'float' | 'pick' | 'add';

// Position of the floating pen case: remembered on this device.
interface Float { x: number; y: number; vertical: boolean; collapsed: boolean; /** Where the tips point (set by itself near the edges). */ tips?: 'up' | 'down' | 'left' | 'right' }
const loadFloat = (): Float => {
  try { const f = JSON.parse(localStorage.getItem('penCaseFloat') || 'null'); if (f && typeof f.x === 'number') return f; } catch { /* ignore */ }
  return { x: -1, y: -1, vertical: false, collapsed: false };
};
const saveFloat = (f: Float) => { try { localStorage.setItem('penCaseFloat', JSON.stringify(f)); } catch { /* ignore */ } };
const loadBar = () => { try { return localStorage.getItem('toolbarHidden') === '1'; } catch { return false; } };

/**
 * Handwriting controls: a fixed tool bar under the note header (undo, zoom, layers, pages, sheet),
 * a floating pen case with the pens, and option panels that open as a sheet from the bottom.
 */
export default function InkToolbar({ sheet, onSheet, onBlock, sidebar, onSidebar, zoom, onZoom, onFitPage, onFitWidth, canUndo, canRedo, onUndo, onRedo, onFind, extraItems = [] }: Props) {
  const st = useTools();
  const recState = useRecorder();
  const pc = currentCase(st);
  const tool = currentTool(st);
  // First handwritten note on this device: ask how the user writes (can be changed any time from the pen case).
  useEffect(() => {
    // The note tour (first time) asks it itself.
    if (maybeTour('tourNote')) return;
    let asked = false;
    try { asked = !!localStorage.getItem('fingerChosen'); } catch { /* ignore */ }
    if (asked) return;
    const t = setTimeout(async () => {
      const i = await choose($t("Come scrivi su questo dispositivo?"), [
        { label: $t("Con la penna"), hint: $t("Il dito scorre e ingrandisce la pagina, il palmo non lascia segni") },
        { label: $t("Con il dito"), hint: $t("Il dito scrive; per scorrere usa due dita") },
      ]);
      if (i === null) return;
      setTools({ fingerDraws: i === 1 });
      try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
      void notify($t("Puoi cambiarlo quando vuoi da Altro > Penna/dito."));
    }, 600);
    return () => clearTimeout(t);
  }, []);
  const [open, setOpen] = useState<Sheet>('none');
  // A panel was closed: the pages renew their drawing canvas (see InkPage, liveKey).
  const wasOpen = useRef(false);
  useEffect(() => { if (open !== 'none') wasOpen.current = true; else if (wasOpen.current) { wasOpen.current = false; dispatchEvent(new Event('sheet-closed')); } }, [open]);
  const toggle = (p: Sheet) => setOpen(open === p ? 'none' : p);
  const [moreAll, setMoreAllState] = useState(() => { try { return localStorage.getItem('moreAll') === '1'; } catch { return false; } });
  const setMoreAll = (v: boolean) => { setMoreAllState(v); try { localStorage.setItem('moreAll', v ? '1' : '0'); } catch { /* ignore */ } };
  // 1.9.07: Android back closes the open panel of the bar (pen options, Altro…) before leaving the note.
  const openRef = useRef(open); openRef.current = open;
  useEffect(() => onBackKey(() => { if (openRef.current === 'none') return false; setOpen('none'); return true; }), []);
  // The tools that scroll (phone): «over» while some are hidden on the right, so the last one fades instead of being cut.
  // 1.9.07: the same on a bar at the side (column): the hidden tools are below, a fade and an arrow say so.
  const markOver = (el: HTMLElement) => {
    el.classList.toggle('over', el.scrollWidth > el.clientWidth + 1 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    el.classList.toggle('over-y', el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    el.classList.toggle('over-up', el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 2);
    const more = el.parentElement?.querySelector<HTMLElement>('.tb-more-y');
    if (more) more.hidden = !el.classList.contains('over-y');
  };
  const overRef = (el: HTMLDivElement | null) => { if (el) requestAnimationFrame(() => markOver(el)); };
  const [hidden, setHidden] = useState(loadBar);
  // "Dati" on a cartesian plane opens its table here.
  const [planeId, setPlaneId] = useState<string | null>(null);
  useEffect(() => { const f = (e: Event) => { setPlaneId((e as CustomEvent).detail); setOpen('planeData'); }; addEventListener('plane-edit', f); return () => removeEventListener('plane-edit', f); }, []);
  const { items: bar, pos, labels, merge } = useBar();
  // Free scrolling (the page can go past its edges): a switch in the bar, the same as in Settings → Gesti.
  const [free, setFree] = useState(() => getGestures().freeScroll);
  useEffect(() => { const f = () => setFree(getGestures().freeScroll); addEventListener('gestures-changed', f); return () => removeEventListener('gestures-changed', f); }, []);
  const freeToggle = () => {
    const on = !getGestures().freeScroll;
    setGestures({ ...getGestures(), freeScroll: on });
    toast(on ? $t("Scorrimento libero attivo: sposta il foglio in ogni direzione, anche oltre i bordi") : $t("Scorrimento libero spento: il foglio resta centrato"));
  };
  const ruler = useRuler();
  const rulerOn = ruler.on && ruler.kind === 'ruler';
  const squareOn = ruler.on && ruler.kind.startsWith('square');
  const protOn = ruler.on && ruler.kind === 'protractor';
  const magOn = useMag().on;
  const textSel = useTextSel();
  // Leaving the note, or picking a pen, goes back to writing.
  useEffect(() => () => setTextSel(false), []);
  useEffect(() => { if (textSel) setTextSel(false); }, [st.toolId]);
  // 1.9.07: «Promemoria» in the note's menu can open Inserisci straight away (it only said where to go).
  useEffect(() => { const f = () => { setHidden(false); setOpen('insert'); }; addEventListener('open-insert', f); return () => removeEventListener('open-insert', f); }, []);
  // Gestures and other screens can show / hide the bar.
  useEffect(() => {
    const t = () => setHidden((h) => { const n = !h; try { localStorage.setItem('toolbarHidden', n ? '1' : '0'); } catch { /* ignore */ } return n; });
    addEventListener('toolbar-toggle', t);
    return () => removeEventListener('toolbar-toggle', t);
  }, []);
  // Everything the bar can show. What is not on the bar is in "Altro" (more).
  const fingerToggle = () => {
    const on = !getTools().fingerDraws;
    setTools({ fingerDraws: on });
    try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
    toast(on ? $t("Ora scrivi anche col dito") : $t("Ora il dito scorre la pagina: scrivi con la penna"));
  };
  // Calculator: opened from the bar or from the note menu; results and graphs go on the page on screen.
  const [calc, setCalc] = useState(false);
  const [calcImage, setCalcImage] = useState<string | undefined>();
  const [calcText, setCalcText] = useState('');
  // Opened from the page: step by step ("Passo per passo") and/or with a place to write the result back.
  const [calcFrom, setCalcFrom] = useState<{ learn?: boolean; write?: object } | null>(null);
  // Reading the selected writing (it may still be going on when the calculator opens).
  const [calcReading, setCalcReading] = useState<string | null>(null);
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail; setCalcImage(d?.image); setCalcText(d?.text ?? ''); setCalcReading(d?.reading ?? null); setCalcFrom(d?.write || d?.learn ? { learn: d.learn, write: d.write } : null); setCalc(true); }; addEventListener('open-calc', f); return () => removeEventListener('open-calc', f); }, []);
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail as { reading: string; text: string }; setCalcReading((r) => { if (r === d.reading && d.text) setCalcText(d.text); return r === d.reading ? null : r; }); };
    addEventListener('calc-read', f); return () => removeEventListener('calc-read', f);
  }, []);
  // The "automatic" ink of this sheet (black on light paper, white on dark paper) and the paper colour, for
  // the colour dots and the stroke preview: they show what the pen really writes, whatever the app's theme.
  const inkAuto = sheet ? autoInk(sheet.paper) : '', paperBg = sheet?.paper.bg ?? '';
  useEffect(() => {
    const r = document.documentElement.style;
    if (inkAuto) { r.setProperty('--ink-auto', inkAuto); r.setProperty('--ink-paper', paperBg); } else { r.removeProperty('--ink-auto'); r.removeProperty('--ink-paper'); }
  }, [inkAuto, paperBg]);
  const { page: calcPage } = useCurrentPage(sheet?.id);
  const calcInsert = sheet ? (item: PageItem) => {
    const pageId = sheet.pages[Math.min(calcPage, sheet.pages.length - 1)].id;
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, item } }));
  } : undefined;
  const items: BarItem[] = [
    { id: 'finger', label: st.fingerDraws ? $t("Il dito scrive (tocca per scorrere col dito)") : $t("Il dito scorre (tocca per scrivere col dito)"), icon: st.fingerDraws ? <Hand size={20} /> : <PenLineIcon size={20} />, run: fingerToggle, on: st.fingerDraws, show: true },
    ...(['eraser', 'lasso', 'shapes'] as Kind[]).map((k): BarItem => {
      const t = toolOfKind(k)!;
      return { id: k, label: kindLabel(k) + (tool.id === t?.id ? $t(" — tocca di nuovo per le opzioni") : ''), icon: <KindIcon kind={k} size={20} />, on: tool.id === t?.id, show: !!sheet && !!t,
        run: () => { if (tool.id === t.id) toggle('tool'); else { selectTool(t.id); if (open === 'tool') setOpen('none'); } } };
    }),
    { id: 'pick', label: $t("Strumento al volo (senza cambiare il portapenne)"), icon: <PenToolIcon size={20} />, run: () => toggle('pick'), on: open === 'pick' || (!!st.extra && tool.id === st.extra.id), show: !!sheet },
    { id: 'search', label: $t("Cerca uno strumento"), icon: <Search size={20} />, run: () => toggle('search'), on: open === 'search', show: true },
    // 1.9.05: «Cerca nella nota» (Ctrl+F) is a tool too: Ia looked for it with «Cerca strumento» and did not find it.
    { id: 'find', label: $t("Cerca nella nota"), icon: <TextSearch size={20} />, run: () => { setOpen('none'); onFind?.(); }, show: !!onFind },
    { id: 'link', label: $t("Link"), icon: <Link2 size={20} />, run: () => toggle('link'), on: open === 'link', show: !!sheet },
    { id: 'plane', label: $t("Piano cartesiano"), icon: <ChartSpline size={20} />, run: () => toggle('plane'), on: open === 'plane', show: !!sheet },
    { id: 'float', label: $t("Finestra mobile (video e siti)"), icon: <PictureInPicture2 size={20} />, run: () => toggle('float'), on: open === 'float', show: true },
    { id: 'textsel', label: textSel ? $t("Seleziona testo del PDF: attivo (tocca per tornare a scrivere)") : $t("Seleziona testo del PDF"), icon: <TextSelect size={20} />, run: () => { const n = !textSel; setTextSel(n); if (n) toast($t("Trascina sul testo del PDF per evidenziarlo, sottolinearlo o copiarlo")); }, on: textSel, show: !!sheet && sheet.pages.some((p) => !!p.bg) },
    { id: 'highlights', label: $t("Evidenziature"), icon: <Highlighter size={20} />, run: () => toggle('highlights'), on: open === 'highlights', show: !!sheet },
    { id: 'signature', label: $t("Firma"), icon: <Signature size={20} />, run: () => toggle('signature'), on: open === 'signature', show: !!sheet },
    { id: 'undo', label: $t("Annulla"), icon: <Undo2 size={20} />, run: onUndo, disabled: !canUndo, show: true },
    { id: 'redo', label: $t("Ripeti"), icon: <Redo2 size={20} />, run: onRedo, disabled: !canRedo, show: true },
    { id: 'zoom', label: $t("Zoom {0}%: tocca per le opzioni", [Math.round(zoom * 100)]), icon: <>{getZoomPrefs().locked && <Lock size={11} />}{Math.round(zoom * 100)}%</>, run: () => toggle('zoom'), on: open === 'zoom', show: true },
    { id: 'freescroll', label: free ? $t("Scorrimento libero: attivo (tocca per spegnerlo)") : $t("Scorrimento libero: spento (tocca per attivarlo)"), icon: <Move size={20} />, run: freeToggle, on: free, show: true },
    { id: 'layers', label: $t("Livelli"), icon: <Layers size={20} />, run: () => toggle('layers'), on: open === 'layers', show: !!sheet },
    { id: 'pages', label: $t("Pagine (barra laterale)"), icon: <PanelLeft size={20} />, run: onSidebar, on: sidebar, show: !!sheet && sheet.format !== 'infinite' },
    { id: 'grid', label: $t("Tutte le pagine (griglia)"), icon: <LayoutGrid size={20} />, run: () => dispatchEvent(new Event('page-grid')), show: !!sheet && sheet.format !== 'infinite' },
    { id: 'paper', label: $t("Pagina e foglio"), icon: <Grid3x3 size={20} />, run: () => toggle('paper'), on: open === 'paper', show: !!sheet },
    { id: 'insert', label: $t("Inserisci"), icon: <SquarePlus size={20} />, run: () => toggle('insert'), on: open === 'insert', show: !!sheet },
    { id: 'textbox', label: $t("Casella di testo"), icon: <Type size={20} />, run: () => { setOpen('none'); startTextBox(); }, show: !!sheet },
    { id: 'record', label: recState.state !== 'idle' ? $t("Registrazione in corso") : $t("Registra audio"), icon: <Mic size={20} />, on: recState.state !== 'idle', show: !!sheet,
      run: () => { if (recState.state === 'idle') dispatchEvent(new Event('rec-start')); } },
    { id: 'calc', label: $t("Calcolatrice"), icon: <Calculator size={20} />, run: () => { setCalcImage(undefined); setCalc(true); }, on: calc, show: true },
    { id: 'ruler', label: $t("Righello"), icon: <Ruler size={20} />, run: () => toggleMeasure('ruler'), on: rulerOn, show: !!sheet },
    { id: 'square', label: $t("Squadra"), icon: <Triangle size={20} />, run: () => toggleMeasure('square45'), on: squareOn, show: !!sheet },
    { id: 'protractor', label: $t("Goniometro"), icon: <ProtractorIcon />, run: () => toggleMeasure('protractor'), on: protOn, show: !!sheet },
    { id: 'extend', label: $t("Allarga la pagina"), icon: <Maximize2 size={20} />, run: () => toggle('extend'), on: open === 'extend', show: !!sheet && sheet.format !== 'infinite' },
    { id: 'magnifier', label: $t("Lente per scrivere"), icon: <ZoomIn size={20} />, on: magOn, show: !!sheet, run: () => {
      if (getMag().on) { setMag({ on: false }); return; }
      const els = Array.from(document.querySelectorAll<HTMLElement>(`.ink-pages[data-block="${sheet!.id}"] .page-wrap`));
      const mid = innerHeight / 2;
      const el = els.find((x) => { const r = x.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; }) ?? els[0];
      setMag({ on: true, pageId: el?.dataset.pageId ?? sheet!.pages[0].id, x: 60, y: 120 });
    } },
    { id: 'timer', label: $t("Timer di studio"), icon: <TimerIcon size={20} />, run: () => dispatchEvent(new Event('open-timer')), show: true },
    { id: 'reading', label: $t("Modalità lettura e concentrazione"), icon: <BookOpen size={20} />, run: () => { document.documentElement.classList.add('reading'); void import('../access').then((m) => m.tip('reading', $t("Restano solo la pagina e il portapenne. Per far tornare le barre tocca la × in alto o la pagina con tre dita."))); }, show: true },
    ...extraItems.map((x) => ({ ...x, show: x.show ?? true })),
  ];
  // A finger held on an icon of the bar says its name (no names written under the icons: calmer); that tap does nothing else.
  const holdT = useRef(0), held = useRef(false);
  const holdName = (e: React.PointerEvent) => {
    held.current = false;
    const b = (e.target as HTMLElement).closest<HTMLElement>('button.tb');
    if (!b || e.pointerType === 'mouse') return;
    clearTimeout(holdT.current);
    holdT.current = window.setTimeout(() => { held.current = true; toast(b.getAttribute('aria-label') || b.title || ''); }, 500);
  };
  const holdEnd = () => clearTimeout(holdT.current);
  const hide = (h: boolean) => { setHidden(h); try { localStorage.setItem('toolbarHidden', h ? '1' : '0'); } catch { /* ignore */ } };
  // Leave room for the fixed bar at the top of the note.
  useEffect(() => {
    const el = document.documentElement;
    el.classList.remove('bar-top', 'bar-bottom', 'bar-left', 'bar-right');
    el.classList.toggle('topbar-on', !hidden);
    // One row on wide screens (CSS decides the width): the tools sit in the middle of the title row, like GoodNotes.
    el.classList.toggle('bar-merge', !hidden && pos === 'top' && merge);
    if (!hidden) el.classList.add(`bar-${pos}`);
    return () => el.classList.remove('topbar-on', 'reading', 'bar-top', 'bar-bottom', 'bar-left', 'bar-right', 'bar-merge');
  }, [hidden, pos, merge]);
  // The bar's width, so the tabs of the title row stop before it.
  const barEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = barEl.current;
    if (!b || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--tbw', b.getBoundingClientRect().width + 'px'));
    ro.observe(b);
    return () => { ro.disconnect(); document.documentElement.style.removeProperty('--tbw'); };
  }, [hidden, pos]);

  return (
    <>
      {calc && <Suspense fallback={null}><MathPanel key={calcText + (calcFrom ? '1' : '0')} onClose={() => { setCalc(false); setCalcImage(undefined); setCalcText(''); setCalcFrom(null); setCalcReading(null); }} onInsert={calcInsert} image={calcImage} initial={calcText} reading={!!calcReading}
        learnNow={calcFrom?.learn} onWrite={calcFrom?.write ? (text) => dispatchEvent(new CustomEvent('calc-write', { detail: { ...calcFrom.write, text } })) : undefined} /></Suspense>}
      {hidden ? (
        <button className={`bar-show at-${pos}`} onClick={() => hide(false)} aria-label={$t("Mostra barra strumenti")} title={$t("Mostra barra strumenti")}><ChevronDown size={18} /></button>
      ) : (
        <div ref={barEl} className={`ink-topbar at-${pos}${labels ? ' labels' : ''}`} onPointerDown={(e) => { e.stopPropagation(); holdName(e); }}
          onPointerUp={holdEnd} onPointerCancel={holdEnd} onPointerLeave={holdEnd} onClickCapture={(e) => { if (held.current) { held.current = false; e.preventDefault(); e.stopPropagation(); } }}>
          {/* A real bar, as before: the tools on the left (they scroll on a narrow screen), the zoom, "Altro" and the
              tool search always in view on the right. Each side keeps the order chosen in Settings. */}
          {(() => {
            const shown = items.filter((it) => it.show && bar.includes(it.id)).sort((x, y) => bar.indexOf(x.id) - bar.indexOf(y.id));
            const flat = pos === 'top' || pos === 'bottom';
            const btn = (it: BarItem) => (
              <button key={it.id} className={`tb${it.on ? ' on' : ''}${it.id === 'zoom' ? ' zoom' : ''}${flat && it.id === 'search' ? ' tb-search-ic' : ''}`} disabled={it.disabled} onClick={it.run} title={it.label} aria-label={it.label}>
                {labels ? <><span className="tb-ic">{it.icon}</span><span className="tb-l">{it.id === 'zoom' ? $t("Zoom") : barName(it.id, st.fingerDraws, it.label)}</span></> : it.icon}
              </button>
            );
            // The tools after the mark in Settings sit on the right; without the mark, the usual places.
            const cut = bar.indexOf(BAR_SPLIT);
            const right = (it: BarItem) => cut >= 0 ? bar.indexOf(it.id) > cut : barZone(it.id) === 'end';
            const left = shown.filter((it) => !right(it)), end = shown.filter(right);
            const search = flat && end.find((it) => it.id === 'search');
            const more = <button key="more" className={open === 'more' ? 'tb on' : 'tb'} onClick={() => toggle('more')} title={$t("Altri strumenti")} aria-label={$t("Altro")}>{labels ? <><span className="tb-ic"><MoreHorizontal size={20} /></span><span className="tb-l">{$t("Altro")}</span></> : <MoreHorizontal size={20} />}</button>;
            return <>
              <div className="tb-scroll" ref={overRef} onScroll={(e) => markOver(e.currentTarget)}>
                {left.map((it, i) => barZone(it.id) === 'start' && left[i + 1] && barZone(left[i + 1].id) !== 'start' ? <Fragment key={it.id}>{btn(it)}<span className="tb-gap fix" /></Fragment> : btn(it))}
              </div>
              {!flat && <button className="tb tb-more-y" hidden aria-label={$t("Altri strumenti più in basso")} title={$t("Altri strumenti più in basso")}
                onClick={(e) => { const sc = e.currentTarget.parentElement?.querySelector('.tb-scroll'); sc?.scrollBy({ top: sc.clientHeight * 0.8, behavior: 'smooth' }); }}><ChevronDown size={18} /></button>}
              <span className="tb-gap" />
              <span className="tb-zone end">
                {end.filter((it) => it !== search).map(btn)}
                {more}
                {search && <>
                  <BarSearch key="search" items={items} onOpen={() => setOpen('none')} up={pos === 'bottom'} onRun={(run) => { setOpen('none'); run(); }} onKind={(k) => { setOpen('none'); const t = toolOfKind(k); if (t) selectTool(t.id); else pickExtra(k); }} />
                  {btn(search)}
                </>}
              </span>
            </>;
          })()}
        </div>
      )}

      <button className="reading-exit" onClick={() => document.documentElement.classList.remove('reading')} aria-label={$t("Esci dalla modalità lettura")} title={$t("Esci dalla modalità lettura")}><X size={18} /></button>
      <PenCaseFloat pc={pc} tool={tool} ink={sheet ? autoInk(sheet.paper) : undefined} openTool={() => toggle('tool')} openCase={() => toggle('case')} openAdd={() => { if (caseFull(pc) && open !== 'add') { void import('../dialogs').then((d) => d.toast(caseFullMsg())); return; } toggle('add'); }} />

      {open !== 'none' && (
        <div className="sheet-backdrop" onPointerDown={() => setOpen('none')}>
          <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="panel-head">
              <b>{open === 'float' ? $t("Finestra mobile") : open === 'highlights' ? $t("Evidenziature") : open === 'planeData' ? $t("Dati del grafico") : open === 'search' ? $t("Cerca uno strumento") : open === 'link' ? $t("Link") : open === 'plane' ? $t("Piano cartesiano") : open === 'signature' ? $t("Firma") : open === 'insert' ? $t("Inserisci") : open === 'extend' ? $t("Allarga la pagina") : open === 'tool' ? kindLabel(tool.kind) : open === 'case' ? $t("Portapenne") : open === 'zoom' ? $t("Zoom") : open === 'layers' ? $t("Livelli") : open === 'more' ? $t("Altri strumenti") : open === 'pick' ? $t("Strumento al volo") : open === 'add' ? $t("Aggiungi al portapenne") : $t("Pagina e foglio")}</b>
              <button className="icon small" onClick={() => setOpen('none')} aria-label={$t("Chiudi")}><X size={18} /></button>
            </div>
            {open === 'tool' && <ToolEditor key={tool.id} tool={tool} canDelete={pc.tools.length > 1} onRemoved={() => setOpen('none')} />}
            {open === 'pick' && <ToolPicker onPick={(k) => { pickExtra(k); setOpen('tool'); }} />}
            {/* 1.9.07: «+» asks which tool to add (it used to add a ballpoint pen at once). */}
            {open === 'add' && <ToolPicker add onPick={(k) => { if (addTool(k)) setOpen('tool'); else { setOpen('none'); void import('../dialogs').then((d) => d.toast(caseFullMsg())); } }} />}
            {open === 'case' && <CaseEditor pc={pc} />}
            {open === 'paper' && sheet && <SheetEditor paper={sheet.paper} format={sheet.format} landscape={!!sheet.landscape} custom={sheet.custom} onChange={onSheet} />}
            {open === 'layers' && sheet && <LayersPanel block={sheet} onChange={onBlock} />}
            {open === 'zoom' && <ZoomPanel zoom={zoom} onZoom={onZoom} onFitPage={onFitPage} onFitWidth={onFitWidth} infinite={sheet?.format === 'infinite'} />}
            {open === 'extend' && sheet && <ExtendPanel block={sheet} onChange={onBlock} />}
            {open === 'insert' && sheet && <InsertPanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'search' && <ToolSearch items={items} onRun={(run) => { setOpen('none'); run(); }} onKind={(k) => { setOpen('none'); const t = toolOfKind(k); if (t) selectTool(t.id); else pickExtra(k); }} />}
            {open === 'float' && <FloatPanel onDone={() => setOpen('none')} />}
            {open === 'link' && sheet && <LinkPanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'plane' && sheet && <PlanePanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'highlights' && sheet && <Highlights block={sheet} onDone={() => setOpen('none')} />}
            {open === 'signature' && sheet && <SignaturePanel block={sheet} onDone={() => setOpen('none')} />}
            {open === 'planeData' && sheet && planeId && <PlaneData block={sheet} id={planeId} onChange={onBlock} />}
            {open === 'more' && (
              <div className="tool-grid">
                {/* In view: few tools in the bar, and here the way to choose them. */}
                <button className="chip tile-cust" onClick={() => { setOpen('none'); dispatchEvent(new CustomEvent('open-settings', { detail: 'toolbar' })); }}><SlidersHorizontal size={16} /> {$t("Modifica la barra: scegli quali strumenti tenere")}</button>
                {/* 1.9.04: «Nascondi la barra» was one more icon always in view; here it is one tap away (three fingers still work). */}
                <button className="chip tile-cust" onClick={() => { setOpen('none'); hide(true); }}><ChevronUp size={16} /> {$t("Nascondi la barra (per riaverla tocca la freccia in alto)")}</button>
                {/* 1.9.07: 24 tools at once were too many (the last row was off screen): the first groups are in view,
                    «Misura» and «Studio e vista» open with one more tap (remembered). */}
                {TOOL_GROUPS.map((g, gi) => {
                  const its = g.tools.map((t) => items.find((it) => it.id === t.id && it.show && !bar.includes(it.id))).filter(Boolean) as BarItem[];
                  if (gi >= 4 && !moreAll) {
                    if (gi !== 4) return null;
                    const rest = TOOL_GROUPS.slice(4).flatMap((x) => x.tools).filter((t) => items.some((it) => it.id === t.id && it.show && !bar.includes(it.id))).length;
                    return rest ? <button key="more-all" className="chip tile-cust" onClick={() => setMoreAll(true)}><ChevronDown size={16} /> {$t("Altri strumenti: misura, studio e vista ({0})", [rest])}</button> : null;
                  }
                  return its.length ? (
                    <div key={g.name} className="tool-group">
                      <p className="panel-label">{g.name}</p>
                      <div className="tiles">
                        {its.map((it) => (
                          <button key={it.id} className={it.on ? 'tile on' : 'tile'} disabled={it.disabled} onClick={() => { setOpen('none'); it.run(); }} aria-label={it.label} title={it.label}>
                            {TOOL_ICONS[it.id] ?? it.icon}<span>{toolInfo(it.id)?.short ?? it.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const kindLabel = (k: Kind) => KINDS.find((x) => x.id === k)!.label;

/** The short name under a bar icon (the pen / finger switch says what the finger does now). */
function barName(id: string, fingerDraws: boolean, label: string) {
  if (id === 'finger') return fingerDraws ? $t("Dito scrive") : $t("Dito scorre");
  return toolInfo(id)?.short ?? label;
}

export interface BarItem { id: string; label: string; icon: React.ReactNode; run: () => void; on?: boolean; disabled?: boolean; show?: boolean }

/** The floating pen case: drag it by its handle, turn it vertical, or shrink it to one round button. */
function PenCaseFloat({ pc, tool, ink, openTool, openCase, openAdd }: { pc: PenCase; tool: PenTool; ink?: string; openTool: () => void; openCase: () => void; openAdd: () => void }) {
  const [fl, setFl] = useState<Float>(loadFloat);
  const box = useRef<HTMLDivElement>(null);
  const flRef = useRef(fl);
  // While it is dragged the case is moved directly on screen (no redraw of its tools at every frame):
  // flRef holds the live position, the state catches up when it is let go.
  const dragging = useRef(false);
  if (!dragging.current) flRef.current = fl;

  /**
   * The case never covers the note's header or the tool bar (wherever the bar is: top, bottom, left, right),
   * nor the tab that shows the bar again: it is pushed just outside them, on the nearest free side.
   */
  /** The free band between the bars that cross the screen (ceiling and floor), and the small bars inside it. */
  /** Its size on screen: with the interface scaled (Settings → Aspetto) it is drawn bigger than it is laid out. */
  const shown = () => {
    const el = box.current, k = getAccess().ui / 100;
    return { w: (el?.offsetWidth ?? 60) * k, h: (el?.offsetHeight ?? 60) * k };
  };
  const lanes = () => {
    let top = 4, bottom = innerHeight - 4;
    const small: DOMRect[] = [];
    document.querySelectorAll<HTMLElement>('.editor > header.bar, .ink-topbar, .bar-show').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) return; // hidden (reading mode)
      if (b.width >= innerWidth * 0.6 && b.height < innerHeight / 3) {
        if (b.top + b.height / 2 < innerHeight / 2) top = Math.max(top, b.bottom + 4); else bottom = Math.min(bottom, b.top - 4);
      } else small.push(b);
    });
    return { top, bottom, small };
  };
  const avoidBars = (x: number, y: number, w: number, h: number): [number, number] => {
    // 1.9.05 (Ia: «si muove in modo strano, specialmente quando viene spostato in alto»): the bars that cross the
    // screen (the note's header, the tool bar at the top or at the bottom) are a ceiling or a floor: pushed up
    // against them the case slides along under them, it no longer jumps to the nearest free side of each bar.
    const { top, bottom, small } = lanes();
    if (bottom - top >= h) y = Math.min(Math.max(y, top), bottom - h);
    for (let pass = 0; pass < 2; pass++) {
      for (const b of small) {
        if (x >= b.right || x + w <= b.left || y >= b.bottom || y + h <= b.top) continue;
        const opts: [number, number][] = [];
        if (b.bottom + 4 + h <= bottom) opts.push([x, b.bottom + 4]);
        if (b.top - 4 - h >= top) opts.push([x, b.top - 4 - h]);
        if (b.right + 4 + w <= innerWidth - 4) opts.push([b.right + 4, y]);
        if (b.left - 4 - w >= 4) opts.push([b.left - 4 - w, y]);
        if (opts.length) [x, y] = opts.sort((p, q) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y))[0];
      }
    }
    return [x, y];
  };
  // Keep it fully on screen (also after expanding, rotating or turning the tablet), and off the bars.
  const clamp = (f: Float): Float => {
    const el = box.current;
    const { w, h } = shown();
    // Never moved by hand: in the middle of its own note (split screen: before it was across the two notes).
    const pane = el?.closest('.pane')?.getBoundingClientRect();
    let x = f.x < 0 ? Math.max(4, pane && pane.width > w + 8 ? pane.left + (pane.width - w) / 2 : (innerWidth - w) / 2) : Math.min(Math.max(4, f.x), Math.max(4, innerWidth - w - 4));
    let y = f.y < 0 ? Math.max(4, innerHeight - h - 16) : Math.min(Math.max(4, f.y), Math.max(4, innerHeight - h - 4));
    [x, y] = avoidBars(x, y, w, h);
    // Half a pixel of tolerance: a position that changes by a hair at each drawing would redraw forever.
    return Math.abs(x - f.x) < 0.5 && Math.abs(y - f.y) < 0.5 ? f : { ...f, x, y };
  };
  // Only when its tools do not fit (narrow phone) does a sideways swipe scroll them; otherwise any swipe on the
  // case moves it (before, a sideways swipe was taken by the browser and the case stopped halfway).
  // 1.9.08 (Ia): the tools are in a strip of their own that scrolls (lying or standing) when they do not fit on the
  // screen; the handle, the case's letter, «+» and «Riduci» stay where they are.
  const strip = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && !fl.collapsed) {
      // Standing, the case is never taller than the band between the bars (with the interface scale applied).
      const k = el.offsetHeight ? el.getBoundingClientRect().height / el.offsetHeight || 1 : 1;
      const mh = fl.vertical ? `${Math.max(120, Math.floor((lanes().bottom - lanes().top) / k))}px` : '';
      if (el.style.maxHeight !== mh) el.style.maxHeight = mh;
    }
    const st = strip.current;
    const sc = !!st && !fl.collapsed && (fl.vertical ? st.scrollHeight > st.clientHeight + 1 : st.scrollWidth > st.clientWidth + 1);
    if (sc !== scrolls) setScrolls(sc);
    if (st) edges();
    if (dragging.current) { place(flRef.current.x, flRef.current.y); return; }
    const c = clamp(fl);
    if (c !== fl) setFl(c);
  });
  useEffect(() => {
    const onResize = () => setFl((f) => clamp(loadFloat().x < 0 ? { ...f, x: -1 } : f));
    // The hand was chosen (Settings or first launch): the pen case moved to the free hand's side.
    const onReset = () => setFl(clamp(loadFloat()));
    addEventListener('resize', onResize);
    addEventListener('pencase-reset', onReset);
    // The bar was shown, hidden or moved to another side: step out of its way.
    const obs = new MutationObserver(() => { if (!dragging.current) setFl((f) => clamp(f)); });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const pane = box.current?.closest('.pane');
    const ro = pane && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (!dragging.current && loadFloat().x < 0) onResize(); }) : null;
    if (pane) ro?.observe(pane);
    return () => { ro?.disconnect(); removeEventListener('resize', onResize); removeEventListener('pencase-reset', onReset); obs.disconnect(); };
  }, []);
  const save = (f: Float) => { flRef.current = f; setFl(f); saveFloat(f); };
  useEffect(() => {
    const rot = () => save({ ...flRef.current, vertical: !flRef.current.vertical, tips: undefined });
    addEventListener('pencase-rotate', rot);
    return () => removeEventListener('pencase-rotate', rot);
  }, []);

  // Turning is shown as a short rotation (from the old direction of the tips to the new one) around the point
  // held, instead of a jump from one shape to the other.
  const tipsOf = (f: Float) => (f.tips && (f.vertical ? f.tips === 'left' || f.tips === 'right' : f.tips === 'up' || f.tips === 'down') ? f.tips : f.vertical ? 'left' : 'up');
  const prevTips = useRef<string>(tipsOf(fl) + (fl.collapsed ? 'c' : ''));
  const turnOrigin = useRef<string | null>(null);
  useLayoutEffect(() => {
    const now = tipsOf(fl) + (fl.collapsed ? 'c' : '');
    const before = prevTips.current;
    prevTips.current = now;
    if (before === now || fl.collapsed || before.endsWith('c') || !box.current?.animate) return;
    const ang: Record<string, number> = { up: 0, right: 90, down: 180, left: 270 };
    let delta = ang[now] - ang[before];
    if (delta > 180) delta -= 360;
    if (delta <= -180) delta += 360;
    if (!delta) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    box.current.style.transformOrigin = turnOrigin.current ?? 'center';
    box.current.animate([{ transform: `rotate(${-delta}deg) scale(0.94)`, opacity: 0.6 }, { transform: 'none', opacity: 1 }],
      { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    turnOrigin.current = null;
  });

  // Dragging: by the handle, or by the round button when shrunk (a short tap opens it instead).
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean; raf?: number; last?: [number, number]; turned?: number } | null>(null);
  const down = (e: React.PointerEvent) => {
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    drag.current = { dx: e.clientX - flRef.current.x, dy: e.clientY - flRef.current.y, sx: e.clientX, sy: e.clientY, moved: false };
  };
  /** Puts the case at the finger's place now, on screen only (no redraw). */
  const place = (x: number, y: number) => {
    const f = clamp({ ...flRef.current, x: Math.max(4, x), y: Math.max(4, y) });
    flRef.current = f;
    const el = box.current;
    if (el) { el.style.left = `${f.x}px`; el.style.top = `${f.y}px`; }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
    // A finger or pen leaving the screen can report positions outside it: keep the case at the edge it reached
    // (negative values mean "default place", so they must never come from a drag).
    const cx = Math.min(Math.max(e.clientX, 0), innerWidth), cy = Math.min(Math.max(e.clientY, 0), innerHeight);
    if (!d.moved) return;
    dragging.current = true;
    // It turns while being dragged, but only when it is pushed on against the left or right edge (it stands up) or,
    // standing, against the bottom (it lies down): before 1.9.05 the finger near an edge was enough, so a case held
    // by its handle on the left (always, on a phone) stood up as soon as it was moved. In a corner it keeps the way
    // it is, and it never turns twice within a moment: no flapping back and forth.
    const f0 = flRef.current;
    let turn: Float | null = null;
    const now = performance.now();
    if (!f0.collapsed && now - (d.turned ?? 0) > 350) {
      const { w: w0, h: h0 } = shown(), push = 32, far = 150;
      const wx = cx - d.dx, wy = cy - d.dy;
      // Pushed on = the finger is near that edge AND past where the case can follow (both: on a phone the case is
      // almost as wide as the screen, so a small move sideways is already "past").
      const near = 84;
      // Held by the handle at its end the case cannot get past the edge: the finger at the very edge counts too.
      const edge = 24;
      // 1.9.06 (Ia): it is the case that comes near the edge, not the finger holding it. A case that fits with room to
      // spare turns as soon as its side reaches the edge, wherever it is held; one almost as wide (or tall) as the
      // screen (a phone) still has to be pushed on, or it would turn at once.
      const touch = 14;
      const roomX = w0 < innerWidth - 2 * near, roomY = h0 < innerHeight - 2 * near;
      const pushL = roomX ? wx < 4 + touch : cx < near && (wx < 4 - push || cx < edge);
      const pushR = roomX ? wx + w0 > innerWidth - 4 - touch : cx > innerWidth - near && (wx + w0 > innerWidth - 4 + push || cx > innerWidth - edge);
      // Against the bottom only a standing case lies down, and only when pushed on there (a tall case dropped near
      // the bottom must not lie down again at once).
      const pushB = f0.vertical && cy > innerHeight - near && (wy + h0 > innerHeight - 4 + push || cy > innerHeight - edge);
      if ((pushL || pushR) && pushB) turn = null;
      else if (pushL && !(f0.vertical && f0.tips === 'right')) turn = { ...f0, vertical: true, tips: 'right' };
      else if (pushR && !(f0.vertical && f0.tips === 'left')) turn = { ...f0, vertical: true, tips: 'left' };
      else if (pushB && f0.vertical) turn = { ...f0, vertical: false, tips: 'up' };
      else if (f0.vertical && wx > far && wx + w0 < innerWidth - far) turn = { ...f0, vertical: false, tips: 'up' };
    }
    if (turn) {
      if (d.raf) { cancelAnimationFrame(d.raf); d.raf = 0; }
      d.turned = now;
      const { w, h } = shown();
      // Sizes swap: hold it by the same place along its length.
      const along = f0.vertical ? d.dy / Math.max(1, h) : d.dx / Math.max(1, w);
      const across = f0.vertical ? d.dx / Math.max(1, w) : d.dy / Math.max(1, h);
      const nw = h, nh = w;
      if (turn.vertical) { d.dx = across * nw; d.dy = along * nh; } else { d.dx = along * nw; d.dy = across * nh; }
      turnOrigin.current = `${Math.round(d.dx)}px ${Math.round(d.dy)}px`;
      let f = { ...turn, x: Math.max(4, cx - d.dx), y: Math.max(4, cy - d.dy) };
      // 1.9.06: held far from the edge, the turned case stays against the edge it reached (not under the finger),
      // and goes on following the finger from there.
      if (turn.vertical !== f0.vertical && turn.vertical) {
        const ex = turn.tips === 'right' ? 4 : innerWidth - 4 - nw;
        f = { ...f, x: ex }; d.dx = cx - ex;
      }
      flRef.current = f;
      setFl(f); // the layout effect keeps it on screen once it has its new size
      return;
    }
    // One position per frame (pointer events come faster than the screen on tablets with a pen).
    d.last = [cx, cy];
    if (!d.raf) d.raf = requestAnimationFrame(() => { const q = drag.current; if (!q?.last) return; q.raf = 0; place(q.last[0] - q.dx, q.last[1] - q.dy); });
  };
  /** The last position not drawn yet is applied at once when the case is let go. */
  const flush = () => {
    const d = drag.current;
    dragging.current = false;
    if (!d) return;
    if (d.raf) { cancelAnimationFrame(d.raf); d.raf = 0; }
    if (d.last) place(d.last[0] - d.dx, d.last[1] - d.dy);
  };
  const up = (tapOpens: boolean) => () => {
    flush();
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && tapOpens) save({ ...flRef.current, collapsed: false });
    else if (d?.moved && !flRef.current.collapsed) save(orient(flRef.current));
    else save(flRef.current);
  };

  const tips = tipsOf(fl);
  /**
   * When it is let go it keeps the way it has while being dragged (1.9.05: before, a case dropped near an edge or
   * near the top turned again by itself, even upside down under the bar). Only the tips are set: standing, they
   * point into the page (away from the nearer side); lying, they point up.
   */
  const orient = (f: Float): Float => {
    const el = box.current;
    if (!el) return f;
    const r = el.getBoundingClientRect();
    const tips: Float['tips'] = f.vertical ? (r.left + r.width / 2 < innerWidth / 2 ? 'right' : 'left') : 'up';
    return f.tips === tips ? f : { ...f, tips };
  };
  const tap = (t: PenTool) => (t.id === tool.id ? openTool() : selectTool(t.id));
  const extraT = useTools().extra;
  // The whole case can be dragged, also with a finger (the handle alone is too small to hit with it):
  // a press that moves more than a few pixels moves the case; a short tap still picks the tool.
  // 1.9.08: on the tools, a swipe along the case scrolls them (when they do not fit), a swipe across it moves the case;
  // holding a tool still for a moment picks it up, and it is put in another place by dragging it along the case.
  type Pend = { id: number; sx: number; sy: number; tid?: string; inStrip: boolean; sl: number; st: number; mode?: 'scroll' | 'sort'; timer?: number; lx?: number; ly?: number };
  const pend = useRef<Pend | null>(null);
  const noClick = useRef(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const [sorting, setSorting] = useState<string | null>(null);
  const orderRef = useRef<string[] | null>(null);
  const auto = useRef(0);
  /** Shows a soft edge on the side where more tools are hidden. */
  const edges = () => {
    const st = strip.current;
    if (!st) return;
    const v = !!flRef.current.vertical;
    const pos = v ? st.scrollTop : st.scrollLeft, max = v ? st.scrollHeight - st.clientHeight : st.scrollWidth - st.clientWidth;
    st.classList.toggle('more-before', max > 1 && pos > 1);
    st.classList.toggle('more-after', max > 1 && pos < max - 1);
  };
  const along = (x: number, y: number) => (flRef.current.vertical ? y : x);
  /** Where the tool held would go, from the finger's place along the strip (natural places, not the moved ones). */
  const sortAt = (x: number, y: number) => {
    const st = strip.current, p = pend.current;
    if (!st || !p?.tid) return;
    const v = !!flRef.current.vertical, r = st.getBoundingClientRect();
    const k = (v ? r.height / (st.offsetHeight || 1) : r.width / (st.offsetWidth || 1)) || 1;
    const btns = [...st.querySelectorAll<HTMLElement>('[data-tid]')];
    const start = (v ? r.top : r.left) - (v ? st.scrollTop : st.scrollLeft) * k;
    const mid = (b: HTMLElement) => start + ((v ? b.offsetTop : b.offsetLeft) + (v ? b.offsetHeight : b.offsetWidth) / 2) * k;
    const pos = along(x, y);
    const others = btns.filter((b) => b.dataset.tid !== p.tid);
    const idx = others.filter((b) => mid(b) < pos).length;
    const cur = orderRef.current ?? pc.tools.map((t) => t.id);
    const ids = cur.filter((id) => id !== p.tid);
    ids.splice(idx, 0, p.tid);
    if (ids.join() !== cur.join()) { orderRef.current = ids; setOrder(ids); }
    // The tool held follows the finger.
    const held = btns.find((b) => b.dataset.tid === p.tid);
    if (held) held.style.transform = `translate${v ? 'Y' : 'X'}(${(pos - mid(held)) / k}px) scale(1.12)`;
  };
  // After the order changed, the held tool is placed under the finger again (its natural place moved).
  useLayoutEffect(() => { const p = pend.current; if (p?.mode === 'sort' && p.lx != null) sortAt(p.lx, p.ly!); }, [order]);
  /** Near the ends of the strip, while a tool is held, the strip scrolls by itself. */
  const autoScroll = () => {
    cancelAnimationFrame(auto.current);
    const step = () => {
      const st = strip.current, p = pend.current;
      if (!st || p?.mode !== 'sort' || p.lx == null) return;
      const v = !!flRef.current.vertical, r = st.getBoundingClientRect(), pos = along(p.lx, p.ly!);
      const a = v ? r.top : r.left, b = v ? r.bottom : r.right, zone = 36;
      const sp = pos < a + zone ? -Math.ceil((a + zone - pos) / 4) : pos > b - zone ? Math.ceil((pos - b + zone) / 4) : 0;
      if (sp) {
        if (v) st.scrollTop += sp; else st.scrollLeft += sp;
        sortAt(p.lx, p.ly!);
        edges();
      }
      auto.current = requestAnimationFrame(step);
    };
    auto.current = requestAnimationFrame(step);
  };
  const endSort = (keep: boolean) => {
    const p = pend.current;
    cancelAnimationFrame(auto.current);
    strip.current?.querySelectorAll<HTMLElement>('[data-tid]').forEach((b) => { b.style.transform = ''; });
    const ids = orderRef.current;
    orderRef.current = null;
    setOrder(null); setSorting(null);
    if (keep && p?.tid && ids) moveTool(p.tid, ids.indexOf(p.tid));
  };
  const caseDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    const st = strip.current;
    const inStrip = !!st && st.contains(e.target as Node);
    const tid = inStrip ? (e.target as HTMLElement).closest<HTMLElement>('[data-tid]')?.dataset.tid : undefined;
    if (pend.current?.timer) clearTimeout(pend.current.timer);
    const p: Pend = { id: e.pointerId, sx: e.clientX, sy: e.clientY, tid, inStrip, sl: st?.scrollLeft ?? 0, st: st?.scrollTop ?? 0 };
    if (tid && e.button === 0) {
      p.timer = window.setTimeout(() => {
        if (pend.current !== p || p.mode || drag.current) return;
        p.mode = 'sort'; p.lx = p.sx; p.ly = p.sy;
        noClick.current = true;
        try { box.current?.setPointerCapture(p.id); } catch { /* ignore */ }
        try { navigator.vibrate?.(12); } catch { /* ignore */ }
        orderRef.current = pc.tools.map((t) => t.id);
        setSorting(tid);
        autoScroll();
      }, 420);
    }
    pend.current = p;
  };
  const caseMove = (e: React.PointerEvent) => {
    const p = pend.current;
    if (p && p.id === e.pointerId) {
      if (p.mode === 'sort') { p.lx = e.clientX; p.ly = e.clientY; sortAt(e.clientX, e.clientY); return; }
      if (p.mode === 'scroll') {
        const st = strip.current;
        if (st) { if (flRef.current.vertical) st.scrollTop = p.st - (e.clientY - p.sy); else st.scrollLeft = p.sl - (e.clientX - p.sx); edges(); }
        return;
      }
    }
    if (p && p.id === e.pointerId && !drag.current && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) {
      clearTimeout(p.timer);
      try { box.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      noClick.current = true;
      const dAlong = Math.abs(along(e.clientX - p.sx, e.clientY - p.sy)), dAcross = Math.abs(flRef.current.vertical ? e.clientX - p.sx : e.clientY - p.sy);
      if (p.inStrip && scrolls && dAlong >= dAcross) { p.mode = 'scroll'; p.sx = e.clientX; p.sy = e.clientY; return; }
      drag.current = { dx: p.sx - flRef.current.x, dy: p.sy - flRef.current.y, sx: p.sx, sy: p.sy, moved: true };
    }
    if (drag.current && (!p || p.id === e.pointerId)) move(e);
  };
  const caseUp = (e: React.PointerEvent) => {
    const p = pend.current;
    if (p?.id !== e.pointerId) return;
    clearTimeout(p.timer);
    pend.current = null;
    if (p.mode === 'sort') { pend.current = p; endSort(e.type === 'pointerup'); pend.current = null; }
    if (drag.current) { flush(); drag.current = null; save(orient(flRef.current)); }
    else dragging.current = false;
    // The click that follows the end of a drag must not pick a tool.
    if (noClick.current) setTimeout(() => { noClick.current = false; }, 50);
  };

  // While writing with the pen under the case (or a finger/mouse drawing), the case turns half transparent so the page shows through.
  useEffect(() => {
    let down = false;
    const set = (on: boolean) => box.current?.classList.toggle('under', on);
    const over = (e: PointerEvent) => {
      const r = box.current?.getBoundingClientRect();
      return !!r && e.clientX > r.left - 10 && e.clientX < r.right + 10 && e.clientY > r.top - 10 && e.clientY < r.bottom + 10;
    };
    const d = (e: PointerEvent) => { down = !box.current?.contains(e.target as Node); if (down) set(over(e)); };
    const m = (e: PointerEvent) => { if (down) set(over(e)); };
    const u = () => { down = false; set(false); };
    addEventListener('pointerdown', d, true); addEventListener('pointermove', m, true);
    addEventListener('pointerup', u, true); addEventListener('pointercancel', u, true);
    return () => { removeEventListener('pointerdown', d, true); removeEventListener('pointermove', m, true); removeEventListener('pointerup', u, true); removeEventListener('pointercancel', u, true); };
  }, []);
  if (fl.collapsed) {
    return (
      <div ref={box} className="pencase mini" style={{ left: flRef.current.x, top: flRef.current.y }} onPointerDown={down} onPointerMove={move} onPointerUp={up(true)} onPointerCancel={up(false)}
        title={$t("Portapenne: tocca per aprire, trascina per spostare")}>
        <KindIcon kind={tool.kind} size={22} />
        {!['eraser', 'lasso', 'laser'].includes(tool.kind) && <span className="dot-color" style={{ background: tool.color === 'ink' ? ink ?? 'var(--ink-auto, var(--text))' : tool.color }} />}
      </div>
    );
  }
  return (
    <div ref={box} className={`pencase${fl.vertical ? ' vertical' : ''} tips-${tips}${scrolls ? ' scrolls' : ''}`} style={{ left: flRef.current.x, top: flRef.current.y }}
      onPointerDown={caseDown} onPointerMove={caseMove} onPointerUp={caseUp} onPointerCancel={caseUp}
      onClickCapture={(e) => { if (noClick.current) { e.preventDefault(); e.stopPropagation(); noClick.current = false; } }}>
      <span className="grip" onPointerDown={down} onPointerMove={move} onPointerUp={up(false)} onPointerCancel={up(false)} title={$t("Trascina")}><GripVertical size={16} /></span>
      <button className="pc-name" onClick={openCase} title={$t("Portapenne")}>{pc.name.slice(0, 1).toUpperCase()}</button>
      <div ref={strip} className={`pc-tools${sorting ? ' sorting' : ''}`} onScroll={edges} onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => { const st = strip.current; if (!st || !scrolls) return; if (fl.vertical) st.scrollTop += e.deltaY || e.deltaX; else st.scrollLeft += e.deltaX || e.deltaY; edges(); }}>
        {(order ? order.map((id) => pc.tools.find((t) => t.id === id)).filter((t): t is PenTool => !!t) : pc.tools).map((t) =>
          <ToolButton key={t.id} t={t} tid={t.id} lifted={t.id === sorting} on={t.id === tool.id} ink={ink} left={!!fl.vertical} dir={tips} onClick={() => tap(t)} />)}
      </div>
      {/* The tool picked "al volo" from the bar: shown here while it is in use, it is not part of the case. */}
      {extraT && <span className="pc-temp" title={$t("Strumento al volo")}><ToolButton t={extraT} on={extraT.id === tool.id} ink={ink} left={!!fl.vertical} dir={tips} onClick={() => tap(extraT)} /></span>}
      <button className={`pen-btn add${pc.tools.length >= MAX_CASE_TOOLS ? ' full' : ''}`} onClick={openAdd} title={pc.tools.length >= MAX_CASE_TOOLS ? caseFullMsg() : $t("Aggiungi")} aria-label={$t("Aggiungi strumento")}><Plus size={18} /></button>
      <button className="pen-btn small" onClick={() => save({ ...fl, collapsed: true })} title={$t("Riduci")} aria-label={$t("Riduci portapenne")}><Minimize2 size={15} /></button>
    </div>
  );
}

function ToolButton({ t, on, onClick, ink, left, dir, tid, lifted }: { t: PenTool; on: boolean; onClick: () => void; ink?: string; left?: boolean; dir?: 'up' | 'down' | 'left' | 'right'; tid?: string; lifted?: boolean }) {
  const color = t.color === 'ink' ? ink ?? 'var(--ink-auto, var(--text))' : t.color;
  return (
    <button data-tid={tid} className={`pen-btn art${on ? ' on' : ''}${lifted ? ' lifted' : ''}`} onClick={onClick} title={`${kindLabel(t.kind)} ${fmtSize(t)}${on ? $t(' — tocca di nuovo per le opzioni') : ''}`} aria-label={kindLabel(t.kind)} style={{ '--ink': color } as React.CSSProperties}>
      <PenArt kind={t.kind} color={t.color} ink={ink} left={left} dir={dir} />
      {t.kind !== 'lasso' && t.kind !== 'laser' && <SizeDot mm={t.sizeMode === 'screen' ? (t.px ?? 3) / 3.8 : t.mm} color={t.color} ink={ink} eraser={t.kind === 'eraser'} />}
    </button>
  );
}

function ZoomPanel({ zoom, onZoom, onFitPage, onFitWidth, infinite }: { zoom: number; onZoom: (z: number) => void; onFitPage?: () => void; onFitWidth?: () => void; infinite?: boolean }) {
  const zp = useZoomPrefs();
  const [pv, setPv] = useState(getPageView);
  const [editing, setEditing] = useState(false);
  const [fav, setFav] = useState('');
  const [free, setFree] = useState(() => getGestures().freeScroll);
  const pct = Math.round(zoom * 100);
  const favNum = parseInt(fav, 10);
  const favOk = favNum >= MIN_PCT && favNum <= MAX_PCT;
  // 1.9.05 (Ia: «roba decentrata e poco chiara»): one centred column. How big (− number +, in a card), the quick
  // sizes in one row like «Pagine visibili», the favourites with «Modifica» in their heading, then the switches;
  // «Come si usa» closed. The 100% chip is not repeated (it is among the favourites and the quick sizes).
  return (
    <div className="zoom-panel">
      <div className="zoom-main">
        <button className="zbig" disabled={zp.locked || zoom <= MIN_PCT / 100 + 1e-6} onClick={() => onZoom(zoom / 1.25)} aria-label={$t("Riduci zoom")} title={$t("Riduci zoom")}><Minus size={22} /></button>
        <label className="zoom-num">
          <input className="num" type="number" inputMode="numeric" min={MIN_PCT} max={MAX_PCT} value={pct} disabled={zp.locked} aria-label={$t("Zoom in percentuale")}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => { const v = parseInt(e.target.value, 10); if (v >= MIN_PCT && v <= MAX_PCT) onZoom(v / 100); }} />
          <span aria-hidden="true">%</span>
        </label>
        <button className="zbig" disabled={zp.locked || zoom >= MAX_PCT / 100 - 1e-6} onClick={() => onZoom(zoom * 1.25)} aria-label={$t("Aumenta zoom")} title={$t("Aumenta zoom")}><Plus size={22} /></button>
      </div>
      {zp.locked && <p className="zoom-locked"><Lock size={13} /> {$t("Lo zoom è bloccato: sbloccalo qui sotto per cambiarlo")}</p>}
      <div className="seg full zoom-fit">
        <button className={pct === 100 ? 'on' : ''} disabled={zp.locked} onClick={() => onZoom(1)}>100%</button>
        <button disabled={zp.locked} onClick={() => (onFitWidth ? onFitWidth() : onZoom(1))}>{$t("Larghezza")}</button>
        {!infinite && onFitPage && <button disabled={zp.locked} onClick={onFitPage}>{$t("Pagina intera")}</button>}
      </div>
      <div className="zoom-head">
        <p className="panel-label">{$t("Preferiti")}</p>
        <button className="text-btn" onClick={() => setEditing(!editing)}>{editing ? $t("Fatto") : $t("Modifica")}</button>
      </div>
      <div className="zoom-favs">
        {zp.presets.map((p) => (
          <button key={p} className={pct === p && !editing ? 'chip on' : 'chip'} disabled={zp.locked && !editing}
            onClick={() => (editing ? setZoomPrefs({ presets: zp.presets.filter((x) => x !== p) }) : onZoom(p / 100))}
            aria-label={editing ? $t("Togli {0}% dai preferiti", [p]) : `${p}%`}>
            {p}%{editing && <X size={12} />}
          </button>
        ))}
      </div>
      {editing && <div className="zoom-add">
        <input className="num" type="number" min={MIN_PCT} max={MAX_PCT} placeholder={String(pct)} value={fav} aria-label={$t("Nuovo preferito in percentuale")}
          onChange={(e) => setFav(e.target.value)} />
        <span>%</span>
        <button className="chip" disabled={(!favOk && fav !== '') || zp.presets.includes(favOk ? favNum : pct)} onClick={() => { setZoomPrefs({ presets: [...zp.presets, favOk ? favNum : pct].sort((x, y) => x - y) }); setFav(''); }}>
          <Plus size={12} /> {$t("Aggiungi")}</button>
      </div>}
      {!infinite && <>
        <p className="panel-label">{$t("Pagine visibili")}</p>
        <div className="seg full">
          {([1, 2, 4] as const).map((v) => <button key={v} className={pv === v ? 'on' : ''} onClick={() => { setPv(v); setPageView(v); }}>{v === 1 ? $t("Una") : v === 2 ? $t("Due") : $t("Quattro")}</button>)}
        </div>
      </>}
      <label className="opt">
        <span className="opt-l"><span>{$t("Blocca lo zoom")}</span><small>{zp.locked ? $t("Bloccato: con due dita la pagina si sposta soltanto") : $t("Con due dita la pagina non si ingrandisce per sbaglio")}</small></span>
        <input type="checkbox" className="switch" checked={zp.locked} onChange={() => setZoomPrefs({ locked: !zp.locked })} />
      </label>
      <label className="opt">
        <span className="opt-l"><span>{$t("Scorrimento libero")}</span><small>{$t("Il foglio si sposta in ogni direzione, anche oltre i bordi")}</small></span>
        <input type="checkbox" className="switch" checked={free} onChange={(e) => { setFree(e.target.checked); setGestures({ ...getGestures(), freeScroll: e.target.checked }); }} />
      </label>
      <details className="how-to">
        <summary>{$t("Come si usa")}</summary>
        <ul>
          <li>{$t("Due dita sul foglio: allargale per ingrandire, avvicinale per rimpicciolire.")}</li>
          <li>{$t("Nella barra la percentuale apre questo pannello; qui − e + cambiano lo zoom un passo alla volta.")}</li>
          <li>{$t("Ctrl e rotella del mouse (o Ctrl + e Ctrl −) sul PC.")}</li>
          <li>{$t("Zoom dal {0}% al {1}%.", [MIN_PCT, MAX_PCT])}</li>
        </ul>
      </details>
    </div>
  );
}

function LayersPanel({ block, onChange }: { block: InkBlock; onChange: (b: InkBlock) => void }) {
  const layers = block.layers!;
  const { page: curIdx } = useCurrentPage(block.id);
  const curPage = block.pages[Math.min(curIdx, block.pages.length - 1)];
  const pageNo = (id?: string) => block.pages.findIndex((p) => p.id === id) + 1;
  const set = (ls: typeof layers, active = block.activeLayer) => onChange({ ...block, layers: ls, activeLayer: active });
  const upd = (id: string, p: Partial<(typeof layers)[0]>) => set(layers.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const counts = new Map<string, number>();
  for (const pg of block.pages) for (const s of pg.strokes) counts.set(s.layer ?? 'base', (counts.get(s.layer ?? 'base') ?? 0) + 1);
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= layers.length) return; const ls = [...layers]; [ls[i], ls[j]] = [ls[j], ls[i]]; set(ls); };
  const remove = async (id: string) => {
    if (layers.length === 1) return;
    const n = counts.get(id) ?? 0;
    if (n && !(await confirmAsk($t("Eliminare il livello e {0|il suo tratto|i suoi {0} tratti}?", [n])))) return;
    const left = layers.filter((l) => l.id !== id);
    onChange({ ...block, layers: left, activeLayer: block.activeLayer === id ? left[left.length - 1].id : block.activeLayer,
      pages: block.pages.map((p) => ({ ...p, strokes: p.strokes.filter((s) => (s.layer ?? 'base') !== id) })) });
  };
  return (
    <>
      {(() => { const a = layers.find((l) => l.id === block.activeLayer); return a?.pageId && a.pageId !== curPage?.id
        ? <p className="small warn">{$t("Il livello selezionato esiste solo a pagina {0}: sulle altre pagine scrivi sul Livello 1.", [pageNo(a.pageId)])}</p> : null; })()}
      <p className="muted small">{$t("Scrivi sul livello selezionato. Gli altri restano sotto o sopra: puoi nasconderli o renderli trasparenti. La gomma cancella solo sul livello selezionato.")}</p>
      <div className="layers">
        {[...layers].map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
          <div key={l.id} className={block.activeLayer === l.id ? 'layer on' : 'layer'}>
            <button className="icon small" onClick={() => upd(l.id, { visible: !l.visible })} aria-label={l.visible ? $t("Nascondi") : $t("Mostra")} title={l.visible ? $t("Nascondi") : $t("Mostra")}>
              {l.visible ? <Eye size={17} /> : <EyeOff size={17} />}
            </button>
            <button className="layer-name" onClick={() => set(layers, l.id)} onDoubleClick={async () => { const n = await ask($t("Nome del livello"), l.name); if (n) upd(l.id, { name: n }); }}>
              {l.name} <small className="muted">{l.pageId ? $t("solo pagina {0}", [pageNo(l.pageId)]) : $t("tutta la nota")} · {(counts.get(l.id) ?? 0) === 1 ? $t("1 tratto") : $t("{0} tratti", [counts.get(l.id) ?? 0])}</small>
            </button>
            <Slider className="layer-opacity" noSteps label={$t("Opacità del livello")} unit="%" value={l.opacity} min={0} max={1} step={0.01} show={(v) => Math.round(v * 100)} parse={(t) => t / 100}
              onChange={(opacity) => upd(l.id, { opacity })} />
            <button className="icon small" onClick={() => move(i, 1)} disabled={i === layers.length - 1} aria-label={$t("Sposta sopra")} title={$t("Sposta sopra")}><ArrowUp size={15} /></button>
            <button className="icon small" onClick={() => move(i, -1)} disabled={i === 0} aria-label={$t("Sposta sotto")} title={$t("Sposta sotto")}><ArrowDown size={15} /></button>
            {layers.length > 1 && <button className="icon small" onClick={() => remove(l.id)} aria-label={$t("Elimina livello")} title={$t("Elimina livello")}><Trash2 size={15} /></button>}
          </div>
        ))}
      </div>
      <div className="row">
        <button className="btn" onClick={() => { const id = uid(); set([...layers, { id, name: $t('Livello {0}', [layers.length + 1]), visible: true, opacity: 1 }], id); }}><Plus size={14} /> {$t("Livello su tutta la nota")}</button>
        {block.format !== 'infinite' && block.pages.length > 1 && curPage && (
          <button className="btn" onClick={() => { const id = uid(); set([...layers, { id, name: $t('Livello {0}', [layers.length + 1]), visible: true, opacity: 1, pageId: curPage.id }], id); }}><Plus size={14} /> {$t("Solo su questa pagina ({0})", [curIdx + 1])}</button>
        )}
        <button className="btn" onClick={async () => { const l = layers.find((x) => x.id === block.activeLayer); const n = l && await ask($t("Nome del livello"), l.name); if (l && n) upd(l.id, { name: n }); }}>{$t("Rinomina")}</button>
      </div>
    </>
  );
}

const MIN_PCT = 10, MAX_PCT = 1600;


// 1.9.07: the thickness slider is linear (same movement, same change); precision comes from the slow drag and − / +.
const MIN_MM = 0.1;
const pxRange = (eraser: boolean) => (eraser ? [2, 300] : [0.3, 60]);
/** The thickness written as a number (comma or point), kept within what the pen allows. */
function SizeInput({ value, unit, min, max, onChange }: { value: number; unit: string; min: number; max: number; onChange: (v: number) => void }) {
  const fmt = (v: number) => String(Math.round(v * 100) / 100).replace('.', decSep());
  const [text, setText] = useState(fmt(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(fmt(value)); }, [value, focus]);
  const commit = (t: string) => { const v = parseFloat(t.replace(',', '.')); if (v > 0) onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100))); };
  return (
    <label className="size-input">
      <TextIn className="num" inputMode="decimal" value={text} aria-label={$t("Spessore in {0}", [unit])}
        onFocus={(e) => { setFocus(true); e.target.select(); }}
        onChange={(e) => { setText(e.target.value); const v = parseFloat(e.target.value.replace(',', '.')); if (v >= min && v <= max) onChange(Math.round(v * 100) / 100); }}
        onBlur={(e) => { setFocus(false); commit(e.target.value); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <span>{unit}</span>
    </label>
  );
}
const QUICK = ['ink', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#ffeb3b', '#9e9e9e'];

const KIND_GROUPS: { name: string; kinds: Kind[] }[] = [
  { name: $t("Per scrivere"), kinds: ['pen', 'fountain', 'pencil', 'marker', 'calligraphy', 'brush'] },
  { name: $t("Per evidenziare"), kinds: ['highlighter', 'tape'] },
  { name: $t("Altro"), kinds: ['laser'] },
];
const SHORT: Record<Kind, string> = { pen: $t("Sfera"), fountain: $t("Stilografica"), calligraphy: $t("Calligrafica"), brush: $t("Pennello"), marker: $t("Pennarello"), pencil: $t("Matita"), highlighter: $t("Evidenziatore"), tape: $t("Nastro"), laser: $t("Laser"), lasso: $t("Lazo"), eraser: $t("Gomma"), shapes: $t("Forme") };
/** The kinds shown first in the pen options; the others are behind "Altri". */
const MAIN_KINDS: Kind[] = ['pen', 'fountain', 'pencil', 'highlighter'];
const QUICK_MM = [0.25, 0.4, 0.7, 1.2, 2];
const QUICK_MM_WIDE = [3, 5, 8, 12, 20];

/** Line type for pens and shapes, each choice drawn as a small sample. */
function LineTypePicker({ value, onChange }: { value: LineType | undefined; onChange: (v: LineType) => void }) {
  const opts: { v: LineType; label: string; dash: string }[] = [
    { v: false, label: $t("Continua"), dash: '' },
    { v: true, label: $t("Trattini corti"), dash: '4 3' },
    { v: 'long', label: $t("Trattini lunghi"), dash: '11 4' },
    { v: 'dot', label: $t("Puntini"), dash: '0.1 4' },
    { v: 'dashdot', label: $t("Tratto e punto"), dash: '9 3.5 0.1 3.5' },
  ];
  const cur = value ?? false;
  return (
    <div>
      <p className="set-sub">{$t("Tipo di tratto")}</p>
      <div className="line-types">
        {opts.map((o) => (
          <button key={String(o.v)} className={cur === o.v ? 'on' : ''} aria-pressed={cur === o.v} onClick={() => onChange(o.v)} title={o.label} aria-label={o.label}>
            <svg width={44} height={10} aria-hidden><line x1={3} x2={41} y1={5} y2={5} stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeDasharray={o.dash} /></svg>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Shapes tool: which shape to drag out, and whether it is filled or dashed. */
function ShapePicker({ tool, set }: { tool: PenTool; set: (p: Partial<PenTool>) => void }) {
  const cur: ShapeId = tool.shape ?? 'rect';
  const closed = !['line', 'curve', 'arrow', 'darrow', 'cube', 'cylinder', 'cone', 'pyramid', 'axes', 'parabola', 'wave', 'fn'].includes(cur);
  return (
    <div className="shape-picker">
      <p className="muted small">{$t("Scegli la forma e trascinala sulla pagina. Vicino al quadrato o al cerchio diventa perfetta; le linee si allineano ogni 15°.")}</p>
      {SHAPE_GROUPS.map((g) => (
        <div key={g.name}>
          <p className="set-sub">{g.name}</p>
          <div className="shape-row">
            {g.ids.map((id) => (
              <button key={id} className={cur === id ? 'shape-btn on' : 'shape-btn'} onClick={() => set({ shape: id })} title={shapeLabel(id)} aria-label={shapeLabel(id)} aria-pressed={cur === id}>
                <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden><path d={shapeIconPath(id)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></svg>
              </button>
            ))}
          </div>
        </div>
      ))}
      {closed && <>
        <p className="set-sub">{$t("Riempimento")}</p>
        <div className="seg full">
          <button className={!tool.fill ? 'on' : ''} onClick={() => set({ fill: false })}>{$t("Nessuno")}</button>
          <button className={tool.fill === true ? 'on' : ''} onClick={() => set({ fill: true })}>{$t("Leggero")}</button>
          <button className={tool.fill === 'solid' ? 'on' : ''} onClick={() => set({ fill: 'solid' })}>{$t("Pieno")}</button>
        </div>
      </>}
      {cur === 'axes' && <>
        <p className="set-sub">{$t("Quadranti")}</p>
        <div className="seg full">
          {([1, 2, 4] as const).map((q) => <button key={q} className={(tool.quad ?? 4) === q ? 'on' : ''} onClick={() => set({ quad: q })}>{q === 1 ? $t("1 (solo positivi)") : q === 2 ? $t("2 (sopra)") : $t("4 (tutti)")}</button>)}
        </div>
        <p className="set-sub">{$t("Tacche sugli assi")}</p>
        <div className="seg full">
          <button className={tool.ticks !== false ? 'on' : ''} onClick={() => set({ ticks: true })}>{$t("Con le tacche")}</button>
          <button className={tool.ticks === false ? 'on' : ''} onClick={() => set({ ticks: false })}>{$t("Senza")}</button>
        </div>
      </>}
      {cur === 'fn' && <FnOptions tool={tool} set={set} />}
      {cur === 'wave' && <>
        <p className="set-sub">{$t("Onde: {0}", [String(tool.waves ?? 2).replace('.', ',')])}</p>
        <Slider label={$t("Numero di onde")} value={tool.waves ?? 2} min={0.5} max={8} step={0.5} onChange={(waves) => set({ waves })} />
      </>}
      <LineTypePicker value={tool.dash} onChange={(dash) => set({ dash })} />
      {(cur === 'arrow' || cur === 'darrow') && <>
        <p className="set-sub">{$t("Punta della freccia")}</p>
        <div className="seg full">
          <button className={tool.head !== 'filled' ? 'on' : ''} onClick={() => set({ head: 'open' })}>{$t("Aperta")}</button>
          <button className={tool.head === 'filled' ? 'on' : ''} onClick={() => set({ head: 'filled' })}>{$t("Piena")}</button>
        </div>
      </>}
      {(cur === 'arrow' || cur === 'darrow' || cur === 'axes') && <>
        <HeadSlider value={tool.headK ?? 0.75} onChange={(headK) => set({ headK })} />
      </>}
    </div>
  );
}

/** Graph of a function: the formula (with ready ones), the x range and the axes. */
function FnOptions({ tool, set }: { tool: PenTool; set: (p: Partial<PenTool>) => void }) {
  const [text, setText] = useState(tool.fn ?? 'sin x');
  const ok = !!parseFn(text);
  return (
    <>
      <p className="set-sub">{$t("Funzione: y =")}</p>
      <TextIn className="fn-input" value={text} placeholder="sin x" aria-label={$t("Funzione")} aria-invalid={!ok}
        onChange={(e) => { setText(e.target.value); if (parseFn(e.target.value)) set({ fn: e.target.value }); }} />
      {!ok && <p className="muted small">{$t("Non riesco a leggerla: prova per esempio sin x, arctan(x), x^2, e^x, |x|, 1/x")}</p>}
      <div className="ink-row wrap">
        {['sin x', 'cos x', 'tan x', 'arctan x', 'x^2', 'x^3', 'e^x', 'ln x', '1/x', '|x|', 'sqrt x'].map((f) => (
          <button key={f} className={tool.fn === f ? 'chip on' : 'chip'} onClick={() => { setText(f); set({ fn: f }); }}>{f}</button>
        ))}
      </div>
      <p className="set-sub">{$t("Valori di x")}</p>
      <div className="seg full">
        {([['pi2', '−2π … 2π'], ['pi', '0 … 2π'], ['five', '−5 … 5'], ['ten', '−10 … 10']] as const).map(([id, l]) => <button key={id} className={(tool.fnRange ?? 'pi2') === id ? 'on' : ''} onClick={() => set({ fnRange: id })}>{l}</button>)}
      </div>
      <div className="seg full">
        <button className={tool.fnAxes !== false ? 'on' : ''} onClick={() => set({ fnAxes: true })}>{$t("Con gli assi")}</button>
        <button className={tool.fnAxes === false ? 'on' : ''} onClick={() => set({ fnAxes: false })}>{$t("Solo la curva")}</button>
      </div>
      <p className="muted small">{$t("Trascina sulla pagina il riquadro dove disegnarla: la curva è scrittura, si colora, si sposta e si cancella come il resto.")}</p>
    </>
  );
}

/** The lasso from its own button (before, the panel opened empty): the same choices as in Settings. */
function LassoOptions() {
  const [m, setM] = useState(getLassoMode());
  const [paste, setPaste] = useState(getPasteBarOn());
  return (
    <>
      <div>
        <p className="set-sub">{$t("Cosa seleziona")}</p>
        <Seg full value={m} options={[{ id: 'partial', label: $t("Anche ciò che tocca in parte") }, { id: 'full', label: $t("Solo ciò che è dentro") }]} onChange={(v) => { setLassoMode(v); setM(v); }} />
      </div>
      <label className="opt">
        <span className="opt-l"><span>{$t("Tasto Incolla dopo Copia")}</span><small>{$t("Dopo Copia compare «Incolla»: poi tocchi il punto dove metterlo")}</small></span>
        <input type="checkbox" className="switch" checked={paste} onChange={(e) => { setPasteBarOn(e.target.checked); setPaste(e.target.checked); }} />
      </label>
      <p className="muted small">{$t("Fai il giro intorno a ciò che vuoi: si seleziona quando lo chiudi. Un tocco su un’immagine o una forma la seleziona subito.")}</p>
    </>
  );
}

/** What a line drawn with this tool looks like (colour, thickness, pressure). */
function StrokePreview({ tool }: { tool: PenTool }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = c.getContext('2d')!;
    const k0 = 1.35; // screen px per page unit, about 100% zoom on a tablet
    if (tool.kind === 'eraser' || tool.kind === 'lasso' || tool.kind === 'laser') return;
    // A very thick line would fill the whole box: it is shown smaller (and says so), keeping its shape.
    const size = toolUnits(tool, k0), wide = size * k0 * (tool.pressure ? 1.3 : 1), room = r.height * 0.5;
    const f = wide > room ? room / wide : 1, k = k0 * f;
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    const W = r.width / k, H = r.height / k;
    const amp = Math.max(0, Math.min(H * 0.22, (H - size * (tool.pressure ? 1.3 : 1)) / 2 - 4 / k));
    const pts: number[] = [];
    const pad = Math.max(12, size / 2 + 4);
    for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push(pad + t * (W - 2 * pad), H / 2 + Math.sin(t * Math.PI * 2) * amp, 0.25 + 0.75 * Math.sin(t * Math.PI)); }
    if (f < 1) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '600 11px system-ui, sans-serif'; ctx.fillStyle = 'rgba(128,128,128,0.9)'; ctx.textAlign = 'right';
      ctx.fillText($t("ridotta ×{0}", [String(Math.round(f * 100) / 100).replace('.', ',')]), r.width - 8, 14);
      ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    }
    drawStroke(ctx, { tool: tool.kind as DrawKind, color: tool.color, size, pressure: tool.pressure, opacity: tool.opacity, cap: tool.cap, dash: tool.dash, pts }, getComputedStyle(document.documentElement).getPropertyValue('--ink-auto').trim() || getComputedStyle(document.body).color);
  });
  // The round frame is not the canvas itself: a rounded canvas left dark holes at the round corners of the panel.
  return <div className="stroke-preview" aria-hidden><canvas ref={cv} /></div>;
}

/** A tool for this moment only: picked from the bar, used without changing the pen case. */
function ToolPicker({ onPick, add }: { onPick: (k: Kind) => void; add?: boolean }) {
  return (
    <div className="opts">
      <p className="muted small">{add ? $t("Quale strumento aggiungo al portapenne? Dopo puoi sceglierne colore e spessore.") : $t("Scegli uno strumento da usare adesso: il portapenne resta com'è. Dalle sue opzioni puoi poi aggiungerlo al portapenne.")}</p>
      {KIND_GROUPS.map((g) => (
        <div key={g.name}>
          <p className="set-sub">{g.name}</p>
          <div className="kind-row">
            {g.kinds.map((k) => <button key={k} className="kind" title={kindLabel(k)} aria-label={kindLabel(k)} onClick={() => onPick(k)}><KindIcon kind={k} size={20} /><small>{SHORT[k]}</small></button>)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Options for one tool: kind, colour, thickness. Pressure, tilt and units under "Altre opzioni". */
function ToolEditor({ tool, canDelete, onRemoved }: { tool: PenTool; canDelete: boolean; onRemoved?: () => void }) {
  const st = useTools();
  const [more, setMore] = useState(false);
  const [wheel, setWheel] = useState(false);
  const [kinds, setKinds] = useState(false);
  const [hex, setHex] = useState(tool.color === 'ink' ? '' : tool.color);
  const set = (p: Partial<PenTool>) => updateTool({ ...tool, ...p });
  const pickColor = (c: string) => { set({ color: c }); if (c !== 'ink') { rememberColor(c); setHex(c); } };
  const isEraser = tool.kind === 'eraser';
  // Eraser, lasso and Shapes are the same for every pen case: their kind does not change.
  const shared = isShared(tool.id);
  const extra = st.extra?.id === tool.id;
  const inCase = currentCase().tools.some((x) => x.id === tool.id);
  const noInk = isEraser || tool.kind === 'lasso' || tool.kind === 'laser';
  const hasPressure = PRESSURE_KINDS.has(tool.kind);
  const screen = tool.sizeMode === 'screen';
  const wide = isEraser || tool.kind === 'highlighter' || tool.kind === 'tape';
  const max = isEraser ? 50 : 20;
  const hk = tool.kind === 'highlighter' ? HL_ALPHA : 1;
  const opacityRow = (
            <div>
              {/* The highlighter is see-through by itself (35%): its slider shows the real opacity, up to fully covering. */}
              <p className="set-sub">{$t("Opacità")}</p>
              <Slider label={$t("Opacità")} unit="%" value={Math.min(1, (tool.opacity ?? 1) * hk)} min={0.1} max={1} step={0.01} show={(v) => Math.round(v * 100)} parse={(t) => t / 100}
                onChange={(o) => set({ opacity: Math.round((o / hk) * 1000) / 1000 })} />
            </div>
  );
  const swatch = (c: string) => (
    <button key={c} className={tool.color === c ? 'sw on' : 'sw'} style={{ background: c === 'ink' ? 'var(--ink-auto, var(--text))' : c }} aria-label={colorName(c)} title={colorName(c)} onClick={() => pickColor(c)} />
  );
  return (
    <div className="opts">
      {!noInk && tool.kind !== 'shapes' && <StrokePreview tool={tool} />}
      {extra && <div className="extra-row"><span className="muted small">{$t("Strumento al volo: non è nel portapenne.")}</span><button className="chip" onClick={() => { if (!keepExtra()) void import('../dialogs').then((d) => d.toast(caseFullMsg())); }}><Plus size={14} /> {$t("Aggiungi al portapenne")}</button></div>}
      {/* 1.9.02: the four most used kinds (and the current one) in one row; the others one tap away. */}
      {!shared && (() => {
        const pickKind = (k: Kind) => set({ kind: k, pressure: PRESSURE_KINDS.has(k) ? (tool.pressure || k === 'brush' || k === 'calligraphy') : false, eraseMode: tool.eraseMode ?? 'area' });
        const kindBtn = (k: Kind) => (
          <button key={k} className={tool.kind === k ? 'kind on' : 'kind'} title={kindLabel(k)} aria-label={kindLabel(k)} onClick={() => pickKind(k)}>
            <KindIcon kind={k} size={20} /><small>{SHORT[k]}</small>
          </button>
        );
        const main = MAIN_KINDS.includes(tool.kind) ? MAIN_KINDS : [...MAIN_KINDS, tool.kind];
        const others = KIND_GROUPS.flatMap((g) => g.kinds).filter((k) => !main.includes(k));
        return (
          <div>
            <p className="set-sub">{$t("Tipo di penna")}</p>
            <div className="kind-row">
              {main.map(kindBtn)}
              <button className={kinds ? 'kind more on' : 'kind more'} onClick={() => setKinds(!kinds)} aria-expanded={kinds} title={$t("Altri tipi")}>
                <MoreHorizontal size={20} /><small>{$t("Altri {0}", [others.length])}</small>
              </button>
            </div>
            {kinds && KIND_GROUPS.map((g) => {
              const ks = g.kinds.filter((k) => others.includes(k));
              return ks.length ? <div key={g.name}><p className="set-sub">{g.name}</p><div className="kind-row">{ks.map(kindBtn)}</div></div> : null;
            })}
          </div>
        );
      })()}

      {tool.kind === 'shapes' && <ShapePicker tool={tool} set={set} />}
      {isEraser && (
        <div>
          <p className="set-sub">{$t("Cosa cancella")}</p>
          <div className="seg full">
            <button className={(tool.eraseMode ?? 'area') === 'area' ? 'on' : ''} onClick={() => set({ eraseMode: 'area' })}>{$t("Solo dove passo")}</button>
            <button className={tool.eraseMode === 'stroke' ? 'on' : ''} onClick={() => set({ eraseMode: 'stroke' })}>{$t("Il tratto intero")}</button>
          </div>
          <div className="ink-row wrap clear-all">
            <button className="chip danger" onClick={() => dispatchEvent(new CustomEvent('ink-clear', { detail: { what: 'all' } }))}><Trash2 size={14} /> {$t("Cancella tutto")}</button>
            <button className="chip" onClick={() => dispatchEvent(new CustomEvent('ink-clear', { detail: { what: 'tape' } }))}><Trash2 size={14} /> {$t("Togli tutte le strisce di nastro")}</button>
          </div>
        </div>
      )}
      {!noInk && (
        <div>
          {/* 1.9.03: tidier colours. Three clear groups: the usual colours, the ones used lately (only when there are),
              and "Altri colori" with two tabs: the palette (one row per colour, light to dark) or the wheel. */}
          <p className="set-sub">{$t("Colore")}</p>
          <div className="sw-row">{QUICK.map(swatch)}</div>
          {(() => {
            const recent = [...new Set([...(tool.color !== 'ink' && !QUICK.includes(tool.color) ? [tool.color] : []), ...st.recentColors.filter((c) => !QUICK.includes(c))])].slice(0, 8);
            return recent.length ? <><p className="set-sub small-sub">{$t("Usati di recente")}</p><div className="sw-row">{recent.map(swatch)}</div></> : null;
          })()}
          <button className={more ? 'chip more-col on' : 'chip more-col'} onClick={() => setMore(!more)} aria-expanded={more}><Palette size={14} /> {more ? $t("Meno colori") : $t("Altri colori")}</button>
          {more && (
            <div className="more-colors">
              <Seg full value={wheel ? 'w' : 'p'} options={[{ id: 'p', label: $t("Tavolozza") }, { id: 'w', label: $t("Ruota dei colori") }]} onChange={(v) => setWheel(v === 'w')} />
              {!wheel ? (
                <div className="palette-rows">{PALETTE.map((row, i) => <div key={i} className="sw-row tight">{row.map(swatch)}</div>)}</div>
              ) : (
                <>
                  <ColorWheel value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#1e88e5'} onChange={(c) => { set({ color: c }); setHex(c); }} />
                  <label className="hex-row"><span className="sw" style={{ background: /^#[0-9a-f]{6}$/i.test(hex) ? hex : 'transparent' }} />
                    <TextIn className="hex" value={hex} placeholder="#RRGGBB" maxLength={7} aria-label={$t("Codice del colore")}
                      onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setHex(v); if (/^#[0-9a-f]{6}$/i.test(v)) set({ color: v.toLowerCase() }); }}
                      onBlur={() => /^#[0-9a-f]{6}$/i.test(hex) && rememberColor(hex.toLowerCase())} />
                  </label>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {tool.kind === 'laser' && <LaserOptions />}
      {tool.kind === 'lasso' && <LassoOptions />}
      {tool.kind !== 'lasso' && tool.kind !== 'laser' && (
        <div>
          <div className="size-head">
            <p className="set-sub">{$t("Spessore")}</p>
            <SizeInput value={screen ? tool.px ?? 3 : tool.mm} unit={screen ? 'px' : 'mm'} min={screen ? pxRange(isEraser)[0] : MIN_MM} max={screen ? pxRange(isEraser)[1] : max}
              onChange={(v) => set(screen ? { px: v } : { mm: v })} />
          </div>
          {!screen && (
            <div className="size-quick">
              {(wide ? QUICK_MM_WIDE : QUICK_MM).map((mm, qi) => (
                <button key={mm} className={Math.abs(tool.mm - mm) < 0.01 ? 'on' : ''} onClick={() => set({ mm })} aria-label={fmtMm(mm)} title={fmtMm(mm)}>
                  <SizeDot mm={mm} color={tool.color} eraser={isEraser} px={[4, 7, 11, 15, 20][qi]} />
                </button>
              ))}
            </div>
          )}
          {screen
            ? <Slider noInput label={$t("Spessore")} value={tool.px ?? 3} min={pxRange(isEraser)[0]} max={pxRange(isEraser)[1]} step={isEraser ? 1 : 0.1} onChange={(px) => set({ px })} />
            : <Slider noInput label={$t("Spessore")} value={tool.mm} min={MIN_MM} max={max} step={isEraser ? 0.1 : 0.05} onChange={(mm) => set({ mm })} />}
        </div>
      )}

      {/* Pressure: in view, not hidden among the extra options. */}
      {hasPressure && (
        <label className="opt">
          <span className="opt-l"><span>{$t("Segue la pressione")}</span><small>{tool.kind === 'pencil' ? $t("Premendo di più il tratto diventa più scuro") : $t("Premendo di più la linea si allarga")}</small></span>
          <input type="checkbox" className="switch" checked={tool.pressure} onChange={(e) => set({ pressure: e.target.checked })} />
        </label>
      )}
      {tool.kind === 'tape' && (
        <div>
          <p className="set-sub">{$t("Motivo")}</p>
          <div className="tape-pats">
            {TAPE_PATTERNS.map((o) => (
              <button key={o.id} className={(tool.pattern ?? 'none') === o.id ? 'tape-pat on' : 'tape-pat'} onClick={() => set({ pattern: o.id === 'none' ? undefined : o.id })} title={o.label} aria-label={o.label}>
                <TapeSwatch color={tool.color} pattern={o.id === 'none' ? undefined : o.id} />
                <small>{o.label}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {(tool.kind === 'highlighter' || tool.kind === 'tape') && (
        <div>
          <p className="set-sub">{$t("Punta")}</p>
          <div className="seg full">
            <button className={tool.cap !== 'round' ? 'on' : ''} onClick={() => set({ cap: 'flat' })}>{$t("Dritta")}</button>
            <button className={tool.cap === 'round' ? 'on' : ''} onClick={() => set({ cap: 'round' })}>{$t("Arrotondata")}</button>
          </div>
        </div>
      )}
      {tool.kind === 'highlighter' && opacityRow}

      {tool.kind !== 'lasso' && tool.kind !== 'laser' && (
        <More label={isEraser ? $t("Altre opzioni") : $t("Altre opzioni di questa penna")}>
          {!noInk && tool.kind !== 'shapes' && tool.kind !== 'tape' && <LineTypePicker value={tool.dash} onChange={(dash) => set({ dash })} />}
          {!isEraser && tool.kind !== 'tape' && tool.kind !== 'highlighter' && opacityRow}
          <label className="opt">
            <span className="opt-l"><span>{$t("Spessore uguale a ogni zoom")}</span><small>{screen ? $t("In pixel sullo schermo") : $t("In mm sul foglio: cresce con lo zoom")}</small></span>
            <input type="checkbox" className="switch" checked={screen} onChange={(e) => set(e.target.checked ? { sizeMode: 'screen', px: tool.px ?? (isEraser ? 30 : 3) } : { sizeMode: 'paper' })} />
          </label>
          {hasPressure && (
            <label className="opt">
              <span className="opt-l"><span>{$t("Inclinazione della penna")}</span><small>{tiltSupported() ? $t("Penna inclinata = tratto più largo") : $t("Non ancora rilevata su questo dispositivo")}</small></span>
              <input type="checkbox" className="switch" checked={!!tool.tilt} onChange={(e) => set({ tilt: e.target.checked })} />
            </label>
          )}
        </More>
      )}

      <div className="opts-foot">
        {!shared && <button className="text-btn" onClick={() => { const c = currentCase(); if (caseFull(c)) { void import('../dialogs').then((d) => d.toast(caseFullMsg())); return; } const copy = { ...tool, id: Math.random().toString(36).slice(2, 10) }; updateCase({ ...c, tools: [...c.tools, copy] }); selectTool(copy.id); }}><Copy size={15} /> {inCase ? $t("Duplica") : $t("Copia nel portapenne")}</button>}
        {canDelete && inCase && <button className="text-btn danger" onClick={() => { const k = kindLabel(tool.kind); removeTool(tool.id); onRemoved?.(); void import('../dialogs').then((d) => d.toast($t("{0} tolta dal portapenne", [k]))); }}><Trash2 size={15} /> {$t("Togli dal portapenne")}</button>}
      </div>
    </div>
  );
}

const STAB = [{ id: 0, label: $t("Spenta") }, { id: 3, label: $t("Leggera") }, { id: 6, label: $t("Media") }, { id: 9, label: $t("Forte") }];

/** The pen cases: pick one, make a new one; options of the current one, grouped. */
function CaseEditor({ pc }: { pc: PenCase }) {
  const st = useTools();
  const choose = (c: PenCase) => setTools({ caseId: c.id, toolId: c.tools[0].id, prevToolId: null });
  const create = async () => {
    const name = await ask($t("Nome del nuovo portapenne"), $t("Nuovo portapenne"));
    if (!name) return;
    const c: PenCase = { id: Math.random().toString(36).slice(2, 10), name, spen: 'eraser', tools: currentCase().tools.map((t) => ({ ...t, id: Math.random().toString(36).slice(2, 10) })) };
    setTools({ cases: [...st.cases, c] });
    choose(c);
  };
  const rename = async () => { const name = await ask($t("Nuovo nome del portapenne"), pc.name); if (name) updateCase({ ...pc, name }); };
  const remove = async () => {
    if (st.cases.length <= 1 || !(await confirmAsk($t("Eliminare il portapenne \"{0}\"?", [pc.name])))) return;
    const left = st.cases.filter((c) => c.id !== pc.id);
    setTools({ cases: left, caseId: left[0].id, toolId: left[0].tools[0].id, prevToolId: null });
  };
  const stab = st.stabilize ?? 0;
  const vertical = (() => { try { return JSON.parse(localStorage.getItem('penCaseFloat') || '{}').vertical; } catch { return false; } })();
  return (
    <div className="opts">
      <div>
        <p className="set-sub">{$t("I tuoi portapenne")}</p>
        <div className="case-list">
          {st.cases.map((c) => (
            <button key={c.id} className={c.id === pc.id ? 'case-row on' : 'case-row'} onClick={() => choose(c)} aria-pressed={c.id === pc.id}>
              <b>{c.name}</b>
              <span className="case-dots">{c.tools.filter((t) => !['eraser', 'lasso', 'laser'].includes(t.kind)).slice(0, 8).map((t) => <i key={t.id} style={{ background: t.color === 'ink' ? 'var(--ink-auto, var(--text))' : t.color }} />)}</span>
              {c.id === pc.id && <Check size={17} />}
            </button>
          ))}
          <button className="case-row add" onClick={create}><Plus size={16} /> {$t("Nuovo portapenne")}</button>
        </div>
        <div className="row case-actions">
          <button className="text-btn" onClick={rename}>{$t("Rinomina “{0}”", [pc.name])}</button>
          {st.cases.length > 1 && <button className="text-btn danger" onClick={remove}>{$t("Elimina")}</button>}
        </div>
      </div>
      {/* 1.9.08 (Ia): the order of the tools, also without dragging them on the case (hold a tool there and move it). */}
      <div>
        <p className="set-sub">{$t("Strumenti ({0} di {1})", [String(pc.tools.length), String(MAX_CASE_TOOLS)])}</p>
        <p className="set-hint">{$t("Per cambiare l’ordine tieni premuto uno strumento nel portapenne e trascinalo, oppure usa le frecce.")}</p>
        <div className="case-order">
          {pc.tools.map((t, i) => (
            <div key={t.id} className="case-order-row" data-tid={t.id}>
              <span className="case-order-dot" style={{ background: t.kind === 'eraser' ? 'transparent' : t.color === 'ink' ? 'var(--ink-auto, var(--text))' : t.color }} />
              <span className="case-order-name">{kindLabel(t.kind)} <span className="muted small">{fmtSize(t)}</span></span>
              <button className="icon small" onClick={() => moveTool(t.id, i - 1)} disabled={i === 0} aria-label={$t("Sposta prima")} title={$t("Sposta prima")}><ArrowUp size={15} /></button>
              <button className="icon small" onClick={() => moveTool(t.id, i + 1)} disabled={i === pc.tools.length - 1} aria-label={$t("Sposta dopo")} title={$t("Sposta dopo")}><ArrowDown size={15} /></button>
            </div>
          ))}
        </div>
      </div>
      {/* The S Pen key exists only on Android tablets and phones. */}
      {Capacitor.getPlatform() === 'android' && <>
      <Opt label={$t("Tasto della S Pen")} hint={$t("In “{0}”", [pc.name])}>
        <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as PenCase['spen'] })}>
          {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </Opt>
      {pc.spen !== 'undo' && pc.spen !== 'previous' && pc.spen !== 'none' && <SPenModeSeg />}
      </>}
      <div>
        <p className="set-sub">{$t("Tratto più morbido (stabilizzazione)")}</p>
        <Seg full value={STAB.reduce((b, x) => (Math.abs(x.id - stab) < Math.abs(b.id - stab) ? x : b)).id} options={STAB} onChange={(v) => setTools({ stabilize: v })} />
      </div>
      <Opt label={$t("Disposizione")}>
        <Seg value={vertical ? 'v' : 'h'} options={[{ id: 'h', label: $t("Orizzontale") }, { id: 'v', label: $t("Verticale") }]} onChange={(v) => { if ((v === 'v') !== !!vertical) dispatchEvent(new Event('pencase-rotate')); }} />
      </Opt>
    </div>
  );
}

/** How the S Pen button switches tool: while held, or one press on / one press off (per device). */
export function SPenModeSeg() {
  const [m, setM] = useState(getSPenMode());
  return (
    <div className="seg full">
      <button className={m === 'hold' ? 'on' : ''} onClick={() => { setSPenMode('hold'); setM('hold'); }}>{$t("Finché lo tieni premuto")}</button>
      <button className={m === 'toggle' ? 'on' : ''} onClick={() => { setSPenMode('toggle'); setM('toggle'); }}>{$t("Premi una volta / di nuovo")}</button>
    </div>
  );
}

/** Extra writing space to the right / below the current page (like wider margins). */
function ExtendPanel({ block, onChange }: { block: InkBlock; onChange: (b: InkBlock) => void }) {
  const { page: i } = useCurrentPage(block.id);
  const idx = Math.min(i, block.pages.length - 1);
  const pg = block.pages[idx];
  const STEP = 50 / (210 / 800); // 5 cm in page units
  const set = (ext: { r?: number; b?: number } | undefined) => onChange({ ...block, pages: block.pages.map((p, j) => (j === idx ? { ...p, ext } : p)) });
  const r = pg.ext?.r ?? 0, b = pg.ext?.b ?? 0;
  const cm = (u: number) => Math.round((u * 210) / 800 / 10);
  return (
    <>
      <p className="muted small">{$t("Pagina {0}: aggiungi spazio per scrivere oltre il bordo del foglio. Nel PDF esportato la pagina diventa più grande.", [idx + 1])}</p>
      <div className="row">
        <button className="btn" onClick={() => set({ r: r + STEP, b })}>{$t("+ 5 cm a destra")}</button>
        <button className="btn" onClick={() => set({ r, b: b + STEP })}>{$t("+ 5 cm sotto")}</button>
      </div>
      {(r > 0 || b > 0) && (
        <div className="row">
          <span className="muted small">{$t("Spazio extra: {0} cm a destra, {1} cm sotto", [cm(r), cm(b)])}</span>
          <button className="text-btn" onClick={() => set(undefined)}>{$t("Togli lo spazio extra")}</button>
        </div>
      )}
      {block.pages.length > 1 && (
        <button className="btn" onClick={() => onChange({ ...block, pages: block.pages.map((p) => ({ ...p, ext: r || b ? { r, b } : undefined })) })}>
          {$t("Applica a tutte le {0} pagine", [block.pages.length])}</button>
      )}
    </>
  );
}

/** Insert on the current page: sticky note, sticker, own image; paste what was copied. */
function InsertPanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const { page: i } = useCurrentPage(block.id);
  const pageId = block.pages[Math.min(i, block.pages.length - 1)].id;
  const file = useRef<HTMLInputElement>(null);
  const send = (detail: object) => { dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, ...detail } })); onDone(); };
  const id = () => Math.random().toString(36).slice(2, 10);
  const addImage = async (f: File) => {
    const { addFile } = await import('../files');
    const hash = await addFile(f, f.type || 'image/png');
    const img = new Image();
    img.src = URL.createObjectURL(f);
    await img.decode().catch(() => {});
    // 1.9.06: photos and screenshots came in at 300 (a third of the page) and their writing could not be read.
    // Now they come in as big as they are on screen, up to about 2/3 of the page (and never taller than 700).
    const nw = img.naturalWidth || 600, nh = img.naturalHeight || 400;
    let w = Math.min(540, Math.max(160, nw / 2)), h = (w * nh) / nw;
    if (h > 700) { w = (w * 700) / h; h = 700; }
    URL.revokeObjectURL(img.src);
    send({ item: { id: id(), type: 'image', file: hash, x: 0, y: 0, w, h } });
  };
  return (
    <>
      {/* 1.9.04: the two things added most often, first. */}
      <div className="row ins-quick">
        <button className="btn" onClick={() => { onDone(); dispatchEvent(new Event('rec-start')); }}><Mic size={16} /> {$t("Registra audio")}</button>
        <button className="btn" onClick={() => file.current?.click()}><ImageIcon size={16} /> {$t("Immagine")}</button>
        <button className="btn" onClick={() => { onDone(); startTextBox(); }}><Type size={16} /> {$t("Casella di testo")}</button>
      </div>
      <p className="panel-label">{block.format === 'infinite' ? $t("Sotto il foglio") : $t("Blocchi dopo questa pagina")}</p>
      <div className="row ins-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        {([['text', Type, $t("Testo")], ['checklist', ListChecks, $t("Checklist")], ['table', SheetIcon, $t("Tabella")], ['code', Code2, $t("Codice")]] as const).map(([k, Icon, l]) => (
          <button key={k} className="btn" onClick={() => { onDone(); dispatchEvent(new CustomEvent('insert-between', { detail: { kind: k, ink: block.id, page: pageId } })); }}><Icon size={16} /> {l}</button>
        ))}
      </div>
      {block.format !== 'infinite' && <>
        <p className="panel-label">{$t("Pagina")}</p>
        <div className="row ins-page-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => { dispatchEvent(new CustomEvent('insert-page', { detail: 'before' })); onDone(); }}><FilePlus2 size={16} /> {$t("Pagina prima di questa")}</button>
          <button className="btn" onClick={() => { dispatchEvent(new CustomEvent('insert-page', { detail: 'after' })); onDone(); }}><FilePlus2 size={16} /> {$t("Pagina dopo questa")}</button>
        </div>
      </>}
      <p className="panel-label">{$t("Promemoria")}</p>
      <div className="mark-kinds ins-marks">
        {MARK_KINDS.map((k) => (
          <button key={k.id} onClick={() => send({ item: { id: id(), type: 'mark', mark: k.id, text: '', x: 0, y: 0, w: MARK_SIZE, h: MARK_SIZE } })}><MarkIcon kind={k.id} size={14} color={k.color} /> {k.label}</button>
        ))}
      </div>
      <p className="panel-label">{$t("Post-it")}</p>
      <div className="sw-row">
        {STICKY_COLORS.map((c) => <button key={c} className="sw" style={{ background: c, width: 38, height: 38, borderRadius: 6 }} aria-label={$t("Post-it")}
          onClick={async () => { const t = await ask($t("Testo del post-it"), ''); send({ item: { id: id(), type: 'sticky', color: c, text: t ?? '', x: 0, y: 0, w: 180, h: 140 } }); }} />)}
      </div>
      <p className="panel-label">{$t("Collegamenti")}</p>
      <div className="row">
        <button className="btn" onClick={async () => { const u = await ask($t("Indirizzo del sito o del video")); if (!u) return; const url = normalizeUrl(u); const label = (await ask($t("Testo del collegamento"), isVideo(url) ? $t("Guarda il video") : url.replace(/^https?:\/\//, ''))) || url; send({ item: { id: id(), type: 'link', url, text: label, x: 0, y: 0, w: 220, h: 44 } }); }}><Globe size={16} /> {$t("Link a sito o video")}</button>
        <button className="btn" onClick={() => { const pi = Math.min(i, block.pages.length - 1); setLinkClipboard({ target: { note: noteIdOf(block.id), page: pageId }, label: `${document.querySelector<HTMLInputElement>('.title')?.value || $t('Nota')} · ${$t('p. {0}', [pi + 1])}` }); void notify($t("Collegamento a questa pagina copiato: incollalo in un'altra nota da Inserisci.")); onDone(); }}><Link2 size={16} /> {$t("Copia link a questa pagina")}</button>
        {linkClipboard && <button className="btn" onClick={() => send({ link: true })}><Link2 size={16} /> {$t("Incolla collegamento")}</button>}
        {linkClipboard && clipboard.strokes.length > 0 && <button className="btn" onClick={() => send({ link: true, excerpt: true })}><Link2 size={16} /> {$t("Incolla estratto con collegamento")}</button>}
      </div>
      <div className="row">
        <button className="btn" onClick={() => file.current?.click()}><ImageIcon size={16} /> {$t("Immagine o adesivo tuo")}</button>
        <button className="btn" disabled={!clipboard.strokes.length && !clipboard.items.length} onClick={() => send({ paste: true })}><ClipboardPaste size={16} /> {$t("Incolla")}</button>
        <button className="btn" onClick={async () => {
          const { hasFont } = await import('../handfont');
          if (!hasFont()) { void notify($t("Prima crea il tuo carattere: Impostazioni > Funzioni > Il mio carattere. Poi il testo copiato si incolla scritto con la tua grafia.")); return; }
          // The copied text (the system may ask permission); if it cannot be read, it is typed in.
          let t = '';
          try { t = (await navigator.clipboard?.readText()) ?? ''; } catch { /* not allowed */ }
          if (!t.trim()) t = (await ask($t("Testo da scrivere con la tua grafia"))) ?? '';
          if (t.trim()) send({ handText: t.trim() });
        }}><PenLine size={16} /> {$t("Incolla come scrittura")}</button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addImage(f); }} />
      <p className="muted small">{$t("Per spostare, ridimensionare, ruotare o eliminare un oggetto, selezionalo con il lazo.")}</p>
    </>
  );
}


// ---- 1.2 tools ----

/** Words people may type for each tool, besides its name. */
const TOOL_WORDS: Record<string, string> = {
  finger: $t("dito penna palmo scrivere"), float: $t("finestra video youtube sito pagina web picture in picture film vlc"), textsel: $t("testo pdf seleziona sottolinea sottolineatura barra evidenzia copia"), search: $t("strumento"), find: $t("cerca trova parola parole testo pagina scritta ricerca ctrl f"), undo: $t("indietro annulla"), redo: 'avanti ripeti', zoom: 'ingrandisci rimpicciolisci percentuale',
  pages: $t("miniature pagine barra laterale"), grid: $t("griglia riordina pagine"), paper: 'foglio carta righe quadretti formato a4 colore', layers: 'livelli strati',
  extend: 'allarga margine spazio', insert: 'post-it adesivi immagine foto incolla scrittura carattere grafia testo', link: 'link collegamento sito video wikipedia pulsante',
  highlights: 'evidenziature evidenziato indice sottolineato riassunto estratti', plane: 'grafico assi cartesiano funzione dati tabella', signature: 'firma firmare', ruler: 'righello linea dritta misura', square: 'squadra angolo 45 30 60',
  protractor: 'goniometro angoli gradi arco', magnifier: 'lente scrivere piccolo', reading: 'lettura leggere presentazione', timer: 'timer pomodoro studio tempo',
};

/** The tools whose name, group or usual words match what was typed. */
function useToolResults(q: string, items: BarItem[]) {
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // 1.9.05: word by word («cerca nella pagina» finds «Cerca nella nota»: every word typed must be somewhere in the
  // name, the group or the usual words; little words like «nella» do not count). The best matches come first.
  const SMALL = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'uno', 'di', 'a', 'da', 'in', 'con', 'su', 'per', 'tra', 'fra', 'e', 'o', 'del', 'della', 'dei', 'delle', 'nel', 'nella', 'nei', 'nelle', 'sul', 'sulla', 'al', 'alla', 'mio', 'mia']);
  const all = norm(q.trim()).split(/[^a-z0-9%]+/).filter(Boolean);
  const words = all.filter((w) => !SMALL.has(w)).length ? all.filter((w) => !SMALL.has(w)) : all;
  const score = (name: string, extra: string) => {
    if (!words.length) return 1;
    const n = norm(name), hay = `${n} ${norm(extra)}`;
    let sc = 0;
    for (const w of words) {
      // A word typed fully counts more than a piece of one; the name counts more than the usual words.
      const inName = n.split(/\s+/).some((x) => x.startsWith(w)), inHay = hay.includes(w);
      if (!inHay) return 0;
      sc += inName ? 3 : 1;
    }
    return sc + (n.startsWith(words[0]) ? 2 : 0);
  };
  const tools = items.filter((it) => it.show && it.id !== 'search')
    .map((it) => ({ it, s: score(toolInfo(it.id)?.label ?? it.label, `${it.label} ${toolInfo(it.id)?.short ?? ''} ${toolInfo(it.id)?.group ?? ''} ${TOOL_WORDS[it.id] ?? ''}`) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.it);
  const kinds = KINDS.filter((k) => score(k.label, `${SHORT[k.id]} penna strumento portapenne`) > 0);
  return { tools, kinds };
}

function ToolResults({ tools, kinds, onRun, onKind }: { tools: BarItem[]; kinds: typeof KINDS; onRun: (run: () => void) => void; onKind: (k: Kind) => void }) {
  return (
    <div className="search-res">
      {tools.map((it) => (
        <button key={it.id} className="res-row" disabled={it.disabled} onClick={() => onRun(it.run)}>
          <span className="more-ic">{TOOL_ICONS[it.id] ?? it.icon}</span><span>{toolInfo(it.id)?.label ?? it.label}</span><small>{toolInfo(it.id)?.group}</small>
        </button>
      ))}
      {kinds.map((k) => (
        <button key={k.id} className="res-row" onClick={() => onKind(k.id)}>
          <span className="more-ic"><KindIcon kind={k.id} size={20} /></span><span>{k.label}</span><small>{$t("Portapenne")}</small>
        </button>
      ))}
      {!tools.length && !kinds.length && <p className="set-hint">{$t("Nessuno strumento con questo nome.")}</p>}
    </div>
  );
}

/** Type the name of what you need: tools of the bar, pens and actions. */
function ToolSearch({ items, onRun, onKind }: { items: BarItem[]; onRun: (run: () => void) => void; onKind: (k: Kind) => void }) {
  const [q, setQ] = useState('');
  const r = useToolResults(q, items);
  return (
    <div className="opts">
      <TextIn className="search" autoFocus placeholder={$t("Es. gomma, righello, grafico…")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={$t("Nome dello strumento")} />
      <ToolResults {...r} onRun={onRun} onKind={onKind} />
    </div>
  );
}

/** The same search as a real field in the bar: the results open under it while typing. */
function BarSearch({ items, up, onOpen, onRun, onKind }: { items: BarItem[]; up: boolean; onOpen?: () => void; onRun: (run: () => void) => void; onKind: (k: Kind) => void }) {
  const [q, setQ] = useState('');
  const [box, setBox] = useState<DOMRect | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const r = useToolResults(q, items);
  const close = () => { setQ(''); setBox(null); field.current?.blur(); };
  const run = (f: () => void) => { close(); onRun(f); };
  const kind = (k: Kind) => { close(); onKind(k); };
  const W = Math.min(320, innerWidth - 16);
  return (
    <div className="tb-search" onClick={(e) => { if (!(e.target as HTMLElement).closest('.tb-search-res, .tb-search-catch, .tb-search-x')) field.current?.focus(); }}>
      <Search size={16} />
      <TextIn ref={field} value={q} placeholder={$t("Cerca strumento")} aria-label={$t("Cerca uno strumento")} enterKeyHint="go"
        onFocus={(e) => { onOpen?.(); setBox(e.currentTarget.getBoundingClientRect()); }}
        onChange={(e) => { setQ(e.target.value); setBox(e.currentTarget.getBoundingClientRect()); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          if (e.key === 'Enter') { if (r.tools[0]) run(r.tools[0].run); else if (r.kinds[0]) kind(r.kinds[0].id); }
        }} />
      {q && <button className="tb-search-x" onPointerDown={(e) => e.preventDefault()} onClick={close} aria-label={$t("Cancella la ricerca")}><X size={14} /></button>}
      {box && (
        <div className="tb-search-res" onPointerDown={(e) => e.preventDefault()}
          style={{ left: Math.max(8, Math.min(innerWidth - W - 8, box.left)), width: W, ...(up ? { bottom: innerHeight - box.top + 8 } : { top: box.bottom + 8 }) }}>
          <ToolResults {...r} onRun={run} onKind={kind} />
        </div>
      )}
      {box && <div className="tb-search-catch" onPointerDown={(e) => { e.stopPropagation(); close(); }} />}
    </div>
  );
}

function useCurrentPageId(block: InkBlock) {
  const { page: i } = useCurrentPage(block.id);
  return block.pages[Math.min(i, block.pages.length - 1)].id;
}
const nid = () => Math.random().toString(36).slice(2, 10);

const LINK_STYLES: { id: NonNullable<PageItem['linkStyle']>; label: string; hint: string }[] = [
  { id: 'card', label: $t("Anteprima"), hint: $t("Titolo, riassunto e immagine (come Wikipedia)") },
  { id: 'button', label: $t("Pulsante"), hint: $t("Un pulsante con il tuo testo") },
  { id: 'short', label: $t("Link breve"), hint: $t("Solo il testo, sottolineato") },
  { id: 'full', label: $t("Link esteso"), hint: $t("L’indirizzo completo") },
];

/** A link on the page: to a site, a video or another note, in one of four looks. */
/** Open a video, a web page or a video file of the device in the floating window. */
function FloatPanel({ onDone }: { onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState(getLinkOpen());
  const file = useRef<HTMLInputElement>(null);
  const go = () => { const u = url.trim(); if (!u) return; floatUrl(normalizeUrl(u)); onDone(); };
  return (
    <div className="opts">
      <p className="set-hint">{$t("Un video o un sito restano in una finestrella sopra la nota mentre scrivi: la sposti dalla barra, la ingrandisci dall’angolo e la riduci a una striscia. Niente viene scaricato.")}</p>
      <TextIn className="search" autoFocus inputMode="url" placeholder={$t("Indirizzo di un video (YouTube, Vimeo…) o di un sito")} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} aria-label={$t("Indirizzo da aprire")} />
      <button className="btn primary" disabled={!url.trim()} onClick={go}>{$t("Apri nella finestra")}</button>
      <button className="btn" onClick={() => file.current?.click()}><Film size={16} /> {$t("Video o audio dal dispositivo")}</button>
      <input ref={file} type="file" accept="video/*,audio/*,.mkv,.avi,.mov,.m4v" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { floatFile(f); onDone(); } }} />
      <p className="panel-label">{$t("I link nelle note si aprono")}</p>
      <Seg full value={mode} options={[{ id: 'float', label: $t("Nella finestra mobile") }, { id: 'browser', label: $t("Nel browser") }]} onChange={(v) => { setLinkOpen(v); setMode(v); }} />
    </div>
  );
}

function LinkPanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const pageId = useCurrentPageId(block);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [style, setStyle] = useState<NonNullable<PageItem['linkStyle']>>('button');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toNote = !url && !!linkClipboard;
  const insert = async () => {
    setErr('');
    const u = url.trim() ? normalizeUrl(url.trim()) : '';
    if (!u && !linkClipboard) { setErr($t("Scrivi un indirizzo, oppure copia prima il collegamento a una nota.")); return; }
    let label = text.trim() || (u ? (isVideo(u) ? $t("Guarda il video") : u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) : linkClipboard!.label);
    let desc: string | undefined, thumb: string | undefined;
    if (style === 'card' && u) {
      setBusy(true);
      try {
        const { linkPreview } = await import('./WebSnapshot');
        const pv = await linkPreview(u);
        if (!text.trim()) label = pv.title; desc = pv.desc; thumb = pv.thumb;
      } catch { /* no preview: the card shows just the title */ }
      setBusy(false);
    }
    const w = style === 'card' ? 320 : style === 'full' ? 300 : 200;
    const item: PageItem = { id: nid(), type: 'link', ...(u ? { url: u } : { target: linkClipboard!.target }), text: label, linkStyle: style, desc, thumb, x: 0, y: 0, w, h: style === 'card' ? 110 : 44 };
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, item } }));
    onDone();
  };
  return (
    <div className="opts">
      <TextIn className="search" autoFocus inputMode="url" placeholder={linkClipboard ? $t("Indirizzo, oppure lascia vuoto per “{0}”", [linkClipboard.label]) : $t("Indirizzo del sito o del video")} value={url} onChange={(e) => setUrl(e.target.value)} aria-label={$t("Indirizzo")} />
      <TextIn className="search" placeholder={style === 'card' ? $t("Titolo (facoltativo: lo prendo dalla pagina)") : $t("Testo da mostrare (facoltativo)")} value={text} onChange={(e) => setText(e.target.value)} aria-label={$t("Testo del link")} />
      <div className="link-styles">
        {LINK_STYLES.map((s) => (
          <button key={s.id} className={style === s.id ? 'link-style on' : 'link-style'} onClick={() => setStyle(s.id)} aria-pressed={style === s.id}>
            <span className={`ls-demo ls-${s.id}`}>{s.id === 'card' ? <><i /><span><b>{$t("Titolo")}</b><small>{$t("Riassunto…")}</small></span></> : s.id === 'button' ? $t("Apri") : s.id === 'short' ? 'link' : 'sito.it/pagina'}</span>
            <b>{s.label}</b><small>{s.hint}</small>
          </button>
        ))}
      </div>
      {toNote && <p className="set-hint">{$t("Senza indirizzo, il link porta alla nota copiata: “{0}”.", [linkClipboard!.label])}</p>}
      {err && <p className="set-msg">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={insert}>{busy ? $t("Leggo la pagina…") : $t("Inserisci il link")}</button>
    </div>
  );
}

/** Empty plane to draw on, or one with a little table of values. */
function PlanePanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const pageId = useCurrentPageId(block);
  const [quad, setQuad] = useState<1 | 2 | 4>(4);
  const [data, setData] = useState(false);
  const insert = () => {
    const size = quad === 1 ? [300, 260] : quad === 2 ? [380, 220] : [340, 340];
    const item: PageItem = { id: nid(), type: 'plane', plane: newPlane(quad, data), x: 0, y: 0, w: size[0], h: size[1] };
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, item } }));
    onDone();
    if (data) setTimeout(() => dispatchEvent(new CustomEvent('plane-edit', { detail: item.id })), 250);
  };
  return (
    <div className="opts">
      <div>
        <p className="set-sub">{$t("Quadranti")}</p>
        <div className="plane-pick">
          {([1, 2, 4] as const).map((q) => (
            <button key={q} className={quad === q ? 'on' : ''} onClick={() => setQuad(q)} aria-pressed={quad === q}>
              <img alt="" src={planeIconSvg(q)} />
              {q === 1 ? $t("1 quadrante") : q === 2 ? $t("2 quadranti") : $t("4 quadranti")}
            </button>
          ))}
        </div>
      </div>
      <Seg full value={data ? 'd' : 'f'} options={[{ id: 'f', label: $t("Libero, per disegnarci") }, { id: 'd', label: $t("Con tabella di dati") }]} onChange={(v) => setData(v === 'd')} />
      <p className="set-hint">{data ? $t("Scrivi i valori di x e y in una tabella: i punti compaiono sul grafico. Puoi comunque scriverci sopra con la penna.") : $t("Assi e griglia: disegna tu la funzione con la penna.")} {$t("Per spostarlo o ingrandirlo usa il lazo.")}</p>
      <button className="btn primary" onClick={insert}>{$t("Inserisci il piano")}</button>
    </div>
  );
}

/** The table of a plane: points, axis names and ranges. */
function PlaneData({ block, id, onChange }: { block: InkBlock; id: string; onChange: (b: InkBlock) => void }) {
  const page = block.pages.find((p) => p.items?.some((x) => x.id === id));
  const it = page?.items?.find((x) => x.id === id);
  if (!page || !it?.plane) return <p className="set-hint">{$t("Il grafico non c’è più.")}</p>;
  const p = it.plane;
  const set = (np: Partial<typeof p>) => onChange({ ...block, pages: block.pages.map((pg) => (pg.id === page.id ? { ...pg, items: pg.items!.map((x) => (x.id === id ? { ...x, plane: { ...p, ...np } } : x)) } : pg)) });
  const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return isFinite(n) ? n : 0; };
  const rows = p.pts.length ? p.pts : [];
  const fit = () => {
    if (!p.pts.length) return;
    const mx = Math.max(...p.pts.map(([x]) => Math.abs(x))), my = Math.max(...p.pts.map(([, y]) => Math.abs(y)));
    const nice = (v: number) => { const st = niceStep(v || 1, 5); return Math.ceil((v || 1) / st) * st; };
    const neg = p.pts.some(([x]) => x < 0), negY = p.pts.some(([, y]) => y < 0);
    set({ xMax: nice(mx), yMax: nice(my), quad: negY ? 4 : neg ? 2 : p.quad });
  };
  return (
    <div className="opts">
      <div className="plane-table">
        <div className="pt-head"><TextIn value={p.xLabel} onChange={(e) => set({ xLabel: e.target.value })} aria-label={$t("Nome dell’asse x")} /><TextIn value={p.yLabel} onChange={(e) => set({ yLabel: e.target.value })} aria-label={$t("Nome dell’asse y")} /><span /></div>
        {rows.map(([x, y], i) => (
          <div key={i} className="pt-row">
            <input inputMode="decimal" defaultValue={String(x).replace('.', decSep())} onBlur={(e) => set({ pts: p.pts.map((q, j) => (j === i ? [num(e.target.value), q[1]] : q)) })} aria-label={$t("x del punto {0}", [i + 1])} />
            <input inputMode="decimal" defaultValue={String(y).replace('.', decSep())} onBlur={(e) => set({ pts: p.pts.map((q, j) => (j === i ? [q[0], num(e.target.value)] : q)) })} aria-label={$t("y del punto {0}", [i + 1])} />
            <button className="icon small" onClick={() => set({ pts: p.pts.filter((_, j) => j !== i) })} aria-label={$t("Togli il punto")}><Trash2 size={15} /></button>
          </div>
        ))}
        <button className="text-btn" onClick={() => set({ pts: [...p.pts, [p.pts.length ? p.pts[p.pts.length - 1][0] + 1 : 0, 0]] })}><Plus size={15} /> {$t("Aggiungi un punto")}</button>
      </div>
      <label className="opt"><span className="opt-l"><span>{$t("Unisci i punti con una linea")}</span></span><input type="checkbox" className="switch" checked={p.line} onChange={(e) => set({ line: e.target.checked })} /></label>
      <Opt label={$t("Colore")}>
        <span className="sw-row">{['#1e88e5', '#e53935', '#43a047', '#8e24aa', '#222222'].map((c) => <button key={c} className={p.color === c ? 'sw on' : 'sw'} style={{ background: c }} onClick={() => set({ color: c })} aria-label={colorName(c)} title={colorName(c)} />)}</span>
      </Opt>
      <PlaneFns p={p} set={set} />
      <Opt label={$t("Fino a")} hint={$t("Valore massimo sugli assi")}>
        <span className="pt-max">x <input inputMode="decimal" defaultValue={p.xMax} onBlur={(e) => set({ xMax: Math.max(0.1, Math.abs(num(e.target.value))) })} aria-label={$t("Massimo x")} /> {$t("y")} <input inputMode="decimal" defaultValue={p.yMax} onBlur={(e) => set({ yMax: Math.max(0.1, Math.abs(num(e.target.value))) })} aria-label={$t("Massimo y")} /></span>
      </Opt>
      <button className="btn" onClick={fit}>{$t("Adatta gli assi ai dati")}</button>
    </div>
  );
}

/** Functions drawn on the plane: remove them, add one, and redraw them when the axes change. */
function PlaneFns({ p, set }: { p: PlaneSpec; set: (np: Partial<PlaneSpec>) => void }) {
  const [txt, setTxt] = useState('');
  const [err, setErr] = useState('');
  const range = `${p.quad}:${p.xMax}`;
  const last = useRef(range);
  useEffect(() => {
    if (last.current === range || !p.fns?.length) { last.current = range; return; }
    last.current = range;
    void import('./MathPanel').then(({ resamplePlane }) => resamplePlane(p)).then((np) => { if (np) set({ fns: np.fns }); });
  }, [range]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => {
    if (!txt.trim()) return;
    setErr('');
    const { cas } = await import('../cas');
    const { x0, x1 } = planeRange(p);
    const r = await cas({ input: txt, op: 'plot', x0, x1, n: 480 });
    if (!r.ok || !r.curves?.length) { setErr($t("Per il grafico scrivi una o più funzioni di x, separate da “;”.")); return; }
    const fns = [...(p.fns ?? []), ...r.curves.map((c, i) => ({ expr: c.expr, tex: c.tex, color: FN_COLORS[((p.fns?.length ?? 0) + i) % FN_COLORS.length], segs: c.segs }))];
    set({ fns }); setTxt('');
  };
  return (
    <div className="plane-fns">
      <p className="panel-label">{$t("Funzioni")}</p>
      {(p.fns ?? []).map((f, i) => (
        <div key={i} className="pt-row fn-row">
          <span className="fn-dot" style={{ background: f.color }} /><code>y = {f.expr.replace(/\*\*/g, '^').replace(/\*/g, '·')}</code>
          <button className="icon small" onClick={() => set({ fns: p.fns!.filter((_, j) => j !== i) })} aria-label={$t("Togli la funzione")}><Trash2 size={15} /></button>
        </div>
      ))}
      <div className="pt-row fn-add">
        <TextIn value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="x^2 - 1" aria-label={$t("Nuova funzione")} onKeyDown={(e) => { if (e.key === 'Enter') void add(); }} />
        <button className="btn" onClick={() => void add()}><Plus size={15} /> {$t("Disegna")}</button>
      </div>
      {err && <p className="mp-error small">{err}</p>}
    </div>
  );
}

/** Put the saved signature on the page (draw it the first time). */
function SignaturePanel({ block, onDone }: { block: InkBlock; onDone: () => void }) {
  const pageId = useCurrentPageId(block);
  const sig = useSignature();
  const [draw, setDraw] = useState(!sig);
  const place = () => {
    const s = getSignature();
    if (!s) return;
    // About 5 cm wide on the page.
    const k = 190 / s.w;
    const strokes = s.strokes.map((st) => ({ ...st, size: st.size * k, pts: st.pts.map((v, i) => (i % 3 === 2 ? v : v * k)) }));
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, strokes, w: s.w * k, h: s.h * k } }));
    onDone();
  };
  if (draw) return <div className="opts"><p className="set-hint">{$t("Disegna la tua firma: la salvo e poi la metti con un tocco, anche sui PDF. La ritrovi in Impostazioni > Scrivere a mano.")}</p><SignaturePad onDone={() => setDraw(false)} /></div>;
  return (
    <div className="opts">
      {sig && <div className="sig-saved"><SignaturePreview sig={sig} height={70} /></div>}
      <button className="btn primary" onClick={place}>{$t("Metti la firma sulla pagina")}</button>
      <button className="text-btn" onClick={() => setDraw(true)}>{$t("Ridisegna la firma")}</button>
      <p className="set-hint">{$t("Compare al centro dello schermo, già selezionata: trascinala dove serve e ridimensionala.")}</p>
    </div>
  );
}

/** A short piece of tape with its colour and decoration (options and pen case). */
export function TapeSwatch({ color, pattern, w = 46, h = 16, cap }: { color: string; pattern?: TapePattern; w?: number; h?: number; cap?: 'flat' | 'round' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const k = Math.min(3, window.devicePixelRatio || 1);
    c.width = w * k; c.height = h * k;
    const ctx = c.getContext('2d'); if (!ctx) return;
    ctx.scale(k, k);
    drawStroke(ctx, { tool: 'tape', color, size: h - 4, pressure: false, pts: [h / 2, h / 2, 0.5, w - h / 2, h / 2, 0.5], ...(pattern ? { pattern } : {}), ...(cap === 'round' ? { cap } : {}) });
  }, [color, pattern, w, h, cap]);
  return <canvas ref={ref} style={{ width: w, height: h }} aria-hidden />;
}

/** Laser pointer: only the dot, or a trail whose length can be chosen (1.9.03). */
function LaserOptions() {
  const [lp, setLp] = useState<LaserPrefs>(getLaser);
  const upd = (p: Partial<LaserPrefs>) => { setLaser(p); setLp(getLaser()); };
  return (
    <div>
      <p className="set-sub">{$t("Puntatore laser")}</p>
      <Seg full value={lp.mode} options={[{ id: 'dot', label: $t("Solo il puntino") }, { id: 'trail', label: $t("Con la scia") }]} onChange={(v) => upd({ mode: v as LaserPrefs['mode'] })} />
      {lp.mode === 'trail' && (
        <Slider label={$t("Lunghezza della scia")} value={lp.trail / 1000} min={0.2} max={5} step={0.1} unit="s" onChange={(v) => upd({ trail: Math.round(v * 1000) })} />
      )}
    </div>
  );
}
