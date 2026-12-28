// Geometry for selection, transforms and shape recognition. All coordinates are page units.
import type { Stroke } from './ink';

export type Pt = [number, number];

export function pointInPolygon(x: number, y: number, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A stroke is inside the lasso when most of its points are. */
/** partial = any piece of the stroke inside the loop; otherwise most of it must be inside. */
export function strokeInLasso(s: Stroke, poly: Pt[], partial = false) {
  let inside = 0, n = 0;
  for (let i = 0; i < s.pts.length; i += 3) {
    n++;
    if (pointInPolygon(s.pts[i], s.pts[i + 1], poly)) { inside++; if (partial) return true; }
  }
  // Partial: a line with few points (shapes, dashed lines) can cross the loop with none of them inside.
  if (partial && n > 1 && boxesMeet(s.pts, poly)) for (let i = 3; i < s.pts.length; i += 3) if (segCrossesPoly(s.pts[i - 3], s.pts[i - 2], s.pts[i], s.pts[i + 1], poly)) return true;
  return n > 0 && inside / n >= 0.5;
}
function boxesMeet(pts: number[], poly: Pt[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
  for (let i = 0; i < pts.length; i += 3) { const x = pts[i], y = pts[i + 1]; if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
  return a1 >= x0 && a0 <= x1 && b1 >= y0 && b0 <= y1;
}
function segsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
function segCrossesPoly(ax: number, ay: number, bx: number, by: number, poly: Pt[]) {
  for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; if (segsCross(ax, ay, bx, by, p[0], p[1], q[0], q[1])) return true; }
  return false;
}
/** A rectangle (x, y, w, h) touched by the loop: a corner or its centre inside, or a loop point inside it. */
export function rectInLasso(x: number, y: number, w: number, h: number, poly: Pt[], partial = false) {
  if (pointInPolygon(x + w / 2, y + h / 2, poly)) return true;
  if (!partial) return false;
  if ([[x, y], [x + w, y], [x, y + h], [x + w, y + h]].some(([a, b]) => pointInPolygon(a, b, poly))) return true;
  return poly.some(([a, b]) => a >= x && a <= x + w && b >= y && b <= y + h);
}
/** Lasso selection mode, per device: 'partial' (default) or 'full'. */
export const getLassoMode = (): 'partial' | 'full' => { try { return (localStorage.getItem('lassoMode') as 'partial' | 'full') || 'partial'; } catch { return 'partial'; } };
export const setLassoMode = (m: 'partial' | 'full') => { try { localStorage.setItem('lassoMode', m); } catch { /* ignore */ } };
/** Is the loop drawn so far closed (the end came back near the start)? Distances in page units. */
export function lassoClosed(poly: Pt[], tol: number) {
  if (poly.length < 8) return false;
  let len = 0; for (let i = 1; i < poly.length; i++) len += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
  const [x0, y0] = poly[0], [x1, y1] = poly[poly.length - 1];
  const gap = Math.hypot(x1 - x0, y1 - y0);
  return len > tol * 3 && (gap < tol || gap < len * 0.12);
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export function boxOf(strokes: Stroke[], extra: Box[] = []): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (let i = 0; i < s.pts.length; i += 3) {
    const x = s.pts[i], y = s.pts[i + 1], m = s.size / 2;
    x0 = Math.min(x0, x - m); y0 = Math.min(y0, y - m); x1 = Math.max(x1, x + m); y1 = Math.max(y1, y + m);
  }
  for (const b of extra) { x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

/** Affine transform: scale k and rotation a around (cx, cy), then translate (dx, dy). */
export interface Xf { dx: number; dy: number; k: number; a: number; cx: number; cy: number }
export const identity = (cx = 0, cy = 0): Xf => ({ dx: 0, dy: 0, k: 1, a: 0, cx, cy });
export function apply(t: Xf, x: number, y: number): Pt {
  const c = Math.cos(t.a), s = Math.sin(t.a);
  const px = (x - t.cx) * t.k, py = (y - t.cy) * t.k;
  return [t.cx + px * c - py * s + t.dx, t.cy + px * s + py * c + t.dy];
}
/** Move, scale and turn a stroke. keepWidth: the line keeps its thickness when the stroke gets bigger or smaller. */
export function transformStroke(s: Stroke, t: Xf, keepWidth = false): Stroke {
  const pts = s.pts.slice();
  for (let i = 0; i < pts.length; i += 3) { const [x, y] = apply(t, pts[i], pts[i + 1]); pts[i] = Math.round(x * 100) / 100; pts[i + 1] = Math.round(y * 100) / 100; }
  let shape: Shape | undefined;
  if (s.shape?.kind === 'ellipse') {
    // The centre moves, the radii scale, the turn adds up (the box itself stays unturned).
    const [[x0, y0], [x1, y1]] = s.shape.v;
    const [cx, cy] = apply(t, (x0 + x1) / 2, (y0 + y1) / 2), rx = (Math.abs(x1 - x0) / 2) * t.k, ry = (Math.abs(y1 - y0) / 2) * t.k;
    shape = { ...s.shape, v: [[cx - rx, cy - ry], [cx + rx, cy + ry]], ...(t.a || s.shape.rot ? { rot: (s.shape.rot ?? 0) + t.a } : {}) };
  } else if (s.shape) shape = { ...s.shape, v: s.shape.v.map(([x, y]) => apply(t, x, y)), ...(t.a ? { rot: shapeOrientation(s.shape) + t.a } : {}) };
  // A graph keeps its description in step (centre, size, turn), so it can still be changed with a tap.
  const graph = s.graph ? { ...s.graph, c: apply(t, s.graph.c[0], s.graph.c[1]), w: s.graph.w * t.k, h: s.graph.h * t.k, size: keepWidth ? s.graph.size : s.graph.size * t.k, ...(t.a ? { rot: (s.graph.rot ?? 0) + t.a } : {}) } : undefined;
  return { ...s, pts, size: keepWidth ? s.size : Math.round(s.size * t.k * 1000) / 1000, ...(shape ? { shape } : {}), ...(graph ? { graph } : {}), ...(s.dashPat && !keepWidth ? { dashPat: s.dashPat.map((d) => Math.round(d * t.k * 100) / 100) } : {}) };
}

/** Centre of a shape (middle of its corners, or of the ellipse). */
export function shapeCenter(sh: Shape): Pt {
  // A closed polygon repeats its first corner at the end (counted once); an open one ("Z", a broken line) does not.
  const closed = sh.kind === 'polygon' && sh.v.length > 3 && Math.hypot(sh.v[0][0] - sh.v[sh.v.length - 1][0], sh.v[0][1] - sh.v[sh.v.length - 1][1]) < 1e-6;
  const v = closed ? sh.v.slice(0, -1) : sh.v;
  return [v.reduce((a, p) => a + p[0], 0) / v.length, v.reduce((a, p) => a + p[1], 0) / v.length];
}
/** How much the shape is turned from the page's horizontal (radians). Shapes drawn by hand: their longest side. */
export function shapeOrientation(sh: Shape): number {
  if (sh.rot !== undefined) return sh.rot;
  if (sh.kind === 'ellipse') return 0;
  let best = 0, ang = 0;
  for (let i = 0; i < sh.v.length - 1; i++) {
    const [ax, ay] = sh.v[i], [bx, by] = sh.v[i + 1], l = Math.hypot(bx - ax, by - ay);
    if (l > best) { best = l; ang = Math.atan2(by - ay, bx - ax); }
  }
  return ang;
}
/** The shape turned by a around c. */
export function rotateShape(sh: Shape, a: number, c: Pt = shapeCenter(sh)): Shape {
  if (sh.kind === 'ellipse') return { ...sh, rot: (sh.rot ?? 0) + a };
  const co = Math.cos(a), si = Math.sin(a);
  return { ...sh, rot: shapeOrientation(sh) + a, v: sh.v.map(([x, y]) => [c[0] + (x - c[0]) * co - (y - c[1]) * si, c[1] + (x - c[0]) * si + (y - c[1]) * co] as Pt) };
}
/** Distance in radians from the nearest horizontal or vertical (0 when aligned with the page). */
export function offHorizon(a: number) {
  const q = Math.PI / 2;
  const r = ((a % q) + q) % q;
  return r > q / 2 ? r - q : r;
}

/** Signed distance (radians) of the side closest to the page's horizontal or vertical: every side counts. */
export function alignOff(sh: Shape): number {
  if (sh.kind === 'ellipse') return offHorizon(sh.rot ?? 0);
  let best = offHorizon(shapeOrientation(sh));
  for (let i = 0; i < sh.v.length - 1; i++) {
    const [ax, ay] = sh.v[i], [bx, by] = sh.v[i + 1];
    if (Math.hypot(bx - ax, by - ay) < 1e-6) continue;
    const o = offHorizon(Math.atan2(by - ay, bx - ax));
    if (Math.abs(o) < Math.abs(best)) best = o;
  }
  return best;
}
/** The shape mirrored left-right ('h') or upside-down ('v') around its centre. */
export function flipShape(sh: Shape, axis: 'h' | 'v'): Shape {
  const [cx, cy] = shapeCenter(sh);
  const rot = sh.rot === undefined ? undefined : axis === 'h' ? Math.PI - sh.rot : -sh.rot;
  if (sh.kind === 'ellipse') return { ...sh, rot: sh.rot === undefined ? undefined : -sh.rot };
  return { ...sh, rot, v: sh.v.map(([x, y]) => (axis === 'h' ? [2 * cx - x, y] : [x, 2 * cy - y]) as Pt) };
}

// ---- shape recognition ----
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** Ramer–Douglas–Peucker simplification. */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts;
  let idx = 0, max = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > max) { max = d; idx = i; } }
  if (max <= eps) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

/** 'path': straight pieces drawn as they are (arrows, solids, graphs from the Shapes tool), not edited by corners. */
export type ShapeKind = 'line' | 'polygon' | 'ellipse' | 'path';
export interface Shape {
  kind: ShapeKind; v: Pt[];
  /** Turn from the shape's natural position, in radians. Ellipses keep v unturned around their centre and are drawn turned by rot. */
  rot?: number;
  /** Kept while corners are dragged: triangles 'right' / 'iso' / 'equi' (k = the special corner), quadrilaterals 'rect' / 'square' /
   *  'para' (parallelogram) / 'rhombus',
   *  ellipses 'circle' (both radii stay equal). */
  lock?: ShapeLock;
  k?: number;
  /** A line with a head at its end (1) or at both ends (2). */
  arrow?: 1 | 2;
  /** Size of the arrow heads (1 = normal). */
  headK?: number;
}
export type ShapeLock = 'right' | 'iso' | 'equi' | 'rect' | 'square' | 'para' | 'rhombus' | 'circle';

// ---- locked shapes: the corners move, the kind of figure stays ----
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add2 = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const len2 = (a: Pt) => Math.hypot(a[0], a[1]);
const turn = (a: Pt, t: number): Pt => [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t)];
const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
const corners = (sh: Shape) => sh.v.slice(0, -1).map((p) => [p[0], p[1]] as Pt);
const close = (c: Pt[]): Pt[] => [...c, c[0]];

/** Which corner is the special one when a lock is chosen: the right angle, or the apex of the most equal sides. */
function pickCorner(c: Pt[], lock: ShapeLock): number {
  if (lock === 'right') {
    let best = 0, d = Infinity;
    c.forEach((_, i) => { const a = sub(c[(i + 2) % 3], c[i]), b = sub(c[(i + 1) % 3], c[i]); const x = Math.abs(Math.abs(Math.atan2(cross(a, b), a[0] * b[0] + a[1] * b[1])) - Math.PI / 2); if (x < d) { d = x; best = i; } });
    return best;
  }
  let best = 0, d = Infinity;
  c.forEach((_, i) => { const x = Math.abs(len2(sub(c[(i + 1) % 3], c[i])) - len2(sub(c[(i + 2) % 3], c[i]))); if (x < d) { d = x; best = i; } });
  return best;
}

/**
 * A figure that is almost straight with the page (a side within tolDeg of the horizontal or the vertical) is turned
 * around its centre so that side lies exactly on it. Hand-drawn figures are never perfectly level: without this the
 * exact figure made from them comes out slightly, and visibly, tilted.
 */
export function levelShape(sh: Shape, tolDeg = 8): Shape {
  if (sh.kind !== 'polygon') return sh;
  let off = Infinity;
  for (let i = 0; i < sh.v.length - 1; i++) {
    const [ax, ay] = sh.v[i], [bx, by] = sh.v[i + 1];
    if (Math.hypot(bx - ax, by - ay) < 1e-6) continue;
    const o = offHorizon(Math.atan2(by - ay, bx - ax));
    if (Math.abs(o) < Math.abs(off)) off = o;
  }
  if (!isFinite(off) || Math.abs(off) < 1e-9 || Math.abs(off) > (tolDeg * Math.PI) / 180) return sh;
  const c = shapeCenter(sh), co = Math.cos(-off), si = Math.sin(-off);
  const v = sh.v.map(([x, y]) => [c[0] + (x - c[0]) * co - (y - c[1]) * si, c[1] + (x - c[0]) * si + (y - c[1]) * co] as Pt);
  return { ...sh, v, ...(sh.rot !== undefined ? { rot: sh.rot - off } : {}) };
}

/** Of the corner orders of `want` (any start, either direction), the one closest to `c` corner by corner. */
function matchOrder(c: Pt[], want: Pt[]): Pt[] {
  const n = c.length;
  let best = want, d = Infinity;
  for (const dir of [1, -1]) for (let s = 0; s < n; s++) {
    const w = c.map((_, i) => want[(((s + dir * i) % n) + n) % n]);
    const e = w.reduce((a, p, i) => a + (p[0] - c[i][0]) ** 2 + (p[1] - c[i][1]) ** 2, 0);
    if (e < d) { d = e; best = w; }
  }
  return best;
}

/** Direction of a quadrilateral's sides, taken from all four (weighted by length), not from the first one alone. */
function quadAngle(c: Pt[]): number {
  let sx = 0, sy = 0;
  c.forEach((p, i) => { const q = c[(i + 1) % c.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), L = Math.hypot(q[0] - p[0], q[1] - p[1]); sx += L * Math.cos(4 * a); sy += L * Math.sin(4 * a); });
  return Math.atan2(sy, sx) / 4;
}

/** The exact quadrilateral of a kind closest to the drawn one (same centre, size and turn; corners in the same order). */
function fitQuad(c: Pt[], lock: 'rect' | 'square' | 'para' | 'rhombus'): Pt[] {
  const m: Pt = [(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4];
  if (lock === 'para') {
    // The parallelogram nearest to it: its diagonals cut each other in half (c0 + c2 = c1 + c3).
    const e = mul(sub(add2(c[0], c[2]), add2(c[1], c[3])), 0.25);
    return [sub(c[0], e), add2(c[1], e), sub(c[2], e), add2(c[3], e)];
  }
  if (lock === 'rhombus') {
    // Diagonals through the centre, at right angles, each as long as it was; both turn by half the difference.
    const d1 = mul(sub(c[0], c[2]), 0.5), d2 = mul(sub(c[1], c[3]), 0.5);
    const a1 = Math.atan2(d1[1], d1[0]), a2 = Math.atan2(d2[1], d2[0]);
    const s = Math.sin(a2 - a1) >= 0 ? 1 : -1;
    let dl = a1 + (s * Math.PI) / 2 - a2; dl = Math.atan2(Math.sin(dl), Math.cos(dl));
    const e1 = turn(d1, -dl / 2), e2 = turn(d2, dl / 2);
    return [add2(m, e1), add2(m, e2), sub(m, e1), sub(m, e2)];
  }
  const t = quadAngle(c);
  const loc = c.map((p) => turn(sub(p, m), -t));
  let hw = loc.reduce((a, p) => a + Math.abs(p[0]), 0) / 4, hh = loc.reduce((a, p) => a + Math.abs(p[1]), 0) / 4;
  if (lock === 'square') hw = hh = (hw + hh) / 2;
  const box: Pt[] = ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as Pt[]).map((p) => add2(m, turn(p, t)));
  return matchOrder(c, box);
}

/** The figure made exactly of its kind (right, isosceles, equilateral, rectangle, square, parallelogram, rhombus), changing as little as possible. */
export function lockShape(sh: Shape, lock: ShapeLock | undefined, level = true): Shape {
  if (sh.kind === 'ellipse') {
    if (lock !== 'circle') return { ...sh, lock: undefined, k: undefined };
    // An oval becomes the circle with the same centre and the average of its two radii.
    const [[x0, y0], [x1, y1]] = sh.v, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = (Math.abs(x1 - x0) + Math.abs(y1 - y0)) / 4;
    return { ...sh, lock: 'circle', k: undefined, v: [[cx - r, cy - r], [cx + r, cy + r]] };
  }
  if (!lock || sh.kind !== 'polygon') return { ...sh, lock: undefined, k: undefined };
  const c = corners(sh);
  const lv = (n: Shape) => (level ? levelShape(n) : n);
  if (c.length === 3 && lock === 'equi') {
    const r = regularize(sh, 3, level);
    return r ? { ...r, lock, k: 0 } : sh;
  }
  if (c.length === 3 && (lock === 'right' || lock === 'iso')) {
    const k = pickCorner(c, lock);
    return lv(dragLocked({ ...sh, lock, k }, (k + 1) % 3, c[(k + 1) % 3]));
  }
  if (c.length === 4 && (lock === 'rect' || lock === 'square' || lock === 'para' || lock === 'rhombus')) return lv({ ...sh, lock, k: 0, v: close(fitQuad(c, lock)) });
  return sh;
}

/** Corner i dragged to p, keeping the shape's lock. */
export function dragLocked(sh: Shape, i: number, p: Pt): Shape {
  const c = corners(sh), n = c.length, k = sh.k ?? 0;
  if (n === 3 && sh.lock === 'equi') {
    // The corner before stays; the dragged one follows the pen; the third makes all sides equal (same side as before).
    const a = c[(i + 2) % 3], s0 = Math.sign(cross(sub(c[i], a), sub(c[(i + 1) % 3], a))) || 1;
    c[i] = p; c[(i + 1) % 3] = add2(a, turn(sub(p, a), s0 * Math.PI / 3));
  } else if (n === 3 && sh.lock === 'iso') {
    const b1 = (k + 1) % 3, b2 = (k + 2) % 3;
    const mid = (q: Pt[]) => mul(add2(q[b1], q[b2]), 0.5);
    const m0 = mid(c), base0 = sub(c[b2], c[b1]), nrm0: Pt = [-base0[1] / (len2(base0) || 1), base0[0] / (len2(base0) || 1)];
    const h = (c[k][0] - m0[0]) * nrm0[0] + (c[k][1] - m0[1]) * nrm0[1];
    if (i === k) {
      // The apex slides along the axis of the base.
      const t = (p[0] - m0[0]) * nrm0[0] + (p[1] - m0[1]) * nrm0[1];
      c[k] = add2(m0, mul(nrm0, t));
    } else {
      c[i] = p;
      const m = mid(c), base = sub(c[b2], c[b1]), L = len2(base) || 1;
      c[k] = add2(m, mul([-base[1] / L, base[0] / L], h));
    }
  } else if (n === 3 && sh.lock === 'right') {
    const r = k;
    if (i === r) { const d = sub(p, c[r]); for (let j = 0; j < 3; j++) c[j] = add2(c[j], d); }
    else {
      // One leg follows the pen; the other turns with it and keeps its length, so the corner stays at 90°.
      const o = i === (r + 1) % 3 ? (r + 2) % 3 : (r + 1) % 3;
      const legO = len2(sub(c[o], c[r])), s0 = Math.sign(cross(sub(c[i], c[r]), sub(c[o], c[r]))) || 1;
      c[i] = p;
      const u = sub(p, c[r]), L = len2(u) || 1;
      c[o] = add2(c[r], mul(turn(mul(u, 1 / L), s0 * Math.PI / 2), legO));
    }
  } else if (n === 4 && (sh.lock === 'rect' || sh.lock === 'square')) {
    // The opposite corner stays; the sides keep the figure's direction.
    const o = c[(i + 2) % 4], t = Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]);
    let d = turn(sub(p, o), -t);
    if (sh.lock === 'square') { const m = Math.max(Math.abs(d[0]), Math.abs(d[1])); d = [Math.sign(d[0] || 1) * m, Math.sign(d[1] || 1) * m]; }
    const cand: Pt[] = [add2(o, turn([d[0], 0], t)), add2(o, turn([0, d[1]], t))];
    const pi = add2(o, turn(d, t));
    const next = (i + 1) % 4, prev = (i + 3) % 4;
    const swap = len2(sub(cand[0], c[next])) + len2(sub(cand[1], c[prev])) > len2(sub(cand[1], c[next])) + len2(sub(cand[0], c[prev]));
    c[i] = pi; c[next] = swap ? cand[1] : cand[0]; c[prev] = swap ? cand[0] : cand[1];
  } else if (n === 4 && sh.lock === 'para') {
    // The side opposite the dragged corner stays where it is; the side through it moves with the pen, still parallel.
    const o = (i + 2) % 4, next = (i + 1) % 4, prev = (i + 3) % 4;
    c[i] = p; c[next] = add2(p, sub(c[o], c[prev]));
  } else if (n === 4 && sh.lock === 'rhombus') {
    // The opposite corner stays; the other diagonal stays as long, at right angles through the middle.
    const o = c[(i + 2) % 4], next = (i + 1) % 4, prev = (i + 3) % 4;
    const half = len2(sub(c[next], c[prev])) / 2, s0 = Math.sign(cross(sub(c[i], o), sub(c[next], o))) || 1;
    const u = sub(p, o), L = len2(u) || 1, m = mul(add2(p, o), 0.5);
    const nrm: Pt = [-u[1] / L, u[0] / L];
    let a = add2(m, mul(nrm, half)), b = sub(m, mul(nrm, half));
    if (Math.sign(cross(sub(p, o), sub(a, o))) !== s0) [a, b] = [b, a];
    c[i] = p; c[next] = a; c[prev] = b;
  } else {
    c[i] = p;
  }
  return { ...sh, v: close(c) };
}

