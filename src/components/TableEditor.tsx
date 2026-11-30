import { useState } from 'react';
import { LineChart, Minus, Plus, X } from 'lucide-react';
import { uid, type PageItem } from '../db';
import { newPlane, niceStep } from '../plane';
import { $t } from '../i18n';

/** Edit a table placed on a handwritten page; with numbers in the first two columns it can become a graph. */
export default function TableEditor({ item, onSave, onGraph, onClose }: {
  item: PageItem; onSave: (it: PageItem) => void; onGraph: (plane: PageItem) => void; onClose: () => void;
}) {
  const [rows, setRows] = useState<string[][]>(item.rows?.map((r) => [...r]) ?? [['', '']]);
  const cols = Math.max(...rows.map((r) => r.length));
  const set = (i: number, j: number, v: string) => setRows(rows.map((r, a) => (a === i ? r.map((c, b) => (b === j ? v : c)) : r)));
  const num = (s: string) => { const v = parseFloat(s.replace(',', '.').replace('−', '-')); return Number.isFinite(v) ? v : null; };
  // Points from the first two columns (the header row, if it is not numbers, is skipped).
  const pts = rows.map((r) => [num(r[0] ?? ''), num(r[1] ?? '')] as const).filter((p): p is readonly [number, number] => p[0] !== null && p[1] !== null);
  const save = () => {
    const h = Math.max(item.h, rows.length * 22);
    onSave({ ...item, rows: rows.map((r) => Array.from({ length: cols }, (_, j) => r[j] ?? '')), h });
  };
  const graph = () => {
    save();
    const p = newPlane(4, true);
    const mx = Math.max(...pts.map(([x]) => Math.abs(x))), my = Math.max(...pts.map(([, y]) => Math.abs(y)));
    const nice = (v: number) => { const st = niceStep(v || 1, 5); return Math.ceil((v || 1) / st) * st; };
    const neg = pts.some(([x]) => x < 0), negY = pts.some(([, y]) => y < 0);
    p.pts = pts.map(([x, y]) => [x, y]);
    p.xMax = nice(mx); p.yMax = nice(my); p.quad = negY ? 4 : neg ? 2 : 1;
    if (rows[0] && num(rows[0][0] ?? '') === null) { p.xLabel = rows[0][0] || 'x'; p.yLabel = rows[0][1] || 'y'; }
    onGraph({ id: uid(), type: 'plane', x: item.x + item.w + 30, y: item.y, w: 300, h: 300, plane: p });
  };
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet table-editor" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={$t("Tabella")}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Tabella")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <div className="te-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(60px, 1fr))` }}>
          {rows.map((r, i) => Array.from({ length: cols }, (_, j) => (
            <input key={`${i}-${j}`} className={i === 0 ? 'head' : ''} value={r[j] ?? ''} onChange={(e) => set(i, j, e.target.value)} aria-label={$t("Riga {0}, colonna {1}", [i + 1, j + 1])} />
          )))}
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => setRows([...rows, Array(cols).fill('')])}><Plus size={15} /> {$t("Riga")}</button>
          {rows.length > 1 && <button className="btn" onClick={() => setRows(rows.slice(0, -1))}><Minus size={15} /> {$t("Riga")}</button>}
          <button className="btn" onClick={() => setRows(rows.map((r) => [...r, '']))}><Plus size={15} /> {$t("Colonna")}</button>
          {cols > 1 && <button className="btn" onClick={() => setRows(rows.map((r) => r.slice(0, cols - 1)))}><Minus size={15} /> {$t("Colonna")}</button>}
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => { save(); onClose(); }}>{$t("Fatto")}</button>
          {pts.length >= 2 && <button className="btn" onClick={() => { graph(); onClose(); }}><LineChart size={16} /> {$t("Fai il grafico")}</button>}
        </div>
      </div>
    </div>
  );
}
