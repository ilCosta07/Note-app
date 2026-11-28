import { useEffect, useState } from 'react';
import { hasPin } from './settings';
import LockScreen from './components/LockScreen';
import NoteList from './components/NoteList';
import Editor from './components/Editor';
import SettingsView from './components/SettingsView';

export type View =
  | { name: 'list'; trash?: boolean }
  | { name: 'edit'; id: string }
  | { name: 'settings' };

const LOCK_AFTER_MS = 60_000;

export default function App() {
  const [locked, setLocked] = useState(hasPin());
  const [view, setView] = useState<View>({ name: 'list' });

  // Re-lock when the app comes back after being in the background for a while.
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hasPin() && hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Android back button / browser back: go back to the list instead of leaving the app.
  useEffect(() => {
    const onPop = () => setView({ name: 'list' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Every screen other than the main list adds one history entry, so "back" always returns to the list.
  const go = (v: View) => {
    if (view.name === 'list' && !view.trash) history.pushState({ sub: true }, '');
    setView(v);
  };
  const back = () => (history.state?.sub ? history.back() : setView({ name: 'list' }));

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;

  switch (view.name) {
    case 'edit':
      return <Editor id={view.id} onBack={back} />;
    case 'settings':
      return <SettingsView onBack={back} />;
    default:
      return <NoteList trash={!!view.trash} go={go} onBack={back} />;
  }
}
