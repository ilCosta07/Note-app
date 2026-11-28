import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { InkBlock as InkBlockT } from '../db';
import { currentCase, currentTool, drawAll, drawStroke, eraseArea, getTools, isSPenDown, mmToUnits, notePenSeen, PAGE_W, revealedTapes, selectTool, strokeHit, type DrawKind, type EraseMode, type PenTool, type Stroke } from '../ink';
import { autoInk, paperStyle, toSpec } from '../paper';

interface Props {
  block: InkBlockT;
  /** prev = the strokes before this change, for undo (omitted for changes that should not be undoable). */
  onChange: (b: InkBlockT, prev?: Stroke[]) => void;
  onRemove: () => void;
  onActivate: () => void;
  onUndo: () => void;
}

export default function InkBlock({ block, onChange, onRemove, onActivate, onUndo }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const [cssW, setCssW] = useState(0);
  const scale = cssW / PAGE_W;
  const spec = toSpec(block.paper);
  const auto = autoInk(spec);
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
    if (ctx) drawAll(ctx, strokes, auto);
  };
  useEffect(() => { redraw(block.strokes); setup(live.current); }, [block.strokes, block.height, cssW, auto]);

  // ---- input ----
  const active = useRef<{ id: number; mode: 'draw' | 'erase'; eraserMm: number; eraseMode: EraseMode; stroke?: Stroke; strokes: Stroke[]; before: Stroke[] } | null>(null);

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
    const st = getTools();
    if (e.pointerType === 'pen') notePenSeen();
    else if (e.pointerType === 'touch' && !getTools().fingerDraws) { toggleTape(e); return; } // finger scrolls / uncovers tape
    else if (e.pointerType === 'mouse' && e.button !== 0) return;
    onActivate();
    const tool: PenTool = currentTool(st);
    const pc = currentCase(st);
    // S Pen side button: action chosen per pen case. The Android app reports the button itself
    // (and runs "undo" / "previous tool" as soon as it is pressed); the browser fallback is buttons & 2.
    const nativeDown = isSPenDown();
    const sideButton = e.pointerType === 'pen' && (nativeDown || !!(e.buttons & 2));
    let erase = tool.kind === 'eraser' || (e.pointerType === 'pen' && !!(e.buttons & 32));
    let eraser: PenTool | undefined = tool.kind === 'eraser' ? tool : undefined;
    if (sideButton) {
      if (pc.spen === 'eraser') {
        erase = true;
        eraser = pc.tools.find((x) => x.kind === 'eraser');
      } else if (pc.spen !== 'none') {
        if (!nativeDown) runSPenAction(pc.spen, onUndo);
        return;
      }
    }
    live.current!.setPointerCapture(e.pointerId);
    const { x, y } = toPage(e);
    const strokes = blockRef.current.strokes;
    const eraserMm = eraser?.mm ?? 5;
    const eraseMode: EraseMode = eraser?.eraseMode ?? 'area';
    if (erase) {
      active.current = { id: e.pointerId, mode: 'erase', eraserMm, eraseMode, strokes, before: strokes };
      eraseAt(x, y);
    } else {
      const stroke: Stroke = { tool: tool.kind as DrawKind, color: tool.color, size: Math.round(mmToUnits(tool.mm) * 100) / 100, pressure: tool.pressure, pts: [x, y, pressure(e.nativeEvent)] };
      active.current = { id: e.pointerId, mode: 'draw', eraserMm, eraseMode, stroke, strokes, before: strokes };
      drawLive();
    }
  };

  // Tap on a piece of tape to uncover / cover what is underneath.
  const toggleTape = (e: React.PointerEvent) => {
    const { x, y } = toPage(e);
    const tape = [...blockRef.current.strokes].reverse().find((s) => s.tool === 'tape' && strokeHit(s, x, y, 2));
    if (!tape) return;
    if (revealedTapes.has(tape)) revealedTapes.delete(tape); else revealedTapes.add(tape);
    redraw(blockRef.current.strokes);
  };

  const eraseAt = (x: number, y: number) => {
    const a = active.current!;
    const r = mmToUnits(a.eraserMm) / 2;
    let changed = false;
    let left: Stroke[];
    if (a.eraseMode === 'stroke') {
      left = a.strokes.filter((s) => !strokeHit(s, x, y, r));
      changed = left.length !== a.strokes.length;
    } else {
      left = [];
      for (const s of a.strokes) {
        const pieces = eraseArea(s, x, y, r);
        if (pieces) { changed = true; left.push(...pieces); } else left.push(s);
      }
    }
    if (changed) { a.strokes = left; redraw(left); }
    // Show the eraser outline.
    const ctx = setup(live.current);
    if (ctx) {
      ctx.save(); ctx.strokeStyle = '#888'; ctx.lineWidth = 1 / scale; ctx.setLineDash([3 / scale, 3 / scale]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  };

  const drawLive = () => {
    const ctx = setup(live.current);
    if (ctx && active.current?.stroke) drawStroke(ctx, active.current.stroke, auto);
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
      <div ref={wrap} className="ink-sheet" style={{ height: block.height * scale, ...paperStyle(spec, scale) }}>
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

/** Runs an instant S Pen action ("undo" or "previous tool"). */
export function runSPenAction(action: string, onUndo: () => void) {
  if (action === 'undo') onUndo();
  else if (action === 'previous') {
    const st = getTools();
    if (st.prevToolId && currentCase(st).tools.some((x) => x.id === st.prevToolId)) selectTool(st.prevToolId);
  }
}
