import { useEffect } from 'react';
import { onBackKey } from './backkey';

/**
 * While `armed`, the next tap on a page (pen, finger or mouse) chooses a spot and nothing is written with it.
 * A finger that scrolls the page instead chooses nothing. Used by «Incolla» and «Casella di testo».
 */
export function useTapSpot(armed: boolean, onSpot: (x: number, y: number) => boolean, onCancel: () => void, ignore = '.paste-bar') {
  useEffect(() => {
    if (!armed) return;
    let down: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      const tg = e.target as HTMLElement | null;
      if (!tg?.closest?.('.ink-sheet[data-page]') || tg.closest(ignore)) return;
      e.stopPropagation();
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      if (!d || d.id !== e.pointerId) return;
      down = null;
      e.stopPropagation();
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 14) onSpot(e.clientX, e.clientY);
    };
    const onLost = () => { down = null; };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    addEventListener('pointerdown', onDown, true);
    addEventListener('pointerup', onUp, true);
    addEventListener('pointercancel', onLost, true);
    addEventListener('keydown', onKey);
    document.body.classList.add('paste-armed');
    const offBack = onBackKey(() => { onCancel(); return true; });
    return () => {
      removeEventListener('pointerdown', onDown, true);
      removeEventListener('pointerup', onUp, true);
      removeEventListener('pointercancel', onLost, true);
      removeEventListener('keydown', onKey);
      document.body.classList.remove('paste-armed');
      offBack();
    };
  }, [armed]); // eslint-disable-line react-hooks/exhaustive-deps
}
