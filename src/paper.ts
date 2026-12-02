// Sheet styles for handwritten areas: pattern, spacing, colours.
import type React from 'react';
import { MM_PER_UNIT } from './ink';
import { agendaSvg, type AgendaTpl } from './agenda';
import { svgUrl, templateSvg, TEMPLATE_KINDS, type TemplateKind } from './templates-paper';
export const isTemplate = (k: string): k is TemplateKind => (TEMPLATE_KINDS as string[]).includes(k);
import { markPrefsChanged } from './prefs';
import { $t, decSep } from './i18n';

export type PaperKind = 'blank' | 'lines' | 'grid' | 'dots' | 'millimeter' | 'music' | TemplateKind;

export interface PaperSpec {
  kind: PaperKind;
  /** Distance between lines / squares / dots, in millimetres. */
  spacing: number;
  /** Background colour of the sheet. Always a real colour: it never follows the app theme. */
  bg: string;
  /** Pattern colour, or 'auto' for a soft colour that suits the background. */
  line: string;
  /** Red margin line on the left (lined and squared paper). */
  margin: boolean;
}

export const PAPER_KINDS: { id: PaperKind; label: string; spacings: number[] }[] = [
  { id: 'blank', label: $t("Bianco"), spacings: [] },
  { id: 'lines', label: $t("Righe"), spacings: [6, 7, 8, 10, 12] },
  { id: 'grid', label: $t("Quadretti"), spacings: [4, 5, 7, 10] },
  { id: 'dots', label: $t("Puntini"), spacings: [4, 5, 7, 10] },
  { id: 'millimeter', label: $t("Millimetrata"), spacings: [1] },
  { id: 'music', label: $t("Pentagramma"), spacings: [2, 2.5, 3] },
  { id: 'cornell', label: $t("Cornell"), spacings: [] },
  { id: 'todo', label: $t("Cose da fare"), spacings: [] },
  { id: 'habit', label: $t("Abitudini"), spacings: [] },
  { id: 'timetable', label: $t("Orario"), spacings: [] },
  { id: 'daily', label: $t("Agenda del giorno"), spacings: [] },
  { id: 'weekly', label: $t("Settimana"), spacings: [] },
  { id: 'football', label: $t("Campo da calcio"), spacings: [] },
  { id: 'mckinsey', label: $t("Metodo McKinsey"), spacings: [] },
  { id: 'todai', label: $t("Università di Tokyo"), spacings: [] },
];

export const PAPER_BGS: { color: string; label: string }[] = [
  { color: '#ffffff', label: $t("Bianco") },
  { color: '#fbf6e9', label: $t("Avorio") },
  { color: '#fff9c4', label: $t("Giallo") },
  { color: '#ffe0b2', label: $t("Pesca") },
  { color: '#fde2e4', label: $t("Rosa") },
  { color: '#ede1f7', label: $t("Lilla") },
  { color: '#e3f0fd', label: $t("Azzurro") },
  { color: '#dff5ec', label: $t("Menta") },
  { color: '#e3f2d5', label: $t("Verde") },
  { color: '#ececec', label: $t("Grigio chiaro") },
  { color: '#2b2d31', label: $t("Grigio scuro") },
  { color: '#16233a', label: $t("Blu notte") },
  { color: '#1d3b2a', label: $t("Lavagna") },
  { color: '#3b1f2b', label: $t("Bordeaux") },
  { color: '#000000', label: $t("Nero") },
];

export const DEFAULT_PAPER: PaperSpec = { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false };

