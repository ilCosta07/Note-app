// The Shapes tool: pick a shape (figure, arrow, solid, graph) and drag it out on the page.
// Every shape becomes ordinary ink strokes, so it can be erased, selected with the lasso, moved,
// recoloured and resized like anything written by hand. Simple shapes (line, polygons, ellipse)
// keep their geometry, so a tap with the lasso still edits their corners.
import { recognize, shapePoints, simplify, snapLine, type Pt, type Shape } from './geometry';
import type { Stroke } from './ink';
import { $t } from './i18n';
import { parseFn, plotFn } from './fnplot';

export type ShapeId =
  | 'line' | 'curve' | 'arrow' | 'darrow' | 'rect' | 'ellipse' | 'triangle' | 'rtriangle' | 'rhombus' | 'parallelogram'
  | 'trapezoid' | 'pentagon' | 'hexagon' | 'star' | 'cube' | 'cylinder' | 'cone' | 'pyramid' | 'axes' | 'parabola' | 'wave' | 'fn';

export const SHAPE_GROUPS: { name: string; ids: ShapeId[] }[] = [
  { name: $t("Linee e frecce"), ids: ['line', 'curve', 'arrow', 'darrow'] },
  { name: $t("Figure"), ids: ['rect', 'ellipse', 'triangle', 'rtriangle', 'rhombus', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'star'] },
  { name: $t("Solidi"), ids: ['cube', 'cylinder', 'cone', 'pyramid'] },
  { name: $t("Grafici"), ids: ['axes', 'parabola', 'wave', 'fn'] },
];

export const shapeLabel = (id: ShapeId): string => ({
  line: $t("Linea"), curve: $t("Linea curva"), arrow: $t("Freccia"), darrow: $t("Freccia doppia"), rect: $t("Rettangolo"), ellipse: $t("Cerchio ed ellisse"),
  triangle: $t("Triangolo"), rtriangle: $t("Triangolo rettangolo"), rhombus: $t("Rombo"), parallelogram: $t("Parallelogramma"),
  trapezoid: $t("Trapezio"), pentagon: $t("Pentagono"), hexagon: $t("Esagono"), star: $t("Stella"), cube: $t("Cubo"),
  cylinder: $t("Cilindro"), cone: $t("Cono"), pyramid: $t("Piramide"), axes: $t("Assi cartesiani"), parabola: $t("Parabola"), wave: $t("Sinusoide"), fn: $t("Grafico di una funzione"),
}[id]);

/** Shapes drawn from corner to corner, kept as wide as tall when you are close to it (square, circle…). */
const BOXED = new Set<ShapeId>(['rect', 'ellipse', 'triangle', 'rtriangle', 'rhombus', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'star', 'cube', 'cylinder', 'cone', 'pyramid', 'axes', 'parabola', 'wave', 'fn']);
const LINES = new Set<ShapeId>(['line', 'curve', 'arrow', 'darrow']);
/** Shapes that are regular when the box is square: snap the box to a square near it. */
const REGULAR = new Set<ShapeId>(['rect', 'ellipse', 'rhombus', 'pentagon', 'hexagon', 'star', 'cube']);

/** Straight lines snap to every 15° when close; regular figures snap to a square box. */
export function snapDrag(id: ShapeId, a: Pt, b: Pt): Pt {
  if (LINES.has(id)) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx), step = Math.PI / 12;
    const near = Math.round(ang / step) * step;
    if (Math.abs(ang - near) < (4 * Math.PI) / 180) return [a[0] + len * Math.cos(near), a[1] + len * Math.sin(near)];
    return b;
  }
  if (REGULAR.has(id)) {
    const w = b[0] - a[0], h = b[1] - a[1];
    const m = Math.max(Math.abs(w), Math.abs(h));
    if (m > 0 && Math.abs(Math.abs(w) - Math.abs(h)) < m * 0.1) return [a[0] + Math.sign(w || 1) * m, a[1] + Math.sign(h || 1) * m];
  }
  return b;
}

type Base = Omit<Stroke, 'pts' | 'shape'> & { head?: 'open' | 'filled'; headK?: number; quad?: 1 | 2 | 4; waves?: number; ticks?: boolean; fn?: string; fnRange?: FnRange; fnAxes?: boolean };
export type FnRange = 'pi2' | 'pi' | 'five' | 'ten';
export const FN_RANGES: Record<FnRange, [number, number]> = { pi2: [-2 * Math.PI, 2 * Math.PI], pi: [0, 2 * Math.PI], five: [-5, 5], ten: [-10, 10] };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Points along straight segments (dense enough to stay straight), as x, y, pressure triples. */
function along(v: Pt[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < v.length - 1; i++) {
    const [ax, ay] = v[i], [bx, by] = v[i + 1];
    const n = Math.max(1, Math.min(24, Math.ceil(Math.hypot(bx - ax, by - ay) / 12)));
    for (let k = 0; k < n; k++) out.push(r2(ax + ((bx - ax) * k) / n), r2(ay + ((by - ay) * k) / n), 0.5);
  }
  const l = v[v.length - 1];
  out.push(r2(l[0]), r2(l[1]), 0.5);
  return out;
}
/** Points of an elliptical arc from angle t0 to t1. */
function arc(cx: number, cy: number, rx: number, ry: number, t0: number, t1: number, steps = 48): Pt[] {
  const v: Pt[] = [];
  for (let i = 0; i <= steps; i++) { const t = t0 + ((t1 - t0) * i) / steps; v.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
  return v;
}
/** An arrow head at b, coming from a. */
function head(a: Pt, b: Pt, size: number, k = 1, fixed = false): Pt[] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  // Axes: the same head whatever their length (only the size chosen with the slider changes it).
  const L = (fixed ? Math.max(size * 2.5, 12) : Math.max(size * 2.5, Math.min(14, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.16))) * k;
  return [[b[0] - L * Math.cos(ang - 0.4), b[1] - L * Math.sin(ang - 0.4)], b, [b[0] - L * Math.cos(ang + 0.4), b[1] - L * Math.sin(ang + 0.4)]];
}
const regular = (cx: number, cy: number, rx: number, ry: number, n: number, rot = -Math.PI / 2): Pt[] =>
  Array.from({ length: n }, (_, i) => [cx + rx * Math.cos(rot + (i * 2 * Math.PI) / n), cy + ry * Math.sin(rot + (i * 2 * Math.PI) / n)] as Pt);

