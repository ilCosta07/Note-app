import { FEATURES_VERSION } from '../version';
import { Slider } from './Slider';
import TimetableSettings from './TimetableSettings';
import { getCustomServer, setCustomServer, SUPABASE_URL, usingCustomServer } from '../config';
import { rereadAllHw, testHw, useHwStatus } from '../hwindex';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
const AiCard = lazy(() => import('./AiCard'));
const PenTest = lazy(() => import('./PenTest'));
const Collaudo = lazy(() => import('./Collaudo'));
import { backupNow, backupSupported, getBackupPrefs, setBackupPrefs, type BackupPrefs } from '../backup';
import { GESTURE_ACTIONS, getGestures, setGestures, type GestureAction, type GestureSettings } from '../gestures';
import type { View } from '../App';
import { disableBiometric, lock, setSecureConfig, useSecure } from '../secure';
import { purgeNotes } from '../db';
import { Shapes, WandSparkles, ArrowLeft, AudioLines, ClipboardCheck, Check, ChevronDown, ChevronRight, CircleHelp, Cloud, Hand, HardDriveDownload, Palette, PenLine, Search, ShieldCheck, SlidersHorizontal, Sparkles, X , CalendarClock, ToggleRight } from 'lucide-react';
import ToolbarSettings from './ToolbarSettings';
import { KeysCard, NotifyCard, ScanCard, SpeakCard, StatsCard } from './StudyFeatures';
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
import { getPasteBarOn, setPasteBarOn } from './Selection';
import { FONTS, fontCss, getTextDefaults, setTextDefaults, SIZES } from '../textfmt';
import { getQuoteOn, setQuoteOn } from '../quotes';
import { useSignature, setSignature } from '../signature';
import { SignaturePad, SignaturePreview } from './SignaturePad';
import { ask, confirmAsk, notify, toast } from '../dialogs';
import { Card, More, Opt, PasswordField, Seg } from './ui';
import { getMathSpot, setMathSpot } from '../mathspot';
import { getCalcSure, getLiveCalc, setCalcSure, setLiveCalc } from '../quickcalc';
import { getResultForm, setResultForm, type ResultForm } from '../exactcalc';
import { getNewsOn, setNewsOn } from './WhatsNew';
import { getHwEngine, hasMlkit, setHwEngine, type HwEngine } from '../textrec';
import { getTableSpot, setTableSpot } from '../tablespot';
import { useShapePref, type ShapePref } from '../shapeprefs';
import { getHand, setHand, type Hand as WhichHand } from '../hand';
import { $t, $tx, locale } from '../i18n';
import { Capacitor } from '@capacitor/core';
import { engine as sttEngine } from '../transcribe';
import TranscribeSettings from './TranscribeSettings';
import { MyHandCard } from './MyHand';
import FontMaker from './FontMaker';
import { useFont } from '../handfont';
import { getAutoAlign, setAutoAlign } from '../handtidy';
import { getOffClean, setOffClean } from '../offsheet';
import { getBottomNavOn, getNoteHomeOn, getRecentsOn, setAccess, setBottomNavOn, setNoteHomeOn, setRecentsOn, useAccess } from '../access';
import { getWordCheck, setWordCheck } from '../wordcheck';
import { TextIn } from './TextField';

// What this device cannot use is not shown at all: the S Pen key, handwriting reading and the on-device AI
// live in the Android app; "pen or finger" means nothing without a touch screen.
const isAndroid = Capacitor.getPlatform() === 'android';
const hasTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
// The PC app has its own local AI (Gemma with llama.cpp), so the AI and handwriting cards are there too.
const onPc = !!(globalThis as { desktop?: { gemma?: unknown } }).desktop?.gemma;
const useful = (card: string) => (card === 'dito' || card === 'gesti' ? hasTouch : card === 'spen' ? isAndroid : ['hw', 'spot', 'ia'].includes(card) ? isAndroid || onPc : card.startsWith('trascrizione') ? !!sttEngine : true);

// Six areas, each with a few main choices and the rest under "Avanzate" (1.9.02).
const SECTIONS = [
  { id: 'aspetto', label: $t("Aspetto"), hint: $t("Tema, grandezza del testo"), icon: <Palette size={20} /> },
  { id: 'scrittura', label: $t("Scrivere a mano"), hint: isAndroid ? $t("Penna o dito, mano, tasto S Pen, gesti, nota rapida") : hasTouch ? $t("Penna o dito, mano, gesti, nota rapida") : $t("Mano con cui scrivi, nota rapida, firma"), icon: <PenLine size={20} /> },
  { id: 'strumenti', label: $t("Strumenti e forme"), hint: $t("Barra strumenti, lazo, aiuti per le forme"), icon: <Shapes size={20} /> },
  { id: 'funzioni', label: $t("Funzioni"), hint: $t("IA, trascrizione, orario, calcoli e le altre: ognuna si accende e si spegne"), icon: <ToggleRight size={20} /> },
  { id: 'dati', label: $t("I tuoi dati"), hint: $t("Account, backup, cartella sicura, blocco dell’app"), icon: <Cloud size={20} /> },
  { id: 'aiuto', label: $t("Aiuto"), hint: $t("Tutorial, guida, novità, collaudo"), icon: <CircleHelp size={20} /> },
];
/** Pages opened from inside an area. Their ids stay the same as before, so links from the tutorial, the news and the toolbar keep working. */
const SUBPAGES: Record<string, { label: string; parent: string }> = {
  ia: { label: $t("Intelligenza artificiale"), parent: 'funzioni' },
  trascrizione: { label: $t("Registrazioni e trascrizione"), parent: 'funzioni' },
  orario: { label: $t("Orario delle lezioni"), parent: 'funzioni' },
  collaudo: { label: $t("Collaudo"), parent: 'aiuto' },
};
/** Old section ids (before 1.9.02) → the area that holds them now. */
const ALIAS: Record<string, string> = { toolbar: 'strumenti', smart: 'funzioni', gesti: 'scrittura', account: 'dati', backup: 'dati', sicurezza: 'dati' };
const labelOf = (id: string) => SECTIONS.find((s) => s.id === id)?.label ?? SUBPAGES[id]?.label ?? '';

