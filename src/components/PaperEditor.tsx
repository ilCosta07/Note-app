import { useState } from 'react';
import { PAGE_FORMATS, PAPER_BGS, PAPER_KINDS, PAPER_PRESETS, paperStyle, type PageFormat, type PaperSpec } from '../paper';

/** Pick a sheet style: presets, pattern, spacing, colours. */
export default function PaperEditor({ value, onChange }: { value: PaperSpec; onChange: (p: PaperSpec) => void }) {
  const kind = PAPER_KINDS.find((k) => k.id === value.kind)!;
  const set = (p: Partial<PaperSpec>) => onChange({ ...value, ...p });
  const [customBg, setCustomBg] = useState(PAPER_BGS.some((b) => b.color === value.bg) ? '' : value.bg);

  return (
    <div className="paper-editor">
      <p className="panel-label">Modelli pronti</p>
      <div className="paper-presets">
        {PAPER_PRESETS.map((p) => (
          <button key={p.label} className={JSON.stringify(p.spec) === JSON.stringify(value) ? 'preset on' : 'preset'} onClick={() => onChange(p.spec)}>
            <span className="preset-sample" style={paperStyle(p.spec, p.spec.kind === 'millimeter' ? 0.8 : 0.25)} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      <p className="panel-label">Tipo di foglio</p>
      <div className="ink-row wrap">
        {PAPER_KINDS.map((k) => (
          <button key={k.id} className={value.kind === k.id ? 'chip on' : 'chip'}
            onClick={() => set({ kind: k.id, spacing: k.spacings.includes(value.spacing) ? value.spacing : k.spacings[Math.min(1, k.spacings.length - 1)] ?? 5 })}>
            {k.label}
          </button>
        ))}
      </div>

      {kind.spacings.length > 1 && (
        <>
          <p className="panel-label">{value.kind === 'lines' ? 'Distanza tra le righe' : value.kind === 'music' ? 'Distanza tra le linee' : 'Dimensione'}: <b>{String(value.spacing).replace('.', ',')} mm</b></p>
          <div className="ink-row wrap">
            {kind.spacings.map((sp) => (
              <button key={sp} className={value.spacing === sp ? 'chip on' : 'chip'} onClick={() => set({ spacing: sp })}>{String(sp).replace('.', ',')} mm</button>
            ))}
            <input className="num" type="number" min={1} max={40} step={0.5} value={value.spacing} aria-label="Misura personalizzata in mm"
              onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 1 && v <= 40) set({ spacing: v }); }} />
          </div>
        </>
      )}

      <p className="panel-label">Colore del foglio <span className="muted">(non cambia col tema dell'app)</span></p>
      <div className="ink-row wrap">
        {PAPER_BGS.map((b) => (
          <button key={b.color} className={value.bg === b.color ? 'bg-chip on' : 'bg-chip'} onClick={() => set({ bg: b.color })} title={b.label}>
            <span style={{ background: b.color }} />
            {b.label}
          </button>
        ))}
        <span className="bg-chip">
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(customBg) ? customBg : '#ffffff'} aria-label="Sfondo personalizzato"
            onChange={(e) => { setCustomBg(e.target.value); set({ bg: e.target.value }); }} />
          Altro
        </span>
      </div>

      {value.kind !== 'blank' && (
        <>
          <p className="panel-label">Colore delle linee</p>
          <div className="ink-row wrap">
            <button className={value.line === 'auto' ? 'chip on' : 'chip'} onClick={() => set({ line: 'auto' })}>Automatico</button>
            {['#9fb6d6', '#e8833a', '#7cb87c', '#d98c8c', '#9e9e9e'].map((c) => (
              <button key={c} className={value.line === c ? 'cell on' : 'cell'} style={{ background: c }} aria-label={c} onClick={() => set({ line: c })} />
            ))}
            <input type="color" value={/^#[0-9a-f]{6}$/i.test(value.line) ? value.line : '#9fb6d6'} aria-label="Colore linee personalizzato" onChange={(e) => set({ line: e.target.value })} />
          </div>
        </>
      )}

      {(value.kind === 'lines' || value.kind === 'grid') && (
        <label className="check-opt">
          <input type="checkbox" checked={value.margin} onChange={(e) => set({ margin: e.target.checked })} />
          Margine rosso a sinistra
        </label>
      )}

      <p className="panel-label">Anteprima</p>
      <div className="paper-preview" style={paperStyle(value, 0.6)} />
    </div>
  );
}

/** Page format + orientation, then the sheet style. */
export function SheetEditor({ paper, format, landscape, custom, onChange }: {
  paper: PaperSpec; format: PageFormat; landscape: boolean; custom?: { w: number; h: number };
  onChange: (paper: PaperSpec, format: PageFormat, landscape: boolean, custom?: { w: number; h: number }) => void;
}) {
  const [cw, setCw] = useState(String(custom?.w ?? 210));
  const [ch, setCh] = useState(String(custom?.h ?? 297));
  const cust = () => ({ w: Math.min(1000, Math.max(50, parseFloat(cw) || 210)), h: Math.min(2000, Math.max(50, parseFloat(ch) || 297)) });
  const fmt = (v: number) => String(v).replace('.', ',');
  return (
    <div className="paper-editor">
      <p className="panel-label">Formato pagina</p>
      <div className="ink-row wrap">
        {PAGE_FORMATS.map((f) => (
          <button key={f.id} className={format === f.id ? 'chip on' : 'chip'}
            onClick={() => onChange(paper, f.id, f.id === 'slide169' || f.id === 'slide43' ? false : landscape, f.id === 'custom' ? cust() : undefined)}>
            {f.label}{f.id !== 'infinite' && f.id !== 'custom' && <small className="muted"> {fmt(f.w)}×{fmt(f.h)}</small>}
          </button>
        ))}
      </div>
      {format === 'custom' && (
        <div className="ink-row">
          <input className="num" type="number" min={50} max={1000} value={cw} onChange={(e) => setCw(e.target.value)} aria-label="Larghezza in mm" />
          <span>×</span>
          <input className="num" type="number" min={50} max={2000} value={ch} onChange={(e) => setCh(e.target.value)} aria-label="Altezza in mm" />
          <span>mm</span>
          <button className="chip" onClick={() => onChange(paper, 'custom', landscape, cust())}>Applica</button>
        </div>
      )}
      {format !== 'infinite' && (
        <div className="seg">
          <button className={!landscape ? 'on' : ''} onClick={() => onChange(paper, format, false, custom)}>Verticale</button>
          <button className={landscape ? 'on' : ''} onClick={() => onChange(paper, format, true, custom)}>Orizzontale</button>
        </div>
      )}
      {format === 'infinite'
        ? <p className="muted small">La pagina infinita si allunga da sola mentre scrivi.</p>
        : <p className="muted small">Quando scrivi nell'ultimo quarto dell'ultima pagina, ne viene aggiunta una nuova sotto.</p>}
      <PaperEditor value={paper} onChange={(p) => onChange(p, format, landscape, custom)} />
    </div>
  );
}