/** The graphs that keep how they were made: tapping one opens its options again. */
export type GraphId = 'axes' | 'parabola' | 'wave' | 'fn';
export const GRAPHS = new Set<ShapeId>(['axes', 'parabola', 'wave', 'fn']);
export interface GraphSpec {
  id: GraphId;
  /** Centre, width and height of the box, and its turn (radians). */
  c: Pt; w: number; h: number; rot?: number;
  /** Line width chosen (the ticks and axes of a function are thinner). */
  size: number;
  /** Parabola opening downwards. */
  down?: boolean;
  quad?: 1 | 2 | 4; ticks?: boolean; waves?: number; fn?: string; fnRange?: FnRange; fnAxes?: boolean; headK?: number;
}

/** The strokes for a shape dragged from a to b. */
export function makeShape(id: ShapeId, a: Pt, b: Pt, base: Base): Stroke[] {
  let parts = makeParts(id, a, b, base);
  if (GRAPHS.has(id) && parts.length) {
    const graph: GraphSpec = {
      id: id as GraphId, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), size: base.size,
      ...(id === 'parabola' && b[1] < a[1] ? { down: true } : {}),
      ...(id === 'axes' ? { quad: base.quad ?? 4, ticks: base.ticks !== false, headK: base.headK } : {}),
      ...(id === 'wave' ? { waves: base.waves ?? 2 } : {}),
      ...(id === 'fn' ? { fn: base.fn ?? 'sin x', fnRange: base.fnRange ?? 'pi2', fnAxes: base.fnAxes !== false } : {}),
    };
    parts = parts.map((x) => ({ ...x, graph }));
  }
  if (parts.length < 2) return parts;
  // Several pieces (axes, solids, filled arrow heads): one drawing, erased and selected together.
  const group = Math.random().toString(36).slice(2, 10);
  return parts.map((x) => ({ ...x, group }));
}

/**
 * A graph made again from its description (after its options or its box changed), with the look of the old one
 * (colour, pen, layer…) and in the same group, so it stays one drawing.
 */