/** Recognise a hand-drawn line, triangle, rectangle/quadrilateral, polygon or ellipse. */
export function recognize(raw: number[], snap = true): Shape | null {
  const pts: Pt[] = [];
  for (let i = 0; i < raw.length; i += 3) pts.push([raw[i], raw[i + 1]]);
  if (pts.length < 4) return null;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  if (len < 15) return null;
  const a = pts[0], b = pts[pts.length - 1];
  // Straight line: every point close to the segment between the ends (almost level or upright: exactly).
  const maxOff = Math.max(...pts.map((p) => segDist(p, a, b)));
  if (maxOff < Math.max(3, len * 0.05)) return { kind: 'line', v: [a, snap ? snapLine(a, b) : b] };
  // A spiral: it keeps turning around one point while moving away from it (or towards it).
  const sp = spiralOf(pts);
  if (sp) return sp;
  // A loop drawn past its start (the pen goes on over the beginning before stopping): the part drawn twice is
  // left out, so a circle or a square closed with a little overlap is still read as closed.
  const over = overshoot(pts, len);
  if (over) { pts.length = over; return recognize(pts.flatMap((p) => [p[0], p[1], 0.5]), snap); }
  const closed = dist(a, b) < len * 0.2;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
  const diag = Math.hypot(bx1 - bx0, by1 - by0);
  if (!closed) {
    const arrow = arrowOf(pts, diag);
    if (arrow) return arrow;
    const s = simplify(pts, diag * 0.06);
    // A smooth bend (an arc, an "S", a wave) becomes a curved line through a few bend points, editable like the
    // others; a broken line with real corners stays a broken line.
    const curve = curveOf(pts, diag);
    if (curve && (s.length > 4 || curve.err < pathErr(pts, s) * 0.8)) return { kind: 'line', v: curve.v };
    return s.length <= 4 ? { kind: 'polygon', v: s.map(snapPt) as Pt[] } : null;
  }
  const loop = [...pts.slice(0, -1), pts[0]];

  const polyErrOf = (c: Pt[]) => Math.max(...pts.map((p) => Math.min(...c.map((q, i) => segDist(p, q, c[(i + 1) % c.length])))));
  const cornersOf = (eps: number, near = diag * 0.07): Pt[] => {
    // A "corner" where the side goes on almost straight is only a wobble of the hand: dropped.
    let corners = simplify(loop, eps).slice(0, -1);
    for (let pass = 0; pass < 3 && corners.length > 3; pass++) {
      const keep = corners.filter((c, i) => {
        const p0 = corners[(i - 1 + corners.length) % corners.length], p1 = corners[(i + 1) % corners.length];
        const a1 = Math.atan2(c[1] - p0[1], c[0] - p0[0]), a2 = Math.atan2(p1[1] - c[1], p1[0] - c[0]);
        let d = Math.abs(a2 - a1); if (d > Math.PI) d = 2 * Math.PI - d;
        return d > (20 * Math.PI) / 180;
      });
      if (keep.length === corners.length || keep.length < 3) break;
      corners = keep;
    }
    // Two "corners" very close together are one corner where the hand wobbled (or the stroke closed with a hook):
    // they become one, in the middle.
    for (let i = 0; corners.length > 3 && i < corners.length; ) {
      const j = (i + 1) % corners.length;
      if (dist(corners[i], corners[j]) < near) {
        const m: Pt = [(corners[i][0] + corners[j][0]) / 2, (corners[i][1] + corners[j][1]) / 2];
        corners = j === 0 ? [m, ...corners.slice(1, -1)] : [...corners.slice(0, i), m, ...corners.slice(j + 1)];
      } else i++;
    }
    return corners;
  };
  // The corners from the simplified stroke; when they do not fit the drawing (a real corner skipped for a wobble
  // half-way along a side), finer simplifications are tried and the best fit wins (fewer corners when equal).
  let corners = cornersOf(diag * 0.07);
  // How well an ellipse in the same box fits (0 = perfectly round shape).
  const ecx = (bx0 + bx1) / 2, ecy = (by0 + by1) / 2, erx = Math.max(1, (bx1 - bx0) / 2), ery = Math.max(1, (by1 - by0) / 2);
  const ellErr = pts.reduce((m, p) => m + Math.abs(Math.hypot((p[0] - ecx) / erx, (p[1] - ecy) / ery) - 1), 0) / pts.length;
  // A long thin box (around a line of text): the tolerance, taken from the diagonal, can swallow a whole short side
  // and leave a "triangle". Then the corners are looked for again with tolerances from the short side.
  const short = Math.min(bx1 - bx0, by1 - by0);
  if (corners.length <= 3 && short > 0 && diag / short > 6 && ellErr >= 0.04) {
    for (const k of [0.3, 0.2, 0.4]) {
      const c = cornersOf(short * k, short * 0.3);
      if (c.length === 4 && (corners.length < 3 || polyErrOf(c) < polyErrOf(corners))) { corners = c; break; }
    }
  }
  // Only for shapes that are not round (a wobbly circle must stay a circle).
  if (ellErr >= 0.04 && polyErrOf(corners) > diag * 0.035) {
    const score = (c: Pt[]) => polyErrOf(c) + c.length * diag * 0.004;
    for (const k of [0.05, 0.035]) { const c = cornersOf(diag * k); if (c.length <= 10 && score(c) < score(corners)) corners = c; }
  }
  // Up to 10 corners (heptagons, octagons…): with more than 6 the sides must be clearly straight and the shape
  // clearly not round, or a hand-drawn circle would turn into an octagon.
  if (corners.length > 6 && corners.length <= 10) {
    const polyErr = Math.max(...pts.map((p) => Math.min(...corners.map((c, i) => segDist(p, c, corners[(i + 1) % corners.length])))));
    if (polyErr < diag * 0.02 && ellErr >= 0.04) return { kind: 'polygon', v: [...corners, corners[0]] };
  }
  if (corners.length >= 3 && corners.length <= 6) {
    // Compare with an ellipse: a smooth round shape keeps far from its simplified polygon. Straight sides
    // (very close to the polygon) make a polygon even with 5–6 corners; an oval with "corners" stays an oval.
    const polyErr = Math.max(...pts.map((p) => Math.min(...corners.map((c, i) => segDist(p, c, corners[(i + 1) % corners.length])))));
    const straight = polyErr < diag * 0.035;
    if (straight || (corners.length <= 4 && polyErr < diag * 0.08 && ellErr >= 0.06)) {
      let v = corners;
      if (v.length === 4) { const sq = squareUp(v); v = sq !== v ? sq : nearParallelogram(v) ? fitQuad(v, 'para') : v; }
      return { kind: 'polygon', v: [...v, v[0]] };
    }
  }
  // Almost round: a circle.
  if (Math.abs(erx - ery) < Math.max(erx, ery) * 0.15) { const r = (erx + ery) / 2; return { kind: 'ellipse', v: [[ecx - r, ecy - r], [ecx + r, ecy + r]] }; }
  return { kind: 'ellipse', v: [[bx0, by0], [bx1, by1]] };
}
const snapPt = (p: Pt): Pt => p;

