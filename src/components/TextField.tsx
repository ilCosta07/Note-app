// 1.9.07: text boxes that never lose what is being typed.
//
// Before, every box was "controlled" by React: at each key the text went into the app's state and React wrote it
// back into the box. On Android the keyboard (Gboard, Samsung, handwriting with the pen) keeps the word being typed
// as a "composition"; when the app was busy for a moment (a big note re-drawn at each key, a save, a reload of the
// note) React could write back an OLDER text while the next letters were already arriving. Writing into the box
// ends the composition, and the keyboard then replaced the whole word with the last letter: you had to type one
// letter at a time, or the previous ones were erased.
//
// Here the box owns its text while it has the focus. What the app sends back is written into the box only when it
// is a real change from outside (a value the box never had: for example the field emptied after Enter), never when
// it is just one of the texts typed a moment ago coming back late. When the focus leaves, the box shows the app's
// value again. Same props as <input> / <textarea>, so it replaces them one to one.
import { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';

type El = HTMLInputElement | HTMLTextAreaElement;

function useOwnText<E extends El>(value: unknown, fwd: React.ForwardedRef<E>) {
  const el = useRef<E | null>(null);
  const v = value == null ? '' : String(value);
  const latest = useRef(v);
  latest.current = v;
  /** Texts the box itself produced in the last moments (newest last), with when. */
  const sent = useRef<{ t: string; at: number }[]>([]);
  const composing = useRef(false);
  const setRef = useCallback((e: E | null) => {
    el.current = e;
    if (typeof fwd === 'function') fwd(e);
    else if (fwd) fwd.current = e;
  }, [fwd]);
  useLayoutEffect(() => {
    const e = el.current;
    if (!e || e.value === v) return;
    const focused = document.activeElement === e;
    // The keyboard is composing a word, or this is a text typed a moment ago coming back late: leave the box alone.
    // An empty value is always a real request (the field emptied after Enter or Add).
    const late = v !== '' && sent.current.some((x) => x.t === v && performance.now() - x.at < 2000);
    if (focused && (composing.current || late)) return;
    const at = focused ? e.selectionStart : null;
    e.value = v;
    if (focused && at != null) { const p = Math.min(at, v.length); try { e.setSelectionRange(p, p); } catch { /* not all types */ } }
  }, [v]);
  const remember = (t: string) => { const s = sent.current; s.push({ t, at: performance.now() }); if (s.length > 64) s.splice(0, s.length - 64); };
  const handlers = {
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: () => { composing.current = false; },
    onFocus: () => { sent.current = []; },
    onBlur: () => {
      composing.current = false;
      // Once the app has handled the last change (and maybe its onBlur), the box shows the app's value.
      requestAnimationFrame(() => {
        const e = el.current;
        sent.current = [];
        if (e && document.activeElement !== e && e.value !== latest.current) e.value = latest.current;
      });
    },
  };
  return { setRef, v, remember, handlers };
}

type InProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'defaultValue'>;
type AreaProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'defaultValue'>;

/** A one-line text box (same props as <input>): what is typed is never overwritten while typing. */
export const TextIn = forwardRef<HTMLInputElement, InProps>(function TextIn({ value, onChange, onCompositionStart, onCompositionEnd, onFocus, onBlur, ...rest }, ref) {
  const { setRef, v, remember, handlers: h } = useOwnText<HTMLInputElement>(value, ref);
  return (
    <input {...rest} ref={setRef} defaultValue={v}
      onChange={(e) => { remember(e.target.value); onChange?.(e); }}
      onCompositionStart={(e) => { h.onCompositionStart(); onCompositionStart?.(e); }}
      onCompositionEnd={(e) => { h.onCompositionEnd(); onCompositionEnd?.(e); }}
      onFocus={(e) => { h.onFocus(); onFocus?.(e); }}
      onBlur={(e) => { h.onBlur(); onBlur?.(e); }} />
  );
});

/** A text area (same props as <textarea>): what is typed is never overwritten while typing. */
export const TextArea = forwardRef<HTMLTextAreaElement, AreaProps>(function TextArea({ value, onChange, onCompositionStart, onCompositionEnd, onFocus, onBlur, ...rest }, ref) {
  const { setRef, v, remember, handlers: h } = useOwnText<HTMLTextAreaElement>(value, ref);
  return (
    <textarea {...rest} ref={setRef} defaultValue={v}
      onChange={(e) => { remember(e.target.value); onChange?.(e); }}
      onCompositionStart={(e) => { h.onCompositionStart(); onCompositionStart?.(e); }}
      onCompositionEnd={(e) => { h.onCompositionEnd(); onCompositionEnd?.(e); }}
      onFocus={(e) => { h.onFocus(); onFocus?.(e); }}
      onBlur={(e) => { h.onBlur(); onBlur?.(e); }} />
  );
});