export function remakeGraph(g: GraphSpec, old: Stroke): Stroke[] {
  const { pts: _p, shape: _s, group, graph: _g, fill: _f, size: _z, ...look } = old;
  const a: Pt = [g.c[0] - g.w / 2, g.c[1] + (g.down ? g.h / 2 : -g.h / 2)], b: Pt = [g.c[0] + g.w / 2, g.c[1] + (g.down ? -g.h / 2 : g.h / 2)];
  const base: Base = { ...look, size: g.size, quad: g.quad, ticks: g.ticks, waves: g.waves, fn: g.fn, fnRange: g.fnRange, fnAxes: g.fnAxes, headK: g.headK };
  let parts = makeParts(g.id, a, b, base);
  if (g.rot) {
    const co = Math.cos(g.rot), si = Math.sin(g.rot), [cx, cy] = g.c;
    parts = parts.map((s) => {
      const pts = s.pts.slice();
      for (let i = 0; i < pts.length; i += 3) { const dx = pts[i] - cx, dy = pts[i + 1] - cy; pts[i] = r2(cx + dx * co - dy * si); pts[i + 1] = r2(cy + dx * si + dy * co); }
      return { ...s, pts, ...(s.shape ? { shape: { ...s.shape, v: s.shape.v.map(([x, y]) => [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co] as Pt) } } : {}) };
    });
  }
  const grp = parts.length > 1 ? group ?? Math.random().toString(36).slice(2, 10) : undefined;
  return parts.map((s) => { const { group: _x, ...rest } = s; return { ...rest, graph: g, ...(grp ? { group: grp } : {}) }; });
}
function makeParts(id: ShapeId, a: Pt, b: Pt, base: Base): Stroke[] {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const { head: _head, headK: _hk, quad: _q, waves: _w, ticks: _t, fn: _fn, fnRange: _fr, fnAxes: _fa, ...plain } = base;
  const hk = base.headK ?? 1;
  const st = (sh: Shape, pts: number[], extra: Partial<Stroke> = {}): Stroke => ({ ...plain, pressure: false, shape: sh, pts, ...extra });
  // Figures start upright (rot 0): turning them later shows how far they are from the page's horizontal.
  const poly = (v: Pt[], lock?: Shape['lock'], k?: number): Stroke => { const c = [...v, v[0]]; return st({ kind: 'polygon', v: c, rot: 0, ...(lock ? { lock, k } : {}) }, along(c)); };
  // A filled arrow head: a small solid triangle of its own.
  const solidHead = (h: Pt[]): Stroke => st({ kind: 'path', v: [] }, along([h[0], h[1], h[2], h[0]]), { fill: 'solid', dash: undefined, shape: { kind: 'polygon', v: [h[0], h[1], h[2], h[0]] } });
  const filled = base.head === 'filled';
  const path = (v: Pt[]): Stroke => st({ kind: 'path', v: [] }, along(v), { fill: undefined });
  switch (id) {
    case 'line': return [st({ kind: 'line', v: [a, b] }, along([a, b]), { fill: undefined })];
    // A line that is already curved (an arc through its middle), with the usual bend points to shape it further.
    case 'curve': {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = 0.28;
      const m: Pt = [(a[0] + b[0]) / 2 + ((b[1] - a[1]) / L) * L * k, (a[1] + b[1]) / 2 - ((b[0] - a[0]) / L) * L * k];
      const sh: Shape = { kind: 'line', v: [a, m, b] };
      return [st(sh, shapePoints(sh), { fill: undefined })];
    }
    // Open heads: a line with heads, adjustable like any line (ends, bend points, head size).
    case 'arrow': { if (!filled) { const sh: Shape = { kind: 'line', v: [a, b], arrow: 1, headK: hk }; return [st(sh, shapePoints(sh), { fill: undefined })]; } const hb = head(a, b, base.size, hk); return [path([a, b]), solidHead(hb)]; }
    case 'darrow': {
      if (!filled) { const sh: Shape = { kind: 'line', v: [a, b], arrow: 2, headK: hk }; return [st(sh, shapePoints(sh), { fill: undefined })]; }
      const hb = head(a, b, base.size, hk), ha = head(b, a, base.size, hk);
      return [path([a, b]), solidHead(hb), solidHead(ha)];
    }
    case 'rect': return [poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], Math.abs(w - h) < 0.5 ? 'square' : 'rect', 0)];
    case 'ellipse': { const sh: Shape = { kind: 'ellipse', v: [[x0, y0], [x1, y1]], ...(Math.abs(w - h) < 0.5 ? { lock: 'circle' as const } : {}) }; return [st(sh, along(arc(cx, cy, w / 2, h / 2, 0, Math.PI * 2, 72)))]; }
    case 'triangle': return [poly([[cx, y0], [x1, y1], [x0, y1]], 'iso', 0)];
    case 'rtriangle': return [poly([[x0, y0], [x1, y1], [x0, y1]], 'right', 2)];
    case 'rhombus': return [poly([[cx, y0], [x1, cy], [cx, y1], [x0, cy]], 'rhombus', 0)];
    case 'parallelogram': { const d = w * 0.25; return [poly([[x0 + d, y0], [x1, y0], [x1 - d, y1], [x0, y1]], 'para', 0)]; }
    case 'trapezoid': { const d = w * 0.22; return [poly([[x0 + d, y0], [x1 - d, y0], [x1, y1], [x0, y1]])]; }
    case 'pentagon': return [poly(regular(cx, cy, w / 2, h / 2, 5))];
    case 'hexagon': return [poly(regular(cx, cy, w / 2, h / 2, 6, 0))];
    case 'star': {
      const outer = regular(cx, cy, w / 2, h / 2, 5), inner = regular(cx, cy, w * 0.2, h * 0.2, 5, -Math.PI / 2 + Math.PI / 5);
      return [poly(outer.flatMap((p, i) => [p, inner[i]]))];
    }
    case 'cube': {
      const d = Math.min(w, h) * 0.3;
      const F: Pt[] = [[x0, y0 + d], [x1 - d, y0 + d], [x1 - d, y1], [x0, y1]];
      const B: Pt[] = F.map(([x, y]) => [x + d, y - d]);
      // Front face, then the visible back edges; the hidden ones dashed apart.
      return [
        path([F[0], F[1], F[2], F[3], F[0], B[0], B[1], B[2], F[2], F[1], B[1]]),
        { ...path([F[3], B[3], B[2]]), dash: true },
        { ...path([B[3], B[0]]), dash: true },
      ];
    }
    case 'cylinder': {
      const ry = Math.min(h * 0.18, w * 0.25), rx = w / 2;
      return [
        path([...arc(cx, y0 + ry, rx, ry, Math.PI, 3 * Math.PI, 64), [x0, y1 - ry], ...arc(cx, y1 - ry, rx, ry, Math.PI, 0, 40), [x1, y0 + ry]]),
        { ...path(arc(cx, y1 - ry, rx, ry, Math.PI, 2 * Math.PI, 40)), dash: true },
      ];
    }
    case 'cone': {
      const ry = Math.min(h * 0.16, w * 0.25), rx = w / 2;
      return [
        path([[cx, y0], [x0, y1 - ry], ...arc(cx, y1 - ry, rx, ry, Math.PI, 0, 40), [cx, y0]]),
        { ...path(arc(cx, y1 - ry, rx, ry, Math.PI, 2 * Math.PI, 40)), dash: true },
      ];
    }
    case 'pyramid': {
      const d = h * 0.2;
      const A: Pt = [x0, y1], B: Pt = [x1 - w * 0.25, y1], C: Pt = [x1, y1 - d], D: Pt = [x0 + w * 0.25, y1 - d], T: Pt = [cx, y0];
      return [path([A, B, C, T, A]), path([B, T]), { ...path([A, D, C]), dash: true }, { ...path([D, T]), dash: true }];
    }
    case 'axes': {
      // Axes with arrows and, if wanted, small ticks: all four quadrants, the upper two, or only the first.
      // With 1 or 2 quadrants the ticks stay outside the graph (below the x axis; left of the y axis with 1).
      const q = base.quad ?? 4;
      const ox = q === 1 ? x0 : cx, oy = q === 4 ? cy : y1;
      const X0: Pt = [x0, oy], X1: Pt = [x1, oy], Y0: Pt = [ox, y1], Y1: Pt = [ox, y0];
      const hx = head(X0, X1, base.size, hk, true), hy = head(Y0, Y1, base.size, hk, true);
      const out = [path([X0, X1, hx[0], X1, hx[2]]), path([Y0, Y1, hy[0], Y1, hy[2]])];
      if (base.ticks === false) return out;
      const step = Math.max(10, Math.min(w, h) / 10), t = Math.max(1.5, base.size * 1.3);
      // [before, after] the axis: across it with 4 quadrants, only on the outer side otherwise.
      const tx: [number, number] = q === 4 ? [t, t] : [0, t * 1.6];
      const ty: [number, number] = q === 1 ? [t * 1.6, 0] : [t, t];
      const ticks: Pt[][] = [];
      for (let x = ox + step; x < x1 - step * 0.8; x += step) ticks.push([[x, oy - tx[0]], [x, oy + tx[1]]]);
      for (let x = ox - step; x > x0 + step * 0.2; x -= step) ticks.push([[x, oy - tx[0]], [x, oy + tx[1]]]);
      for (let y = oy - step; y > y0 + step * 0.8; y -= step) ticks.push([[ox - ty[0], y], [ox + ty[1], y]]);
      for (let y = oy + step; y < y1 - step * 0.2; y += step) ticks.push([[ox - ty[0], y], [ox + ty[1], y]]);
      return [...out, ...ticks.map((v) => ({ ...path(v), size: base.size * 0.6 }))];
    }
    case 'fn': {
      // The graph of a typed formula (sin x, arctan x, x², eˣ…) in the box, with axes and ticks if wanted.
      const f = parseFn(base.fn ?? 'sin x');
      if (!f) return [];
      const [fx0, fx1] = FN_RANGES[base.fnRange ?? 'pi2'];
      const box = { x0, y0, x1, y1 };
      const g = plotFn(f, fx0, fx1, box);
      const out: Stroke[] = g.pieces.map((pc) => path(pc));
      if (base.fnAxes === false) return out;
      const px = (x: number) => x0 + ((x - fx0) / (fx1 - fx0)) * w, py = (y: number) => y1 - ((y - g.y0) / (g.y1 - g.y0)) * h;
      const ax = fx0 <= 0 && fx1 >= 0 ? px(0) : x0, ay = g.y0 <= 0 && g.y1 >= 0 ? py(0) : y1;
      const X0: Pt = [x0 - 6, ay], X1: Pt = [x1 + 12, ay], Y0: Pt = [ax, y1 + 6], Y1: Pt = [ax, y0 - 12];
      const hx = head(X0, X1, base.size * 0.8, 0.6, true), hy = head(Y0, Y1, base.size * 0.8, 0.6, true);
      const axes = [path([X0, X1, hx[0], X1, hx[2]]), path([Y0, Y1, hy[0], Y1, hy[2]])].map((a) => ({ ...a, size: base.size * 0.7 }));
      // Ticks: every π/2 for the π ranges, every whole number (or 2, 5…) otherwise.
      const step = base.fnRange === 'pi' || (base.fnRange ?? 'pi2') === 'pi2' ? Math.PI / 2 : (fx1 - fx0) <= 10 ? 1 : 2;
      const t = Math.max(1.5, base.size * 1.2), ticks: Stroke[] = [];
      for (let v = Math.ceil(fx0 / step) * step; v <= fx1 + 1e-9; v += step) if (Math.abs(v) > 1e-9) ticks.push({ ...path([[px(v), ay - t], [px(v), ay + t]]), size: base.size * 0.6 });
      // A "nice" step (1, 2, 5 × 10ⁿ) giving at most about 12 ticks, whatever the size of the values.
      const span = g.y1 - g.y0;
      const ys = !(span > 0) || !Number.isFinite(span) ? 0 : (() => { const raw = span / 12, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
      if (ys > 0 && Number.isFinite(ys)) for (let v = Math.ceil(g.y0 / ys) * ys, k = 0; v <= g.y1 + ys * 1e-9 && k < 30; v += ys, k++) if (Math.abs(v) > ys * 1e-6) ticks.push({ ...path([[ax - t, py(v)], [ax + t, py(v)]]), size: base.size * 0.6 });
      return [...axes, ...ticks, ...out];
    }
    case 'parabola': {
      // Opening up from the drag direction: drawn downwards it opens down.
      const up = b[1] >= a[1];
      const v: Pt[] = [];
      for (let i = 0; i <= 48; i++) { const u = -1 + (2 * i) / 48; v.push([cx + (u * w) / 2, up ? y1 - (1 - u * u) * h : y0 + (1 - u * u) * h]); }
      return [path(v)];
    }
    case 'wave': {
      const v: Pt[] = [];
      const n = Math.max(0.5, base.waves ?? 2), steps = Math.max(48, Math.round(48 * n));
      for (let i = 0; i <= steps; i++) { const u = i / steps; v.push([x0 + u * w, cy - (Math.sin(u * Math.PI * 2 * n) * h) / 2]); }
      return [path(v)];
    }
  }
}

