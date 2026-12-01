// Writing and objects left outside the sheet (moved with the lasso, written past the edge while zoomed in) would
// pile up unseen and weigh on the note: after a while, the part outside the sheet is removed (can be turned off).
import { strokeBox, type Stroke } from './ink';
import type { PageItem } from './db';

export const OFF_SHEET_WAIT = import.meta.env.MODE === 'test' ? 3000 : 30000;
export const getOffClean = () => { try { return localStorage.getItem('offSheetClean') !== '0'; } catch { return true; } };
export const setOffClean = (on: boolean) => { try { localStorage.setItem('offSheetClean', on ? '1' : '0'); } catch { /* ignore */ } };

/** The strokes and objects cut to the sheet (0..W × 0..H); null when nothing is outside. */
export function clipToSheet(strokes: Stroke[], items: PageItem[], W: number, H: number): { strokes: Stroke[]; items: PageItem[] } | null {
  const tol = 1;
  const inside = (x: number, y: number) => x >= -tol && y >= -tol && x <= W + tol && y <= H + tol;
  let changed = false;
  const out: Stroke[] = [];
  for (const s of strokes) {
    const b = strokeBox(s);
    if (b[0] >= -tol && b[1] >= -tol && b[2] <= W + tol && b[3] <= H + tol) { out.push(s); continue; }
    changed = true;
    if (b[2] < 0 || b[3] < 0 || b[0] > W || b[1] > H) continue; // all outside: gone
    // A shape partly outside stays whole (cutting it would break it); hand writing keeps its pieces inside.
    if (s.shape) { out.push(s); continue; }
    const p = s.pts;
    let run: number[] = [];
    const flush = () => { if (run.length >= 6) { const { shape: _sh, ...rest } = s; out.push({ ...rest, pts: run }); } run = []; };
    for (let i = 0; i < p.length; i += 3) { if (inside(p[i], p[i + 1])) run.push(p[i], p[i + 1], p[i + 2]); else flush(); }
    flush();
  }
  const keptItems = items.filter((it) => !(it.x + it.w < 0 || it.y + it.h < 0 || it.x > W || it.y > H));
  if (keptItems.length !== items.length) changed = true;
  // Only shapes partly outside: nothing to do.
  if (out.length === strokes.length && out.every((s, i) => s === strokes[i]) && keptItems.length === items.length) return null;
  return changed ? { strokes: out, items: keptItems } : null;
}
