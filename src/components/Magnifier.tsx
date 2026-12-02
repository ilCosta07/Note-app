import { Slider } from './Slider';
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, CornerDownLeft, X } from 'lucide-react';
import { currentTool, drawAll, drawStroke, getTools, toolUnits, type DrawKind, type Layer, type Stroke } from '../ink';
import { setMag, useMag } from '../magnifier';
import { $t } from '../i18n';

const PANEL_H = 210;

/** The box on the page (drag it to move) and the big writing panel at the bottom of the screen. */
export default function Magnifier({ pageW, pageH, scale, strokes, layers, layer, auto, onStroke }: {
  pageW: number; pageH: number; scale: number; strokes: Stroke[]; layers: Layer[]; layer: string; auto: string; onStroke: (s: Stroke) => void;
}) {
  const m = useMag();
  const cv = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const liveId = useRef(-1);
  const panelW = Math.min(innerWidth - 16, 980);
  const k = panelW / m.w; // panel px per page unit
  const h = PANEL_H / k;

  const draw = () => {
    const c = cv.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    // Resized only when the size changes (a new size reallocates the canvas: costly at every pen move).
    if (c.width !== Math.round(panelW * dpr) || c.height !== Math.round(PANEL_H * dpr)) { c.width = Math.round(panelW * dpr); c.height = Math.round(PANEL_H * dpr); }
    else { const g = c.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, -m.x * dpr * k, -m.y * dpr * k);
    drawAll(ctx, strokes, auto, layers, { x0: m.x, y0: m.y, x1: m.x + m.w, y1: m.y + h });
    if (live.current) drawStroke(ctx, live.current, auto);
    // Guide line two thirds down, like a ruled line.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = 'rgba(31,111,235,0.25)'; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(0, PANEL_H * 0.72); ctx.lineTo(panelW, PANEL_H * 0.72); ctx.stroke();
  };
  useEffect(draw);

  const toPage = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [m.x + (e.clientX - r.left) / k, m.y + (e.clientY - r.top) / k]; };
  const advance = () => { const nx = m.x + m.w * 0.6; if (nx + m.w > pageW) newLine(); else setMag({ x: nx }); };
  const newLine = () => setMag({ x: 40, y: Math.min(pageH - h, m.y + h * 0.9) });

  return (
    <>
      <div className="mag-target" style={{ left: m.x * scale, top: m.y * scale, width: m.w * scale, height: h * scale }}
        onPointerDown={(e) => { e.stopPropagation(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } }}
        onPointerMove={(e) => { if (!e.buttons) return; const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setMag({ x: Math.max(0, (e.clientX - r.left) / scale - m.w / 2), y: Math.max(0, (e.clientY - r.top) / scale - h / 2) }); }} />
      <div className="mag-panel" style={{ width: panelW }} onPointerDown={(e) => e.stopPropagation()}>
        <canvas ref={cv} style={{ width: panelW, height: PANEL_H }}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch' && !getTools().fingerDraws) return;
            if (live.current) return; // one pointer at a time (a second finger or the palm does not take over the line)
            try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
            const t = currentTool();
            if (t.kind === 'eraser' || t.kind === 'lasso' || t.kind === 'laser') return;
            const [x, y] = toPage(e);
            liveId.current = e.pointerId;
            live.current = { tool: t.kind as DrawKind, color: t.color, size: toolUnits(t, scale), pressure: t.pressure, ...(t.kind === 'highlighter' && t.cap === 'round' ? { cap: 'round' as const } : {}), ...(t.dash && t.kind !== 'tape' ? { dash: t.dash } : {}), pts: [x, y, e.pressure || 0.5], ...(layer !== 'base' ? { layer } : {}) };
            draw();
          }}
          onPointerMove={(e) => { if (!live.current || e.pointerId !== liveId.current) return; for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) { const r = cv.current!.getBoundingClientRect(); live.current.pts.push(m.x + (ev.clientX - r.left) / k, m.y + (ev.clientY - r.top) / k, ev.pressure || 0.5); } draw(); }}
          onPointerCancel={(e) => {
            // Taken back by the system: what was written stays, the box does not move on.
            if (e.pointerId !== liveId.current) return;
            const s = live.current; live.current = null; liveId.current = -1;
            if (s) onStroke(s);
          }}
          onPointerUp={(e) => {
            if (e.pointerId !== liveId.current) return;
            const s = live.current; live.current = null; liveId.current = -1;
            if (!s) return;
            onStroke(s);
            // Writing near the right edge moves the box on, like turning to new paper.
            const r = cv.current!.getBoundingClientRect();
            if (e.clientX - r.left > panelW * 0.85) advance();
          }} />
        <div className="mag-tools">
          <button className="icon small" onClick={() => setMag({ x: Math.max(0, m.x - m.w * 0.6) })} aria-label={$t("Indietro")}><ArrowLeft size={18} /></button>
          <button className="icon small" onClick={advance} aria-label={$t("Avanti")}><ArrowRight size={18} /></button>
          <button className="icon small" onClick={newLine} aria-label={$t("A capo")}><CornerDownLeft size={18} /></button>
          <Slider noInput label={$t("Ingrandimento")} value={m.w} min={80} max={600} step={1} onChange={(w) => setMag({ w })} />
          <button className="icon small" onClick={() => setMag({ on: false })} aria-label={$t("Chiudi lente")}><X size={18} /></button>
        </div>
      </div>
    </>
  );
}
