// Handwriting model and renderer, shared by the editor and the note previews.
import { useEffect, useState } from 'react';
import { markPrefsChanged } from './prefs';
import { $t, decSep } from './i18n';
import { play } from './recorder';

/** All ink is stored in "page units": the page is always PAGE_W wide, whatever the screen,
 *  so strokes line up identically on phone, tablet and computer. */
export const PAGE_W = 800;

/** The highlighter's usual see-through look; its opacity setting goes from a tenth of this up to fully opaque. */
export const HL_ALPHA = 0.35;
export type Kind = 'pen' | 'fountain' | 'calligraphy' | 'brush' | 'marker' | 'pencil' | 'highlighter' | 'tape' | 'laser' | 'lasso' | 'eraser' | 'shapes';
export type DrawKind = Exclude<Kind, 'eraser' | 'laser' | 'lasso' | 'shapes'>;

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
  /** Layer id (missing = the first layer). */
  layer?: string;
  /** For recognised shapes: the geometry, so corners and angles can be edited later. */
  shape?: import('./geometry').Shape;
  /** Strokes of one drawing (e.g. cartesian axes): erased and selected together. */
  group?: string;
  /** Graphs from the Shapes tool (axes, parabola, wave, function): how they were made, so a tap can change them. */
  graph?: import('./shapes').GraphSpec;
  /** 0–1, missing = the tool's normal look. */
  opacity?: number;
  /** Highlighter and tape tip: 'flat' (chisel, straight ends, the default) or 'round'. */
  cap?: 'flat' | 'round';
  /** Tape: a small decoration repeated over it. */
  pattern?: TapePattern;
  /** Shapes: filled with a light tint of the colour (true) or solid ('solid', e.g. arrow heads). Closed shapes only. */
  fill?: boolean | 'solid';
  /** A filled shape without its outline (false); missing = outline drawn. */
  outline?: false;
  /** Line type: short dashes (true), long dashes, dots, dash-dot. Missing = continuous. */
  dash?: LineType;
  /** Exact dash and gap lengths (page units), e.g. from a row of hand-drawn dashes tidied up. */
  dashPat?: number[];
  /** Written while recording: which recording, and when (ms from its start). */
  rec?: string;
  t?: number;
}
export type LineType = boolean | 'long' | 'dot' | 'dashdot';
export type TapePattern = 'stripes' | 'dots' | 'grid' | 'zigzag' | 'hearts' | 'stars' | 'waves';
export const TAPE_PATTERNS: { id: TapePattern | 'none'; label: string }[] = [
  { id: 'none', label: $t("Tinta unita") }, { id: 'stripes', label: $t("Righe") }, { id: 'dots', label: $t("Pois") }, { id: 'grid', label: $t("Quadretti") },
  { id: 'zigzag', label: $t("Zig-zag") }, { id: 'waves', label: $t("Onde") }, { id: 'hearts', label: $t("Cuori") }, { id: 'stars', label: $t("Stelle") },
];
/** Dash pattern for a line of width w. */
export function dashPattern(s: Pick<Stroke, 'dash' | 'dashPat'>, w: number): number[] | null {
  if (s.dashPat) return s.dashPat;
  if (!s.dash) return null;
  const u = Math.max(w, 1);
  if (s.dash === 'dot') return [0.001, u * 2.2];
  if (s.dash === 'long') return [u * 9, u * 3.5];
  if (s.dash === 'dashdot') return [u * 7, u * 2.8, 0.001, u * 2.8];
  return [Math.max(u * 3, 3), Math.max(u * 2.1, 2.2)];
}

export interface Layer {
  id: string; name: string; visible: boolean; opacity: number;
  /** Set when the layer exists only on one page; missing = on every page of the note. */
  pageId?: string;
}
/** Layers that apply to a given page. */
export const layersFor = (layers: Layer[], pageId: string) => layers.filter((l) => !l.pageId || l.pageId === pageId);
export const BASE_LAYER = 'base';
export const defaultLayers = (): Layer[] => [{ id: BASE_LAYER, name: $t("Livello 1"), visible: true, opacity: 1 }];
export const strokeLayer = (s: Stroke) => s.layer ?? BASE_LAYER;

export const KINDS: { id: Kind; label: string }[] = [
  { id: 'pen', label: $t("Penna a sfera") },
  { id: 'fountain', label: $t("Stilografica") },
  { id: 'calligraphy', label: $t("Calligrafica") },
  { id: 'brush', label: $t("Pennello") },
  { id: 'marker', label: $t("Pennarello") },
  { id: 'pencil', label: $t("Matita") },
  { id: 'highlighter', label: $t("Evidenziatore") },
  { id: 'tape', label: $t("Nastro (copri e scopri)") },
  { id: 'laser', label: $t("Puntatore laser") },
  { id: 'lasso', label: $t("Lazo (seleziona)") },
  { id: 'eraser', label: $t("Gomma") },
  { id: 'shapes', label: $t("Forme") },
];
export const kindInfo = (k: Kind) => KINDS.find((x) => x.id === k)!;

