import { useEffect, useRef } from 'react';
// 1.9.07: the Android back key. Before, the app had no handler and Android closed it: open tabs and Annulla/Ripeti
// were lost. Now back closes what is on top (a window, a menu, a panel), then goes back one screen; on the first screen
// the app only goes to the background (it never closes), like the Home key.
type Handler = () => boolean;
const handlers: Handler[] = [];

/** A part of the app with something open (a menu, a group of the lasso bar…): close it and return true. Newest first. */
export function onBackKey(h: Handler): () => void {
  handlers.push(h);
  return () => { const i = handlers.lastIndexOf(h); if (i >= 0) handlers.splice(i, 1); };
}

/** The topmost window or sheet that a tap outside would close. */
function topBackdrop(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>('.sheet-backdrop, .fab-backdrop, .note-menu-backdrop')].filter((e) => !e.classList.contains('import-sheet-bd'));
  return all.pop() ?? null;
}

/** Runs one press of back; false when nothing was left to close or go back from. */
export function backKey(depth: () => number, goBack: () => void): boolean {
  // A question (Annulla / OK) is always on top: back = Annulla.
  if (document.querySelector('.dlg-backdrop')) { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; }
  const bd = topBackdrop();
  if (bd) { bd.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); bd.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; }
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]()) return true;
  if (depth() > 1) { goBack(); return true; }
  return false;
}

/** 1.9.08: a window or panel drawn on its own (not a sheet with a backdrop) closes with the back key, like its
 *  close button. Without it, back moved the screen underneath or sent the app to the background. */
export function useBackClose(close: () => void, on = true) {
  const r = useRef(close);
  r.current = close;
  useEffect(() => (on ? onBackKey(() => { r.current(); return true; }) : undefined), [on]);
}
