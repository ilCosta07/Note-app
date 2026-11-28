import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { InkBlock as InkBlockT } from '../db';
import { drawAll, drawStroke, getTools, notePenSeen, PAGE_W, paperStyle, SIZES, strokeHit, type Stroke } from '../ink';

interface Props {
  block: InkBlockT;
  /** prev = the strokes before this change, for undo (omitted for changes that should not be undoable). */
  onChange: (b: InkBlockT, prev?: Stroke[]) => void;
  onRemove: () => void;
  onActivate: () => void;
}

export default function InkBlock({ block, onChange, onRemove, onActivate }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const [cssW, setCssW] = useState(0);
  const scale = cssW / PAGE_W;
  const blockRef = useRef(block);
  blockRef.current = block;

  // Track the available width.
  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setCssW(el.clientWidth));
    ro.observe(el);
    setCssW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const setup = (c: HTMLCanvasElement | null) => {
    if (!c || !cssW) return null;
    const dpr = window.devicePixelRatio || 1;
    const h = block.height * scale;
    if (c.width !== Math.round(cssW * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d', { desynchronized: true })!;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, PAGE_W, block.height);
    return ctx;
  };

  const redraw = (strokes: Stroke[]) => {
    const ctx = setup(base.current);
    if (ctx) drawAll(ctx, strokes);
  };
  useEffect(() => { redraw(block.strokes); setup(live.current); }, [block.strokes, block.height, cssW]);

  // ---- input ----
  const active = useRef<{ id: number; mode: 'draw' | 'erase'; stroke?: Stroke; strokes: Stroke[]; before: Stroke[] } | null>(null);

  useEffect(() => {
    // Stop the page from scrolling while the pen (or a drawing finger) is down;
    // fingers that only scroll keep the normal, smooth scrolling.
    const el = live.current!;
    const onTouch = (e: TouchEvent) => { if (active.current) e.preventDefault(); };
    el.addEventListener('touchstart', onTouch, { passive: false });
    el.addEventListener('touchmove', onTouch, { passive: false });
    return () => { el.removeEventListener('touchstart', onTouch); el.removeEventListener('touchmove', onTouch); };
  }, []);

  const toPage = (e: PointerEvent | React.PointerEvent) => {
    const r = live.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const pressure = (e: PointerEvent) => (e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5);

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (active.current) return; // one pointer at a time (ignores the palm while writing)
    const t = getTools();
    if (e.pointerType === 'pen') notePenSeen();
    else if (e.pointerType === 'touch' && !getTools().fingerDraws) return; // finger scrolls
    else if (e.pointerType === 'mouse' && e.button !== 0) return;
    onActivate();
    // S Pen side button (or the eraser end of a stylus) erases while held.
    const erase = t.tool === 'eraser' || (e.pointerType === 'pen' && (e.buttons & 2 || e.buttons & 32));
    live.current!.setPointerCapture(e.pointerId);
    const { x, y } = toPage(e);
    const strokes = blockRef.current.strokes;
    if (erase) {
      active.current = { id: e.pointerId, mode: 'erase', strokes, before: strokes };
      eraseAt(x, y);
    } else {
      const tool = t.tool as Stroke['tool'];
      const stroke: Stroke = { tool, color: t.colors[tool], size: SIZES[tool][t.sizeIdx[tool]], pts: [x, y, pressure(e.nativeEvent)] };
      active.current = { id: e.pointerId, mode: 'draw', stroke, strokes, before: strokes };
      drawLive();
    }
  };

  const eraseAt = (x: number, y: number) => {
    const a = active.current!;
    const r = SIZES.eraser[getTools().sizeIdx.eraser] / 2;
    const left = a.strokes.filter((s) => !strokeHit(s, x, y, r));
    if (left.length !== a.strokes.length) { a.strokes = left; redraw(left); }
  };

  const drawLive = () => {
    const ctx = setup(live.current);
    if (ctx && active.current?.stroke) drawStroke(ctx, active.current.stroke);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const { x, y } = toPage(ev);
      if (a.mode === 'erase') eraseAt(x, y);
      else {
        const p = a.stroke!.pts;
        const lx = p[p.length - 3], ly = p[p.length - 2];
        if (Math.hypot(x - lx, y - ly) < 0.8) continue; // skip jitter
        p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pressure(ev) * 100) / 100);
      }
    }
    if (a.mode === 'draw') drawLive();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    active.current = null;
    setup(live.current);
    const b = blockRef.current;
    if (a.mode === 'erase') {
      if (a.strokes !== a.before) onChange({ ...b, strokes: a.strokes }, a.before);
      return;
    }
    const strokes = [...b.strokes, a.stroke!];
    // Grow the sheet when writing near the bottom.
    let maxY = 0;
    for (let i = 1; i < a.stroke!.pts.length; i += 3) maxY = Math.max(maxY, a.stroke!.pts[i]);
    const height = maxY > b.height - 160 ? b.height + 400 : b.height;
    onChange({ ...b, strokes, height }, b.strokes);
  };

  return (
    <div className="block ink-block">
      <div ref={wrap} className="ink-sheet" style={{ height: block.height * scale, ...paperStyle(block.paper, scale) }}>
        <canvas ref={base} className="ink-canvas" style={{ width: cssW, height: block.height * scale }} />
        <canvas ref={live} className="ink-canvas live" style={{ width: cssW, height: block.height * scale }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onContextMenu={(e) => e.preventDefault()} />
      </div>
      <div className="ink-foot">
        <button className="text-btn" onClick={() => onChange({ ...block, height: block.height + 400 })}>+ Spazio</button>
        <button className="text-btn danger" onClick={() => confirm('Eliminare questo foglio a mano?') && onRemove()}>Elimina foglio</button>
      </div>
    </div>
  );
}
