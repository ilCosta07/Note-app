// Handwriting model and renderer, shared by the editor and the note previews.
import { useEffect, useState } from 'react';

/** All ink is stored in "page units": the page is always PAGE_W wide, whatever the screen,
 *  so strokes line up identically on phone, tablet and computer. */
export const PAGE_W = 800;

export type Kind = 'pen' | 'fountain' | 'marker' | 'pencil' | 'highlighter' | 'tape' | 'eraser';
export type DrawKind = Exclude<Kind, 'eraser'>;
export type Paper = 'blank' | 'lines' | 'grid' | 'dots';

export interface Stroke {
  tool: DrawKind;
  /** 'ink' = default ink, black on light theme and white on dark theme. */
  color: string;
  /** Width in page units. */
  size: number;
  /** Whether pen pressure changes the width (missing = true, for older strokes). */
  pressure?: boolean;
  /** Flat list of x, y, pressure triples. */
  pts: number[];
}

export const KINDS: { id: Kind; icon: string; label: string }[] = [
  { id: 'pen', icon: '🖊', label: 'Penna a sfera' },
  { id: 'fountain', icon: '✒️', label: 'Stilografica' },
  { id: 'marker', icon: '🖍', label: 'Pennarello' },
  { id: 'pencil', icon: '✏️', label: 'Matita' },
  { id: 'highlighter', icon: '🟨', label: 'Evidenziatore' },
  { id: 'tape', icon: '🩹', label: 'Nastro (copri e scopri)' },
  { id: 'eraser', icon: '🧽', label: 'Gomma' },
];
export const kindInfo = (k: Kind) => KINDS.find((x) => x.id === k)!;

/** A4 width is 210 mm over PAGE_W units, so sizes can be shown in millimetres like real pens. */
export const MM_PER_UNIT = 210 / PAGE_W;
export const mmToUnits = (mm: number) => mm / MM_PER_UNIT;
export const fmtMm = (mm: number) => (mm < 1 ? mm.toFixed(2) : mm < 10 ? mm.toFixed(1) : mm.toFixed(0)).replace('.', ',') + ' mm';

// Colour table: each row is one hue, from light to dark.
export const PALETTE: string[][] = [
  ['#ffffff', '#d0d0d0', '#9e9e9e', '#616161', '#303030', '#000000'],
  ['#ffcdd2', '#ef9a9a', '#e57373', '#e53935', '#c62828', '#8e0000'],
  ['#ffe0b2', '#ffb74d', '#ff9800', '#f57c00', '#e65100', '#a33c00'],
  ['#fff9c4', '#fff176', '#ffeb3b', '#fbc02d', '#f9a825', '#c17900'],
  ['#dcedc8', '#aed581', '#8bc34a', '#43a047', '#2e7d32', '#1b5e20'],
  ['#b2ebf2', '#4dd0e1', '#00bcd4', '#0097a7', '#00838f', '#005662'],
  ['#bbdefb', '#64b5f6', '#2196f3', '#1e88e5', '#1565c0', '#0d47a1'],
  ['#e1bee7', '#ba68c8', '#9c27b0', '#7b1fa2', '#6a1b9a', '#4a148c'],
  ['#f8bbd0', '#f06292', '#e91e63', '#c2185b', '#ad1457', '#78002e'],
  ['#d7ccc8', '#a1887f', '#795548', '#5d4037', '#4e342e', '#3e2723'],
];

export const PAPERS: { id: Paper; label: string }[] = [
  { id: 'blank', label: 'Bianco' },
  { id: 'lines', label: 'Righe' },
  { id: 'grid', label: 'Quadretti' },
  { id: 'dots', label: 'Puntini' },
];

// ---- pen cases ("portapenne"), remembered on this device ----
export interface PenTool { id: string; kind: Kind; color: string; mm: number; pressure: boolean }
export type SPenAction = 'eraser' | 'undo' | 'previous' | 'none';
export const SPEN_ACTIONS: { id: SPenAction; label: string }[] = [
  { id: 'eraser', label: 'Gomma (tieni premuto)' },
  { id: 'undo', label: 'Annulla ultima operazione' },
  { id: 'previous', label: 'Torna allo strumento precedente' },
  { id: 'none', label: 'Nessuna azione' },
];
export interface PenCase { id: string; name: string; tools: PenTool[]; spen: SPenAction }

export interface ToolState {
  cases: PenCase[];
  caseId: string;
  toolId: string;
  prevToolId: string | null;
  recentColors: string[];
  fingerDraws: boolean;
}

const rid = () => Math.random().toString(36).slice(2, 10);
const t = (kind: Kind, color: string, mm: number, pressure = kind === 'pen' || kind === 'fountain' || kind === 'pencil'): PenTool => ({ id: rid(), kind, color, mm, pressure });

export function defaultCases(): PenCase[] {
  return [
    {
      id: rid(), name: 'Appunti', spen: 'eraser',
      tools: [t('pen', 'ink', 0.4), t('pen', 'ink', 0.25), t('pen', '#1e88e5', 0.4), t('pen', '#e53935', 0.4), t('pencil', '#616161', 0.5), t('highlighter', '#ffeb3b', 5), t('eraser', '', 4)],
    },
    {
      id: rid(), name: 'Presentazioni', spen: 'undo',
      tools: [t('marker', '#e53935', 1), t('marker', '#1e88e5', 1), t('highlighter', '#ffeb3b', 6), t('highlighter', '#8bc34a', 6), t('tape', '#f9a825', 5), t('eraser', '', 6)],
    },
  ];
}

