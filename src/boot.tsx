import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyHand } from './hand';
import { $t } from './i18n';
import App from './App';
import { DialogHost, ToastHost } from './dialogs';
import Tutorial from './components/Tutorial';
import Onboarding, { needsOnboarding } from './components/Onboarding';
import { useState } from 'react';
import { applyBlueLight, applyTheme } from './settings';
import { applyAccess } from './access';
import { setLocalChangeHandler } from './db';
import { scheduleSync, startSync } from './sync';
import { setPrefsChangeHandler } from './prefs';
// Carattere dell'interfaccia (1.9.02), incluso nell'app perché funzioni offline.
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '@fontsource/plus-jakarta-sans/latin-ext-400.css';
import '@fontsource/plus-jakarta-sans/latin-ext-700.css';
import './styles.css';
import './look.css';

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

createRoot(document.getElementById('root')!).render(
  <><Guard><App /></Guard><DialogHost /><ToastHost /><Tutorial /><FirstRun /></>,
);
