// "Il mio carattere": your own handwriting, written once letter by letter, used to rewrite notes neatly.
// Each character is kept as strokes measured in x-heights from the baseline (x = 0 at its left), so it can be
// drawn at any size, on any line, with any pen.
import { useEffect, useState } from 'react';
import type { Stroke } from './ink';

export interface Glyph { w: number; strokes: number[][]; /** Other ways you write the same letter: used in turn, so the writing looks natural. */ alt?: { w: number; strokes: number[][] }[] } // strokes: [x, y, x, y, …] in x-heights, y up = negative
export type HandFont = Record<string, Glyph>;

/** The characters to write, in groups. */
export const FONT_SETS: { name: string; chars: string }[] = [
  { name: 'minuscole', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { name: 'maiuscole', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: 'accentate', chars: 'àèéìòùÈ' },
  { name: 'numeri', chars: '0123456789' },
  { name: 'segni', chars: '.,;:!?\'"()-+=*/%<>[]•→←&@#' },
];

const KEY = 'handFont';
const subs = new Set<() => void>();
let font: HandFont = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') as HandFont; } catch { return {}; } })();
export const getFont = () => font;
export function setGlyph(ch: string, g: Glyph | null) {
  font = { ...font };
  if (g) font[ch] = g; else delete font[ch];
  try { localStorage.setItem(KEY, JSON.stringify(font)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useFont() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return font;
}
export const hasFont = () => Object.keys(font).length >= 1;
/** One more way of writing a letter already in the font (at most 4 more). */
export function addVariant(ch: string, g: Glyph) {
  const cur = font[ch];
  if (!cur) { setGlyph(ch, g); return; }
  setGlyph(ch, { ...cur, alt: [...(cur.alt ?? []), { w: g.w, strokes: g.strokes }].slice(-4) });
}
/** The version of a letter to use for its n-th appearance in a text (they take turns, never the same twice in a row). */
const versionOf = (g: Glyph, n: number) => { const all = [g, ...(g.alt ?? [])]; return all[n % all.length]; };

/**
 * A glyph from strokes written in a box whose baseline is at `base` and x-height line at `xline` (same units as
 * the strokes): normalised to x-heights, starting at x = 0.
 */
export function makeGlyph(strokes: number[][], base: number, xline: number): Glyph | null {
  if (!strokes.length) return null;
  const u = base - xline;
  let x0 = Infinity, x1 = -Infinity;
  for (const s of strokes) for (let i = 0; i < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); }
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const out = strokes.map((s) => s.map((v, i) => r(i % 2 === 0 ? (v - x0) / u : (v - base) / u)));
  return { w: r(Math.max(0.15, (x1 - x0) / u)), strokes: out };
}

/** Space after each letter and between words, in x-heights. */
const GAP = 0.18, SPACE = 0.7;

/** Width of a text in the font (x-heights), or null when a character is missing. */
export function textWidth(text: string, f = font): number | null {
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') { w += SPACE; continue; }
    const g = f[ch]; if (!g) return null;
    w += g.w + GAP;
  }
  return w;
}
/** Characters of a text not in the font yet. */
export const missingChars = (text: string, f = font) => [...new Set([...text].filter((c) => c !== ' ' && !f[c]))];

/** The text drawn with the font: its baseline at (x, y), letters as tall as `xh` (x-height, page units). */
export function writeText(text: string, x: number, y: number, xh: number, pen: Omit<Stroke, 'pts'>, f = font): Stroke[] | null {
  if (missingChars(text, f).length) return null;
  const out: Stroke[] = [];
  let cx = x;
  const seen: Record<string, number> = {};
  for (const ch of text) {
    if (ch === ' ') { cx += SPACE * xh; continue; }
    const g = versionOf(f[ch], (seen[ch] = (seen[ch] ?? -1) + 1));
    for (const s of g.strokes) {
      const pts: number[] = [];
      for (let i = 0; i < s.length; i += 2) pts.push(Math.round((cx + s[i] * xh) * 100) / 100, Math.round((y + s[i + 1] * xh) * 100) / 100, 0.5);
      if (pts.length === 3) pts.push(pts[0] + 0.01, pts[1], 0.5);
      out.push({ ...pen, pts, pressure: false });
    }
    cx += (g.w + GAP) * xh;
  }
  return out;
}

/** The closest letter the font has: the same letter in the other case, or without its accent. */
export function fontChar(ch: string, f = font): string | null {
  if (ch === ' ' || f[ch]) return ch;
  for (const c of [ch.toLowerCase(), ch.toUpperCase(), ch.normalize('NFD').replace(/[̀-ͯ]/g, ''), ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()]) if (f[c]) return c;
  return null;
}

/**
 * A whole text written in the font, line by line, wrapped at maxW (page units). Letters the font does not have
 * are replaced by their closest one or left out; `missing` lists those left out.
 */
export function writeParagraphs(text: string, x: number, y: number, xh: number, maxW: number, pen: Omit<Stroke, 'pts'>, f = font): { strokes: Stroke[]; missing: string[]; w: number; h: number } {
  const missing = new Set<string>();
  const clean = (s: string) => [...s].map((c) => { const m = fontChar(c, f); if (m == null) missing.add(c); return m ?? ''; }).join('');
  const lineH = xh * 3.2;
  const out: Stroke[] = [];
  let row = 0, widest = 0;
  for (const para of text.replace(/\r/g, '').split('\n')) {
    const words = clean(para).split(/\s+/).filter(Boolean);
    let line = '';
    const flush = () => {
      const st = writeText(line, x, y + row * lineH, xh, pen, f);
      if (st) out.push(...st);
      widest = Math.max(widest, (textWidth(line, f) ?? 0) * xh);
      row++; line = '';
    };
    if (!words.length) { row++; continue; }
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && (textWidth(next, f) ?? 0) * xh > maxW) flush();
      line = line ? `${line} ${w}` : w;
    }
    if (line) flush();
  }
  return { strokes: out, missing: [...missing], w: widest, h: row * lineH };
}

