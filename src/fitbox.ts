// Where a box (menu, bar, options) that appears on a page can go so that it is always entirely visible:
// inside the page and inside the part of the screen that shows it. Used by the lasso, the shape editor and the
// text marking bar. All numbers are in the page's own pixels (the same ones as `left` / `top` of the boxes).

export interface Bounds { x0: number; y0: number; x1: number; y1: number }

/** The nearest ancestor that scrolls (null: the window scrolls). */
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p);
    if (/(auto|scroll)/.test(o.overflowY + o.overflowX) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) return p;
  }
  return null;
}

/** The part of the page that is on screen now (page, scrolling area and window put together). */
export function visibleBounds(sheet: HTMLElement): Bounds {
  const r = sheet.getBoundingClientRect();
  const k = sheet.offsetWidth ? r.width / sheet.offsetWidth || 1 : 1;
  const vv = window.visualViewport;
  let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
  const cut = (a: { left: number; top: number; right: number; bottom: number }) => { x0 = Math.max(x0, a.left); y0 = Math.max(y0, a.top); x1 = Math.min(x1, a.right); y1 = Math.min(y1, a.bottom); };
  cut({ left: vv?.offsetLeft ?? 0, top: vv?.offsetTop ?? 0, right: (vv?.offsetLeft ?? 0) + (vv?.width ?? window.innerWidth), bottom: (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight) });
  const sc = scrollerOf(sheet);
  if (sc) cut(sc.getBoundingClientRect());
  // Nothing of the page in view: the whole page, so the box is at least inside it.
  if (x1 - x0 < 40 || y1 - y0 < 40) return { x0: 0, y0: 0, x1: r.width / k, y1: r.height / k };
  return { x0: (x0 - r.left) / k, y0: (y0 - r.top) / k, x1: (x1 - r.left) / k, y1: (y1 - r.top) / k };
}

/** Moves a position so that a box of this width is inside the bounds (if it is larger, its start is kept visible). */
export function clampIn(x: number, w: number, lo: number, hi: number, m: number): number {
  return Math.round(Math.max(lo + m, Math.min(x, hi - m - w)));
}

/** Floating things the boxes should not cover (the pen holder), in the page's pixels. */
export function obstacles(sheet: HTMLElement): Bounds[] {
  const r = sheet.getBoundingClientRect(), k = sheet.offsetWidth ? r.width / sheet.offsetWidth || 1 : 1;
  return [...document.querySelectorAll('.pencase')].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 0)
    .map((q) => ({ x0: (q.left - r.left) / k - 4, y0: (q.top - r.top) / k - 4, x1: (q.right - r.left) / k + 4, y1: (q.bottom - r.top) / k + 4 }));
}
const hits = (a: Bounds, o: Bounds[]) => o.some((q) => a.x0 < q.x1 && a.x1 > q.x0 && a.y0 < q.y1 && a.y1 > q.y0);

/**
 * A box of size w × h next to a selection: below it if it fits, otherwise above it (leaving room for the handle
 * over the selection), otherwise inside the visible bottom of the selection. A place that does not cover the
 * `avoid` boxes (the pen holder) wins over one that does.
 */
export function placeNear(sel: Bounds, w: number, h: number, b: Bounds, opts: { align?: 'start' | 'end' | 'center'; gap?: number; above?: number; m?: number; prefer?: 'below' | 'above'; avoid?: Bounds[] } = {}): { left: number; top: number; where: 'below' | 'above' | 'inside' } {
  const m = opts.m ?? 6, gap = opts.gap ?? 12, above = opts.above ?? 12;
  const x = opts.align === 'end' ? sel.x1 - w : opts.align === 'center' ? (sel.x0 + sel.x1) / 2 - w / 2 : sel.x0;
  const left = clampIn(x, w, b.x0, b.x1, m);
  const below = sel.y1 + gap, up = sel.y0 - above - h;
  const cands: { top: number; where: 'below' | 'above' | 'inside'; fits: boolean }[] = [
    { top: Math.round(below), where: 'below', fits: below + h <= b.y1 - m },
    { top: Math.round(up), where: 'above', fits: up >= b.y0 + m },
  ];
  if (opts.prefer === 'above') cands.reverse();
  const free = (c: { top: number }) => !hits({ x0: left, y0: c.top, x1: left + w, y1: c.top + h }, opts.avoid ?? []);
  const pick = cands.find((c) => c.fits && free(c)) ?? cands.find((c) => c.fits);
  if (pick) return { left, top: pick.top, where: pick.where };
  return { left, top: clampIn(b.y1 - m - h, h, b.y0, b.y1, m), where: 'inside' };
}

/**
 * A menu that opens from a bar (at left/top, w × h big) and must stay on screen: below the bar, or above if it
 * does not fit; shifted sideways if needed; if neither side has room it gets a scroll.
 */
export function fitMenu(bar: { left: number; top: number; w: number; h: number }, mw: number, mh: number, b: Bounds, m = 6): { up: boolean; dx: number; maxH: number } {
  const roomBelow = b.y1 - m - (bar.top + bar.h + 6), roomAbove = bar.top - 6 - (b.y0 + m);
  const up = mh > roomBelow && roomAbove > roomBelow;
  const room = Math.max(120, up ? roomAbove : roomBelow);
  const dx = clampIn(bar.left, mw, b.x0, b.x1, m) - bar.left;
  return { up, dx: Math.round(dx), maxH: Math.floor(room) };
}

/** Calls `f` (once per frame at most) when the page scrolls or the window changes size. */
export function onViewChange(el: HTMLElement, f: () => void): () => void {
  let raf = 0;
  const go = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; f(); }); };
  const sc = scrollerOf(el);
  (sc ?? window).addEventListener('scroll', go, { passive: true });
  window.addEventListener('resize', go);
  window.visualViewport?.addEventListener('resize', go);
  window.visualViewport?.addEventListener('scroll', go);
  return () => {
    if (raf) cancelAnimationFrame(raf);
    (sc ?? window).removeEventListener('scroll', go);
    window.removeEventListener('resize', go);
    window.visualViewport?.removeEventListener('resize', go);
    window.visualViewport?.removeEventListener('scroll', go);
  };
}
