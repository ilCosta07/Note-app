// The pure handwriting renderer: no app state, no DOM (it also runs in the drawing worker, inkworker.ts).
// ink.ts re-exports all of it, so the rest of the app keeps importing from './ink'.

/** The highlighter's usual see-through look; its opacity setting goes from a tenth of this up to fully opaque. */
export const HL_ALPHA = 0.35;
export type Kind = 'pen' | 'fountain' | 'calligraphy' | 'brush' | 'marker' | 'pencil' | 'highlighter' | 'tape' | 'laser' | 'lasso' | 'eraser' | 'shapes';
export type DrawKind = Exclude<Kind, 'eraser' | 'laser' | 'lasso' | 'shapes'>;

export interface Stroke {
  tool: DrawKind;
  /** 'ink' = default ink, black on light theme and white on dark theme. */
  color: string;
  /** Width in page units. */
  size: number;
  /** Whether pen pressure changes the width (missing = true, for older strokes). */
  pressure?: boolean;
  /** Flat list of x, y, pressure triples. */
  pts: number[];
  /** Layer id (missing = the first layer). */
  layer?: string;
  /** For recognised shapes: the geometry, so corners and angles can be edited later. */
  shape?: import('./geometry').Shape;
  /** Strokes of one drawing (e.g. cartesian axes): erased and selected together. */
  group?: string;
  /** Graphs from the Shapes tool (axes, parabola, wave, function): how they were made, so a tap can change them. */
  graph?: import('./shapes').GraphSpec;
  /** 0–1, missing = the tool's normal look. */
  opacity?: number;
  /** Highlighter and tape tip: 'flat' (chisel, straight ends, the default) or 'round'. */
  cap?: 'flat' | 'round';
  /** Tape: a small decoration repeated over it. */
  pattern?: TapePattern;
  /** Shapes: filled with a light tint of the colour (true) or solid ('solid', e.g. arrow heads). Closed shapes only. */
  fill?: boolean | 'solid';
  /** A filled shape without its outline (false); missing = outline drawn. */
  outline?: false;
  /** Line type: short dashes (true), long dashes, dots, dash-dot. Missing = continuous. */
  dash?: LineType;
  /** Exact dash and gap lengths (page units), e.g. from a row of hand-drawn dashes tidied up. */
  dashPat?: number[];
  /** Written while recording: which recording, and when (ms from its start). */
  rec?: string;
  t?: number;
}
export type LineType = boolean | 'long' | 'dot' | 'dashdot';
export type TapePattern = 'stripes' | 'dots' | 'grid' | 'zigzag' | 'hearts' | 'stars' | 'waves';
/** Dash pattern for a line of width w. */
export function dashPattern(s: Pick<Stroke, 'dash' | 'dashPat'>, w: number): number[] | null {
  if (s.dashPat) return s.dashPat;
  if (!s.dash) return null;
  const u = Math.max(w, 1);
  if (s.dash === 'dot') return [0.001, u * 2.2];
  if (s.dash === 'long') return [u * 9, u * 3.5];
  if (s.dash === 'dashdot') return [u * 7, u * 2.8, 0.001, u * 2.8];
  return [Math.max(u * 3, 3), Math.max(u * 2.1, 2.2)];
}

export interface Layer {
  id: string; name: string; visible: boolean; opacity: number;
  /** Set when the layer exists only on one page; missing = on every page of the note. */
  pageId?: string;
}

export const BASE_LAYER = 'base';
export const strokeLayer = (s: Stroke) => s.layer ?? BASE_LAYER;

/** A canvas for small tiles (tape decorations, pencil grain): a normal one on the page, an offscreen one in the worker. */
function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}
/** Strokes drawn faded (replaying a recording: what was not written yet). Set by ink.ts; none in the worker. */
let fadeHook: ((s: Stroke) => boolean) | null = null;
export const setFadeHook = (f: ((s: Stroke) => boolean) | null) => { fadeHook = f; };

/**
 * Tape strokes currently uncovered (only for this session; tape is covered again when the app reopens). Kept by
 * where the tape is and its colour, not by the stroke object: the page's strokes are often rebuilt (moving,
 * straightening, scrolling far and back) and an open tape must not close by itself.
 */
