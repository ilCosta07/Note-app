import { useEffect, useState } from 'react';
import { ArrowLeft, Fingerprint, ShieldCheck, X } from 'lucide-react';
import type { View } from '../App';
import { db, openNote, sealNote, type Note } from '../db';
import { biometricAvailable, biometricOn, disableBiometric, enableBiometric, unlockWithBiometric, AUTOLOCK, createSecret, getKey, lock, setKey, setSecureConfig, unlock, useSecure, type AutoLock, type SecretKind, type SecureConfig } from '../secure';
import NoteList from './NoteList';
import SecretInput from './SecretInput';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';
import { TextIn } from './TextField';

const KINDS: { id: SecretKind; label: string }[] = [
  { id: 'pin', label: $t("PIN") },
  { id: 'password', label: $t("Password") },
  { id: 'pattern', label: $t("Sequenza") },
];

export default function SecureView({ go, onBack }: { go: (v: View) => void; onBack: () => void }) {
  const { config, unlocked } = useSecure();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Ask for the fingerprint straight away when it is turned on.
  useEffect(() => { if (config && !unlocked && biometricOn()) unlockWithBiometric().catch(() => {}); }, []);

  if (!config) return <Setup onBack={onBack} />;
  if (unlocked) return <NoteList trash={false} secure go={go} onBack={onBack} />;

  return (
    <div className="screen">
      <header className="bar"><button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button><h1>{$t("Cartella sicura")}</h1></header>
      <div className="secure-center">
        <ShieldCheck size={40} strokeWidth={1.5} />
        {biometricOn() && <button className="btn" onClick={() => unlockWithBiometric().then((ok) => !ok && setError($t("Impronta non valida"))).catch((e) => setError(String(e.message ?? e)))}><Fingerprint size={18} /> {$t("Usa l’impronta digitale")}</button>}
        <SecretInput kind={config.kind} error={error} busy={busy} onDone={async (s) => {
          setBusy(true);
          const ok = await unlock(s);
          setBusy(false);
          setError(ok ? '' : config.kind === 'pattern' ? $t("Sequenza errata") : config.kind === 'pin' ? $t("PIN errato") : $t("Password errata"));
        }} />
        {busy && <p className="muted small">{$t("Verifica…")}</p>}
      </div>
    </div>
  );
}

