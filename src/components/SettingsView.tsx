import { getCustomServer, setCustomServer, SUPABASE_URL, usingCustomServer } from '../config';
import { rereadAllHw, testHw, useHwStatus } from '../hwindex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { backupNow, backupSupported, getBackupPrefs, setBackupPrefs, type BackupPrefs } from '../backup';
import { GESTURE_ACTIONS, getGestures, setGestures, type GestureAction, type GestureSettings } from '../gestures';
import type { View } from '../App';
import { disableBiometric, lock, setSecureConfig, useSecure } from '../secure';
import { purgeNotes } from '../db';
import { ArrowLeft, Check, ChevronDown, ChevronRight, CircleHelp, Cloud, Hand, HardDriveDownload, Palette, PenLine, Search, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import ToolbarSettings from './ToolbarSettings';
import Guide from './Guide';
import { currentCase, getSPenMode, onSPen, setSPenMode, setTools, SPEN_ACTIONS, updateCase, useTools, type SPenMode } from '../ink';
import { SheetEditor } from './PaperEditor';
import { getDefaultSheet, PAGE_FORMATS, paperLabel, setDefaultSheet, type SheetDefaults } from '../paper';
import { db, type Note } from '../db';
import { signIn, signOut, signUp, syncNow, useSync } from '../sync';
import {
  BLUE_LEVELS, CUSTOM_DEFAULT, getBlueLight, getCustomTheme, getTheme, hasPin, isHex, setBlueLight, setCustomTheme, setPin, setTheme, THEMES,
  type BlueLight, type Theme, type ThemeColors,
} from '../settings';
import { getLassoMode, setLassoMode } from '../geometry';
import { FONTS, fontCss, getTextDefaults, setTextDefaults, SIZES } from '../textfmt';
import { getQuoteOn, setQuoteOn } from '../quotes';
import { useSignature, setSignature } from '../signature';
import { SignaturePad, SignaturePreview } from './SignaturePad';
import { ask, confirmAsk, notify, toast } from '../dialogs';
import { Card, More, Opt, Seg } from './ui';

const SECTIONS = [
  { id: 'aspetto', group: 'Personalizza', label: 'Aspetto', hint: 'Tema e colori, filtro luce blu, caratteri del testo', icon: <Palette size={20} /> },
  { id: 'scrittura', group: 'Personalizza', label: 'Penna e scrittura', hint: 'Penna o dito, tasto S Pen, lazo, nota rapida, firma', icon: <PenLine size={20} /> },
  { id: 'toolbar', group: 'Personalizza', label: 'Barra strumenti', hint: 'Quali strumenti mostrare e dove', icon: <SlidersHorizontal size={20} /> },
  { id: 'gesti', group: 'Personalizza', label: 'Gesti con le dita', hint: 'Tocchi con due o tre dita, doppio tocco', icon: <Hand size={20} /> },
  { id: 'account', group: 'I tuoi dati', label: 'Account e sincronizzazione', hint: 'Le stesse note su telefono, tablet e PC', icon: <Cloud size={20} /> },
  { id: 'backup', group: 'I tuoi dati', label: 'Backup', hint: 'Copie automatiche, esporta e importa', icon: <HardDriveDownload size={20} /> },
  { id: 'sicurezza', group: 'I tuoi dati', label: 'Sicurezza', hint: 'Cartella sicura, blocco dell’app', icon: <ShieldCheck size={20} /> },
  { id: 'aiuto', group: 'Aiuto', label: 'Aiuto', hint: 'Tutorial e guida a tutte le funzioni', icon: <CircleHelp size={20} /> },
];

/** Every setting, to find it by name from the search at the top. */
const INDEX: { label: string; keys: string; section: string; card: string }[] = [
  { label: 'Tema', keys: 'colori chiaro scuro grigio aspetto', section: 'aspetto', card: 'tema' },
  { label: 'Il tuo tema (colori personalizzati)', keys: 'personalizza esadecimale hex pulsanti icone sfondo', section: 'aspetto', card: 'tema' },
  { label: 'Filtro luce blu', keys: 'notte occhi caldo sera', section: 'aspetto', card: 'luce' },
  { label: 'Carattere e dimensione del testo', keys: 'font scrittura testo grandezza', section: 'aspetto', card: 'testo' },
  { label: 'Alfabeti per gli e-book', keys: 'lingue caratteri greco russo cirillico cinese giapponese coreano arabo ebraico font scarica', section: 'aspetto', card: 'alfabeti' },
  { label: 'Frase del giorno', keys: 'motivazione citazione studio', section: 'aspetto', card: 'frase' },
  { label: 'Penna o dito', keys: 'palmo scorrere scrivere col dito', section: 'scrittura', card: 'dito' },
  { label: 'Tasto della S Pen', keys: 'gomma pulsante penna samsung', section: 'scrittura', card: 'spen' },
  { label: 'Lazo: cosa seleziona', keys: 'selezione parzialmente', section: 'scrittura', card: 'lazo' },
  { label: 'Riconoscimento della scrittura a mano', keys: 'cerca ricerca testo ocr parole scritte', section: 'scrittura', card: 'hw' },
  { label: 'Foglio della nota rapida', keys: 'carta righe quadretti formato predefinito', section: 'scrittura', card: 'rapida' },
  { label: 'Firma', keys: 'firmare autografa', section: 'scrittura', card: 'firma' },
  { label: 'Barra strumenti', keys: 'posizione strumenti sopra sotto', section: 'toolbar', card: 'toolbar' },
  { label: 'Gesti con le dita', keys: 'annulla ripeti due tre dita doppio tocco scorrimento libero', section: 'gesti', card: 'gesti' },
  { label: 'Account e sincronizzazione', keys: 'accedi email password sync', section: 'account', card: 'account' },
  { label: 'Backup automatico', keys: 'copia salvataggio', section: 'backup', card: 'autobackup' },
  { label: 'Esporta o importa tutte le note', keys: 'backup file', section: 'backup', card: 'file' },
  { label: 'Cartella sicura', keys: 'privata nascosta pin password', section: 'sicurezza', card: 'cartella' },
  { label: 'PIN dell’app', keys: 'blocco codice', section: 'sicurezza', card: 'pin' },
  { label: 'Tutorial', keys: 'guida visita aiuto', section: 'aiuto', card: 'tutorial' },
  { label: 'Guida alle funzioni', keys: 'aiuto spiegazioni', section: 'aiuto', card: 'guida' },
];

export default function SettingsView({ onBack, go, section, focus }: { onBack: () => void; go: (v: View) => void; section?: string; focus?: string }) {
  const { config: secureCfg } = useSecure();
  const [q, setQ] = useState('');
  const cur = SECTIONS.find((x) => x.id === section);
  // Opened from the search: show the setting that was looked for.
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => {
      const el = document.getElementById(`set-${focus}`);
      if (!el) return;
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1400);
    }, 120);
    return () => clearTimeout(t);
  }, [focus]);
  const t = q.trim().toLowerCase();
  const found = useMemo(() => (t ? INDEX.filter((x) => (x.label + ' ' + x.keys).toLowerCase().includes(t)) : []), [t]);

  return (
    <div className="screen">
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button>
        <h1>{cur ? cur.label : 'Impostazioni'}</h1>
      </header>
      <main className="page settings">
        {!cur && (
          <>
            <div className="set-search">
              <Search size={18} />
              <input type="search" placeholder="Cerca un’impostazione" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca un’impostazione" />
              {q && <button className="icon small" onClick={() => setQ('')} aria-label="Cancella ricerca"><X size={16} /></button>}
            </div>
            {t ? (
              <nav className="set-menu">
                {found.map((x) => (
                  <button key={x.label} className="set-row" onClick={() => go({ name: 'settings', section: x.section, focus: x.card })}>
                    <span className="set-txt"><b>{x.label}</b><small>{SECTIONS.find((s) => s.id === x.section)!.label}</small></span>
                    <ChevronRight size={18} className="muted" />
                  </button>
                ))}
                {!found.length && <p className="muted small">Nessuna impostazione trovata.</p>}
              </nav>
            ) : (
              ['Personalizza', 'I tuoi dati', 'Aiuto'].map((g) => (
                <nav key={g} className="set-menu">
                  <p className="set-group">{g}</p>
                  {SECTIONS.filter((x) => x.group === g && (x.id !== 'sicurezza' || true)).map((x) => (
                    <button key={x.id} className="set-row" onClick={() => go({ name: 'settings', section: x.id })}>
                      <span className="set-ic">{x.icon}</span>
                      <span className="set-txt"><b>{x.label}</b><small>{x.id === 'sicurezza' && secureCfg && !secureCfg.access.visible ? 'Blocco dell’app' : x.hint}</small></span>
                      <ChevronRight size={18} className="muted" />
                    </button>
                  ))}
                </nav>
              ))
            )}
            <p className="muted small set-version">Note {import.meta.env.VITE_APP_VERSION ?? '1.3'}{import.meta.env.VITE_BUILD ? ` (build ${import.meta.env.VITE_BUILD})` : ' (sviluppo)'}</p>
          </>
        )}
        {section === 'aspetto' && <><ThemeCard /><BlueLightCard /><TextCard /><AlphabetsCard /><QuoteCard /></>}
        {section === 'scrittura' && <><PenFingerCard /><SPenCard /><LassoCard /><HwCard /><QuickNoteCard /><SignatureCard /></>}
        {section === 'toolbar' && <div id="set-toolbar"><ToolbarSettings /></div>}
        {section === 'gesti' && <GestureSection />}
        {section === 'account' && <Account />}
        {section === 'backup' && <><AutoBackup /><FileBackup /></>}
        {section === 'sicurezza' && <SecuritySection go={go} />}
        {section === 'aiuto' && <>
          <Card id="tutorial" title="Tutorial" hint="Una breve visita guidata: portapenne, barra strumenti, pulsante +.">
            <button className="btn" onClick={() => { onBack(); setTimeout(() => dispatchEvent(new Event('start-tutorial')), 150); }}>Rivedi il tutorial</button>
          </Card>
          <div className="set-card" id="set-guida"><Guide /></div>
        </>}
      </main>
    </div>
  );
}