const tapeKey = (s: Stroke) => `${s.pts[0]},${s.pts[1]},${s.pts[s.pts.length - 3]},${s.pts[s.pts.length - 2]},${s.pts.length},${s.color}`;
const openTapes = new Set<string>();
export const revealedTapes = {
  has: (s: Stroke) => openTapes.has(tapeKey(s)),
  add: (s: Stroke) => { openTapes.add(tapeKey(s)); },
  delete: (s: Stroke) => openTapes.delete(tapeKey(s)),
};

/** A tile with the tape's colour and its decoration, repeated along the tape (cached). */
const tileCache = new Map<string, CanvasPattern | null>();
function tapePattern(ctx: CanvasRenderingContext2D, color: string, pat: TapePattern, size: number): CanvasPattern | null {
  const u = Math.max(4, Math.round(size * 0.5 * 2) / 2);
  const key = `${color}|${pat}|${u}`;
  if (tileCache.has(key)) return tileCache.get(key)!;
  const c = makeCanvas(1, 1);
  const k = 4; // drawn at 4× so it stays sharp when zoomed in
  c.width = c.height = u * k;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(k, k);
  g.fillStyle = color; g.fillRect(0, 0, u, u);
  g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = u * 0.12; g.lineCap = 'round'; g.lineJoin = 'round';
  const h = u / 2;
  g.beginPath();
  if (pat === 'stripes') { g.moveTo(-1, u * 0.25 + 1); g.lineTo(u * 0.25 + 1, -1); g.moveTo(-1, u + 1); g.lineTo(u + 1, -1); g.moveTo(u * 0.75 - 1, u + 1); g.lineTo(u + 1, u * 0.75 - 1); g.lineWidth = u * 0.16; g.stroke(); }
  else if (pat === 'dots') { g.arc(h, h, u * 0.16, 0, Math.PI * 2); g.fill(); }
  else if (pat === 'grid') { g.lineWidth = u * 0.07; g.moveTo(h, 0); g.lineTo(h, u); g.moveTo(0, h); g.lineTo(u, h); g.stroke(); }
  else if (pat === 'zigzag') { g.moveTo(0, h * 1.25); g.lineTo(h, h * 0.75); g.lineTo(u, h * 1.25); g.stroke(); }
  else if (pat === 'waves') { g.moveTo(0, h); g.quadraticCurveTo(u * 0.25, h * 0.55, h, h); g.quadraticCurveTo(u * 0.75, h * 1.45, u, h); g.stroke(); }
  else if (pat === 'hearts') { const r = u * 0.12; g.moveTo(h, h + r * 2); g.bezierCurveTo(h - r * 3, h, h - r * 1.6, h - r * 2.2, h, h - r * 0.8); g.bezierCurveTo(h + r * 1.6, h - r * 2.2, h + r * 3, h, h, h + r * 2); g.fill(); }
  else if (pat === 'stars') { const R = u * 0.26, r = R * 0.45; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r : R; const x = h + q * Math.cos(a), y = h + q * Math.sin(a); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.fill(); }
  const p = ctx.createPattern(c, 'repeat');
  p?.setTransform(new DOMMatrix().scale(1 / k));
  tileCache.set(key, p);
  return p;
}

// ---- rendering ----
/** Colour used for 'ink' (automatic) strokes on the sheet being drawn. */
let autoInkColor = '#1c1d21';
export function inkColor(c: string) {
  return c === 'ink' ? autoInkColor : c;
}