/** Every setting, to find it by name from the search at the top. */
const INDEX: { label: string; keys: string; section: string; card: string }[] = [
  { label: $t("Tema"), keys: 'colori chiaro scuro buio notte nero dark grigio aspetto temi', section: 'aspetto', card: 'tema' },
  { label: $t("Il tuo tema (colori personalizzati)"), keys: 'personalizza esadecimale hex pulsanti icone sfondo', section: 'aspetto', card: 'tema' },
  { label: $t("Grandezza del testo e dei pulsanti"), keys: 'accessibilità grande piccolo zoom interfaccia leggibilità ipovedenti', section: 'aspetto', card: 'dimensioni' },
  { label: $t("Contrasto alto, pulsanti grandi, più spazio"), keys: 'accessibilità contrasto pulsanti spazio ipovedenti leggibilità', section: 'aspetto', card: 'leggibilita' },
  { label: $t("Filtro luce blu"), keys: 'notte occhi caldo sera', section: 'aspetto', card: 'luce' },
  { label: $t("Carattere e dimensione del testo"), keys: 'font scrittura testo grandezza tastiera', section: 'aspetto', card: 'testo' },
  { label: $t("Alfabeti per gli e-book"), keys: 'lingue caratteri greco russo cirillico cinese giapponese coreano arabo ebraico font scarica', section: 'aspetto', card: 'alfabeti' },
  { label: $t("Penna o dito"), keys: 'palmo scorrere scrivere col dito', section: 'scrittura', card: 'dito' },
  { label: $t("Mano con cui scrivi"), keys: 'mancino sinistra destra destrorso mano', section: 'scrittura', card: 'mano' },
  { label: $t("Tasto della S Pen"), keys: 'gomma pulsante penna samsung', section: 'scrittura', card: 'spen' },
  { label: $t("Gesti con le dita"), keys: 'annulla ripeti due tre dita doppio tocco scorrimento libero', section: 'scrittura', card: 'gesti' },
  { label: $t("Foglio della nota rapida"), keys: 'carta righe quadretti puntini formato predefinito', section: 'scrittura', card: 'rapida' },
  { label: $t("Pannello della penna in basso o di lato"), keys: 'opzioni penna pannello lato mano libera portapenne penne', section: 'scrittura', card: 'pannello' },
  { label: $t("Vibrazione leggera"), keys: 'vibra aggancio haptic', section: 'scrittura', card: 'pannello' },
  { label: $t("Firma"), keys: 'firmare autografa', section: 'scrittura', card: 'firma' },
  { label: $t("Prova della penna: pressione, inclinazione, ritardo, mano appoggiata"), keys: 'test penna stilo pressione inclinazione ritardo latenza palmo lento', section: 'scrittura', card: 'provapenna' },
  { label: $t("Barra strumenti"), keys: 'posizione strumenti sopra sotto gomma lazo forme al volo portapenne barra', section: 'strumenti', card: 'toolbar' },
  { label: $t("Lazo: cosa seleziona"), keys: 'selezione parzialmente incolla copia taglia', section: 'strumenti', card: 'lazo' },
  { label: $t("Aiuti per le forme"), keys: 'forme calamita spigoli angoli orizzonte trattini tratteggiata frecce misure puntini scarabocchio cerchia', section: 'strumenti', card: 'forme' },
  { label: $t("Ciò che resta fuori dal foglio"), keys: 'fuori foglio bordo togli pulisci', section: 'scrittura', card: 'fuori' },
  { label: $t("Intelligenza artificiale sul dispositivo"), keys: 'ia ai intelligenza artificiale gemma risolvi esercizi spiegazione calcolatrice modello scarica riassunto quiz chiedi', section: 'ia', card: 'ia' },
  { label: $t("Microfono: voce lontana"), keys: 'microfono registra registrazione sensibilità volume piano debole lontano professore aula voce più chiara', section: 'trascrizione', card: 'microfono' },
  { label: $t("Trascrizione delle registrazioni"), keys: 'audio registrazione lezione testo whisper voce parlato modello scarica sbobinatura lingua', section: 'trascrizione', card: 'trascrizione' },
  { label: $t("Libera spazio"), keys: 'spazio memoria pieno file rimasti elimina pulisci pdf registrazioni immagini dispositivo', section: 'dati', card: 'spazio' },
  { label: $t("Orario delle lezioni"), keys: 'lezioni materie aula scuola università calendario', section: 'orario', card: 'orario' },
  { label: $t("Promemoria e avvisi"), keys: 'notifiche notifica sveglia promemoria ripasso esame lezione avviso ricorda', section: 'funzioni', card: 'avvisi' },
  { label: $t("Statistiche di studio"), keys: 'statistiche giorni di fila serie carte minuti progressi grafico', section: 'funzioni', card: 'statistiche' },
  { label: $t("Leggi ad alta voce"), keys: 'voce lettura ascolta sintesi vocale tts parla velocità', section: 'funzioni', card: 'voce' },
  { label: $t("Scansione di fogli"), keys: 'scansiona fotocamera foto foglio fotocopia lavagna scanner documento pdf', section: 'funzioni', card: 'scansione' },
  { label: $t("Scorciatoie da tastiera"), keys: 'tasti tastiera scorciatoia ctrl canc windows pc computer comandi rapidi', section: 'funzioni', card: 'tasti' },
  { label: $t("Esporta orario ed esami nel calendario"), keys: 'calendario ics google outlook esporta lezioni esami', section: 'orario', card: 'orario' },
  { label: $t("Riconoscimento della scrittura a mano"), keys: 'cerca ricerca testo ocr parole scritte lingua', section: 'funzioni', card: 'hw' },
  { label: $t("Parole scritte di fretta"), keys: 'parole poco chiare correggi suggerisci ia registrazione', section: 'funzioni', card: 'hw' },
  { label: $t("Proponi di risolvere i calcoli"), keys: 'calcolatrice equazioni risolvi matematica esercizi', section: 'funzioni', card: 'spot' },
  { label: $t("Impara la mia scrittura"), keys: 'scrittura calcoli campioni riconoscimento grafia cifre segni impara', section: 'funzioni', card: 'spot' },
  { label: $t("Risultato dei calcoli scritto da solo"), keys: 'calcoli vivi risultato uguale automatico scritto a mano frazioni potenze', section: 'funzioni', card: 'spot' },
  { label: $t("Risultati in frazione o in numero"), keys: 'frazione decimali numero circa risultato esatto', section: 'funzioni', card: 'spot' },
  { label: $t("Proponi le tabelle"), keys: 'tabella righe colonne valori', section: 'funzioni', card: 'spot' },
  { label: $t("Il mio carattere"), keys: 'font grafia bella scrittura riscrivi allinea raddrizza elenco puntato', section: 'funzioni', card: 'carattere' },
  { label: $t("Note recenti nella pagina iniziale"), keys: 'recenti home inizio ultime preferite', section: 'aspetto', card: 'home' },
  { label: $t("Barra in basso sul telefono"), keys: 'navigazione barra sotto telefono cestino preferite preferiti', section: 'aspetto', card: 'home' },
  { label: $t("Frase del giorno"), keys: 'motivazione citazione studio', section: 'funzioni', card: 'piccole' },
  { label: $t("Suggerimenti al momento giusto"), keys: 'lo sapevi consigli aiuto', section: 'funzioni', card: 'piccole' },
  { label: $t("Novità dopo gli aggiornamenti"), keys: 'novità aggiornamento nuove funzioni', section: 'funzioni', card: 'piccole' },
  { label: $t("Apri il cestino (note eliminate)"), keys: 'cestino eliminate buttate recupera ripristina svuota', section: '@cestino', card: 'cestino' },
  { label: $t("Portapenne: penne, colori e posizione"), keys: 'portapenne penne colori spessore astuccio', section: 'scrittura', card: 'pannello' },
  { label: $t("Account e sincronizzazione"), keys: 'accedi email password sync', section: 'dati', card: 'account' },
  { label: $t("Backup automatico"), keys: 'copia salvataggio', section: 'dati', card: 'autobackup' },
  { label: $t("Esporta o importa tutte le note"), keys: 'backup file zip stampa stampare pdf esporta', section: 'dati', card: 'file' },
  { label: $t("Cartella sicura"), keys: 'privata nascosta pin password', section: 'dati', card: 'cartella' },
  { label: $t("PIN dell’app"), keys: 'blocco codice', section: 'dati', card: 'pin' },
  { label: $t("Tutorial"), keys: 'guida visita aiuto', section: 'aiuto', card: 'tutorial' },
  { label: $t("Guida alle funzioni"), keys: 'aiuto spiegazioni', section: 'aiuto', card: 'guida' },
  { label: $t("Novità di questa versione"), keys: 'novità versione aggiornamento', section: 'aiuto', card: 'novita' },
  { label: $t("Collaudo"), keys: 'collaudo test prova funziona non funziona migliorare resoconto segnala', section: 'collaudo', card: 'collaudo' },
];

/** 1.9.07: the search finds whole words (or their start), not pieces inside other words: «IA» found «inclinazione» and
 *  «tema» found «sistema». Accents do not count; matches in the name come first. */
const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function findSettings(q: string) {
  const qs = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!qs.length) return [];
  return INDEX.map((x, i) => {
    const name = fold(x.label).split(/[^a-z0-9]+/), keys = fold(x.keys).split(/[^a-z0-9]+/);
    let score = 0;
    for (const w of qs) {
      const inName = name.some((n) => n === w) ? 3 : name.some((n) => n.startsWith(w)) ? 2 : 0;
      const inKeys = keys.some((k) => k === w) ? 2 : keys.some((k) => k.startsWith(w)) ? 1 : 0;
      if (!inName && !inKeys) return null;
      score += inName * 2 + inKeys;
    }
    return { x, score, i };
  }).filter((r): r is { x: typeof INDEX[number]; score: number; i: number } => !!r).sort((a, b) => b.score - a.score || a.i - b.i).map((r) => r.x);
}