/** Largest distance of the points from a path (a broken line). */
function pathErr(pts: Pt[], path: Pt[]) {
  let m = 0;
  for (const p of pts) {
    let d = Infinity;
    for (let i = 0; i < path.length - 1; i++) d = Math.min(d, segDist(p, path[i], path[i + 1]));
    if (path.length === 1) d = dist(p, path[0]);
    m = Math.max(m, d);
  }
  return m;
}

/**
 * An open stroke that bends smoothly: the fewest bend points (spread evenly along it, each the average of the
 * points around it so the hand's tremor is left out) whose smooth curve follows the stroke closely. null when no
 * curve with up to 7 points fits (a zigzag, a scribble, real corners).
 */
export function curveOf(pts: Pt[], diag: number): { v: Pt[]; err: number } | null {
  if (pts.length < 6) return null;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const L = cum[cum.length - 1];
  if (L < 20) return null;
  const at = (s: number): number => { let i = 0; while (i < cum.length - 1 && cum[i + 1] < s) i++; return i; };
  // The first curve that follows the stroke closely; otherwise the closest one, if it is close enough.
  const tol = Math.max(2.5, diag * 0.03), tight = Math.max(2, diag * 0.012);
  let best: { v: Pt[]; err: number } | null = null;
  for (let n = 2; n <= 6; n++) {
    const v: Pt[] = [pts[0]];
    for (let k = 1; k < n; k++) {
      const s0 = (L * k) / n, w = L / (n * 6);
      let sx = 0, sy = 0, c = 0;
      for (let i = at(s0 - w); i < pts.length && cum[i] <= s0 + w; i++) { sx += pts[i][0]; sy += pts[i][1]; c++; }
      if (!c) { const i = at(s0); sx = pts[i][0]; sy = pts[i][1]; c = 1; }
      v.push([Math.round((sx / c) * 100) / 100, Math.round((sy / c) * 100) / 100]);
    }
    v.push(pts[pts.length - 1]);
    const err = pathErr(pts, spline(v, 10));
    if (err < tight) return { v, err };
    if (err < tol && (!best || err < best.err)) best = { v, err };
  }
  return best;
}

