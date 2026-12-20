import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';
import { $t } from '../i18n';
import { haptic } from '../access';
import { onBackKey } from '../backkey';
import { clipEmpty, getPasteBarOn, sheetAt } from './Selection';

// 1.9.08: after Copia or Taglia with the lasso, an «Incolla» button at the bottom of the note: tap it, then tap the
// spot where the copy goes, on any page of the note or of the note beside (split screen), or of another note opened
// later. Before, pasting was only in Inserisci > Incolla and the copy landed where it was on its own page.
// It goes away after pasting (or with its ×) and comes back at the next copy. On the PC Ctrl+V pastes under the mouse.
let shown = false;
addEventListener('ink-clip', () => { shown = !clipEmpty(); });

/** Paste what was copied at a point of the screen (on the page under it). */
export function pasteAt(x: number, y: number): boolean {
  const sh = sheetAt(x, y, 0);
  if (!sh?.dataset.page || clipEmpty()) return false;
  dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId: sh.dataset.page, paste: true, at: [x, y] } }));
  haptic();
  return true;
}

export default function PasteBar() {
  const [, setTick] = useState(0);
  const [armed, setArmed] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState(16);
  useEffect(() => {
    const f = () => { setTick((n) => n + 1); setArmed(false); };
    addEventListener('ink-clip', f);
    return () => removeEventListener('ink-clip', f);
  }, []);
  const visible = shown && !clipEmpty() && getPasteBarOn();
  const done = () => { shown = false; setArmed(false); setTick((n) => n + 1); };

  // Ctrl+V on the PC: under the mouse when it is on a page, otherwise the next click chooses the spot.
  const last = useRef<[number, number] | null>(null);
  useEffect(() => {
    const mv = (e: PointerEvent) => { if (e.pointerType === 'mouse') last.current = [e.clientX, e.clientY]; };
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'v' || clipEmpty()) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!document.querySelector('.ink-sheet[data-page]')) return;
      e.preventDefault();
      const p = last.current;
      if (p && sheetAt(p[0], p[1], 0) && pasteAt(p[0], p[1])) return;
      shown = true; setArmed(true);
    };
    addEventListener('pointermove', mv, { passive: true });
    addEventListener('keydown', key);
    return () => { removeEventListener('pointermove', mv); removeEventListener('keydown', key); };
  }, []);

  // Ready to paste: the next tap on a page (pen, finger or mouse) chooses the spot; nothing is written with it.
  // A finger that scrolls the page instead does not paste.
  useEffect(() => {
    if (!armed) return;
    let down: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      const tg = e.target as HTMLElement | null;
      if (!tg?.closest?.('.ink-sheet[data-page]') || tg.closest('.paste-bar')) return;
      e.stopPropagation();
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      if (!d || d.id !== e.pointerId) return;
      down = null;
      e.stopPropagation();
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 14 && pasteAt(e.clientX, e.clientY)) done();
    };
    const onCancel = () => { down = null; };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setArmed(false); };
    addEventListener('pointerdown', onDown, true);
    addEventListener('pointerup', onUp, true);
    addEventListener('pointercancel', onCancel, true);
    addEventListener('keydown', onKey);
    document.body.classList.add('paste-armed');
    const offBack = onBackKey(() => { setArmed(false); return true; });
    return () => {
      removeEventListener('pointerdown', onDown, true);
      removeEventListener('pointerup', onUp, true);
      removeEventListener('pointercancel', onCancel, true);
      removeEventListener('keydown', onKey);
      document.body.classList.remove('paste-armed');
      offBack();
    };
  }, [armed]);

  // Just above the tool bar of the note (or at the bottom of the screen).
  useLayoutEffect(() => {
    if (!visible) return;
    const place = () => {
      // Whatever sits at the bottom in the middle (the tool bar at the bottom, the pen case near the bottom edge…).
      const w = bar.current?.offsetWidth ?? 220, l = (innerWidth - w) / 2 - 8, rr = l + w + 16;
      let top = innerHeight - 6;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('.pencase, .bottom-nav, .tabbar, .fab'))) {
        const r = el.getBoundingClientRect();
        if (r.height && r.top > innerHeight * 0.55 && r.top < top && r.left < rr && r.right > l) top = r.top;
      }
      const b = Math.max(16, innerHeight - top + 10);
      setBottom((o) => (o === b ? o : b));
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  });

  if (!visible) return null;
  const n = (() => { try { return document.querySelector('.ink-sheet[data-page]') ? 1 : 0; } catch { return 1; } })();
  if (!n) return null;
  return (
    <div ref={bar} className={armed ? 'paste-bar armed' : 'paste-bar'} style={{ bottom }} role="status" onPointerDown={(e) => e.stopPropagation()}>
      {armed ? (
        <>
          <span className="paste-hint">{$t("Tocca il punto dove incollare")}</span>
          <button className="chip" onClick={() => setArmed(false)}>{$t("Annulla")}</button>
        </>
      ) : (
        <>
          <span className="paste-hint">{$t("Copiato")}</span>
          <button className="paste-go" onClick={() => setArmed(true)}><ClipboardPaste size={18} /> {$t("Incolla")}</button>
          <button className="paste-x" onClick={done} aria-label={$t("Nascondi Incolla")} title={$t("Nascondi Incolla")}><X size={16} /></button>
        </>
      )}
    </div>
  );
}