/** A4 width is 210 mm over PAGE_W units, so sizes can be shown in millimetres like real pens. */
export const MM_PER_UNIT = 210 / PAGE_W;
export const mmToUnits = (mm: number) => mm / MM_PER_UNIT;
export const fmtMm = (mm: number) => (mm < 1 ? mm.toFixed(2) : mm < 10 ? mm.toFixed(1) : mm.toFixed(0)).replace('.', decSep()) + ' mm';

// Colour table: each row is one hue, from light to dark.
export const PALETTE: string[][] = [
  ['#ffffff', '#d0d0d0', '#9e9e9e', '#616161', '#303030', '#000000'],
  // 1.9.02: inchiostri sobri (quelli del portapenne nuovo).
  ['#1f2522', '#2a4a7f', '#9b3b33', '#2b7a68', '#5e4f7a', '#8a6a3c'],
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

// ---- pen cases ("portapenne"), remembered on this device ----
export type EraseMode = 'stroke' | 'area';
export type SizeMode = 'paper' | 'screen';
export interface PenTool {
  id: string; kind: Kind; color: string; pressure: boolean; eraseMode?: EraseMode;
  /** 'paper': size in mm on the sheet, grows with zoom. 'screen': size in screen pixels, the same at every zoom. */
  sizeMode?: SizeMode;
  mm: number;
  px?: number;
  /** Tilting the pen makes the line wider, like shading with a pencil. */
  tilt?: boolean;
  /** 0.1–1: lighter, see-through ink. */
  opacity?: number;
  /** Highlighter and tape tip: straight (chisel) or rounded ends. */
  cap?: 'flat' | 'round';
  /** Tape: decoration repeated over it. */
  pattern?: TapePattern;
  /** Shapes tool: which shape, filled or not, line type, arrow heads. */
  shape?: import('./shapes').ShapeId;
  /** Filling of closed shapes: light (true) or solid. */
  fill?: boolean | 'solid';
  /** Line type, for shapes and for every pen. */
  dash?: LineType;
  head?: 'open' | 'filled';
  /** Arrow heads: size (1 = normal). */
  headK?: number;
  /** Cartesian axes: how many quadrants. */
  quad?: 1 | 2 | 4;
  /** Cartesian axes: with small ticks along them (default) or plain. */
  ticks?: boolean;
  /** Sine wave: how many waves. */
  waves?: number;
  /** Graph of a function: the formula, the x range, with or without axes. */
  fn?: string;
  fnRange?: 'pi2' | 'pi' | 'five' | 'ten';
  fnAxes?: boolean;
}

let tiltSeen = (() => { try { return localStorage.getItem('tiltSeen') === '1'; } catch { return false; } })();
export const tiltSupported = () => tiltSeen;
/** 0 (pen upright) … 1 (pen almost flat), or 0 if the device does not report it. */
export function tiltAmount(e: PointerEvent) {
  const alt = (e as PointerEvent & { altitudeAngle?: number }).altitudeAngle;
  let t = 0;
  if (typeof alt === 'number' && alt < Math.PI / 2 - 0.01) t = 1 - alt / (Math.PI / 2);
  else if (e.tiltX || e.tiltY) t = Math.min(1, Math.hypot(e.tiltX, e.tiltY) / 70);
  if (t > 0 && !tiltSeen) { tiltSeen = true; try { localStorage.setItem('tiltSeen', '1'); } catch { /* ignore */ } }
  return t;
}
/** Width of a tool in page units at the given zoom scale (screen px per page unit). */
export const toolUnits = (t: PenTool, scale: number) => (t.sizeMode === 'screen' ? (t.px ?? 3) / scale : mmToUnits(t.mm));
export const fmtPx = (px: number) => (px < 10 ? px.toFixed(1) : px.toFixed(0)).replace('.', decSep()) + ' px';
export const fmtSize = (t: PenTool) => (t.sizeMode === 'screen' ? fmtPx(t.px ?? 3) : fmtMm(t.mm));
export type SPenAction = 'eraser' | 'lasso' | 'highlighter' | 'undo' | 'previous' | 'none';
export const SPEN_ACTIONS: { id: SPenAction; label: string }[] = [
  { id: 'eraser', label: $t("Passa alla gomma") },
  { id: 'lasso', label: $t("Passa al lazo") },
  { id: 'highlighter', label: $t("Passa all’evidenziatore") },
  { id: 'undo', label: $t("Annulla ultima operazione") },
  { id: 'previous', label: $t("Torna allo strumento precedente") },
  { id: 'none', label: $t("Nessuna azione") },
];
/** How the S Pen button switches tool (per device): only while held, or press once / press again. */
export type SPenMode = 'hold' | 'toggle';
export const getSPenMode = (): SPenMode => { try { return (localStorage.getItem('spenMode') as SPenMode) || 'hold'; } catch { return 'hold'; } };
export const setSPenMode = (m: SPenMode) => { try { localStorage.setItem('spenMode', m); } catch { /* ignore */ } };
export interface PenCase { id: string; name: string; tools: PenTool[]; spen: SPenAction }

export interface ToolState {
  cases: PenCase[];
  caseId: string;
  toolId: string;
  prevToolId: string | null;
  recentColors: string[];
  fingerDraws: boolean;
  /** Stroke stabilisation, 0 (off) to 10 (strong). */
  stabilize?: number;
  /** Eraser, lasso and Shapes: one each for all pen cases, picked from the tool bar. */
  shared?: PenTool[];
  /** A tool picked "al volo" from the tool bar, used without adding it to the pen case. */
  extra?: PenTool | null;
}

const rid = () => Math.random().toString(36).slice(2, 10);
const t = (kind: Kind, color: string, mm: number, pressure = kind === 'pen' || kind === 'fountain' || kind === 'pencil'): PenTool => ({ id: rid(), kind, color, mm, pressure });

export function defaultCases(): PenCase[] {
  return [
    {
      id: rid(), name: $t("Appunti"), spen: 'eraser',
      tools: [t('pen', 'ink', 0.4), t('pen', 'ink', 0.25), t('pen', '#2a4a7f', 0.4), t('pen', '#9b3b33', 0.4), t('pencil', '#616161', 0.5), t('highlighter', '#f2d35b', 5)],
    },
    {
      id: rid(), name: $t("Presentazioni"), spen: 'undo',
      tools: [t('marker', '#e53935', 1), t('marker', '#1e88e5', 1), t('highlighter', '#ffeb3b', 6), t('highlighter', '#8bc34a', 6), t('tape', '#f9a825', 5)],
    },
  ];
}

/** Kinds shared by all pen cases (in the tool bar, not in the pen case). */
export const SHARED_KINDS: Kind[] = ['eraser', 'lasso', 'shapes'];
export const sharedDefaults = (): PenTool[] => [{ ...t('eraser', '', 5), eraseMode: 'area' }, t('lasso', '', 1), { ...t('shapes', 'ink', 0.4), shape: 'rect' }];

/** Pen cases prepared at first launch for what the person will mostly do (the first one is selected). */
export type Use = 'notes' | 'pdf' | 'draw';
export function starterCases(uses: Use[]): PenCase[] {
  const [notes, pdf] = defaultCases();
  const draw: PenCase = {
    id: rid(), name: $t("Disegno"), spen: 'eraser',
    tools: [t('pencil', '#424242', 0.5), t('fountain', 'ink', 0.6), t('brush', '#1e88e5', 3), t('calligraphy', 'ink', 1.5), t('marker', '#e53935', 1.5), t('marker', '#43a047', 1.5)],
  };
  const map: Record<Use, PenCase> = { notes, pdf, draw };
  return uses.map((u) => map[u]);
}

const load = (): ToolState => {
  try {
    const s = JSON.parse(localStorage.getItem('penCases') || 'null') as ToolState | null;
    if (s?.cases?.length) return migrateShared(s);
  } catch { /* ignore */ }
  const cases = defaultCases();
  return { cases, caseId: cases[0].id, toolId: cases[0].tools[0].id, prevToolId: null, recentColors: [], fingerDraws: true, shared: sharedDefaults(), extra: null };
};
/**
 * 1.7: eraser, lasso and Shapes leave the pen cases and become one each, in the tool bar.
 * Their settings are taken from the first pen case that had them; the selected tool stays selected.
 */
export function migrateShared(s: ToolState): ToolState {
  if (s.shared?.length === SHARED_KINDS.length && !s.cases.some((c) => c.tools.some((x) => SHARED_KINDS.includes(x.kind)))) return s;
  const shared: PenTool[] = [...(s.shared ?? [])];
  for (const k of SHARED_KINDS) {
    if (shared.some((x) => x.kind === k)) continue;
    const found = s.cases.flatMap((c) => c.tools).find((x) => x.kind === k);
    shared.push(found ?? sharedDefaults().find((x) => x.kind === k)!);
  }
  let toolId = s.toolId;
  const sel = s.cases.flatMap((c) => c.tools).find((x) => x.id === s.toolId);
  if (sel && SHARED_KINDS.includes(sel.kind)) toolId = shared.find((x) => x.kind === sel.kind)!.id;
  const cases = s.cases.map((c) => {
    const left = c.tools.filter((x) => !SHARED_KINDS.includes(x.kind));
    return { ...c, tools: left.length ? left : [t('pen', 'ink', 0.4)] };
  });
  return { ...s, cases, shared, toolId, extra: s.extra ?? null };
}
let tools = load();
// Keep what load() put right (e.g. eraser, lasso and Shapes moved out of the pen cases).
try { localStorage.setItem('penCases', JSON.stringify(tools)); } catch { /* ignore */ }
const subs = new Set<() => void>();
export const getTools = () => tools;
export function setTools(patch: Partial<ToolState>, fromSync = false) {
  tools = { ...tools, ...patch };
  // Pen cases and recent colours follow the account; the selected tool stays per device.
  if (!fromSync && (patch.cases || patch.recentColors || patch.shared)) markPrefsChanged();
  try { localStorage.setItem('penCases', JSON.stringify(tools)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
/** Called after every change of the tools (pen picked, options changed…). */
export const onTools = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useTools() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return tools;
}
export const currentCase = (s = tools) => s.cases.find((c) => c.id === s.caseId) ?? s.cases[0];
/** Every tool that can be selected now: the pen case's, the shared ones, the one picked "al volo". */
export const allTools = (s = tools) => [...currentCase(s).tools, ...(s.shared ?? []), ...(s.extra ? [s.extra] : [])];
export const hasTool = (id: string | null | undefined, s = tools) => !!id && allTools(s).some((x) => x.id === id);
/** The tool of a kind: from the pen case first, then the shared ones. */
export const toolOfKind = (k: Kind, s = tools) => allTools(s).find((x) => x.kind === k);
export const currentTool = (s = tools) => allTools(s).find((x) => x.id === s.toolId) ?? currentCase(s).tools[0];
export const isShared = (id: string, s = tools) => !!s.shared?.some((x) => x.id === id);
export function selectTool(id: string) {
  if (id !== tools.toolId) setTools({ toolId: id, prevToolId: tools.toolId });
}
export function updateCase(c: PenCase) { setTools({ cases: tools.cases.map((x) => (x.id === c.id ? c : x)) }); }
export function updateTool(tool: PenTool) {
  if (tools.shared?.some((x) => x.id === tool.id)) { setTools({ shared: tools.shared.map((x) => (x.id === tool.id ? tool : x)) }); return; }
  if (tools.extra?.id === tool.id) { setTools({ extra: tool }); return; }
  const c = currentCase();
  updateCase({ ...c, tools: c.tools.map((x) => (x.id === tool.id ? tool : x)) });
}
/** A tool for this moment only: it is not added to the pen case (it can be added later). */
export function pickExtra(kind: Kind) {
  const nt = t(kind, kind === 'highlighter' ? '#ffeb3b' : kind === 'tape' ? '#f9a825' : 'ink', kind === 'highlighter' || kind === 'tape' ? 5 : kind === 'marker' ? 1 : kind === 'brush' ? 3 : 0.4);
  setTools({ extra: nt, toolId: nt.id, prevToolId: tools.toolId });
  return nt;
}
/** The tool picked "al volo" goes into the pen case. */
export function keepExtra() {
  const x = tools.extra;
  if (!x) return;
  const c = currentCase();
  setTools({ cases: tools.cases.map((y) => (y.id === c.id ? { ...c, tools: [...c.tools, x] } : y)), extra: null });
}
export function addTool(kind: Kind = 'pen') {
  const c = currentCase();
  const nt = t(kind, kind === 'highlighter' ? '#ffeb3b' : 'ink', kind === 'highlighter' || kind === 'tape' ? 5 : kind === 'eraser' ? 5 : 0.4);
  if (kind === 'eraser') nt.eraseMode = 'area';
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
    if (localStorage.getItem('fingerChosen')) return; // the user already chose
  } catch { return; }
  setTools({ fingerDraws: false });
}

/**
 * Tape strokes currently uncovered (only for this session; tape is covered again when the app reopens). Kept by
 * where the tape is and its colour, not by the stroke object: the page's strokes are often rebuilt (moving,
 * straightening, scrolling far and back) and an open tape must not close by itself.
 */
const tapeKey = (s: Stroke) => `${s.pts[0]},${s.pts[1]},${s.pts[s.pts.length - 3]},${s.pts[s.pts.length - 2]},${s.pts.length},${s.color}`;
const openTapes = new Set<string>();
export const revealedTapes = {
  has: (s: Stroke) => openTapes.has(tapeKey(s)),
  add: (s: Stroke) => { openTapes.add(tapeKey(s)); },
  delete: (s: Stroke) => openTapes.delete(tapeKey(s)),
};

/** A tile with the tape's colour and its decoration, repeated along the tape (cached). */
const tileCache = new Map<string, CanvasPattern | null>();
function tapePattern(ctx: CanvasRenderingContext2D, color: string, pat: TapePattern, size: number): CanvasPattern | null {
  const u = Math.max(4, Math.round(size * 0.5 * 2) / 2);
  const key = `${color}|${pat}|${u}`;
  if (tileCache.has(key)) return tileCache.get(key)!;
  const c = document.createElement('canvas');
  const k = 4; // drawn at 4× so it stays sharp when zoomed in
  c.width = c.height = u * k;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(k, k);
  g.fillStyle = color; g.fillRect(0, 0, u, u);
  g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = u * 0.12; g.lineCap = 'round'; g.lineJoin = 'round';
  const h = u / 2;
  g.beginPath();
  if (pat === 'stripes') { g.moveTo(-1, u * 0.25 + 1); g.lineTo(u * 0.25 + 1, -1); g.moveTo(-1, u + 1); g.lineTo(u + 1, -1); g.moveTo(u * 0.75 - 1, u + 1); g.lineTo(u + 1, u * 0.75 - 1); g.lineWidth = u * 0.16; g.stroke(); }
  else if (pat === 'dots') { g.arc(h, h, u * 0.16, 0, Math.PI * 2); g.fill(); }
  else if (pat === 'grid') { g.lineWidth = u * 0.07; g.moveTo(h, 0); g.lineTo(h, u); g.moveTo(0, h); g.lineTo(u, h); g.stroke(); }
  else if (pat === 'zigzag') { g.moveTo(0, h * 1.25); g.lineTo(h, h * 0.75); g.lineTo(u, h * 1.25); g.stroke(); }
  else if (pat === 'waves') { g.moveTo(0, h); g.quadraticCurveTo(u * 0.25, h * 0.55, h, h); g.quadraticCurveTo(u * 0.75, h * 1.45, u, h); g.stroke(); }
  else if (pat === 'hearts') { const r = u * 0.12; g.moveTo(h, h + r * 2); g.bezierCurveTo(h - r * 3, h, h - r * 1.6, h - r * 2.2, h, h - r * 0.8); g.bezierCurveTo(h + r * 1.6, h - r * 2.2, h + r * 3, h, h, h + r * 2); g.fill(); }
  else if (pat === 'stars') { const R = u * 0.26, r = R * 0.45; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r : R; const x = h + q * Math.cos(a), y = h + q * Math.sin(a); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.fill(); }
  const p = ctx.createPattern(c, 'repeat');
  p?.setTransform(new DOMMatrix().scale(1 / k));
  tileCache.set(key, p);
  return p;
}

// ---- rendering ----
/** Colour used for 'ink' (automatic) strokes on the sheet being drawn. */
let autoInkColor = '#1c1d21';
export function inkColor(c: string) {
  return c === 'ink' ? autoInkColor : c;
}

let layerAlpha = 1;
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, auto?: string) {
  if (auto) autoInkColor = auto;
  const p = s.pts;
  const n = p.length / 3;
  if (!n) return;
  const usePressure = s.pressure !== false && PRESSURE_KINDS.has(s.tool);
  ctx.save();
  ctx.lineCap = (s.tool === 'tape' || s.tool === 'highlighter') && s.cap !== 'round' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = inkColor(s.color);
  ctx.globalAlpha = Math.min(1, (s.tool === 'highlighter' ? HL_ALPHA : 1) * (s.opacity ?? 1)) * layerAlpha;
  // Replaying a recording: what was not written yet at this moment stays faded.
  if (play.replay && play.rec && s.rec === play.rec && (s.t ?? 0) > play.t) ctx.globalAlpha *= 0.12;
  // Pencil: graphite grain instead of flat ink, darker where you press harder.
  if (s.tool === 'pencil') {
    ctx.strokeStyle = ctx.fillStyle = graphite(inkColor(s.color));
    ctx.globalAlpha *= usePressure ? 0.5 + 0.5 * Math.min(1, avgPressure(p) * 1.4) : 0.85;
  }
  const tapeOpen = s.tool === 'tape' && revealedTapes.has(s);
  if (tapeOpen) ctx.globalAlpha = 0.18 * layerAlpha;
  else if (s.tool === 'tape' && s.pattern) { const tp = tapePattern(ctx, inkColor(s.color), s.pattern, s.size); if (tp) ctx.strokeStyle = ctx.fillStyle = tp; }

  if (n === 1) {
    ctx.beginPath();
    // A dot is always visible, even tapped lightly (little pressure).
    ctx.arc(p[0], p[1], Math.max(width(s, p[2], usePressure), s.size * 0.8) / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (((usePressure && s.tool !== 'pencil') || s.tool === 'calligraphy') && !s.dash && !s.dashPat) {
    // Without a pressure-sensitive pen (finger, mouse) the fountain pen and the brush follow the speed instead:
    // a quick line is thinner, a slow one fuller, and both taper at the ends like real ink.
    const pr = effectivePressure(s);
    // Variable width: one short curve per segment, width from pen pressure (and, for the calligraphy nib, direction).
    // Pieces with (almost) the same width are joined in one path: far fewer drawing calls,
    // which keeps zooming and scrolling smooth on pages full of writing.
    let mx = p[0], my = p[1];
    let curW = -1;
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const nx = i < n - 1 ? (x + p[i * 3 + 3]) / 2 : x;
      const ny = i < n - 1 ? (y + p[i * 3 + 4]) / 2 : y;
      const w = width(s, (pr[i - 1] + pr[i]) / 2, usePressure) * nib(s, p[i * 3 - 3], p[i * 3 - 2], x, y);
      if (curW < 0 || Math.abs(w - curW) > Math.max(0.04, curW * 0.06)) {
        if (curW >= 0) ctx.stroke();
        curW = w;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(mx, my);
      }
      ctx.quadraticCurveTo(x, y, nx, ny);
      mx = nx; my = ny;
    }
    if (curW >= 0) ctx.stroke();
  } else {
    // One path, so translucent tools don't get darker where they overlap.
    ctx.lineWidth = width(s, avgPressure(p), usePressure);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    // Recognised shapes keep sharp corners: straight segments, no smoothing.
    if (s.shape && s.shape.kind !== 'ellipse') for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
    else for (let i = 1; i < n - 1; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      ctx.quadraticCurveTo(x, y, (x + p[i * 3 + 3]) / 2, (y + p[i * 3 + 4]) / 2);
    }
    ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
    if (s.shape?.kind === 'polygon') ctx.lineJoin = 'miter';
    if (s.fill && (s.shape?.kind === 'polygon' || s.shape?.kind === 'ellipse')) {
      const a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * (s.fill === 'solid' ? 1 : 0.22); ctx.fill(); ctx.globalAlpha = a0;
      // Only the filling: the outline is left out.
      if (s.outline === false) { ctx.restore(); return; }
    }
    // Dashed lines are one path, so the dashes keep their rhythm along the whole stroke.
    const pat = dashPattern(s, ctx.lineWidth);
    if (pat) { ctx.setLineDash(pat); if (s.dash === 'dot' || s.dash === 'dashdot') ctx.lineCap = 'round'; }
    if (s.tool === 'marker') {
      // Felt tip: the ink bleeds a little into the paper, so the edge is soft.
      const w0 = ctx.lineWidth, a0 = ctx.globalAlpha;
      ctx.lineWidth = w0 * 1.18; ctx.globalAlpha = a0 * 0.35; ctx.stroke();
      ctx.lineWidth = w0; ctx.globalAlpha = a0;
    }
    ctx.stroke();
  }
  ctx.restore();
}

export const PRESSURE_KINDS = new Set<string>(['pen', 'fountain', 'calligraphy', 'brush', 'pencil']);
export function width(s: Stroke, pressure: number, usePressure: boolean) {
  if (!usePressure) return s.size;
  if (s.tool === 'fountain') return s.size * (0.25 + 1.5 * pressure);
  if (s.tool === 'brush') return s.size * (0.12 + 2 * pressure * pressure);
  if (s.tool === 'pencil') return s.size * (0.8 + 0.4 * pressure);
  // Ballpoint: the ball rolls at almost the same width, pressure changes it only a little.
  if (s.tool === 'pen') return s.size * (0.75 + 0.5 * pressure);
  return s.size * (0.5 + pressure);
}

/** Pressure along the stroke: the pen's own, or for fountain pen and brush without one, made from speed and ends. */
// Keyed by stroke and length: the stroke being drawn grows, so its cached values must follow.
// Kept as 4-byte numbers: one value per point of every stroke on screen (a full page holds tens of thousands).
const pressCache = new WeakMap<Stroke, { n: number; r: Float32Array }>();
function effectivePressure(s: Stroke): Float32Array {
  const p = s.pts, n = p.length / 3;
  const c = pressCache.get(s);
  if (c && c.n === n) return c.r;
  const r = new Float32Array(n);
  let flat = true;
  for (let i = 0; i < n; i++) { r[i] = p[i * 3 + 2]; if (i && Math.abs(r[i] - r[0]) > 0.02) flat = false; }
  if (flat && n > 2 && (s.tool === 'fountain' || s.tool === 'brush')) {
    let v = 0.5;
    for (let i = 0; i < n; i++) {
      const d = i ? Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]) : 0;
      const target = Math.max(0.2, Math.min(0.85, 0.85 - d / (s.size * 8)));
      v = i ? v * 0.75 + target * 0.25 : target; // smoothed, no sudden jumps
      r[i] = v;
    }
    // Taper the first and last few points, as ink does when the nib lands and lifts.
    const t = Math.min(5, Math.floor(n / 3));
    for (let i = 0; i < t; i++) { const f = 0.45 + 0.55 * (i / t); r[i] *= f; r[n - 1 - i] *= f; }
  }
  pressCache.set(s, { n, r });
  return r;
}

