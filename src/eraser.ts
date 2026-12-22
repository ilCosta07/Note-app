// What the eraser touches, found by zone. The page is split into squares once, when the eraser goes down: each
// step then looks only at the lines near it, not at every line of the page (with 20,000 lines that check, repeated
// for every step of a fast swipe, was most of the work). The page's list of lines is put together once per frame.
import { eraseArea, strokeBox, strokeHit } from './ink';
import type { Stroke } from './inkdraw';

const CELL = 48; // page units (a page is 800 wide)
const WIDE = 400; // a line over more squares than this is kept apart and always looked at

export type Box = [number, number, number, number];

export class Eraser {
  /** Lines cut by the pixel eraser, with the pieces left. */
  readonly split = new Map<Stroke, Stroke[]>();
  private cells = new Map<number, Stroke[]>();
  private wide: Stroke[] = [];
  private groups = new Map<string, Stroke[]>();
  private gone = new Map<Stroke, Stroke[]>();
  private box: Box | undefined;
  private stale = false;

  /** mine: the lines the eraser may touch (those of the layer in use). */
  constructor(private strokes: Stroke[], private whole: boolean, private r: number, private mine: (s: Stroke) => boolean) {
    for (const s of strokes) {
      const own = mine(s);
      if (own) this.add(s);
      // A drawing made of several pieces goes away whole (the pixel eraser takes its pieces on other layers too).
      if (s.group && (own || !whole)) { const g = this.groups.get(s.group); if (g) g.push(s); else this.groups.set(s.group, [s]); }
    }
  }

  private span(b: readonly number[]) { return [Math.floor(b[0] / CELL), Math.floor(b[1] / CELL), Math.floor(b[2] / CELL), Math.floor(b[3] / CELL)]; }
  private add(s: Stroke) {
    const [x0, y0, x1, y1] = this.span(strokeBox(s));
    if (!((x1 - x0 + 1) * (y1 - y0 + 1) <= WIDE)) { this.wide.push(s); return; }
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const k = j * 65536 + i, c = this.cells.get(k); if (c) c.push(s); else this.cells.set(k, [s]); }
  }
  private near(x: number, y: number) {
    const [x0, y0, x1, y1] = this.span([x - this.r, y - this.r, x + this.r, y + this.r]);
    const out = new Set(this.wide);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) for (const s of this.cells.get(j * 65536 + i) ?? []) out.add(s);
    return out;
  }
  private grow(b: readonly number[]) {
    const d = (this.box ??= [Infinity, Infinity, -Infinity, -Infinity]);
    if (b[0] < d[0]) d[0] = b[0]; if (b[1] < d[1]) d[1] = b[1]; if (b[2] > d[2]) d[2] = b[2]; if (b[3] > d[3]) d[3] = b[3];
  }
  private drop(s: Stroke, pieces: Stroke[]) { this.gone.set(s, pieces); this.stale = true; }

  /** The eraser passes over a point; true when something changed. */
  at(x: number, y: number): boolean {
    let changed = false;
    for (const s of this.near(x, y)) {
      if (this.gone.has(s)) continue;
      if (this.whole || s.group) {
        if (!strokeHit(s, x, y, this.r)) continue;
        for (const m of s.group ? this.groups.get(s.group) ?? [s] : [s]) if (!this.gone.has(m)) { this.drop(m, []); this.grow(strokeBox(m)); }
      } else {
        const pieces = eraseArea(s, x, y, this.r);
        if (!pieces) continue;
        this.drop(s, pieces);
        this.split.set(s, pieces);
        pieces.forEach((p) => this.add(p));
        const m = this.r + s.size * 1.5 + 2;
        this.grow([x - m, y - m, x + m, y + m]);
      }
      changed = true;
    }
    return changed;
  }

  /** The lines of the page now, in their order (the same list as before when nothing changed). */
  now(): Stroke[] {
    if (!this.stale) return this.strokes;
    const out: Stroke[] = [];
    const put = (s: Stroke) => { const g = this.gone.get(s); if (g) g.forEach(put); else out.push(s); };
    this.strokes.forEach(put);
    this.stale = false;
    return (this.strokes = out);
  }
  /** The part of the page that changed since the last call. */
  takeBox() { const b = this.box; this.box = undefined; return b; }
}
