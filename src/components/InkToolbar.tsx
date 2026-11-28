import { useState } from 'react';
import {
  addTool, currentCase, currentTool, fmtMm, KINDS, kindInfo, PALETTE, PAPERS, rememberColor, removeTool, selectTool,
  setTools, SPEN_ACTIONS, updateCase, updateTool, useTools, type Kind, type Paper, type PenCase, type PenTool,
} from '../ink';

interface Props {
  paper: Paper | null;
  onPaper: (p: Paper) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

type Panel = 'none' | 'tool' | 'case';

export default function InkToolbar({ paper, onPaper, canUndo, canRedo, onUndo, onRedo }: Props) {
  const st = useTools();
  const pc = currentCase(st);
  const tool = currentTool(st);
  const [panel, setPanel] = useState<Panel>('none');

  const tap = (t: PenTool) => {
    // Tapping the tool that is already selected opens its settings.
    if (t.id === tool.id) setPanel(panel === 'tool' ? 'none' : 'tool');
    else { selectTool(t.id); if (panel === 'tool') setPanel('tool'); }
  };

  return (
    <div className="ink-toolbar" onPointerDown={(e) => e.stopPropagation()}>
      {panel === 'tool' && <ToolEditor key={tool.id} tool={tool} canDelete={pc.tools.length > 1} onClose={() => setPanel('none')} />}
      {panel === 'case' && <CaseEditor pc={pc} paper={paper} onPaper={onPaper} onClose={() => setPanel('none')} />}
      <div className="ink-row">
        <button className={panel === 'case' ? 'case-btn on' : 'case-btn'} onClick={() => setPanel(panel === 'case' ? 'none' : 'case')} title="Portapenne">
          {pc.name} ▾
        </button>
        <span className="sep" />
        {pc.tools.map((t) => <ToolButton key={t.id} t={t} on={t.id === tool.id} onClick={() => tap(t)} />)}
        <button className="tool" onClick={() => { addTool(); setPanel('tool'); }} title="Aggiungi strumento" aria-label="Aggiungi strumento">＋</button>
        <span className="sep" />
        <button className="tool" disabled={!canUndo} onClick={onUndo} title="Annulla" aria-label="Annulla">↶</button>
        <button className="tool" disabled={!canRedo} onClick={onRedo} title="Ripeti" aria-label="Ripeti">↷</button>
      </div>
    </div>
  );
}

function ToolButton({ t, on, onClick }: { t: PenTool; on: boolean; onClick: () => void }) {
  const k = kindInfo(t.kind);
  const color = t.color === 'ink' ? 'var(--text)' : t.color;
  return (
    <button className={on ? 'tool pen on' : 'tool pen'} onClick={onClick} title={`${k.label} ${t.kind === 'eraser' ? '' : fmtMm(t.mm)}`} aria-label={k.label}>
      <span className="pen-icon">{k.icon}</span>
      {t.kind !== 'eraser' && <span className="pen-swatch" style={{ background: color, height: Math.min(8, 2 + t.mm * 2) }} />}
      <span className="pen-size">{t.kind === 'eraser' ? '' : fmtMm(t.mm).replace(' mm', '')}</span>
    </button>
  );
}

// Slider positions map to millimetres on a log scale (fine steps for thin pens).
const MIN_MM = 0.1, MAX_MM = 20;
const toSlider = (mm: number) => Math.round((Math.log(mm / MIN_MM) / Math.log(MAX_MM / MIN_MM)) * 1000);
const fromSlider = (v: number) => { const mm = MIN_MM * Math.pow(MAX_MM / MIN_MM, v / 1000); return mm < 1 ? Math.round(mm * 100) / 100 : Math.round(mm * 10) / 10; };
const PRESETS = [0.1, 0.25, 0.4, 0.5, 0.7, 1, 2, 5, 10];

function ToolEditor({ tool, canDelete, onClose }: { tool: PenTool; canDelete: boolean; onClose: () => void }) {
  const st = useTools();
  const [hex, setHex] = useState(tool.color === 'ink' ? '' : tool.color);
  const set = (p: Partial<PenTool>) => updateTool({ ...tool, ...p });
  const pickColor = (c: string) => { set({ color: c }); if (c !== 'ink') { rememberColor(c); setHex(c); } };
  const hasColor = tool.kind !== 'eraser';
  const hasPressure = tool.kind === 'pen' || tool.kind === 'fountain' || tool.kind === 'pencil';

  return (
    <div className="ink-panel">
      <div className="panel-head"><b>Strumento</b><button className="icon small" onClick={onClose} aria-label="Chiudi">×</button></div>
      <div className="ink-row wrap">
        {KINDS.map((k) => (
          <button key={k.id} className={tool.kind === k.id ? 'chip on' : 'chip'} onClick={() => set({ kind: k.id as Kind, pressure: k.id === 'pen' || k.id === 'fountain' || k.id === 'pencil' ? tool.pressure : false })}>
            {k.icon} {k.label}
          </button>
        ))}
      </div>

      {hasColor && (
        <>
          <p className="panel-label">Colore</p>
          <div className="ink-row">
            <button className={tool.color === 'ink' ? 'cell on' : 'cell'} style={{ background: 'var(--text)' }} title="Inchiostro automatico (nero / bianco col tema scuro)" onClick={() => pickColor('ink')}>A</button>
            <span className="muted small">Inchiostro automatico (nero, bianco col tema scuro)</span>
          </div>
          <div className="palette">
            {PALETTE.flat().map((c) => (
              <button key={c} className={tool.color === c ? 'cell on' : 'cell'} style={{ background: c }} aria-label={c} onClick={() => pickColor(c)} />
            ))}
          </div>
          {st.recentColors.length > 0 && (
            <div className="ink-row">
              <span className="muted small">Recenti</span>
              {st.recentColors.map((c) => <button key={c} className={tool.color === c ? 'cell on' : 'cell'} style={{ background: c }} aria-label={c} onClick={() => pickColor(c)} />)}
            </div>
          )}
          <div className="ink-row">
            <input type="color" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'} onChange={(e) => pickColor(e.target.value)} aria-label="Scegli colore" />
            <input className="hex" value={hex} placeholder="#RRGGBB" maxLength={7}
              onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setHex(v); if (/^#[0-9a-f]{6}$/i.test(v)) set({ color: v.toLowerCase() }); }}
              onBlur={() => /^#[0-9a-f]{6}$/i.test(hex) && rememberColor(hex.toLowerCase())} />
          </div>
        </>
      )}

      <p className="panel-label">Spessore: <b>{fmtMm(tool.mm)}</b></p>
      <input className="slider" type="range" min={0} max={1000} value={toSlider(tool.mm)} onChange={(e) => set({ mm: fromSlider(+e.target.value) })} />
      <div className="ink-row wrap">
        {PRESETS.map((mm) => <button key={mm} className={tool.mm === mm ? 'chip on' : 'chip'} onClick={() => set({ mm })}>{fmtMm(mm)}</button>)}
      </div>

      {hasPressure && (
        <label className="check-opt">
          <input type="checkbox" checked={tool.pressure} onChange={(e) => set({ pressure: e.target.checked })} />
          La pressione della penna cambia lo spessore
        </label>
      )}

      <div className="row">
        <button className="btn" onClick={() => { const c = currentCase(); const copy = { ...tool, id: Math.random().toString(36).slice(2, 10) }; updateCase({ ...c, tools: [...c.tools, copy] }); selectTool(copy.id); }}>Duplica</button>
        {canDelete && <button className="btn danger" onClick={() => removeTool(tool.id)}>Rimuovi dal portapenne</button>}
      </div>
    </div>
  );
}

function CaseEditor({ pc, paper, onPaper, onClose }: { pc: PenCase; paper: Paper | null; onPaper: (p: Paper) => void; onClose: () => void }) {
  const st = useTools();
  const choose = (c: PenCase) => setTools({ caseId: c.id, toolId: c.tools[0].id, prevToolId: null });
  const create = () => {
    const name = prompt('Nome del nuovo portapenne', 'Nuovo portapenne');
    if (!name) return;
    const c: PenCase = { id: Math.random().toString(36).slice(2, 10), name, spen: 'eraser', tools: currentCase().tools.map((t) => ({ ...t, id: Math.random().toString(36).slice(2, 10) })) };
    setTools({ cases: [...st.cases, c] });
    choose(c);
  };
  const rename = () => { const name = prompt('Nuovo nome', pc.name); if (name) updateCase({ ...pc, name }); };
  const remove = () => {
    if (st.cases.length <= 1 || !confirm(`Eliminare il portapenne "${pc.name}"?`)) return;
    const left = st.cases.filter((c) => c.id !== pc.id);
    setTools({ cases: left, caseId: left[0].id, toolId: left[0].tools[0].id, prevToolId: null });
  };

  return (
    <div className="ink-panel">
      <div className="panel-head"><b>Portapenne</b><button className="icon small" onClick={onClose} aria-label="Chiudi">×</button></div>
      <div className="ink-row wrap">
        {st.cases.map((c) => <button key={c.id} className={c.id === pc.id ? 'chip on' : 'chip'} onClick={() => choose(c)}>{c.name}</button>)}
        <button className="chip" onClick={create}>＋ Nuovo</button>
      </div>
      <div className="row">
        <button className="btn" onClick={rename}>Rinomina</button>
        {st.cases.length > 1 && <button className="btn danger" onClick={remove}>Elimina</button>}
      </div>

      <p className="panel-label">Tasto della S Pen in “{pc.name}”</p>
      <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as PenCase['spen'] })}>
        {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>

      {paper && (
        <>
          <p className="panel-label">Foglio</p>
          <div className="ink-row wrap">
            {PAPERS.map((p) => <button key={p.id} className={paper === p.id ? 'chip on' : 'chip'} onClick={() => onPaper(p.id)}>{p.label}</button>)}
          </div>
        </>
      )}
      <label className="check-opt">
        <input type="checkbox" checked={st.fingerDraws} onChange={(e) => setTools({ fingerDraws: e.target.checked })} />
        Disegna anche col dito (se disattivo, il dito scorre la pagina e scopre il nastro)
      </label>
    </div>
  );
}