/** A small repeating tile of graphite grain in the given colour (cached per colour). */
const grains = new Map<string, CanvasPattern | string>();
function graphite(color: string): CanvasPattern | string {
  let g = grains.get(color);
  if (g) return g;
  g = color;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const x = c.getContext('2d')!;
    x.fillStyle = color;
    x.globalAlpha = 0.55; x.fillRect(0, 0, 48, 48);
    // Deterministic speckles: the same grain every time the page is drawn.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) { x.globalAlpha = 0.25 + rnd() * 0.75; x.fillRect(rnd() * 48, rnd() * 48, 0.8 + rnd() * 0.9, 0.8 + rnd() * 0.9); }
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { x.globalAlpha = 0.4 + rnd() * 0.6; x.fillRect(rnd() * 48, rnd() * 48, 0.9, 0.9); }
    g = x.createPattern(c, 'repeat') ?? color;
  } catch { /* no canvas (tests): plain colour */ }
  grains.set(color, g);
  return g;
}
/** Calligraphy nib held at 45°: thin along the nib, full width across it. */
export function nib(s: Stroke, x0: number, y0: number, x1: number, y1: number) {
  if (s.tool !== 'calligraphy') return 1;
  const a = Math.atan2(y1 - y0, x1 - x0);
  return 0.18 + 0.82 * Math.abs(Math.sin(a - Math.PI / 4));
}
const avgPressure = (p: number[]) => { let t = 0; for (let i = 2; i < p.length; i += 3) t += p[i]; return t / (p.length / 3); };

