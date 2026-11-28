import { Lasso, Bandage, Brush, Crosshair, Eraser, Feather, Highlighter, Paintbrush, Pen, Pencil, PenTool, type LucideProps } from 'lucide-react';
import type { Kind } from '../ink';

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
};

export function KindIcon({ kind, ...props }: { kind: Kind } & LucideProps) {
  const I = MAP[kind];
  return <I strokeWidth={1.75} {...props} />;
}