const load = (): ToolState => {
  try {
    const s = JSON.parse(localStorage.getItem('penCases') || 'null') as ToolState | null;
    if (s?.cases?.length) return s;
  } catch { /* ignore */ }
  const cases = defaultCases();
  return { cases, caseId: cases[0].id, toolId: cases[0].tools[0].id, prevToolId: null, recentColors: [], fingerDraws: true };
};
let tools = load();
const subs = new Set<() => void>();
export const getTools = () => tools;
export function setTools(patch: Partial<ToolState>) {
  tools = { ...tools, ...patch };
  try { localStorage.setItem('penCases', JSON.stringify(tools)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useTools() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return tools;
}
export const currentCase = (s = tools) => s.cases.find((c) => c.id === s.caseId) ?? s.cases[0];
export const currentTool = (s = tools) => { const c = currentCase(s); return c.tools.find((x) => x.id === s.toolId) ?? c.tools[0]; };
export function selectTool(id: string) {
  if (id !== tools.toolId) setTools({ toolId: id, prevToolId: tools.toolId });
}
export function updateCase(c: PenCase) { setTools({ cases: tools.cases.map((x) => (x.id === c.id ? c : x)) }); }
export function updateTool(tool: PenTool) {
  const c = currentCase();
  updateCase({ ...c, tools: c.tools.map((x) => (x.id === tool.id ? tool : x)) });
}
export function addTool(kind: Kind = 'pen') {
  const c = currentCase();
  const nt = t(kind, kind === 'highlighter' ? '#ffeb3b' : 'ink', kind === 'highlighter' || kind === 'tape' ? 5 : kind === 'eraser' ? 4 : 0.4);
  updateCase({ ...c, tools: [...c.tools, nt] });
  selectTool(nt.id);
  return nt;
}
export function removeTool(id: string) {
  const c = currentCase();
  if (c.tools.length <= 1) return;
  const toolsLeft = c.tools.filter((x) => x.id !== id);
  updateCase({ ...c, tools: toolsLeft });
  if (tools.toolId === id) setTools({ toolId: toolsLeft[0].id });
}
export function rememberColor(c: string) {
  setTools({ recentColors: [c, ...tools.recentColors.filter((x) => x !== c)].slice(0, 12) });
}

/** Once a stylus is used, the finger scrolls instead of drawing (palm rejection). */
export function notePenSeen() {
  try {
    if (localStorage.getItem('penSeen')) return;
    localStorage.setItem('penSeen', '1');
  } catch { return; }
  setTools({ fingerDraws: false });
}

/** Tape strokes currently uncovered (only for this session; tape is covered again on reopen). */
export const revealedTapes = new WeakSet<Stroke>();

// ---- rendering ----
export function inkColor(c: string) {
  if (c !== 'ink') return c;
  return getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#000';
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.pts;
  const n = p.length / 3;
  if (!n) return;
  const usePressure = s.pressure !== false && (s.tool === 'pen' || s.tool === 'fountain' || s.tool === 'pencil');
  ctx.save();
  ctx.lineCap = s.tool === 'highlighter' || s.tool === 'tape' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = inkColor(s.color);
  ctx.globalAlpha = s.tool === 'highlighter' ? 0.35 : s.tool === 'pencil' ? 0.8 : 1;
  if (s.tool === 'tape' && revealedTapes.has(s)) ctx.globalAlpha = 0.18;

  if (n === 1) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], width(s, p[2], usePressure) / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (usePressure && s.tool !== 'pencil') {
    // Variable width: one short curve per segment, width from pen pressure.
    let mx = p[0], my = p[1];
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const nx = i < n - 1 ? (x + p[i * 3 + 3]) / 2 : x;
      const ny = i < n - 1 ? (y + p[i * 3 + 4]) / 2 : y;
      ctx.lineWidth = width(s, (p[i * 3 - 1] + p[i * 3 + 2]) / 2, true);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(x, y, nx, ny);
      ctx.stroke();
      mx = nx; my = ny;
    }
  } else {
    // One path, so translucent tools don't get darker where they overlap.
    ctx.lineWidth = width(s, avgPressure(p), usePressure);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 1; i < n - 1; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      ctx.quadraticCurveTo(x, y, (x + p[i * 3 + 3]) / 2, (y + p[i * 3 + 4]) / 2);
    }
    ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
    ctx.stroke();
    if (s.tool === 'tape' && revealedTapes.has(s)) {
      ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.stroke();
    }
  }
  ctx.restore();
}

function width(s: Stroke, pressure: number, usePressure: boolean) {
  if (!usePressure) return s.size;
  if (s.tool === 'fountain') return s.size * (0.25 + 1.5 * pressure);
  return s.size * (0.5 + pressure);
}
const avgPressure = (p: number[]) => { let t = 0; for (let i = 2; i < p.length; i += 3) t += p[i]; return t / (p.length / 3); };

export function drawAll(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  // Highlighter goes underneath, like a real marker under ink; tape goes on top.
  for (const s of strokes) if (s.tool === 'highlighter') drawStroke(ctx, s);
  for (const s of strokes) if (s.tool !== 'highlighter' && s.tool !== 'tape') drawStroke(ctx, s);
  for (const s of strokes) if (s.tool === 'tape') drawStroke(ctx, s);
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