// ---- Aspetto ----

function ThemeCard() {
  const [theme, setT] = useState<Theme>(getTheme());
  const pick = (id: Theme) => { setTheme(id); setT(id); };
  const sample = (c: ThemeColors, auto = false) => (
    <span className="theme-sample" style={{ background: auto ? 'linear-gradient(135deg, #f4f4f5 50%, #121212 50%)' : c.bg }}>
      {!auto && <span style={{ background: c.surface }}><i style={{ background: c.accent }} /><b style={{ background: c.icon }} /></span>}
    </span>
  );
  return (
    <Card id="tema" title="Tema" hint="Il colore dei fogli non cambia con il tema.">
      {(['neutri', 'colori'] as const).map((g) => (
        <div key={g}>
          <p className="set-sub">{g === 'neutri' ? 'Neutri' : 'Colorati'}</p>
          <div className="themes">
            {THEMES.filter((x) => x.group === g).map((x) => (
              <button key={x.id} className={theme === x.id ? 'theme on' : 'theme'} onClick={() => pick(x.id)} aria-pressed={theme === x.id}>
                {sample(x, x.id === 'system')}{x.label}
              </button>
            ))}
            {g === 'colori' && (
              <button className={theme === 'custom' ? 'theme on' : 'theme'} onClick={() => pick('custom')} aria-pressed={theme === 'custom'}>
                {sample(getCustomTheme())}Il tuo tema
              </button>
            )}
          </div>
        </div>
      ))}
      {theme === 'custom' && <CustomTheme />}
    </Card>
  );
}

