// "Il mio carattere": your own handwriting, written once letter by letter, used to rewrite notes neatly.
// Each character is kept as strokes measured in x-heights from the baseline (x = 0 at its left), so it can be
// drawn at any size, on any line, with any pen.
import { useEffect, useState } from 'react';
import type { Stroke } from './ink';

export interface Glyph { w: number; strokes: number[][] } // strokes: [x, y, x, y, …] in x-heights, y up = negative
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
  for (const ch of text) {
    if (ch === ' ') { cx += SPACE * xh; continue; }
    const g = f[ch];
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
