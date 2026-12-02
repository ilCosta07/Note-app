import { Shapes, Lasso, Bandage, Brush, Crosshair, Eraser, Feather, Highlighter, Paintbrush, Pen, Pencil, PenTool, type LucideProps } from 'lucide-react';
import type { Kind } from '../ink';
import { $t } from '../i18n';

const MAP: Record<Kind, React.ComponentType<LucideProps>> = {
  pen: Pen,
  fountain: PenTool,
  calligraphy: Feather,
  brush: Paintbrush,
  marker: Brush,
  pencil: Pencil,
  highlighter: Highlighter,
  tape: Bandage,
  laser: Crosshair,
  lasso: Lasso,
  eraser: Eraser,
  shapes: Shapes,
};

export function KindIcon({ kind, ...props }: { kind: Kind } & LucideProps) {
  const I = MAP[kind];
  return <I strokeWidth={1.75} {...props} />;
}

/**
 * A small drawing of the real tool for the pen case: each kind has its own shape,
 * the tip and the band show the ink colour, so pens are told apart at a glance.
 * Drawn pointing up (60 tall, 24 wide).
 */
export function PenArt({ kind, color, ink, left, dir }: { kind: Kind; color: string; /** What "automatic" ink looks like on the current sheet. */ ink?: string; /** Pointing left (vertical pen case). */ left?: boolean;
  /** Where the tip points: away from the screen edge the pen case sits on. */ dir?: 'up' | 'down' | 'left' | 'right' }) {
  const d = dir ?? (left ? 'left' : 'up');
  const c = color === 'ink' ? ink ?? 'var(--ink-auto, var(--text))' : color || 'var(--text)';
  // "Astuccio sobrio" (1.9.02): flat shapes with only the details that tell the tools apart, the same graphite
  // body for all, the ink on the tip and on a ring.
  const B = 'var(--pen-body)', M = 'var(--pen-metal, #b9c1bd)', W = 'var(--pen-wood, #d6c9b0)', G = 'var(--pen-grip, #262c29)', R = 'var(--pen-rubber, #e4dcd8)';
  const body = (x: number, w: number, y: number, rx = 2.5) => <rect x={x} y={y} width={w} height={64 - y} rx={rx} fill={B} />;
  const ring = (x: number, w: number, y: number, h = 3) => <rect x={x} y={y} width={w} height={h} fill={c} />;
  const svg = (children: React.ReactNode) => (d === 'left' || d === 'right'
    ? <svg className="pen-art" width={60} height={24} viewBox="0 0 60 24" aria-hidden><g transform={d === 'left' ? 'translate(0 24) rotate(-90)' : 'translate(60 0) rotate(90)'}>{children}</g></svg>
    : <svg className="pen-art" width={24} height={60} viewBox="0 0 24 60" aria-hidden>{d === 'down' ? <g transform="translate(24 60) rotate(180)">{children}</g> : children}</svg>);
  switch (kind) {
    case 'pen': return svg(<>{body(7, 10, 22, 3)}{ring(7, 10, 28)}<path d="M8 22.5 16 22.5 12.8 7 11.2 7Z" fill={M} stroke="var(--pen-edge)" strokeWidth={0.6} /><circle cx={12} cy={6.4} r={1.3} fill={c} /><rect x={16.4} y={31} width={2.2} height={18} rx={1.1} fill={M} /></>);
    case 'fountain': return svg(<>{body(5.5, 13, 25)}{ring(5.5, 13, 34)}<rect x={7} y={18} width={10} height={8} rx={1.5} fill={G} /><path d="M7.6 19C7.6 12.5 10 7.5 12 3 14 7.5 16.4 12.5 16.4 19Z" fill={M} /><path d="M12 6.5v8" stroke={B} strokeWidth={0.8} /><circle cx={12} cy={14.6} r={1.1} fill={B} /><path d="M11.1 4.6h1.8L12 2.2Z" fill={c} /></>);
    case 'pencil': return svg(<>{body(6, 12, 20, 0.6)}<path d="M10 21v43M14 21v43" stroke="rgb(255 255 255 / 0.1)" /><path d="M6 20.5 18 20.5 12 5Z" fill={W} /><path d="M10.2 10.2 13.8 10.2 12 5Z" fill={c} />{ring(6, 12, 23, 2.2)}<rect x={6} y={56} width={12} height={4} fill={M} /></>);
    case 'marker': return svg(<>{body(5, 14, 20, 4.5)}{ring(5, 14, 25, 3.5)}<path d="M7.5 20.5 16.5 20.5 15.3 13 8.7 13Z" fill={G} /><rect x={10} y={5} width={4} height={9} rx={2} fill={c} /></>);
    case 'calligraphy': return svg(<>{body(6.5, 11, 25)}{ring(6.5, 11, 31)}<rect x={7.5} y={18} width={9} height={8} rx={1.5} fill={G} /><path d="M8 19 16 19 16.6 9 7.4 6.5Z" fill={M} /><path d="M7.4 6.5 16.6 9" stroke={c} strokeWidth={2.4} strokeLinecap="round" /></>);
    // Brush: tapered handle, metal ferrule, a tuft narrower than the ferrule.
    case 'brush': return svg(<><path d="M9 27 15 27 14 64 10 64Z" fill={B} />{ring(9.2, 5.6, 33, 2.6)}<rect x={9} y={17} width={6} height={11} rx={1} fill={M} /><path d="M9.4 17.5C9.3 11 12 3.5 12 3.5s2.7 7.5 2.6 14Z" fill={c} /></>);
    case 'highlighter': return svg(<>{body(4, 16, 20, 3)}{ring(4, 16, 25, 3.5)}<path d="M6 20.5 18 20.5 17 13 7 13Z" fill={G} /><path d="M8.5 13.5 15.5 13.5 15.5 5.5 8.5 9Z" fill={c} /></>);
    // A roll of tape seen a little from above, its strip pulled up and torn.
    case 'tape': return svg(<><path d="M11 40 11 9 13.2 6.4 15.4 9 17.6 6.4 19.8 9 19.8 40Z" fill={c} opacity={0.85} /><ellipse cx={11} cy={50} rx={9} ry={3.6} fill={c} /><rect x={2} y={40} width={18} height={10} fill={c} />
      <ellipse cx={11} cy={40} rx={9} ry={3.6} fill={c} /><ellipse cx={11} cy={40} rx={9} ry={3.6} fill="rgb(255 255 255 / 0.25)" /><ellipse cx={11} cy={40} rx={4.2} ry={1.7} fill={B} /></>);
    case 'laser': return svg(<>{body(8, 8, 15, 4)}<rect x={8} y={11} width={8} height={6} rx={2} fill={M} /><circle cx={12} cy={7} r={3.6} fill="#e0463a" opacity={0.2} /><circle cx={12} cy={7} r={1.8} fill="#e0463a" /><rect x={10.3} y={25} width={3.4} height={5} rx={1} fill="#e0463a" opacity={0.8} /></>);
    case 'eraser': return svg(<><rect x={5} y={9} width={14} height={20} rx={3.5} fill={R} />{body(4.5, 15, 27, 2)}<rect x={4.5} y={33} width={15} height={1.2} fill="rgb(255 255 255 / 0.12)" /></>);
    case 'lasso': return <span className="pen-art icon-art"><Lasso size={22} strokeWidth={1.75} /></span>;
    case 'shapes': return <span className="pen-art icon-art" style={{ color: c }}><Shapes size={22} strokeWidth={1.75} /></span>;
  }
}

/** Size of the tool as a dot (bigger dot = thicker line), in the ink colour. */
export function SizeDot({ mm, color, eraser, px, ink }: { mm: number; color: string; eraser?: boolean; px?: number; ink?: string }) {
  const d = px ?? Math.max(3, Math.min(16, 3 + Math.log(mm / 0.1) / Math.log(200) * 13));
  const c = color === 'ink' || !color ? ink ?? 'var(--ink-auto, var(--text))' : color;
  return <span className="size-dot" style={{ width: d, height: d, ...(eraser ? { border: '1.5px solid var(--muted)' } : { background: c }) }} />;
}