// ---- ready-made handwritten digits and math signs ----
// Used for results written on the page when "Il mio carattere" does not have a sign (your own letters always win).
// Each line is a few key points joined by a smooth curve (Catmull-Rom), split only where the pen turns sharply
// ("|" in the list); all of them lean slightly to the right, like a quick, tidy hand.
type P = [number, number][];
type K = [number, number] | '|';
const SLANT = 0.13;
const lean = (pts: P): number[] => pts.flatMap(([x, y]) => [Math.round((x - y * SLANT) * 1000) / 1000, Math.round(y * 1000) / 1000]);
/** A smooth line through the key points: corners where '|' is, curves everywhere else. */
function smooth(pts: P, steps = 7): P {
  if (pts.length < 3) return pts;
  const out: P = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? pts[i + 1];
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}
const curve = (...ks: K[]): P => {
  const parts: P[] = [[]];
  ks.forEach((k, i) => { if (k === '|') { const last = parts[parts.length - 1]; parts.push([last[last.length - 1]]); } else parts[parts.length - 1].push(k); void i; });
  return parts.filter((x) => x.length).flatMap((x, i) => (i ? smooth(x).slice(1) : smooth(x)));
};
const C = (...ks: K[]): number[] => lean(curve(...ks));
const small = (pts: P, k = 0.55, dy = -0.85): number[] => lean(pts.map(([x, y]) => [x * k, y * k + dy]));
const oval = (cx: number, cy: number, rx: number, ry: number, n = 26, from = -0.3, turn = 1.06): P =>
  Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + from - (i / n) * Math.PI * 2 * turn; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const TWO: K[] = [[0.1, -1.08], [0.2, -1.3], [0.42, -1.41], [0.64, -1.32], [0.72, -1.1], [0.62, -0.82], [0.36, -0.48], [0.06, 0], '|', [0.4, -0.02], [0.8, 0.01]];
