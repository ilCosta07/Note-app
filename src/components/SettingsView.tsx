import { useState } from 'react';
import { backupNow, backupSupported, getBackupPrefs, setBackupPrefs, type BackupPrefs } from '../backup';
import { GESTURE_ACTIONS, getGestures, setGestures, type GestureAction, type GestureSettings } from '../gestures';
import type { View } from '../App';
import { disableBiometric, lock, setSecureConfig, useSecure } from '../secure';
import { purgeNotes } from '../db';
import { ArrowLeft } from 'lucide-react';
import { SheetEditor } from './PaperEditor';
import { getDefaultSheet, setDefaultSheet, type SheetDefaults } from '../paper';
import { db, type Note } from '../db';
import { signIn, signOut, signUp, syncNow, useSync } from '../sync';
import { getTheme, hasPin, setPin, setTheme, THEMES, type Theme } from '../settings';
import { ask, confirmAsk, notify } from '../dialogs';

export default function SettingsView({ onBack, go }: { onBack: () => void; go: (v: View) => void }) {
  const { config: secureCfg } = useSecure();
  const [theme, setT] = useState<Theme>(getTheme());
  const [pinOn, setPinOn] = useState(hasPin());
  const [msg, setMsg] = useState('');

  const choose = (t: Theme) => { setTheme(t); setT(t); };

  const newPin = async () => {
    const a = await ask('Nuovo PIN (da 4 a 8 cifre)', '', { secret: true, numeric: true });
    if (!a) return;
    if (!/^\d{4,8}$/.test(a)) return void notify('Il PIN deve avere da 4 a 8 cifre.');
    if ((await ask('Ripeti il PIN', '', { secret: true, numeric: true })) !== a) return void notify('I due PIN non coincidono.');
    await setPin(a);
    setPinOn(true);
    setMsg('PIN impostato.');
  };
  const removePin = async () => { await setPin(null); setPinOn(false); setMsg('PIN rimosso.'); };

  const exportAll = async () => {
    // Notes of the secure folder never go into backup files.
    const notes = (await db.notes.toArray()).filter((n) => !n.secure);
    const blob = new Blob([JSON.stringify({ app: 'note-app', version: 1, notes }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `note-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importAll = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      const notes: Note[] = data.notes;
      if (!Array.isArray(notes)) throw new Error();
      // Keep whichever copy of a note is newer.
      const existing = new Map((await db.notes.toArray()).map((n) => [n.id, n]));
      const toPut = notes.filter((n) => !existing.has(n.id) || existing.get(n.id)!.updatedAt < n.updatedAt).map((n) => ({ ...n, dirty: 1 as const }));
      await db.notes.bulkPut(toPut);
      setMsg(`Importate ${toPut.length} note.`);
    } catch {
      setMsg('File non valido.');
    }
  };

  return (
    <div className="screen">
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button>
        <h1>Impostazioni</h1>
      </header>
      <main className="page settings">
        <section>
          <h2>Tema</h2>
          <div className="themes">
            {THEMES.map((t) => (
              <button key={t.id} className={theme === t.id ? 'theme on' : 'theme'} onClick={() => choose(t.id)}>
                <span className="theme-sample" style={{ background: t.id === 'system' ? `linear-gradient(135deg, ${t.colors[0]} 50%, ${t.colors[1]} 50%)` : t.colors[0] }}>
                  <span style={{ background: t.id === 'system' ? 'transparent' : t.colors[1] }} /><i style={{ background: t.colors[2] }} />
                </span>
                {t.label}
              </button>
            ))}
          </div>
          <p className="muted small">Il colore dei fogli non cambia col tema.</p>
        </section>
        <DefaultPaper />
        <GestureSection />
        {/* Once configured, the secure folder leaves no trace here unless it was made visible. */}
        {(!secureCfg || secureCfg.access.visible) && (
          <section>
            <h2>Cartella sicura</h2>
            <p className="muted small">{secureCfg ? 'Note private protette da codice.' : 'Note private, nascoste dalla lista e dalla ricerca, protette da PIN, password o sequenza, anche cifrate. Dopo la configurazione questa voce sparisce dalle impostazioni (a meno che tu non scelga di mostrarla).'}</p>
            <button className="btn" onClick={() => go({ name: 'secure' })}>{secureCfg ? 'Apri' : 'Configura'}</button>
          </section>
        )}
        <section>
          <h2>Blocco dell'intera app (facoltativo)</h2>
          <p className="muted small">Disattivato se non imposti un PIN. Vale solo su questo dispositivo: l'app si blocca all'avvio e dopo un minuto in background. Per proteggere solo alcune note usa la cartella sicura.</p>
          {pinOn ? (
            <div className="row"><button className="btn" onClick={newPin}>Cambia PIN</button><button className="btn" onClick={removePin}>Rimuovi PIN</button></div>
          ) : (
            <button className="btn" onClick={newPin}>Imposta PIN</button>
          )}
        </section>
        <AutoBackup />
        <section>
          <h2>Backup</h2>
          <p className="muted small">Salva tutte le note in un file, o ripristinale da un backup.</p>
          <div className="row">
            <button className="btn" onClick={exportAll}>Esporta</button>
            <label className="btn">Importa<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} /></label>
          </div>
        </section>
        <Account />
        <ResetSecure />
        <p className="muted small">Note {import.meta.env.VITE_APP_VERSION ?? '1.0'}{import.meta.env.VITE_BUILD ? ` (build ${import.meta.env.VITE_BUILD})` : ' (sviluppo)'}</p>
        {msg && <p className="toast">{msg}</p>}
      </main>
    </div>
  );
}

const STATE_LABEL = { off: '', syncing: 'Sincronizzazione in corso…', ok: 'Sincronizzato', offline: 'Offline: sincronizzo appena torna la rete', error: 'Errore di sincronizzazione' };

function Account() {
  const { state, lastError, email } = useSync();
  const [mail, setMail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setMsg('');
    try { await f(); } catch (e) { setMsg(translate(e instanceof Error ? e.message : String(e))); }
    setBusy(false);
  };

  if (email) {
    return (
      <section>
        <h2>Sincronizzazione</h2>
        <p className="small">Accesso come <b>{email}</b></p>
        <p className="muted small">{STATE_LABEL[state]}{state === 'error' && lastError ? `: ${translate(lastError)}` : ''}</p>
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => run(syncNow)}>Sincronizza ora</button>
          <button className="btn" disabled={busy} onClick={async () => (await confirmAsk('Uscire dall’account? Le note restano su questo dispositivo.', { ok: 'Esci' })) && run(signOut)}>Esci</button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <h2>Sincronizzazione</h2>
      <p className="muted small">Accedi con lo stesso account su telefono, tablet e computer per avere le stesse note ovunque. Le note già presenti qui verranno caricate.</p>
      <form className="login" onSubmit={(e) => { e.preventDefault(); run(() => signIn(mail, pw)); }}>
        <input type="email" autoComplete="email" placeholder="Email" value={mail} onChange={(e) => setMail(e.target.value)} required />
        <input type="password" autoComplete="current-password" placeholder="Password (almeno 6 caratteri)" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} />
        <div className="row">
          <button className="btn primary" disabled={busy} type="submit">Accedi</button>
          <button className="btn" disabled={busy} type="button" onClick={() => run(async () => {
            if (!mail || pw.length < 6) throw new Error('Inserisci email e una password di almeno 6 caratteri.');
            const ok = await signUp(mail, pw);
            if (!ok) setMsg("Account creato. Conferma l'indirizzo dal link che ti è arrivato via email, poi torna qui e tocca Accedi.");
          })}>Crea account</button>
        </div>
      </form>
      {msg && <p className="toast">{msg}</p>}
    </section>
  );
}

function translate(m: string) {
  if (/invalid login/i.test(m)) return 'Email o password errati.';
  if (/email not confirmed/i.test(m)) return "Devi prima confermare l'email dal link che ti è arrivato.";
  if (/already registered/i.test(m)) return 'Esiste già un account con questa email: usa Accedi.';
  if (/signups not allowed|signup.*disabled/i.test(m)) return 'La creazione di nuovi account è disattivata.';
  if (/failed to fetch|network/i.test(m)) return 'Nessuna connessione.';
  if (/relation .*notes.* does not exist|could not find the table/i.test(m)) return 'Il database non è ancora configurato (manca la tabella delle note).';
  return m;
}

function DefaultPaper() {
  const [d, setD] = useState<SheetDefaults>(getDefaultSheet());
  return (
    <section>
      <h2>Nota a mano predefinita</h2>
      <p className="muted small">Formato e foglio usati quando crei una “Nota a mano” dal pulsante +. Vale su tutti i tuoi dispositivi.</p>
      <SheetEditor paper={d.paper} format={d.format} landscape={d.landscape} custom={d.custom}
        onChange={(paper, format, landscape, custom) => { const v = { paper, format, landscape, custom }; setD(v); setDefaultSheet(v); }} />
    </section>
  );
}

/**
 * Always shown (whether or not a secure folder exists), so it gives nothing away.
 * Deletes every note of the secure folder everywhere and removes its code, keeping all other notes.
 */
function ResetSecure() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [msg, setMsg] = useState('');
  const run = async () => {
    const secure = (await db.notes.toArray()).filter((n) => n.secure);
    await purgeNotes(secure);
    lock();
    await disableBiometric();
    setSecureConfig(null);
    await syncNow().catch(() => {});
    setOpen(false); setWord('');
    setMsg('Cartella sicura reimpostata. Puoi configurarne una nuova.');
  };
  return (
    <section>
      <h2>Avanzate</h2>
      {!open ? (
        <button className="btn danger" onClick={() => { setOpen(true); setMsg(''); }}>Reimposta cartella sicura</button>
      ) : (
        <div className="reset-box">
          <p className="small"><b>Attenzione:</b> se esiste una cartella sicura, tutte le sue note (cifrate e non) vengono eliminate definitivamente da questo dispositivo e dal server di sincronizzazione, e il suo codice viene cancellato. Le altre note non vengono toccate. Gli altri dispositivi le eliminano alla prossima sincronizzazione. Eventuali file di backup salvati da te fuori dall'app non contengono le note della cartella sicura.</p>
          <p className="small">Per confermare scrivi <b>ELIMINA</b>:</p>
          <input className="secret-pw" value={word} onChange={(e) => setWord(e.target.value)} placeholder="ELIMINA" />
          <div className="row">
            <button className="btn danger" disabled={word.trim().toUpperCase() !== 'ELIMINA'} onClick={run}>Elimina tutto e reimposta</button>
            <button className="btn" onClick={() => { setOpen(false); setWord(''); }}>Annulla</button>
          </div>
        </div>
      )}
      {msg && <p className="toast">{msg}</p>}
    </section>
  );
}

function GestureSection() {
  const [g, setG] = useState<GestureSettings>(getGestures());
  const upd = (p: Partial<GestureSettings>) => { const v = { ...g, ...p }; setG(v); setGestures(v); };
  const row = (key: 'two' | 'three' | 'double', label: string) => (
    <label className="gesture-row">
      <span>{label}</span>
      <select className="select" value={g[key]} onChange={(e) => upd({ [key]: e.target.value as GestureAction })}>
        {GESTURE_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
    </label>
  );
  return (
    <section>
      <h2>Gesti sulle pagine a mano</h2>
      <p className="muted small">Valgono solo su questo dispositivo. Un tocco rapido con le dita, senza trascinare.</p>
      {row('two', 'Tocco con due dita')}
      {row('three', 'Tocco con tre dita')}
      {row('double', 'Doppio tocco con un dito')}
      <p className="muted small">Il doppio tocco funziona quando il dito non disegna (cioè quando usi la penna).</p>
      <label className="switch-row">
        <span>Scorrimento libero <small className="muted">(la pagina si può spostare oltre i bordi, non resta centrata)</small></span>
        <input type="checkbox" className="switch" checked={g.freeScroll} onChange={(e) => upd({ freeScroll: e.target.checked })} />
      </label>
    </section>
  );
}

function AutoBackup() {
  const [p, setP] = useState(getBackupPrefs());
  const [msg, setMsg] = useState('');
  const upd = (x: Partial<BackupPrefs>) => { const v = { ...p, ...x }; setP(v); setBackupPrefs(v); };
  return (
    <section>
      <h2>Backup automatico</h2>
      {!backupSupported() ? <p className="muted small">Disponibile nelle app Android e Windows.</p> : (
        <>
          <label className="switch-row"><span>Salva una copia di tutte le note sul dispositivo</span>
            <input type="checkbox" className="switch" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} /></label>
          {p.on && <>
            <div className="seg"><button className={p.every === 'day' ? 'on' : ''} onClick={() => upd({ every: 'day' })}>Ogni giorno</button><button className={p.every === 'week' ? 'on' : ''} onClick={() => upd({ every: 'week' })}>Ogni settimana</button></div>
            <label className="gesture-row"><span>Copie da tenere</span><input className="num" type="number" min={1} max={60} value={p.keep} onChange={(e) => upd({ keep: Math.max(1, Number(e.target.value)) })} /></label>
          </>}
          <p className="muted small">{p.last ? `Ultimo backup: ${new Date(p.last).toLocaleString('it-IT')}${p.where ? ` · in ${p.where}` : ''}` : 'Nessun backup ancora.'} Le note della cartella sicura non vengono incluse.</p>
          <button className="btn" onClick={async () => { try { const w = await backupNow(); setP(getBackupPrefs()); setMsg('Backup salvato in ' + w); } catch (e) { setMsg('Errore: ' + (e instanceof Error ? e.message : String(e))); } }}>Fai un backup adesso</button>
          {msg && <p className="toast">{msg}</p>}
        </>
      )}
    </section>
  );
}
