/** The element that scrolls the pages vertically (null = the window). */
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  // With free scrolling the pages scroll by themselves in every direction.
  const free = getComputedStyle(el).overflowY;
  if ((free === 'auto' || free === 'scroll') && document.querySelector('.free-scroll') && el.scrollHeight > el.clientHeight + 1) return el;
  for (let e: HTMLElement | null = el.parentElement; e; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e;
  }
  return (document.scrollingElement as HTMLElement | null) ?? null;
}
