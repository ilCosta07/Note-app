import { useEffect, useLayoutEffect, useRef } from 'react';
import type { InkPage as InkPageT } from '../db';
import {
  currentCase, currentTool, drawAll, tiltAmount, drawStroke, eraseArea, getTools, isSPenDown, notePenSeen, revealedTapes, strokeHit, strokeLayer,
  toolUnits, type DrawKind, type EraseMode, type Layer, type PenTool, type Stroke, type View,
} from '../ink';
import { autoInk, paperStyle, type PaperSpec } from '../paper';
import { runSPenAction } from './InkBlock';
import { renderPdfRegion } from '../files';

interface Props {
  page: InkPageT;
  /** Page size in page units. */
  width: number;
  height: number;
  /** Width of the imported PDF page (without extra space), in page units. */
  bgWidth?: number;
  /** Screen pixels per page unit (includes zoom). */
  scale: number;
  paper: PaperSpec;
  layers: Layer[];
  activeLayer: string;
  /** prev = the strokes before this change, for undo (omitted for changes that should not be undoable). */
  onChange: (p: InkPageT, prev?: Stroke[], lastY?: number) => void;
  onActivate: () => void;
  onUndo: () => void;
}

/** Extra area rendered around what is on screen, so short scrolls need no redraw. */
const BUFFER = 200;

/**
 * One handwritten page. Only the part of the page that is on screen (plus a margin) is drawn,
 * at the full screen resolution: writing stays sharp at any zoom and memory stays small.
 */
