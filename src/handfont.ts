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
type P = [number, number][];
const S = (...pts: P): number[] => pts.flat();
const small = (pts: P, k = 0.55, dy = -0.85): number[] => pts.flatMap(([x, y]) => [x * k, y * k + dy]);
const TWO: P = [[0.07, -1.1], [0.15, -1.3], [0.37, -1.4], [0.6, -1.3], [0.66, -1.08], [0.55, -0.8], [0.05, 0], [0.7, 0]];
const THREE: P = [[0.08, -1.3], [0.35, -1.4], [0.6, -1.3], [0.62, -1.05], [0.35, -0.75], [0.62, -0.6], [0.66, -0.3], [0.5, -0.05], [0.3, 0], [0.06, -0.12]];
const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 18): P => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2 - 0.25; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
export const BASE_GLYPHS: HandFont = {
  '0': { w: 0.74, strokes: [S(...ellipse(0.37, -0.7, 0.32, 0.7))] },
  '1': { w: 0.5, strokes: [S([0.08, -1.08], [0.34, -1.4], [0.34, 0])] },
  '2': { w: 0.75, strokes: [S(...TWO)] },
  '3': { w: 0.72, strokes: [S(...THREE)] },
  '4': { w: 0.76, strokes: [S([0.52, 0], [0.52, -1.4], [0.03, -0.42], [0.72, -0.42])] },
  '5': { w: 0.72, strokes: [S([0.65, -1.4], [0.15, -1.4], [0.1, -0.78], [0.35, -0.85], [0.6, -0.72], [0.68, -0.4], [0.55, -0.08], [0.3, 0], [0.06, -0.15])] },
  '6': { w: 0.72, strokes: [S([0.6, -1.32], [0.38, -1.4], [0.15, -1.2], [0.06, -0.6], [0.12, -0.15], [0.35, 0], [0.6, -0.12], [0.66, -0.42], [0.55, -0.7], [0.33, -0.78], [0.1, -0.6])] },
  '7': { w: 0.72, strokes: [S([0.05, -1.4], [0.7, -1.4], [0.3, 0])] },
  '8': { w: 0.74, strokes: [S([0.37, -0.75], [0.12, -0.92], [0.12, -1.25], [0.37, -1.4], [0.62, -1.25], [0.62, -0.92], [0.37, -0.75], [0.08, -0.52], [0.08, -0.18], [0.37, 0], [0.66, -0.18], [0.66, -0.52], [0.37, -0.75])] },
  '9': { w: 0.74, strokes: [S([0.64, -0.85], [0.4, -0.65], [0.14, -0.75], [0.08, -1.05], [0.2, -1.33], [0.42, -1.4], [0.64, -1.25], [0.68, -0.85], [0.6, -0.3], [0.4, 0], [0.12, -0.08])] },
  '=': { w: 0.66, strokes: [S([0.05, -0.62], [0.6, -0.64]), S([0.05, -0.34], [0.6, -0.36])] },
  '≈': { w: 0.7, strokes: [S([0.04, -0.6], [0.2, -0.7], [0.48, -0.56], [0.64, -0.66]), S([0.04, -0.32], [0.2, -0.42], [0.48, -0.28], [0.64, -0.38])] },
  '+': { w: 0.66, strokes: [S([0.33, -0.82], [0.33, -0.18]), S([0.04, -0.5], [0.62, -0.5])] },
  '-': { w: 0.56, strokes: [S([0.06, -0.5], [0.5, -0.5])] },
  '−': { w: 0.56, strokes: [S([0.06, -0.5], [0.5, -0.5])] },
  '·': { w: 0.28, strokes: [S([0.13, -0.5], [0.14, -0.5])] },
  '×': { w: 0.6, strokes: [S([0.08, -0.78], [0.52, -0.22]), S([0.52, -0.78], [0.08, -0.22])] },
  ',': { w: 0.26, strokes: [S([0.13, -0.06], [0.08, 0.24])] },
  '.': { w: 0.24, strokes: [S([0.11, -0.03], [0.12, -0.03])] },
  ':': { w: 0.26, strokes: [S([0.12, -0.72], [0.13, -0.72]), S([0.12, -0.08], [0.13, -0.08])] },
  '/': { w: 0.56, strokes: [S([0.05, 0.12], [0.5, -1.4])] },
  '(': { w: 0.4, strokes: [S([0.34, -1.5], [0.14, -1.1], [0.09, -0.5], [0.14, 0.02], [0.34, 0.34])] },
  ')': { w: 0.4, strokes: [S([0.06, -1.5], [0.26, -1.1], [0.31, -0.5], [0.26, 0.02], [0.06, 0.34])] },
  'x': { w: 0.66, strokes: [S([0.06, -1], [0.6, 0]), S([0.6, -1], [0.06, 0])] },
  'y': { w: 0.66, strokes: [S([0.06, -1], [0.34, -0.45]), S([0.62, -1], [0.3, -0.3], [0.12, 0.45])] },
  '√': { w: 1.05, strokes: [S([0.0, -0.55], [0.15, -0.65], [0.32, 0.05], [0.55, -1.5], [1.02, -1.5])] },
  'π': { w: 0.82, strokes: [S([0.05, -0.9], [0.76, -0.95]), S([0.27, -0.92], [0.2, 0]), S([0.56, -0.93], [0.56, -0.1], [0.7, 0])] },
  '²': { w: 0.45, strokes: [small(TWO)] },
  '³': { w: 0.43, strokes: [small(THREE)] },
  '%': { w: 0.8, strokes: [S(...ellipse(0.18, -1.15, 0.13, 0.2, 10)), S([0.7, -1.4], [0.1, 0]), S(...ellipse(0.6, -0.25, 0.13, 0.2, 10))] },
  'C': { w: 0.8, strokes: [S([0.72, -1.2], [0.52, -1.38], [0.3, -1.38], [0.12, -1.2], [0.05, -0.7], [0.12, -0.2], [0.3, -0.02], [0.52, -0.02], [0.72, -0.2])] },
  'e': { w: 0.62, strokes: [S([0.08, -0.5], [0.55, -0.5], [0.5, -0.82], [0.3, -0.98], [0.1, -0.82], [0.05, -0.45], [0.15, -0.1], [0.35, 0], [0.56, -0.12])] },
  '<': { w: 0.6, strokes: [S([0.55, -0.9], [0.06, -0.5], [0.55, -0.1])] },
  '>': { w: 0.6, strokes: [S([0.05, -0.9], [0.54, -0.5], [0.05, -0.1])] },
};
/** Your letters, completed with the ready-made digits and signs. */
export const fontWithSigns = (f = font): HandFont => ({ ...BASE_GLYPHS, ...f });
