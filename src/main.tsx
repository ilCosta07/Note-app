import { createRoot } from 'react-dom/client';
import App from './App';
import { applyTheme } from './settings';
import { setLocalChangeHandler } from './db';
import { scheduleSync, startSync } from './sync';
import './styles.css';

applyTheme();
setLocalChangeHandler(scheduleSync);
startSync();
createRoot(document.getElementById('root')!).render(
  <App />,
);
