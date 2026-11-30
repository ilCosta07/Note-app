// The Shapes tool: pick a shape (figure, arrow, solid, graph) and drag it out on the page.
// Every shape becomes ordinary ink strokes, so it can be erased, selected with the lasso, moved,
// recoloured and resized like anything written by hand. Simple shapes (line, polygons, ellipse)
// keep their geometry, so a tap with the lasso still edits their corners.
import type { Pt, Shape } from './geometry';
import type { Stroke } from './ink';
import { $t } from './i18n';

export type ShapeId =
  | 'line' | 'arrow' | 'darrow' | 'rect' | 'ellipse' | 'triangle' | 'rtriangle' | 'rhombus' | 'parallelogram'
  | 'trapezoid' | 'pentagon' | 'hexagon' | 'star' | 'cube' | 'cylinder' | 'cone' | 'pyramid' | 'axes' | 'parabola' | 'wave';

export const SHAPE_GROUPS: { name: string; ids: ShapeId[] }[] = [
  { name: $t("Linee e frecce"), ids: ['line', 'arrow', 'darrow'] },
  { name: $t("Figure"), ids: ['rect', 'ellipse', 'triangle', 'rtriangle', 'rhombus', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'star'] },
  { name: $t("Solidi"), ids: ['cube', 'cylinder', 'cone', 'pyramid'] },
  { name: $t("Grafici"), ids: ['axes', 'parabola', 'wave'] },
];

export const shapeLabel = (id: ShapeId): string => ({
  line: $t("Linea"), arrow: $t("Freccia"), darrow: $t("Freccia doppia"), rect: $t("Rettangolo"), ellipse: $t("Cerchio ed ellisse"),
  triangle: $t("Triangolo"), rtriangle: $t("Triangolo rettangolo"), rhombus: $t("Rombo"), parallelogram: $t("Parallelogramma"),
  trapezoid: $t("Trapezio"), pentagon: $t("Pentagono"), hexagon: $t("Esagono"), star: $t("Stella"), cube: $t("Cubo"),
  cylinder: $t("Cilindro"), cone: $t("Cono"), pyramid: $t("Piramide"), axes: $t("Assi cartesiani"), parabola: $t("Parabola"), wave: $t("Sinusoide"),
}[id]);

/** Shapes drawn from corner to corner, kept as wide as tall when you are close to it (square, circle…). */
const BOXED = new Set<ShapeId>(['rect', 'ellipse', 'triangle', 'rtriangle', 'rhombus', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'star', 'cube', 'cylinder', 'cone', 'pyramid', 'axes', 'parabola', 'wave']);
const LINES = new Set<ShapeId>(['line', 'arrow', 'darrow']);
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

type Base = Omit<Stroke, 'pts' | 'shape'> & { head?: 'open' | 'filled' };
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
function head(a: Pt, b: Pt, size: number): Pt[] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const L = Math.max(size * 5, Math.min(26, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.3));
  return [[b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45)], b, [b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45)]];
}
const regular = (cx: number, cy: number, rx: number, ry: number, n: number, rot = -Math.PI / 2): Pt[] =>
  Array.from({ length: n }, (_, i) => [cx + rx * Math.cos(rot + (i * 2 * Math.PI) / n), cy + ry * Math.sin(rot + (i * 2 * Math.PI) / n)] as Pt);

