import { useMemo, useState } from 'react';
import { BookOpen, Check, Hand, PenLine, Search } from 'lucide-react';
import { LANGS, currentLang, deviceLang, hasPack, setLangPref } from '../i18n';
import { setTools, starterCases, type Use } from '../ink';
import { PAPER_PRESETS, getDefaultSheet, paperStyle, setDefaultSheet, type PageFormat } from '../paper';
import { $t } from '../i18n';
import { setHand, type Hand as WhichHand } from '../hand';

/**
 * First launch, before the tour: language (the app restarts in it), how you write, what you will
 * mostly do (it fills the pen case) and the sheet of the quick note. Skippable; all changeable later.
 */
type Stage = 'lang' | 'write' | 'hand' | 'case' | 'sheet' | 'guide';
const STAGES: Stage[] = ['lang', 'write', 'hand', 'case', 'sheet', 'guide'];
const stage = (): Stage => { try { return (localStorage.getItem('onboardStage') as Stage) || 'lang'; } catch { return 'lang'; } };
const setStage = (s: Stage) => { try { localStorage.setItem('onboardStage', s); } catch { /* ignore */ } };

/** A fresh install: no language chosen yet and no tour seen. */
export function needsOnboarding() {
  try { return !localStorage.getItem('onboarded') && !localStorage.getItem('tourList'); } catch { return false; }
}

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const [s, setS] = useState<Stage>(stage);
  const go = (n: Stage) => { setStage(n); setS(n); };
  /** `guide`: open the start guide now (otherwise it waits at the top of the list and the tour of the list starts). */
  const finish = (guide = false) => {
    try { localStorage.setItem('onboarded', '1'); localStorage.removeItem('onboardStage'); } catch { /* ignore */ }
    // The very first launch: the start guide ("Guida di Note"), a notebook with a page for each function (1.9.03).
    void import('../welcome').then(async (m) => { await m.makeWelcomeNote(); if (guide) await m.openGuide(true); }).catch(() => {});
    onDone();
    if (!guide) setTimeout(() => dispatchEvent(new Event('tour-list')), 500);
  };
  const idx = STAGES.indexOf(s);

  return (
    <div className="onboard" role="dialog" aria-modal="true">
      <div className="ob-card">
        <div className="ob-dots" aria-hidden>{STAGES.map((x, i) => <span key={x} className={i <= idx ? 'on' : ''} />)}</div>
        {s === 'lang' && <LangStep onNext={() => go('write')} />}
        {s === 'write' && <WriteStep onNext={() => go('hand')} />}
        {s === 'hand' && <HandStep onNext={() => go('case')} />}
        {s === 'case' && <CaseStep onNext={() => go('sheet')} />}
        {s === 'sheet' && <SheetStep onNext={() => go('guide')} />}
        {s === 'guide' && <GuideStep onOpen={() => finish(true)} onLater={() => finish(false)} />}
        {s !== 'lang' && s !== 'guide' && <button className="text-btn ob-skip" onClick={() => finish()}>{$t("Salta")}</button>}
      </div>
    </div>
  );
}

function LangStep({ onNext }: { onNext: () => void }) {
  const dev = deviceLang();
  const [pick, setPick] = useState(currentLang() || dev);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    const all = LANGS.filter((l) => hasPack(l.code) && (!n || `${l.name} ${l.it} ${l.code}`.toLowerCase().includes(n)));
    return [...all.filter((l) => l.code === dev), ...all.filter((l) => l.code !== dev)];
  }, [q, dev]);
  const next = () => {
    const pref = pick === dev ? 'auto' : pick;
    setStage('write');
    if (pick === currentLang()) { try { localStorage.setItem('lang', pref); } catch { /* ignore */ } onNext(); }
    else setLangPref(pref); // restarts the app in the chosen language, at the next step
  };
  return (
    <>
      <h2>{$t("Scegli la lingua")}</h2>
      <label className="ob-search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={$t("Cerca")} aria-label={$t("Cerca")} /></label>
      <div className="ob-langs" role="listbox">
        {list.map((l) => (
          <button key={l.code} role="option" aria-selected={pick === l.code} className={pick === l.code ? 'on' : ''} onClick={() => setPick(l.code)} lang={l.code} dir={l.rtl ? 'rtl' : 'ltr'}>
            <span>{l.name}</span>{pick === l.code && <Check size={16} />}
          </button>
        ))}
      </div>
      <button className="btn primary ob-next" onClick={next}>{$t("Avanti")}</button>
    </>
  );
}