/** The less common choices of an area, folded. Open by itself when the search points at one of its cards. */
function Advanced({ ids, focus, children }: { ids: string[]; focus?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(() => !!focus && ids.includes(focus));
  return (
    <div className={open ? 'set-adv open' : 'set-adv'}>
      <button className="set-adv-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <ChevronDown size={18} /> {$t("Avanzate")} <small>({ids.length})</small>
      </button>
      {open && <div className="set-adv-body">{children}</div>}
    </div>
  );
}

/** A row that opens another page of the settings. */
function NavRow({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint?: string; onClick: () => void }) {
  return (
    <button className="set-row" onClick={onClick}>
      <span className="set-ic">{icon}</span>
      <span className="set-txt"><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <ChevronRight size={18} className="muted" />
    </button>
  );
}

export default function SettingsView({ onBack, go, section: asked, focus }: { onBack: () => void; go: (v: View) => void; section?: string; focus?: string }) {
  const section = asked ? ALIAS[asked] ?? asked : asked;
  const [q, setQ] = useState('');
  const cur = section ? labelOf(section) : '';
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
  const found = useMemo(() => (t ? findSettings(t).filter((x) => useful(x.card)) : []), [t]);
  const sub = (id: string) => go({ name: 'settings', section: id });

  return (
    <div className="screen">
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
        <h1>{cur || $t("Impostazioni")}</h1>
      </header>
      <main className="page settings">
        {!cur && (
          <>
            <div className="set-search">
              <Search size={18} />
              <TextIn type="search" placeholder={$t("Cerca un’impostazione")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={$t("Cerca un’impostazione")} />
              {q && <button className="icon small" onClick={() => setQ('')} aria-label={$t("Cancella ricerca")}><X size={16} /></button>}
            </div>
            {t ? (
              <nav className="set-menu">
                {found.map((x) => (
                  <button key={x.label} className="set-row" onClick={() => (x.section === '@cestino' ? go({ name: 'list', trash: true }) : go({ name: 'settings', section: x.section, focus: x.card }))}>
                    <span className="set-txt"><b>{x.label}</b><small>{x.section === "@cestino" ? $t("Note") : labelOf(x.section)}</small></span>
                    <ChevronRight size={18} className="muted" />
                  </button>
                ))}
                {!found.length && <p className="muted small">{$t("Nessuna impostazione trovata.")}</p>}
              </nav>
            ) : (
              <nav className="set-menu">
                {SECTIONS.map((x) => <NavRow key={x.id} icon={x.icon} label={x.label} hint={x.hint} onClick={() => sub(x.id)} />)}
              </nav>
            )}
            <p className="muted small set-version">{$t("Note")} {import.meta.env.VITE_APP_VERSION ?? FEATURES_VERSION}{import.meta.env.VITE_BUILD ? $t(" (build {0})", [import.meta.env.VITE_BUILD]) : $t(" (versione di prova)")}</p>
          </>
        )}
        {section === 'aspetto' && <>
          {/* 1.9.03: size and readability together and in view; the home screen's look here (not in Funzioni). */}
          <ThemeCard /><SizeCard /><ReadCard /><HomeLookCard />
          <Advanced ids={['luce', 'testo', 'alfabeti']} focus={focus}><BlueLightCard /><TextCard /><AlphabetsCard /></Advanced>
        </>}
        {section === 'scrittura' && <>
          {useful('dito') && <PenFingerCard />}<HandCard />{useful('spen') && <SPenCard />}{useful('gesti') && <GestureSection />}<QuickNoteCard /><OffSheetCard />
          <Advanced ids={['pannello', 'firma', 'provapenna']} focus={focus}><PanelCard /><SignatureCard /><Suspense fallback={null}><PenTest /></Suspense></Advanced>
        </>}
        {section === 'strumenti' && <><div className="set-card" id="set-toolbar"><ToolbarSettings /></div><LassoCard /><ShapeHelpCard /></>}
        {section === 'funzioni' && <FunctionsSection open={sub} />}
        {section === 'trascrizione' && <TranscribeSettings />}
        {section === 'orario' && <TimetableSettings />}
        {section === 'ia' && <Suspense fallback={null}><AiCard /></Suspense>}
        {section === 'dati' && <><Account /><AutoBackup /><FileBackup /><FreeSpace /><SecuritySection go={go} /></>}
        {section === 'collaudo' && <div className="set-card" id="set-collaudo"><Suspense fallback={null}><Collaudo /></Suspense></div>}
        {section === 'aiuto' && <>
          <Card id="tutorial" title={$t("Tutorial")} hint={$t("Una breve visita guidata: portapenne, barra strumenti, pulsante +.")}>
            <button className="btn" onClick={() => { onBack(); setTimeout(() => dispatchEvent(new Event('start-tutorial')), 150); }}>{$t("Rivedi il tutorial")}</button>
          </Card>
          <Card id="guida-avvio" title={$t("Guida di avvio")} hint={$t("Il quaderno con una pagina per ogni funzione e un riquadro «Prova qui». Se l’hai buttata nel cestino, ne prepara una nuova.")}>
            <button className="btn" onClick={() => { onBack(); void import('../welcome').then((m) => m.openGuide(true)); }}>{$t("Apri la guida")}</button>
          </Card>
          <Card id="novita" title={$t("Novità di questa versione")}>
            <button className="btn" onClick={() => dispatchEvent(new Event('show-news'))}>{$t("Mostra le novità")}</button>
          </Card>
          <div className="set-card" id="set-guida"><Guide /></div>
          <nav className="set-menu"><NavRow icon={<ClipboardCheck size={20} />} label={$t("Collaudo")} hint={$t("Segna cosa funziona, cosa no e cosa migliorare")} onClick={() => sub('collaudo')} /></nav>
        </>}
      </main>
    </div>
  );
}

// ---- Funzioni ----

/** Every optional feature in one page: the big ones open their own page, the small ones are a switch. */
function FunctionsSection({ open }: { open: (id: string) => void }) {
  return (
    <>
      <p className="set-hint">{$t("Ogni funzione è facoltativa: qui la accendi, la spegni e ne scegli le opzioni.")}</p>
      <p className="set-group">{$t("Studio")}</p>
      <nav className="set-menu">
        {useful('ia') && <NavRow icon={<Sparkles size={20} />} label={$t("Intelligenza artificiale")} hint={$t("Sul dispositivo: risolve, spiega, riassume, fa quiz")} onClick={() => open('ia')} />}
        <NavRow icon={<AudioLines size={20} />} label={$t("Registrazioni e trascrizione")} hint={useful('trascrizione') ? $t("Microfono per la voce lontana, voce più chiara, il testo delle lezioni") : $t("Microfono per la voce lontana e voce più chiara")} onClick={() => open('trascrizione')} />
        <NavRow icon={<CalendarClock size={20} />} label={$t("Orario delle lezioni")} hint={$t("La lezione giusta sempre a portata di mano")} onClick={() => open('orario')} />
      </nav>
      <NotifyCard />
      <StatsCard />
      <SpeakCard />
      <ScanCard />
      <p className="set-group">{$t("Scrittura a mano")}</p>
      {useful('hw') && <HwCard />}
      {useful('spot') && <CalcCard />}
      <FontCard />
      <p className="set-group">{$t("Altro")}</p>
      <KeysCard />
      <SmallFeaturesCard />
    </>
  );
}

function Toggle({ title, hint, get, set }: { title: string; hint?: string; get: () => boolean; set: (on: boolean) => void }) {
  const [on, setOn] = useState(get);
  return (
    <label className="opt">
      <span className="opt-l"><span>{title}</span>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" className="switch" checked={on} onChange={(e) => { setOn(e.target.checked); set(e.target.checked); }} />
    </label>
  );
}

function HomeLookCard() {
  return (
    <Card id="home" title={$t("Schermata iniziale")}>
      <Toggle title={$t("Note recenti in alto")} hint={$t("Nella pagina iniziale, le note su cui hai lavorato per ultime")} get={getRecentsOn} set={setRecentsOn} />
      <Toggle title={$t("Tasto Home nelle note")} hint={$t("In alto nella nota: porta subito alla schermata principale, da qualsiasi cartella. Spento, al suo posto c’è la freccia indietro")} get={getNoteHomeOn} set={setNoteHomeOn} />
      <Toggle title={$t("Barra in basso sul telefono")} hint={$t("Note, Preferite, Cestino e Impostazioni sempre a portata di pollice")} get={getBottomNavOn} set={setBottomNavOn} />
    </Card>
  );
}

function SmallFeaturesCard() {
  const a = useAccess();
  return (
    <Card id="piccole" title={$t("Aiuti e novità")}>
      <Toggle title={$t("Frase del giorno")} hint={$t("Una frase sullo studio, la prima volta che apri l’app ogni giorno")} get={getQuoteOn} set={setQuoteOn} />
      <label className="opt">
        <span className="opt-l"><span>{$t("Suggerimenti al momento giusto")}</span><small>{$t("La prima volta che usi qualcosa, un breve “Lo sapevi?”")}</small></span>
        <input type="checkbox" className="switch" checked={a.tips} onChange={(e) => setAccess({ tips: e.target.checked })} />
      </label>
      <Toggle title={$t("Chiedi dove mettere i file importati")} hint={$t("Appena importato un file: titolo, cartella, etichette e preferiti")} get={() => localStorage.getItem('importAsk') !== '0'} set={(on) => localStorage.setItem('importAsk', on ? '1' : '0')} />
      <Toggle title={$t("Novità dopo gli aggiornamenti")} hint={$t("Una volta sola, dopo ogni aggiornamento: cosa c’è di nuovo e dove trovarlo")} get={getNewsOn} set={setNewsOn} />
    </Card>
  );
}

function CalcCard() {
  const [form, setForm] = useState(getResultForm());
  return (
    <Card id="spot" title={$t("Calcoli e tabelle")} hint={$t("Quello che scrivi a mano viene letto sul dispositivo: per questo servono la lettura della scrittura o Gemma.")}>
      <Toggle title={$t("Proponi di risolvere i calcoli")} hint={$t("Quando smetti di scrivere un calcolo o un’equazione, accanto compaiono “Passo per passo” e “Risultato”: il risultato viene scritto sulla pagina con la tua grafia. Non ti interrompe: sparisce appena riprendi a scrivere.")} get={getMathSpot} set={setMathSpot} />
      <Toggle title={$t("Risultato dei calcoli scritto da solo")} hint={$t("Un calcolo con soli numeri seguito da “=” (12 × 4 =, 3 · 3 =, 2³ =, una frazione come 3 sopra 6): appena ti fermi, il risultato compare dopo l’uguale, scritto a mano. Annulla per toglierlo.")} get={getLiveCalc} set={setLiveCalc} />
      <Toggle title={$t("Solo se la lettura è sicura")} hint={$t("Il risultato viene scritto da solo solo quando nella lettura c’è tutto quello che hai scritto (ogni meno, ogni esponente). Se manca qualcosa compare solo il suggerimento con la lettura, da controllare: così non resta sulla pagina un risultato sbagliato.")} get={getCalcSure} set={setCalcSure} />
      <MyHandCard />
      <p className="small">{$t("Risultati che non sono numeri esatti (come 1/3)")}</p>
      <Seg full value={form} options={[{ id: 'auto', label: $t("Automatico") }, { id: 'fraction', label: $t("In frazione") }, { id: 'number', label: $t("In numero") }]} onChange={(v) => { setResultForm(v as ResultForm); setForm(v as ResultForm); }} />
      <Toggle title={$t("Proponi le tabelle")} hint={$t("Quando scrivi dei valori in righe e colonne (per esempio una tabella x | y) l’app li evidenzia e propone di trasformarli in una tabella vera.")} get={getTableSpot} set={setTableSpot} />
    </Card>
  );
}

// ---- Aspetto ----

function SizeCard() {
  const a = useAccess();
  const pct = (v: number) => `${v}%`;
  return (
    <Card id="dimensioni" title={$t("Grandezza")} hint={$t("Solo su questo dispositivo. Le pagine scritte a mano non cambiano: per quelle c’è lo zoom.")}>
      <p className="small">{$t("Grandezza del testo: {0}", [pct(a.text)])}</p>
      {/* 1.9.07: the usual sizes with one tap (130% took six taps on − / +). */}
      <div className="seg full size-presets" role="group" aria-label={$t("Grandezze pronte")}>
        {([[100, $t("Normale")], [115, $t("Grande")], [130, $t("Più grande")], [150, $t("Enorme")]] as const).map(([v, l]) => (
          <button key={v} className={a.text === v ? 'on' : ''} aria-pressed={a.text === v} onClick={() => setAccess({ text: v })}>{l}</button>
        ))}
      </div>
      <Slider label={$t("Grandezza del testo")} unit="%" value={a.text} min={85} max={160} step={5} onChange={() => { /* applied when let go */ }} onDone={(text) => setAccess({ text })} />
      <p className="small">{$t("Grandezza di pulsanti, barre e pannelli: {0}", [pct(a.ui)])}</p>
      <Slider label={$t("Grandezza dell’interfaccia")} unit="%" value={a.ui} min={85} max={150} step={5} onChange={() => { /* applied when let go: the page would change size under the finger */ }} onDone={(ui) => setAccess({ ui })} />
    </Card>
  );
}

function ReadCard() {
  const a = useAccess();
  const sw = (k: 'contrast' | 'big' | 'roomy', title: string, hint: string) => (
    <label className="opt">
      <span className="opt-l"><span>{title}</span><small>{hint}</small></span>
      <input type="checkbox" className="switch" checked={a[k]} onChange={(e) => setAccess({ [k]: e.target.checked })} />
    </label>
  );
  return (
    <Card id="leggibilita" title={$t("Leggibilità")}>
      {sw('contrast', $t("Contrasto alto"), $t("Testi, linee e bordi più marcati con qualsiasi tema"))}
      {sw('big', $t("Pulsanti grandi"), $t("Pulsanti più grandi, più facili da toccare"))}
      {sw('roomy', $t("Più spazio"), $t("Più distanza tra righe e pulsanti nei pannelli"))}
    </Card>
  );
}

// ---- Scrivere a mano ----

function PanelCard() {
  const a = useAccess();
  return (
    <Card id="pannello" title={$t("Pannello della penna")}>
      <p className="small">{$t("Le opzioni della penna e degli strumenti si aprono")}</p>
      <Seg full value={a.panel} options={[{ id: 'bottom', label: $t("In basso") }, { id: 'side', label: $t("Di lato, vicino alla mano libera") }]} onChange={(v) => setAccess({ panel: v as 'bottom' | 'side' })} />
      <label className="opt">
        <span className="opt-l"><span>{$t("Vibrazione leggera")}</span><small>{$t("Quando una forma si aggancia, una linea si allinea o il lazo si chiude (se il dispositivo vibra)")}</small></span>
        <input type="checkbox" className="switch" checked={a.haptics} onChange={(e) => setAccess({ haptics: e.target.checked })} />
      </label>
    </Card>
  );
}

function ThemeCard() {
  const [theme, setT] = useState<Theme>(getTheme());
  const pick = (id: Theme) => { setTheme(id); setT(id); };
  const [more, setMore] = useState(() => theme === 'custom' || THEMES.some((x) => x.group === 'colori' && x.id === theme));
  const sample = (c: ThemeColors, auto = false) => (
    <span className="theme-sample" style={{ background: auto ? 'linear-gradient(135deg, #f4f4f5 50%, #121212 50%)' : c.bg }}>
      {!auto && <span style={{ background: c.surface }}><i style={{ background: c.accent }} /><b style={{ background: c.icon }} /></span>}
    </span>
  );
  return (
    <Card id="tema" title={$t("Tema")} hint={$t("Il colore dei fogli non cambia con il tema.")}>
      {(['neutri', 'colori'] as const).map((g) => {
        const grid = (
          <div className="themes">
            {THEMES.filter((x) => x.group === g).map((x) => (
              <button key={x.id} className={theme === x.id ? 'theme on' : 'theme'} onClick={() => pick(x.id)} aria-pressed={theme === x.id}>
                {sample(x, x.id === 'system')}{x.label}
              </button>
            ))}
            {g === 'colori' && (
              <button className={theme === 'custom' ? 'theme on' : 'theme'} onClick={() => pick('custom')} aria-pressed={theme === 'custom'}>
                {sample(getCustomTheme())}{$t("Il tuo tema")}</button>
            )}
          </div>
        );
        // Coloured themes stay folded until asked for (open if one of them is in use), so the card is not a wall of swatches.
        return g === 'neutri'
          ? <div key={g}><p className="set-sub">{$t("Neutri")}</p>{grid}</div>
          : <div key={g} className={more ? 'theme-more open' : 'theme-more'}>
              <button type="button" className="set-sub theme-more-btn" aria-expanded={more} onClick={() => setMore(!more)}>{$t("Colorati")}</button>
              {more && grid}</div>;
      })}
      {theme === 'custom' && <CustomTheme />}
    </Card>
  );
}

const GROUPS: { k: keyof Omit<ThemeColors, 'dark'>; label: string; hint: string }[] = [
  { k: 'bg', label: $t("Sfondo"), hint: $t("Dietro a elenchi e note") },
  { k: 'surface', label: $t("Pannelli"), hint: $t("Schede, menu, barre") },
  { k: 'text', label: $t("Testo"), hint: $t("Scritte") },
  { k: 'accent', label: $t("Pulsanti"), hint: $t("Pulsanti, selezioni, interruttori") },
  { k: 'icon', label: $t("Icone"), hint: $t("Icone dei pulsanti") },
];
/** Your own theme: one colour per group of elements, by colour picker or hex code. */
function CustomTheme() {
  const [c, setC] = useState<ThemeColors>(getCustomTheme());
  const upd = (p: Partial<ThemeColors>) => { const v = { ...c, ...p }; setC(v); setCustomTheme(v); };
  return (
    <div className="custom-theme">
      <Opt label={$t("Base")} hint={$t("Chiara o scura: decide il colore dei post-it e del codice")}>
        <Seg value={c.dark ? 'd' : 'l'} options={[{ id: 'l', label: $t("Chiara") }, { id: 'd', label: $t("Scura") }]} onChange={(v) => upd({ dark: v === 'd' })} />
      </Opt>
      {GROUPS.map((g) => <HexRow key={g.k} label={g.label} hint={g.hint} value={c[g.k] as string} onChange={(v) => upd({ [g.k]: v })} />)}
      <button className="text-btn" onClick={() => { setC(CUSTOM_DEFAULT); setCustomTheme(CUSTOM_DEFAULT); }}>{$t("Ripristina i colori di esempio")}</button>
    </div>
  );
}
function HexRow({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(value);
  useEffect(() => setTxt(value), [value]);
  return (
    <Opt label={label} hint={hint}>
      <label className="hex-pick" style={{ background: value }} aria-label={$t("Scegli il colore: {0}", [label])}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <TextIn className="hex" value={txt} maxLength={7} aria-label={$t("Codice del colore: {0}", [label])}
        onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setTxt(v); if (isHex(v)) onChange(v.toLowerCase()); }} />
    </Opt>
  );
}

function BlueLightCard() {
  const [b, setB] = useState<BlueLight>(getBlueLight());
  const upd = (p: Partial<BlueLight>) => { const v = { ...b, ...p }; setB(v); setBlueLight(v); };
  return (
    <Card id="luce" title={$t("Filtro luce blu")} hint={$t("Colori più caldi, più riposanti per gli occhi. Non cambia le note.")}>
      <Seg full value={b.level} options={BLUE_LEVELS.map((l, i) => ({ id: i, label: l }))} onChange={(level) => upd({ level })} />
      {b.level > 0 && (
        <label className="opt">
          <span className="opt-l"><span>{$t("Solo la sera")}</span><small>{$t("Dalle 20 alle 7")}</small></span>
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
    <Card id="testo" title={$t("Testo scritto con la tastiera")} hint={$t("Carattere e dimensione di partenza; in ogni nota puoi cambiarli e usare grassetto, colori e allineamento.")}>
      <div className="font-list">
        {FONTS.map((f) => (
          <button key={f.id} className={d.font === f.id ? 'font-opt on' : 'font-opt'} style={{ fontFamily: f.css }} onClick={() => upd({ font: f.id })}>
            {f.label}{d.font === f.id && <Check size={16} />}
          </button>
        ))}
      </div>
      <Opt label={$t("Dimensione")}>
        <select className="select" value={d.size} onChange={(e) => upd({ size: +e.target.value })}>
          {SIZES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Opt>
      <p className="font-sample" style={{ fontFamily: fontCss(d.font), fontSize: d.size }}>{$t("Così appariranno i tuoi appunti.")}</p>
    </Card>
  );
}

// ---- Penna e scrittura ----

function PenFingerCard() {
  const st = useTools();
  return (
    <Card id="dito" title={$t("Penna o dito")} hint={$t("Si cambia al volo anche da Altro > Penna/dito nella barra strumenti. Vale solo su questo dispositivo.")}>
      <Seg full value={st.fingerDraws ? 'f' : 'p'}
        options={[{ id: 'p', label: $t("Scrivo con la penna") }, { id: 'f', label: $t("Scrivo anche col dito") }]}
        onChange={(v) => { setTools({ fingerDraws: v === 'f' }); try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ } }} />
      <p className="set-hint">{st.fingerDraws ? $t("Il dito scrive; per scorrere usa due dita.") : $t("Il dito scorre e ingrandisce la pagina, il palmo non lascia segni.")}</p>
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
    <Card id="spen" title={$t("Tasto della S Pen")}>
      <Opt label={$t("Cosa fa")} hint={$t("Nel portapenne “{0}”", [pc.name])}>
        <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as typeof pc.spen })}>
          {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </Opt>
      {pc.spen !== 'undo' && pc.spen !== 'previous' && pc.spen !== 'none' && (
        <Seg full value={mode} options={[{ id: 'hold', label: $t("Finché lo tieni premuto") }, { id: 'toggle', label: $t("Premi una volta / di nuovo") }]}
          onChange={(m) => { setSPenMode(m); setMode(m); }} />
      )}
      <div className={seen === 'none' ? 'spen-box' : 'spen-box ok'}>
        {seen === 'none' ? $t("Prova: tieni premuto il tasto e appoggia la penna qui.") : seen === 'down' ? $t("Tasto premuto: ricevuto ✓") : $t("Tasto rilasciato ✓")}
      </div>
      <More label={$t("Non funziona?")}>
        <p className="set-hint">{$t("Se si apre il menu della S Pen di Samsung, disattiva “Air command” in Impostazioni di Android > Funzioni avanzate > S Pen.")}</p>
      </More>
    </Card>
  );
}

function LassoCard() {
  const [m, setM] = useState(getLassoMode());
  return (
    <Card id="lazo" title={$t("Lazo")} hint={$t("Il lazo seleziona quando chiudi il giro.")}>
      <Seg full value={m} options={[{ id: 'partial', label: $t("Anche ciò che tocca in parte") }, { id: 'full', label: $t("Solo ciò che è dentro") }]}
        onChange={(v) => { setLassoMode(v); setM(v); }} />
      <Toggle title={$t("Tasto Incolla dopo Copia")} hint={$t("Dopo Copia o Taglia compare «Incolla» in basso: toccalo, poi tocca il punto dove metterlo, in qualsiasi pagina o nota (anche quella affiancata). Con il lazo, un tocco in un punto vuoto propone «Incolla qui».")} get={getPasteBarOn} set={setPasteBarOn} />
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
  const mb = (b: number) => (b > 1e6 ? $t("{0} MB", [(b / 1e6).toFixed(1)]) : $t("{0} KB", [Math.max(1, Math.round(b / 1e3))]));
  return (
    <Card id="alfabeti" title={$t("Alfabeti per gli e-book")} hint={$t("L’app contiene solo l’alfabeto latino. Quando apri un libro in un’altra scrittura, scarica soltanto i caratteri che servono a quel libro e li tiene qui. Arabo, ebraico, hindi, thai e scritture simili usano i caratteri già presenti nel dispositivo.")}>
      <More label={$t("Alfabeti scaricati: {0}", [Object.keys(have).length ? Object.keys(have).length : $t("nessuno")])}>
        {packs.map((p) => (
          <Opt key={p.id} label={p.label.split(' (')[0]} hint={have[p.id] ? $t("Sul dispositivo: {0}", [mb(have[p.id])]) : $t("Completo: circa {0}", [p.approxMB < 1 ? Math.round(p.approxMB * 1000) + $t(" KB") : p.approxMB + $t(" MB")])}>
            {have[p.id]
              ? <button className="btn" disabled={!!busy} onClick={async () => { const m = await import('../fontpacks'); await m.removePack(p.id); refresh(); }}>{$t("Elimina")}</button>
              : <button className="btn" disabled={!!busy} onClick={async () => { const m = await import('../fontpacks'); setBusy(p.id); setMsg(''); try { await m.ensure([m.PACKS.find((x) => x.id === p.id)!], null, setMsg); setMsg(''); } catch (e) { setMsg($t("Download non riuscito: ") + (e instanceof Error ? e.message : String(e))); } setBusy(''); refresh(); }}>{busy === p.id ? $t("Scarico…") : $t("Scarica")}</button>}
          </Opt>
        ))}
        {msg && <p className="set-msg">{msg}</p>}
      </More>
    </Card>
  );
}

function WordCheckToggle() {
  const [on, setOn] = useState(getWordCheck);
  return (
    <label className="opt">
      <span className="opt-l"><span>{$t("Segnala le parole poco chiare")}</span><small>{$t("Mentre scrivi, appena ti fermi un attimo, le parole scritte di fretta vengono sottolineate. Toccandole vedi la parola probabile (dalla registrazione, se c’è, o dall’IA) e puoi riscriverla in bella. Si può fare anche dopo, dal lazo o dal menu della nota.")}</small></span>
      <input type="checkbox" className="switch" checked={on} onChange={(e) => { setOn(e.target.checked); setWordCheck(e.target.checked); }} />
    </label>
  );
}

function HwCard() {
  const st = useHwStatus();
  const [test, setTest] = useState('');
  const [eng, setEng] = useState(getHwEngine);
  useEffect(() => { const f = () => setEng(getHwEngine()); addEventListener('hw-engine', f); return () => removeEventListener('hw-engine', f); }, []);
  // Which reader: on Android a choice (Google's, or Gemma, all local); on the PC always Gemma.
  const engineChoice = hasMlkit() ? (
    <div className="opt-block">
      <p className="set-sub">{$t("Chi legge la scrittura a mano")}</p>
      <Seg full value={eng} options={[{ id: 'mlkit', label: $t("Veloce (di Android)") }, { id: 'gemma', label: $t("IA dell’app (tutto sul dispositivo)") }]} onChange={(v) => { setHwEngine(v as HwEngine); setEng(v as HwEngine); }} />
      <p className="set-hint">{eng === 'mlkit' ? $t("Molto preciso e veloce; funziona senza internet, ma il suo modello si scarica dai server di Google.") : $t("Tutto dentro l’app, dai modelli di questa app: più lento (qualche secondo) e all’inizio meno preciso. Serve Gemma scaricata.")}</p>
    </div>
  ) : null;
  if (st.state === 'off') return (
    <Card id="hw" title={$t("Scrittura a mano nella ricerca")} hint={$t("Per leggere la scrittura a mano su questo dispositivo serve Gemma, l’intelligenza artificiale locale: scaricala una volta e funziona senza internet. Così la scrittura si trova con la ricerca e funzionano Risolvi, il correttore e le altre funzioni.")}>
      {engineChoice}
      <button className="btn" onClick={() => dispatchEvent(new CustomEvent('open-settings', { detail: 'ia' }))}>{$t("Scarica Gemma")}</button>
      <WordCheckToggle />
    </Card>
  );
  return (
    <Card id="hw" title={$t("Scrittura a mano nella ricerca")} hint={eng === 'gemma' ? $t("Quello che scrivi a mano viene letto sul dispositivo dall’IA e si trova con la ricerca delle note.") : $t("Quello che scrivi a mano viene letto sul dispositivo e si trova con la ricerca delle note. La prima volta l’app scarica il riconoscitore (circa 20 MB, serve internet).")}>
      {engineChoice}
      <p className="set-hint">{st.state === 'working' ? $t("Sto leggendo la scrittura… ({0} {0|nota|note} in coda)", [st.left]) : st.state === 'error' ? $t("Errore: {0}", [st.msg]) : st.left ? $t("{0} {0|nota|note} in coda", [st.left]) : $t("Pronto") + (st.done ? $t(' · {0} {0|nota letta|note lette}', [st.done]) : '')}</p>
      <Opt label={$t("Prova il riconoscimento")}>
        <button className="btn" onClick={async () => { setTest($t("Provo… (la prima volta scarica il riconoscitore)")); try { const t = await testHw(); setTest(t ? $t("Funziona: ho letto “{0}”", [t]) : $t("Il riconoscitore risponde, ma non ha letto niente")); } catch (e) { setTest($t("Non funziona: ") + (e instanceof Error ? e.message : String(e))); } }}>{$t("Prova")}</button>
      </Opt>
      {test && <p className="set-msg">{test}</p>}
      <Opt label={$t("Rileggi tutte le note scritte a mano")}>
        <button className="btn" onClick={() => { void rereadAllHw(); setTest($t("Rileggo tutte le note in sottofondo: puoi continuare a usare l’app.")); }}>{$t("Rileggi")}</button>
      </Opt>
      <WordCheckToggle />
    </Card>
  );
}

function OffSheetCard() {
  const [on, setOn] = useState(getOffClean);
  return (
    <Card id="fuori" title={$t("Fuori dal foglio")}>
    <label className="opt">
      <span className="opt-l"><span>{$t("Togli ciò che resta fuori dal foglio")}</span><small>{$t("Scrittura e oggetti spostati fuori dal foglio, dopo 30 secondi, vengono tolti (la parte fuori). Si può tornare indietro.")}</small></span>
      <input type="checkbox" className="switch" checked={on} onChange={(e) => { setOn(e.target.checked); setOffClean(e.target.checked); }} />
    </label>
    </Card>
  );
}

function FontCard() {
  const font = useFont();
  const [open, setOpen] = useState(false);
  const [auto, setAuto] = useState(getAutoAlign);
  const n = Object.keys(font).length;
  return (
    <Card id="carattere" title={$t("Il mio carattere")} hint={$t("Scrivi una volta ogni lettera: poi selezionando la scrittura col lazo, “Riscrivi in bella” la riscrive con la tua grafia, ordinata e dritta (Android). “Allinea” raddrizza le righe e mette in colonna gli elenchi.")}>
      <p className="small">{n ? $t("Lettere scritte: {0}", [n]) : $t("Ancora nessuna lettera.")}</p>
      <button className="btn" onClick={() => setOpen(true)}>{n ? $t("Modifica il mio carattere") : $t("Crea il mio carattere")}</button>
      <label className="opt">
        <span className="opt-l"><span>{$t("Raddrizza le righe mentre scrivi")}</span><small>{$t("Quando ti fermi, la riga appena scritta si mette dritta da sola")}</small></span>
        <input type="checkbox" className="switch" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoAlign(e.target.checked); }} />
      </label>
      {open && <FontMaker onClose={() => setOpen(false)} />}
    </Card>
  );
}

