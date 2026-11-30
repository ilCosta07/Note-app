import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Calculator, ScanText, Copy, CopyPlus, Link2, Palette, RotateCw, Scissors, Trash2, Type, X } from 'lucide-react';
import { uid, type PageItem } from '../db';
import { apply, boxOf, identity, shapePoints, transformStroke, vertexAngle, type Pt, type Shape, type Xf } from '../geometry';
import type { Stroke } from '../ink';
import { $t, decSep } from '../i18n';

// Clipboard shared by every page and note.
export const clipboard: { strokes: Stroke[]; items: PageItem[] } = { strokes: [], items: [] };

const QUICK = ['ink', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#ffeb3b', '#9e9e9e'];

export function transformItem(it: PageItem, t: Xf): PageItem {
  const [cx, cy] = apply(t, it.x + it.w / 2, it.y + it.h / 2);
  const w = it.w * t.k, h = it.h * t.k;
  return { ...it, x: cx - w / 2, y: cy - h / 2, w, h, rot: ((it.rot ?? 0) + (t.a * 180) / Math.PI) % 360 };
}

interface SelProps {
  scale: number;
  strokes: Stroke[];
  items: PageItem[];
  /** Live preview while dragging. */
  onPreview: (strokes: Stroke[], items: PageItem[]) => void;
  /** Replace the selected strokes/items with these (empty arrays = deleted). */
  onCommit: (strokes: Stroke[], items: PageItem[], keepSelected?: boolean) => void;
  onAdd: (strokes: Stroke[], items: PageItem[]) => void;
  onEditText: (it: PageItem) => void;
  /** Copy a link to the selection (excerpt = also copy what is selected). */
  onLink?: (excerpt: boolean) => void;
  /** Read the text of the selection (handwriting, PDF or picture). */
  onText?: () => void;
  /** Solve the exercise in the selection (opens the calculator, which reads it with Gemma). */
  onSolve?: () => void;
  /** Selected area with nothing in it (on a PDF), for reading its text. */
  area?: { x0: number; y0: number; x1: number; y1: number };
  onClose: () => void;
}

/** Box around the selection: drag to move, corner to resize, top handle to rotate, plus actions. */
export function SelectionBox({ area, scale, strokes, items, onPreview, onCommit, onAdd, onEditText, onLink, onText, onSolve, onClose }: SelProps) {
  const [linkMenu, setLinkMenu] = useState(false);
  const box = boxOf(strokes, [...items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })), ...(area ? [area] : [])]);
  const [colors, setColors] = useState(false);
  const drag = useRef<{ mode: 'move' | 'scale' | 'rotate'; sx: number; sy: number; t: Xf } | null>(null);
  const [live, setLive] = useState<Xf | null>(null);
  // Keep the action bar inside the screen (on a phone the selection can be near the right edge).
  const barRef = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState(0);
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const over = r.right - nudge - (window.innerWidth - 8);
    const under = 8 - (r.left - nudge);
    const n = over > 0 ? -Math.min(over, Math.max(0, r.left - nudge - 8)) : under > 0 ? under : 0;
    if (n !== nudge) setNudge(n);
  });
  if (!box) return null;
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const pad = 6 / scale;

  const start = (mode: 'move' | 'scale' | 'rotate') => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, t: identity(cx, cy) };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).closest('.ink-sheet')!.getBoundingClientRect();
    const px = (e.clientX - r.left) / scale, py = (e.clientY - r.top) / scale;
    const sx = (d.sx - r.left) / scale, sy = (d.sy - r.top) / scale;
    const t = identity(cx, cy);
    if (d.mode === 'move') { t.dx = px - sx; t.dy = py - sy; }
    else if (d.mode === 'scale') t.k = Math.max(0.05, Math.hypot(px - cx, py - cy) / Math.max(1, Math.hypot(sx - cx, sy - cy)));
    else t.a = Math.atan2(py - cy, px - cx) - Math.atan2(sy - cy, sx - cx);
    d.t = t;
    setLive(t);
    onPreview(strokes.map((s) => transformStroke(s, t)), items.map((i) => transformItem(i, t)));
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setLive(null);
    if (!d) return;
    e.stopPropagation();
    onCommit(strokes.map((s) => transformStroke(s, d.t)), items.map((i) => transformItem(i, d.t)), true);
  };

  const t = live;
  const shown = t ? boxOf(strokes.map((s) => transformStroke(s, t)), items.map((i) => transformItem(i, t)).map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h }))) ?? box : box;
  const L = (shown.x0 - pad) * scale, T = (shown.y0 - pad) * scale, W = (shown.x1 - shown.x0 + 2 * pad) * scale, H = (shown.y1 - shown.y0 + 2 * pad) * scale;
  const copy = () => { clipboard.strokes = strokes.map((s) => ({ ...s })); clipboard.items = items.map((i) => ({ ...i })); };
  const shift = identity(); shift.dx = 20; shift.dy = 20;

  return (
    <>
      <div className="sel-box" style={{ left: L, top: T, width: W, height: H }}
        onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <span className="sel-handle scale" onPointerDown={start('scale')} onPointerMove={move} onPointerUp={end} title={$t("Ridimensiona")} />
        <span className="sel-handle rotate" onPointerDown={start('rotate')} onPointerMove={move} onPointerUp={end} title={$t("Ruota")}><RotateCw size={12} /></span>
      </div>
      {!t && (
        <div ref={barRef} className="sel-bar" style={{ left: Math.max(0, L) + nudge, top: T + H + 12 }} onPointerDown={(e) => e.stopPropagation()}>
          <button onClick={copy} title={$t("Copia")} aria-label={$t("Copia")}><Copy size={17} /></button>
          <button onClick={() => { copy(); onCommit([], []); onClose(); }} title={$t("Taglia")} aria-label={$t("Taglia")}><Scissors size={17} /></button>
          <button onClick={() => onAdd(strokes.map((s) => transformStroke({ ...s, layer: s.layer }, shift)), items.map((i) => ({ ...transformItem(i, shift), id: uid() })))} title={$t("Duplica")} aria-label={$t("Duplica")}><CopyPlus size={17} /></button>
          {strokes.length > 0 && <button onClick={() => setColors(!colors)} title={$t("Colore")} aria-label={$t("Colore")}><Palette size={17} /></button>}
          {items.length === 1 && items[0].type === 'sticky' && <button onClick={() => onEditText(items[0])} title={$t("Modifica testo")} aria-label={$t("Modifica testo")}><Type size={17} /></button>}
          {onText && <button onClick={onText} title={$t("Testo")} aria-label={$t("Riconosci testo")}><ScanText size={17} /></button>}
          {onSolve && <button onClick={onSolve} title={$t("Risolvi")} aria-label={$t("Risolvi l’esercizio")}><Calculator size={17} /></button>}
          {onLink && <button onClick={() => setLinkMenu(!linkMenu)} title={$t("Collega")} aria-label={$t("Collega")}><Link2 size={17} /></button>}
          <button onClick={() => { onCommit([], []); onClose(); }} title={$t("Elimina")} aria-label={$t("Elimina")}><Trash2 size={17} /></button>
          <button onClick={onClose} title={$t("Fine")} aria-label={$t("Fine selezione")}><X size={17} /></button>
          {linkMenu && onLink && (
            <div className="sel-colors link-menu">
              <button onClick={() => { onLink(false); setLinkMenu(false); }}>{$t("Copia collegamento a questa parte")}</button>
              <button onClick={() => { onLink(true); setLinkMenu(false); }}>{$t("Copia come estratto collegato")}</button>
            </div>
          )}
          {colors && (
            <div className="sel-colors">
              {QUICK.map((c) => <button key={c} className="sw" style={{ background: c === 'ink' ? 'var(--text)' : c }} aria-label={c}
                onClick={() => { onCommit(strokes.map((s) => ({ ...s, color: c })), items, true); setColors(false); }} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** Handles on the corners of a recognised shape, with angles and side lengths. */
export function ShapeEditor({ scale, stroke, onPreview, onCommit, onClose }: {
  scale: number; stroke: Stroke; onPreview: (s: Stroke) => void; onCommit: (s: Stroke) => void; onClose: () => void;
}) {
  const [sh, setSh] = useState<Shape>(stroke.shape!);
  useEffect(() => setSh(stroke.shape!), [stroke]);
  const drag = useRef<number | null>(null);
  const closed = sh.kind === 'polygon' && sh.v.length > 3 && sh.v[0][0] === sh.v[sh.v.length - 1][0] && sh.v[0][1] === sh.v[sh.v.length - 1][1];
  const handles = closed ? sh.v.slice(0, -1) : sh.v;
  const withShape = (n: Shape): Stroke => ({ ...stroke, shape: n, pts: shapePoints(n) });
  const setVertex = (i: number, p: Pt) => {
    const v = sh.v.map((q) => [...q] as Pt);
    v[i] = p;
    if (closed && i === 0) v[v.length - 1] = p;
    return { ...sh, v };
  };
  const mm = (u: number) => (u * 210) / 800;
  const label = (n: number) => (n >= 100 ? `${(n / 10).toFixed(1)} cm` : `${n.toFixed(0)} mm`).replace('.', decSep());

  return (
    <div className="shape-edit" onPointerDown={(e) => e.stopPropagation()}>
      {handles.map(([x, y], i) => (
        <span key={i} className="shape-handle" style={{ left: x * scale, top: y * scale }}
          onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = i; }}
          onPointerMove={(e) => {
            if (drag.current !== i) return;
            const r = (e.currentTarget as HTMLElement).closest('.ink-sheet')!.getBoundingClientRect();
            const n = setVertex(i, [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]);
            setSh(n); onPreview(withShape(n));
          }}
          onPointerUp={() => { drag.current = null; onCommit(withShape(sh)); }} />
      ))}
      {closed && handles.map((p, i) => (
        <span key={'a' + i} className="shape-label" style={{ left: p[0] * scale, top: p[1] * scale - 26 }}>{vertexAngle(sh.v, i).toFixed(0)}°</span>
      ))}
      {sh.kind !== 'ellipse' && sh.v.slice(0, -1).map((p, i) => {
        const q = sh.v[i + 1];
        return <span key={'l' + i} className="shape-label len" style={{ left: ((p[0] + q[0]) / 2) * scale, top: ((p[1] + q[1]) / 2) * scale }}>{label(mm(Math.hypot(q[0] - p[0], q[1] - p[1])))}</span>;
      })}
      {sh.kind === 'ellipse' && (
        <span className="shape-label len" style={{ left: ((sh.v[0][0] + sh.v[1][0]) / 2) * scale, top: ((sh.v[0][1] + sh.v[1][1]) / 2) * scale }}>
          {label(mm(Math.abs(sh.v[1][0] - sh.v[0][0])))} × {label(mm(Math.abs(sh.v[1][1] - sh.v[0][1])))}
        </span>
      )}
      <button className="shape-done" style={{ left: handles[0][0] * scale, top: handles[0][1] * scale + 18 }} onClick={onClose}>{$t("Fine")}</button>
    </div>
  );
}
