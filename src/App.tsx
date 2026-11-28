import { useEffect, useRef, useState } from 'react';
import { hasPin } from './settings';
import { onSecureChange, isUnlocked } from './secure';
import LockScreen from './components/LockScreen';
import NoteList from './components/NoteList';
import Editor from './components/Editor';
import SettingsView from './components/SettingsView';
import SecureView from './components/SecureView';

export type View =
  | { name: 'list'; trash?: boolean; secure?: boolean; folder?: string }
  | { name: 'edit'; id: string; secure?: boolean }
  | { name: 'settings' }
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

  const go = (v: View) => {
    history.pushState({ depth: stackRef.current.length }, '');
    setStack((s) => [...s, v]);
  };
  const back = () => (stackRef.current.length > 1 ? history.back() : undefined);

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;

  switch (view.name) {
    case 'edit':
      return <Editor key={view.id} id={view.id} onBack={back} />;
    case 'settings':
      return <SettingsView onBack={back} go={go} />;
    case 'secure':
      return <SecureView go={go} onBack={back} />;
    default:
      return <NoteList key={`${view.trash}-${view.secure}-${view.folder}`} trash={!!view.trash} secure={!!view.secure} folder={view.folder ?? null} go={go} onBack={back} />;
  }
}