function HandCard() {
  const [h, setH] = useState<WhichHand>(getHand);
  return (
    <Card id="mano" title={$t("Mano con cui scrivi")} hint={$t("Portapenne, elenco delle pagine e menu della selezione vanno dal lato della mano libera, così la mano che scrive non li copre.")}>
      <Seg full value={h} options={[{ id: 'right', label: $t("Destra") }, { id: 'left', label: $t("Sinistra (mancino)") }]} onChange={(v) => { setH(v as WhichHand); setHand(v as WhichHand); }} />
    </Card>
  );
}

function ShapeHelpCard() {
  const row = (p: ShapePref, title: string, hint: string) => <ShapeToggle key={p} p={p} title={title} hint={hint} />;
  return (
    <Card id="forme" title={$t("Aiuti per le forme")} hint={$t("Ognuno si accende e si spegne anche dalla forma che stai modificando.")}>
      <p className="set-sub">{$t("Riconosci quello che disegni")}</p>
      {row('dashes', $t("Linee a trattini"), $t("Una fila di trattini o di puntini fatti a mano diventa una linea precisa"))}
      {row('arrows', $t("Frecce"), $t("Una linea con la punta disegnata a mano diventa una freccia precisa: in un tratto o a pezzi, dritta o curva"))}
      {row('dot', $t("Puntino pieno"), $t("Girando più volte con la penna in un punto si crea un puntino pieno, grande quanto i giri"))}
      <p className="set-sub">{$t("Gesti con la penna")}</p>
      {row('scribble', $t("Scarabocchia per cancellare"), $t("Uno scarabocchio a zig-zag sopra la scrittura la cancella"))}
      {row('circleSelect', $t("Cerchia e tocca per selezionare"), $t("Fai un giro con la penna attorno a qualcosa, poi tocca il cerchio con il dito: diventa una selezione come col lazo"))}
      <p className="set-sub">{$t("Aggancia")}</p>
      {row('magnet', $t("Calamita sugli spigoli"), $t("Trascinando uno spigolo vicino a un altro, si attaccano"))}
      {row('horizon', $t("Orizzonte"), $t("Ruotando, la forma si ferma in orizzontale o in verticale e te lo segnala"))}
      <p className="set-sub">{$t("Mostra le misure")}</p>
      {row('measures', $t("Lati"), $t("Le lunghezze sulla forma che stai modificando"))}
      {row('angles', $t("Angoli"), $t("Le ampiezze sulla forma che stai modificando"))}
      {row('arcs', $t("Archi degli angoli"), $t("L’arco e l’ampiezza di ogni angolo"))}
    </Card>
  );
}
function ShapeToggle({ p, title, hint }: { p: ShapePref; title: string; hint: string }) {
  const [on, setOn] = useShapePref(p);
  return (
    <label className="opt">
      <span className="opt-l"><span>{title}</span><small>{hint}</small></span>
      <input type="checkbox" className="switch" checked={on} onChange={(e) => setOn(e.target.checked)} />
    </label>
  );
}

