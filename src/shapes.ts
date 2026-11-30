// The Shapes tool: pick a shape (figure, arrow, solid, graph) and drag it out on the page.
// Every shape becomes ordinary ink strokes, so it can be erased, selected with the lasso, moved,
// recoloured and resized like anything written by hand. Simple shapes (line, polygons, ellipse)
// keep their geometry, so a tap with the lasso still edits their corners.
import { recognize, shapePoints, simplify, type Pt, type Shape } from './geometry';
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
 * A new dash (or dot) continues the row when it has the same pen, lies on the same line and follows the previous
 * one at a gap like the others. Returns the row (3 or more) as one straight dashed or dotted line with the same
 * rhythm, or null.
 */
export function extendDashes(chain: DashChain, d: Stroke, now: number): Stroke | null {
  const fresh = () => { chain.strokes = [d]; chain.merged = null; chain.pat = undefined; chain.last = now; return null; };
  const dot = isDot(d);
  if (!dot && !isDash(d)) { chain.strokes = []; chain.merged = null; chain.pat = undefined; return null; }
  const first = chain.strokes[0], prev = chain.strokes[chain.strokes.length - 1];
  if (!first || now - chain.last > (chain.merged ? 60000 : 4000) || first.tool !== d.tool || first.color !== d.color || Math.abs(first.size - d.size) > 0.01 || isDot(first) !== dot) return fresh();
  const tol = Math.max(3, d.size * 3);
  if (dot) {
    // Dots: the line goes through their centres; spacing like the others.
    const cs = chain.strokes.map(center), c = center(d), last = cs[cs.length - 1];
    const step = Math.hypot(c[0] - last[0], c[1] - last[1]);
    if (step < Math.max(2, d.size * 1.5) || step > Math.max(40, d.size * 14)) return fresh();
    if (cs.length >= 2) {
      const A = cs[0], B = last, L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
      const off = Math.abs((c[0] - A[0]) * uy - (c[1] - A[1]) * ux), along = (c[0] - A[0]) * ux + (c[1] - A[1]) * uy;
      const avg = L / (cs.length - 1);
      if (off > tol || along < L + avg * 0.4 || along > L + avg * 2.5) return fresh();
    }
    chain.strokes.push(d); chain.last = now;
    if (chain.strokes.length < 3) return null;
    const all = chain.strokes.map(center), A = all[0], Z0 = all[all.length - 1];
    const L0 = Math.hypot(Z0[0] - A[0], Z0[1] - A[1]);
    // The spacing is fixed by the first dots; later dots only make the row longer.
    chain.pat ??= [0.001, Math.round((L0 / (all.length - 1)) * 100) / 100];
    const gap = chain.pat[1];
    // The row ends on the last whole step reached (the dots stay evenly spaced).
    const steps = Math.max(1, Math.round(L0 / gap)), L = steps * gap;
    const Z: Pt = [A[0] + ((Z0[0] - A[0]) / (L0 || 1)) * L, A[1] + ((Z0[1] - A[1]) / (L0 || 1)) * L];
    const pts: number[] = [];
    for (let i = 0; i <= 8; i++) pts.push(Math.round((A[0] + ((Z[0] - A[0]) * i) / 8) * 100) / 100, Math.round((A[1] + ((Z[1] - A[1]) * i) / 8) * 100) / 100, 0.5);
    const { pts: _p, ...rest } = first;
    // The dots keep their real size: as thick as the marks were wide (at least the pen's size).
    const marks = chain.strokes.map((s) => { let x0 = Infinity, x1 = -Infinity; for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); } return x1 - x0; });
    const size = Math.max(first.size, marks.reduce((x, y) => x + y, 0) / marks.length + first.size * 0.5);
    return { ...rest, size: Math.round(size * 100) / 100, pressure: false, pts, shape: { kind: 'line', v: [A, Z] }, dash: 'dot', dashPat: [0.001, Math.round(gap * 100) / 100] };
  }
  // Line through the row so far (or through the first dash), in the drawing direction.
  const A = chord(first).a, B = chain.strokes.length > 1 ? chord(prev).b : chord(first).b;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 1) return fresh();
  const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
  const { a, b } = chord(d);
  const off = (p: Pt) => Math.abs((p[0] - A[0]) * uy - (p[1] - A[1]) * ux);
  const along = (p: Pt) => (p[0] - A[0]) * ux + (p[1] - A[1]) * uy;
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
  // Dash and gap are fixed by the first dashes; later ones only make the line longer (the last dash may be shorter).
  chain.pat ??= [Math.round((ls.reduce((x, y) => x + y, 0) / ls.length) * 100) / 100, Math.round((gaps.reduce((x, y) => x + y, 0) / gaps.length) * 100) / 100];
  const [dash, gp] = chain.pat;
  const end = along(all[all.length - 1].b);
  const P: Pt = [A[0], A[1]], Q: Pt = [A[0] + ux * end, A[1] + uy * end];
  const pts: number[] = [];
  for (let i = 0; i <= 8; i++) pts.push(Math.round((P[0] + ((Q[0] - P[0]) * i) / 8) * 100) / 100, Math.round((P[1] + ((Q[1] - P[1]) * i) / 8) * 100) / 100, 0.5);
  const { pts: _p, ...rest } = first;
  return { ...rest, pressure: false, pts, shape: { kind: 'line', v: [P, Q] }, dashPat: [Math.round(dash * 100) / 100, Math.round(gp * 100) / 100] };
}

