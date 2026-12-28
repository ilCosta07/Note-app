import { useLayoutEffect, useState, type RefObject } from 'react';

/** Bars that appear at the bottom in the middle (Incolla, «Tocca il punto dove scrivere», Leggi ad alta voce):
 *  how far from the bottom edge they go, so they stay above the pen case and whatever else sits there. */
export function useAboveCase(bar: RefObject<HTMLElement | null>, visible: boolean): number {
  const [bottom, setBottom] = useState(16);
  useLayoutEffect(() => {
    if (!visible) return;
    const place = () => {
      const w = bar.current?.offsetWidth ?? 220, l = (innerWidth - w) / 2 - 8, rr = l + w + 16;
      let top = innerHeight - 6;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('.pencase, .bnav, .fab, .ink-topbar'))) {
        const r = el.getBoundingClientRect();
        if (r.height && r.height < innerHeight * 0.4 && r.top > innerHeight * 0.55 && r.top < top && r.left < rr && r.right > l) top = r.top;
      }
      const b = Math.max(16, innerHeight - top + 10);
      setBottom((o) => (o === b ? o : b));
    };
    place();
    // The pen case may still be finding its place (or be moved by hand) when the bar appears.
    const t = setInterval(place, 400);
    addEventListener('resize', place);
    return () => { clearInterval(t); removeEventListener('resize', place); };
  }, [visible, bar]);
  return bottom;
}
