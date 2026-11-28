// Measuring tools on screen to draw against: ruler, set square (45° or 30/60°) and protractor.
// Position in screen pixels; the pen slides along their edges.
import { useEffect, useState } from 'react';

export type MeasureKind = 'ruler' | 'square45' | 'square60' | 'protractor';
export interface RulerState { on: boolean; kind: MeasureKind; x: number; y: number; a: number; len: number; pxPerMm: number }
let st: RulerState = { on: false, kind: 'ruler', x: 60, y: 260, a: 0, len: 520, pxPerMm: 3.8 };
const subs = new Set<() => void>();
export const getRuler = () => st;
export function setRuler(p: Partial<RulerState>) { st = { ...st, ...p }; subs.forEach((f) => f()); }
export function useRuler() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return st;
}
/** Show this tool, or hide it if it is the one already shown. */
export function toggleMeasure(kind: MeasureKind) {
  const sameFamily = (a: MeasureKind, b: MeasureKind) => a === b || (a.startsWith('square') && b.startsWith('square'));
  if (st.on && sameFamily(st.kind, kind)) { setRuler({ on: false }); return; }
  const fresh = !st.on || !sameFamily(st.kind, kind);
  // Open it well inside the screen, over the page (the protractor is placed by its centre).
  const pos = kind === 'protractor'
    ? { x: Math.max(PROTRACTOR_R + 16, Math.min(innerWidth / 2, 360)), y: Math.min(innerHeight * 0.55, PROTRACTOR_R + 280) }
    : { x: Math.max(24, Math.min(160, innerWidth / 6)), y: Math.min(320, innerHeight / 3) };
  setRuler({ on: true, kind, ...(fresh ? { ...pos, a: 0 } : {}) });
}

/** Sizes in screen pixels. */
export const SQUARE_LEG = 300;
export const PROTRACTOR_R = 170;
export const squareH = (k: MeasureKind) => (k === 'square45' ? SQUARE_LEG : SQUARE_LEG * Math.tan(Math.PI / 6));

export type Edge = { kind: 'line'; ox: number; oy: number; c: number; s: number } | { kind: 'arc'; cx: number; cy: number; r: number };

/** Straight edges of the current tool, in the tool's own coordinates (from its corner / centre). */
function localEdges(): ([number, number, number, number])[] {
  if (st.kind === 'ruler') return [[0, 0, st.len, 0]];
  if (st.kind === 'protractor') return [[-PROTRACTOR_R, 0, PROTRACTOR_R, 0]];
  const h = squareH(st.kind);
  return [[0, 0, SQUARE_LEG, 0], [0, 0, 0, h], [SQUARE_LEG, 0, 0, h]];
}

/** If (px, py) is close to an edge of the tool, that edge (the closest one). */
export function rulerEdge(px: number, py: number, maxDist = 28): Edge | null {
  if (!st.on) return null;
  const c = Math.cos(st.a), s = Math.sin(st.a);
  // The point in the tool's coordinates.
  const rx = px - st.x, ry = py - st.y;
  const lx = rx * c + ry * s, ly = -rx * s + ry * c;
  let best: Edge | null = null, bestD = maxDist;
  for (const [x0, y0, x1, y1] of localEdges()) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    const ux = dx / L, uy = dy / L;
    const along = (lx - x0) * ux + (ly - y0) * uy, across = Math.abs(-(lx - x0) * uy + (ly - y0) * ux);
    if (along < -20 || along > L + 20 || across >= bestD) continue;
    bestD = across;
    // Back to the screen: a point on the edge and its direction.
    const ox = st.x + x0 * c - y0 * s, oy = st.y + x0 * s + y0 * c;
    best = { kind: 'line', ox, oy, c: ux * c - uy * s, s: ux * s + uy * c };
  }
  if (st.kind === 'protractor' && ly <= 4) {
    const d = Math.abs(Math.hypot(lx, ly) - PROTRACTOR_R);
    if (d < bestD) best = { kind: 'arc', cx: st.x, cy: st.y, r: PROTRACTOR_R };
  }
  return best;
}
/** Bring a screen point onto the edge. */
export function snapToEdge(e: Edge, px: number, py: number): [number, number] {
  if (e.kind === 'arc') {
    const a = Math.atan2(py - e.cy, px - e.cx);
    return [e.cx + Math.cos(a) * e.r, e.cy + Math.sin(a) * e.r];
  }
  const along = (px - e.ox) * e.c + (py - e.oy) * e.s;
  return [e.ox + along * e.c, e.oy + along * e.s];
}
