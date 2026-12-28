// The handwriting tool bar: which tools it shows and where, chosen per device (phone, tablet and PC
// are used differently). Shared by the bar itself and by Settings → Barra strumenti.
import { useEffect, useState } from 'react';
import { $t } from './i18n';

export type BarPos = 'top' | 'bottom' | 'left' | 'right';
export interface ToolInfo { id: string; label: string; short: string; group: string }

/** Every tool of the bar, by group, with a full name and a short one (for the "Altro" grid). */
export const TOOL_GROUPS: { name: string; tools: ToolInfo[] }[] = [
  { name: $t("Essenziali"), tools: [
    { id: 'finger', label: $t("Penna o dito"), short: $t("Penna/dito"), group: '' },
    { id: 'search', label: $t("Cerca uno strumento"), short: $t("Strumenti"), group: '' },
    { id: 'find', label: $t("Cerca nella nota"), short: $t("Cerca testo"), group: '' },
    { id: 'undo', label: $t("Annulla"), short: $t("Annulla"), group: '' },
    { id: 'redo', label: $t("Ripeti"), short: $t("Ripeti"), group: '' },
    { id: 'zoom', label: $t("Zoom"), short: $t("Zoom"), group: '' },
    { id: 'freescroll', label: $t("Scorrimento libero"), short: $t("Scorri libero"), group: '' },
  ] },
  { name: $t("Strumenti"), tools: [
    { id: 'eraser', label: $t("Gomma"), short: $t("Gomma"), group: '' },
    { id: 'lasso', label: $t("Lazo"), short: $t("Lazo"), group: '' },
    { id: 'shapes', label: $t("Forme"), short: $t("Forme"), group: '' },
    { id: 'pick', label: $t("Strumento al volo"), short: $t("Penna al volo"), group: '' },
  ] },
  { name: $t("Pagine"), tools: [
    { id: 'pages', label: $t("Pagine (barra laterale)"), short: $t("Pagine"), group: '' },
    { id: 'grid', label: $t("Tutte le pagine (griglia)"), short: $t("Griglia"), group: '' },
    { id: 'paper', label: $t("Pagina e foglio"), short: $t("Foglio"), group: '' },
    { id: 'layers', label: $t("Livelli"), short: $t("Livelli"), group: '' },
    { id: 'extend', label: $t("Allarga la pagina"), short: $t("Allarga pagina"), group: '' },
  ] },
  { name: $t("Inserisci"), tools: [
    { id: 'insert', label: $t("Inserisci"), short: $t("Inserisci"), group: '' },
    { id: 'textbox', label: $t("Casella di testo"), short: $t("Testo"), group: '' },
    { id: 'record', label: $t("Registra audio"), short: $t("Registra"), group: '' },
    { id: 'link', label: $t("Link"), short: $t("Link"), group: '' },
    { id: 'plane', label: $t("Piano cartesiano"), short: $t("Grafico"), group: '' },
    { id: 'signature', label: $t("Firma"), short: $t("Firma"), group: '' },
  ] },
  { name: $t("Misura"), tools: [
    { id: 'calc', label: $t("Calcolatrice"), short: $t("Calcola"), group: '' },
    { id: 'ruler', label: $t("Righello"), short: $t("Righello"), group: '' },
    { id: 'square', label: $t("Squadra"), short: $t("Squadra"), group: '' },
    { id: 'protractor', label: $t("Goniometro"), short: $t("Goniometro"), group: '' },
  ] },
  { name: $t("Studio e vista"), tools: [
    { id: 'float', label: $t("Finestra mobile (video e siti)"), short: $t("Video e siti"), group: '' },
    { id: 'textsel', label: $t("Seleziona testo del PDF"), short: $t("Testo PDF"), group: '' },
    { id: 'highlights', label: $t("Evidenziature"), short: $t("Evidenziate"), group: '' },
    { id: 'magnifier', label: $t("Lente per scrivere"), short: $t("Lente"), group: '' },
    { id: 'reading', label: $t("Modalità lettura"), short: $t("Concentrazione"), group: '' },
    { id: 'timer', label: $t("Timer di studio"), short: $t("Timer"), group: '' },
  ] },
];
for (const g of TOOL_GROUPS) for (const t of g.tools) t.group = g.name;
export const TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);
export const toolInfo = (id: string) => TOOLS.find((t) => t.id === id);

