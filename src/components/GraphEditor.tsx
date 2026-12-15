// 1.9.04: a graph made with the Shapes tool (axes, parabola, wave, function) opens again with a tap: its box can be
// moved and resized, and its options (formula, range, quadrants, ticks, waves, direction) changed. The graph is made
// again from its description each time, so it stays neat at any size.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Stroke } from '../ink';
import type { Pt } from '../geometry';
import { remakeGraph, shapeLabel, type FnRange, type GraphSpec } from '../shapes';
import { parseFn } from '../fnplot';
import { $t, decSep } from '../i18n';
import { TextIn } from './TextField';

const RANGES: [FnRange, string][] = [['pi2', '−2π … 2π'], ['pi', '0 … 2π'], ['five', '−5 … 5'], ['ten', '−10 … 10']];

export function GraphEditor({ scale, strokes, onPreview, onCommit, onClose }: {
  scale: number;
  /** All the strokes of the graph (the first one carries its description). */
  strokes: Stroke[];
  onPreview: (n: Stroke[]) => void;
  onCommit: (n: Stroke[]) => void;
  onClose: () => void;
}) {
  const first = strokes[0];
  const [g, setG] = useState<GraphSpec>(first.graph!);
  const [text, setText] = useState(first.graph!.fn ?? '');
  const drag = useRef<{ mode: 'move' | 'size'; p0: Pt; g0: GraphSpec } | null>(null);
  const [dragging, setDragging] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState(0);
  // The options stay inside the page even when the graph is near an edge (as for the figures).
  useLayoutEffect(() => {
    const el = toolsRef.current, page = el?.closest('.ink-sheet');
    if (!el || !page) return;
    const r = el.getBoundingClientRect(), pr = page.getBoundingClientRect();
    const left = r.left - nudge, right = r.right - nudge;
    const n = left < pr.left + 4 || right - left > pr.width - 8 ? pr.left + 4 - left : right > pr.right - 4 ? pr.right - 4 - right : 0;
    if (Math.abs(n - nudge) > 1) setNudge(Math.round(n));
  });

  const commit = (n: GraphSpec) => { setG(n); onCommit(remakeGraph(n, first)); };
  const pageXY = (e: React.PointerEvent): Pt => { const r = (e.currentTarget as HTMLElement).closest('.ink-sheet')!.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
  const rot = g.rot ?? 0, co = Math.cos(rot), si = Math.sin(rot);
  const turnV = (x: number, y: number): Pt => [x * co - y * si, x * si + y * co];

  const down = (mode: 'move' | 'size') => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    drag.current = { mode, p0: pageXY(e), g0: g };
    setDragging(true);
  };
  const next = (e: React.PointerEvent): GraphSpec | null => {
    const d = drag.current;
    if (!d) return null;
    const p = pageXY(e), g0 = d.g0;
    if (d.mode === 'move') return { ...g0, c: [g0.c[0] + p[0] - d.p0[0], g0.c[1] + p[1] - d.p0[1]] };
    // Resizing from the lower right corner: the upper left one stays where it is (also when the graph is turned).
    const [tx, ty] = turnV(-g0.w / 2, -g0.h / 2), tl: Pt = [g0.c[0] + tx, g0.c[1] + ty];
    const dx = p[0] - tl[0], dy = p[1] - tl[1];
    const w = Math.max(24, dx * co + dy * si), h = Math.max(24, -dx * si + dy * co);
    const [hx, hy] = turnV(w / 2, h / 2);
    return { ...g0, w, h, c: [tl[0] + hx, tl[1] + hy] };
  };
  // The pen sends many more positions than the screen shows: the graph is made again once per frame, with the
  // newest one (remaking it at every position made it fall behind the pen).
  const raf = useRef(0);
  const latest = useRef<GraphSpec | null>(null);
  const move = (e: React.PointerEvent) => {
    const n = next(e); if (!n) return;
    e.stopPropagation();
    latest.current = n;
    if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; const g1 = latest.current; if (g1 && drag.current) { setG(g1); onPreview(remakeGraph(g1, first)); } });
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const up = (e: React.PointerEvent) => {
    cancelAnimationFrame(raf.current); raf.current = 0;
    const n = next(e);
    drag.current = null; setDragging(false);
    if (!n) return;
    e.stopPropagation();
    commit(n);
  };

  // The box on the page (turned like the graph) and, under it, the options.
  const L = (g.c[0] - g.w / 2) * scale, T = (g.c[1] - g.h / 2) * scale;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => { const [x, y] = turnV((sx * g.w) / 2, (sy * g.h) / 2); return [g.c[0] + x, g.c[1] + y] as Pt; });
  const bottom = Math.max(...corners.map((q) => q[1])), mid = g.c[0];
  const fnOk = !!parseFn(text);
  const waves = g.waves ?? 2;

  return (
    <div className="shape-edit graph-edit" onPointerDown={(e) => e.stopPropagation()}>
      <div className="graph-box" style={{ left: L, top: T, width: g.w * scale, height: g.h * scale, transform: rot ? `rotate(${rot}rad)` : undefined }}
        onPointerDown={down('move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} title={$t("Trascina per spostare il grafico")}>
        <span className="shape-handle graph-size" onPointerDown={down('size')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} title={$t("Trascina per ingrandire o rimpicciolire")} />
      </div>
      <div className={dragging ? 'shape-tools still' : 'shape-tools'} ref={toolsRef} style={{ left: mid * scale + nudge, top: bottom * scale + 22 }}>
        <span className="graph-title">{shapeLabel(g.id)}</span>
        {g.id === 'fn' && <>
          <span className="shape-locks graph-fn">
            <span className="graph-y">y =</span>
            <TextIn value={text} aria-label={$t("Funzione")} aria-invalid={!fnOk} spellCheck={false} autoCapitalize="off" placeholder="sin x"
              onChange={(e) => { setText(e.target.value); if (parseFn(e.target.value)) { const n = { ...g, fn: e.target.value }; setG(n); onPreview(remakeGraph(n, first)); } }}
              onBlur={() => { if (fnOk && text !== first.graph!.fn) commit({ ...g, fn: text }); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </span>
          <span className="shape-locks" role="group" aria-label={$t("Intervallo")}>
            {RANGES.map(([id, l]) => <button key={id} className={(g.fnRange ?? 'pi2') === id ? 'on' : ''} aria-pressed={(g.fnRange ?? 'pi2') === id} onClick={() => commit({ ...g, fnRange: id })}>{l}</button>)}
          </span>
          <span className="shape-locks" role="group" aria-label={$t("Assi")}>
            <button className={g.fnAxes !== false ? 'on' : ''} aria-pressed={g.fnAxes !== false} onClick={() => commit({ ...g, fnAxes: true })}>{$t("Con gli assi")}</button>
            <button className={g.fnAxes === false ? 'on' : ''} aria-pressed={g.fnAxes === false} onClick={() => commit({ ...g, fnAxes: false })}>{$t("Solo la curva")}</button>
          </span>
        </>}
        {g.id === 'axes' && <>
          <span className="shape-locks" role="group" aria-label={$t("Quadranti")}>
            {([1, 2, 4] as const).map((q) => <button key={q} className={(g.quad ?? 4) === q ? 'on' : ''} aria-pressed={(g.quad ?? 4) === q} onClick={() => commit({ ...g, quad: q })}>{q === 1 ? $t("1 quadrante") : $t("{0} quadranti", [q])}</button>)}
          </span>
          <span className="shape-locks" role="group" aria-label={$t("Tacche")}>
            <button className={g.ticks !== false ? 'on' : ''} aria-pressed={g.ticks !== false} onClick={() => commit({ ...g, ticks: true })}>{$t("Con le tacche")}</button>
            <button className={g.ticks === false ? 'on' : ''} aria-pressed={g.ticks === false} onClick={() => commit({ ...g, ticks: false })}>{$t("Senza")}</button>
          </span>
        </>}
        {g.id === 'parabola' && (
          <span className="shape-locks" role="group" aria-label={$t("Verso")}>
            <button className={!g.down ? 'on' : ''} aria-pressed={!g.down} onClick={() => commit({ ...g, down: false })}>{$t("Aperta in su")}</button>
            <button className={g.down ? 'on' : ''} aria-pressed={!!g.down} onClick={() => commit({ ...g, down: true })}>{$t("Aperta in giù")}</button>
          </span>
        )}
        {g.id === 'wave' && (
          <span className="shape-locks" role="group" aria-label={$t("Onde")}>
            <button disabled={waves <= 0.5} onClick={() => commit({ ...g, waves: Math.max(0.5, waves - 0.5) })} aria-label={$t("Meno onde")}><Minus size={14} /></button>
            <span className="sides-n" aria-live="polite">{$t("Onde: {0}", [String(waves).replace('.', decSep())])}</span>
            <button disabled={waves >= 8} onClick={() => commit({ ...g, waves: Math.min(8, waves + 0.5) })} aria-label={$t("Più onde")}><Plus size={14} /></button>
          </span>
        )}
        <button className="done" onClick={() => { if (g.id === 'fn' && fnOk && text !== first.graph!.fn) commit({ ...g, fn: text }); onClose(); }}>{$t("Fine")}</button>
      </div>
    </div>
  );
}