const THREE: K[] = [[0.1, -1.26], [0.32, -1.4], [0.58, -1.37], [0.7, -1.17], [0.6, -0.92], [0.34, -0.79], '|', [0.62, -0.7], [0.75, -0.42], [0.66, -0.14], [0.42, 0], [0.18, -0.02], [0.05, -0.16]];
const BASE: HandFont = {
  '0': { w: 0.82, strokes: [lean(oval(0.41, -0.7, 0.36, 0.7))] },
  '1': { w: 0.48, strokes: [C([0.06, -1.08], [0.2, -1.2], [0.36, -1.4], '|', [0.35, -0.7], [0.34, 0])] },
  '2': { w: 0.84, strokes: [C(...TWO)] },
  '3': { w: 0.8, strokes: [C(...THREE)] },
  '4': { w: 0.84, strokes: [C([0.56, -1.4], [0.3, -0.92], [0.05, -0.42], '|', [0.42, -0.43], [0.8, -0.45]), C([0.6, -0.98], [0.58, -0.5], [0.57, 0])] },
  '5': { w: 0.8, strokes: [C([0.17, -1.38], [0.14, -1.08], [0.11, -0.76], '|', [0.36, -0.86], [0.6, -0.8], [0.74, -0.54], [0.7, -0.2], [0.48, -0.01], [0.22, -0.02], [0.05, -0.16]), C([0.17, -1.39], [0.45, -1.41], [0.72, -1.42])] },
  '6': { w: 0.8, strokes: [C([0.66, -1.32], [0.44, -1.41], [0.24, -1.28], [0.11, -0.94], [0.07, -0.48], [0.17, -0.12], [0.4, 0], [0.62, -0.1], [0.72, -0.38], [0.62, -0.66], [0.4, -0.77], [0.18, -0.67], [0.08, -0.46])] },
  '7': { w: 0.78, strokes: [C([0.06, -1.37], [0.4, -1.39], [0.74, -1.41], '|', [0.52, -0.95], [0.38, -0.46], [0.3, 0])] },
  '8': { w: 0.8, strokes: [C([0.66, -1.22], [0.46, -1.4], [0.2, -1.36], [0.13, -1.12], [0.3, -0.88], [0.58, -0.66], [0.72, -0.36], [0.6, -0.06], [0.36, 0], [0.12, -0.1], [0.08, -0.38], [0.26, -0.66], [0.52, -0.86], [0.68, -1.1], [0.62, -1.32], [0.44, -1.41])] },
  '9': { w: 0.8, strokes: [C([0.68, -1.12], [0.52, -0.84], [0.3, -0.77], [0.12, -0.9], [0.1, -1.18], [0.28, -1.39], [0.52, -1.39], [0.68, -1.2], '|', [0.66, -0.7], [0.58, -0.26], [0.48, 0])] },
  '=': { w: 0.72, strokes: [C([0.06, -0.64], [0.36, -0.65], [0.66, -0.67]), C([0.06, -0.32], [0.36, -0.33], [0.66, -0.35])] },
  '≈': { w: 0.74, strokes: [C([0.04, -0.6], [0.2, -0.72], [0.5, -0.56], [0.68, -0.68]), C([0.04, -0.3], [0.2, -0.42], [0.5, -0.26], [0.68, -0.38])] },
  '+': { w: 0.72, strokes: [C([0.06, -0.5], [0.36, -0.51], [0.66, -0.53]), C([0.37, -0.83], [0.36, -0.5], [0.35, -0.17])] },
  '-': { w: 0.6, strokes: [C([0.06, -0.5], [0.3, -0.51], [0.54, -0.53])] },
  '−': { w: 0.6, strokes: [C([0.06, -0.5], [0.3, -0.51], [0.54, -0.53])] },
  '·': { w: 0.3, strokes: [lean([[0.14, -0.52], [0.16, -0.5]])] },
  '×': { w: 0.64, strokes: [C([0.08, -0.8], [0.56, -0.2]), C([0.56, -0.8], [0.08, -0.2])] },
  ',': { w: 0.28, strokes: [C([0.16, -0.08], [0.14, 0.08], [0.06, 0.26])] },
  '.': { w: 0.26, strokes: [lean([[0.12, -0.04], [0.14, -0.02]])] },
  ':': { w: 0.28, strokes: [lean([[0.12, -0.74], [0.14, -0.72]]), lean([[0.12, -0.06], [0.14, -0.04]])] },
  '/': { w: 0.6, strokes: [C([0.04, 0.12], [0.56, -1.42])] },
  '(': { w: 0.42, strokes: [C([0.36, -1.52], [0.16, -1.1], [0.1, -0.56], [0.16, -0.02], [0.36, 0.34])] },
  ')': { w: 0.42, strokes: [C([0.06, -1.52], [0.26, -1.1], [0.32, -0.56], [0.26, -0.02], [0.06, 0.34])] },
  'x': { w: 0.7, strokes: [C([0.06, -0.98], [0.34, -0.5], [0.64, 0]), C([0.64, -0.98], [0.34, -0.5], [0.06, 0])] },
  'y': { w: 0.7, strokes: [C([0.06, -0.98], [0.2, -0.7], [0.36, -0.42]), C([0.66, -0.98], [0.42, -0.42], [0.24, 0.1], [0.1, 0.45])] },
  '√': { w: 1.1, strokes: [C([0.0, -0.56], [0.14, -0.66], '|', [0.24, -0.3], [0.33, 0.04], '|', [0.45, -0.75], [0.58, -1.5], '|', [0.8, -1.51], [1.06, -1.52])] },
  'π': { w: 0.86, strokes: [C([0.04, -0.86], [0.3, -0.94], [0.8, -0.96]), C([0.28, -0.93], [0.26, -0.45], [0.18, 0]), C([0.58, -0.94], [0.56, -0.4], [0.6, -0.06], [0.74, 0])] },
  '²': { w: 0.5, strokes: [small(curve(...TWO))] },
  '³': { w: 0.48, strokes: [small(curve(...THREE))] },
  '%': { w: 0.86, strokes: [lean(oval(0.2, -1.14, 0.14, 0.22, 16)), C([0.76, -1.4], [0.42, -0.7], [0.1, 0]), lean(oval(0.64, -0.24, 0.14, 0.22, 16))] },
  'C': { w: 0.84, strokes: [C([0.76, -1.18], [0.56, -1.38], [0.3, -1.36], [0.12, -1.1], [0.07, -0.66], [0.16, -0.22], [0.38, -0.02], [0.6, -0.04], [0.76, -0.2])] },
  'e': { w: 0.66, strokes: [C([0.08, -0.48], [0.36, -0.5], [0.6, -0.56], [0.54, -0.86], [0.32, -0.98], [0.12, -0.84], [0.06, -0.46], [0.16, -0.1], [0.38, 0], [0.6, -0.12])] },
  '<': { w: 0.64, strokes: [C([0.58, -0.92], [0.06, -0.5], '|', [0.58, -0.08])] },
  // Letters that results of calculus need (sin, cos, ln, o(x⁴), |x|): used only when "Il mio carattere" lacks them.
  'o': { w: 0.66, strokes: [lean(oval(0.32, -0.5, 0.27, 0.5, 22))] },
  'c': { w: 0.62, strokes: [C([0.56, -0.86], [0.34, -1.0], [0.12, -0.84], [0.06, -0.48], [0.14, -0.12], [0.36, 0], [0.56, -0.12])] },
  's': { w: 0.58, strokes: [C([0.52, -0.88], [0.32, -1.0], [0.12, -0.88], [0.14, -0.66], [0.34, -0.52], [0.5, -0.34], [0.46, -0.1], [0.26, 0], [0.06, -0.1])] },
  'i': { w: 0.3, strokes: [C([0.14, -0.95], [0.13, -0.5], [0.12, 0]), lean([[0.15, -1.32], [0.16, -1.3]])] },
  'n': { w: 0.7, strokes: [C([0.08, -1], [0.07, -0.5], [0.06, 0]), C([0.08, -0.7], [0.24, -0.95], [0.44, -1], [0.58, -0.82], [0.6, -0.4], [0.6, 0])] },
  'l': { w: 0.32, strokes: [C([0.2, -1.45], [0.16, -0.7], [0.14, 0])] },
  't': { w: 0.52, strokes: [C([0.26, -1.3], [0.24, -0.5], [0.3, -0.05], [0.45, 0]), C([0.04, -0.95], [0.25, -0.96], [0.46, -0.97])] },
  'a': { w: 0.68, strokes: [lean(oval(0.3, -0.5, 0.25, 0.48, 22)), C([0.58, -1], [0.57, -0.4], [0.6, 0])] },
  '|': { w: 0.28, strokes: [C([0.14, -1.5], [0.12, -0.5], [0.11, 0.3])] },
  '>': { w: 0.64, strokes: [C([0.06, -0.92], [0.58, -0.5], '|', [0.06, -0.08])] },
};
// Small raised digits and x (x⁴, eˣ), made from the ones on the line.
for (const [d, sup] of [...'0123456789'].map((c, i) => [c, '⁰¹²³⁴⁵⁶⁷⁸⁹'[i]] as const).concat([['x', 'ˣ']])) {
  if (BASE[sup]) continue;
  const g = BASE[d];
  BASE[sup] = { w: Math.round(g.w * 0.6 * 1000) / 1000, strokes: g.strokes.map((st) => st.map((v, i) => Math.round((i % 2 ? v * 0.58 - 0.82 : v * 0.6) * 1000) / 1000)) };
}
/** Two more versions of each sign, a little more or less slanted and tall: repeated digits (0,3333) do not look stamped. */
const vary = (g: Glyph, shear: number, sy: number, sx: number): { w: number; strokes: number[][] } => ({
  w: Math.round(g.w * sx * 1000) / 1000,
  strokes: g.strokes.map((st) => st.map((v, i) => Math.round((i % 2 === 0 ? v * sx - st[i + 1] * sy * shear : v * sy) * 1000) / 1000)),
});
export const BASE_GLYPHS: HandFont = Object.fromEntries(Object.entries(BASE).map(([ch, g]) => [ch, { ...g, alt: [vary(g, 0.05, 0.96, 1.02), vary(g, -0.04, 1.02, 0.97)] }]));
/** Your letters, completed with the ready-made digits and signs. */
export const fontWithSigns = (f = font): HandFont => ({ ...BASE_GLYPHS, ...f });
