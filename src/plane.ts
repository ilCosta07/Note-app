import { decSep } from './i18n';
// Cartesian planes placed on handwritten pages: 1, 2 or 4 quadrants, empty (to draw on)
// or with data typed in a small table (points and an optional line). Ink can go over them.
import type { PageItem } from './db';

export interface PlaneSpec {
  /** 1 = only positive x and y; 2 = upper half; 4 = whole plane. */
  quad: 1 | 2 | 4;
  /** With a table of values (otherwise just axes and grid, to draw on). */
  data: boolean;
  /** Largest value shown on each axis. */
  xMax: number; yMax: number;
  xLabel: string; yLabel: string;
  pts: [number, number][];
  /** Join the points with a line (sorted by x). */
  line: boolean;
  color: string;
  /** Function graphs (from the math engine): the formula and its sampled curve, broken at jumps. */
  fns?: PlaneFn[];
}
export interface PlaneFn { expr: string; tex: string; color: string; segs: [number, number][][] }
export const FN_COLORS = ['#1e88e5', '#e53935', '#43a047', '#8e24aa', '#f4511e', '#222222'];
export const newPlane = (quad: 1 | 2 | 4, data: boolean): PlaneSpec => ({ quad, data, xMax: 10, yMax: 10, xLabel: 'x', yLabel: 'y', pts: [], line: true, color: '#1e88e5' });

/** A tidy step for grid lines (1, 2, 5 × 10ⁿ) giving about `n` divisions. */
export function niceStep(range: number, n = 10) {
  const raw = range / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
const fmt = (v: number) => String(Math.round(v * 1000) / 1000).replace('.', decSep());
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Value range of each axis. */
export function planeRange(p: PlaneSpec) {
  const x0 = p.quad === 1 ? 0 : -p.xMax, y0 = p.quad === 4 ? -p.yMax : 0;
  return { x0, x1: p.xMax, y0, y1: p.yMax };
}

/** The plane as an SVG picture, w × h page units (used on screen and in exports). */
export function planeSvg(it: PageItem) {
  const p = it.plane!;
  const W = it.w, H = it.h, pad = 22;
  const { x0, x1, y0, y1 } = planeRange(p);
  const sx = (v: number) => pad + ((v - x0) / (x1 - x0)) * (W - 2 * pad);
  const sy = (v: number) => H - pad - ((v - y0) / (y1 - y0)) * (H - 2 * pad);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif">`);
  out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="4" fill="#ffffff" stroke="#d5dbe3"/>`);
  // Numbers (and grid lines) never closer than about three digits: small planes get fewer of them.
  const fs = Math.max(7, Math.min(11, W / 40));
  const nx = Math.max(2, Math.min(10, Math.floor((W - 2 * pad) / (fs * 3)))), ny = Math.max(2, Math.min(10, Math.floor((H - 2 * pad) / (fs * 2))));
  const stx = niceStep(x1 - x0, nx), sty = niceStep(y1 - y0, ny);
  // Arrow heads in proportion to the plane (a small plane had heads as big as a large one).
  const ah = Math.max(3.5, Math.min(7, Math.min(W, H) / 45));
  // grid
  for (let v = Math.ceil(x0 / stx) * stx; v <= x1 + 1e-9; v += stx) out.push(`<line x1="${sx(v)}" y1="${sy(y0)}" x2="${sx(v)}" y2="${sy(y1)}" stroke="#cfd6e0" stroke-width="0.6"/>`);
  for (let v = Math.ceil(y0 / sty) * sty; v <= y1 + 1e-9; v += sty) out.push(`<line x1="${sx(x0)}" y1="${sy(v)}" x2="${sx(x1)}" y2="${sy(v)}" stroke="#cfd6e0" stroke-width="0.6"/>`);
  // axes with arrows
  const ax = sx(Math.max(x0, Math.min(0, x1))), ay = sy(Math.max(y0, Math.min(0, y1)));
  out.push(`<line x1="${sx(x0) - (p.quad === 1 ? 0 : 6)}" y1="${ay}" x2="${sx(x1) + 14 - ah}" y2="${ay}" stroke="#333" stroke-width="1.2"/>`);
  out.push(`<line x1="${ax}" y1="${sy(y0) + (p.quad === 4 ? 6 : 0)}" x2="${ax}" y2="${sy(y1) - 14 + ah}" stroke="#333" stroke-width="1.2"/>`);
  out.push(`<path d="M${sx(x1) + 14} ${ay} l${-ah} ${-ah / 2} v${ah} z M${ax} ${sy(y1) - 14} l${-ah / 2} ${ah} h${ah} z" fill="#333"/>`);
  // numbers
  for (let v = Math.ceil(x0 / stx) * stx; v <= x1 + 1e-9; v += stx) if (Math.abs(v) > 1e-9) out.push(`<text x="${sx(v)}" y="${ay + fs + 3}" font-size="${fs}" text-anchor="middle" fill="#555">${fmt(v)}</text>`);
  for (let v = Math.ceil(y0 / sty) * sty; v <= y1 + 1e-9; v += sty) if (Math.abs(v) > 1e-9) out.push(`<text x="${ax - 4}" y="${sy(v) + fs / 3}" font-size="${fs}" text-anchor="end" fill="#555">${fmt(v)}</text>`);
  out.push(`<text x="${ax - 4}" y="${ay + fs + 3}" font-size="${fs}" text-anchor="end" fill="#555">0</text>`);
  out.push(`<text x="${sx(x1) + 12}" y="${ay - 6}" font-size="${fs + 2}" text-anchor="end" font-style="italic" fill="#222">${esc(p.xLabel)}</text>`);
  out.push(`<text x="${ax + 6}" y="${sy(y1) - 6}" font-size="${fs + 2}" font-style="italic" fill="#222">${esc(p.yLabel)}</text>`);
  // function graphs, clipped to the plotting area
  if (p.fns?.length) {
    const cid = 'c' + it.id.replace(/[^a-z0-9]/gi, '');
    out.push(`<clipPath id="${cid}"><rect x="${sx(x0)}" y="${sy(y1)}" width="${sx(x1) - sx(x0)}" height="${sy(y0) - sy(y1)}"/></clipPath><g clip-path="url(#${cid})">`);
    for (const f of p.fns) {
      for (const seg of f.segs) {
        if (seg.length < 2) continue;
        // keep points a little beyond the frame so lines reach the edge; huge values would break the drawing
        const lim = (y1 - y0) * 4;
        const pts = seg.filter(([, y]) => y > y0 - lim && y < y1 + lim).map(([x, y]) => `${sx(x).toFixed(2)},${sy(y).toFixed(2)}`);
        if (pts.length > 1) out.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${f.color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`);
      }
    }
    out.push('</g>');
  }
  // data
  if (p.data && p.pts.length) {
    const pts = p.pts.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
    if (p.line && pts.length > 1) {
      const sorted = [...pts].sort((a, b) => a[0] - b[0]);
      out.push(`<polyline points="${sorted.map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')}" fill="none" stroke="${p.color}" stroke-width="1.6" stroke-linejoin="round"/>`);
    }
    for (const [x, y] of pts) out.push(`<circle cx="${sx(x)}" cy="${sy(y)}" r="2.8" fill="${p.color}"/>`);
  }
  out.push('</svg>');
  return out.join('');
}
export const planeDataUrl = (it: PageItem) => `data:image/svg+xml;utf8,${encodeURIComponent(planeSvg(it))}`;