const GROUPS: { k: keyof Omit<ThemeColors, 'dark'>; label: string; hint: string }[] = [
  { k: 'bg', label: 'Sfondo', hint: 'Dietro a elenchi e note' },
  { k: 'surface', label: 'Pannelli', hint: 'Schede, menu, barre' },
  { k: 'text', label: 'Testo', hint: 'Scritte' },
  { k: 'accent', label: 'Pulsanti', hint: 'Pulsanti, selezioni, interruttori' },
  { k: 'icon', label: 'Icone', hint: 'Icone dei pulsanti' },
];
/** Your own theme: one colour per group of elements, by colour picker or hex code. */
function CustomTheme() {
  const [c, setC] = useState<ThemeColors>(getCustomTheme());
  const upd = (p: Partial<ThemeColors>) => { const v = { ...c, ...p }; setC(v); setCustomTheme(v); };
  return (
    <div className="custom-theme">
      <Opt label="Base" hint="Chiara o scura: decide il colore dei post-it e del codice">
        <Seg value={c.dark ? 'd' : 'l'} options={[{ id: 'l', label: 'Chiara' }, { id: 'd', label: 'Scura' }]} onChange={(v) => upd({ dark: v === 'd' })} />
      </Opt>
      {GROUPS.map((g) => <HexRow key={g.k} label={g.label} hint={g.hint} value={c[g.k] as string} onChange={(v) => upd({ [g.k]: v })} />)}
      <button className="text-btn" onClick={() => { setC(CUSTOM_DEFAULT); setCustomTheme(CUSTOM_DEFAULT); }}>Ripristina i colori di esempio</button>
    </div>
  );
}
function HexRow({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(value);
  useEffect(() => setTxt(value), [value]);
  return (
    <Opt label={label} hint={hint}>
      <label className="hex-pick" style={{ background: value }} aria-label={`Scegli il colore: ${label}`}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <input className="hex" value={txt} maxLength={7} aria-label={`Codice esadecimale: ${label}`}
        onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setTxt(v); if (isHex(v)) onChange(v.toLowerCase()); }} />
    </Opt>
  );
}

