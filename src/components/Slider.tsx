// One slider for the whole app (1.9.07). Before it was the browser's own range input with a logarithmic scale for
// the sizes: the thumb jumped (the value was rounded and put back under the finger), the same movement changed the
// size a little at one end and a lot at the other, and on Android it lagged. Now:
// - the scale is always linear: the same movement of the finger always changes the value by the same amount;
// - the thumb follows the finger exactly (its own position while dragging, the app gets the value once per frame);
// - precision: moving the finger up or down away from the bar while dragging makes it 4 or 10 times slower
//   («Preciso»), the − and + buttons move one step (held down they repeat), the arrows of a keyboard too,
//   and the box beside it takes the exact value.
import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { $t, decSep } from '../i18n';
import { TextIn } from './TextField';

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  /** The smallest change (also what − and + do). Without it: a round step about a hundredth of the range. */
  step?: number;
  /** Called while dragging (at most once per frame), at each − / +, and when a value is typed. */
  onChange: (v: number) => void;
  /** Called once when the finger is lifted or a typed value is confirmed (e.g. to save or record the change). */
  onDone?: (v: number) => void;
  label: string;
  /** Shown after the typed value (%, mm, px…). */
  unit?: string;
  /** How a value is shown in the box (e.g. ×100 for percentages); parse does the opposite. */
  show?: (v: number) => number;
  parse?: (shown: number) => number;
  /** Without the box (e.g. very narrow rows); the value is still in the label for screen readers. */
  noInput?: boolean;
  /** Without the − and + buttons (very narrow rows). */
  noSteps?: boolean;
  className?: string;
}