export default function InkPage({ page, width, height, bgWidth, scale, paper, layers, activeLayer, onChange, onActivate, onUndo }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const pdf = useRef<HTMLCanvasElement>(null);
  const cancelPdf = useRef<() => void>();
  const live = useRef<HTMLCanvasElement>(null);
  const cssW = width * scale;
  const cssH = height * scale;
  const auto = autoInk(paper);
  const props = useRef({ page, scale, layers, activeLayer, width, height, auto, bgWidth });
  props.current = { page, scale, layers, activeLayer, width, height, auto, bgWidth };
  useEffect(() => () => cancelPdf.current?.(), []);
  /** Region currently rendered, in CSS px of this page. */
  const region = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  const visible = () => {
    const r = sheet.current!.getBoundingClientRect();
    return {
      x0: Math.max(0, -r.left), y0: Math.max(0, -r.top),
      x1: Math.min(r.width, innerWidth - r.left), y1: Math.min(r.height, innerHeight - r.top),
    };
  };

  /** Size and place both canvases over `reg` and return a context for each, in page units. */
  const place = (c: HTMLCanvasElement, reg: { x0: number; y0: number; x1: number; y1: number }) => {
    const { scale } = props.current;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round((reg.x1 - reg.x0) * dpr)), h = Math.max(1, Math.round((reg.y1 - reg.y0) * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.style.left = `${reg.x0}px`; c.style.top = `${reg.y0}px`;
    c.style.width = `${reg.x1 - reg.x0}px`; c.style.height = `${reg.y1 - reg.y0}px`;
    const ctx = c.getContext('2d', { desynchronized: true })!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -reg.x0 * dpr, -reg.y0 * dpr);
    return ctx;
  };
  const view = (): View => {
    const reg = region.current!, s = props.current.scale;
    return { x0: reg.x0 / s, y0: reg.y0 / s, x1: reg.x1 / s, y1: reg.y1 / s };
  };

  /** The PDF page under the writing (imported PDFs), drawn sharp for the same region as the ink. */
  const renderBg = () => {
    const reg = region.current, c = pdf.current, bg = props.current.page.bg;
    cancelPdf.current?.();
    if (!reg || !c || !bg) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.max(1, Math.round((reg.x1 - reg.x0) * dpr));
    c.height = Math.max(1, Math.round((reg.y1 - reg.y0) * dpr));
    c.style.left = `${reg.x0}px`; c.style.top = `${reg.y0}px`;
    c.style.width = `${reg.x1 - reg.x0}px`; c.style.height = `${reg.y1 - reg.y0}px`;
    cancelPdf.current = renderPdfRegion(bg.file, bg.page, c, (props.current.bgWidth ?? props.current.width) * props.current.scale, reg.x0, reg.y0, dpr);
  };

  const render = (strokes = props.current.page.strokes) => {
    const reg = region.current;
    if (!reg || !base.current) return;
    const ctx = place(base.current, reg);
    drawAll(ctx, strokes, props.current.auto, props.current.layers, view());
  };
  const clearLive = () => { if (region.current && live.current) place(live.current, region.current); };

  /** Re-render if what is on screen is no longer covered by the rendered region. */
  const update = (force = false) => {
    if (!sheet.current || active.current) return;
    const v = visible();
    const empty = v.x1 <= v.x0 || v.y1 <= v.y0;
    const reg = region.current;
    if (empty) {
      if (reg) { region.current = null; for (const c of [base.current, live.current]) if (c) { c.width = 1; c.height = 1; c.style.width = '0px'; } }
      return;
    }
    if (!force && reg && v.x0 >= reg.x0 && v.y0 >= reg.y0 && v.x1 <= reg.x1 && v.y1 <= reg.y1) return;
    const r = sheet.current.getBoundingClientRect();
    region.current = {
      x0: Math.max(0, v.x0 - BUFFER), y0: Math.max(0, v.y0 - BUFFER),
      x1: Math.min(r.width, v.x1 + BUFFER), y1: Math.min(r.height, v.y1 + BUFFER),
    };
    render();
    renderBg();
    clearLive();
  };

  const layersKey = JSON.stringify(layers);
  useLayoutEffect(() => { update(true); }, [page.strokes, width, height, scale, auto, layersKey]);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => update()); };
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('resize', onScroll);
    return () => { removeEventListener('scroll', onScroll, { capture: true }); removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);

  // ---- input ----
  const active = useRef<{ id: number; mode: 'draw' | 'erase' | 'laser'; eraserR: number; eraseMode: EraseMode; stroke?: Stroke; strokes: Stroke[]; before: Stroke[]; trail?: number[][] } | null>(null);
  const laser = useRef<number[][]>([]);
  const laserRaf = useRef(0);
  const laserLoop = () => {
    cancelAnimationFrame(laserRaf.current);
    const tick = () => {
      const now = performance.now();
      const t = active.current?.trail ?? laser.current;
      laser.current = t.filter((p) => now - p[2] < 700);
      if (active.current?.trail) active.current.trail = laser.current;
      if (!region.current || !live.current) return;
      const ctx = place(live.current, region.current);
      const sc = props.current.scale;
      ctx.lineCap = ctx.lineJoin = 'round';
      for (let i = 1; i < laser.current.length; i++) {
        const [x0, y0, t0] = laser.current[i - 1], [x1, y1] = laser.current[i];
        const a = Math.max(0, 1 - (now - t0) / 700);
        ctx.strokeStyle = `rgba(255,40,40,${a})`; ctx.shadowColor = 'rgba(255,0,0,0.8)'; ctx.shadowBlur = 8;
        ctx.lineWidth = 5 / sc;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      if (laser.current.length || active.current?.mode === 'laser') laserRaf.current = requestAnimationFrame(tick);
    };
    tick();
  };

  useEffect(() => {
    // Stop the page from scrolling while the pen (or a drawing finger) is down;
    // fingers that only scroll keep the normal, smooth scrolling.
    const el = sheet.current!;
    const onTouch = (e: TouchEvent) => { if (active.current) e.preventDefault(); };
    el.addEventListener('touchstart', onTouch, { passive: false });
    el.addEventListener('touchmove', onTouch, { passive: false });
    return () => { el.removeEventListener('touchstart', onTouch); el.removeEventListener('touchmove', onTouch); };
  }, []);

  const toPage = (e: PointerEvent | React.PointerEvent) => {
    const r = sheet.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / props.current.scale, y: (e.clientY - r.top) / props.current.scale };
  };
  const pressure = (e: PointerEvent) => {
    if (e.pointerType !== 'pen') return 0.5;
    const p = Math.max(0.05, e.pressure || 0.5);
    // With "tilt" on, a slanted pen widens the line (stored as extra pressure).
    return currentTool().tilt ? Math.min(1, p * (1 + 1.2 * tiltAmount(e))) : p;
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (active.current) return; // one pointer at a time (ignores the palm while writing)
    const st = getTools();
    if (e.pointerType === 'pen') notePenSeen();
    else if (e.pointerType === 'touch' && (!st.fingerDraws || !e.isPrimary)) { if (e.isPrimary) toggleTape(e); return; } // finger scrolls / uncovers tape
    else if (e.pointerType === 'mouse' && e.button !== 0) return;
    const layer = props.current.layers.find((l) => l.id === props.current.activeLayer);
    if (layer && !layer.visible) { alert(`Il livello "${layer.name}" è nascosto: rendilo visibile per scriverci.`); return; }
    onActivate();
    if (!region.current) update(true);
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
    sheet.current!.setPointerCapture(e.pointerId);
    const { x, y } = toPage(e);
    const strokes = props.current.page.strokes;
    const sc = props.current.scale;
    const eraserR = (eraser ? toolUnits(eraser, sc) : 5 / (210 / 800)) / 2;
    const eraseMode: EraseMode = eraser?.eraseMode ?? 'area';
    if (tool.kind === 'laser') {
      // Laser pointer: a glowing trail that fades away, never saved.
      active.current = { id: e.pointerId, mode: 'laser', eraserR, eraseMode, strokes, before: strokes, trail: [[x, y, performance.now()]] };
      laserLoop();
      return;
    }
    if (erase) {
      active.current = { id: e.pointerId, mode: 'erase', eraserR, eraseMode, strokes, before: strokes };
      eraseAt(x, y);
    } else {
      const stroke: Stroke = {
        tool: tool.kind as DrawKind, color: tool.color, size: Math.round(toolUnits(tool, sc) * 1000) / 1000, pressure: tool.pressure,
        pts: [x, y, pressure(e.nativeEvent)], ...(props.current.activeLayer !== 'base' ? { layer: props.current.activeLayer } : {}),
      };
      active.current = { id: e.pointerId, mode: 'draw', eraserR, eraseMode, stroke, strokes, before: strokes };
      drawLive();
    }
  };

  // Tap on a piece of tape to uncover / cover what is underneath.
  const toggleTape = (e: React.PointerEvent) => {
    const { x, y } = toPage(e);
    const tape = [...props.current.page.strokes].reverse().find((s) => s.tool === 'tape' && strokeHit(s, x, y, 2));
    if (!tape) return;
    if (revealedTapes.has(tape)) revealedTapes.delete(tape); else revealedTapes.add(tape);
    render();
  };

  const eraseAt = (x: number, y: number) => {
    const a = active.current!;
    const r = a.eraserR;
    const layer = props.current.activeLayer;
    const mine = (s: Stroke) => strokeLayer(s) === layer || (layer === 'base' && !props.current.layers.some((l) => l.id === strokeLayer(s)));
    let changed = false;
    let left: Stroke[];
    if (a.eraseMode === 'stroke') {
      left = a.strokes.filter((s) => !mine(s) || !strokeHit(s, x, y, r));
      changed = left.length !== a.strokes.length;
    } else {
      left = [];
      for (const s of a.strokes) {
        const pieces = mine(s) ? eraseArea(s, x, y, r) : null;
        if (pieces) { changed = true; left.push(...pieces); } else left.push(s);
      }
    }
    if (changed) { a.strokes = left; render(left); }
    // Show the eraser outline.
    if (region.current && live.current) {
      const ctx = place(live.current, region.current);
      const sc = props.current.scale;
      ctx.save(); ctx.strokeStyle = '#888'; ctx.lineWidth = 1 / sc; ctx.setLineDash([3 / sc, 3 / sc]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  };

  const drawLive = () => {
    if (!region.current || !live.current || !active.current?.stroke) return;
    const ctx = place(live.current, region.current);
    const l = props.current.layers.find((x) => x.id === props.current.activeLayer);
    ctx.globalAlpha = l?.opacity ?? 1;
    drawStroke(ctx, active.current.stroke, props.current.auto);
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    const minStep = 0.6 / props.current.scale; // ~0.6 screen px, whatever the zoom
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const { x, y } = toPage(ev);
      if (a.mode === 'laser') { a.trail!.push([x, y, performance.now()]); continue; }
      if (a.mode === 'erase') eraseAt(x, y);
      else {
        const p = a.stroke!.pts;
        // Stabilisation: each point moves only part of the way towards the pen, smoothing out the shake.
        const k = Math.min(0.85, (getTools().stabilize ?? 0) * 0.085);
        const lx = p[p.length - 3], ly = p[p.length - 2];
        const sx = lx + (x - lx) * (1 - k), sy = ly + (y - ly) * (1 - k);
        if (Math.hypot(sx - lx, sy - ly) < minStep) continue;
        p.push(Math.round(sx * 100) / 100, Math.round(sy * 100) / 100, Math.round(pressure(ev) * 100) / 100);
      }
    }
    if (a.mode === 'draw') drawLive();
  };
  useEffect(() => () => cancelAnimationFrame(laserRaf.current), []);

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    active.current = null;
    if (a.mode === 'laser') { laser.current = a.trail ?? []; laserLoop(); return; }
    clearLive();
    const pg = props.current.page;
    if (a.mode === 'draw') {
      // With stabilisation the line lags behind the pen: finish it exactly where the pen lifted.
      const { x, y } = toPage(e);
      const p = a.stroke!.pts;
      if ((getTools().stabilize ?? 0) > 0 && Math.hypot(x - p[p.length - 3], y - p[p.length - 2]) > 0.5) p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, p[p.length - 1]);
    }
    if (a.mode === 'erase') {
      if (a.strokes !== a.before) onChange({ ...pg, strokes: a.strokes }, a.before);
      return;
    }
    let maxY = 0;
    for (let i = 1; i < a.stroke!.pts.length; i += 3) maxY = Math.max(maxY, a.stroke!.pts[i]);
    onChange({ ...pg, strokes: [...pg.strokes, a.stroke!] }, pg.strokes, maxY);
  };

  return (
    <div ref={sheet} className="ink-sheet" style={{ width: cssW, height: cssH, ...(page.bg && !page.ext ? { background: '#fff' } : paperStyle(paper, scale)) }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => e.preventDefault()}>
      {page.bg && <canvas ref={pdf} className="ink-canvas" />}
      <canvas ref={base} className="ink-canvas" />
      <canvas ref={live} className="ink-canvas live" />
    </div>
  );
}