function BlueLightCard() {
  const [b, setB] = useState<BlueLight>(getBlueLight());
  const upd = (p: Partial<BlueLight>) => { const v = { ...b, ...p }; setB(v); setBlueLight(v); };
  return (
    <Card id="luce" title="Filtro luce blu" hint="Colori più caldi, più riposanti per gli occhi. Non cambia le note.">
      <Seg full value={b.level} options={BLUE_LEVELS.map((l, i) => ({ id: i, label: l }))} onChange={(level) => upd({ level })} />
      {b.level > 0 && (
        <label className="opt">
          <span className="opt-l"><span>Solo la sera</span><small>Dalle 20 alle 7</small></span>
          <input type="checkbox" className="switch" checked={b.evening} onChange={(e) => upd({ evening: e.target.checked })} />
        </label>
      )}
    </Card>
  );
}

function TextCard() {
  const [d, setD] = useState(getTextDefaults());
  const upd = (p: Partial<typeof d>) => { const v = { ...d, ...p }; setD(v); setTextDefaults(v); };
  return (
    <Card id="testo" title="Testo scritto con la tastiera" hint="Carattere e dimensione di partenza; in ogni nota puoi cambiarli e usare grassetto, colori e allineamento.">
      <div className="font-list">
        {FONTS.map((f) => (
          <button key={f.id} className={d.font === f.id ? 'font-opt on' : 'font-opt'} style={{ fontFamily: f.css }} onClick={() => upd({ font: f.id })}>
            {f.label}{d.font === f.id && <Check size={16} />}
          </button>
        ))}
      </div>
      <Opt label="Dimensione">
        <select className="select" value={d.size} onChange={(e) => upd({ size: +e.target.value })}>
          {SIZES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Opt>
      <p className="font-sample" style={{ fontFamily: fontCss(d.font), fontSize: d.size }}>Così appariranno i tuoi appunti.</p>
    </Card>
  );
}

function QuoteCard() {
  const [on, setOn] = useState(getQuoteOn());
  return (
    <Card id="frase" title="Frase del giorno">
      <label className="opt">
        <span className="opt-l"><span>Una frase sullo studio</span><small>La prima volta che apri l’app ogni giorno</small></span>
        <input type="checkbox" className="switch" checked={on} onChange={(e) => { setOn(e.target.checked); setQuoteOn(e.target.checked); }} />
      </label>
    </Card>
  );
}

// ---- Penna e scrittura ----

function PenFingerCard() {
  const st = useTools();
  return (
    <Card id="dito" title="Penna o dito" hint="Si cambia al volo anche dal primo pulsante della barra strumenti. Vale solo su questo dispositivo.">
      <Seg full value={st.fingerDraws ? 'f' : 'p'}
        options={[{ id: 'p', label: 'Scrivo con la penna' }, { id: 'f', label: 'Scrivo anche col dito' }]}
        onChange={(v) => { setTools({ fingerDraws: v === 'f' }); try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ } }} />
      <p className="set-hint">{st.fingerDraws ? 'Il dito scrive; per scorrere usa due dita.' : 'Il dito scorre e ingrandisce la pagina, il palmo non lascia segni.'}</p>
    </Card>
  );
}