/** Small preview drawing for the picker (SVG path in a 24×24 box). */
export function shapeIconPath(id: ShapeId): string {
  const toD = (s: Stroke[]) => s.map((k) => { const p = k.pts; let d = `M${p[0]} ${p[1]}`; for (let i = 3; i < p.length; i += 3) d += `L${p[i]} ${p[i + 1]}`; return d; }).join('');
  const box: [Pt, Pt] = LINES.has(id) ? [[3, 19], [21, 5]] : [[3, 4], [21, 20]];
  return toD(makeShape(id, box[0], box[1], { tool: 'pen', color: 'ink', size: 0.6 }));
}
export const isBoxed = (id: ShapeId) => BOXED.has(id);

// ---- rows of hand-drawn dashes become one tidy dashed line ----
export interface DashChain {
  strokes: Stroke[]; merged: Stroke | null; last: number;
  /** The rhythm, fixed when the line is first made (dash and gap, or the gap between dots). */
  pat?: number[];
}

const chord = (s: Stroke) => { const p = s.pts, n = p.length; return { a: [p[0], p[1]] as Pt, b: [p[n - 3], p[n - 2]] as Pt }; };
/** A short, straight stroke: a dash. */
export function isDash(s: Stroke): boolean {
  if (s.shape || s.dash || s.dashPat || s.tool === 'highlighter' || s.tool === 'tape' || s.pts.length < 6) return false;
  const { a, b } = chord(s), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 2 || L > Math.max(40, s.size * 20)) return false;
  for (let i = 0; i < s.pts.length; i += 3) {
    const x = s.pts[i], y = s.pts[i + 1];
    const d = Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / L;
    if (d > Math.max(1.5, L * 0.18)) return false;
  }
  return true;
}
/** A tiny mark (a tap or a very short touch): a dot of a dotted row. */
export function isDot(s: Stroke): boolean {
  if (s.shape || s.dash || s.dashPat || s.tool === 'highlighter' || s.tool === 'tape') return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
  return Math.hypot(x1 - x0, y1 - y0) < Math.max(3, s.size * 2.5);
}
const center = (s: Stroke): Pt => {
  let x = 0, y = 0; const n = s.pts.length / 3;
  for (let i = 0; i < s.pts.length; i += 3) { x += s.pts[i]; y += s.pts[i + 1]; }
  return [x / n, y / n];
};

/**
 * A new dash or dot continues the row when it has the same pen, lies on the same line and follows the previous
 * mark at a gap like the others. A row of 3 or more becomes one straight line: dashed, dotted, or dash-dot when
 * dashes and dots alternate. The rhythm is fixed by the first marks (later ones only make the line longer, the
 * last dash may come out shorter); dots and line are as thick as the pen.
 */
