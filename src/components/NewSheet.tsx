import { useMemo, useState } from 'react';
import { ArrowLeft, Check, RectangleHorizontal, RectangleVertical, SlidersHorizontal } from 'lucide-react';
import { PAGE_FORMATS, PAPER_PRESETS, getDefaultSheet, isTemplate, pageSize, paperLabel, paperStyle, setDefaultSheet, type PageFormat, type PaperSpec } from '../paper';
import PaperEditor from './PaperEditor';
import { $t, decSep } from '../i18n';

const MAIN_FORMATS: PageFormat[] = ['A4', 'A5', 'A3', 'infinite', 'letter', 'slide169'];
const MORE_FORMATS: PageFormat[] = ['A6', 'B5', 'B4', 'square', 'slide43', 'legal', 'executive', 'tabloid', 'custom'];
const same = (a: PaperSpec, b: PaperSpec) => JSON.stringify(a) === JSON.stringify(b);
const fmtMm = (v: number) => String(Math.round(v * 10) / 10).replace('.', decSep());

/**
 * Full screen for a new handwritten note: one big live preview, page formats drawn to scale,
 * sheets shown as real thumbnails. Fine details (spacing, colours) stay one tap away.
 */
export default function NewSheet({ onClose, onCreate }: {
  onClose: () => void;
  onCreate: (paper: PaperSpec, format: PageFormat, landscape: boolean, custom?: { w: number; h: number }) => void;
}) {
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
  const thumb = (spec: PaperSpec) => {
    const k = 64 / size.h || 0.08;
    const w = Math.min(96, Math.max(40, size.w * k));
    return { width: w, height: 64, ...paperStyle(spec, spec.kind === 'millimeter' ? 0.9 : Math.max(0.12, k), { w: size.w, h: size.h }) };
  };
  const fmtLabel = PAGE_FORMATS.find((f) => f.id === format)?.label ?? '';
  const create = () => {
    const c = format === 'custom' ? custom : undefined;
    if (remember) setDefaultSheet({ paper, format, landscape, custom: c });
    onCreate(paper, format, landscape, c);
  };

  return (
    <div className="newsheet" role="dialog" aria-modal="true" aria-label={$t("Nuova nota a mano")}>
      <header className="bar">
        <button className="icon" onClick={onClose} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
        <h1>{$t("Nuova nota a mano")}</h1>
        <button className="btn primary ns-create-top" onClick={create}>{$t("Crea nota")}</button>
      </header>

      <div className="ns-body">
        <div className="ns-preview">
          <div className={infinite ? 'ns-page infinite' : 'ns-page'} style={{ width: pv.w, height: pv.h, ...paperStyle(paper, pv.k, { w: size.w, h: size.h }) }} />
          <p className="ns-caption"><b>{fmtLabel}</b>{!infinite && <> · {landscape ? $t("Orizzontale") : $t("Verticale")}</>} · {paperLabel(paper)}</p>
        </div>

        <section className="ns-sec">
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
              <input className="num" type="number" min={50} max={1000} value={custom.w} aria-label={$t("Larghezza in mm")}
                onChange={(e) => setCustom({ ...custom, w: Math.min(1000, Math.max(50, parseFloat(e.target.value) || 210)) })} />
              <span>×</span>
              <input className="num" type="number" min={50} max={2000} value={custom.h} aria-label={$t("Altezza in mm")}
                onChange={(e) => setCustom({ ...custom, h: Math.min(2000, Math.max(50, parseFloat(e.target.value) || 297)) })} />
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
        </section>

        <section className="ns-sec">
          <h2>{$t("Foglio")}</h2>
          <div className="ns-papers">
            {sheets.map((p) => (
              <button key={p.label} className={same(p.spec, paper) ? 'ns-paper on' : 'ns-paper'} aria-pressed={same(p.spec, paper)} onClick={() => setPaper(p.spec)}>
                <span className="ns-thumb" style={thumb(p.spec)}>{same(p.spec, paper) && <Check size={16} className="ns-tick" />}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <h2>{$t("Modelli di pagina")}</h2>
          <div className="ns-papers">
            {templates.map((p) => (
              <button key={p.label} className={same(p.spec, paper) ? 'ns-paper on' : 'ns-paper'} aria-pressed={same(p.spec, paper)} onClick={() => setPaper(p.spec)}>
                <span className="ns-thumb" style={thumb(p.spec)}>{same(p.spec, paper) && <Check size={16} className="ns-tick" />}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <button className={details ? 'set-sub theme-more-btn ns-more open' : 'set-sub theme-more-btn ns-more'} aria-expanded={details} onClick={() => setDetails(!details)}>
            <SlidersHorizontal size={16} /> {$t("Personalizza righe, quadretti e colori")}
          </button>
          {details && <div className="ns-details"><PaperEditor value={paper} onChange={setPaper} /></div>}
        </section>

        <label className="opt ns-remember">
          <span className="opt-l"><span>{$t("Usa anche per la Nota rapida")}</span><small>{$t("La Nota rapida userà questo formato e questo foglio")}</small></span>
          <input type="checkbox" className="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        </label>
      </div>
      <div className="ns-foot"><button className="btn primary" onClick={create}>{$t("Crea nota")}</button></div>
    </div>
  );
}
