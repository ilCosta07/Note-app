// Handwriting model and renderer, shared by the editor and the note previews.
import { useEffect, useState } from 'react';

/** All ink is stored in "page units": the page is always PAGE_W wide, whatever the screen,
 *  so strokes line up identically on phone, tablet and computer. */
export const PAGE_W = 800;

export type Tool = 'pen' | 'pencil' | 'highlighter' | 'eraser';
export type Paper = 'blank' | 'lines' | 'grid' | 'dots';

export interface Stroke {
  tool: 'pen' | 'pencil' | 'highlighter';
  /** 'ink' = default ink, black on light theme and white on dark theme. */
  color: string;
  size: number;
  /** Flat list of x, y, pressure triples. */
  pts: number[];
}

export const INK_COLORS = ['ink', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa'];
export const HIGHLIGHT_COLORS = ['#ffeb3b', '#76ff03', '#40c4ff', '#ff80ab', '#ffab40'];
export const SIZES = { pen: [2, 4, 7], pencil: [2, 3, 5], highlighter: [14, 22, 32], eraser: [10, 24, 48] };

export const PAPERS: { id: Paper; label: string }[] = [
  { id: 'blank', label: 'Bianco' },
  { id: 'lines', label: 'Righe' },
  { id: 'grid', label: 'Quadretti' },
  { id: 'dots', label: 'Puntini' },
];

// ---- tool settings, shared by every ink area and remembered on this device ----
export interface ToolState {
  tool: Tool;
  colors: Record<'pen' | 'pencil' | 'highlighter', string>;
  sizeIdx: Record<Tool, number>;
  fingerDraws: boolean;
}

const load = (): ToolState => {
  const def: ToolState = {
    tool: 'pen',
    colors: { pen: 'ink', pencil: 'ink', highlighter: '#ffeb3b' },
    sizeIdx: { pen: 1, pencil: 1, highlighter: 1, eraser: 1 },
    fingerDraws: true,
  };
  try { return { ...def, ...JSON.parse(localStorage.getItem('inkTools') || '{}') }; } catch { return def; }
};
let tools = load();
const subs = new Set<() => void>();
export const getTools = () => tools;
export function setTools(patch: Partial<ToolState>) {
  tools = { ...tools, ...patch };
  try { localStorage.setItem('inkTools', JSON.stringify(tools)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useTools() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return tools;
}

/** Once a stylus is used, the finger scrolls instead of drawing (palm rejection). */
export function notePenSeen() {
  if (tools.fingerDraws && !localStorage.getItem('penSeen')) {
    try { localStorage.setItem('penSeen', '1'); } catch { /* ignore */ }
    setTools({ fingerDraws: false });
  }
}

// ---- rendering ----
export function inkColor(c: string) {
  if (c !== 'ink') return c;
  return getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#000';
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.pts;
  const n = p.length / 3;
  if (!n) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = inkColor(s.color);

  if (n === 1) {
    ctx.globalAlpha = s.tool === 'highlighter' ? 0.35 : s.tool === 'pencil' ? 0.8 : 1;
    ctx.beginPath();
    ctx.arc(p[0], p[1], width(s, p[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (s.tool === 'pen') {
    // Variable width: one short curve per segment, width from pen pressure.
    let mx = p[0], my = p[1];
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const nx = i < n - 1 ? (x + p[i * 3 + 3]) / 2 : x;
      const ny = i < n - 1 ? (y + p[i * 3 + 4]) / 2 : y;
      ctx.lineWidth = width(s, (p[i * 3 - 1] + p[i * 3 + 2]) / 2);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(x, y, nx, ny);
      ctx.stroke();
      mx = nx; my = ny;
    }
  } else {
    // Pencil and highlighter: one translucent path, so overlaps don't get darker.
    ctx.globalAlpha = s.tool === 'highlighter' ? 0.35 : 0.8;
    ctx.lineWidth = s.tool === 'pencil' ? width(s, avgPressure(p)) : s.size;
    if (s.tool === 'highlighter') ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 1; i < n - 1; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      ctx.quadraticCurveTo(x, y, (x + p[i * 3 + 3]) / 2, (y + p[i * 3 + 4]) / 2);
    }
    ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
    ctx.stroke();
  }
  ctx.restore();
}

const width = (s: Stroke, pressure: number) =>
  s.tool === 'highlighter' ? s.size : s.size * (0.35 + 1.3 * pressure);
const avgPressure = (p: number[]) => { let t = 0; for (let i = 2; i < p.length; i += 3) t += p[i]; return t / (p.length / 3); };

export function drawAll(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  // Highlighter goes underneath, like a real marker under ink.
  for (const s of strokes) if (s.tool === 'highlighter') drawStroke(ctx, s);
  for (const s of strokes) if (s.tool !== 'highlighter') drawStroke(ctx, s);
}

// ---- eraser hit test ----
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export function strokeHit(s: Stroke, x: number, y: number, r: number) {
  const p = s.pts;
  const reach = r + s.size / 2;
  if (p.length === 3) return Math.hypot(x - p[0], y - p[1]) <= reach;
  for (let i = 0; i + 5 < p.length; i += 3) if (distToSeg(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]) <= reach) return true;
  return false;
}

/** CSS background for the paper, at the given scale (screen px per page unit). */
export function paperStyle(paper: Paper, scale: number): React.CSSProperties {
  const g = 32 * scale; // 32 page units between lines
  const line = 'var(--paper-line)';
  switch (paper) {
    case 'lines':
      return { backgroundImage: `linear-gradient(to bottom, transparent ${g - 1}px, ${line} ${g - 1}px)`, backgroundSize: `100% ${g}px` };
    case 'grid':
      return {
        backgroundImage: `linear-gradient(to bottom, transparent ${g - 1}px, ${line} ${g - 1}px), linear-gradient(to right, transparent ${g - 1}px, ${line} ${g - 1}px)`,
        backgroundSize: `${g}px ${g}px`,
      };
    case 'dots':
      return { backgroundImage: `radial-gradient(circle at 1.5px 1.5px, var(--paper-dot) 1.5px, transparent 2px)`, backgroundSize: `${g}px ${g}px` };
    default:
      return {};
  }
}