const cellNum = (s: string) => { const v = parseFloat(s.replace(',', '.').replace('−', '-')); return Number.isFinite(v) ? v : null; };
/** Points from the first two columns of a table (a header row that is not numbers is skipped). */
export const tablePoints = (rows: string[][]) => rows.map((r) => [cellNum(r[0] ?? ''), cellNum(r[1] ?? '')] as const).filter((p): p is readonly [number, number] => p[0] !== null && p[1] !== null);
/** A plane with the table's points, axes sized to them; null with fewer than two points. */
export function planeFromTable(rows: string[][], id: string, x: number, y: number): PageItem | null {
  const pts = tablePoints(rows);
  if (pts.length < 2) return null;
  const p = newPlane(4, true);
  const mx = Math.max(...pts.map(([a]) => Math.abs(a))), my = Math.max(...pts.map(([, b]) => Math.abs(b)));
  const nice = (v: number) => { const st = niceStep(v || 1, 5); return Math.ceil((v || 1) / st) * st; };
  const neg = pts.some(([a]) => a < 0), negY = pts.some(([, b]) => b < 0);
  p.pts = pts.map(([a, b]) => [a, b]);
  p.xMax = nice(mx); p.yMax = nice(my); p.quad = negY ? 4 : neg ? 2 : 1;
  if (rows[0] && cellNum(rows[0][0] ?? '') === null) { p.xLabel = rows[0][0] || 'x'; p.yLabel = rows[0][1] || 'y'; }
  return { id, type: 'plane', x, y, w: 300, h: 300, plane: p };
}

/**
 * The little picture of a plane in the "Piano cartesiano" panel: axes with thin arrow heads, a light grid
 * and the axis names, no numbers (at that size the numbers ran into each other and the heads looked huge).
 */
export function planeIconSvg(quad: 1 | 2 | 4) {
  const W = quad === 2 ? 120 : 80, H = 80, m = 10;
  const ox = quad === 1 ? m + 4 : W / 2, oy = quad === 4 ? H / 2 : H - m - 4;
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif">`];
  out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="#ffffff" stroke="#d5dbe3"/>`);
  for (let x = m; x <= W - m + 0.1; x += 10) out.push(`<line x1="${x}" y1="${m}" x2="${x}" y2="${H - m}" stroke="#e3e8ef" stroke-width="0.8"/>`);
  for (let y = m; y <= H - m + 0.1; y += 10) out.push(`<line x1="${m}" y1="${y}" x2="${W - m}" y2="${y}" stroke="#e3e8ef" stroke-width="0.8"/>`);
  const l = quad === 1 ? ox : m, b = quad === 4 ? H - m : oy;
  out.push(`<path d="M${l} ${oy} H${W - m + 3} M${ox} ${b} V${m - 3}" stroke="#333" stroke-width="1.4" fill="none" stroke-linecap="round"/>`);
  out.push(`<path d="M${W - m - 1} ${oy - 3} L${W - m + 3} ${oy} L${W - m - 1} ${oy + 3} M${ox - 3} ${m + 1} L${ox} ${m - 3} L${ox + 3} ${m + 1}" stroke="#333" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  out.push(`<text x="${W - m}" y="${oy - 5}" font-size="9" text-anchor="end" font-style="italic" fill="#333">x</text><text x="${ox + 5}" y="${m + 6}" font-size="9" font-style="italic" fill="#333">y</text>`);
  out.push('</svg>');
  return `data:image/svg+xml;utf8,${encodeURIComponent(out.join(''))}`;
}