/** A round step about a hundredth of the range (1, 0.5, 0.1, 0.05…). */
export const niceStep = (range: number) => {
  const raw = range / 100, p = Math.pow(10, Math.floor(Math.log10(raw))), k = raw / p;
  return (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * p;
};
const dec = (step: number) => Math.max(0, Math.min(6, Math.ceil(-Math.log10(step) + 1e-9)));
const snap = (v: number, min: number, step: number) => +(min + Math.round((v - min) / step) * step).toFixed(dec(step) + 1);
/** Finger this far (px) above or below the bar: 4 times slower; farther: 10 times slower. */
export const FINE_NEAR = 36, FINE_FAR = 90;

export function Slider({ value, min, max, step: st, onChange, onDone, label, unit, show = (v) => v, parse = (v) => v, noInput, noSteps, className }: SliderProps) {
  const step = st && st > 0 ? st : niceStep(max - min);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const fix = (v: number) => clamp(snap(clamp(v), min, step));
  /** While dragging: where the thumb is (0–1, not rounded) and the value it gives. */
  const [drag, setDrag] = useState<{ f: number; v: number; fine: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const g = useRef<{ id: number; x: number; f: number; v: number } | null>(null);
  const raf = useRef(0);
  const pending = useRef<number | null>(null);
  const live = useRef(value);
  live.current = drag?.v ?? value;
  const send = (n: number) => {
    pending.current = n;
    if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; const p = pending.current; pending.current = null; if (p !== null) onChange(p); });
  };
  const flushSend = () => { cancelAnimationFrame(raf.current); raf.current = 0; const p = pending.current; pending.current = null; if (p !== null) onChange(p); };
  useEffect(() => () => { cancelAnimationFrame(raf.current); clearTimeout(hold.current); clearInterval(rep.current); }, []);

  const span = max - min || 1;
  const usable = () => { const r = track.current!.getBoundingClientRect(); return { r, w: Math.max(1, r.width - 22) }; };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button > 0 || g.current) return;
    e.preventDefault();
    track.current!.focus({ preventScroll: true });
    try { track.current!.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const { r, w } = usable();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left - 11) / w));
    const v = fix(min + f * span);
    g.current = { id: e.pointerId, x: e.clientX, f, v };
    setDrag({ f, v, fine: 1 }); send(v);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (!s || e.pointerId !== s.id) return;
    const { r, w } = usable();
    const off = Math.abs(e.clientY - (r.top + r.height / 2));
    const k = off > FINE_FAR ? 0.1 : off > FINE_NEAR ? 0.25 : 1;
    s.f = Math.min(1, Math.max(0, s.f + ((e.clientX - s.x) * k) / w));
    s.x = e.clientX;
    const v = fix(min + s.f * span);
    setDrag({ f: s.f, v, fine: k });
    if (v !== s.v) { s.v = v; send(v); }
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (!s || e.pointerId !== s.id) return;
    g.current = null;
    flushSend();
    setDrag(null);
    if (s.v !== value) onChange(s.v);
    onDone?.(s.v);
  };
  const by = (n: number) => { const v = fix(live.current + n * step); if (v !== live.current) { live.current = v; onChange(v); } return v; };
  // − and +: one step; held down they repeat, faster after a while.
  const hold = useRef(0), rep = useRef(0);
  const stepDown = (n: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    by(n);
    let k = 0;
    hold.current = window.setTimeout(() => { rep.current = window.setInterval(() => { k++; by(n * (k > 25 ? 5 : 1)); }, 70); }, 380);
  };
  const stepUp = () => { clearTimeout(hold.current); clearInterval(rep.current); onDone?.(live.current); };
  const key = (e: React.KeyboardEvent) => {
    const k = e.key;
    const n = k === 'ArrowRight' || k === 'ArrowUp' ? 1 : k === 'ArrowLeft' || k === 'ArrowDown' ? -1 : k === 'PageUp' ? 10 : k === 'PageDown' ? -10 : 0;
    if (n) { e.preventDefault(); const nv = by(n); onDone?.(nv); }
    else if (k === 'Home' || k === 'End') { e.preventDefault(); const v = k === 'Home' ? min : max; onChange(v); onDone?.(v); }
  };
  const v = drag?.v ?? clamp(value);
  const f = drag ? drag.f : (v - min) / span;
  const shown = show(v);
  return (
    <div className={className ? `slider-row ${className}` : 'slider-row'}>
      {!noSteps && <button type="button" className="sl-step" aria-label={$t("Meno")} title={$t("Meno")} disabled={v <= min}
        onPointerDown={stepDown(-1)} onPointerUp={stepUp} onPointerLeave={() => { if (hold.current) { clearTimeout(hold.current); clearInterval(rep.current); hold.current = 0; } }}
        onClick={(e) => { if (e.detail === 0) { by(-1); onDone?.(live.current); } }}><Minus size={16} /></button>}
      <div ref={track} className={drag ? 'slider on' : 'slider'} role="slider" tabIndex={0} aria-label={label}
        aria-valuemin={show(min)} aria-valuemax={show(max)} aria-valuenow={Math.round(shown * 1000) / 1000}
        aria-valuetext={`${String(Math.round(shown * 100) / 100).replace('.', decSep())}${unit ? ' ' + unit : ''}`}
        style={{ '--p': f } as React.CSSProperties}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={key}>
        <span className="sl-track"><span className="sl-fill" /></span>
        <span className="sl-thumb" />
        {drag && drag.fine < 1 && <span className="sl-fine">{drag.fine < 0.2 ? $t("Molto preciso") : $t("Preciso")}</span>}
      </div>
      {!noSteps && <button type="button" className="sl-step" aria-label={$t("Più")} title={$t("Più")} disabled={v >= max}
        onPointerDown={stepDown(1)} onPointerUp={stepUp} onPointerLeave={() => { if (hold.current) { clearTimeout(hold.current); clearInterval(rep.current); hold.current = 0; } }}
        onClick={(e) => { if (e.detail === 0) { by(1); onDone?.(live.current); } }}><Plus size={16} /></button>}
      {!noInput && <NumBox value={shown} unit={unit} label={label} min={show(min)} max={show(max)}
        onChange={(t) => { const n = fix(parse(t)); onChange(n); onDone?.(n); }} />}
    </div>
  );
}

/** A small box to type a number; the change is applied when the value is valid and confirmed (Enter or leaving). */
export function NumBox({ value, unit, label, min, max, onChange }: { value: number; unit?: string; label: string; min: number; max: number; onChange: (v: number) => void }) {
  const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', decSep());
  const [text, setText] = useState(fmt(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(fmt(value)); }, [value, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (t: string) => {
    const n = parseFloat(t.replace(',', '.'));
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    else setText(fmt(value));
  };
  return (
    <label className="num-box">
      <TextIn className="num" inputMode="decimal" value={text} aria-label={label}
        onFocus={(e) => { setFocus(true); e.target.select(); }}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => { setFocus(false); commit(e.target.value); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      {unit && <span>{unit}</span>}
    </label>
  );
}
