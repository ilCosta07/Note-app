import { useRef } from 'react';
import { RotateCw, X, Repeat } from 'lucide-react';
import { getRuler, protractorR, rulerLen, setRuler, setRulerQuiet, squareH, squareLeg, useRuler } from '../ruler';
import { $t } from '../i18n';

/**
 * On-screen measuring tools: ruler, set square and protractor.
 * Drag with a finger to move, use the round handle to rotate, draw along an edge with the pen.
 */
export default function Ruler() {
  const r = useRuler();
  const drag = useRef<{ mode: 'move' | 'rot'; sx: number; sy: number; x: number; y: number; a: number; el: HTMLElement | null; l: number; t: number; raf: number; last?: [number, number] } | null>(null);
  if (!r.on) return null;
  const deg = (r.a * 180) / Math.PI;
  const mm = r.pxPerMm;
  // It moves from the first touch, with the finger or with the pen pressed on it (the pen draws along its
  // edges from outside); no need to lift and press again.
  const down = (mode: 'move' | 'rot') => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const el = (e.currentTarget as Element).closest<HTMLElement>('.ruler, .measure');
    drag.current = { mode, sx: e.clientX, sy: e.clientY, x: r.x, y: r.y, a: r.a, el, l: parseFloat(el?.style.left || '0'), t: parseFloat(el?.style.top || '0'), raf: 0 };
  };
  /** One position per frame, put on screen directly: the tool stays under the finger or the pen. */
  const apply = () => {
    const d = drag.current;
    if (!d?.last) return;
    d.raf = 0;
    const [cx, cy] = d.last;
    if (d.mode === 'move') {
      const dx = cx - d.sx, dy = cy - d.sy;
      setRulerQuiet({ x: d.x + dx, y: d.y + dy });
      if (d.el) { d.el.style.left = `${d.l + dx}px`; d.el.style.top = `${d.t + dy}px`; }
    } else {
      // Turn around the tool's corner (or the protractor's centre), keeping the grab offset.
      const g = getRuler();
      const a0 = Math.atan2(d.sy - g.y, d.sx - g.x);
      let a = d.a + Math.atan2(cy - g.y, cx - g.x) - a0;
      const s = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); // snaps every 15°
      if (Math.abs(a - s) < 0.04) a = s;
      setRuler({ a });
    }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    d.last = [e.clientX, e.clientY];
    if (!d.raf) d.raf = requestAnimationFrame(apply);
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.raf) cancelAnimationFrame(d.raf);
    if (e.type !== 'pointercancel') { d.last = [e.clientX, e.clientY]; apply(); }
    drag.current = null;
    setRuler({}); // the drawing catches up with the place reached
  };
  const angle = <span className="r-angle">{(((Math.round(deg) % 360) + 360) % 360)}°</span>;
  const rot = (style?: React.CSSProperties) => <button className="r-rot" style={style} onPointerDown={down('rot')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={$t("Ruota")}><RotateCw size={14} /></button>;
  const close = (style?: React.CSSProperties) => <button className="r-close" style={style} onPointerDown={(e) => e.stopPropagation()} onClick={() => setRuler({ on: false })} aria-label={$t("Chiudi")}><X size={14} /></button>;

  if (r.kind === 'ruler') {
    const ticks = [];
    const step = mm < 2 ? 5 : 1;
    const len = rulerLen();
    for (let i = 0; i * mm <= len; i += step) {
      const h = i % 10 === 0 ? 18 : i % 5 === 0 ? 12 : 7;
      ticks.push(<span key={i} className="r-tick" style={{ left: i * mm, height: h }}>{i % 10 === 0 && i > 0 ? <b>{i / 10}</b> : null}</span>);
    }
    return (
      <div className="ruler" style={{ left: r.x, top: r.y, width: len, transform: `rotate(${deg}deg)` }}
        onPointerDown={down('move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="r-ticks">{ticks}</div>
        {/* Controls under the start of the ruler: always reachable, even when it is longer than the screen. */}
        <span className="m-tools" style={{ left: 0, top: 64 }}>{angle}{rot({ position: 'static' })}{close({ position: 'static' })}</span>
      </div>
    );
  }

  if (r.kind === 'square45' || r.kind === 'square60') {
    const L = squareLeg(), H = squareH(r.kind);
    const ticks: React.ReactNode[] = [];
    const step = mm < 2 ? 5 : 1;
    for (let i = step; i * mm < L - 8; i += step) {
      const h = i % 10 === 0 ? 14 : i % 5 === 0 ? 9 : 5;
      ticks.push(<line key={'x' + i} x1={i * mm} y1={0} x2={i * mm} y2={h} />);
      if (i % 10 === 0) ticks.push(<text key={'tx' + i} x={i * mm} y={24} textAnchor="middle">{i / 10}</text>);
    }
    for (let i = step; i * mm < H - 8; i += step) {
      const h = i % 10 === 0 ? 14 : i % 5 === 0 ? 9 : 5;
      ticks.push(<line key={'y' + i} x1={0} y1={i * mm} x2={h} y2={i * mm} />);
      if (i % 10 === 0 && i > 10) ticks.push(<text key={'ty' + i} x={20} y={i * mm + 4}>{i / 10}</text>); // no second "1" next to the corner
    }
    const small = r.kind === 'square45' ? '45°' : '30°';
    return (
      <div className="measure" style={{ left: r.x, top: r.y, width: L, height: H, transform: `rotate(${deg}deg)` }}>
        <svg width={L} height={H} className="m-svg">
          <polygon points={`0,0 ${L},0 0,${H}`} className="m-body" onPointerDown={down('move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          <g className="m-ticks">{ticks}</g>
          {L >= 240 && <>
            <text x={L * (1 - 44 / H) - 30} y={40} className="m-label">{small}</text>
            <text x={30} y={H - 52} className="m-label">{r.kind === 'square45' ? '45°' : '60°'}</text>
            <text x={34} y={44} className="m-label">90°</text>
          </>}
        </svg>
        <span className="m-tools" style={{ left: 0, top: H + 10 }}>
          {angle}
          <button className="r-btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setRuler({ kind: r.kind === 'square45' ? 'square60' : 'square45' })} aria-label={$t("Cambia squadra")} title={r.kind === 'square45' ? $t("Passa alla squadra 30/60°") : $t("Passa alla squadra 45°")}><Repeat size={13} /></button>
          {rot({ position: 'static' })}{close({ position: 'static' })}
        </span>
      </div>
    );
  }

  // Protractor: the centre is (x, y); 0° on the right, 180° on the left.
  const R = protractorR();
  const ticks: React.ReactNode[] = [];
  for (let d = 0; d <= 180; d++) {
    const t = (d * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    const len = d % 10 === 0 ? 16 : d % 5 === 0 ? 10 : 5;
    ticks.push(<line key={d} x1={R + c * R} y1={R - s * R} x2={R + c * (R - len)} y2={R - s * (R - len)} />);
    if (d % (R >= 150 ? 10 : 30) === 0) ticks.push(<text key={'t' + d} x={R + c * (R - 28)} y={R - s * (R - 28) + 4} textAnchor="middle">{d}</text>);
    if (d % 30 === 0 && d > 0 && d < 180) ticks.push(<line key={'g' + d} className="m-guide" x1={R + c * 22} y1={R - s * 22} x2={R + c * (R - 40)} y2={R - s * (R - 40)} />);
  }
  return (
    <div className="measure" style={{ left: r.x - R, top: r.y - R, width: 2 * R, height: R, transformOrigin: `${R}px ${R}px`, transform: `rotate(${deg}deg)` }}>
      <svg width={2 * R} height={R + 1} className="m-svg">
        <path d={`M0,${R} A${R},${R} 0 0 1 ${2 * R},${R} Z`} className="m-body" onPointerDown={down('move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <g className="m-ticks">{ticks}</g>
        <line className="m-centre" x1={R - 8} y1={R} x2={R + 8} y2={R} /><line className="m-centre" x1={R} y1={R - 8} x2={R} y2={R} />
      </svg>
      <span className="m-tools" style={{ left: R - 50, top: R + 10 }}>{angle}{rot({ position: 'static' })}{close({ position: 'static' })}</span>
    </div>
  );
}