function SPenCard() {
  const st = useTools();
  const pc = currentCase(st);
  const [mode, setMode] = useState<SPenMode>(getSPenMode());
  const [seen, setSeen] = useState<'none' | 'down' | 'up'>('none');
  useEffect(() => onSPen((d) => setSeen(d ? 'down' : 'up')), []);
  return (
    <Card id="spen" title="Tasto della S Pen">
      <Opt label="Cosa fa" hint={`Nel portapenne “${pc.name}”`}>
        <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as typeof pc.spen })}>
          {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </Opt>
      {pc.spen !== 'undo' && pc.spen !== 'previous' && pc.spen !== 'none' && (
        <Seg full value={mode} options={[{ id: 'hold', label: 'Finché lo tieni premuto' }, { id: 'toggle', label: 'Premi una volta / di nuovo' }]}
          onChange={(m) => { setSPenMode(m); setMode(m); }} />
      )}
      <div className={seen === 'none' ? 'spen-box' : 'spen-box ok'}>
        {seen === 'none' ? 'Prova: tieni premuto il tasto e appoggia la penna qui.' : seen === 'down' ? 'Tasto premuto: ricevuto ✓' : 'Tasto rilasciato ✓'}
      </div>
      <More label="Non funziona?">
        <p className="set-hint">Se si apre il menu della S Pen di Samsung, disattiva “Air command” in Impostazioni di Android → Funzioni avanzate → S Pen.</p>
      </More>
    </Card>
  );
}

function LassoCard() {
  const [m, setM] = useState(getLassoMode());
  return (
    <Card id="lazo" title="Lazo" hint="Il lazo seleziona quando chiudi il giro.">
      <Seg full value={m} options={[{ id: 'partial', label: 'Anche ciò che tocca in parte' }, { id: 'full', label: 'Solo ciò che è dentro' }]}
        onChange={(v) => { setLassoMode(v); setM(v); }} />
    </Card>
  );
}

function AlphabetsCard() {
  const [have, setHave] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const refresh = () => void import('../fontpacks').then((m) => m.installed()).then(setHave).catch(() => {});
  useEffect(refresh, []);
  const [packs, setPacks] = useState<{ id: string; label: string; approxMB: number }[]>([]);
  useEffect(() => { void import('../fontpacks').then((m) => setPacks(m.PACKS)); }, []);
  const mb = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  return (
    <Card id="alfabeti" title="Alfabeti per gli e-book" hint="L’app contiene solo l’alfabeto latino. Quando apri un libro in un’altra scrittura, scarica soltanto i caratteri che servono a quel libro e li tiene qui. Arabo, ebraico, hindi, thai e scritture simili usano i caratteri già presenti nel dispositivo.">
      <More label={`Alfabeti scaricati: ${Object.keys(have).length ? Object.keys(have).length : 'nessuno'}`}>
        {packs.map((p) => (
          <Opt key={p.id} label={p.label.split(' (')[0]} hint={have[p.id] ? `Sul dispositivo: ${mb(have[p.id])}` : `Completo: circa ${p.approxMB < 1 ? Math.round(p.approxMB * 1000) + ' KB' : p.approxMB + ' MB'}`}>
            {have[p.id]
              ? <button className="btn" disabled={!!busy} onClick={async () => { const m = await import('../fontpacks'); await m.removePack(p.id); refresh(); }}>Elimina</button>
              : <button className="btn" disabled={!!busy} onClick={async () => { const m = await import('../fontpacks'); setBusy(p.id); setMsg(''); try { await m.ensure([m.PACKS.find((x) => x.id === p.id)!], null, setMsg); setMsg(''); } catch (e) { setMsg('Download non riuscito: ' + (e instanceof Error ? e.message : String(e))); } setBusy(''); refresh(); }}>{busy === p.id ? 'Scarico…' : 'Scarica'}</button>}
          </Opt>
        ))}
        {msg && <p className="set-msg">{msg}</p>}
      </More>
    </Card>
  );
}

