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
  // "Astuccio sobrio" (1.9.02): the same graphite body for every tool, the ink only on the tip and a ring;
  // each tool is told apart by the shape of its tip and body.
  const B = 'var(--pen-body)', E = 'var(--pen-edge)', M = 'var(--pen-metal, #b9c1bd)', W = 'var(--pen-wood, #d6c9b0)', G = 'var(--pen-grip, #262c29)', R = 'var(--pen-rubber, #e4dcd8)';
  const body = (x: number, w: number, y: number, rx = 2.5) => <rect x={x} y={y} width={w} height={64 - y} rx={rx} fill={B} stroke={E} strokeWidth={0.8} />;
  const ring = (x: number, w: number, y: number, h = 3.5) => <rect x={x + 0.4} y={y} width={w - 0.8} height={h} fill={c} stroke="rgb(255 255 255 / 0.4)" strokeWidth={0.5} />;
  const svg = (children: React.ReactNode) => (d === 'left' || d === 'right'
    ? <svg className="pen-art" width={60} height={24} viewBox="0 0 60 24" aria-hidden><g transform={d === 'left' ? 'translate(0 24) rotate(-90)' : 'translate(60 0) rotate(90)'}>{children}</g></svg>
    : <svg className="pen-art" width={24} height={60} viewBox="0 0 24 60" aria-hidden>{d === 'down' ? <g transform="translate(24 60) rotate(180)">{children}</g> : children}</svg>);
  switch (kind) {
    // Ballpoint: slim, a cone with the ball, a clip on the side.
    case 'pen': return svg(<>{body(7, 10, 22)}{ring(7, 10, 26)}<path d="M8 22 16 22 12.8 7 11.2 7Z" fill={M} stroke={E} strokeWidth={0.6} /><circle cx={12} cy={6.2} r={1.4} fill={c} /><rect x={16.4} y={30} width={2.2} height={20} rx={1.1} fill={M} stroke={E} strokeWidth={0.5} /></>);
    // Fountain pen: wide body, dark grip, a big nib with slit and breather hole.
    case 'fountain': return svg(<>{body(5, 14, 27)}{ring(5, 14, 32)}<rect x={7} y={19} width={10} height={9} rx={1.5} fill={G} /><path d="M7.6 20C7.6 13 10 8 12 2.5 14 8 16.4 13 16.4 20Z" fill={M} stroke={E} strokeWidth={0.6} /><path d="M12 5v9" stroke={E} strokeWidth={0.7} /><circle cx={12} cy={14.5} r={1.3} fill={E} /><path d="M11 4.2h2L12 1.6Z" fill={c} /></>);
    case 'pencil': return svg(<>{body(6, 12, 20, 0.8)}<path d="M10 21v43M14 21v43" stroke="rgb(255 255 255 / 0.12)" />{ring(6, 12, 23, 2.5)}<path d="M6 20 18 20 12 4Z" fill={W} stroke={E} strokeWidth={0.6} /><path d="M10.3 8.5h3.4L12 4Z" fill={c} /><rect x={6} y={53} width={12} height={5} fill={M} /></>);
    case 'marker': return svg(<>{body(4.5, 15, 20, 5)}{ring(4.5, 15, 25, 4)}<path d="M7 20.5 17 20.5 15.5 13 8.5 13Z" fill={B} stroke={E} strokeWidth={0.6} /><rect x={10} y={4.5} width={4} height={9.5} rx={2} fill={c} /></>);
    case 'calligraphy': return svg(<>{body(6, 12, 25)}{ring(6, 12, 30)}<rect x={7.5} y={18} width={9} height={8} rx={1.5} fill={G} /><path d="M7.5 19 16.5 19 17 9 7 6Z" fill={M} stroke={E} strokeWidth={0.6} /><path d="M7 6 17 9" stroke={c} strokeWidth={2.6} strokeLinecap="round" /></>);
    case 'brush': return svg(<>{body(9, 6, 26, 3)}{ring(9, 6, 32, 3)}<rect x={8} y={17} width={8} height={10} rx={1} fill={M} stroke={E} strokeWidth={0.6} /><path d="M8.3 17.5C8 11 12 2 12 2s4 9 3.7 15.5Z" fill={c} /></>);
    case 'highlighter': return svg(<>{body(3.5, 17, 20, 3)}{ring(3.5, 17, 24, 4)}<path d="M5 20.5 19 20.5 18 13 6 13Z" fill={B} stroke={E} strokeWidth={0.6} /><path d="M8 13.5 16 13.5 16 5 8 9Z" fill={c} /></>);
    // A roll of tape with its strip pulled up, the end torn in a zig-zag.
    case 'tape': return svg(<><path d="M6.5 44 6.5 10 8.4 7 10.3 10 12.2 7 14.1 10 16 7 17.5 9.5 17.5 44Z" fill={c} opacity={0.88} />
      <circle cx={12} cy={47} r={10} fill={c} stroke={E} strokeWidth={0.8} /><circle cx={12} cy={47} r={6.5} fill="none" stroke="rgb(0 0 0 / 0.14)" /><circle cx={12} cy={47} r={4} fill={B} stroke={E} strokeWidth={0.8} /></>);
    case 'laser': return svg(<>{body(7.5, 9, 15, 4.5)}<rect x={7.5} y={10} width={9} height={7} rx={2.5} fill={M} stroke={E} strokeWidth={0.6} /><circle cx={12} cy={6} r={4} fill="#e0463a" opacity={0.22} /><circle cx={12} cy={6} r={1.8} fill="#e0463a" /><rect x={10} y={25} width={4} height={6} rx={1.2} fill="#e0463a" opacity={0.85} /></>);
    case 'eraser': return svg(<><rect x={4.5} y={8} width={15} height={24} rx={4} fill={R} stroke={E} strokeWidth={0.8} />{body(3.5, 17, 30, 2)}<path d="M3.5 38h17" stroke={E} strokeWidth={0.8} /></>);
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
