// Tidying handwriting: straighten the lines, line up their starts, digital list markers, and (Android, with
// "Il mio carattere") rewrite the writing neatly in your own hand. Everything works on the selected strokes.
import { strokeBox, type Stroke } from './ink';
import { groupLines, recognizeLines } from './textrec';
import { writeText, missingChars } from './handfont';
import type { Pt } from './geometry';

export const getAutoAlign = () => { try { return localStorage.getItem('autoAlign') === '1'; } catch { return false; } };
export const setAutoAlign = (on: boolean) => { try { localStorage.setItem('autoAlign', on ? '1' : '0'); } catch { /* ignore */ } };

interface Line { strokes: Stroke[]; x0: number; x1: number; base: number; top: number; xh: number; slope: number; a: number }

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

function measure(strokes: Stroke[]): Line {
  const bs = strokes.map(strokeBox);
  const x0 = Math.min(...bs.map((b) => b[0])), x1 = Math.max(...bs.map((b) => b[2]));
  const hs = bs.map((b) => b[3] - b[1]);
  // The baseline: where most strokes end at the bottom (letters with a tail go below it).
  const base = median(bs.map((b) => b[3]));
  const top = Math.min(...bs.map((b) => b[1]));
  const xh = Math.max(4, median(hs) * 0.75);
  // Slope: a straight line through the bottoms of the strokes (least squares), weighted by stroke width.
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const b of bs) { const w = Math.max(1, b[2] - b[0]), x = (b[0] + b[2]) / 2, y = b[3]; sw += w; sx += w * x; sy += w * y; sxx += w * x * x; sxy += w * x * y; }
  const den = sw * sxx - sx * sx;
  const slope = den > 1e-6 && x1 - x0 > xh * 3 ? (sw * sxy - sx * sy) / den : 0;
  // Baseline y = a + slope·x, through the median bottom at the middle of the line.
  const a = base - slope * ((x0 + x1) / 2);
  return { strokes, x0, x1, base, top, xh, slope, a };
}

const moveStroke = (s: Stroke, f: (p: Pt) => Pt): Stroke => {
  const pts = s.pts.slice();
  for (let i = 0; i < pts.length; i += 3) { const [x, y] = f([pts[i], pts[i + 1]]); pts[i] = Math.round(x * 100) / 100; pts[i + 1] = Math.round(y * 100) / 100; }
  const { shape, ...rest } = s;
  // Lines and polygons move with their corners and stay editable; an ellipse (kept unturned in v) cannot follow a turn.
  if (shape && shape.kind !== 'ellipse' && !shape.rot) return { ...rest, pts, shape: { ...shape, v: shape.v.map((q) => { const [x, y] = f(q); return [Math.round(x * 100) / 100, Math.round(y * 100) / 100] as Pt; }) } };
  return { ...rest, pts };
};

