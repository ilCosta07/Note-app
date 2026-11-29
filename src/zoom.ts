// Zoom preferences: favourite percentages and the zoom lock. Synced across devices.
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';

export interface ZoomPrefs { presets: number[]; locked: boolean }
const DEF: ZoomPrefs = { presets: [50, 75, 100, 125, 150, 200], locked: false };

let prefs: ZoomPrefs = (() => {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem('zoomPrefs') || '{}') }; } catch { return DEF; }
})();
const subs = new Set<() => void>();
export const getZoomPrefs = () => prefs;
export function setZoomPrefs(p: Partial<ZoomPrefs>, fromSync = false) {
  prefs = { ...prefs, ...p, presets: [...new Set(p.presets ?? prefs.presets)].sort((a, b) => a - b) };
  try { localStorage.setItem('zoomPrefs', JSON.stringify(prefs)); } catch { /* ignore */ }
  if (!fromSync) markPrefsChanged();
  subs.forEach((f) => f());
}
export function useZoomPrefs() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return prefs;
}
export const MIN_ZOOM = 0.1, MAX_ZOOM = 16;
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));

/**
 * While a pinch is under way (and until the pages are laid out at the new zoom) the pages
 * must not redraw: they are a picture being enlarged. When it ends, 'ink-relayout' tells them
 * to draw again, once, at the final zoom and position.
 */
export const zoomGate = { busy: false };
export function releaseZoomGate() {
  zoomGate.busy = false;
  dispatchEvent(new Event('ink-relayout'));
}