// Bounding boxes, cached per stroke, so only strokes on screen get drawn.
const boxes = new WeakMap<Stroke, [number, number, number, number]>();
export function strokeBox(s: Stroke) {
  let b = boxes.get(s);
  if (!b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = s.pts[i], y = s.pts[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const m = s.size * 1.5 + 1;
    b = [x0 - m, y0 - m, x1 + m, y1 + m];
    boxes.set(s, b);
  }
  return b;
}

export interface View { x0: number; y0: number; x1: number; y1: number }
export function drawAll(ctx: CanvasRenderingContext2D, strokes: Stroke[], auto = '#1c1d21', layers: Layer[] = defaultLayers(), view?: View) {
  autoInkColor = auto;
  const inView = (s: Stroke) => { if (!view) return true; const b = strokeBox(s); return b[2] >= view.x0 && b[0] <= view.x1 && b[3] >= view.y0 && b[1] <= view.y1; };
  const known = new Set(layers.map((l) => l.id));
  for (const l of layers) {
    if (!l.visible || l.opacity <= 0) continue;
    // Strokes whose layer was deleted fall back to the first layer.
    const mine = strokes.filter((s) => (known.has(strokeLayer(s)) ? strokeLayer(s) : layers[0].id) === l.id && inView(s));
    layerAlpha = l.opacity;
    // Highlighter goes underneath, like a real marker under ink; tape goes on top.
    for (const s of mine) if (s.tool === 'highlighter') drawStroke(ctx, s);
    for (const s of mine) if (s.tool !== 'highlighter' && s.tool !== 'tape') drawStroke(ctx, s);
    for (const s of mine) if (s.tool === 'tape') drawStroke(ctx, s);
  }
  layerAlpha = 1;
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
  if (!p.length) return false;
  // The far strokes are rejected by their (cached) box: the eraser checks every stroke of the page at each move.
  const b = strokeBox(s);
  if (x < b[0] - r || x > b[2] + r || y < b[1] - r || y > b[3] + r) return false;
  if (p.length === 3) return Math.hypot(x - p[0], y - p[1]) <= reach;
  for (let i = 0; i + 5 < p.length; i += 3) if (distToSeg(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]) <= reach) return true;
  return false;
}