// ---- list markers ----
export type Marker = 'dot' | 'dash' | 'star' | 'num' | 'letter' | null;
/** What a line starts with, from its recognised text. */
export function markerOf(text: string): { kind: Marker; label: string } {
  const t = text.trim();
  if (/^[•·∙●o°]\s/.test(t) || /^[.]\s/.test(t)) return { kind: 'dot', label: '•' };
  if (/^[-–—~]\s?/.test(t)) return { kind: 'dash', label: '–' };
  if (/^[*★☆✱]\s?/.test(t)) return { kind: 'star', label: '★' };
  const n = /^(\d{1,2})[).:]\s?/.exec(t); if (n) return { kind: 'num', label: n[1] + ')' };
  const l = /^([a-zA-Z])[).]\s?/.exec(t); if (l) return { kind: 'letter', label: l[1].toLowerCase() + ')' };
  return { kind: null, label: '' };
}
/** The strokes of the marker: the ones at the start of the line, before the first wide gap. */
function markerStrokes(l: Line): Stroke[] {
  const sorted = [...l.strokes].sort((a, b) => strokeBox(a)[0] - strokeBox(b)[0]);
  const out: Stroke[] = [];
  let right = -Infinity;
  for (const s of sorted) {
    const b = strokeBox(s);
    if (out.length && b[0] - right > l.xh * 0.45) break;
    out.push(s); right = Math.max(right, b[2]);
    if (right - l.x0 > l.xh * 2.2) break;
  }
  return out.length < sorted.length ? out : [];
}
/** A list marker recognised by its shape: a dot (small and round) or a dash (short and flat), alone before the text. */
function shapeMarker(l: Line): Marker {
  const sorted = [...l.strokes].sort((a, b) => strokeBox(a)[0] - strokeBox(b)[0]);
  if (sorted.length < 2) return null;
  const first = sorted[0], fb = strokeBox(first), w = fb[2] - fb[0], h = fb[3] - fb[1];
  const next = sorted.slice(1).reduce((m, s) => Math.min(m, strokeBox(s)[0]), Infinity);
  if (next - fb[2] < l.xh * 0.45) return null; // not apart from the text
  if (first.shape?.kind === 'ellipse' && Math.max(w, h) < l.xh * 0.9) return 'dot';
  if (w < l.xh * 0.6 && h < l.xh * 0.6) return 'dot';
  if (w < l.xh * 1.6 && w > h * 2.5 && h < l.xh * 0.5) return 'dash';
  return null;
}
/** A neat digital marker in place of the written one. */
function digitalMarker(kind: Marker, cx: number, cy: number, xh: number, pen: Stroke): Stroke[] {
  const base = { ...pen, pressure: false };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  if (kind === 'dot') {
    const r = Math.max(pen.size * 1.2, xh * 0.16);
    return [{ ...base, fill: 'solid', shape: { kind: 'ellipse', v: [[cx - r, cy - r], [cx + r, cy + r]] }, pts: Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * Math.PI * 2; return [r2(cx + r * Math.cos(t)), r2(cy + r * Math.sin(t)), 0.5]; }).flat() }];
  }
  if (kind === 'dash') { const h = xh * 0.4; return [{ ...base, shape: { kind: 'line', v: [[cx - h, cy], [cx + h, cy]] }, pts: [r2(cx - h), r2(cy), 0.5, r2(cx), r2(cy), 0.5, r2(cx + h), r2(cy), 0.5] }]; }
  if (kind === 'star') {
    const R = xh * 0.42, ri = R * 0.42, v: Pt[] = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? ri : R; v.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
    v.push(v[0]);
    return [{ ...base, fill: 'solid', shape: { kind: 'polygon', v }, pts: v.flatMap(([x, y]) => [r2(x), r2(y), 0.5]) }];
  }
  return [];
}

/**
 * Straighten the lines (each one turned around its start so its baseline is level), line up the starts of
 * lines that begin about at the same place, put list markers in a column and make them digital.
 * `texts`: the recognised text of each line (Android), to find list markers; without it only straightening
 * and lining up are done.
 */