function QuickNoteCard() {
  const [d, setD] = useState<SheetDefaults>(getDefaultSheet());
  const [open, setOpen] = useState(false);
  return (
    <Card id="rapida" title={$t("Nota rapida")} hint={$t("Il foglio usato da + > Nota rapida. Vale su tutti i tuoi dispositivi.")}>
      <Opt label={`${PAGE_FORMATS.find((f) => f.id === d.format)?.label ?? d.format}${d.landscape && d.format !== 'infinite' ? ' orizzontale' : ''} · ${paperLabel(d.paper)}`}>
        <button className="btn" onClick={() => setOpen(!open)}>{open ? $t("Fatto") : $t("Cambia")}</button>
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
    <Card id="firma" title={$t("Firma")} hint={$t("Disegnala una volta: poi la metti su note e PDF dallo strumento Firma.")}>
      {edit ? <SignaturePad onDone={() => { setEdit(false); toast($t("Firma salvata")); }} /> : sig ? (
        <div className="sig-saved">
          <SignaturePreview sig={sig} />
          <div className="row">
            <button className="btn" onClick={() => setEdit(true)}>{$t("Cambia")}</button>
            <button className="btn" onClick={async () => (await confirmAsk($t("Eliminare la firma salvata?"))) && setSignature(null)}>{$t("Elimina")}</button>
          </div>
        </div>
      ) : <button className="btn" onClick={() => setEdit(true)}>{$t("Disegna la tua firma")}</button>}
    </Card>
  );
}

