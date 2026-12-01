// Helpers for drawing shapes, each one can be turned off (Settings → Penna e scrittura, or from the shape being edited).
import { useEffect, useState } from 'react';

export type ShapePref = 'magnet' | 'arcs' | 'horizon' | 'dashes' | 'scribble' | 'dot' | 'circleSelect' | 'arrows' | 'measures' | 'angles';
const KEY: Record<ShapePref, string> = { magnet: 'shapeMagnet', arcs: 'shapeArcs', horizon: 'shapeHorizon', dashes: 'dashRecognize', scribble: 'scribbleErase', dot: 'dotFill', circleSelect: 'circleSelect', arrows: 'arrowRecognize', measures: 'shapeMeasures', angles: 'shapeAngles' };
const subs = new Set<() => void>();

/** All on by default, except the measures of sides and of angles (they crowd small figures). */
const OFF_BY_DEFAULT = new Set<ShapePref>(['measures', 'angles']);
export const getShapePref = (p: ShapePref): boolean => {
  try {
    const v = localStorage.getItem(KEY[p]);
    // Angles were one option with the sides ("Misure") until 1.9: whoever had it on keeps both.
    if (v === null && p === 'angles') return getShapePref('measures');
    return v === null ? !OFF_BY_DEFAULT.has(p) : v !== '0';
  } catch { return !OFF_BY_DEFAULT.has(p); }
};
export function setShapePref(p: ShapePref, on: boolean) {
  try { localStorage.setItem(KEY[p], on ? '1' : '0'); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useShapePref(p: ShapePref): [boolean, (on: boolean) => void] {
  const [v, setV] = useState(() => getShapePref(p));
  useEffect(() => { const f = () => setV(getShapePref(p)); subs.add(f); return () => { subs.delete(f); }; }, [p]);
  return [v, (on) => setShapePref(p, on)];
}