/** A short bar to start with; everything else is one tap away in "Altro". */
// 1.9.02: eight tools to start with (plus "Seleziona testo", which shows only in notes with a PDF); al volo, zoom, pages,
// calculator, link and the tool search wait in "Altro", already divided in groups.
// 1.9.04: the zoom percentage is back in view (in "Altro" nobody found it); free scrolling is in its panel.
// Few icons, in small groups: the bar must look calm.
// 1.9.04, after a look at GoodNotes and Notability: undo and redo on the left, a few tools in the middle, the zoom on
// the right; the pen / finger switch is chosen once (first opening, Settings) and waits in "Altro".
/** In the list of the bar, the tools after this mark sit on the right end of the bar (it can be moved like a tool). */
export const BAR_SPLIT = '|';
export const DEFAULT_BAR = ['undo', 'redo', 'eraser', 'lasso', 'shapes', 'insert', 'record', 'textsel', BAR_SPLIT, 'zoom', 'search'];
/** The default of 1.9.02 and 1.9.03. */
const BAR_1902 = ['finger', 'undo', 'redo', 'eraser', 'lasso', 'shapes', 'insert', 'record', 'textsel'];
/** The bars that were the default before 1.9.02: a saved bar equal to one of these was never customised. */
const OLD_DEFAULTS = [
  ['finger', 'undo', 'redo', 'eraser', 'lasso', 'shapes', 'pick', 'zoom', 'insert', 'record', 'calc', 'textsel', 'search'],
  ['finger', 'undo', 'redo', 'eraser', 'lasso', 'shapes', 'pick', 'zoom', 'pages', 'insert', 'record', 'calc', 'link', 'textsel', 'search'],
];

