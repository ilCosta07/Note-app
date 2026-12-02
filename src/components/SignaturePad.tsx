import { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { drawAll, type Stroke } from '../ink';
import { getSignature, normalizeSignature, setSignature, type Signature } from '../signature';
import { $t } from '../i18n';

const PAD_W = 600, PAD_H = 220;

/** Draw the signature once; it is then placed with one tap from the Firma tool. */
export function SignaturePad({ onDone }: { onDone?: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>(() => {
    const s = getSignature();
    if (!s) return [];
    // Show the saved one centred on the pad.
    const k = Math.min(1, (PAD_W - 20) / s.w, (PAD_H - 20) / s.h), dx = (PAD_W - s.w * k) / 2, dy = (PAD_H - s.h * k) / 2;
    return s.strokes.map((st) => ({ ...st, size: st.size * k, pts: st.pts.map((v, i) => (i % 3 === 0 ? v * k + dx : i % 3 === 1 ? v * k + dy : v)) }));
  });
  const [color, setColor] = useState(() => getSignature()?.strokes[0]?.color ?? '#1a237e');
  const cur = useRef<Stroke | null>(null);
  const paint = (list = strokes) => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    const ctx = c.getContext('2d')!;
    const k = (r.width / PAD_W) * dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawAll(ctx, cur.current ? [...list, cur.current] : list, '#1c1d21');
  };
  useEffect(() => paint(), [strokes]);
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * PAD_W, ((e.clientY - r.top) / r.height) * PAD_H]; };
  return (
    <div className="sig-pad">
      <canvas ref={cv} className="sig-canvas" style={{ aspectRatio: `${PAD_W} / ${PAD_H}` }}
        onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const [x, y] = pos(e); cur.current = { tool: 'fountain', color, size: 3, pressure: true, pts: [x, y, e.pressure || 0.5] }; paint(); }}
        onPointerMove={(e) => { if (!cur.current) return; for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) { const [x, y] = pos(ev as unknown as React.PointerEvent); cur.current.pts.push(x, y, ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5); } paint(); }}
        onPointerUp={() => { if (cur.current) { const s = cur.current; cur.current = null; setStrokes((l) => [...l, s]); } }} />
      <span className="sig-line" aria-hidden />
      <div className="row sig-actions">
        {['#1c1d21', '#1a237e', '#1565c0'].map((c) => (
          <button key={c} className={color === c ? 'sw on' : 'sw'} style={{ background: c }} aria-label={c === '#1c1d21' ? $t("Nero") : c === '#1a237e' ? $t("Blu scuro") : $t("Blu")}
            onClick={() => { setColor(c); setStrokes((l) => l.map((s) => ({ ...s, color: c }))); }} />
        ))}
        <span className="spacer" />
        <button className="btn" onClick={() => setStrokes([])}><Eraser size={15} /> {$t("Ricomincia")}</button>
        <button className="btn primary" disabled={!strokes.length} onClick={() => { setSignature(normalizeSignature(strokes) as Signature); onDone?.(); }}>{$t("Salva firma")}</button>
      </div>
    </div>
  );
}

/** A small picture of the saved signature. */
export function SignaturePreview({ sig, height = 56 }: { sig: Signature; height?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const k = height / sig.h;
    c.width = Math.round(sig.w * k * dpr); c.height = Math.round(height * dpr);
    c.style.width = `${sig.w * k}px`; c.style.height = `${height}px`;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    drawAll(ctx, sig.strokes, '#1c1d21');
  }, [sig, height]);
  return <canvas ref={cv} className="sig-preview" />;
}
