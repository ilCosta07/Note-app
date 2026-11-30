// Helpers for drawing shapes, each one can be turned off (Settings → Penna e scrittura, or from the shape being edited).
import { useEffect, useState } from 'react';

export type ShapePref = 'magnet' | 'arcs' | 'horizon' | 'dashes' | 'scribble' | 'dot' | 'circleSelect' | 'arrows';
const KEY: Record<ShapePref, string> = { magnet: 'shapeMagnet', arcs: 'shapeArcs', horizon: 'shapeHorizon', dashes: 'dashRecognize', scribble: 'scribbleErase', dot: 'dotFill', circleSelect: 'circleSelect', arrows: 'arrowRecognize' };
const subs = new Set<() => void>();

/** All on by default. */
export const getShapePref = (p: ShapePref) => { try { return localStorage.getItem(KEY[p]) !== '0'; } catch { return true; } };
export function setShapePref(p: ShapePref, on: boolean) {
  try { localStorage.setItem(KEY[p], on ? '1' : '0'); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useShapePref(p: ShapePref): [boolean, (on: boolean) => void] {
  const [v, setV] = useState(() => getShapePref(p));
  useEffect(() => { const f = () => setV(getShapePref(p)); subs.add(f); return () => { subs.delete(f); }; }, [p]);
  return [v, (on) => setShapePref(p, on)];
}
