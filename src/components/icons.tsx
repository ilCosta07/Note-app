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
  const body = 'var(--pen-body)', edge = 'var(--pen-edge)', metal = '#b9bec7';
  const barrel = (fill = body, y = 20) => <rect x={5} y={y} width={14} height={60 - y + 4} rx={3} fill={fill} stroke={edge} strokeWidth={1} />;
  const band = (y = 26) => <rect x={5} y={y} width={14} height={5} fill={c} />;
  const svg = (children: React.ReactNode) => (d === 'left' || d === 'right'
    ? <svg className="pen-art" width={60} height={24} viewBox="0 0 60 24" aria-hidden><g transform={d === 'left' ? 'translate(0 24) rotate(-90)' : 'translate(60 0) rotate(90)'}>{children}</g></svg>
    : <svg className="pen-art" width={24} height={60} viewBox="0 0 24 60" aria-hidden>{d === 'down' ? <g transform="translate(24 60) rotate(180)">{children}</g> : children}</svg>);
  switch (kind) {
    case 'pen': return svg(<>{barrel()}{band()}<path d="M5.5 20 L18.5 20 L13.2 7 L10.8 7 Z" fill={body} stroke={edge} /><path d="M10.8 7 L13.2 7 L12 2 Z" fill={c} /></>);
    case 'fountain': return svg(<>{barrel()}{band(30)}<path d="M6 20 L18 20 L12 2 Z" fill={metal} stroke={edge} /><path d="M12 8 L12 18" stroke={edge} /><circle cx={12} cy={15} r={1.3} fill={edge} /><path d="M10.6 6 L13.4 6 L12 2 Z" fill={c} /></>);
    case 'calligraphy': return svg(<>{barrel()}{band(30)}<path d="M6 20 L18 20 L16 6 L8 8 Z" fill={metal} stroke={edge} /><path d="M8 8 L16 6" stroke={c} strokeWidth={3} strokeLinecap="round" /></>);
    case 'brush': return svg(<>{barrel(body, 26)}<rect x={6} y={18} width={12} height={9} fill={metal} stroke={edge} /><path d="M6.5 18 C6.5 10 12 2 12 2 C12 2 17.5 10 17.5 18 Z" fill={c} stroke={edge} strokeWidth={0.6} /></>);
    case 'marker': return svg(<>{barrel(body, 16)}{band(22)}<path d="M7 16 L17 16 L15.5 6 L8.5 6 Z" fill={body} stroke={edge} /><path d="M9 6 L15 6 L14 2.5 L10 2.5 Z" fill={c} /></>);
    case 'pencil': return svg(<>{barrel(c)}<path d="M5 20 L19 20 L12 4 Z" fill="#ecc994" stroke={edge} /><path d="M10.2 8.2 L13.8 8.2 L12 4 Z" fill="#555" /><rect x={5} y={54} width={14} height={6} fill="#e7a1a8" /></>);
    case 'highlighter': return svg(<>{barrel(`color-mix(in srgb, ${c} 55%, ${body})`, 18)}<path d="M5 18 L19 18 L19 9 L5 13 Z" fill={body} stroke={edge} /><path d="M7 12.5 L17 9.5 L17 5 L7 9 Z" fill={c} opacity={0.9} /></>);
    // A roll of tape with its strip pulled up, the end torn in a zig-zag.
    case 'tape': return svg(<><path d="M6 46 L6 8 L8 5 L10 8 L12 5 L14 8 L16 5 L18 8 L18 46 Z" fill={c} stroke={edge} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M6 16 L18 22 M6 26 L18 32 M6 36 L18 42" stroke="#fff" strokeOpacity={0.45} strokeWidth={2} />
      <circle cx={12} cy={48} r={10} fill={c} stroke={edge} strokeWidth={0.8} /><circle cx={12} cy={48} r={6.5} fill="none" stroke="#000" strokeOpacity={0.12} /><circle cx={12} cy={48} r={4} fill={body} stroke={edge} strokeWidth={0.8} /></>);
    case 'laser': return svg(<>{barrel('#3a3d44', 14)}<circle cx={12} cy={8} r={4.5} fill="#ff2b2b" opacity={0.35} /><circle cx={12} cy={8} r={2.2} fill="#ff2b2b" /><rect x={9} y={24} width={6} height={4} rx={1} fill="#ff2b2b" /></>);
    case 'eraser': return svg(<><rect x={4} y={8} width={16} height={26} rx={4} fill="#f4a7b4" stroke={edge} /><rect x={3.5} y={30} width={17} height={30} rx={2} fill={body} stroke={edge} /><path d="M3.5 38 H20.5" stroke={edge} /></>);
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