export function extendDashes(chain: DashChain, d: Stroke, now: number): Stroke | null {
  const fresh = () => { chain.strokes = [d]; chain.merged = null; chain.pat = undefined; chain.last = now; return null; };
  const dot = isDot(d);
  if (!dot && !isDash(d)) { chain.strokes = []; chain.merged = null; chain.pat = undefined; return null; }
  const first = chain.strokes[0], prev = chain.strokes[chain.strokes.length - 1];
  if (!first || now - chain.last > (chain.merged ? 60000 : 4000) || first.tool !== d.tool || first.color !== d.color || Math.abs(first.size - d.size) > 0.01) return fresh();
  // Each mark as a piece of the line: a dash from start to end, a dot as a single point.
  const seg = (s: Stroke) => (isDot(s) ? { a: center(s), b: center(s), dot: true } : { ...chord(s), dot: false });
  const tol = Math.max(3, d.size * 3);
  const m = seg(d), p = seg(prev), f = seg(first);
  // Direction of the row: through the marks so far (or from the only mark towards the new one).
  let A: Pt = f.a, B: Pt = chain.strokes.length > 1 ? p.b : f.dot ? m.a : f.b;
  if (chain.strokes.length === 1 && f.dot) A = f.a;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 1) return fresh();
  const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
  const off = (q: Pt) => Math.abs((q[0] - A[0]) * uy - (q[1] - A[1]) * ux);
  const along = (q: Pt) => (q[0] - A[0]) * ux + (q[1] - A[1]) * uy;
  if (!m.dot) {
    const dl = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
    // A dash may be drawn either way: put it in the row's direction.
    const dir = ((m.b[0] - m.a[0]) * ux + (m.b[1] - m.a[1]) * uy) / dl;
    if (Math.abs(dir) < Math.cos((14 * Math.PI) / 180)) return fresh();
    if (dir < 0) { const t = m.a; m.a = m.b; m.b = t; }
  }
  const gap = along(m.a) - along(p.b);
  const lens = chain.strokes.map(seg).map((x) => Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]));
  const unit = Math.max(Math.max(...lens, Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1])), d.size * 4, 6);
  if (off(m.a) > tol || off(m.b) > tol || gap < 0.5 || gap > Math.max(unit * 3, 40)) return fresh();
  chain.strokes.push(d); chain.last = now;
  // Three dots are an ellipsis ("...") written with the words: they stay dots, exactly where they were put.
  // A dotted line needs at least four; dashes (or dashes and dots) three.
  if (chain.strokes.length < (chain.strokes.every(isDot) ? 4 : 3)) return null;
  const all = chain.strokes.map(seg);
  // Keep each mark's direction along the row.
  for (const x of all) if (!x.dot && along(x.b) < along(x.a)) { const t = x.a; x.a = x.b; x.b = t; }
  const dots = all.filter((x) => x.dot).length;
  const kind: 'dot' | 'dash' | 'dashdot' = dots === all.length ? 'dot' : dots === 0 ? 'dash' : 'dashdot';
  // A mixed row must alternate (no two dashes or dots side by side once both appear).
  if (kind === 'dashdot' && all.some((x, i) => i > 0 && x.dot === all[i - 1].dot)) { chain.strokes = [d]; chain.merged = null; chain.pat = undefined; return null; }
  const gaps = all.slice(1).map((x, i) => Math.max(0.5, along(x.a) - along(all[i].b)));
  const avg = (v: number[]) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);
  const dashLens = all.filter((x) => !x.dot).map((x) => Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]));
  const r2 = (v: number) => Math.round(v * 100) / 100;
  if (!chain.pat) {
    if (kind === 'dot') chain.pat = [0.001, r2(avg(gaps))];
    else if (kind === 'dash') chain.pat = [r2(avg(dashLens)), r2(avg(gaps))];
    else chain.pat = [r2(avg(dashLens)), r2(avg(gaps)), 0.001, r2(avg(gaps))];
  }
  const start = all[0].a, endAlong = along(all[all.length - 1].b);
  const P: Pt = [start[0], start[1]], Q: Pt = [A[0] + ux * endAlong, A[1] + uy * endAlong];
  const pts: number[] = [];
  for (let i = 0; i <= 8; i++) pts.push(r2(P[0] + ((Q[0] - P[0]) * i) / 8), r2(P[1] + ((Q[1] - P[1]) * i) / 8), 0.5);
  const { pts: _p, ...rest } = first;
  return { ...rest, pressure: false, pts, shape: { kind: 'line', v: [P, Q] }, cap: 'round', ...(kind === 'dot' ? { dash: 'dot' as const } : kind === 'dashdot' ? { dash: 'dashdot' as const } : {}), dashPat: chain.pat };
}

// ---- gestures with the pen ----
/** Back-and-forth zig-zag over something: a scribble that erases. */
export function isScribble(s: Stroke): boolean {
  const p = s.pts, n = p.length / 3;
  if (n < 12 || s.shape || s.tool === 'highlighter' || s.tool === 'tape') return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, p[i * 3]); x1 = Math.max(x1, p[i * 3]); y0 = Math.min(y0, p[i * 3 + 1]); y1 = Math.max(y1, p[i * 3 + 1]); }
  const span = Math.max(x1 - x0, y1 - y0);
  if (span <= 6) return false;
  // The zigs are counted on the path without its shake: a digit written with a shaky hand (an 8, a 6, a small ³) turns
  // back many times over a tiny distance, a scribble goes back and forth across the whole of what it covers.
  // (Not more than a tenth of the narrow side: a wide scribble over a line goes back and forth almost on itself.)
  const sv = simplify(P(s), Math.max(0.5, Math.min(span * 0.07, Math.min(x1 - x0, y1 - y0) * 0.1)));
  // The path in runs that keep about the same direction; tiny wiggles between them are left out.
  const runs: { x: number; y: number; l: number }[] = [];
  let len = 0;
  for (let i = 1; i < sv.length; i++) {
    const dx = sv[i][0] - sv[i - 1][0], dy = sv[i][1] - sv[i - 1][1], l = Math.hypot(dx, dy);
    len += l;
    if (!l) continue;
    const r = runs[runs.length - 1];
    if (r && (r.x * dx + r.y * dy) / (Math.hypot(r.x, r.y) * l) > 0.64) { r.x += dx; r.y += dy; r.l += l; } else runs.push({ x: dx, y: dy, l });
  }
  const long = runs.filter((r) => r.l >= span * 0.12);
  let rev = 0;
  // A sharp turn back (more than ~130°) between two long zigs.
  for (let i = 1; i < long.length; i++) {
    const a = long[i - 1], b = long[i];
    if (a.l >= span * 0.3 && b.l >= span * 0.3 && (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)) < -0.64) rev++;
  }
  return rev >= 4 && len > span * 3;
}
/** Strokes a scribble goes over (most of their points inside its area): what it erases. */
export function scribbled(s: Stroke, others: Stroke[]): Stroke[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
  const m = s.size * 2;
  return others.filter((o) => {
    if (o === s) return false;
    let inside = 0; const n = o.pts.length / 3;
    for (let i = 0; i < o.pts.length; i += 3) if (o.pts[i] >= x0 - m && o.pts[i] <= x1 + m && o.pts[i + 1] >= y0 - m && o.pts[i + 1] <= y1 + m) inside++;
    return inside / n >= 0.6;
  });
}
/** Going round and round on one spot: a filled dot as big as the circles (it can be resized afterwards). */
export function asDot(s: Stroke, others: Stroke[]): Stroke | null {
  const p = s.pts, n = p.length / 3;
  if (n < 10 || s.shape || s.tool === 'highlighter' || s.tool === 'tape') return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, turnSum = 0, pa: number | null = null;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (i) {
      const dx = x - p[i * 3 - 3], dy = y - p[i * 3 - 2];
      if (Math.hypot(dx, dy) < 0.4) continue;
      const a = Math.atan2(dy, dx);
      if (pa !== null) { let d = a - pa; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turnSum += d; }
      pa = a;
    }
  }
  const w = x1 - x0, h = y1 - y0, dia = Math.max(w, h);
  // At least two whole turns, roughly round, at most ~12 mm across, and not around something already written
  // (going twice round a word to underline it must stay a circle).
  // A tiny one needs only a turn and a quarter (a quick "twirl" on one spot is a dot too).
  // Small letters written quickly ("e", "o", "ee", "@") also turn a lot: a dot needs two whole turns, roughly
  // round, and each half of the movement must go round the same spot (a word moves on to the side).
  if (Math.abs(turnSum) < 4 * Math.PI || dia > 46 || Math.min(w, h) < dia * 0.6) return null;
  const half = (from: number, to: number) => {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    for (let i = from; i < to; i++) { a0 = Math.min(a0, p[i * 3]); a1 = Math.max(a1, p[i * 3]); b0 = Math.min(b0, p[i * 3 + 1]); b1 = Math.max(b1, p[i * 3 + 1]); }
    return (a1 - a0) >= w * 0.7 && (b1 - b0) >= h * 0.7;
  };
  if (!half(0, n >> 1) || !half(n >> 1, n)) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = dia / 2 + s.size / 2;
  if (others.some((o) => o !== s && o.pts.some((_, i) => i % 3 === 0 && Math.hypot(o.pts[i] - cx, o.pts[i + 1] - cy) < r * 0.8))) return null;
  const sh: Shape = { kind: 'ellipse', v: [[cx - r, cy - r], [cx + r, cy + r]] };
  const pts: number[] = [];
  for (let i = 0; i <= 48; i++) { const t = (i / 48) * Math.PI * 2; pts.push(Math.round((cx + r * Math.cos(t)) * 100) / 100, Math.round((cy + r * Math.sin(t)) * 100) / 100, 0.5); }
  const { pts: _p, ...rest } = s;
  return { ...rest, pressure: false, size: Math.min(s.size, r * 0.5), shape: sh, pts, fill: 'solid' };
}

