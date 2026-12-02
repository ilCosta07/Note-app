// One slider for the whole app: it follows the finger smoothly (its own value while dragging, the change sent at
// most once per frame), saves when let go, and always has a box beside it to type the exact value.
import { useEffect, useRef, useState } from 'react';
import { decSep } from '../i18n';

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Called while dragging (at most once per frame) and when a value is typed. */
  onChange: (v: number) => void;
  /** Called once when the finger is lifted or a typed value is confirmed (e.g. to save or record the change). */
  onDone?: (v: number) => void;
  label: string;
  /** Shown after the typed value (%, mm, px…). */
  unit?: string;
  /** How a value is shown in the box (e.g. ×100 for percentages); parse does the opposite. */
  show?: (v: number) => number;
  parse?: (shown: number) => number;
  /** A non-linear scale: position 0–1 ↔ value (sizes: finer steps for thin lines). */
  toPos?: (v: number) => number;
  fromPos?: (p: number) => number;
  /** Without the box (e.g. very narrow rows); the value is still in the label for screen readers. */
  noInput?: boolean;
  className?: string;
}

const round = (v: number, step?: number) => (step ? Math.round(v / step) * step : Math.round(v * 1000) / 1000);

export function Slider({ value, min, max, step, onChange, onDone, label, unit, show = (v) => v, parse = (v) => v, toPos, fromPos, noInput, className }: SliderProps) {
  const [live, setLive] = useState<number | null>(null);
  const v = live ?? value;
  const raf = useRef(0);
  const pending = useRef<number | null>(null);
  const RES = 1000;
  const pos = toPos ? Math.round(toPos(v) * RES) : v;
  const send = (n: number) => {
    pending.current = n;
    if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; if (pending.current !== null) onChange(pending.current); });
  };
  const finish = () => {
    if (live === null) return;
    cancelAnimationFrame(raf.current); raf.current = 0;
    const n = live;
    pending.current = null;
    setLive(null);
    onChange(n); onDone?.(n);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <div className={className ? `slider-row ${className}` : 'slider-row'}>
      <input className="slider" type="range" aria-label={label}
        min={toPos ? 0 : min} max={toPos ? RES : max} step={toPos ? 1 : step ?? 'any'} value={pos}
        onChange={(e) => { const raw = +e.target.value; const n = Math.min(max, Math.max(min, round(fromPos ? fromPos(raw / RES) : raw, step))); setLive(n); send(n); }}
        onPointerUp={finish} onKeyUp={finish} onBlur={finish} onTouchEnd={finish} />
      {!noInput && <NumBox value={show(v)} unit={unit} label={label} min={show(min)} max={show(max)}
        onChange={(t) => { const n = Math.min(max, Math.max(min, round(parse(t), step))); onChange(n); onDone?.(n); }} />}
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
      <input className="num" inputMode="decimal" value={text} aria-label={label}
        onFocus={(e) => { setFocus(true); e.target.select(); }}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => { setFocus(false); commit(e.target.value); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      {unit && <span>{unit}</span>}
    </label>
  );
}