/**
 * Where a loop drawn past its start should end: the point closest to the start once the stroke has come back
 * round, when what follows only goes again over the beginning. 0 when the stroke does not do that.
 */
function overshoot(pts: Pt[], len: number): number {
  if (pts.length < 12) return 0;
  const a = pts[0];
  let run = 0, best = -1, bd = Infinity;
  for (let i = 1; i < pts.length; i++) {
    run += dist(pts[i - 1], pts[i]);
    if (run < len * 0.55) continue;
    const d = dist(pts[i], a);
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0 || best >= pts.length - 2) return 0;
  let before = 0; for (let i = 1; i <= best; i++) before += dist(pts[i - 1], pts[i]);
  if (bd > before * 0.08 || len - before < Math.max(3, before * 0.01) || len - before > before * 0.6) return 0;
  // The extra part must lie on the loop already drawn (not go off somewhere else, like the tail of a "6").
  const loop = pts.slice(0, best + 1), tolOn = Math.max(4, before * 0.04);
  for (let i = best + 1; i < pts.length; i++) if (pathErr([pts[i]], loop) > tolOn) return 0;
  return best + 1;
}

/** The end of a line that is almost level, upright or at 45°: moved so the line is exactly so. */
export function snapLine(a: Pt, b: Pt, tolDeg = 6): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx) * 180 / Math.PI;
  for (const t of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) {
    if (Math.abs(ang - t) < (t % 90 === 0 ? tolDeg : tolDeg * 0.6)) { const r = (t * Math.PI) / 180; return [a[0] + Math.cos(r) * len, a[1] + Math.sin(r) * len]; }
  }
  return b;
}

