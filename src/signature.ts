// The user's handwritten signature: drawn once (Settings → Penna e scrittura, or the Firma tool),
// then placed on any page or PDF with one tap. Follows the account like the pen cases.
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';
import type { Stroke } from './ink';

/** Strokes in their own box (0,0)–(w,h), in page units. */
export interface Signature { strokes: Stroke[]; w: number; h: number }

let sig: Signature | null = (() => { try { return JSON.parse(localStorage.getItem('signature') || 'null'); } catch { return null; } })();
const subs = new Set<() => void>();
export const getSignature = () => sig;
export function setSignature(s: Signature | null, fromSync = false) {
  sig = s;
  try { s ? localStorage.setItem('signature', JSON.stringify(s)) : localStorage.removeItem('signature'); } catch { /* ignore */ }
  if (!fromSync) markPrefsChanged();
  subs.forEach((f) => f());
}
export function useSignature() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return sig;
}
/** Move strokes so their box starts at (0,0), with a small margin. */
export function normalizeSignature(strokes: Stroke[]): Signature | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (let i = 0; i < s.pts.length; i += 3) {
    x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]);
  }
  if (!isFinite(x0)) return null;
  const m = 6;
  return {
    w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m,
    strokes: strokes.map((s) => ({ ...s, layer: undefined, pts: s.pts.map((v, i) => (i % 3 === 0 ? v - x0 + m : i % 3 === 1 ? v - y0 + m : v)) })),
  };
}
