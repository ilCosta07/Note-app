// How many pages are seen at once: one under the other (1), two side by side (2), or four (2 × 2, each fitting
// half the screen's height). Remembered on this device; infinite canvases always show one.
export type PageView = 1 | 2 | 4;
export const getPageView = (): PageView => { try { const v = Number(localStorage.getItem('pageView')); return v === 2 || v === 4 ? v : 1; } catch { return 1; } };
export function setPageView(v: PageView) {
  try { localStorage.setItem('pageView', String(v)); } catch { /* ignore */ }
  dispatchEvent(new Event('page-view'));
}