/** A hand-drawn spiral (at least one turn and a quarter, radius growing or shrinking steadily) → a neat
 *  spiral, kept as a curved line through bend points so it can be edited like the other curves. */
function spiralOf(pts: Pt[]): Shape | null {
  if (pts.length < 20) return null;
  // Angle turned and distance from a centre, for each point; and how well the distance grows with the angle.
  const fit = (cx: number, cy: number) => {
    let total = 0, prev = Math.atan2(pts[0][1] - cy, pts[0][0] - cx);
    const th: number[] = [0], rs: number[] = [Math.hypot(pts[0][0] - cx, pts[0][1] - cy)];
    for (let i = 1; i < pts.length; i++) {
      const a = Math.atan2(pts[i][1] - cy, pts[i][0] - cx);
      let d = a - prev; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      total += d; prev = a; th.push(total); rs.push(Math.hypot(pts[i][0] - cx, pts[i][1] - cy));
    }
    const n = th.length, mt = th.reduce((a, b) => a + b, 0) / n, mr = rs.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (th[i] - mt) * (rs[i] - mr); sxx += (th[i] - mt) ** 2; syy += (rs[i] - mr) ** 2; }
    const slope = sxy / (sxx || 1), r0 = mr - slope * mt;
    let err = 0; for (let i = 0; i < n; i++) err += (rs[i] - (r0 + slope * th[i])) ** 2;
    return { cx, cy, total, slope, r0, mr, corr: sxy / Math.sqrt(sxx * syy || 1), err: err / n };
  };
  // The middle of the points is not the spiral's centre (the outer turn weighs more): the centre that makes the
  // distance grow most evenly with the angle is searched around it.
  let best = fit(pts.reduce((m, p) => m + p[0], 0) / pts.length, pts.reduce((m, p) => m + p[1], 0) / pts.length);
  if (Math.abs(best.total) / (2 * Math.PI) < 1.25) return null;
  for (let step = best.mr * 0.25; step > best.mr * 0.01; step /= 2) {
    let moved = true;
    while (moved) {
      moved = false;
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const f = fit(best.cx + dx, best.cy + dy);
        if (f.err < best.err && Math.abs(f.total) / (2 * Math.PI) >= 1.25) { best = f; moved = true; }
      }
    }
  }
  const { cx, cy, total, slope, r0, corr } = best;
  const turns = Math.abs(total) / (2 * Math.PI);
  // The radius must follow the angle (correlation close to 1 or -1), unlike a circle drawn twice, and change a
  // lot from start to end: a circle closed with some overlap, a little smaller at the end, is not a spiral.
  if (Math.abs(corr) < 0.85) return null;
  const rEnd = Math.abs(slope * total), rMax = Math.max(Math.abs(r0), Math.abs(r0 + slope * total));
  if (rEnd < rMax * 0.4) return null;
  const a0 = Math.atan2(pts[0][1] - cy, pts[0][0] - cx), dir = Math.sign(total);
  const k = Math.max(12, Math.round(turns * 12));
  const v: Pt[] = [];
  for (let i = 0; i <= k; i++) { const t = (i / k) * total, r = Math.max(0, r0 + slope * t); v.push([cx + r * Math.cos(a0 + t), cy + r * Math.sin(a0 + t)]); }
  void dir;
  return { kind: 'line', v };
}

