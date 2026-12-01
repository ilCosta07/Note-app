// Spotting a table written by hand: values in rows and columns (e.g. an x | y table for the points of a
// function). The writing is grouped into rows and columns by where it is on the page; each cell is then read
// by the handwriting recogniser. The app only suggests: "Trasforma in tabella" appears, nothing changes by itself.
import { strokeBox, type Stroke } from './ink';

export const getTableSpot = () => { try { return localStorage.getItem('tableSpot') !== '0'; } catch { return true; } };
export const setTableSpot = (on: boolean) => { try { localStorage.setItem('tableSpot', on ? '1' : '0'); } catch { /* ignore */ } };

export interface TableGuess {
  /** cells[row][col] = strokes written in that cell (may be empty). */
  cells: Stroke[][][];
  /** Ruled lines drawn around/between the cells: they go away with the writing. */
  lines: Stroke[];
  box: { x0: number; y0: number; x1: number; y1: number };
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

/** Rows and columns in a group of strokes, or null if they do not look like a table (at least 3 rows × 2 columns). */
export function guessTable(strokes: Stroke[]): TableGuess | null {
  const pen = strokes.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape');
  // Typical letter height, from plain writing (a "0" or a "1" written slowly may have become a small circle or line).
  const ch = Math.max(4, median(pen.filter((s) => !s.shape).map((s) => { const b = strokeBox(s); return b[3] - b[1]; })) || 14);
  // Small shapes are writing; big ones (a drawn box, the grid) are the table's structure; other drawings stay out.
  const ink = pen.filter((s) => { if (!s.shape || s.shape.kind === 'line') return true; const b = strokeBox(s); return Math.max(b[2] - b[0], b[3] - b[1]) < ch * 2.5; });
  if (ink.length < 6) return null;
  const boxes = ink.map((s) => ({ s, b: strokeBox(s) }));
  // Ruled lines, a box drawn round the table, a grid: anything much bigger than a letter is structure, not content.
  const lines = boxes.filter(({ b }) => Math.max(b[2] - b[0], b[3] - b[1]) > ch * 4).map((x) => x.s);
  // Vertical lines (and the sides of a box) separate the columns, even when the values are close together.
  const vx = boxes.filter(({ s, b }) => lines.includes(s) && b[3] - b[1] > (b[2] - b[0]) * 2).map(({ b }) => (b[0] + b[2]) / 2);
  // A "|" written in each row between the values (x | y): short upright strokes, one under the other in 3 or more
  // rows, are separators too, not part of the values.
  // (Measured on the line itself: the box of a stroke includes the pen's thickness.)
  const bare = (st: Stroke) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < st.pts.length; i += 3) { x0 = Math.min(x0, st.pts[i]); x1 = Math.max(x1, st.pts[i]); y0 = Math.min(y0, st.pts[i + 1]); y1 = Math.max(y1, st.pts[i + 1]); } return { w: x1 - x0, h: y1 - y0 }; };
  // A separator stands apart: writing on both sides of it in its row, with a clear gap (a "1" inside "14" does not).
  const apart = (u: { s: Stroke; b: number[] }) => {
    const row = boxes.filter((v) => v !== u && !lines.includes(v.s) && v.b[1] < u.b[3] && v.b[3] > u.b[1]);
    const left = Math.min(...row.filter((v) => v.b[2] <= u.b[0] + 1).map((v) => u.b[0] - v.b[2]));
    const right = Math.min(...row.filter((v) => v.b[0] >= u.b[2] - 1).map((v) => v.b[0] - u.b[2]));
    return left >= ch * 0.45 && right >= ch * 0.45 && left < Infinity && right < Infinity;
  };
  const upright = boxes.filter((u) => { if (lines.includes(u.s)) return false; const d = bare(u.s); return d.h > ch * 0.7 && d.w < d.h * 0.25 && apart(u); });
  for (const u of upright) {
    const x = (u.b[0] + u.b[2]) / 2;
    const same = upright.filter((v) => Math.abs((v.b[0] + v.b[2]) / 2 - x) < ch * 0.8);
    const rowsHit = new Set(same.map((v) => Math.round((v.b[1] + v.b[3]) / 2 / ch)));
    if (rowsHit.size >= 3) { lines.push(u.s); vx.push(x); }
  }
  const content = boxes.filter(({ s }) => !lines.includes(s));
  if (content.length < 6) return null;
  // Rows: strokes whose vertical centres are close.
  content.sort((a, b) => (a.b[1] + a.b[3]) / 2 - (b.b[1] + b.b[3]) / 2);
  const rows: { y: number; items: typeof content }[] = [];
  for (const c of content) {
    const cy = (c.b[1] + c.b[3]) / 2;
    const r = rows.find((row) => Math.abs(row.y - cy) < ch * 0.7);
    if (r) { r.items.push(c); r.y = (r.y * (r.items.length - 1) + cy) / r.items.length; } else rows.push({ y: cy, items: [c] });
  }
  rows.sort((a, b) => a.y - b.y);
  if (rows.length < 3) return null;
  // Writing far above or below (a much bigger gap than between the rows) is not part of the table:
  // keep the largest group of rows that follow each other closely.
  if (rows.length > 3) {
    const gaps = rows.slice(1).map((r, i) => r.y - rows[i].y);
    const typical = median(gaps);
    const groups: (typeof rows)[] = [[rows[0]]];
    rows.slice(1).forEach((r, i) => { if (gaps[i] > Math.max(typical * 2.2, ch * 3)) groups.push([r]); else groups[groups.length - 1].push(r); });
    if (groups.length > 1) {
      const best = groups.reduce((a, b) => (b.length > a.length ? b : a));
      rows.splice(0, rows.length, ...best);
      const keep = new Set(best.flatMap((r) => r.items.map((x) => x.s)));
      content.splice(0, content.length, ...content.filter((c) => keep.has(c.s)));
      if (rows.length < 3) return null;
    }
  }
  // Cells in a row: groups separated by a wide horizontal gap.
  const cellsOf = (items: typeof content) => {
    const sorted = [...items].sort((a, b) => a.b[0] - b.b[0]);
    const out: { x0: number; x1: number; s: Stroke[] }[] = [];
    for (const it of sorted) {
      const last = out[out.length - 1];
      const ruled = last && vx.some((x) => x > last.x1 - ch * 0.2 && x < it.b[0] + ch * 0.2);
      if (last && !ruled && it.b[0] - last.x1 < ch * 1.4) { last.x1 = Math.max(last.x1, it.b[2]); last.s.push(it.s); } else out.push({ x0: it.b[0], x1: it.b[2], s: [it.s] });
    }
    return out;
  };
  // Columns from the empty vertical channels shared by all the rows: values close together still split, as
  // long as every row leaves the same gap (that is what makes it a table).
  const channels = (() => {
    const spans = content.map((c) => [c.b[0], c.b[2]] as [number, number]).sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [a, b] of spans) { const last = merged[merged.length - 1]; if (last && a <= last[1] + ch * 0.35) last[1] = Math.max(last[1], b); else merged.push([a, b]); }
    // A ruled line between two groups always splits them.
    return merged;
  })();
  const rowCells = channels.length >= 2 && channels.length <= 8
    ? rows.map((r) => channels.map(([a, b]) => ({ x0: a, x1: b, s: r.items.filter((c) => (c.b[0] + c.b[2]) / 2 >= a - 0.1 && (c.b[0] + c.b[2]) / 2 <= b + 0.1).map((c) => c.s) })).filter((c) => c.s.length))
    : rows.map((r) => cellsOf(r.items));
  // The number of columns most rows have; at least 2, and most rows must agree.
  const counts = new Map<number, number>();
  rowCells.forEach((c) => counts.set(c.length, (counts.get(c.length) ?? 0) + 1));
  const [cols, howMany] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (cols < 2 || cols > 8 || howMany < Math.max(3, Math.ceil(rows.length * 0.7))) return null;
  // Columns must line up: each column's cells overlap horizontally from row to row.
  const ref = rowCells.filter((c) => c.length === cols);
  const colSpan = Array.from({ length: cols }, (_, j) => ({ x0: Math.min(...ref.map((c) => c[j].x0)), x1: Math.max(...ref.map((c) => c[j].x1)) }));
  for (let j = 1; j < cols; j++) if (colSpan[j].x0 <= colSpan[j - 1].x1) return null;
  const cells: Stroke[][][] = rowCells.map((rc) => {
    const row: Stroke[][] = Array.from({ length: cols }, () => []);
    for (const c of rc) {
      const mid = (c.x0 + c.x1) / 2;
      let j = colSpan.findIndex((s) => mid >= s.x0 - ch && mid <= s.x1 + ch);
      if (j < 0) j = colSpan.reduce((best, s, k) => (Math.abs((s.x0 + s.x1) / 2 - mid) < Math.abs((colSpan[best].x0 + colSpan[best].x1) / 2 - mid) ? k : best), 0);
      row[j].push(...c.s);
    }
    return row;
  });
  const all = [...content.map((c) => c.b), ...lines.map((s) => strokeBox(s))];
  const box = { x0: Math.min(...all.map((b) => b[0])), y0: Math.min(...all.map((b) => b[1])), x1: Math.max(...all.map((b) => b[2])), y1: Math.max(...all.map((b) => b[3])) };
  return { cells, lines, box };
}

/** The table as an SVG picture (for PDF, Word and image export), drawn like on the page. */
export function tableSvgUrl(it: { w: number; h: number; rows?: string[][] }) {
  const rows = it.rows ?? [];
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const W = it.w, H = it.h, cw = W / cols, rh = H / Math.max(1, rows.length);
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fs = Math.min(14, rh * 0.6);
  let body = `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff" stroke="#555"/>`;
  if (rows.length) body += `<rect x="0" y="0" width="${W}" height="${rh}" fill="#f0f1f4" stroke="#555"/>`;
  for (let j = 1; j < cols; j++) body += `<line x1="${j * cw}" y1="0" x2="${j * cw}" y2="${H}" stroke="#555"/>`;
  for (let i = 1; i < rows.length; i++) body += `<line x1="0" y1="${i * rh}" x2="${W}" y2="${i * rh}" stroke="#555"/>`;
  rows.forEach((r, i) => r.forEach((c, j) => {
    body += `<text x="${j * cw + cw / 2}" y="${i * rh + rh / 2}" font-family="system-ui, sans-serif" font-size="${fs}" font-weight="${i ? 400 : 600}" text-anchor="middle" dominant-baseline="central" fill="#1c1d21">${esc(c)}</text>`;
  }));
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`);
}
