import { useEffect, useRef } from 'react';
import type { InkPage as InkPageT } from '../db';
import { currentCase, currentTool, drawAll, drawStroke, eraseArea, getTools, isSPenDown, mmToUnits, notePenSeen, revealedTapes, strokeHit, type DrawKind, type EraseMode, type PenTool, type Stroke } from '../ink';
import { autoInk, paperStyle, type PaperSpec } from '../paper';
import { runSPenAction } from './InkBlock';

interface Props {
  page: InkPageT;
  /** Page size in page units. */
  width: number;
  height: number;
  /** Screen pixels per page unit (includes zoom). */
  scale: number;
  paper: PaperSpec;
  /** Infinite page: grows when writing near the bottom. */
  grows: boolean;
  /** prev = the strokes before this change, for undo (omitted for changes that should not be undoable). */
  onChange: (p: InkPageT, prev?: Stroke[]) => void;
  onActivate: () => void;
  onUndo: () => void;
}

/** Keep each canvas under this many pixels, so very large zooms don't run out of memory. */
const MAX_PIXELS = 24_000_000;

export default function InkPage({ page, width, height, scale, paper, grows, onChange, onActivate, onUndo }: Props) {
  const base = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const cssW = width * scale;
  const cssH = height * scale;
  const auto = autoInk(paper);
  const pageRef = useRef(page);
  pageRef.current = page;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const setup = (c: HTMLCanvasElement | null) => {
    if (!c || !cssW) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (cssW * cssH)));
    if (c.width !== Math.round(cssW * dpr) || c.height !== Math.round(cssH * dpr)) {
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
    }
    const ctx = c.getContext('2d', { desynchronized: true })!;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return ctx;
  };

  const redraw = (strokes: Stroke[]) => {
    const ctx = setup(base.current);
    if (ctx) drawAll(ctx, strokes, auto);
  };
  useEffect(() => { redraw(page.strokes); setup(live.current); }, [page.strokes, width, height, scale, auto]);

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
    return { x: (e.clientX - r.left) / scaleRef.current, y: (e.clientY - r.top) / scaleRef.current };
  };
  const pressure = (e: PointerEvent) => (e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5);

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (active.current) return; // one pointer at a time (ignores the palm while writing)
    const st = getTools();
    if (e.pointerType === 'pen') notePenSeen();
    else if (e.pointerType === 'touch' && (!st.fingerDraws || !e.isPrimary)) { if (e.isPrimary) toggleTape(e); return; } // finger scrolls / uncovers tape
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
    const strokes = pageRef.current.strokes;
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
    const tape = [...pageRef.current.strokes].reverse().find((s) => s.tool === 'tape' && strokeHit(s, x, y, 2));
    if (!tape) return;
    if (revealedTapes.has(tape)) revealedTapes.delete(tape); else revealedTapes.add(tape);
    redraw(pageRef.current.strokes);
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
      const sc = scaleRef.current;
      ctx.save(); ctx.strokeStyle = '#888'; ctx.lineWidth = 1 / sc; ctx.setLineDash([3 / sc, 3 / sc]);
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
        if (Math.hypot(x - lx, y - ly) < 0.8 / Math.max(1, scaleRef.current)) continue; // skip jitter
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
    const pg = pageRef.current;
    if (a.mode === 'erase') {
      if (a.strokes !== a.before) onChange({ ...pg, strokes: a.strokes }, a.before);
      return;
    }
    let next: InkPageT = { ...pg, strokes: [...pg.strokes, a.stroke!] };
    if (grows) {
      // Grow the infinite page when writing near the bottom.
      let maxY = 0;
      for (let i = 1; i < a.stroke!.pts.length; i += 3) maxY = Math.max(maxY, a.stroke!.pts[i]);
      if (maxY > height - 200) next = { ...next, height: height + 600 };
    }
    onChange(next, pg.strokes);
  };

  return (
    <div className="ink-sheet" style={{ width: cssW, height: cssH, ...paperStyle(paper, scale) }}>
      <canvas ref={base} className="ink-canvas" style={{ width: cssW, height: cssH }} />
      <canvas ref={live} className="ink-canvas live" style={{ width: cssW, height: cssH }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onContextMenu={(e) => e.preventDefault()} />
    </div>
  );
}
