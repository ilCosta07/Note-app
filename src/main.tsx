import { createRoot } from 'react-dom/client';
import App from './App';
import { DialogHost } from './dialogs';
import Tutorial from './components/Tutorial';
import { applyTheme } from './settings';
import { setLocalChangeHandler } from './db';
import { scheduleSync, startSync } from './sync';
import { setPrefsChangeHandler } from './prefs';
import './styles.css';

applyTheme();
setLocalChangeHandler(scheduleSync);
setPrefsChangeHandler(scheduleSync);
startSync();
// Automatic local backup (if turned on in Settings).
import('./backup').then(({ backupIfDue }) => { backupIfDue(); setInterval(backupIfDue, 3_600_000); });
createRoot(document.getElementById('root')!).render(
  <><App /><DialogHost /><Tutorial /></>,
);