let layerAlpha = 1;
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, auto?: string) {
  if (auto) autoInkColor = auto;
  const p = s.pts;
  const n = p.length / 3;
  if (!n) return;
  const usePressure = s.pressure !== false && PRESSURE_KINDS.has(s.tool);
  ctx.save();
  ctx.lineCap = (s.tool === 'tape' || s.tool === 'highlighter') && s.cap !== 'round' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = inkColor(s.color);
  ctx.globalAlpha = Math.min(1, (s.tool === 'highlighter' ? HL_ALPHA : 1) * (s.opacity ?? 1)) * layerAlpha;
  // Replaying a recording: what was not written yet at this moment stays faded.
  if (fadeHook?.(s)) ctx.globalAlpha *= 0.12;
  // Pencil: graphite grain instead of flat ink, darker where you press harder.
  if (s.tool === 'pencil') {
    ctx.strokeStyle = ctx.fillStyle = graphite(inkColor(s.color));
    ctx.globalAlpha *= usePressure ? 0.5 + 0.5 * Math.min(1, avgPressure(p) * 1.4) : 0.85;
  }
  const tapeOpen = s.tool === 'tape' && revealedTapes.has(s);
  if (tapeOpen) ctx.globalAlpha = 0.18 * layerAlpha;
  else if (s.tool === 'tape' && s.pattern) { const tp = tapePattern(ctx, inkColor(s.color), s.pattern, s.size); if (tp) ctx.strokeStyle = ctx.fillStyle = tp; }

  if (n === 1) {
    ctx.beginPath();
    // A dot is always visible, even tapped lightly (little pressure).
    ctx.arc(p[0], p[1], Math.max(width(s, p[2], usePressure), s.size * 0.8) / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (((usePressure && s.tool !== 'pencil') || s.tool === 'calligraphy') && !s.dash && !s.dashPat) {
    // Without a pressure-sensitive pen (finger, mouse) the fountain pen and the brush follow the speed instead:
    // a quick line is thinner, a slow one fuller, and both taper at the ends like real ink.
    const pr = effectivePressure(s);
    // Variable width: one short curve per segment, width from pen pressure (and, for the calligraphy nib, direction).
    // Pieces with (almost) the same width are joined in one path: far fewer drawing calls,
    // which keeps zooming and scrolling smooth on pages full of writing.
    let mx = p[0], my = p[1];
    let curW = -1;
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const nx = i < n - 1 ? (x + p[i * 3 + 3]) / 2 : x;
      const ny = i < n - 1 ? (y + p[i * 3 + 4]) / 2 : y;
      const w = width(s, (pr[i - 1] + pr[i]) / 2, usePressure) * nib(s, p[i * 3 - 3], p[i * 3 - 2], x, y);
      if (curW < 0 || Math.abs(w - curW) > Math.max(0.04, curW * 0.06)) {
        if (curW >= 0) ctx.stroke();
        curW = w;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(mx, my);
      }
      ctx.quadraticCurveTo(x, y, nx, ny);
      mx = nx; my = ny;
    }
    if (curW >= 0) ctx.stroke();
  } else {
    // One path, so translucent tools don't get darker where they overlap.
    ctx.lineWidth = width(s, avgPressure(p), usePressure);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    // Recognised shapes keep sharp corners: straight segments, no smoothing.
    if (s.shape && s.shape.kind !== 'ellipse') for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
    else for (let i = 1; i < n - 1; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      ctx.quadraticCurveTo(x, y, (x + p[i * 3 + 3]) / 2, (y + p[i * 3 + 4]) / 2);
    }
    // A closed figure ends where it started: the path is closed, so that corner is joined like all the others
    // (before, the two ends met there with their caps: a round corner among sharp ones, a notch with the highlighter).
    const closed = closedShape(s);
    if (closed) ctx.closePath(); else ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
    if (s.shape?.kind === 'polygon') { ctx.lineJoin = 'miter'; ctx.miterLimit = MITER; }
    // Arrow heads drawn with a flat tip (highlighter) looked cut off: round ends there.
    if (s.shape?.arrow) ctx.lineCap = 'round';
    if (s.fill && (s.shape?.kind === 'polygon' || s.shape?.kind === 'ellipse')) {
      const a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * (s.fill === 'solid' ? 1 : 0.22);
      // See-through outline (highlighter, lighter colour): the filling stops where the outline begins, or the
      // inner half of the outline is coloured twice and the edge looks like two stripes.
      const inner = s.outline !== false && closed && a0 < 1 ? insetLoop(p, ctx.lineWidth / 2) : null;
      if (inner && !inner.length) { /* nothing inside the outline */ }
      else if (inner) {
        ctx.beginPath(); ctx.moveTo(inner[0], inner[1]);
        for (let i = 2; i < inner.length; i += 2) ctx.lineTo(inner[i], inner[i + 1]);
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(p[0], p[1]);
        for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
        ctx.closePath();
      } else ctx.fill();
      ctx.globalAlpha = a0;
      // Only the filling: the outline is left out.
      if (s.outline === false) { ctx.restore(); return; }
    }
    // Dashed lines are one path, so the dashes keep their rhythm along the whole stroke.
    const pat = dashPattern(s, ctx.lineWidth);
    if (pat) { ctx.setLineDash(pat); if (s.dash === 'dot' || s.dash === 'dashdot') ctx.lineCap = 'round'; }
    if (s.tool === 'marker') {
      // Felt tip: the ink bleeds a little into the paper, so the edge is soft.
      const w0 = ctx.lineWidth, a0 = ctx.globalAlpha;
      ctx.lineWidth = w0 * 1.18; ctx.globalAlpha = a0 * 0.35; ctx.stroke();
      ctx.lineWidth = w0; ctx.globalAlpha = a0;
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Corners of figures are sharp up to this point (an angle of about 11°); sharper ones are cut flat. */
const MITER = 10;
/** A figure whose outline goes back to where it started (polygon, circle, oval). */
export function closedShape(s: Stroke) {
  const k = s.shape?.kind, p = s.pts, n = p.length;
  if (k === 'ellipse') return n >= 9;
  if (k !== 'polygon' || n < 9) return false;
  return Math.abs(p[0] - p[n - 3]) < 0.02 && Math.abs(p[1] - p[n - 2]) < 0.02;
}
/** The closed outline p (x, y, pressure) moved inwards by d: where the inner edge of a line of width 2d runs. */
export function insetLoop(p: number[], d: number): number[] | null {
  const q: number[] = [];
  for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1]; if (!q.length || Math.hypot(x - q[q.length - 2], y - q[q.length - 1]) > 1e-3) q.push(x, y); }
  if (q.length > 2 && Math.hypot(q[0] - q[q.length - 2], q[1] - q[q.length - 1]) < 1e-3) q.length -= 2;
  const m = q.length / 2;
  if (m < 3) return null;
  let area = 0;
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; area += q[i * 2] * q[j * 2 + 1] - q[j * 2] * q[i * 2 + 1]; }
  if (Math.abs(area) < 1e-6) return null;
  const sg = area > 0 ? 1 : -1; // inwards is to the left of each side when the outline turns that way
  const out: number[] = [];
  for (let i = 0; i < m; i++) {
    const a = (i - 1 + m) % m, b = (i + 1) % m;
    const e1x = q[i * 2] - q[a * 2], e1y = q[i * 2 + 1] - q[a * 2 + 1], e2x = q[b * 2] - q[i * 2], e2y = q[b * 2 + 1] - q[i * 2 + 1];
    const l1 = Math.hypot(e1x, e1y), l2 = Math.hypot(e2x, e2y);
    const n1x = (-e1y / l1) * sg, n1y = (e1x / l1) * sg, n2x = (-e2y / l2) * sg, n2y = (e2x / l2) * sg;
    // The two sides moved in by d meet at the corner moved along the bisector by d / cos(half the turn).
    let bx = n1x + n2x, by = n1y + n2y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) { bx = n1x; by = n1y; } else { bx /= bl; by /= bl; }
    const cos = Math.max(0.1, bx * n1x + by * n1y);
    out.push(q[i * 2] + (bx * d) / cos, q[i * 2 + 1] + (by * d) / cos);
  }
  // A small figure with a wide line: the outline covers it all, nothing is left to fill.
  let a2 = 0;
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; a2 += out[i * 2] * out[j * 2 + 1] - out[j * 2] * out[i * 2 + 1]; }
  return a2 * area <= 0 || Math.abs(a2) > Math.abs(area) ? [] : out;
}
export const PRESSURE_KINDS = new Set<string>(['pen', 'fountain', 'calligraphy', 'brush', 'pencil']);
export function width(s: Stroke, pressure: number, usePressure: boolean) {
  if (!usePressure) return s.size;
  if (s.tool === 'fountain') return s.size * (0.25 + 1.5 * pressure);
  if (s.tool === 'brush') return s.size * (0.12 + 2 * pressure * pressure);
  if (s.tool === 'pencil') return s.size * (0.8 + 0.4 * pressure);
  // Ballpoint: the ball rolls at almost the same width, pressure changes it only a little.
  if (s.tool === 'pen') return s.size * (0.75 + 0.5 * pressure);
  return s.size * (0.5 + pressure);
}