function HwCard() {
  const st = useHwStatus();
  const [test, setTest] = useState('');
  if (st.state === 'off') return (
    <Card id="hw" title="Scrittura a mano nella ricerca" hint="La scrittura a mano viene letta nell’app Android (sul telefono o sul tablet) e poi si trova con la ricerca anche qui.">{null}</Card>
  );
  return (
    <Card id="hw" title="Scrittura a mano nella ricerca" hint="Quello che scrivi a mano viene letto sul dispositivo e si trova con la ricerca delle note. La prima volta l’app scarica il riconoscitore (circa 20 MB, serve internet).">
      <p className="set-hint">{st.state === 'working' ? `Sto leggendo la scrittura… (${st.left} note in coda)` : st.state === 'error' ? `Errore: ${st.msg}` : st.left ? `${st.left} note in coda` : `Pronto${st.done ? ` · ${st.done} note lette` : ''}`}</p>
      <Opt label="Prova il riconoscimento">
        <button className="btn" onClick={async () => { setTest('Provo… (la prima volta scarica il riconoscitore)'); try { const t = await testHw(); setTest(t ? `Funziona: ho letto “${t}”` : 'Il riconoscitore risponde, ma non ha letto niente'); } catch (e) { setTest('Non funziona: ' + (e instanceof Error ? e.message : String(e))); } }}>Prova</button>
      </Opt>
      {test && <p className="set-msg">{test}</p>}
      <Opt label="Rileggi tutte le note scritte a mano">
        <button className="btn" onClick={() => { void rereadAllHw(); setTest('Rileggo tutte le note in sottofondo: puoi continuare a usare l’app.'); }}>Rileggi</button>
      </Opt>
    </Card>
  );
}

function QuickNoteCard() {
  const [d, setD] = useState<SheetDefaults>(getDefaultSheet());
  const [open, setOpen] = useState(false);
  return (
    <Card id="rapida" title="Nota rapida" hint="Il foglio usato da + → Nota rapida. Vale su tutti i tuoi dispositivi.">
      <Opt label={`${PAGE_FORMATS.find((f) => f.id === d.format)?.label ?? d.format}${d.landscape && d.format !== 'infinite' ? ' orizzontale' : ''} · ${paperLabel(d.paper)}`}>
        <button className="btn" onClick={() => setOpen(!open)}>{open ? 'Fatto' : 'Cambia'}</button>
      </Opt>
      {open && <SheetEditor paper={d.paper} format={d.format} landscape={d.landscape} custom={d.custom}
        onChange={(paper, format, landscape, custom) => { const v = { paper, format, landscape, custom }; setD(v); setDefaultSheet(v); }} />}
    </Card>
  );
}

function SignatureCard() {
  const sig = useSignature();
  const [edit, setEdit] = useState(false);
  return (
    <Card id="firma" title="Firma" hint="Disegnala una volta: poi la metti su note e PDF dallo strumento Firma.">
      {edit ? <SignaturePad onDone={() => { setEdit(false); toast('Firma salvata'); }} /> : sig ? (
        <div className="sig-saved">
          <SignaturePreview sig={sig} />
          <div className="row">
            <button className="btn" onClick={() => setEdit(true)}>Cambia</button>
            <button className="btn" onClick={async () => (await confirmAsk('Eliminare la firma salvata?')) && setSignature(null)}>Elimina</button>
          </div>
        </div>
      ) : <button className="btn" onClick={() => setEdit(true)}>Disegna la tua firma</button>}
    </Card>
  );
}

// ---- I tuoi dati ----

function FileBackup() {
  const [msg, setMsg] = useState('');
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
    <Card id="file" title="Tutte le note in un file" hint="Per conservarle a parte o spostarle. Le note della cartella sicura non vengono incluse.">
      <div className="row">
        <button className="btn" onClick={exportAll}>Esporta</button>
        <label className="btn">Importa<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} /></label>
      </div>
      {msg && <p className="set-msg">{msg}</p>}
    </Card>
  );
}