// Every step works the same way (1.9.03): a choice is marked with a tick, "Avanti" goes on.
function WriteStep({ onNext }: { onNext: () => void }) {
  const [draws, setDraws] = useState(false);
  const next = () => {
    setTools({ fingerDraws: draws });
    try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
    onNext();
  };
  return (
    <>
      <h2>{$t("Come scrivi su questo dispositivo?")}</h2>
      <div className="ob-choices">
        <button className={!draws ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={!draws} onClick={() => setDraws(false)}><b>{!draws ? <Check size={18} /> : <PenLine size={18} />} {$t("Con la penna")}</b><span>{$t("Il dito scorre la pagina, il palmo non lascia segni")}</span></button>
        <button className={draws ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={draws} onClick={() => setDraws(true)}><b>{draws ? <Check size={18} /> : <Hand size={18} />} {$t("Con il dito")}</b><span>{$t("Il dito scrive; per scorrere usa due dita")}</span></button>
      </div>
      <p className="muted small">{$t("Puoi cambiarlo quando vuoi da Altro (⋯) → Penna/dito, nella barra strumenti della nota.")}</p>
      <button className="btn primary ob-next" onClick={next}>{$t("Avanti")}</button>
    </>
  );
}

function HandStep({ onNext }: { onNext: () => void }) {
  const [h, setH] = useState<WhichHand>('right');
  return (
    <>
      <h2>{$t("Con quale mano scrivi?")}</h2>
      <div className="ob-choices">
        <button className={h === 'right' ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={h === 'right'} onClick={() => setH('right')}><b>{h === 'right' && <Check size={18} />} {$t("Destra")}</b><span>{$t("Portapenne e menu a sinistra, dove arriva la mano libera")}</span></button>
        <button className={h === 'left' ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={h === 'left'} onClick={() => setH('left')}><b>{h === 'left' && <Check size={18} />} {$t("Sinistra")}</b><span>{$t("Portapenne e menu a destra, così la mano che scrive non li copre")}</span></button>
      </div>
      <p className="muted small">{$t("Si cambia quando vuoi in Impostazioni → Scrivere a mano.")}</p>
      <button className="btn primary ob-next" onClick={() => { setHand(h); onNext(); }}>{$t("Avanti")}</button>
    </>
  );
}

function CaseStep({ onNext }: { onNext: () => void }) {
  const uses: { id: Use; title: string; text: string }[] = [
    { id: 'notes', title: $t("Appunti e studio"), text: $t("Penne di più colori, matita, evidenziatore") },
    { id: 'pdf', title: $t("Annotare PDF e presentazioni"), text: $t("Pennarelli, evidenziatori, nastro per nascondere le risposte") },
    { id: 'draw', title: $t("Disegnare"), text: $t("Matita, pennello, calligrafica, pennarelli") },
  ];
  const [sel, setSel] = useState<Use[]>(['notes']);
  const toggle = (u: Use) => setSel(sel.includes(u) ? sel.filter((x) => x !== u) : [...sel, u]);
  const next = () => {
    const cases = starterCases(sel.length ? sel : ['notes']);
    setTools({ cases, caseId: cases[0].id, toolId: cases[0].tools[0].id, prevToolId: null });
    onNext();
  };
  return (
    <>
      <h2>{$t("Cosa farai soprattutto?")}</h2>
      <p className="muted small">{$t("Preparo un portapenne per ogni scelta. Puoi sceglierne più di una.")}</p>
      <div className="ob-choices">
        {uses.map((u) => (
          <button key={u.id} className={sel.includes(u.id) ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={sel.includes(u.id)} onClick={() => toggle(u.id)}>
            <b>{sel.includes(u.id) && <Check size={16} />} {u.title}</b><span>{u.text}</span>
          </button>
        ))}
      </div>
      <button className="btn primary ob-next" onClick={next}>{$t("Avanti")}</button>
    </>
  );
}

function SheetStep({ onNext }: { onNext: () => void }) {
  const d = getDefaultSheet();
  const choices = PAPER_PRESETS.filter((p) => ['Quadretti 5 mm', 'Righe 8 mm con margine', 'Puntini 5 mm', 'Bianco'].map((k) => $t(k)).includes(p.label));
  const [paper, setPaper] = useState(choices.find((c) => JSON.stringify(c.spec) === JSON.stringify(d.paper))?.spec ?? choices[0]?.spec ?? d.paper);
  const [format, setFormat] = useState<PageFormat>(d.format === 'infinite' ? 'infinite' : 'A4');
  const next = () => { setDefaultSheet({ paper, format, landscape: false }); onNext(); };
  return (
    <>
      <h2>{$t("Il foglio della Nota rapida")}</h2>
      <p className="muted small">{$t("La Nota rapida (pulsante +) si apre subito con questo foglio. Per le altre note scegli ogni volta.")}</p>
      <div className="ob-papers">
        {choices.map((c) => (
          <button key={c.label} className={JSON.stringify(c.spec) === JSON.stringify(paper) ? 'ns-paper on' : 'ns-paper'} onClick={() => setPaper(c.spec)}>
            <span className="ns-thumb" style={{ width: 54, height: 76, ...paperStyle(c.spec, 0.12) }} />
            <span>{c.label}</span>
          </button>
        ))}
      </div>
      <div className="seg ob-format">
        <button className={format === 'A4' ? 'on' : ''} onClick={() => setFormat('A4')}>{$t("Pagine A4")}</button>
        <button className={format === 'infinite' ? 'on' : ''} onClick={() => setFormat('infinite')}>{$t("Pagina infinita")}</button>
      </div>
      <button className="btn primary ob-next" onClick={next}>{$t("Avanti")}</button>
    </>
  );
}

/** Last step: the start guide is ready; open it now or find it later at the top of the list. */
function GuideStep({ onOpen, onLater }: { onOpen: () => void; onLater: () => void }) {
  return (
    <>
      <BookOpen size={40} strokeWidth={1.6} style={{ color: 'var(--accent)', alignSelf: 'center' }} aria-hidden />
      <h2>{$t("La tua guida è pronta")}</h2>
      <p className="muted small">{$t("Un quaderno con una pagina per ogni funzione, da sfogliare e da provare: ogni pagina ha un riquadro «Prova qui». Resta in cima alla schermata iniziale finché vuoi.")}</p>
      <button className="btn primary ob-next" onClick={onOpen}>{$t("Apri la guida")}</button>
      <button className="btn ob-later" onClick={onLater}>{$t("Più tardi")}</button>
    </>
  );
}