export function alignWriting(strokes: Stroke[], texts?: string[]): Stroke[] {
  const groups = groupLines(strokes);
  // Readings that do not match the lines one by one (e.g. the model joined two lines) would go on the wrong line.
  if (texts && texts.length !== groups.length) texts = undefined;
  const used = new Set(groups.flat());
  const others = strokes.filter((s) => !used.has(s)); // shapes and big drawings stay as they are
  const lines = groups.map(measure);
  // Markers by shape count only when at least two lines start with one (a list), so a lone dot is left alone.
  const geoAll = lines.map(shapeMarker);
  const geo = geoAll.filter(Boolean).length >= 2 ? geoAll : lines.map(() => null);
  // Starts close to each other share the leftmost one.
  const lefts: number[] = [];
  const out: Stroke[] = [...others];
  lines.forEach((l, i) => {
    // Turned around the start of its baseline until it is level (only if it is not meant to be slanted much).
    const ang = Math.abs(l.slope) < Math.tan((20 * Math.PI) / 180) ? Math.atan(l.slope) : 0;
    const px = l.x0, py = l.a + l.slope * l.x0;
    const co = Math.cos(-ang), si = Math.sin(-ang);
    const turn = (p: Pt): Pt => { const dx = p[0] - px, dy = p[1] - py; return [px + dx * co - dy * si, py + dx * si + dy * co]; };
    let left = lefts.find((x) => Math.abs(x - l.x0) < l.xh * 1.5);
    if (left === undefined) { left = l.x0; lefts.push(left); }
    const shiftX = left - l.x0;
    let moved = l.strokes.map((s) => moveStroke(s, (p) => { const q = turn(p); return [q[0] + shiftX, q[1]]; }));
    // A written list marker becomes a digital one, in the marker column. From the recognised text, or else from
    // its shape (the reader often drops a written dot): a small mark alone at the start of the line.
    const m = (texts?.[i] ? markerOf(texts[i]) : null) ?? { kind: null as Marker, label: '' };
    if (!m.kind && geo[i]) m.kind = geo[i];
    if (m.kind === 'dot' || m.kind === 'dash' || m.kind === 'star') {
      const ml = measure(moved);
      const mk = markerStrokes(ml);
      if (mk.length) {
        const bs = mk.map(strokeBox);
        const cx = (Math.min(...bs.map((b) => b[0])) + Math.max(...bs.map((b) => b[2]))) / 2;
        const cy = ml.base - ml.xh * 0.5;
        const set = new Set(mk);
        moved = [...moved.filter((s) => !set.has(s)), ...digitalMarker(m.kind, cx, cy, ml.xh, mk[0])];
      }
    }
    out.push(...moved);
  });
  return out;
}

/**
 * Rewrite the selected writing in "Il mio carattere": each line is read (Android) and written again with your
 * own letters, on a straight baseline, from the same start, as tall as before, with the same pen.
 * Lines with characters not in the font stay as they are; their characters are returned in `missing`.
 */
export async function rewriteNeatly(strokes: Stroke[]): Promise<{ strokes: Stroke[]; missing: string[]; done: number }> {
  const groups = groupLines(strokes);
  const used = new Set(groups.flat());
  const out: Stroke[] = strokes.filter((s) => !used.has(s));
  let cands = await recognizeLines(strokes);
  // One reading per line, or none: text read for two lines must not be rewritten on the first one.
  if (cands.length !== groups.length) cands = [];
  const missing = new Set<string>();
  let done = 0;
  const lefts: number[] = [];
  groups.forEach((g, i) => {
    const l = measure(g);
    const text = (cands[i]?.[0] ?? '').trim();
    const pen = g.find((s) => !s.shape) ?? g[0];
    const { pts: _p, shape: _s, fill: _f, ...penProps } = pen;
    const miss = missingChars(text);
    let left = lefts.find((x) => Math.abs(x - l.x0) < l.xh * 1.5);
    if (left === undefined) { left = l.x0; lefts.push(left); }
    const neat = text && !miss.length ? writeText(text, left, l.a + l.slope * l.x0, l.xh, penProps) : null;
    if (neat) { out.push(...neat); done++; } else { miss.forEach((c) => missing.add(c)); out.push(...g); }
  });
  return { strokes: out, missing: [...missing], done };
}

/** One line just written, turned level around its start; null when it is already straight (or meant to slant). */
export function straightenLine(strokes: Stroke[]): Stroke[] | null {
  if (strokes.length < 3) return null;
  const l = measure(strokes);
  const ang = Math.atan(l.slope);
  if (Math.abs(ang) < (1.5 * Math.PI) / 180 || Math.abs(ang) > (20 * Math.PI) / 180) return null;
  const px = l.x0, py = l.a + l.slope * l.x0, co = Math.cos(-ang), si = Math.sin(-ang);
  return strokes.map((s) => moveStroke(s, (p) => { const dx = p[0] - px, dy = p[1] - py; return [px + dx * co - dy * si, py + dx * si + dy * co]; }));
}