// ---- I tuoi dati ----

function FileBackup() {
  const [msg, setMsg] = useState('');
  const [withFiles, setWithFiles] = useState(true);
  const exportAll = async () => {
    setMsg($t("Preparo il file…"));
    try {
      // Notes of the secure folder never go into backup files.
      const { exportBackupFile } = await import('../backup');
      const { blob, name } = await exportBackupFile(withFiles);
      // On Android a download link saved nothing (the app has no downloads): the file is written in Documenti.
      const { saveBigFile } = await import('../exporter');
      const where = await saveBigFile(blob, name);
      setMsg(where ? $t("Backup salvato in {0}: {1}", [where, name]) : '');
    } catch (e) { setMsg($t("Errore: ") + (e instanceof Error ? e.message : String(e))); }
  };
  const importAll = async (f: File) => {
    try {
      const { importBackupFile } = await import('../backup');
      const r = await importBackupFile(f);
      setMsg(r.files ? $t("{0|Importata|Importate} {0} {0|nota|note} e {1} file (audio, PDF, immagini).", [r.notes, r.files]) : $t("{0|Importata|Importate} {0} {0|nota|note}.", [r.notes]));
    } catch {
      setMsg($t("File non valido."));
    }
  };
  return (
    <Card id="file" title={$t("Tutte le note in un file")} hint={$t("Per conservarle a parte o spostarle, con cartelle e tag. Le note della cartella sicura non vengono incluse.")}>
      <label className="row"><input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} /> {$t("Con registrazioni, PDF e immagini (file .zip più grande)")}</label>
      <div className="row">
        <button className="btn" onClick={exportAll}>{$t("Esporta")}</button>
        <label className="btn">{$t("Importa")}<input type="file" accept="application/json,application/zip,.json,.zip" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importAll(f); }} /></label>
      </div>
      {msg && <p className="set-msg">{msg}</p>}
    </Card>
  );
}

