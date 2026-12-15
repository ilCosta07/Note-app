import { useEffect, useRef } from 'react';
import { $t } from '../i18n';
import { Slider } from './Slider';

const toHsv = (hex: string) => {
  const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000', 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: max ? d / max : 0, v: max };
};
const toHex = (h: number, s: number, v: number) => {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
};

/** Any colour: a saturation/brightness square plus a hue bar. */
export default function ColorWheel({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const sq = useRef<HTMLCanvasElement>(null);
  const hsv = toHsv(value);
  const hue = useRef(hsv.h);
  if (hsv.s > 0.02 && hsv.v > 0.02) hue.current = hsv.h;

  useEffect(() => {
    const c = sq.current!, ctx = c.getContext('2d')!;
    const w = c.width, h = c.height;
    ctx.fillStyle = `hsl(${hue.current},100%,50%)`; ctx.fillRect(0, 0, w, h);
    const white = ctx.createLinearGradient(0, 0, w, 0); white.addColorStop(0, '#fff'); white.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = white; ctx.fillRect(0, 0, w, h);
    const black = ctx.createLinearGradient(0, 0, 0, h); black.addColorStop(0, 'rgba(0,0,0,0)'); black.addColorStop(1, '#000');
    ctx.fillStyle = black; ctx.fillRect(0, 0, w, h);
  }, [hue.current]);

  const pick = (e: React.PointerEvent) => {
    const r = sq.current!.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    onChange(toHex(hue.current, s, v));
  };
  return (
    <div className="cwheel">
      <div className="cw-square">
        <canvas ref={sq} width={240} height={150}
          onPointerDown={(e) => { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } pick(e); }}
          onPointerMove={(e) => e.buttons && pick(e)} />
        <span className="cw-dot" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: value }} />
      </div>
      <Slider className="cw-hue" noInput noSteps label={$t("Tonalità")} min={0} max={359} step={1} value={Math.round(hue.current)}
        onChange={(h) => { hue.current = h; onChange(toHex(hue.current, Math.max(hsv.s, 0.6), Math.max(hsv.v, 0.6))); }} />
    </div>
  );
}