/**
 * The head of an arrow drawn as a separate stroke: a small "V" (or "<") whose point touches the end of a
 * straight line just drawn. The line becomes an arrow (editable like any line); the V goes away.
 */
export function arrowHead(v: Stroke, others: Stroke[]): { line: Stroke; arrow: Stroke } | null {
  const pts: Pt[] = [];
  for (let i = 0; i < v.pts.length; i += 3) pts.push([v.pts[i], v.pts[i + 1]]);
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (size < 4) return null;
  const sv = simplify(pts, size * 0.12);
  if (sv.length !== 3) return null;
  const [p, apex, q] = sv;
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const a1 = Math.atan2(p[1] - apex[1], p[0] - apex[0]), a2 = Math.atan2(q[1] - apex[1], q[0] - apex[0]);
  let open = Math.abs(a1 - a2); if (open > Math.PI) open = 2 * Math.PI - open;
  if (open < (20 * Math.PI) / 180 || open > (140 * Math.PI) / 180) return null;
  // Both arms really drawn (not the wobble of a small minus sign).
  if (Math.min(Math.hypot(p[0] - apex[0], p[1] - apex[1]), Math.hypot(q[0] - apex[0], q[1] - apex[1])) < Math.max(3, size * 0.25)) return null;
  // Two arms of about the same length: a 1 with its flag (the bound of ∫ written at its top) is a short arm and a long one.
  { const l1 = d(p, apex), l2 = d(q, apex); if (Math.min(l1, l2) < Math.max(l1, l2) * 0.45) return null; }
  // The line: one of the last few strokes, straight or gently curved, with an end at the V's point.
  for (const s of others.slice(-4).reverse()) {
    if (s.tool === 'tape') continue;
    let line: Pt[] | null = null;
    if (s.shape && s.shape.kind === 'line' && !s.shape.arrow) line = s.shape.v;
    else if (!s.shape) {
      const sp: Pt[] = [];
      for (let i = 0; i < s.pts.length; i += 3) sp.push([s.pts[i], s.pts[i + 1]]);
      if (sp.length < 2) continue;
      const a0 = sp[0], b0 = sp[sp.length - 1], L0 = d(a0, b0);
      if (L0 < 8) continue;
      // How far the stroke bends away from the straight line between its ends.
      let far = 0, fi = 0;
      for (let i = 0; i < sp.length; i++) { const o = segOff(sp[i], a0, b0); if (o > far) { far = o; fi = i; } }
      if (far < L0 * 0.1) line = [a0, b0];
      else if (far < L0 * 0.6 && smoothTurn(sp)) line = [a0, sp[fi], b0]; // a curved arrow: one bend point
      else continue;
    }
    if (!line) continue;
    const a = line[0], b = line[line.length - 1], L = d(a, b);
    // The head is much smaller than the line. In handwriting a "(" or the stroke of a 5 is only a little longer
    // than the next sign (a 3, a 1): with a looser rule "(3" or "log(1" became an arrow and the 3 went away.
    if (L < 16 || L < size * 2.5 || size > Math.max(60, L * 0.4)) continue;
    const reach = Math.max(5, size * 0.6);
    const tipEnd = d(b, apex) <= reach ? 1 : d(a, apex) <= reach ? 0 : -1;
    if (tipEnd < 0) continue;
    const ordered = tipEnd ? line : [...line].reverse();
    const tip = ordered[ordered.length - 1], before = ordered[ordered.length - 2];
    // Both barbs point back along the last part of the line.
    const Lt = d(before, tip), ux = (tip[0] - before[0]) / Lt, uy = (tip[1] - before[1]) / Lt;
    const back = (r: Pt) => ((r[0] - apex[0]) * ux + (r[1] - apex[1]) * uy) / Math.max(1e-6, d(r, apex)) < -0.15;
    if (!back(p) || !back(q)) continue;
    const shape: Shape = { kind: 'line', v: ordered.length === 2 ? [ordered[0], snapLine(ordered[0], tip)] : ordered, arrow: 1 };
    return { line: s, arrow: { ...s, shape, pts: shapePoints(shape), pressure: false } };
  }
  return null;
}
/** Distance of p from the segment a–b. */
function segOff(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** A stroke that turns gently one way (an arc), not a zigzag. */
function smoothTurn(sp: Pt[]) {
  const s = simplify(sp, Math.hypot(sp[0][0] - sp[sp.length - 1][0], sp[0][1] - sp[sp.length - 1][1]) * 0.04);
  let sign = 0;
  for (let i = 1; i < s.length - 1; i++) {
    const c = (s[i][0] - s[i - 1][0]) * (s[i + 1][1] - s[i][1]) - (s[i][1] - s[i - 1][1]) * (s[i + 1][0] - s[i][0]);
    const sg = Math.sign(c);
    if (sg && sign && sg !== sign) return false;
    if (sg) sign = sg;
  }
  return true;
}

// ---- arrows drawn by hand (1.9.04): in one go, line + V, line + two short strokes, line with one barb + the other ----
const P = (s: Stroke): Pt[] => { const o: Pt[] = []; for (let i = 0; i < s.pts.length; i += 3) o.push([s.pts[i], s.pts[i + 1]]); return o; };
const dd = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plen = (p: Pt[]) => p.reduce((t, q, i) => (i ? t + dd(p[i - 1], q) : 0), 0);
/** A line-like stroke: straight → its two ends; bending gently one way → ends and the farthest point; else null. */
function shaftLine(sp: Pt[]): Pt[] | null {
  if (sp.length < 2) return null;
  const a0 = sp[0], b0 = sp[sp.length - 1], L0 = dd(a0, b0);
  if (L0 < 8) return null;
  let far = 0, fi = 0;
  for (let i = 0; i < sp.length; i++) { const o = segOff(sp[i], a0, b0); if (o > far) { far = o; fi = i; } }
  if (far < L0 * 0.1) return [a0, b0];
  if (far < L0 * 0.6 && smoothTurn(sp) && !sharpTurn(sp)) return [a0, sp[fi], b0];
  return null;
}
/** Somewhere the stroke turns back sharply (more than ~100°): a corner, not an arc. */
function sharpTurn(sp: Pt[]) {
  const s = simplify(sp, Math.max(1, dd(sp[0], sp[sp.length - 1]) * 0.04));
  for (let i = 1; i < s.length - 1; i++) {
    const a = [s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]], b = [s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1]];
    const c = (a[0] * b[0] + a[1] * b[1]) / ((Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1])) || 1);
    if (c < -0.17) return true;
  }
  return false;
}
/** A short, almost straight stroke (one barb of a head): its two ends. */
function barb(s: Stroke): [Pt, Pt] | null {
  if (s.shape || s.tool === 'tape' || s.tool === 'highlighter') return null;
  const p = P(s);
  if (p.length < 2) return null;
  const a = p[0], b = p[p.length - 1], l = dd(a, b);
  if (l < 2.5) return null;
  if (Math.max(...p.map((q) => segOff(q, a, b))) > Math.max(1.2, l * 0.22)) return null;
  return [a, b];
}
/** The segment a–b (a: its end at the tip) crosses the polyline well along its length: a bar across a stem, not a barb
 *  that starts a little before the tip. */
