import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Check, FileText, PenLine, RectangleHorizontal, RectangleVertical, SlidersHorizontal } from 'lucide-react';
import { TEMPLATES } from '../templates';
import { createAgenda } from '../agenda';
import { newNote, type Note } from '../db';
import { PAGE_FORMATS, PAPER_PRESETS, getDefaultSheet, isTemplate, pageSize, paperLabel, paperStyle, setDefaultSheet, type PageFormat, type PaperSpec } from '../paper';
import PaperEditor from './PaperEditor';
import { $t, decSep } from '../i18n';
import { useBackClose } from '../backkey';

const MAIN_FORMATS: PageFormat[] = ['A4', 'A5', 'A3', 'infinite', 'letter', 'slide169'];
const MORE_FORMATS: PageFormat[] = ['A6', 'B5', 'B4', 'square', 'slide43', 'legal', 'executive', 'tabloid', 'custom'];
const same = (a: PaperSpec, b: PaperSpec) => JSON.stringify(a) === JSON.stringify(b);
const fmtMm = (v: number) => String(Math.round(v * 10) / 10).replace('.', decSep());

/**
 * One screen for every new note. "A mano": a live preview, page formats drawn to scale, sheets and page
 * models shown as real pictures, and the year planner. "Testo": an empty text note or a ready-made one.
 * Fine details (spacing, colours) stay one tap away.
 */
