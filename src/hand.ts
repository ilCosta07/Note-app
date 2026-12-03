// Which hand writes. For left-handed people the tools the free hand reaches for (pen case, page list,
// the menu of a selection) move to the other side, so the writing hand does not cover them.
export type Hand = 'right' | 'left';
export const getHand = (): Hand => { try { return localStorage.getItem('hand') === 'left' ? 'left' : 'right'; } catch { return 'right'; } };
export const isLefty = () => getHand() === 'left';
export function applyHand() { document.documentElement.classList.toggle('lefty', isLefty()); }
/** Choose the hand; the pen case goes to the edge of the free hand (as a vertical column). */
export function setHand(h: Hand) {
  try { localStorage.setItem('hand', h); } catch { /* ignore */ }
  applyHand();
  try {
    const f = { x: h === 'left' ? 100000 : 4, y: Math.max(80, Math.round((innerHeight - 400) / 2)), vertical: true, collapsed: false,
      // The tips point into the page, away from the edge it stands against (it opened turned the wrong way).
      tips: h === 'left' ? 'left' : 'right' };
    localStorage.setItem('penCaseFloat', JSON.stringify(f));
  } catch { /* ignore */ }
  dispatchEvent(new Event('pencase-reset'));
}