/** 1.9.09: the files left by notes deleted for good before the app removed them by itself. */
function FreeSpace() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const size = (b: number) => (b >= 1e6 ? $t("{0} MB", [(b / 1e6).toLocaleString(locale(), { maximumFractionDigits: 1 })]) : $t("{0} KB", [Math.max(1, Math.round(b / 1e3))]));
  const run = async () => {
    setBusy(true); setMsg('');
    try {
      const { rec } = await import('../recorder');
      if (rec.state !== 'idle') { setMsg($t("Prima ferma la registrazione in corso.")); return; }
      const { leftovers } = await import('../db');
      const l = await leftovers();
      // The same words whether or not a secure folder exists: this page must not tell.
      if (!l) { setMsg($t("Ora non si può sapere con certezza quali file servono ancora, quindi non è stato tolto niente.")); return; }
      if (!l.files) { await leftovers(true); setMsg($t("Non c’è niente da togliere: tutti i file servono a qualche nota.")); return; }
      if (!(await confirmAsk($t("Togliere {0} {0|file rimasto|file rimasti} ({1})? Nessuna nota li usa più, nemmeno nel cestino. Non si può annullare.", [l.files, size(l.bytes)]), { ok: $t("Togli") }))) return;
      const d = await leftovers(true);
      setMsg(d ? $t("{0|Tolto|Tolti} {0} file: {1} liberi in più.", [d.files, size(d.bytes)]) : $t("Non è stato tolto niente."));
    } catch (e) { setMsg($t("Errore: ") + (e instanceof Error ? e.message : String(e))); } finally { setBusy(false); }
  };
  return (
    <Card id="spazio" title={$t("Spazio sul dispositivo")} hint={$t("Toglie PDF, immagini e registrazioni rimasti da note eliminate per sempre. Le note, il cestino e la cronologia non si toccano. Prima ti dice quanto spazio si libera.")}>
      <button className="btn" disabled={busy} onClick={run}>{$t("Libera spazio")}</button>
      {msg && <p className="set-msg">{msg}</p>}
    </Card>
  );
}

function SecuritySection({ go }: { go: (v: View) => void }) {
  const { config: secureCfg } = useSecure();
  const [pinOn, setPinOn] = useState(hasPin());
  const newPin = async () => {
    const a = await ask($t("Nuovo PIN (da 4 a 8 cifre)"), '', { secret: true, numeric: true });
    if (!a) return;
    if (!/^\d{4,8}$/.test(a)) return void notify($t("Il PIN deve avere da 4 a 8 cifre."));
    if ((await ask($t("Ripeti il PIN"), '', { secret: true, numeric: true })) !== a) return void notify($t("I due PIN non coincidono."));
    await setPin(a);
    setPinOn(true);
    toast($t("PIN impostato"));
  };
  return (
    <>
      {/* Once configured, the secure folder leaves no trace here unless it was made visible. */}
      {(!secureCfg || secureCfg.access.visible) && (
        <Card id="cartella" title={$t("Cartella sicura")} hint={secureCfg ? $t("Note private protette da codice.") : $t("Note private, nascoste da elenco e ricerca, protette da PIN, password o sequenza. Dopo la configurazione questa voce sparisce da qui, se non scegli di mostrarla.")}>
          <button className="btn" onClick={() => go({ name: 'secure' })}>{secureCfg ? $t("Apri") : $t("Configura")}</button>
        </Card>
      )}
      <Card id="pin" title={$t("Blocco dell’app")} hint={$t("Facoltativo, solo su questo dispositivo: l’app chiede il PIN all’avvio e dopo un minuto fuori dall’app.")}>
        {pinOn ? (
          <div className="row"><button className="btn" onClick={newPin}>{$t("Cambia PIN")}</button><button className="btn" onClick={async () => { await setPin(null); setPinOn(false); toast($t("PIN rimosso")); }}>{$t("Rimuovi PIN")}</button></div>
        ) : (
          <button className="btn" onClick={newPin}>{$t("Imposta un PIN")}</button>
        )}
      </Card>
      <More label={$t("Zona pericolosa")}><ResetSecure /></More>
    </>
  );
}

const STATE_LABEL = { off: '', syncing: $t("Sincronizzazione in corso…"), ok: $t("Sincronizzato"), offline: $t("Offline: sincronizzo appena torna la rete"), error: $t("Errore di sincronizzazione") };

