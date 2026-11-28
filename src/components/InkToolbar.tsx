import { useState } from 'react';
import { HIGHLIGHT_COLORS, INK_COLORS, PAPERS, SIZES, setTools, useTools, type Paper, type Tool } from '../ink';

const TOOLS: { id: Tool; icon: string; label: string }[] = [
  { id: 'pen', icon: '🖊', label: 'Penna' },
  { id: 'pencil', icon: '✏️', label: 'Matita' },
  { id: 'highlighter', icon: '🖍', label: 'Evidenziatore' },
  { id: 'eraser', icon: '🧽', label: 'Gomma' },
];

interface Props {
  paper: Paper | null;
  onPaper: (p: Paper) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export default function InkToolbar({ paper, onPaper, canUndo, canRedo, onUndo, onRedo }: Props) {
  const t = useTools();
  const [more, setMore] = useState(false);
  const colorTool = t.tool === 'eraser' ? null : t.tool;
  const palette = colorTool === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS;

  return (
    <div className="ink-toolbar" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ink-row">
        {TOOLS.map((x) => (
          <button key={x.id} className={t.tool === x.id ? 'tool on' : 'tool'} title={x.label} aria-label={x.label} onClick={() => setTools({ tool: x.id })}>{x.icon}</button>
        ))}
        <span className="sep" />
        <button className="tool" disabled={!canUndo} onClick={onUndo} title="Annulla" aria-label="Annulla">↶</button>
        <button className="tool" disabled={!canRedo} onClick={onRedo} title="Ripeti" aria-label="Ripeti">↷</button>
        <button className={more ? 'tool on' : 'tool'} onClick={() => setMore(!more)} title="Altre opzioni" aria-label="Altre opzioni">⋯</button>
      </div>
      <div className="ink-row">
        {colorTool && palette.map((c) => (
          <button key={c} className={t.colors[colorTool] === c ? 'dot on' : 'dot'} aria-label={c === 'ink' ? 'Nero' : c}
            style={{ background: c === 'ink' ? 'var(--text)' : c }}
            onClick={() => setTools({ colors: { ...t.colors, [colorTool]: c } })} />
        ))}
        <span className="sep" />
        {SIZES[t.tool].map((s, i) => (
          <button key={i} className={t.sizeIdx[t.tool] === i ? 'size on' : 'size'} aria-label={`Spessore ${i + 1}`}
            onClick={() => setTools({ sizeIdx: { ...t.sizeIdx, [t.tool]: i } })}>
            <span style={{ width: 4 + i * 5, height: 4 + i * 5 }} />
          </button>
        ))}
      </div>
      {more && (
        <div className="ink-row wrap">
          {paper && PAPERS.map((p) => (
            <button key={p.id} className={paper === p.id ? 'chip on' : 'chip'} onClick={() => onPaper(p.id)}>{p.label}</button>
          ))}
          <label className="check-opt">
            <input type="checkbox" checked={t.fingerDraws} onChange={(e) => setTools({ fingerDraws: e.target.checked })} />
            Disegna anche col dito
          </label>
        </div>
      )}
    </div>
  );
}