/** Pixel eraser: cut away the parts of a stroke within r of (x, y). Returns the pieces left. */
export function eraseArea(s: Stroke, x: number, y: number, r: number): Stroke[] | null {
  const reach = r + s.size / 2;
  const p = s.pts;
  // Quick reject: no point or segment close enough.
  if (!strokeHit(s, x, y, r)) return null;
  // Resample so long straight segments get cut where the eraser actually passes.
  const step = Math.max(0.5, reach / 3);
  const pts: number[] = [p[0], p[1], p[2]];
  for (let i = 3; i < p.length; i += 3) {
    const ax = p[i - 3], ay = p[i - 2], ap = p[i - 1], bx = p[i], by = p[i + 1], bp = p[i + 2];
    const d = Math.hypot(bx - ax, by - ay);
    const k = Math.ceil(d / step);
    for (let j = 1; j <= k; j++) { const t = j / k; pts.push(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t); }
  }
  // What is left is plain writing: a piece of a shape must not keep the shape (it would be drawn whole again),
  // and crumbs shorter than the line is thick are dropped (they looked like stray marks and caught the lasso).
  const { shape: _shape, fill: _fill, ...plain } = s as Stroke & { fill?: unknown };
  const minLen = Math.max(1.5, s.size * 1.2);
  const pieces: Stroke[] = [];
  let cur: number[] = [];
  let cut = false;
  const flush = () => {
    if (cur.length >= 6) {
      let len = 0;
      for (let i = 3; i < cur.length; i += 3) len += Math.hypot(cur[i] - cur[i - 3], cur[i + 1] - cur[i - 2]);
      if (len >= minLen) pieces.push({ ...plain, pts: cur } as Stroke);
    }
    cur = [];
  };
  for (let i = 0; i < pts.length; i += 3) {
    if (Math.hypot(pts[i] - x, pts[i + 1] - y) <= reach) { cut = true; flush(); }
    else cur.push(Math.round(pts[i] * 10) / 10, Math.round(pts[i + 1] * 10) / 10, pts[i + 2]);
  }
  // Only grazed (near a segment, but no point of it within reach): the stroke stays as it is,
  // not replaced by a resampled copy (which made it heavier at each pass and added useless undo steps).
  if (!cut) return null;
  flush();
  return pieces;
}