function crossesAway(a: Pt, b: Pt, line: Pt[]) {
  const side = (p: Pt, q: Pt, x: Pt) => (q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]);
  for (let i = 1; i < line.length; i++) {
    const c = line[i - 1], d = line[i];
    if (side(c, d, a) * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) / (side(c, d, a) - side(c, d, b)) > 0.4) return true;
  }
  return false;
}
/** Do these points make the head of an arrow whose tip is T, coming along u: each goes back from the tip, at an
 *  angle, one on each side, not too far and not too close. */
function headOk(T: Pt, u: Pt, pts: Pt[], shaftLen: number) {
  let left = false, right = false;
  for (const q of pts) {
    const vx = q[0] - T[0], vy = q[1] - T[1], d = Math.hypot(vx, vy);
    if (d < Math.max(2.5, shaftLen * 0.05) || d > Math.max(12, shaftLen * 0.7)) return false;
    const along = (vx * u[0] + vy * u[1]) / d;
    if (along > -0.25 || along < -0.9995) return false;
    if (u[0] * vy - u[1] * vx > 0) left = true; else right = true;
  }
  return left && right;
}
/** The direction at the end of a shaft (from the line's last stretch). */
const dirAt = (line: Pt[]): Pt => { const a = line[line.length - 2], b = line[line.length - 1], l = dd(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
/** The arrow made from a shaft (tip last), as an editable line with its head. */
function arrowFrom(line: Pt[], like: Stroke): Stroke {
  const shape: Shape = { kind: 'line', v: line.length === 2 ? [line[0], snapLine(line[0], line[1])] : line, arrow: 1 };
  const { shape: _s, ...rest } = like;
  return { ...rest, shape, pts: shapePoints(shape), pressure: false };
}
/** For a curved shaft the direction near the tip: from the bend point would be too far back; use the stroke's last part. */
function tipDir(sp: Pt[], tip: Pt, L: number): Pt {
  let k = sp.length - 1;
  while (k > 0 && dd(sp[k], tip) < L * 0.2) k--;
  const a = sp[k], l = dd(a, tip) || 1;
  return [(tip[0] - a[0]) / l, (tip[1] - a[1]) / l];
}
/** An arrow drawn without lifting the pen: the shaft, then the head at its end (one barb, back to the tip, the other). */
export function arrowStroke(s: Stroke): Shape | null {
  if (s.shape || s.tool === 'tape' || s.tool === 'highlighter') return null;
  const pts = P(s);
  if (pts.length < 6) return null;
  const total = plen(pts);
  if (total < 22) return null;
  for (const seq of [pts, [...pts].reverse()]) {
    // The tip: the last point of the shaft, after which the pen stays near it (the head).
    const simp = simplify(seq, Math.max(1.2, total * 0.025));
    for (let ti = 1; ti <= simp.length - 3; ti++) {
      const T = simp[ti];
      const headPts = simp.slice(ti + 1);
      const ti0 = seq.findIndex((q) => q[0] === T[0] && q[1] === T[1]);
      if (ti0 < 3) continue;
      const shaftPts = seq.slice(0, ti0 + 1);
      const line = shaftLine(shaftPts);
      if (!line) continue;
      const sl = plen(shaftPts);
      if (sl < 18) continue;
      const u = line.length === 2 ? dirAt(line) : tipDir(shaftPts, T, sl);
      // The barbs: the head points farthest from the tip on each side (the returns to the tip are skipped).
      // At the tip the pen turns back sharply into the first barb.
      { const h0 = headPts[0], l0 = dd(h0, T) || 1; if (((h0[0] - T[0]) * u[0] + (h0[1] - T[1]) * u[1]) / l0 > -0.2) continue; }
      // A head is a few straight strokes (barb, back, barb), not a loop (the round part of a 9 or a 6).
      if (headPts.length > 5 || plen(seq.slice(ti0)) > Math.max(...headPts.map((q) => dd(q, T))) * 5) continue;
      const far0 = headPts.filter((q) => dd(q, T) >= Math.max(2.5, sl * 0.05));
      if (far0.length < 2) continue;
      const hs = Math.max(...far0.map((q) => dd(q, T)));
      // The ends of the barbs: the farthest point on each side of the shaft (returns to the tip are not barbs).
      const side = (q: Pt) => u[0] * (q[1] - T[1]) - u[1] * (q[0] - T[0]) > 0;
      const pickFar = (want: boolean) => far0.filter((q) => side(q) === want).sort((a, b) => dd(b, T) - dd(a, T))[0];
      const far = [pickFar(true), pickFar(false)].filter((q): q is Pt => !!q);
      if (far.length < 2) continue;
      if (hs > sl * 0.4) continue; // the shaft at least 2.5 times the head (the loop of a 9 and its tail are not an arrow)
      // Between the two barbs the pen comes back to the tip (barb, tip, barb). A loop goes round without coming back:
      // a small 9 written fast, read from its tail up, was a shaft with its loop as the head (tablet, 14 Dec).
      {
        const rest = seq.slice(ti0), at = (q: Pt) => rest.reduce((bi, r, i) => (dd(r, q) < dd(rest[bi], q) ? i : bi), 0);
        const [i0, i1] = [at(far[0]), at(far[1])].sort((a, b) => a - b);
        const back = Math.min(...rest.slice(i0, i1 + 1).map((r) => dd(r, T)));
        if (back > Math.min(dd(far[0], T), dd(far[1], T)) * 0.5) continue;
      }
      if (!headOk(T, u, far, sl)) continue;
      return { kind: 'line', v: line.length === 2 ? [line[0], snapLine(line[0], T)] : [line[0], line[1], T], arrow: 1 };
    }
  }
  return null;
}
/**
 * The pen was lifted: is the last stroke (with the one or two before it) a hand-drawn arrow? Returns the strokes to
 * take away and the neat arrow to put in their place, or null. Handled: an arrow in one stroke; a line and then a V;
 * a line and then two short strokes; a line ending with one barb and then the other barb. Lines may be curved.
 */
export function handArrow(s: Stroke, others: Stroke[]): { remove: Stroke[]; add: Stroke } | null {
  if (s.tool === 'tape' || s.tool === 'highlighter' || s.shape) return null;
  const ah = arrowHead(s, others);
  if (ah) return { remove: [ah.line], add: ah.arrow };
  const one = arrowStroke(s);
  if (one) { const { shape: _s, ...rest } = s; return { remove: [], add: { ...rest, shape: one, pts: shapePoints(one), pressure: false } }; }
  const bb = barb(s);
  if (!bb) return null;
  const recent = others.slice(-4).reverse().filter((o) => o.tool !== 'tape');
  const reach = (L: number) => Math.max(4, L * 0.12);
  for (const o of recent) {
    // A line with one barb already at its end, and now the other one.
    if (!o.shape) {
      const sp = P(o);
      const simp = simplify(sp, Math.max(1.2, plen(sp) * 0.025));
      if (simp.length >= 3) {
        const T = simp[simp.length - 2], b1 = simp[simp.length - 1];
        const ti0 = sp.findIndex((q) => q[0] === T[0] && q[1] === T[1]);
        const shaftPts = sp.slice(0, ti0 + 1);
        const line = ti0 > 2 ? shaftLine(shaftPts) : null;
        if (line) {
          const sl = plen(shaftPts), u = line.length === 2 ? dirAt(line) : tipDir(shaftPts, T, sl);
          const [e0, e1] = dd(bb[0], T) < dd(bb[1], T) ? bb : [bb[1], bb[0]];
          if (sl >= 18 && dd(e0, T) <= reach(sl) && dd(b1, T) <= sl * 0.6 && Math.min(dd(b1, T), dd(e1, T)) >= Math.max(dd(b1, T), dd(e1, T)) * 0.45 && headOk(T, u, [b1, e1], sl)) {
            const v = line.length === 2 ? [line[0], snapLine(line[0], T)] : [line[0], line[1], T];
            return { remove: [o], add: arrowFrom(v, o) };
          }
        }
      }
    }
    // A line, one short stroke at its end, and now the other: the head in two pieces.
    const ob = barb(o);
    if (!ob) continue;
    for (const l of recent) {
      if (l === o) continue;
      let line: Pt[] | null = null;
      if (l.shape && l.shape.kind === 'line' && !l.shape.arrow) line = l.shape.v;
      else if (!l.shape) line = shaftLine(P(l));
      if (!line) continue;
      const L = plen(line);
      // As long as for a head in one stroke or a V: the long stroke of a small y with its arm and the l after it
      // (Taylor written small) is not a line with two barbs.
      if (L < 16) continue;
      for (const [ord, rev] of [[line, false], [[...line].reverse(), true]] as [Pt[], boolean][]) {
        const T = ord[ord.length - 1];
        const near = (e: [Pt, Pt]) => (dd(e[0], T) < dd(e[1], T) ? e : [e[1], e[0]] as [Pt, Pt]);
        const [s0, s1] = near(bb), [o0, o1] = near(ob);
        if (dd(s0, T) > reach(L) || dd(o0, T) > reach(L)) continue;
        if (Math.max(dd(s1, T), dd(o1, T)) > L * 0.6) continue;
        // Two barbs of about the same length (the short arm of a y and the l after it are not a head).
        if (Math.min(dd(s1, T), dd(o1, T)) < Math.max(dd(s1, T), dd(o1, T)) * 0.45) continue;
        const u = l.shape || ord.length === 2 ? dirAt(ord) : tipDir(rev ? P(l).reverse() : P(l), T, L);
        if (!headOk(T, u, [s1, o1], L)) continue;
        // A barb goes back from the tip, it does not cross the line further down (the bar of an f across its stem,
        // with the prime of f′ as the other barb, 14 Dec).
        const shaft = l.shape ? ord : P(l);
        if ([[s0, s1], [o0, o1]].some(([e0, e1]) => crossesAway(e0, e1, shaft))) continue;
        return { remove: [o, l], add: arrowFrom(ord, l) };
      }
    }
  }
  return null;
}
