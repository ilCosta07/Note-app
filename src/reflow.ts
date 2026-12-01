// Reflow of handwriting: the words written by hand are laid out again, in reading order, to fit a new width
// (like text in a narrower column). Words are found from the gaps between strokes on each line.
import { strokeBox, shiftStrokes, type Stroke } from './ink';
import { groupLines } from './textrec';

/** The strokes moved so that their words fill lines no wider than `width`, starting at the selection's corner. */
export function reflow(strokes: Stroke[], width: number): Stroke[] {
  const lines = groupLines(strokes);
  if (!lines.length) return strokes;
  const box = (ss: Stroke[]) => { const bs = ss.map(strokeBox); return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))]; };
  const hs = lines.map((l) => { const b = box(l); return b[3] - b[1]; }).sort((a, b) => a - b);
  const lineH = Math.max(10, hs[hs.length >> 1]);
  // Distance from one line to the next as written (median), so the page keeps its look.
  const tops = lines.map((l) => box(l)[1]);
  const steps = tops.slice(1).map((t, i) => t - tops[i]).filter((d) => d > lineH * 0.6).sort((a, b) => a - b);
  const step = steps.length ? steps[steps.length >> 1] : lineH * 1.6;
  const all = box(strokes);
  // Words: on each line, strokes closer than a fraction of the line height belong to the same word.
  const words: { ss: Stroke[]; b: number[]; base: number }[] = [];
  for (const l of lines) {
    const lb = box(l), sorted = [...l].sort((a, b) => strokeBox(a)[0] - strokeBox(b)[0]);
    let cur: Stroke[] = [], right = -Infinity;
    const flush = () => { if (cur.length) words.push({ ss: cur, b: box(cur), base: lb[1] }); cur = []; };
    for (const s of sorted) {
      const b = strokeBox(s);
      if (cur.length && b[0] - right > lineH * 0.45) flush();
      cur.push(s); right = Math.max(right, b[2]);
    }
    flush();
  }
  const gap = lineH * 0.55;
  let x = all[0], y = all[1];
  const out: Stroke[] = [];
  for (const w of words) {
    const ww = w.b[2] - w.b[0];
    if (x > all[0] && x + ww > all[0] + width) { x = all[0]; y += step; }
    // Each word keeps its height on the line (tall letters, descenders) relative to its own line's top.
    out.push(...shiftStrokes(w.ss, x - w.b[0], y - w.base));
    x += ww + gap;
  }
  // What is not writing (highlighter, tape, big shapes) stays where it is.
  const used = new Set(words.flatMap((w) => w.ss));
  return [...out, ...strokes.filter((s) => !used.has(s))];
}