function SecuritySection({ go }: { go: (v: View) => void }) {
  const { config: secureCfg } = useSecure();
  const [pinOn, setPinOn] = useState(hasPin());
  const newPin = async () => {
    const a = await ask('Nuovo PIN (da 4 a 8 cifre)', '', { secret: true, numeric: true });
    if (!a) return;
    if (!/^\d{4,8}$/.test(a)) return void notify('Il PIN deve avere da 4 a 8 cifre.');
    if ((await ask('Ripeti il PIN', '', { secret: true, numeric: true })) !== a) return void notify('I due PIN non coincidono.');
    await setPin(a);
    setPinOn(true);
    toast('PIN impostato');
  };
  return (
    <>
      {/* Once configured, the secure folder leaves no trace here unless it was made visible. */}
      {(!secureCfg || secureCfg.access.visible) && (
        <Card id="cartella" title="Cartella sicura" hint={secureCfg ? 'Note private protette da codice.' : 'Note private, nascoste da elenco e ricerca, protette da PIN, password o sequenza. Dopo la configurazione questa voce sparisce da qui, se non scegli di mostrarla.'}>
          <button className="btn" onClick={() => go({ name: 'secure' })}>{secureCfg ? 'Apri' : 'Configura'}</button>
        </Card>
      )}
      <Card id="pin" title="Blocco dell’app" hint="Facoltativo, solo su questo dispositivo: l’app chiede il PIN all’avvio e dopo un minuto fuori dall’app.">
        {pinOn ? (
          <div className="row"><button className="btn" onClick={newPin}>Cambia PIN</button><button className="btn" onClick={async () => { await setPin(null); setPinOn(false); toast('PIN rimosso'); }}>Rimuovi PIN</button></div>
        ) : (
          <button className="btn" onClick={newPin}>Imposta un PIN</button>
        )}
      </Card>
      <More label="Zona pericolosa"><ResetSecure /></More>
    </>
  );
}

const STATE_LABEL = { off: '', syncing: 'Sincronizzazione in corso…', ok: 'Sincronizzato', offline: 'Offline: sincronizzo appena torna la rete', error: 'Errore di sincronizzazione' };

/** For friends using the app: their own free Supabase project, so their notes are separate and take no space on yours. */
function ServerSetup() {
  const cur = getCustomServer();
  const [url, setUrl] = useState(cur?.url ?? '');
  const [key, setKey] = useState(cur?.key ?? '');
  const [msg, setMsg] = useState('');
  const apply = async (s: { url: string; key: string } | null) => {
    if (s) {
      const u = s.url.trim().replace(/\/+$/, ''), k = s.key.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u)) { setMsg('L’indirizzo deve essere come https://xxxx.supabase.co'); return; }
      if (!/^(sb_publishable_|eyJ)/.test(k)) { setMsg('Serve la chiave “publishable” (inizia con sb_publishable_), non quella segreta.'); return; }
      if (!(await confirmAsk('Usare questo server? L’app si riavvia. Dopo l’accesso, le note già su questo dispositivo vengono caricate lì.', { ok: 'Usa' }))) return;
      setCustomServer({ url: u, key: k });
    } else {
      if (!(await confirmAsk('Tornare al server dell’app? L’app si riavvia.', { ok: 'Torna' }))) return;
      setCustomServer(null);
    }
    location.reload();
  };
  return (
    <div className="opts">
      <p className="set-hint">{usingCustomServer ? `Ora usi il tuo server: ${SUPABASE_URL.replace('https://', '')}` : 'Ora usi il server dell’app.'} Per chi prende in prestito l’app: con un proprio progetto Supabase gratuito le sue note restano separate e non occupano spazio sul tuo.</p>
      <ol className="set-steps">
        <li>Su supabase.com crea un account e un nuovo progetto (gratis).</li>
        <li>Nel progetto apri <b>SQL Editor</b>, incolla lo script qui sotto e premi <b>Run</b>.</li>
        <li>In <b>Project Settings → API</b> copia l’indirizzo del progetto e la chiave <b>publishable</b>, e incollali qui.</li>
      </ol>
      <button className="btn" onClick={async () => { const { default: sql } = await import('../../supabase/schema.sql?raw'); try { await navigator.clipboard.writeText(sql); setMsg('Script copiato: incollalo nello SQL Editor di Supabase.'); } catch { setMsg(sql); } }}>Copia lo script di configurazione</button>
      <input className="search" placeholder="https://xxxx.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Indirizzo del server" />
      <input className="search" placeholder="sb_publishable_…" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Chiave publishable" />
      <div className="row">
        <button className="btn primary" disabled={!url || !key} onClick={() => void apply({ url, key })}>Usa questo server</button>
        {usingCustomServer && <button className="btn" onClick={() => void apply(null)}>Torna al server dell’app</button>}
      </div>
      {msg && <p className="set-msg" style={{ whiteSpace: 'pre-wrap' }}>{msg}</p>}
    </div>
  );
}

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
      <Card id="account" title="Sincronizzazione">
        <p className="small">Accesso come <b>{email}</b></p>
        <p className="muted small">{STATE_LABEL[state]}{state === 'error' && lastError ? `: ${translate(lastError)}` : ''}</p>
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => run(syncNow)}>Sincronizza ora</button>
          <button className="btn" disabled={busy} onClick={async () => (await confirmAsk('Uscire dall’account? Le note restano su questo dispositivo.', { ok: 'Esci' })) && run(signOut)}>Esci</button>
        </div>
      </Card>
    );
  }

  return (
    <Card id="account" title="Accedi" hint="Con lo stesso account su telefono, tablet e computer hai le stesse note ovunque. Le note già presenti qui vengono caricate.">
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
      {msg && <p className="set-msg">{msg}</p>}
      <More label="Usa un tuo server (per prestare l’app)"><ServerSetup /></More>
    </Card>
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
    <section className="set-card">
      <h2>Reimposta la cartella sicura</h2>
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
      {msg && <p className="set-msg">{msg}</p>}
    </section>
  );
}

