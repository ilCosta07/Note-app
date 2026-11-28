// Ruler: a straight edge on screen to draw lines against. Its position is in screen pixels.
import { useEffect, useState } from 'react';

export interface RulerState { on: boolean; x: number; y: number; a: number; len: number; pxPerMm: number }
let st: RulerState = { on: false, x: 60, y: 260, a: 0, len: 520, pxPerMm: 3.8 };
const subs = new Set<() => void>();
export const getRuler = () => st;
export function setRuler(p: Partial<RulerState>) { st = { ...st, ...p }; subs.forEach((f) => f()); }
export function useRuler() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return st;
}
/** If (px, py) is close to the ruler's drawing edge, the edge as a line through a point with a direction. */
export function rulerEdge(px: number, py: number, maxDist = 28) {
  if (!st.on) return null;
  const c = Math.cos(st.a), s = Math.sin(st.a);
  // Distance from the top edge, measured along the ruler's normal; and position along it.
  const rx = px - st.x, ry = py - st.y;
  const along = rx * c + ry * s, across = -rx * s + ry * c;
  if (along < -20 || along > st.len + 20 || Math.abs(across) > maxDist) return null;
  return { ox: st.x, oy: st.y, c, s };
}
/** Project a screen point onto the edge line. */
export function snapToEdge(e: { ox: number; oy: number; c: number; s: number }, px: number, py: number): [number, number] {
  const along = (px - e.ox) * e.c + (py - e.oy) * e.s;
  return [e.ox + along * e.c, e.oy + along * e.s];
}
