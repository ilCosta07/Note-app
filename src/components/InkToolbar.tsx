import { useEffect, useState } from 'react';
import { ChevronDown, Grid3x3, Plus, Redo2, Undo2, X } from 'lucide-react';
import {
  addTool, currentCase, currentTool, fmtMm, KINDS, onSPen, PALETTE, rememberColor, removeTool, selectTool,
  setTools, SPEN_ACTIONS, updateCase, updateTool, useTools, type Kind, type PenCase, type PenTool,
} from '../ink';
import { paperLabel, type PaperSpec } from '../paper';
import { KindIcon } from './icons';
import PaperEditor from './PaperEditor';

interface Props {
  paper: PaperSpec | null;
  onPaper: (p: PaperSpec) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

type Panel = 'none' | 'tool' | 'case' | 'paper';

export default function InkToolbar({ paper, onPaper, canUndo, canRedo, onUndo, onRedo }: Props) {
  const st = useTools();
  const pc = currentCase(st);
  const tool = currentTool(st);
  const [panel, setPanel] = useState<Panel>('none');
  const toggle = (p: Panel) => setPanel(panel === p ? 'none' : p);

  const tap = (t: PenTool) => {
    // Tapping the tool that is already selected opens its settings.
    if (t.id === tool.id) toggle('tool');
    else selectTool(t.id);
  };

  return (
    <div className="ink-toolbar" onPointerDown={(e) => e.stopPropagation()}>
      {panel !== 'none' && (
        <div className="ink-panel">
          <div className="panel-head">
            <b>{panel === 'tool' ? 'Strumento' : panel === 'case' ? 'Portapenne' : 'Foglio'}</b>
            <button className="icon small" onClick={() => setPanel('none')} aria-label="Chiudi"><X size={18} /></button>
          </div>
          {panel === 'tool' && <ToolEditor key={tool.id} tool={tool} canDelete={pc.tools.length > 1} />}
          {panel === 'case' && <CaseEditor pc={pc} />}
          {panel === 'paper' && paper && <PaperEditor value={paper} onChange={onPaper} />}
        </div>
      )}
      <div className="ink-row">
        <button className={panel === 'case' ? 'case-btn on' : 'case-btn'} onClick={() => toggle('case')} title="Portapenne">
          {pc.name} <ChevronDown size={16} />
        </button>
        <span className="sep" />
        {pc.tools.map((t) => <ToolButton key={t.id} t={t} on={t.id === tool.id} onClick={() => tap(t)} />)}
        <button className="tool" onClick={() => { addTool(); setPanel('tool'); }} title="Aggiungi strumento" aria-label="Aggiungi strumento"><Plus size={20} /></button>
        <span className="sep" />
        <button className="tool" disabled={!canUndo} onClick={onUndo} title="Annulla" aria-label="Annulla"><Undo2 size={20} /></button>
        <button className="tool" disabled={!canRedo} onClick={onRedo} title="Ripeti" aria-label="Ripeti"><Redo2 size={20} /></button>
        {paper && (
          <button className={panel === 'paper' ? 'tool on' : 'tool'} onClick={() => toggle('paper')} title={`Foglio: ${paperLabel(paper)}`} aria-label="Foglio"><Grid3x3 size={20} /></button>
        )}
      </div>
    </div>
  );
}

function ToolButton({ t, on, onClick }: { t: PenTool; on: boolean; onClick: () => void }) {
  const label = KINDS.find((k) => k.id === t.kind)!.label;
  const color = t.color === 'ink' ? 'var(--text)' : t.color;
  return (
    <button className={on ? 'tool pen on' : 'tool pen'} onClick={onClick} title={`${label} ${fmtMm(t.mm)}`} aria-label={label}>
      <KindIcon kind={t.kind} size={20} />
      {t.kind !== 'eraser' ? <span className="pen-swatch" style={{ background: color, height: Math.min(7, 2 + t.mm * 1.5) }} /> : <span className="pen-swatch none" />}
      <span className="pen-size">{fmtMm(t.mm).replace(' mm', '')}</span>
    </button>
  );
}

// Slider positions map to millimetres on a log scale (fine steps for thin pens).
const MIN_MM = 0.1;
const toSlider = (mm: number, max: number) => Math.round((Math.log(mm / MIN_MM) / Math.log(max / MIN_MM)) * 1000);
const fromSlider = (v: number, max: number) => { const mm = MIN_MM * Math.pow(max / MIN_MM, v / 1000); return mm < 1 ? Math.round(mm * 100) / 100 : Math.round(mm * 10) / 10; };
const PEN_PRESETS = [0.1, 0.25, 0.4, 0.5, 0.7, 1, 2, 5, 10];
const ERASER_PRESETS = [1, 2, 5, 10, 20, 40];

function ToolEditor({ tool, canDelete }: { tool: PenTool; canDelete: boolean }) {
  const st = useTools();
  const [hex, setHex] = useState(tool.color === 'ink' ? '' : tool.color);
  const set = (p: Partial<PenTool>) => updateTool({ ...tool, ...p });
  const pickColor = (c: string) => { set({ color: c }); if (c !== 'ink') { rememberColor(c); setHex(c); } };
  const isEraser = tool.kind === 'eraser';
  const hasPressure = tool.kind === 'pen' || tool.kind === 'fountain' || tool.kind === 'pencil';
  const max = isEraser ? 50 : 20;

  return (
    <>
      <div className="ink-row wrap">
        {KINDS.map((k) => (
          <button key={k.id} className={tool.kind === k.id ? 'chip on' : 'chip'}
            onClick={() => set({ kind: k.id as Kind, pressure: k.id === 'pen' || k.id === 'fountain' || k.id === 'pencil' ? tool.pressure : false, eraseMode: tool.eraseMode ?? 'area' })}>
            <KindIcon kind={k.id} size={16} /> {k.label}
          </button>
        ))}
      </div>

      {isEraser && (
        <>
          <p className="panel-label">Cosa cancella</p>
          <div className="seg">
            <button className={(tool.eraseMode ?? 'area') === 'area' ? 'on' : ''} onClick={() => set({ eraseMode: 'area' })}>Solo dove passo</button>
            <button className={tool.eraseMode === 'stroke' ? 'on' : ''} onClick={() => set({ eraseMode: 'stroke' })}>Tratto intero</button>
          </div>
        </>
      )}

      {!isEraser && (
        <>
          <p className="panel-label">Colore</p>
          <div className="ink-row">
            <button className={tool.color === 'ink' ? 'cell on' : 'cell'} style={{ background: 'var(--text)' }} onClick={() => pickColor('ink')} aria-label="Automatico" />
            <span className="muted small">Automatico: nero sui fogli chiari, bianco sui fogli scuri</span>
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

      <p className="panel-label">{isEraser ? 'Dimensione' : 'Spessore'}: <b>{fmtMm(tool.mm)}</b></p>
      <input className="slider" type="range" min={0} max={1000} value={toSlider(tool.mm, max)} onChange={(e) => set({ mm: fromSlider(+e.target.value, max) })} />
      <div className="ink-row wrap">
        {(isEraser ? ERASER_PRESETS : PEN_PRESETS).map((mm) => <button key={mm} className={tool.mm === mm ? 'chip on' : 'chip'} onClick={() => set({ mm })}>{fmtMm(mm)}</button>)}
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
    </>
  );
}

function CaseEditor({ pc }: { pc: PenCase }) {
  const st = useTools();
  const [spenSeen, setSpenSeen] = useState<boolean | null>(null);
  useEffect(() => onSPen((down) => setSpenSeen(down)), []);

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
    <>
      <div className="ink-row wrap">
        {st.cases.map((c) => <button key={c.id} className={c.id === pc.id ? 'chip on' : 'chip'} onClick={() => choose(c)}>{c.name}</button>)}
        <button className="chip" onClick={create}><Plus size={14} /> Nuovo</button>
      </div>
      <div className="row">
        <button className="btn" onClick={rename}>Rinomina</button>
        {st.cases.length > 1 && <button className="btn danger" onClick={remove}>Elimina</button>}
      </div>

      <p className="panel-label">Tasto della S Pen in “{pc.name}”</p>
      <select className="select" value={pc.spen} onChange={(e) => updateCase({ ...pc, spen: e.target.value as PenCase['spen'] })}>
        {SPEN_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
      <p className={spenSeen ? 'spen-test ok' : 'spen-test'}>
        {spenSeen === null ? 'Prova: avvicina la S Pen allo schermo e premi il tasto.' : spenSeen ? 'Tasto premuto: rilevato ✓' : 'Tasto rilasciato: funziona ✓'}
      </p>

      <label className="check-opt">
        <input type="checkbox" checked={st.fingerDraws} onChange={(e) => setTools({ fingerDraws: e.target.checked })} />
        Disegna anche col dito (se disattivo, il dito scorre la pagina e scopre il nastro)
      </label>
    </>
  );
}