/** Opposite sides almost parallel (within 7°) and almost as long (within 15%): meant as a parallelogram. */
function nearParallelogram(v: Pt[]): boolean {
  for (const i of [0, 1]) {
    const a = sub(v[i + 1], v[i]), b = sub(v[(i + 3) % 4], v[(i + 2) % 4]);
    const la = len2(a), lb = len2(b);
    if (!la || !lb || Math.abs(la - lb) > Math.max(la, lb) * 0.15) return false;
    if (Math.abs(cross(a, b)) / (la * lb) > Math.sin((7 * Math.PI) / 180) || a[0] * b[0] + a[1] * b[1] > 0) return false;
  }
  return true;
}

/** A 4-corner shape that is almost an axis-aligned rectangle becomes exactly one. */
function squareUp(v: Pt[]): Pt[] {
  const angles = v.map((p, i) => { const q = v[(i + 1) % 4]; return Math.abs(((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI + 360) % 90); });
  const aligned = angles.every((a) => a < 10 || a > 80);
  if (!aligned) return v;
  const xs = v.map((p) => p[0]).sort((a, b) => a - b), ys = v.map((p) => p[1]).sort((a, b) => a - b);
  const x0 = (xs[0] + xs[1]) / 2, x1 = (xs[2] + xs[3]) / 2, y0 = (ys[0] + ys[1]) / 2, y1 = (ys[2] + ys[3]) / 2;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** Points of a stroke drawing the shape (x, y, pressure triples). */
export function shapePoints(sh: Shape): number[] {
  const out: number[] = [];
  const add = (x: number, y: number) => out.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, 0.5);
  if (sh.kind === 'ellipse') {
    const [[x0, y0], [x1, y1]] = sh.v;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
    const co = Math.cos(sh.rot ?? 0), si = Math.sin(sh.rot ?? 0);
    for (let i = 0; i <= 72; i++) { const t = (i / 72) * Math.PI * 2, ex = rx * Math.cos(t), ey = ry * Math.sin(t); add(cx + ex * co - ey * si, cy + ex * si + ey * co); }
  } else if (sh.kind === 'line' && (sh.v.length > 2 || sh.arrow)) {
    // A line through bend points (a smooth curve), with its arrow heads.
    const c = sh.v.length > 2 ? spline(sh.v) : sh.v;
    // The head lines up with the last stretch of the curve as long as the head itself (not just the last sample):
    // on a bent arrow it then looks like it continues the line.
    const back = (from: number, step: number) => { const tip = c[from]; let i = from; while (i + step >= 0 && i + step < c.length && dist(c[i], tip) < headLen(sh)) i += step; return c[i === from ? from + step : i]; };
    if (sh.arrow === 2) heads(sh.v.length > 2 ? back(0, 1) : c[1], c[0], sh, add, true);
    for (let i = 0; i < c.length - 1; i++) {
      const [ax, ay] = c[i], [bx, by] = c[i + 1];
      const n = sh.v.length > 2 ? 1 : 8;
      for (let k = 0; k < n; k++) add(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
    }
    add(c[c.length - 1][0], c[c.length - 1][1]);
    if (sh.arrow) heads(sh.v.length > 2 ? back(c.length - 1, -1) : c[c.length - 2], c[c.length - 1], sh, add, false);
  } else {
    // Straight sides: extra points on each side keep the line straight after smoothing.
    for (let i = 0; i < sh.v.length - 1; i++) {
      const [ax, ay] = sh.v[i], [bx, by] = sh.v[i + 1];
      for (let k = 0; k < 8; k++) add(ax + ((bx - ax) * k) / 8, ay + ((by - ay) * k) / 8);
    }
    const last = sh.v[sh.v.length - 1];
    add(last[0], last[1]);
  }
  return out;
}

/** Length of an arrow head: small, in proportion to the body (about a sixth of it), never above 14 px at the default size. */
function headLen(sh: Shape): number {
  const len = sh.v.length > 1 ? dist(sh.v[0], sh.v[sh.v.length - 1]) : 40;
  return Math.max(3, Math.min(14, Math.max(6, len * 0.16)) * (sh.headK ?? 1));
}
/** Arrow head at b, coming from a: tip → barb, back to the tip, → the other barb (then back to the tip). */
function heads(a: Pt, b: Pt, sh: Shape, add: (x: number, y: number) => void, atStart: boolean) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const L = headLen(sh);
  const h1: Pt = [b[0] - L * Math.cos(ang - 0.4), b[1] - L * Math.sin(ang - 0.4)], h2: Pt = [b[0] - L * Math.cos(ang + 0.4), b[1] - L * Math.sin(ang + 0.4)];
  const seq = atStart ? [h1, b, h2, b] : [b, h1, b, h2];
  for (const q of seq) add(q[0], q[1]);
}
/**
 * A smooth curve through the points: centripetal Catmull-Rom, which never makes loops or sharp kinks when
 * bend points are close together or unevenly spaced (the plain version did), with more samples on long stretches.
 */
export function spline(v: Pt[], per = 14): Pt[] {
  const out: Pt[] = [];
  const n = v.length;
  if (n < 3) return v.slice();
  // Virtual end points continue the first and last stretch with the same bend (not straight on), so the curve
  // keeps curving right to its ends (a spiral, a bent arrow).
  const ext = (a: Pt, b: Pt, c: Pt): Pt => [3 * a[0] - 3 * b[0] + c[0], 3 * a[1] - 3 * b[1] + c[1]];
  const P = [ext(v[0], v[1], v[2]), ...v, ext(v[n - 1], v[n - 2], v[n - 3])];
  const knot = (a: Pt, b: Pt) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const steps = Math.max(per, Math.min(60, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6)));
    for (let k = 0; k < steps; k++) {
      const t = t1 + ((t2 - t1) * k) / steps;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => { const w = (t - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]; };
      const a1 = lerp(p0, p1, t0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3);
      const b1 = lerp(a1, a2, t0, t2), b2 = lerp(a2, a3, t1, t3);
      out.push(lerp(b1, b2, t1, t2));
    }
  }
  out.push(v[n - 1]);
  return out;
}