// ---- S Pen side button, reported by the Android app (MainActivity) ----
let spenDown = false;
let spenNative = false;
const spenSubs = new Set<(down: boolean) => void>();
export const isSPenDown = () => spenDown;
/** True once the Android app has reported the button at least once (then the browser's own report is ignored). */
export const hasNativeSPen = () => spenNative;
export const onSPen = (f: (down: boolean) => void) => { spenSubs.add(f); return () => void spenSubs.delete(f); };
if (typeof window !== 'undefined') {
  window.addEventListener('spenbutton', (e) => {
    const down = !!(e as CustomEvent).detail?.down;
    spenNative = true;
    if (down === spenDown) return;
    spenDown = down;
    spenSubs.forEach((f) => f(down));
  });
}

/**
 * S Pen button: switch the selected tool in a visible way (the pen case shows the new tool).
 * "hold": the tool is used while the button is held, then the previous one comes back.
 * "toggle": one press switches, the next press goes back.
 */
let spenPrev: string | null = null;
export function spenSwitch(down: boolean, onUndo: () => void) {
  const pc = currentCase();
  const action = pc.spen;
  const mode = getSPenMode();
  if (action === 'none') return;
  if (action === 'undo' || action === 'previous') {
    if (!down) return;
    if (action === 'undo') onUndo();
    else if (tools.prevToolId && hasTool(tools.prevToolId)) selectTool(tools.prevToolId);
    return;
  }
  const target = toolOfKind(action);
  const cur = currentTool();
  if (mode === 'hold') {
    if (down) {
      if (!target || cur.kind === action) return;
      spenPrev = cur.id;
      setTools({ toolId: target.id });
    } else if (spenPrev) {
      const back = spenPrev;
      spenPrev = null;
      if (hasTool(back)) setTools({ toolId: back });
    }
    return;
  }
  if (!down) return;
  if (cur.kind === action && spenPrev && hasTool(spenPrev)) { setTools({ toolId: spenPrev }); spenPrev = null; }
  else if (target && cur.kind !== action) { spenPrev = cur.id; setTools({ toolId: target.id }); }
}