/** The strokes for a shape dragged from a to b. */
export function makeShape(id: ShapeId, a: Pt, b: Pt, base: Base): Stroke[] {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const { head: _head, ...plain } = base;
  const st = (sh: Shape, pts: number[], extra: Partial<Stroke> = {}): Stroke => ({ ...plain, pressure: false, shape: sh, pts, ...extra });
  // Figures start upright (rot 0): turning them later shows how far they are from the page's horizontal.
  const poly = (v: Pt[], lock?: Shape['lock'], k?: number): Stroke => { const c = [...v, v[0]]; return st({ kind: 'polygon', v: c, rot: 0, ...(lock ? { lock, k } : {}) }, along(c)); };
  // A filled arrow head: a small solid triangle of its own.
  const solidHead = (h: Pt[]): Stroke => st({ kind: 'path', v: [] }, along([h[0], h[1], h[2], h[0]]), { fill: 'solid', dash: undefined, shape: { kind: 'polygon', v: [h[0], h[1], h[2], h[0]] } });
  const filled = base.head === 'filled';
  const path = (v: Pt[]): Stroke => st({ kind: 'path', v: [] }, along(v), { fill: undefined });
  switch (id) {
    case 'line': return [st({ kind: 'line', v: [a, b] }, along([a, b]), { fill: undefined })];
    case 'arrow': { const hb = head(a, b, base.size); return filled ? [path([a, b]), solidHead(hb)] : [path([a, b, hb[0], b, hb[2]])]; }
    case 'darrow': {
      const hb = head(a, b, base.size), ha = head(b, a, base.size);
      return filled ? [path([a, b]), solidHead(hb), solidHead(ha)] : [path([ha[0], a, ha[2], a, b, hb[0], b, hb[2]])];
    }
    case 'rect': return [poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], Math.abs(w - h) < 0.5 ? 'square' : 'rect', 0)];
    case 'ellipse': { const sh: Shape = { kind: 'ellipse', v: [[x0, y0], [x1, y1]] }; return [st(sh, along(arc(cx, cy, w / 2, h / 2, 0, Math.PI * 2, 72)))]; }
    case 'triangle': return [poly([[cx, y0], [x1, y1], [x0, y1]], 'iso', 0)];
    case 'rtriangle': return [poly([[x0, y0], [x1, y1], [x0, y1]], 'right', 2)];
    case 'rhombus': return [poly([[cx, y0], [x1, cy], [cx, y1], [x0, cy]])];
    case 'parallelogram': { const d = w * 0.25; return [poly([[x0 + d, y0], [x1, y0], [x1 - d, y1], [x0, y1]])]; }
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
      // x and y axes through the middle, with arrows and small ticks.
      const X0: Pt = [x0, cy], X1: Pt = [x1, cy], Y0: Pt = [cx, y1], Y1: Pt = [cx, y0];
      const hx = head(X0, X1, base.size), hy = head(Y0, Y1, base.size);
      const out = [path([X0, X1, hx[0], X1, hx[2]]), path([Y0, Y1, hy[0], Y1, hy[2]])];
      const step = Math.max(10, Math.min(w, h) / 10), t = Math.max(2, base.size * 2);
      const ticks: Pt[][] = [];
      for (let x = cx + step; x < x1 - step * 0.8; x += step) ticks.push([[x, cy - t], [x, cy + t]]);
      for (let x = cx - step; x > x0 + step * 0.2; x -= step) ticks.push([[x, cy - t], [x, cy + t]]);
      for (let y = cy - step; y > y0 + step * 0.8; y -= step) ticks.push([[cx - t, y], [cx + t, y]]);
      for (let y = cy + step; y < y1 - step * 0.2; y += step) ticks.push([[cx - t, y], [cx + t, y]]);
      return [...out, ...ticks.map((v) => ({ ...path(v), size: base.size * 0.7 }))];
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
      for (let i = 0; i <= 96; i++) { const u = i / 96; v.push([x0 + u * w, cy - (Math.sin(u * Math.PI * 4) * h) / 2]); }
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
export interface DashChain { strokes: Stroke[]; merged: Stroke | null; last: number }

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
/**
 * A new dash continues the row when it has the same pen, lies on the same line and follows the previous one at
 * a gap like the others. Returns the row (3 or more dashes) as one straight line with the same rhythm, or null.
 */
export function extendDashes(chain: DashChain, d: Stroke, now: number): Stroke | null {
  const fresh = () => { chain.strokes = [d]; chain.merged = null; chain.last = now; return null; };
  if (!isDash(d)) { chain.strokes = []; chain.merged = null; return null; }
  const first = chain.strokes[0], prev = chain.strokes[chain.strokes.length - 1];
  if (!first || now - chain.last > 4000 || first.tool !== d.tool || first.color !== d.color || Math.abs(first.size - d.size) > 0.01) return fresh();
  // Line through the row so far (or through the first dash), in the drawing direction.
  const A = chord(first).a, B = chain.strokes.length > 1 ? chord(prev).b : chord(first).b;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 1) return fresh();
  const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
  const { a, b } = chord(d);
  const off = (p: Pt) => Math.abs((p[0] - A[0]) * uy - (p[1] - A[1]) * ux);
  const along = (p: Pt) => (p[0] - A[0]) * ux + (p[1] - A[1]) * uy;
  const tol = Math.max(3, d.size * 3);
  const dl = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const sameDir = ((b[0] - a[0]) * ux + (b[1] - a[1]) * uy) / dl > Math.cos((14 * Math.PI) / 180);
  const gap = along(a) - along(chord(prev).b);
  const lens = chain.strokes.map((s) => { const c = chord(s); return Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]); });
  const avg = lens.reduce((x, y) => x + y, 0) / lens.length;
  if (!sameDir || off(a) > tol || off(b) > tol || gap < 0.5 || gap > Math.max(avg, dl) * 3) return fresh();
  chain.strokes.push(d); chain.last = now;
  if (chain.strokes.length < 3) return null;
  // The tidy line: from the first dash's start to the last dash's end, average dash and gap.
  const all = chain.strokes.map(chord);
  const ls = all.map((c) => Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]));
  const gaps = all.slice(1).map((c, i) => Math.max(0.5, along(c.a) - along(all[i].b)));
  const dash = ls.reduce((x, y) => x + y, 0) / ls.length, gp = gaps.reduce((x, y) => x + y, 0) / gaps.length;
  const end = along(all[all.length - 1].b);
  const P: Pt = [A[0], A[1]], Q: Pt = [A[0] + ux * end, A[1] + uy * end];
  const pts: number[] = [];
  for (let i = 0; i <= 8; i++) pts.push(Math.round((P[0] + ((Q[0] - P[0]) * i) / 8) * 100) / 100, Math.round((P[1] + ((Q[1] - P[1]) * i) / 8) * 100) / 100, 0.5);
  const { pts: _p, ...rest } = first;
  return { ...rest, pressure: false, pts, shape: { kind: 'line', v: [P, Q] }, dashPat: [Math.round(dash * 100) / 100, Math.round(gp * 100) / 100] };
}