interface BarPrefs { items: string[]; pos: BarPos; /** The name under each icon. */ labels: boolean; /** On wide screens, the tools in the same row as the note's title (one row instead of two). */ merge: boolean }
function load(): BarPrefs {
  let items = DEFAULT_BAR, pos: BarPos = 'top';
  // Names under the icons: off unless chosen in Settings (with them the bar looked crowded).
  let labels = false;
  let merge = false;
  try { const m = localStorage.getItem('toolbarMerge'); if (m) merge = m === '1'; } catch { /* ignore */ }
  try {
    // Test builds of 1.9.04 turned the names on by themselves: back off once, then the choice in Settings counts.
    if (!localStorage.getItem('barCalm')) { localStorage.removeItem('toolbarLabels'); localStorage.setItem('barCalm', '1'); }
    const l = localStorage.getItem('toolbarLabels'); if (l) labels = l === '1';
  } catch { /* ignore */ }
  try {
    const b = JSON.parse(localStorage.getItem('toolbarItems') || 'null');
    if (Array.isArray(b)) {
      items = b;
      // 1.2: the pen/finger switch, the tool search and the link tool join bars saved before them.
      if (!localStorage.getItem('bar12')) {
        items = ['finger', ...b.filter((x: string) => x !== 'finger'), ...['link', 'search'].filter((x) => !b.includes(x))];
        localStorage.setItem('bar12', '1');
        localStorage.setItem('toolbarItems', JSON.stringify(items));
      }
      // 1.3: "Seleziona testo del PDF" joins saved bars (it shows only in notes with PDF pages).
      if (!localStorage.getItem('bar13')) {
        if (!items.includes('textsel')) { const i = items.indexOf('search'); items = i >= 0 ? [...items.slice(0, i), 'textsel', ...items.slice(i)] : [...items, 'textsel']; }
        localStorage.setItem('bar13', '1');
        localStorage.setItem('toolbarItems', JSON.stringify(items));
      }
      // 1.7: eraser, lasso, Shapes and the tool "al volo" move from the pen cases to the bar.
      if (!localStorage.getItem('bar17')) {
        const add = ['eraser', 'lasso', 'shapes', 'pick'].filter((x) => !items.includes(x));
        const i = items.indexOf('redo') >= 0 ? items.indexOf('redo') + 1 : items.indexOf('undo') + 1;
        items = [...items.slice(0, i), ...add, ...items.slice(i)];
        localStorage.setItem('bar17', '1');
        localStorage.setItem('toolbarItems', JSON.stringify(items));
      }
      // 1.9.02: a bar saved but never changed (only the position was) takes the new, shorter default.
      if (!localStorage.getItem('bar1902')) {
        if (OLD_DEFAULTS.some((d) => d.length === items.length && d.every((x, i) => x === items[i]))) {
          items = DEFAULT_BAR;
          localStorage.setItem('toolbarItems', JSON.stringify(items));
        }
        localStorage.setItem('bar1902', '1');
      }
      // 1.9.04: a bar never changed takes the new, calmer default; a customised one only gets the zoom (it can be taken off).
      if (!localStorage.getItem('bar1904')) {
        const same = (d: string[]) => d.length === items.length && d.every((x, i) => x === items[i]);
        if (same(BAR_1902) || OLD_DEFAULTS.some(same)) items = DEFAULT_BAR;
        else if (!items.includes('zoom')) items = [...items, 'zoom'];
        localStorage.setItem('bar1904', '1');
        localStorage.setItem('toolbarItems', JSON.stringify(items));
      }
      // Test builds of 1.9.04 had busier defaults: those bars, never changed, take the calmer one too.
      if (!localStorage.getItem('bar1904b')) {
        const same = (d: string[]) => d.length === items.length && d.every((x, i) => x === items[i]);
        const tried = [['finger', 'undo', 'redo', 'zoom', 'freescroll', 'eraser', 'lasso', 'shapes', 'insert', 'record', 'textsel'], ['finger', 'undo', 'redo', 'zoom', 'eraser', 'lasso', 'shapes', 'insert', 'record', 'textsel']];
        if (tried.some(same)) items = DEFAULT_BAR;
        localStorage.setItem('bar1904b', '1');
        localStorage.setItem('toolbarItems', JSON.stringify(items));
      }
      // 1.9.04, Ia: a real bar again, the tools on the left and the zoom and the tool search on the right.
      if (!localStorage.getItem('bar1904c')) {
        const prev = ['undo', 'redo', 'eraser', 'lasso', 'shapes', 'insert', 'record', 'textsel', 'zoom'];
        if (prev.length === items.length && prev.every((x, i) => x === items[i])) items = DEFAULT_BAR;
        // A customised bar keeps its look: the tools that were on the right go after the mark.
        else if (!items.includes(BAR_SPLIT)) items = [...items.filter((x) => barZone(x) !== 'end'), BAR_SPLIT, ...items.filter((x) => barZone(x) === 'end')];
        localStorage.setItem('bar1904c', '1');
        localStorage.setItem('toolbarItems', JSON.stringify(items));
      }
    }
    // The one-row layout of the test builds is off again: the bar is its own row under the open notes.
    if (!localStorage.getItem('bar1904c-row')) { localStorage.removeItem('toolbarMerge'); merge = false; localStorage.setItem('bar1904c-row', '1'); }
    pos = (localStorage.getItem('toolbarPos') as BarPos) || 'top';
  } catch { /* ignore */ }
  return { items, pos, labels, merge };
}
let prefs = load();
const subs = new Set<() => void>();
export const getBar = () => prefs;
export function setBar(p: Partial<BarPrefs>) {
  prefs = { ...prefs, ...p };
  try {
    localStorage.setItem('toolbarItems', JSON.stringify(prefs.items));
    localStorage.setItem('toolbarPos', prefs.pos);
    localStorage.setItem('toolbarLabels', prefs.labels ? '1' : '0');
    localStorage.setItem('toolbarMerge', prefs.merge ? '1' : '0');
  } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useBar() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return prefs;
}

/** Where a tool sits in the bar: 'start' (undo, redo, pen / finger), 'end' (zoom, tool search) or the middle. */
export function barZone(id: string): 'start' | 'mid' | 'end' { return id === 'finger' || id === 'undo' || id === 'redo' ? 'start' : id === 'zoom' || id === 'freescroll' || id === 'search' ? 'end' : 'mid'; }
