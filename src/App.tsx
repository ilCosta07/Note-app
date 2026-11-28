import { useEffect, useRef, useState } from 'react';
import { hasPin } from './settings';
import { onSecureChange, isUnlocked } from './secure';
import LockScreen from './components/LockScreen';
import NoteList from './components/NoteList';
import Editor from './components/Editor';
import SettingsView from './components/SettingsView';
import SecureView from './components/SecureView';
import { TimerSheet, TimerWidget } from './components/Timer';

export type View =
  | { name: 'list'; trash?: boolean; secure?: boolean; folder?: string }
  | { name: 'edit'; id: string; secure?: boolean }
  | { name: 'settings'; section?: string }
  | { name: 'secure' };

const LOCK_AFTER_MS = 60_000;
const inSecure = (v: View) => v.name === 'secure' || ((v.name === 'list' || v.name === 'edit') && !!v.secure);

export default function App() {
  const [locked, setLocked] = useState(hasPin());
  // Screens form a stack: "back" (button or Android back) returns to the previous one.
  const [stack, setStack] = useState<View[]>([{ name: 'list' }]);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const view = stack[stack.length - 1];
  const skipPop = useRef(false);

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
      setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Open notes stay as tabs; one more note can be shown beside the current one (split screen).
  const [tabs, setTabs] = useState<string[]>([]);
  const [sideId, setSideId] = useState<string | null>(null);
  const [split, setSplit] = useState(50);
  const addTab = (id: string) => setTabs((t) => (t.includes(id) ? t : [...t, id].slice(-8)));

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
    const f = (e: Event) => {
      const t = (e as CustomEvent).detail as { note: string; page?: string };
      const cur = stackRef.current[stackRef.current.length - 1];
      addTab(t.note);
      if (cur.name === 'edit' && cur.id !== t.note) setSideId(t.note);
      else if (cur.name !== 'edit') go({ name: 'edit', id: t.note });
      setTimeout(() => dispatchEvent(new CustomEvent('goto', { detail: t })), 300);
    };
    addEventListener('open-link', f);
    return () => removeEventListener('open-link', f);
  });
  useEffect(() => {
    const on = !!sideId && view.name === 'edit';
    document.documentElement.classList.toggle('split-on', on);
    document.documentElement.style.setProperty('--split', `${split}%`);
  }, [sideId, view, split]);
  const back = () => (stackRef.current.length > 1 ? history.back() : undefined);

  // Android: something shared to the app, or a widget button → open it as a new note.
  useEffect(() => {
    const check = async () => {
      const { takeShared } = await import('./importers');
      const n = await takeShared().catch(() => null);
      if (!n) return;
      const { saveNote } = await import('./db');
      await saveNote(n);
      go({ name: 'edit', id: n.id });
    };
    check();
    addEventListener('share-in', check);
    return () => removeEventListener('share-in', check);
  }, []);
  const [timerSheet, setTimerSheet] = useState(false);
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
  // Other screens can open a part of Settings directly (e.g. "Scegli cosa mettere nella barra").
  useEffect(() => {
    const f = (e: Event) => go({ name: 'settings', section: (e as CustomEvent).detail });
    addEventListener('open-settings', f);
    return () => removeEventListener('open-settings', f);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => setTimerSheet(true); addEventListener('open-timer', f); return () => removeEventListener('open-timer', f); }, []);
  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;
  return <>{screen()}<TimerWidget />{timerSheet && <TimerSheet onClose={() => setTimerSheet(false)} />}</>;

  function screen() {

  switch (view.name) {
    case 'edit': {
      const main = <Editor key={view.id} id={view.id} onBack={back} tabs={tabs} onTab={showTab} onCloseTab={closeTab} onSplit={(id) => setSideId(id)} />;
      if (!sideId || sideId === view.id) return main;
      return (
        <div className="split">
          <div className="pane" style={{ width: `${split}%` }}>{main}</div>
          <div className="split-divider" onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { if (e.buttons) setSplit(Math.min(80, Math.max(20, (e.clientX / innerWidth) * 100))); }} />
          <div className="pane side"><Editor key={'side-' + sideId} id={sideId} pane="side" onBack={() => setSideId(null)} /></div>
        </div>
      );
    }
    case 'settings':
      return <SettingsView key={view.section ?? 'menu'} section={view.section} onBack={back} go={go} />;
    case 'secure':
      return <SecureView go={go} onBack={back} />;
    default:
      return <NoteList key={`${view.trash}-${view.secure}-${view.folder}`} trash={!!view.trash} secure={!!view.secure} folder={view.folder ?? null} go={go} onBack={back} />;
  }
  }
}