/** Pressure along the stroke: the pen's own, or for fountain pen and brush without one, made from speed and ends. */
// Keyed by stroke and length: the stroke being drawn grows, so its cached values must follow.
// Kept as 4-byte numbers: one value per point of every stroke on screen (a full page holds tens of thousands).
const pressCache = new WeakMap<Stroke, { n: number; r: Float32Array }>();
function effectivePressure(s: Stroke): Float32Array {
  const p = s.pts, n = p.length / 3;
  const c = pressCache.get(s);
  if (c && c.n === n) return c.r;
  const r = new Float32Array(n);
  let flat = true;
  for (let i = 0; i < n; i++) { r[i] = p[i * 3 + 2]; if (i && Math.abs(r[i] - r[0]) > 0.02) flat = false; }
  if (flat && n > 2 && (s.tool === 'fountain' || s.tool === 'brush')) {
    let v = 0.5;
    for (let i = 0; i < n; i++) {
      const d = i ? Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]) : 0;
      const target = Math.max(0.2, Math.min(0.85, 0.85 - d / (s.size * 8)));
      v = i ? v * 0.75 + target * 0.25 : target; // smoothed, no sudden jumps
      r[i] = v;
    }
    // Taper the first and last few points, as ink does when the nib lands and lifts.
    const t = Math.min(5, Math.floor(n / 3));
    for (let i = 0; i < t; i++) { const f = 0.45 + 0.55 * (i / t); r[i] *= f; r[n - 1 - i] *= f; }
  }
  pressCache.set(s, { n, r });
  return r;
}

