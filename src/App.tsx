import { Columns2, Rows2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { hasPin } from './settings';
import { onSecureChange, isUnlocked } from './secure';
import LockScreen from './components/LockScreen';
import { quoteOfTheDay } from './quotes';
import NoteList from './components/NoteList';
// Loaded when first opened, not at every start: the editor with the handwriting tools, Settings and the secure
// folder are a large part of the app's code (the home appears sooner).
import { TimerSheet, TimerWidget } from './components/Timer';
import FloatWin from './components/FloatWin';
import { RecBar } from './components/RecPanel';
import { $t, locale } from './i18n';
import { lazy, Suspense } from 'react';
import { backKey } from './backkey';
import { covered, getKeysOn, penDown } from './shortcuts';
const Editor = lazy(() => import('./components/Editor'));
const SettingsView = lazy(() => import('./components/SettingsView'));
const SecureView = lazy(() => import('./components/SecureView'));
const AssistPanel = lazy(() => import('./components/AssistPanel'));
const WhatsNew = lazy(() => import('./components/WhatsNew'));
const ModelReady = lazy(() => import('./components/ModelReady'));
const ShortcutsSheet = lazy(() => import('./components/ShortcutsSheet'));
const CardMaker = lazy(() => import('./components/Deck').then((m) => ({ default: m.CardMaker })));

export type View =
  | { name: 'list'; trash?: boolean; secure?: boolean; folder?: string }
  | { name: 'edit'; id: string; secure?: boolean }
  | { name: 'settings'; section?: string; focus?: string }
  | { name: 'secure' };

const LOCK_AFTER_MS = 60_000;
const inSecure = (v: View) => v.name === 'secure' || ((v.name === 'list' || v.name === 'edit') && !!v.secure);

export default function App() {
  const [locked, setLocked] = useState(hasPin());
  // Screens form a stack: "back" (button or Android back) returns to the previous one.
  // If Android restarted the app a moment ago (e.g. a keyboard was attached), reopen the note that was open.
  const [stack, setStack] = useState<View[]>(() => {
    try {
      const r = JSON.parse(localStorage.getItem('lastScreen') || 'null') as { v: View; at: number } | null;
      if (r && r.v.name === 'edit' && !r.v.secure && Date.now() - r.at < 15 * 60_000) return [{ name: 'list' }, r.v];
    } catch { /* ignore */ }
    return [{ name: 'list' }];
  });
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const view = stack[stack.length - 1];
  useEffect(() => {
    const save = () => { try { localStorage.setItem('lastScreen', JSON.stringify({ v: stackRef.current[stackRef.current.length - 1], at: Date.now() })); } catch { /* ignore */ } };
    save();
    const t = setInterval(save, 30_000);
    document.addEventListener('visibilitychange', save);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', save); };
  }, [view]);
  const skipPop = useRef(false);
  const popN = useRef(0);

  // Optional lock of the whole app (off unless a PIN is set in Settings).
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hasPin() && hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // When the secure folder locks, leave every screen that belongs to it.
  useEffect(() => onSecureChange(() => {
    if (!isUnlocked() && stackRef.current.some(inSecure)) {
      const keep = stackRef.current.findIndex(inSecure);
      const n = stackRef.current.length - keep;
      setStack((s) => (s.slice(0, keep).length ? s.slice(0, keep) : [{ name: 'list' }]));
      if (n > 0) { skipPop.current = true; history.go(-n); }
    }
  }), []);

  useEffect(() => {
    const onPop = () => {
      if (skipPop.current) { skipPop.current = false; return; }
      // «Home» goes back several screens at once (history.go(-n)): one popstate for all of them.
      const k = popN.current || 1;
      popN.current = 0;
      const s = stackRef.current;
      let keep = Math.max(1, s.length - k);
      // 1.9.05: back from a note goes to the list or folder it was opened from, not to the note before it
      // (a note opened from a link or a source of «Chiedi alle tue note» stays among the tabs).
      if (k === 1 && s[s.length - 1]?.name === 'edit') { while (keep > 1 && s[keep - 1].name === 'edit') keep--; }
      const extra = s.length - k - keep;
      setStack(s.slice(0, keep));
      if (extra > 0) { skipPop.current = true; history.go(-extra); }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Open notes stay as tabs; one more note can be shown beside the current one (split screen).
  const [tabs, setTabs] = useState<string[]>([]);
  const [sideId, setSideId] = useState<string | null>(null);
  const [split, setSplit] = useState(50);
  // Side by side ('v', a vertical bar between the notes) or one above the other ('h'). Remembered on this device.
  const [splitDir, setSplitDirState] = useState<'v' | 'h'>(() => { try { return localStorage.getItem('splitDir') === 'h' ? 'h' : 'v'; } catch { return 'v'; } });
  const setSplitDir = (d: 'v' | 'h') => { setSplitDirState(d); try { localStorage.setItem('splitDir', d); } catch { /* ignore */ } };
  const addTab = (id: string) => setTabs((t) => (t.includes(id) ? t : [...t, id].slice(-8)));
  useEffect(() => {
    // A note reopened after a restart: back must still return to the list.
    const top = stackRef.current[stackRef.current.length - 1];
    if (stackRef.current.length > 1 && top.name === 'edit') { history.pushState({ depth: 1 }, ''); addTab(top.id); }
  }, []);

  const go = (v: View) => {
    history.pushState({ depth: stackRef.current.length }, '');
    if (v.name === 'edit') addTab(v.id);
    setStack((s) => [...s, v]);
    // A new screen starts from its top.
    requestAnimationFrame(() => window.scrollTo(0, 0));
  };
  const showTab = (id: string) => {
    if (id === sideId) setSideId(null);
    setStack((s) => [...s.slice(0, -1), { name: 'edit', id }]);
  };
  const closeTab = (id: string) => {
    const rest = tabs.filter((t) => t !== id);
    setTabs(rest);
    if (sideId === id) setSideId(null);
    if (view.name === 'edit' && view.id === id) { if (rest.length) showTab(rest[rest.length - 1]); else back(); }
  };
  // A link was tapped: open its note beside the current one (or switch to it), then show the spot.
  useEffect(() => {
    const f = async (e: Event) => {
      const t = (e as CustomEvent).detail as { note: string; page?: string };
      const { db } = await import('./db');
      const target = await db.notes.get(t.note).catch(() => undefined);
      if (!target || target.deletedAt || (target as { purged?: boolean }).purged) { const { toast } = await import('./dialogs'); toast($t("La nota collegata non c'è più (è stata eliminata)")); return; }
      const cur = stackRef.current[stackRef.current.length - 1];
      addTab(t.note);
      // Side by side only where there is room for two notes; on a phone the linked note simply opens.
      if (cur.name === 'edit' && cur.id !== t.note && innerWidth >= 700) setSideId(t.note);
      else if (cur.name === 'edit' && cur.id !== t.note) go({ name: 'edit', id: t.note });
      else if (cur.name !== 'edit') go({ name: 'edit', id: t.note });
      setTimeout(() => dispatchEvent(new CustomEvent('goto', { detail: t })), 300);
    };
    addEventListener('open-link', f);
    return () => removeEventListener('open-link', f);
  });
  useEffect(() => {
    const on = !!sideId && view.name === 'edit';
    document.documentElement.classList.toggle('split-on', on && splitDir === 'v');
    document.documentElement.classList.toggle('split-h', on && splitDir === 'h');
    document.documentElement.style.setProperty('--split', `${split}%`);
    // The pages measure themselves again for the new space.
    requestAnimationFrame(() => dispatchEvent(new Event('resize')));
  }, [sideId, view, split, splitDir]);
  const back = () => (stackRef.current.length > 1 ? history.back() : undefined);
  /** The main screen (the list at the top, out of every folder), from wherever: «Home» in a note. */
  const home = () => {
    // 1.9.07: from a note opened inside a folder the house goes back to that folder (the list it came from);
    // from a note opened on the main screen, to the main screen.
    const st = stackRef.current;
    let at = 0;
    for (let i = st.length - 2; i >= 0; i--) { const v = st[i] as { name: string; folder?: string; trash?: boolean }; if (v.name === 'list') { at = v.folder && !v.trash ? i : 0; break; } }
    const n = st.length - 1 - at;
    if (n <= 0) return;
    popN.current = n;
    history.go(-n);
  };

  // Android: something shared to the app, or a widget button → open it as a new note.
  useEffect(() => {
    const check = async () => {
      const { takeShared, takeWidgetAsk, takeSharedFile } = await import('./importers');
      const n = await takeShared().catch(() => null);
      const fileName = takeSharedFile();
      const ask = takeWidgetAsk();
      if (ask && 'open' in ask) { go({ name: 'edit', id: ask.open }); return; }
      if (ask && 'study' in ask) {
        // The deck with the most cards due today (or the decks' list when there are none).
        const { scanNotes } = await import('./db');
        const { deckOf, dueList } = await import('./study');
        const decks = (await scanNotes((x) => !x.deletedAt && !x.purged && deckOf(x) ? x : null)).map((x) => ({ x, k: dueList(deckOf(x)!).length })).sort((a, b) => b.k - a.k);
        if (decks.length) go({ name: 'edit', id: decks[0].x.id });
        return;
      }
      if (!n) return;
      const { saveNote } = await import('./db');
      // A file opened with the app: ask where to put it before it opens.
      const { askImportDetails } = await import('./importask');
      const m = fileName ? await askImportDetails({ note: n, fileName }) : n;
      await saveNote(m);
      go({ name: 'edit', id: m.id });
      // "Registra" from the widget: the recording starts as soon as the note is open.
      if (ask && 'record' in ask) setTimeout(() => dispatchEvent(new Event('rec-start')), 900);
    };
    check();
    addEventListener('share-in', check);
    // Windows app: files opened with it ("Apri con") become notes, like from "Importa file".
    const desk = (window as unknown as { desktop?: { takeOpened?: () => Promise<{ name: string; data: Uint8Array }[]>; onOpened?: (cb: () => void) => void } }).desktop;
    const openDesk = async () => {
      const list = await desk?.takeOpened?.().catch(() => []) ?? [];
      for (const f of list) {
        const { importFileNote } = await import('./importers');
        const n = await importFileNote(new File([f.data], f.name)).catch(() => null);
        if (!n) continue;
        const { saveNote } = await import('./db');
        const { askImportDetails } = await import('./importask');
        const m = await askImportDetails({ note: n, fileName: f.name });
        await saveNote(m);
        go({ name: 'edit', id: m.id });
      }
    };
    if (desk?.takeOpened) { void openDesk(); desk.onOpened?.(() => void openDesk()); }
    return () => removeEventListener('share-in', check);
  }, []);
  const [timerSheet, setTimerSheet] = useState(false);
  // 1.9.07: the Android back key (MainActivity asks the page first; false = the app goes to the background).
  useEffect(() => {
    const w = window as unknown as { __androidBack?: () => boolean };
    w.__androidBack = () => backKey(() => stackRef.current.length, () => history.back());
    return () => { delete w.__androidBack; };
  }, []);
  // Esc (keyboard on PC) closes the sheet on top.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.dlg-backdrop')) return;
      const bd = [...document.querySelectorAll('.sheet-backdrop, .fab-backdrop')].pop();
      if (bd) { bd.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); bd.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
  // PC: Ctrl+N a new quick note (in the folder where one is), F1 the list of the shortcuts.
  const [keysSheet, setKeysSheet] = useState(false);
  useEffect(() => { const f = () => setKeysSheet(true); addEventListener('open-shortcuts', f); return () => removeEventListener('open-shortcuts', f); }, []);
  const making = useRef(false);
  useEffect(() => {
    const f = async (e: KeyboardEvent) => {
      const isNew = e.key.toLowerCase() === 'n' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      const isHelp = e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.metaKey;
      if ((!isNew && !isHelp) || !getKeysOn() || locked) return;
      e.preventDefault();
      if (e.repeat || covered() || penDown()) return;
      if (isHelp) { setKeysSheet(true); return; }
      const v = stackRef.current[stackRef.current.length - 1];
      // In a list the list itself makes it (its folder, its label, the secure folder); the locked secure folder makes none.
      if (v.name === 'secure' && !document.querySelector('.fab')) return;
      if ((v.name === 'list' && !v.trash) || v.name === 'secure') { dispatchEvent(new Event('new-ink-note')); return; }
      if (making.current) return;
      making.current = true;
      try {
        const { db, newNote, saveNote } = await import('./db');
        const n = newNote('ink');
        const cur = v.name === 'edit' ? await db.notes.get(v.id) : undefined;
        if (cur?.folder) n.folder = cur.folder;
        const sec = v.name === 'edit' && (!!v.secure || !!cur?.secure);
        if (sec) { n.secure = true; n.encrypt = cur?.encrypt; }
        await saveNote(n);
        go({ name: 'edit', id: n.id, ...(sec ? { secure: true } : {}) });
      } finally { making.current = false; }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  });
  // Other screens can open a part of Settings directly (e.g. "Scegli cosa mettere nella barra").
  useEffect(() => {
    const f = (e: Event) => go({ name: 'settings', section: (e as CustomEvent).detail });
    addEventListener('open-settings', f);
    return () => removeEventListener('open-settings', f);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => setTimerSheet(true); addEventListener('open-timer', f); return () => removeEventListener('open-timer', f); }, []);
  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;
  return <><Suspense fallback={<div className="screen" />}>{screen()}</Suspense><RecBar /><FloatWin /><TimerWidget /><Suspense fallback={null}><CardMaker /><WhatsNew /><ModelReady /></Suspense>{timerSheet && <TimerSheet onClose={() => setTimerSheet(false)} />}{keysSheet && <Suspense fallback={null}><ShortcutsSheet onClose={() => setKeysSheet(false)} /></Suspense>}<DailyQuote /><Suspense fallback={null}><AssistPanel /></Suspense></>;

  function screen() {

  switch (view.name) {
    case 'edit': {
      const main = <Editor key={view.id} id={view.id} onBack={back} onHome={home} tabs={tabs} onTab={showTab} onCloseTab={closeTab} onSplit={(id) => setSideId(id)} />;
      if (!sideId || sideId === view.id) return main;
      return (
        <div className={splitDir === 'h' ? 'split h' : 'split'}>
          <div className="pane" style={splitDir === 'h' ? { height: `${split}%` } : { width: `${split}%` }}>{main}</div>
          <SplitDivider pos={split} dir={splitDir} onTurn={() => setSplitDir(splitDir === 'h' ? 'v' : 'h')}
            onDone={(x) => {
              // Dragged to an edge: the split closes (towards the right or the bottom: the first note stays; towards the left or the top: the other one).
              if (x > 85) setSideId(null);
              else if (x < 15) { const other = sideId; setSideId(null); showTab(other); }
              else setSplit(Math.min(80, Math.max(20, x)));
            }} />
          <div className="pane side"><Editor key={'side-' + sideId} id={sideId} pane="side" onBack={() => setSideId(null)} /></div>
        </div>
      );
    }
    case 'settings':
      return <SettingsView key={(view.section ?? 'menu') + (view.focus ?? '')} section={view.section} focus={view.focus} onBack={back} go={go} />;
    case 'secure':
      return <SecureView go={go} onBack={back} />;
    default:
      return <NoteList key={`${view.trash}-${view.secure}-${view.folder}`} trash={!!view.trash} secure={!!view.secure} folder={view.folder ?? null} go={go} onBack={back} />;
  }
  }
}

/** The first time the app is opened each day: a short sentence about studying (can be turned off in Settings → Aspetto). */
function DailyQuote() {
  const [q, setQ] = useState<string | null>(null);
  useEffect(() => {
    // The first time the app is seen each day: when it starts, and also when it comes back from the background
    // (on Android the app often stays open in the background from one day to the next, so "starting" is not enough).
    let t = 0;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      let tour = false;
      try { tour = !localStorage.getItem('tourList'); } catch { /* ignore */ }
      if (tour) return; // not during the first-launch tour
      clearTimeout(t);
      t = window.setTimeout(() => { const x = quoteOfTheDay(); if (x) setQ(x); }, 500);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  if (!q) return null;
  return (
    <div className="quote-back" onClick={() => setQ(null)}>
      <div className="quote-card" role="dialog" aria-label={$t("Frase del giorno")} onClick={(e) => e.stopPropagation()}>
        <p className="quote-day">{new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <p className="quote-txt">{q}</p>
        <button className="btn primary" autoFocus onClick={() => setQ(null)}>{$t("Buono studio!")}</button>
      </div>
    </div>
  );
}

/** The bar between the two notes: while it is dragged only a guide line moves (the notes are laid out once,
 *  when it is let go); near an edge the guide says that letting go closes the split. */
function SplitDivider({ pos, dir, onDone, onTurn }: { pos: number; dir: 'v' | 'h'; onDone: (x: number) => void; onTurn: () => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const x = drag ?? pos, closing = drag != null && (drag > 85 || drag < 15);
  const h = dir === 'h';
  return (
    <>
      <div className={h ? 'split-divider h' : 'split-divider'} onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } setDrag(pos); }}
        onPointerMove={(e) => { if (drag != null) setDrag(Math.min(100, Math.max(0, (h ? e.clientY / innerHeight : e.clientX / innerWidth) * 100))); }}
        onPointerUp={() => { if (drag != null) onDone(drag); setDrag(null); }} onPointerCancel={() => setDrag(null)}>
        <button className="split-turn" onClick={onTurn} title={h ? $t("Affianca le note") : $t("Una sopra l’altra")} aria-label={h ? $t("Affianca le note") : $t("Metti le note una sopra l’altra")}>
          {h ? <Columns2 size={14} /> : <Rows2 size={14} />}
        </button>
      </div>
      {drag != null && <div className={`split-guide${h ? ' h' : ''}${closing ? ' closing' : ''}`} style={h ? { top: `${x}%` } : { left: `${x}%` }}>{closing && <span>{$t("Lascia per chiudere")}</span>}</div>}
    </>
  );
}