/**
 * An arrow drawn in one go: a long shaft, then the two barbs of the head at one end (pointing back along the
 * shaft, one on each side). Returns the arrow as a line with a head, or null.
 */
function arrowOf(pts: Pt[], diag: number): Shape | null {
  const s = simplify(pts, diag * 0.05);
  if (s.length < 4 || s.length > 8) return null;
  let k = 0, best = 0;
  for (let i = 0; i < s.length - 1; i++) { const d = dist(s[i], s[i + 1]); if (d > best) { best = d; k = i; } }
  if (best < diag * 0.55) return null;
  const isHead = (tail: Pt, tip: Pt, others: Pt[]) => {
    const L = dist(tail, tip), ux = (tip[0] - tail[0]) / L, uy = (tip[1] - tail[1]) / L;
    let left = false, right = false;
    for (const p of others) {
      const vx = p[0] - tip[0], vy = p[1] - tip[1], d = Math.hypot(vx, vy);
      if (d < Math.max(2, L * 0.04)) continue; // back at the tip
      if (d > L * 0.55) return false;
      const along = (vx * ux + vy * uy) / d, cross = ux * vy - uy * vx;
      if (along > -0.25 || along < -0.99) return false; // a barb points back, at an angle
      if (cross > 0) left = true; else right = true;
    }
    return left && right;
  };
  if (k === 0 && isHead(s[0], s[1], s.slice(2))) return { kind: 'line', v: [s[0], s[1]], arrow: 1 };
  if (k === s.length - 2 && isHead(s[s.length - 1], s[s.length - 2], s.slice(0, -2))) return { kind: 'line', v: [s[s.length - 1], s[s.length - 2]], arrow: 1 };
  return null;
}