/** A small repeating tile of graphite grain in the given colour (cached per colour). */
const grains = new Map<string, CanvasPattern | string>();
function graphite(color: string): CanvasPattern | string {
  let g = grains.get(color);
  if (g) return g;
  g = color;
  try {
    const c = makeCanvas(48, 48);
    const x = c.getContext('2d')!;
    x.fillStyle = color;
    x.globalAlpha = 0.55; x.fillRect(0, 0, 48, 48);
    // Deterministic speckles: the same grain every time the page is drawn.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) { x.globalAlpha = 0.25 + rnd() * 0.75; x.fillRect(rnd() * 48, rnd() * 48, 0.8 + rnd() * 0.9, 0.8 + rnd() * 0.9); }
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { x.globalAlpha = 0.4 + rnd() * 0.6; x.fillRect(rnd() * 48, rnd() * 48, 0.9, 0.9); }
    g = x.createPattern(c, 'repeat') ?? color;
  } catch { /* no canvas (tests): plain colour */ }
  grains.set(color, g);
  return g;
}
/** Calligraphy nib held at 45°: thin along the nib, full width across it. */
export function nib(s: Stroke, x0: number, y0: number, x1: number, y1: number) {
  if (s.tool !== 'calligraphy') return 1;
  const a = Math.atan2(y1 - y0, x1 - x0);
  return 0.18 + 0.82 * Math.abs(Math.sin(a - Math.PI / 4));
}
const avgPressure = (p: number[]) => { let t = 0; for (let i = 2; i < p.length; i += 3) t += p[i]; return t / (p.length / 3); };

// Bounding boxes, cached per stroke, so only strokes on screen get drawn.
const boxes = new WeakMap<Stroke, [number, number, number, number]>();
export function strokeBox(s: Stroke) {
  let b = boxes.get(s);
  if (!b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = s.pts[i], y = s.pts[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    // Sharp corners of a figure reach out further than the line's width (up to MITER / 2 widths).
    const m = (s.shape?.kind === 'polygon' ? s.size * (MITER / 2) : s.size * 1.5) + 1;
    b = [x0 - m, y0 - m, x1 + m, y1 + m];
    boxes.set(s, b);
  }
  return b;
}

export interface View { x0: number; y0: number; x1: number; y1: number }
export function drawAll(ctx: CanvasRenderingContext2D, strokes: Stroke[], auto = '#1c1d21', layers: Layer[] = [{ id: BASE_LAYER, name: '', visible: true, opacity: 1 }], view?: View) {
  autoInkColor = auto;
  const inView = (s: Stroke) => { if (!view) return true; const b = strokeBox(s); return b[2] >= view.x0 && b[0] <= view.x1 && b[3] >= view.y0 && b[1] <= view.y1; };
  const known = new Set(layers.map((l) => l.id));
  for (const l of layers) {
    if (!l.visible || l.opacity <= 0) continue;
    // Strokes whose layer was deleted fall back to the first layer.
    const mine = strokes.filter((s) => (known.has(strokeLayer(s)) ? strokeLayer(s) : layers[0].id) === l.id && inView(s));
    layerAlpha = l.opacity;
    // Highlighter goes underneath, like a real marker under ink; tape goes on top.
    for (const s of mine) if (s.tool === 'highlighter') drawStroke(ctx, s);
    for (const s of mine) if (s.tool !== 'highlighter' && s.tool !== 'tape') drawStroke(ctx, s);
    for (const s of mine) if (s.tool === 'tape') drawStroke(ctx, s);
  }
  layerAlpha = 1;
}

