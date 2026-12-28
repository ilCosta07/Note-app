import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyHand } from './hand';
import { $t } from './i18n';
import App from './App';
import { DialogHost, ToastHost } from './dialogs';
import ImportSheet from './components/ImportSheet';
import Tutorial from './components/Tutorial';
import Onboarding, { needsOnboarding } from './components/Onboarding';
import { useState } from 'react';
import { applyBlueLight, applyTheme } from './settings';
import { applyAccess } from './access';
import { setLocalChangeHandler } from './db';
import { scheduleSync, startSync } from './sync';
import { setPrefsChangeHandler } from './prefs';
// Caratteri dell'interfaccia (1.9.04: Figtree per il testo, Bricolage Grotesque per titoli e nomi), inclusi nell'app perché funzioni offline.
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/figtree/latin-ext-400.css';
import '@fontsource/figtree/latin-ext-600.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/bricolage-grotesque/latin-800.css';
import '@fontsource/bricolage-grotesque/latin-ext-700.css';
import '@fontsource/bricolage-grotesque/latin-ext-800.css';
import './styles.css';
import './look.css';
import './calm.css';
import './type.css';
import './armonia.css';
import './rifinitura.css';

applyTheme();
applyAccess();
applyHand();
applyBlueLight();
// Android: handwriting written before (or on another device) becomes searchable in the background.
setTimeout(() => void import('./hwindex').then((m) => m.catchUpHw()), 5000);
// A transcription cut short when the app was closed starts again by itself.
setTimeout(() => void import('./transcribe').then((m) => m.resumeTranscriptions()), 8000);
// Every local change: sync, and the Android widgets show the news.
setLocalChangeHandler(() => { scheduleSync(); void import('./widgets').then((m) => m.scheduleWidgets()); void import('./notify').then((m) => m.scheduleNotify()); });
// Reminders and notices (if turned on in Impostazioni → Funzioni).
setTimeout(() => void import('./notify').then((m) => m.startNotify()), 3000);
setTimeout(() => void import('./widgets').then((m) => m.scheduleWidgets()), 4000);
setPrefsChangeHandler(scheduleSync);
startSync();
// Automatic local backup (if turned on in Settings).
import('./backup').then(({ backupIfDue }) => { backupIfDue(); setInterval(backupIfDue, 3_600_000); });
/** If a screen breaks, show a way out instead of a blank page (the notes are safe in the database). */
class Guard extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="crash">
        <h2>{$t("Qualcosa non ha funzionato")}</h2>
        <p className="muted">{$t("Le tue note sono al sicuro. Prova a tornare indietro o a riavviare l’app.")}</p>
        <p className="muted small">{this.state.err}</p>
        <div className="crash-btns">
          <button className="btn" onClick={() => { this.setState({ err: null }); history.back(); }}>{$t("Torna indietro")}</button>
          <button className="btn primary" onClick={() => location.reload()}>{$t("Riavvia")}</button>
        </div>
      </div>
    );
  }
}

/** First launch: language, pen or finger, pen case, quick-note sheet; then the tour. */
function FirstRun() {
  const [show, setShow] = useState(needsOnboarding);
  return show ? <Onboarding onDone={() => setShow(false)} /> : null;
}

// 1.9.03: a button touched with the finger or the pen does not keep the keyboard focus. Otherwise the space bar of a
// keyboard (e.g. on the tablet) "pressed" it again: it reopened the last tool, switched finger/pen and so on.
// Buttons reached with Tab keep their focus, so the keyboard still works as before.
window.addEventListener('click', (e) => {
  if (e.detail === 0) return; // a click made with the keyboard (Space / Enter)
  const b = (e.target as Element | null)?.closest?.('button, [role="button"]') as HTMLElement | null;
  if (b) requestAnimationFrame(() => { if (document.activeElement === b) b.blur(); });
}, true);
createRoot(document.getElementById('root')!).render(
  <><Guard><App /></Guard><DialogHost /><ImportSheet /><ToastHost /><Tutorial /><FirstRun /></>,
);