/** For friends using the app: their own free Supabase project, so their notes are separate and take no space on yours. */
function ServerSetup() {
  const cur = getCustomServer();
  const [url, setUrl] = useState(cur?.url ?? '');
  const [key, setKey] = useState(cur?.key ?? '');
  const [msg, setMsg] = useState('');
  const apply = async (s: { url: string; key: string } | null) => {
    if (s) {
      const u = s.url.trim().replace(/\/+$/, ''), k = s.key.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u)) { setMsg($t("L’indirizzo deve essere come https://xxxx.supabase.co")); return; }
      if (!/^(sb_publishable_|eyJ)/.test(k)) { setMsg($t("Serve la chiave “publishable” (inizia con sb_publishable_), non quella segreta.")); return; }
      if (!(await confirmAsk($t("Usare questo server? L’app si riavvia. Dopo l’accesso, le note già su questo dispositivo vengono caricate lì."), { ok: $t("Usa") }))) return;
      setCustomServer({ url: u, key: k });
    } else {
      if (!(await confirmAsk($t("Tornare al server dell’app? L’app si riavvia."), { ok: $t("Torna") }))) return;
      setCustomServer(null);
    }
    location.reload();
  };
  return (
    <div className="opts">
      <p className="set-hint">{usingCustomServer ? $t("Ora usi il tuo server: {0}", [SUPABASE_URL.replace('https://', '')]) : $t("Ora usi il server dell’app.")} {$t("Per chi prende in prestito l’app: con un proprio progetto Supabase gratuito le sue note restano separate e non occupano spazio sul tuo.")}</p>
      <ol className="set-steps">
        <li>{$t("Su supabase.com crea un account e un nuovo progetto (gratis).")}</li>
        <li>{$tx("Nel progetto apri {0}, incolla lo script qui sotto e premi {1}.", [<b key="a">SQL Editor</b>, <b key="b">Run</b>])}</li>
        <li>{$tx("In {0} copia l’indirizzo del progetto e la chiave {1}, e incollali qui.", [<b key="a">Project Settings → API</b>, <b key="b">publishable</b>])}</li>
      </ol>
      <button className="btn" onClick={async () => { const { default: sql } = await import('../../supabase/schema.sql?raw'); try { await navigator.clipboard.writeText(sql); setMsg($t("Script copiato: incollalo nello SQL Editor di Supabase.")); } catch { setMsg(sql); } }}>{$t("Copia lo script di configurazione")}</button>
      <TextIn className="search" placeholder="https://xxxx.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} aria-label={$t("Indirizzo del server")} />
      <TextIn className="search" placeholder="sb_publishable_…" value={key} onChange={(e) => setKey(e.target.value)} aria-label={$t("Chiave publishable")} />
      <div className="row">
        <button className="btn primary" disabled={!url || !key} onClick={() => void apply({ url, key })}>{$t("Usa questo server")}</button>
        {usingCustomServer && <button className="btn" onClick={() => void apply(null)}>{$t("Torna al server dell’app")}</button>}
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
      <Card id="account" title={$t("Sincronizzazione")}>
        <p className="small">{$t("Accesso come")} <b>{email}</b></p>
        <p className="muted small">{STATE_LABEL[state]}{state === 'error' && lastError ? `: ${translate(lastError)}` : ''}</p>
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => run(syncNow)}>{$t("Sincronizza ora")}</button>
          <button className="btn" disabled={busy} onClick={async () => (await confirmAsk($t("Uscire dall’account? Le note restano su questo dispositivo."), { ok: $t("Esci") })) && run(signOut)}>{$t("Esci")}</button>
        </div>
      </Card>
    );
  }

  return (
    <Card id="account" title={$t("Accedi")} hint={$t("Con lo stesso account su telefono, tablet e computer hai le stesse note ovunque. Le note già presenti qui vengono caricate.")}>
      <form className="login" onSubmit={(e) => { e.preventDefault(); run(() => signIn(mail, pw)); }}>
        <TextIn type="email" autoComplete="email" placeholder={$t("Email")} value={mail} onChange={(e) => setMail(e.target.value)} required />
        <PasswordField autoComplete="current-password" placeholder={$t("Password (almeno 6 caratteri)")} value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} />
        <div className="row">
          <button className="btn primary" disabled={busy} type="submit">{$t("Accedi")}</button>
          <button className="btn" disabled={busy} type="button" onClick={() => run(async () => {
            if (!mail || pw.length < 6) throw new Error($t("Inserisci email e una password di almeno 6 caratteri."));
            const ok = await signUp(mail, pw);
            if (!ok) setMsg($t("Account creato. Conferma l'indirizzo dal link che ti è arrivato via email, poi torna qui e tocca Accedi.") + ' ' + $t("Se il link apre una pagina che non si carica, va bene lo stesso: l’account è già confermato."));
          })}>{$t("Crea account")}</button>
        </div>
      </form>
      {msg && <p className="set-msg">{msg}</p>}
      <More label={$t("Sincronizza con un tuo spazio online (avanzato)")}><ServerSetup /></More>
    </Card>
  );
}

function translate(m: string) {
  if (/invalid login/i.test(m)) return $t("Email o password errati.");
  if (/email not confirmed/i.test(m)) return $t("Devi prima confermare l'email dal link che ti è arrivato.");
  if (/already registered/i.test(m)) return $t("Esiste già un account con questa email: usa Accedi.");
  if (/signups not allowed|signup.*disabled/i.test(m)) return $t("La creazione di nuovi account è disattivata.");
  if (/failed to fetch|network/i.test(m)) return $t("Nessuna connessione.");
  if (/relation .*notes.* does not exist|could not find the table/i.test(m)) return $t("Il database non è ancora configurato (manca la tabella delle note).");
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
    setMsg($t("Cartella sicura reimpostata. Puoi configurarne una nuova."));
  };
  return (
    <section className="set-card">
      <h2>{$t("Reimposta la cartella sicura")}</h2>
      {!open ? (
        <button className="btn danger" onClick={() => { setOpen(true); setMsg(''); }}>{$t("Reimposta cartella sicura")}</button>
      ) : (
        <div className="reset-box">
          <p className="small"><b>{$t("Attenzione:")}</b> {$t("se esiste una cartella sicura, tutte le sue note (cifrate e non) vengono eliminate definitivamente da questo dispositivo e dal server di sincronizzazione, e il suo codice viene cancellato. Le altre note non vengono toccate. Gli altri dispositivi le eliminano alla prossima sincronizzazione. Eventuali file di backup salvati da te fuori dall'app non contengono le note della cartella sicura.")}</p>
          <p className="small">{$t("Per confermare scrivi")} <b>{$t("ELIMINA")}</b>:</p>
          <TextIn className="secret-pw" value={word} onChange={(e) => setWord(e.target.value)} placeholder={$t("ELIMINA")} />
          <div className="row">
            <button className="btn danger" disabled={word.trim().toLocaleUpperCase(locale()) !== $t('ELIMINA').toLocaleUpperCase(locale())} onClick={run}>{$t("Elimina tutto e reimposta")}</button>
            <button className="btn" onClick={() => { setOpen(false); setWord(''); }}>{$t("Annulla")}</button>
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
  const row = (key: 'two' | 'three' | 'double', label: string, how: string) => (
    <label className="opt">
      <span className="opt-l"><span>{label}</span><small>{how}</small></span>
      <select className="select" value={g[key]} onChange={(e) => upd({ [key]: e.target.value as GestureAction })}>
        {GESTURE_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
    </label>
  );
  return (
    <Card id="gesti" title={$t("Gesti con le dita")} hint={$t("Un tocco rapido con le dita, senza trascinare. Valgono solo su questo dispositivo.")}>
      {row('two', $t("Tocco con due dita"), $t("Appoggia due dita e alzale subito"))}
      {row('three', $t("Tocco con tre dita"), $t("Appoggia tre dita e alzale subito"))}
      {row('double', $t("Doppio tocco con un dito"), $t("Due tocchi veloci nello stesso punto"))}
      <p className="set-hint">{$t("Il doppio tocco funziona quando il dito non disegna (cioè quando usi la penna).")}</p>
      <label className="opt">
        <span className="opt-l"><span>{$t("Scorrimento libero")}</span><small>{$t("La pagina si può spostare oltre i bordi. Si accende e si spegne anche nel pannello dello zoom (la percentuale nella barra).")}</small></span>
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
    <Card id="autobackup" title={$t("Backup automatico")} hint={$t("Una copia di tutte le note salvata sul dispositivo.")}>
      {!backupSupported() ? <p className="muted small">{$t("Disponibile nelle app Android e Windows.")}</p> : (
        <>
          <label className="opt"><span className="opt-l"><span>{$t("Backup automatico attivo")}</span></span>
            <input type="checkbox" className="switch" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} /></label>
          {p.on && <>
            <div className="seg"><button className={p.every === 'day' ? 'on' : ''} onClick={() => upd({ every: 'day' })}>{$t("Ogni giorno")}</button><button className={p.every === 'week' ? 'on' : ''} onClick={() => upd({ every: 'week' })}>{$t("Ogni settimana")}</button></div>
            <label className="opt"><span className="opt-l"><span>{$t("Copie da tenere")}</span></span><input className="num" type="number" min={1} max={60} value={p.keep} onChange={(e) => upd({ keep: Math.max(1, Number(e.target.value)) })} /></label>
          </>}
          <p className="muted small">{p.last ? $t("Ultimo backup: {0}{1}", [new Date(p.last).toLocaleString(locale()), p.where ? $t(' · in {0}', [p.where]) : '']) : $t("Nessun backup ancora.")} {$t("Le note della cartella sicura non vengono incluse.")}</p>
          <button className="btn" onClick={async () => { try { const w = await backupNow(); setP(getBackupPrefs()); setMsg($t("Backup salvato in ") + w); } catch (e) { setMsg($t("Errore: ") + (e instanceof Error ? e.message : String(e))); } }}>{$t("Fai un backup adesso")}</button>
          {msg && <p className="set-msg">{msg}</p>}
        </>
      )}
    </Card>
  );
}