export const PAPER_PRESETS: { label: string; spec: PaperSpec }[] = [
  { label: $t("Quadretti 5 mm"), spec: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Quadretti 4 mm (piccoli)"), spec: { kind: 'grid', spacing: 4, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Quadretti 10 mm (grandi)"), spec: { kind: 'grid', spacing: 10, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Millimetrata"), spec: { kind: 'millimeter', spacing: 1, bg: '#ffffff', line: '#e8833a', margin: false } },
  { label: $t("Righe 8 mm con margine"), spec: { kind: 'lines', spacing: 8, bg: '#ffffff', line: 'auto', margin: true } },
  { label: $t("Puntini 5 mm"), spec: { kind: 'dots', spacing: 5, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Bianco"), spec: { kind: 'blank', spacing: 5, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Lavagna"), spec: { kind: 'blank', spacing: 5, bg: '#1d3b2a', line: 'auto', margin: false } },
  { label: $t("Quadretti su nero"), spec: { kind: 'grid', spacing: 5, bg: '#000000', line: 'auto', margin: false } },
  { label: $t("Pentagramma"), spec: { kind: 'music', spacing: 2.5, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Cornell"), spec: { kind: 'cornell', spacing: 8, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Cose da fare"), spec: { kind: 'todo', spacing: 8, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Abitudini"), spec: { kind: 'habit', spacing: 8, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Orario"), spec: { kind: 'timetable', spacing: 8, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Agenda del giorno"), spec: { kind: 'daily', spacing: 8, bg: '#fbf6e9', line: 'auto', margin: false } },
  { label: $t("Settimana"), spec: { kind: 'weekly', spacing: 8, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Metodo McKinsey"), spec: { kind: 'mckinsey', spacing: 8, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Università di Tokyo (righe a puntini)"), spec: { kind: 'todai', spacing: 7, bg: '#ffffff', line: 'auto', margin: false } },
  { label: $t("Campo da calcio"), spec: { kind: 'football', spacing: 8, bg: '#e3f2d5', line: '#2e7d32', margin: false } },
];

/** Older notes stored just the pattern name. */
export function toSpec(p: unknown): PaperSpec {
  if (p && typeof p === 'object') {
    const spec = { ...DEFAULT_PAPER, ...(p as PaperSpec) };
    // Older sheets could follow the app theme; the sheet colour is now always fixed.
    if (spec.bg === 'auto') spec.bg = '#ffffff';
    return spec;
  }
  const kind = (['blank', 'lines', 'grid', 'dots'].includes(p as string) ? p : 'grid') as PaperKind;
  return { ...DEFAULT_PAPER, kind, spacing: kind === 'lines' ? 8 : 5 };
}

export function paperLabel(s: PaperSpec) {
  const k = PAPER_KINDS.find((x) => x.id === s.kind)!;
  const sp = k.spacings.length > 1 ? ` ${String(s.spacing).replace('.', decSep())} mm` : '';
  const bg = PAPER_BGS.find((b) => b.color === s.bg);
  return k.label + sp + (bg ? (s.bg === '#ffffff' ? '' : `, ${bg.label.toLowerCase()}`) : `, ${$t("colore personalizzato")}`);
}

// ---- default sheet for new handwritten notes (per device) ----
/** 1.9.02: new handwritten notes start on dots (5 mm) until another sheet is chosen. */
export const NEW_NOTE_PAPER: PaperSpec = { kind: 'dots', spacing: 5, bg: '#ffffff', line: 'auto', margin: false };
export function getDefaultPaper(): PaperSpec {
  try { return toSpec(JSON.parse(localStorage.getItem('defaultPaper') || 'null') ?? NEW_NOTE_PAPER); } catch { return NEW_NOTE_PAPER; }
}
export function setDefaultPaper(p: PaperSpec) {
  try { localStorage.setItem('defaultPaper', JSON.stringify(p)); } catch { /* ignore */ }
}

// ---- colours ----
function luminance(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export const paperIsDark = (s: PaperSpec) => luminance(s.bg) < 0.3;
/** "Automatic" ink colour for this sheet: black on light paper, white on dark paper. */
export const autoInk = (s: PaperSpec) => (paperIsDark(s) ? '#f2f2f2' : '#1c1d21');

/** Template drawing for a page (mm sizes), with colours that suit the paper. */
export function templateFor(s: PaperSpec, wmm: number, hmm: number) {
  const dark = paperIsDark(s);
  const line = s.line !== 'auto' ? s.line : dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)';
  const strong = s.line !== 'auto' ? s.line : dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
  return templateSvg(s.kind as TemplateKind, wmm, hmm, line, strong);
}

/** Background of one page: its own planner layout if it has one, otherwise the note's paper. */
export function pageSvg(s: PaperSpec, tpl: AgendaTpl | undefined, wmm: number, hmm: number) {
  if (!tpl) return isTemplate(s.kind) ? templateFor(s, wmm, hmm) : null;
  const dark = paperIsDark(s);
  return agendaSvg(tpl, dark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.2)', dark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.55)');
}

/** CSS background for the sheet, at the given scale (screen px per page unit). Templates need the page size (units). */
export function paperStyle(s: PaperSpec, scale: number, page?: { w: number; h: number }, tpl?: AgendaTpl): React.CSSProperties {
  if (tpl) {
    const pw = page?.w ?? 800, ph = page?.h ?? 1131;
    return { backgroundColor: s.bg, backgroundImage: svgUrl(pageSvg(s, tpl, pw * MM_PER_UNIT, ph * MM_PER_UNIT)!), backgroundSize: `${pw * scale}px ${ph * scale}px`, backgroundRepeat: 'no-repeat' };
  }
  if (isTemplate(s.kind)) {
    const pw = page?.w ?? 800, ph = page?.h ?? 1131;
    return { backgroundColor: s.bg, backgroundImage: svgUrl(templateFor(s, pw * MM_PER_UNIT, ph * MM_PER_UNIT)), backgroundSize: `${pw * scale}px ${ph * scale}px`, backgroundRepeat: 'no-repeat' };
  }
  const dark = paperIsDark(s);
  const bg = s.bg;
  const line = s.line !== 'auto' ? s.line : dark ? 'rgb(255 255 255 / 0.16)' : 'rgb(0 0 0 / 0.13)';
  const strong = s.line !== 'auto' ? s.line : dark ? 'rgb(255 255 255 / 0.3)' : 'rgb(0 0 0 / 0.25)';
  const px = (mm: number) => (mm / MM_PER_UNIT) * scale;
  const g = px(s.spacing);
  const h = (step: number, c: string, w = 1) => `linear-gradient(to bottom, transparent ${step - w}px, ${c} ${step - w}px)`;
  const v = (step: number, c: string, w = 1) => `linear-gradient(to right, transparent ${step - w}px, ${c} ${step - w}px)`;
  const layers: string[] = [];
  const sizes: string[] = [];
  const pos: string[] = [];

  if (s.margin && (s.kind === 'lines' || s.kind === 'grid')) {
    const m = px(25);
    layers.push(`linear-gradient(to right, transparent ${m}px, rgb(229 57 53 / 0.55) ${m}px, rgb(229 57 53 / 0.55) ${m + 1.5}px, transparent ${m + 1.5}px)`);
    sizes.push('100% 100%'); pos.push('0 0');
  }
  switch (s.kind) {
    case 'lines':
      layers.push(h(g, line)); sizes.push(`100% ${g}px`); pos.push(`0 ${px(12)}px`);
      break;
    case 'grid':
      layers.push(h(g, line), v(g, line)); sizes.push(`${g}px ${g}px`, `${g}px ${g}px`); pos.push('0 0', '0 0');
      break;
    case 'dots': {
      const r = Math.max(1, scale * 1.6);
      layers.push(`radial-gradient(circle at ${r}px ${r}px, ${strong} ${r}px, transparent ${r + 0.6}px)`); sizes.push(`${g}px ${g}px`); pos.push(`${g / 2}px ${g / 2}px`);
      break;
    }
    case 'millimeter': {
      const g10 = px(10), g5 = px(5);
      layers.push(h(g10, strong, 1.5), v(g10, strong, 1.5), h(g5, line), v(g5, line), h(g, line, 0.5), v(g, line, 0.5));
      sizes.push(`${g10}px ${g10}px`, `${g10}px ${g10}px`, `${g5}px ${g5}px`, `${g5}px ${g5}px`, `${g}px ${g}px`, `${g}px ${g}px`);
      pos.push('0 0', '0 0', '0 0', '0 0', '0 0', '0 0');
      break;
    }
    case 'music': {
      // Staves of 5 lines, `spacing` apart, with a gap of 6 spaces between staves.
      const block = g * 10;
      const stops = [0, 1, 2, 3, 4].map((i) => `transparent ${g * (2 + i) - 1}px, ${strong} ${g * (2 + i) - 1}px, ${strong} ${g * (2 + i)}px, transparent ${g * (2 + i)}px`).join(', ');
      layers.push(`linear-gradient(to bottom, ${stops})`); sizes.push(`100% ${block}px`); pos.push('0 0');
      break;
    }
  }
  return { backgroundColor: bg, backgroundImage: layers.join(', ') || 'none', backgroundSize: sizes.join(', '), backgroundPosition: pos.join(', ') };
}

// ---- page formats ----
export type PageFormat = 'infinite' | 'A6' | 'A5' | 'A4' | 'A3' | 'B5' | 'B4' | 'letter' | 'legal' | 'executive' | 'tabloid' | 'square' | 'slide169' | 'slide43' | 'custom';
export const PAGE_FORMATS: { id: PageFormat; label: string; w: number; h: number }[] = [
  { id: 'infinite', label: $t("Pagina infinita"), w: 210, h: 297 },
  { id: 'A6', label: $t("A6"), w: 105, h: 148 },
  { id: 'A5', label: $t("A5"), w: 148, h: 210 },
  { id: 'A4', label: $t("A4"), w: 210, h: 297 },
  { id: 'A3', label: $t("A3"), w: 297, h: 420 },
  { id: 'B5', label: $t("B5"), w: 176, h: 250 },
  { id: 'B4', label: $t("B4"), w: 250, h: 353 },
  { id: 'letter', label: $t("Letter"), w: 215.9, h: 279.4 },
  { id: 'legal', label: $t("Legal"), w: 215.9, h: 355.6 },
  { id: 'executive', label: $t("Executive"), w: 184.2, h: 266.7 },
  { id: 'tabloid', label: $t("Tabloid"), w: 279.4, h: 431.8 },
  { id: 'square', label: $t("Quadrato"), w: 210, h: 210 },
  { id: 'slide169', label: $t("Presentazione 16:9"), w: 254, h: 142.9 },
  { id: 'slide43', label: $t("Presentazione 4:3"), w: 254, h: 190.5 },
  { id: 'custom', label: $t("Personalizzato"), w: 210, h: 297 },
];
/** Page size in page units (width, height); for the infinite page only the width is fixed. */
export function pageSize(format: PageFormat, landscape = false, custom?: { w: number; h: number }) {
  const f = PAGE_FORMATS.find((x) => x.id === format) ?? PAGE_FORMATS[0];
  const base = format === 'custom' && custom ? custom : f;
  const [w, h] = landscape && format !== 'infinite' ? [base.h, base.w] : [base.w, base.h];
  return { w: w / MM_PER_UNIT, h: h / MM_PER_UNIT };
}

export interface SheetDefaults { paper: PaperSpec; format: PageFormat; landscape: boolean; custom?: { w: number; h: number } }
export function getDefaultSheet(): SheetDefaults {
  try {
    const d = JSON.parse(localStorage.getItem('defaultSheet') || 'null');
    if (d) return { paper: toSpec(d.paper), format: d.format ?? 'A4', landscape: !!d.landscape, custom: d.custom };
  } catch { /* ignore */ }
  return { paper: getDefaultPaper(), format: 'A4', landscape: false };
}
export function setDefaultSheet(d: SheetDefaults, fromSync = false) {
  try { localStorage.setItem('defaultSheet', JSON.stringify(d)); } catch { /* ignore */ }
  if (!fromSync) markPrefsChanged();
}