/** Interior angle (degrees) at vertex i of a closed polygon (v[0] repeated at the end). */
export function vertexAngle(v: Pt[], i: number) {
  const n = v.length - 1;
  const p = v[(i - 1 + n) % n], c = v[i % n], q = v[(i + 1) % n];
  const a1 = Math.atan2(p[1] - c[1], p[0] - c[0]), a2 = Math.atan2(q[1] - c[1], q[0] - c[0]);
  let d = Math.abs(((a1 - a2) * 180) / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * The regular polygon with as many sides as this closed one, in the same place and of about the same size: centre
 * at the middle of the corners, corners at their average distance. With the same number of sides it is turned to
 * lie over the drawn corners as well as it can (all of them count, not only the first); with a side more or less it
 * stands on a flat side, as tilted as the figure was. Almost level, it is made exactly level (level = false: never).
 */
export function regularize(sh: Shape, sides?: number, level = true): Shape | null {
  const v = sh.v;
  if (sh.kind !== 'polygon' || v.length < 4 || v[0][0] !== v[v.length - 1][0] || v[0][1] !== v[v.length - 1][1]) return null;
  const c = v.slice(0, -1), m = c.length, n = Math.max(3, Math.min(24, sides ?? m));
  const cx = c.reduce((a, p) => a + p[0], 0) / m, cy = c.reduce((a, p) => a + p[1], 0) / m;
  const r = c.reduce((a, p) => a + Math.hypot(p[0] - cx, p[1] - cy), 0) / m;
  // Keep the turning direction of the drawing.
  let area = 0; for (let i = 0; i < m; i++) { const p = c[i], q = c[(i + 1) % m]; area += p[0] * q[1] - q[0] * p[1]; }
  const dir = area >= 0 ? 1 : -1, step = (dir * 2 * Math.PI) / n;
  let a0: number;
  if (n === m) {
    // The turn that brings the regular corners nearest to the drawn ones (least squares over all corners).
    let sc = 0, ss = 0;
    c.forEach((p, i) => { const ux = Math.cos(i * step), uy = Math.sin(i * step), px = p[0] - cx, py = p[1] - cy; sc += ux * px + uy * py; ss += ux * py - uy * px; });
    a0 = Math.atan2(ss, sc);
  } else {
    // A flat side at the bottom (the page's y grows downwards), turned as much as the drawing's straightest side.
    const tilt = levelOff(sh);
    a0 = Math.PI / 2 + Math.PI / n + tilt;
  }
  const out: Pt[] = Array.from({ length: n }, (_, i) => [cx + r * Math.cos(a0 + i * step), cy + r * Math.sin(a0 + i * step)] as Pt);
  const { lock: _l, k: _k, ...rest } = sh;
  let res: Shape = { ...rest, v: [...out, out[0]] };
  if (level) res = levelShape(res);
  return { ...res, v: res.v.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100] as Pt) };
}

/** Signed turn (radians) of the side closest to the page's horizontal or vertical. */
function levelOff(sh: Shape): number {
  let off = 0, best = Infinity;
  for (let i = 0; i < sh.v.length - 1; i++) {
    const [ax, ay] = sh.v[i], [bx, by] = sh.v[i + 1];
    if (Math.hypot(bx - ax, by - ay) < 1e-6) continue;
    const o = offHorizon(Math.atan2(by - ay, bx - ax));
    if (Math.abs(o) < best) { best = Math.abs(o); off = o; }
  }
  return off;
}
