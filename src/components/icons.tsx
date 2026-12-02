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
  // "Astuccio sobrio" (1.9.02): flat silhouettes, the same graphite body for every tool and the ink on the tip;
  // each tool is told apart by the shape of its tip and body.
  const B = 'var(--pen-body)', W = 'var(--pen-wood, #d6c9b0)', R = 'var(--pen-rubber, #e4dcd8)';
  const svg = (children: React.ReactNode) => (d === 'left' || d === 'right'
    ? <svg className="pen-art" width={60} height={24} viewBox="0 0 60 24" aria-hidden><g transform={d === 'left' ? 'translate(0 24) rotate(-90)' : 'translate(60 0) rotate(90)'}>{children}</g></svg>
    : <svg className="pen-art" width={24} height={60} viewBox="0 0 24 60" aria-hidden>{d === 'down' ? <g transform="translate(24 60) rotate(180)">{children}</g> : children}</svg>);
  switch (kind) {
    case 'pen': return svg(<><rect x={8} y={20} width={8} height={44} rx={4} fill={B} /><path d="M8.5 21 15.5 21 12 5Z" fill={c} /></>);
    case 'fountain': return svg(<><rect x={6} y={24} width={12} height={40} rx={3} fill={B} /><path d="M7.5 25C7.5 16 12 4 12 4s4.5 12 4.5 21Z" fill={c} /><path d="M12 11v11" fill="none" stroke={B} strokeWidth={1} /></>);
    case 'pencil': return svg(<><rect x={6} y={20} width={12} height={44} rx={0.5} fill={B} /><path d="M6 21 18 21 12 5Z" fill={W} /><path d="M10 10.4 14 10.4 12 5Z" fill={c} /></>);
    case 'marker': return svg(<><rect x={5} y={18} width={14} height={46} rx={4} fill={B} /><rect x={9.5} y={6} width={5} height={14} rx={2.5} fill={c} /></>);
    case 'calligraphy': return svg(<><rect x={7} y={22} width={10} height={42} rx={3} fill={B} /><path d="M7.5 23 16.5 23 17 8 7 12Z" fill={c} /></>);
    case 'brush': return svg(<><rect x={10} y={24} width={4} height={40} rx={2} fill={B} /><path d="M8 25C8 15 12 3 12 3s4 12 4 22Z" fill={c} /></>);
    case 'highlighter': return svg(<><rect x={4} y={18} width={16} height={46} rx={3} fill={B} /><path d="M7 19 17 19 17 6 7 11Z" fill={c} /></>);
    case 'tape': return svg(<><rect x={7} y={8} width={10} height={36} fill={c} opacity={0.8} /><circle cx={12} cy={45} r={10} fill={c} /><circle cx={12} cy={45} r={4} fill={B} /></>);
    case 'laser': return svg(<><rect x={8} y={16} width={8} height={48} rx={4} fill={B} /><circle cx={12} cy={8.5} r={3} fill="#e0463a" /></>);
    case 'eraser': return svg(<><rect x={5} y={8} width={14} height={19} rx={3} fill={R} /><rect x={5} y={25} width={14} height={39} rx={2} fill={B} /></>);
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
