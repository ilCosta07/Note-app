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
  return n > 0 && inside / n >= 0.5;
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
  return { ...s, pts, size: keepWidth ? s.size : Math.round(s.size * t.k * 1000) / 1000, ...(shape ? { shape } : {}), ...(s.dashPat && !keepWidth ? { dashPat: s.dashPat.map((d) => Math.round(d * t.k * 100) / 100) } : {}) };
}

/** Centre of a shape (middle of its corners, or of the ellipse). */
export function shapeCenter(sh: Shape): Pt {
  const v = sh.kind === 'polygon' && sh.v.length > 3 ? sh.v.slice(0, -1) : sh.v;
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

// ---- shape recognition ----
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** Ramer–Douglas–Peucker simplification. */
function simplify(pts: Pt[], eps: number): Pt[] {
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
}

/** Recognise a hand-drawn line, triangle, rectangle/quadrilateral, polygon or ellipse. */
export function recognize(raw: number[]): Shape | null {
  const pts: Pt[] = [];
  for (let i = 0; i < raw.length; i += 3) pts.push([raw[i], raw[i + 1]]);
  if (pts.length < 4) return null;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  if (len < 15) return null;
  const a = pts[0], b = pts[pts.length - 1];
  // Straight line: every point close to the segment between the ends.
  const maxOff = Math.max(...pts.map((p) => segDist(p, a, b)));
  if (maxOff < Math.max(3, len * 0.05)) return { kind: 'line', v: [a, b] };
  const closed = dist(a, b) < len * 0.2;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
  const diag = Math.hypot(bx1 - bx0, by1 - by0);
  if (!closed) {
    const s = simplify(pts, diag * 0.06);
    return s.length <= 4 ? { kind: 'polygon', v: s.map(snapPt) as Pt[] } : null;
  }
  const loop = [...pts.slice(0, -1), pts[0]];
  const s = simplify(loop, diag * 0.07);
  const corners = s.slice(0, -1);
  if (corners.length >= 3 && corners.length <= 6) {
    // Compare with an ellipse: a smooth round shape keeps far from its simplified polygon.
    const polyErr = Math.max(...pts.map((p) => Math.min(...corners.map((c, i) => segDist(p, c, corners[(i + 1) % corners.length])))));
    if (polyErr < diag * 0.08) {
      let v = corners;
      if (v.length === 4) v = squareUp(v);
      return { kind: 'polygon', v: [...v, v[0]] };
    }
  }
  return { kind: 'ellipse', v: [[bx0, by0], [bx1, by1]] };
}
const snapPt = (p: Pt): Pt => p;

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

/** Interior angle (degrees) at vertex i of a closed polygon (v[0] repeated at the end). */
export function vertexAngle(v: Pt[], i: number) {
  const n = v.length - 1;
  const p = v[(i - 1 + n) % n], c = v[i % n], q = v[(i + 1) % n];
  const a1 = Math.atan2(p[1] - c[1], p[0] - c[0]), a2 = Math.atan2(q[1] - c[1], q[0] - c[0]);
  let d = Math.abs(((a1 - a2) * 180) / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
}