function GestureSection() {
  const [g, setG] = useState<GestureSettings>(getGestures());
  const upd = (p: Partial<GestureSettings>) => { const v = { ...g, ...p }; setG(v); setGestures(v); };
  const row = (key: 'two' | 'three' | 'double', label: string) => (
    <label className="opt">
      <span className="opt-l"><span>{label}</span></span>
      <select className="select" value={g[key]} onChange={(e) => upd({ [key]: e.target.value as GestureAction })}>
        {GESTURE_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
    </label>
  );
  return (
    <Card id="gesti" title="Tocchi sulle pagine a mano" hint="Un tocco rapido con le dita, senza trascinare. Valgono solo su questo dispositivo.">
      {row('two', 'Tocco con due dita')}
      {row('three', 'Tocco con tre dita')}
      {row('double', 'Doppio tocco con un dito')}
      <p className="set-hint">Il doppio tocco funziona quando il dito non disegna (cioè quando usi la penna).</p>
      <label className="opt">
        <span className="opt-l"><span>Scorrimento libero</span><small>La pagina si può spostare oltre i bordi</small></span>
        <input type="checkbox" className="switch" checked={g.freeScroll} onChange={(e) => upd({ freeScroll: e.target.checked })} />
      </label>
    </Card>
  );
}

function AutoBackup() {
  const [p, setP] = useState(getBackupPrefs());
  const [msg, setMsg] = useState('');
  const upd = (x: Partial<BackupPrefs>) => { const v = { ...p, ...x }; setP(v); setBackupPrefs(v); };
  return (
    <Card id="autobackup" title="Backup automatico" hint="Una copia di tutte le note salvata sul dispositivo.">
      {!backupSupported() ? <p className="muted small">Disponibile nelle app Android e Windows.</p> : (
        <>
          <label className="opt"><span className="opt-l"><span>Backup automatico attivo</span></span>
            <input type="checkbox" className="switch" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} /></label>
          {p.on && <>
            <div className="seg"><button className={p.every === 'day' ? 'on' : ''} onClick={() => upd({ every: 'day' })}>Ogni giorno</button><button className={p.every === 'week' ? 'on' : ''} onClick={() => upd({ every: 'week' })}>Ogni settimana</button></div>
            <label className="opt"><span className="opt-l"><span>Copie da tenere</span></span><input className="num" type="number" min={1} max={60} value={p.keep} onChange={(e) => upd({ keep: Math.max(1, Number(e.target.value)) })} /></label>
          </>}
          <p className="muted small">{p.last ? `Ultimo backup: ${new Date(p.last).toLocaleString('it-IT')}${p.where ? ` · in ${p.where}` : ''}` : 'Nessun backup ancora.'} Le note della cartella sicura non vengono incluse.</p>
          <button className="btn" onClick={async () => { try { const w = await backupNow(); setP(getBackupPrefs()); setMsg('Backup salvato in ' + w); } catch (e) { setMsg('Errore: ' + (e instanceof Error ? e.message : String(e))); } }}>Fai un backup adesso</button>
          {msg && <p className="set-msg">{msg}</p>}
        </>
      )}
    </Card>
  );
}