/** Choose how to open the folder (and how to find it), then the secret. */
export function AccessSettings({ value, onChange }: { value: Pick<SecureConfig, 'access' | 'autolock' | 'encryptNew'>; onChange: (v: Pick<SecureConfig, 'access' | 'autolock' | 'encryptNew'>) => void }) {
  const a = value.access;
  const setA = (p: Partial<SecureConfig['access']>) => onChange({ ...value, access: { ...a, ...p } });
  return (
    <>
      <p className="panel-label">{$t("Come si apre la cartella (scegline uno o più)")}</p>
      <label className="check-opt"><input type="checkbox" checked={a.longpress} onChange={(e) => setA({ longpress: e.target.checked })} />{$t("Tieni premuto 2 secondi il titolo “Note” nella schermata principale")}</label>
      <label className="check-opt"><input type="checkbox" checked={a.taps} onChange={(e) => setA({ taps: e.target.checked })} />{$t("Tocca 5 volte di fila il titolo “Note”")}</label>
      <label className="check-opt"><input type="checkbox" checked={!!a.code} onChange={(e) => setA({ code: e.target.checked ? 'apriti' : '' })} />{$t("Scrivi un codice nella ricerca")}</label>
      {!!a.code && <TextIn className="secret-pw" value={a.code} onChange={(e) => setA({ code: e.target.value.trim() })} placeholder={$t("Codice da scrivere nella ricerca")} />}
      <label className="check-opt"><input type="checkbox" checked={a.visible} onChange={(e) => setA({ visible: e.target.checked })} />{$t("Mostra la cartella (icona nella schermata principale): non è nascosta")}</label>
      {!a.longpress && !a.taps && !a.code && !a.visible && <p className="warn small">{$t("Scegli almeno un modo, altrimenti non potrai più aprirla.")}</p>}
      <p className="panel-label">{$t("Blocca di nuovo la cartella")}</p>
      <select className="select" value={value.autolock} onChange={(e) => onChange({ ...value, autolock: e.target.value as AutoLock })}>
        {AUTOLOCK.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>
      <label className="check-opt"><input type="checkbox" checked={value.encryptNew} onChange={(e) => onChange({ ...value, encryptNew: e.target.checked })} />{$t("Cifra automaticamente le nuove note della cartella")}</label>
    </>
  );
}

function Setup({ onBack }: { onBack: () => void }) {
  const [kind, setKind] = useState<SecretKind>('pin');
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [opts, setOpts] = useState<Pick<SecureConfig, 'access' | 'autolock' | 'encryptNew'>>({
    access: { longpress: true, taps: false, code: '', visible: false }, autolock: '1m', encryptNew: true,
  });
  const ok = opts.access.longpress || opts.access.taps || !!opts.access.code || opts.access.visible;

  const done = async (s: string) => {
    if (!first) { setFirst(s); setError(''); return; }
    if (s !== first) { setFirst(null); setError($t("I due codici non coincidono: riprova.")); return; }
    const sec = await createSecret(kind, s);
    setKey(sec.aes); // unlock first, so the folder does not count as "just locked"
    setSecureConfig({ kind, salt: sec.salt, verifier: sec.verifier, ...opts });
  };

  return (
    <div className="screen">
      <header className="bar"><button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button><h1>{$t("Nuova cartella sicura")}</h1></header>
      <main className="page settings">
        <section>
          <p className="muted small">{$t("Le note nella cartella sicura non compaiono nella lista né nella ricerca. Per vederle serve il codice che scegli qui. Le note cifrate non possono essere lette da nessun altro, neanche dal server:")} <b>{$t("se dimentichi il codice non si possono recuperare")}</b>.</p>
          <AccessSettings value={opts} onChange={setOpts} />
        </section>
        <section>
          <h2>{$t("Codice di sblocco")}</h2>
          <div className="seg">{KINDS.map((k) => <button key={k.id} className={kind === k.id ? 'on' : ''} onClick={() => { setKind(k.id); setFirst(null); }}>{k.label}</button>)}</div>
          <p className="small">{first ? $t("Ripeti per conferma") : kind === 'pattern' ? $t("Disegna la sequenza") : kind === 'pin' ? $t("Scegli un PIN (almeno 4 cifre)") : $t("Scegli una password (almeno 4 caratteri)")}</p>
          {ok ? <SecretInput key={kind + (first ? '2' : '1')} kind={kind} onDone={done} error={error} /> : <p className="warn small">{$t("Prima scegli almeno un modo per aprire la cartella.")}</p>}
        </section>
      </main>
    </div>
  );
}

/** Settings shown only inside the unlocked folder. */
export function SecureSettings({ onClose }: { onClose: () => void }) {
  const { config } = useSecure();
  const [changing, setChanging] = useState<SecretKind | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  if (!config) return null;

  const changeSecret = async (s: string) => {
    if (!first) { setFirst(s); return; }
    if (s !== first) { setFirst(null); setMsg($t("I due codici non coincidono.")); return; }
    // Re-encrypt every encrypted note with the new key.
    const oldKey = getKey();
    const sec = await createSecret(changing!, s);
    const notes = (await db.notes.toArray()).filter((n) => n.enc);
    const re: Note[] = [];
    for (const n of notes) { const plain = await openNote(n); setKey(sec.aes); re.push({ ...(await sealNote(plain)), dirty: 1 as const, updatedAt: Date.now() }); setKey(oldKey); }
    // The history too: with the old code its copies could no longer be opened.
    const old = (await db.versions.toArray()).filter((v) => v.note.enc), vers: typeof old = [];
    for (const v of old) { try { const plain = await openNote(v.note); setKey(sec.aes); vers.push({ ...v, note: await sealNote({ ...plain, secure: true, encrypt: true }) }); } catch { /* already unreadable */ } setKey(oldKey); }
    await db.transaction('rw', db.notes, db.versions, async () => { await db.notes.bulkPut(re); await db.versions.bulkPut(vers); });
    setKey(sec.aes);
    setSecureConfig({ ...config, kind: changing!, salt: sec.salt, verifier: sec.verifier });
    setChanging(null); setFirst(null);
    setMsg($t("Codice cambiato. {0} {0|nota cifrata aggiornata|note cifrate aggiornate}.", [re.length]));
  };

  const reset = async () => {
    if (!await confirmAsk($t("Eliminare la cartella sicura e TUTTE le sue note? Non si può annullare."))) return;
    const secure = (await db.notes.toArray()).filter((n) => n.secure);
    const { purgeNotes } = await import('../db');
    await purgeNotes(secure);
    setSecureConfig(null);
    lock();
    await disableBiometric();
    onClose();
  };

  return (
    // 1.9.09: a panel like the others. It was a box as tall as its content and did not scroll: on a tablet lying down the OK
    // of the new PIN was under the edge of the screen, so the code could not be changed.
    <div className="sheet-backdrop" onPointerDown={onClose}>
    <div className="sheet secure-settings" onPointerDown={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <div className="panel-head"><b>{$t("Impostazioni cartella sicura")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
      {/* While the code is being changed only the keypad: it was under the fold. */}
      {!changing && <><AccessSettings value={config} onChange={(v) => setSecureConfig({ ...config, ...v })} /><p className="panel-label">{$t("Codice di sblocco")}</p></>}
      {changing ? (
        <>
          <p className="small">{first ? $t("Ripeti il nuovo codice") : $t("Nuovo codice")}</p>
          <SecretInput key={changing + (first ? '2' : '1')} kind={changing} onDone={changeSecret} />
          <button className="text-btn" onClick={() => { setChanging(null); setFirst(null); }}>{$t("Annulla")}</button>
        </>
      ) : (
        <div className="row">{KINDS.map((k) => <button key={k.id} className="btn" onClick={() => { setMsg(''); setChanging(k.id); }}>{k.id === 'pin' ? $t("Nuovo PIN") : k.id === 'password' ? $t("Nuova password") : $t("Nuova sequenza")}</button>)}</div>
      )}
      <BioSetting kind={config.kind} />
      {msg && <p className="small" role="status">{msg}</p>}
      {!changing && <button className="btn danger" onClick={reset}>{$t("Elimina cartella sicura")}</button>}
    </div>
    </div>
  );
}

/** Fingerprint on/off (Android); turning it on asks for the folder code once. */
function BioSetting({ kind }: { kind: SecretKind }) {
  const [avail, setAvail] = useState(false);
  const [on, setOn] = useState(biometricOn());
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { biometricAvailable().then(setAvail); }, []);
  if (!avail) return null;
  return (
    <>
      <label className="switch-row">
        <span><Fingerprint size={15} /> {$t("Apri con l’impronta digitale")}</span>
        <input type="checkbox" className="switch" checked={on} onChange={async (e) => { if (e.target.checked) setAsking(true); else { await disableBiometric(); setOn(false); } }} />
      </label>
      {asking && (
        <>
          <p className="small">{$t("Inserisci il codice della cartella per collegarlo all’impronta")}</p>
          <SecretInput kind={kind} error={err} onDone={async (s) => { if (await enableBiometric(s)) { setOn(true); setAsking(false); setErr(''); } else setErr($t("Codice errato")); }} />
        </>
      )}
    </>
  );
}