// ---- gestures with the pen ----
/** Back-and-forth zig-zag over something: a scribble that erases. */
export function isScribble(s: Stroke): boolean {
  const p = s.pts, n = p.length / 3;
  if (n < 12 || s.shape || s.tool === 'highlighter' || s.tool === 'tape') return false;
  let len = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, rev = 0, pdx = 0, pdy = 0;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (i) {
      const dx = x - p[i * 3 - 3], dy = y - p[i * 3 - 2], l = Math.hypot(dx, dy);
      if (l < 0.5) continue;
      len += l;
      // A sharp turn back (more than ~130°) is one zig of the zig-zag.
      if (pdx || pdy) { const c = (dx * pdx + dy * pdy) / (l * Math.hypot(pdx, pdy)); if (c < -0.64) rev++; }
      pdx = dx; pdy = dy;
    }
  }
  const span = Math.max(x1 - x0, y1 - y0);
  return rev >= 4 && span > 6 && len > span * 3;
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
  if (Math.abs(turnSum) < 4 * Math.PI || dia > 46 || Math.min(w, h) < dia * 0.55) return null;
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
  if (size < 4 || size > 90) return null;
  const sv = simplify(pts, size * 0.12);
  if (sv.length !== 3) return null;
  const [p, apex, q] = sv;
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const a1 = Math.atan2(p[1] - apex[1], p[0] - apex[0]), a2 = Math.atan2(q[1] - apex[1], q[0] - apex[0]);
  let open = Math.abs(a1 - a2); if (open > Math.PI) open = 2 * Math.PI - open;
  if (open < (25 * Math.PI) / 180 || open > (130 * Math.PI) / 180) return null;
  // The line: one of the last few strokes, straight, with an end at the V's point.
  for (const s of others.slice(-4).reverse()) {
    if (s.tool === 'highlighter' || s.tool === 'tape') continue;
    let sh: Shape | null = s.shape && s.shape.kind === 'line' && !s.shape.arrow ? s.shape : null;
    if (!sh && !s.shape) { const r = recognize(s.pts); if (r?.kind === 'line') sh = r; }
    if (!sh) continue;
    const [a, b] = sh.v, L = d(a, b);
    if (L < size * 1.2) continue;
    const reach = Math.max(10, size * 0.6);
    const tipEnd = d(b, apex) <= reach ? 1 : d(a, apex) <= reach ? 0 : -1;
    if (tipEnd < 0) continue;
    const tip = tipEnd ? b : a, tail = tipEnd ? a : b;
    // Both barbs point back along the line.
    const ux = (tip[0] - tail[0]) / L, uy = (tip[1] - tail[1]) / L;
    const back = (r: Pt) => ((r[0] - apex[0]) * ux + (r[1] - apex[1]) * uy) / Math.max(1e-6, d(r, apex)) < -0.2;
    if (!back(p) || !back(q)) continue;
    const shape: Shape = { kind: 'line', v: [tail, tip], arrow: 1 };
    return { line: s, arrow: { ...s, shape, pts: shapePoints(shape), pressure: false } };
  }
  return null;
}
