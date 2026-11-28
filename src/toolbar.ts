// The handwriting tool bar: which tools it shows and where, chosen per device (phone, tablet and PC
// are used differently). Shared by the bar itself and by Settings → Barra strumenti.
import { useEffect, useState } from 'react';

export type BarPos = 'top' | 'bottom' | 'left' | 'right';
export interface ToolInfo { id: string; label: string; short: string; group: string }

/** Every tool of the bar, by group, with a full name and a short one (for the "Altro" grid). */
export const TOOL_GROUPS: { name: string; tools: ToolInfo[] }[] = [
  { name: 'Essenziali', tools: [
    { id: 'undo', label: 'Annulla', short: 'Annulla', group: '' },
    { id: 'redo', label: 'Ripeti', short: 'Ripeti', group: '' },
    { id: 'zoom', label: 'Zoom', short: 'Zoom', group: '' },
  ] },
  { name: 'Pagine', tools: [
    { id: 'pages', label: 'Pagine (barra laterale)', short: 'Pagine', group: '' },
    { id: 'grid', label: 'Tutte le pagine (griglia)', short: 'Griglia', group: '' },
    { id: 'paper', label: 'Pagina e foglio', short: 'Foglio', group: '' },
    { id: 'layers', label: 'Livelli', short: 'Livelli', group: '' },
    { id: 'extend', label: 'Allarga la pagina', short: 'Allarga', group: '' },
  ] },
  { name: 'Inserisci', tools: [
    { id: 'insert', label: 'Inserisci', short: 'Inserisci', group: '' },
  ] },
  { name: 'Misura', tools: [
    { id: 'ruler', label: 'Righello', short: 'Righello', group: '' },
    { id: 'square', label: 'Squadra', short: 'Squadra', group: '' },
    { id: 'protractor', label: 'Goniometro', short: 'Goniometro', group: '' },
  ] },
  { name: 'Studio e vista', tools: [
    { id: 'magnifier', label: 'Lente per scrivere', short: 'Lente', group: '' },
    { id: 'reading', label: 'Modalità lettura', short: 'Lettura', group: '' },
    { id: 'timer', label: 'Timer di studio', short: 'Timer', group: '' },
  ] },
];
for (const g of TOOL_GROUPS) for (const t of g.tools) t.group = g.name;
export const TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);
export const toolInfo = (id: string) => TOOLS.find((t) => t.id === id);

/** A short bar to start with; everything else is one tap away in "Altro". */
export const DEFAULT_BAR = ['undo', 'redo', 'zoom', 'pages', 'insert'];

interface BarPrefs { items: string[]; pos: BarPos }
function load(): BarPrefs {
  let items = DEFAULT_BAR, pos: BarPos = 'top';
  try {
    const b = JSON.parse(localStorage.getItem('toolbarItems') || 'null');
    if (Array.isArray(b)) items = b;
    pos = (localStorage.getItem('toolbarPos') as BarPos) || 'top';
  } catch { /* ignore */ }
  return { items, pos };
}
let prefs = load();
const subs = new Set<() => void>();
export const getBar = () => prefs;
export function setBar(p: Partial<BarPrefs>) {
  prefs = { ...prefs, ...p };
  try {
    localStorage.setItem('toolbarItems', JSON.stringify(prefs.items));
    localStorage.setItem('toolbarPos', prefs.pos);
  } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useBar() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return prefs;
}