// ---- infinite canvas: moving everything when it grows to the left or upwards ----
export function shiftStrokes(strokes: Stroke[], dx: number, dy: number): Stroke[] {
  if (!dx && !dy) return strokes;
  // Shapes move with their corners too (their handles and edits use them, not the drawn points).
  return strokes.map((s) => ({ ...s, pts: s.pts.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)),
    ...(s.shape ? { shape: { ...s.shape, v: s.shape.v.map(([x, y]) => [x + dx, y + dy] as [number, number]) } } : {}) }));
}
/** A copy of strokes drawn together (a cube, axes…) gets its own group: selecting or erasing the copy leaves the original alone. */
export function freshGroups(strokes: Stroke[]): Stroke[] {
  const ids = new Map<string, string>();
  return strokes.map((s) => {
    if (!s.group) return s;
    let g = ids.get(s.group);
    if (!g) { g = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); ids.set(s.group, g); }
    return { ...s, group: g };
  });
}
export function shiftItems<T extends { x: number; y: number }>(items: T[] | undefined, dx: number, dy: number): T[] | undefined {
  if (!items || (!dx && !dy)) return items;
  return items.map((it) => ({ ...it, x: it.x + dx, y: it.y + dy }));
}

/** Where the writing and the objects of a page are (page units), or null if it is empty. */
export function contentBox(p: { strokes: Stroke[]; items?: { x: number; y: number; w: number; h: number }[] }) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of p.strokes) { const b = strokeBox(s); x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
  for (const it of p.items ?? []) { x0 = Math.min(x0, it.x); y0 = Math.min(y0, it.y); x1 = Math.max(x1, it.x + it.w); y1 = Math.max(y1, it.y + it.h); }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

/** Laser pointer (1.9.03): only a glowing dot that follows the pen, or a trail that fades after `trail` ms. */
export interface LaserPrefs { mode: 'dot' | 'trail'; trail: number }
export const getLaser = (): LaserPrefs => {
  try { const v = JSON.parse(localStorage.getItem('laserPrefs') || '{}'); return { mode: v.mode === 'dot' ? 'dot' : 'trail', trail: Math.min(5000, Math.max(200, +v.trail || 700)) }; } catch { return { mode: 'trail', trail: 700 }; }
};
export const setLaser = (p: Partial<LaserPrefs>) => { try { localStorage.setItem('laserPrefs', JSON.stringify({ ...getLaser(), ...p })); } catch { /* ignore */ } dispatchEvent(new Event('laser-prefs')); };