export default function NewSheet({ onClose, onCreate, onCreateNote }: {
  onClose: () => void;
  onCreate: (paper: PaperSpec, format: PageFormat, landscape: boolean, custom?: { w: number; h: number }) => void;
  onCreateNote: (n: Note) => void;
}) {
  useBackClose(onClose);
  const [tab, setTab] = useState<'ink' | 'text'>('ink');
  const thisYear = new Date().getFullYear() + (new Date().getMonth() > 8 ? 1 : 0);
  const [agenda, setAgenda] = useState<number | null>(null);
  const d = getDefaultSheet();
  const [paper, setPaper] = useState<PaperSpec>(d.paper);
  const [format, setFormat] = useState<PageFormat>(d.format);
  const [landscape, setLandscape] = useState(d.landscape);
  const [custom, setCustom] = useState(d.custom ?? { w: 210, h: 297 });
  const [details, setDetails] = useState(false);
  const [remember, setRemember] = useState(false);
  const [moreFmt, setMoreFmt] = useState(MORE_FORMATS.includes(d.format));

  const size = pageSize(format, landscape, custom);
  const infinite = format === 'infinite';
  // Live preview: 240 px on tablets and computers, smaller and always visible on phones (the infinite page shows its top part).
  const pv = useMemo(() => {
    const h = infinite ? size.w * 1.1 : size.h;
    const box = innerWidth < 761 ? 130 : 240;
    const k = Math.min((box * 1.6) / size.w, box / h, 240 / size.w);
    return { w: size.w * k, h: h * k, k };
  }, [size.w, size.h, infinite]);

  const sheets = PAPER_PRESETS.filter((p) => !isTemplate(p.spec.kind));
  const templates = PAPER_PRESETS.filter((p) => isTemplate(p.spec.kind));
  // A whole page in small: page models need room to be read, plain sheets less.
  const thumb = (spec: PaperSpec, tall = 64) => {
    const k = tall / size.h || 0.08;
    const w = Math.min(tall * 1.5, Math.max(tall * 0.6, size.w * k));
    const kk = Math.min(w / size.w, tall / size.h);
    return { width: size.w * kk, height: size.h * kk, ...paperStyle(spec, spec.kind === 'millimeter' ? 0.9 : Math.max(0.12, kk), { w: size.w, h: size.h }) };
  };
  const pick = (spec: PaperSpec) => { setPaper(spec); setAgenda(null); };
  const fmtLabel = PAGE_FORMATS.find((f) => f.id === format)?.label ?? '';
  const create = () => {
    if (agenda) { onCreateNote(createAgenda(agenda)); return; }
    const c = format === 'custom' ? custom : undefined;
    if (remember) setDefaultSheet({ paper, format, landscape, custom: c });
    onCreate(paper, format, landscape, c);
  };

  return (
    <div className="newsheet" role="dialog" aria-modal="true" aria-label={$t("Nuova nota")}>
      <header className="bar">
        <button className="icon" onClick={onClose} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
        <h1>{$t("Nuova nota")}</h1>
        {tab === 'ink' && <button className="btn primary ns-create-top" onClick={create}>{$t("Crea nota")}</button>}
      </header>
      <div className="ns-tabs seg" role="tablist">
        <button role="tab" aria-selected={tab === 'ink'} className={tab === 'ink' ? 'on' : ''} onClick={() => setTab('ink')}><PenLine size={17} /> {$t("A mano")}</button>
        <button role="tab" aria-selected={tab === 'text'} className={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}><FileText size={17} /> {$t("Testo")}</button>
      </div>

      {tab === 'text' ? (
        <div className="ns-body ns-text">
          <div className="ns-list">
            <button onClick={() => onCreateNote(newNote('text'))}><FileText size={22} /><span><b>{$t("Nota vuota")}</b><small>{$t("Testo, tabelle, codice e link")}</small></span></button>
            {TEMPLATES.map((t) => <button key={t.id} onClick={() => onCreateNote(t.make())}><t.icon size={22} /><span><b>{t.label}</b></span></button>)}
          </div>
        </div>
      ) : (
      <div className="ns-body">
        <div className="ns-preview">
          {agenda ? (
            <div className="ns-agenda-pv"><CalendarDays size={40} /><b>{$t("Agenda {0}", [agenda])}</b><small>{$t("Anno, mesi e settimane collegati")}</small></div>
          ) : <div className={infinite ? 'ns-page infinite' : 'ns-page'} style={{ width: pv.w, height: pv.h, ...paperStyle(paper, pv.k, { w: size.w, h: size.h }) }} />}
          {!agenda && <p className="ns-caption"><b>{fmtLabel}</b>{!infinite && <> · {landscape ? $t("Orizzontale") : $t("Verticale")}</>} · {paperLabel(paper)}</p>}
        </div>

        {!agenda && <section className="ns-sec">
          <h2>{$t("Formato pagina")}</h2>
          <div className="ns-formats">
            {(moreFmt ? [...MAIN_FORMATS, ...MORE_FORMATS] : MAIN_FORMATS).map((id) => {
              const f = PAGE_FORMATS.find((x) => x.id === id)!;
              const base = id === 'custom' ? custom : f;
              const k = 56 / 432;
              const [w, h] = landscape && id !== 'infinite' ? [base.h, base.w] : [base.w, base.h];
              return (
                <button key={id} className={format === id ? 'ns-fmt on' : 'ns-fmt'} aria-pressed={format === id}
                  onClick={() => { setFormat(id); if (id === 'slide169' || id === 'slide43') setLandscape(false); }}>
                  <span className="ns-fmt-box"><span className={id === 'infinite' ? 'ns-shape infinite' : 'ns-shape'} style={{ width: Math.max(12, w * k), height: id === 'infinite' ? 56 : Math.max(12, h * k) }} /></span>
                  <span className="ns-fmt-name">{f.label}</span>
                  {id !== 'infinite' && id !== 'custom' && <small dir="ltr">{fmtMm(f.w)}×{fmtMm(f.h)}</small>}
                </button>
              );
            })}
          </div>
          <button className={moreFmt ? 'set-sub theme-more-btn ns-more open' : 'set-sub theme-more-btn ns-more'} aria-expanded={moreFmt} onClick={() => setMoreFmt(!moreFmt)}>
            {moreFmt ? $t("Meno formati") : $t("Altri formati")}
          </button>
          {format === 'custom' && (
            <div className="ink-row">
              <NumField min={50} max={1000} value={custom.w} fallback={210} label={$t("Larghezza in mm")} onValue={(w) => setCustom((c) => ({ ...c, w }))} />
              <span>×</span>
              <NumField min={50} max={2000} value={custom.h} fallback={297} label={$t("Altezza in mm")} onValue={(h) => setCustom((c) => ({ ...c, h }))} />
              <span>mm</span>
            </div>
          )}
          {!infinite && format !== 'slide169' && format !== 'slide43' && format !== 'square' && (
            <div className="seg ns-orient">
              <button className={!landscape ? 'on' : ''} onClick={() => setLandscape(false)}><RectangleVertical size={18} /> {$t("Verticale")}</button>
              <button className={landscape ? 'on' : ''} onClick={() => setLandscape(true)}><RectangleHorizontal size={18} /> {$t("Orizzontale")}</button>
            </div>
          )}
          <p className="muted small">{infinite ? $t("La pagina infinita non ha bordi: si allarga da sola in ogni direzione mentre scrivi.") : $t("Quando scrivi nell'ultimo quarto dell'ultima pagina, ne viene aggiunta una nuova sotto.")}</p>
        </section>}

        <section className="ns-sec">
          <h2>{$t("Foglio")}</h2>
          <div className="ns-papers">
            {sheets.map((p) => (
              <button key={p.label} className={!agenda && same(p.spec, paper) ? 'ns-paper on' : 'ns-paper'} aria-pressed={!agenda && same(p.spec, paper)} onClick={() => pick(p.spec)}>
                <span className="ns-thumb" style={thumb(p.spec)}>{!agenda && same(p.spec, paper) && <Check size={16} className="ns-tick" />}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <h2>{$t("Modelli di pagina")}</h2>
          <div className="ns-papers ns-models">
            {templates.map((p) => (
              <button key={p.label} className={!agenda && same(p.spec, paper) ? 'ns-paper on' : 'ns-paper'} aria-pressed={!agenda && same(p.spec, paper)} onClick={() => pick(p.spec)}>
                <span className="ns-thumb" style={thumb(p.spec, 124)}>{!agenda && same(p.spec, paper) && <Check size={16} className="ns-tick" />}</span>
                <span>{p.label}</span>
              </button>
            ))}
            <button className={agenda ? 'ns-paper on' : 'ns-paper'} aria-pressed={!!agenda} onClick={() => setAgenda(agenda ?? thisYear)}>
              <span className="ns-thumb ns-agenda-thumb"><CalendarDays size={34} />{agenda && <Check size={16} className="ns-tick" />}</span>
              <span>{$t("Agenda dell’anno")}</span>
            </button>
          </div>
          {agenda && (
            <label className="mp-opt ns-year"><span>{$t("Anno")}</span>
              <NumField min={1901} max={2199} value={agenda} fallback={new Date().getFullYear()} label={$t("Anno")} plain onValue={setAgenda} /></label>
          )}
          {!agenda && <button className={details ? 'set-sub theme-more-btn ns-more open' : 'set-sub theme-more-btn ns-more'} aria-expanded={details} onClick={() => setDetails(!details)}>
            <SlidersHorizontal size={16} /> {$t("Personalizza righe, quadretti e colori")}
          </button>}
          {details && !agenda && <div className="ns-details"><PaperEditor value={paper} onChange={pick} compact /></div>}
        </section>

        {!agenda && <label className="opt ns-remember">
          <span className="opt-l"><span>{$t("Usa anche per la Nota rapida")}</span><small>{$t("La Nota rapida userà questo formato e questo foglio")}</small></span>
          <input type="checkbox" className="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        </label>}
      </div>
      )}
      {tab === 'ink' && <div className="ns-foot"><button className="btn primary" onClick={create}>{$t("Crea nota")}</button></div>}
    </div>
  );
}

/** A number box that can be typed in freely: the value is checked (and kept within limits) only when you leave it or press Invio. */
function NumField({ value, min, max, fallback, label, plain, onValue }: { value: number; min: number; max: number; fallback: number; label: string; plain?: boolean; onValue: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const v = parseFloat(text.replace(',', '.')); const ok = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback; setText(String(ok)); if (ok !== value) onValue(ok); };
  return <input className={plain ? undefined : 'num'} type="number" inputMode="numeric" min={min} max={max} value={text} aria-label={label}
    onChange={(e) => { setText(e.target.value); const v = parseFloat(e.target.value); if (Number.isFinite(v) && v >= min && v <= max) onValue(v); }}
    onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />;
}
