import { useRef } from 'react';
import { RotateCw, X } from 'lucide-react';
import { setRuler, useRuler } from '../ruler';

/** On-screen ruler: drag it to move, use the round handle to rotate. Draw along its top edge. */
export default function Ruler() {
  const r = useRuler();
  const drag = useRef<{ mode: 'move' | 'rot'; sx: number; sy: number; x: number; y: number; a: number } | null>(null);
  if (!r.on) return null;
  const deg = (r.a * 180) / Math.PI;
  const ticks = [];
  const mm = r.pxPerMm;
  const step = mm < 2 ? 5 : 1;
  for (let i = 0; i * mm <= r.len; i += step) {
    const h = i % 10 === 0 ? 18 : i % 5 === 0 ? 12 : 7;
    ticks.push(<span key={i} className="r-tick" style={{ left: i * mm, height: h }}>{i % 10 === 0 && i > 0 ? <b>{i / 10}</b> : null}</span>);
  }
  const down = (mode: 'move' | 'rot') => (e: React.PointerEvent) => {
    if (e.pointerType === 'pen' && mode === 'move') return; // the pen draws along the ruler
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, x: r.x, y: r.y, a: r.a };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'move') setRuler({ x: d.x + e.clientX - d.sx, y: d.y + e.clientY - d.sy });
    else {
      let a = Math.atan2(e.clientY - r.y, e.clientX - r.x);
      // Snap to every 15°.
      const s = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      if (Math.abs(a - s) < 0.04) a = s;
      setRuler({ a });
    }
  };
  return (
    <div className="ruler" style={{ left: r.x, top: r.y, width: r.len, transform: `rotate(${deg}deg)` }}
      onPointerDown={down('move')} onPointerMove={move} onPointerUp={() => { drag.current = null; }}>
      <div className="r-ticks">{ticks}</div>
      <span className="r-angle">{(((Math.round(deg) % 360) + 360) % 360)}°</span>
      <button className="r-rot" onPointerDown={down('rot')} onPointerMove={move} onPointerUp={() => { drag.current = null; }} aria-label="Ruota righello"><RotateCw size={14} /></button>
      <button className="r-close" onPointerDown={(e) => e.stopPropagation()} onClick={() => setRuler({ on: false })} aria-label="Chiudi righello"><X size={14} /></button>
    </div>
  );
}
