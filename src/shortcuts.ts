// Keyboard shortcuts for the PC (Impostazioni → Funzioni → Scorciatoie da tastiera): one key for each tool, Canc for
// what is selected, Ctrl+N for a new note, F1 for the list. Ctrl+Z/Y, Ctrl+C/X/V, Ctrl+F and the zoom keys were
// already there and always work; these can be turned off, all together or only the single letters.
import { $t } from './i18n';
import { pickExtra, selectTool, toolOfKind, type Kind } from './ink';

const get = (k: string) => { try { return localStorage.getItem(k) !== '0'; } catch { return true; } };
const put = (k: string, on: boolean) => { try { localStorage.setItem(k, on ? '1' : '0'); } catch { /* ignore */ } };
export const getKeysOn = () => get('keysOn');
export const setKeysOn = (on: boolean) => put('keysOn', on);
export const getLettersOn = () => get('keyLetters');
export const setLettersOn = (on: boolean) => put('keyLetters', on);

/** The keyboard is writing somewhere: the keys belong to that field. */
export const typingIn = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (!!el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? ''));
};
/** Windows, menus and full screens that cover the page: a key must not change what is under them. */
const COVERS = '.dlg-backdrop, .sheet-backdrop, .fab-backdrop, .note-menu-backdrop, .scan, .page-grid, .tour, .quote-back, .newsheet, .onboard, .font-maker, .tb-search-catch, .study-screen, .ttw-sheet-back, .lock';
export const covered = () => !!document.querySelector(COVERS);

// While the pen or the mouse is down on a page (a stroke, a selection being dragged) the tool does not change.
let down = false;
if (typeof window !== 'undefined') {
  addEventListener('pointerdown', (e) => { down = !!(e.target as HTMLElement | null)?.closest?.('.ink-sheet'); }, true);
  for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => { down = false; }, true);
}
export const penDown = () => down;

const TOOL_KEYS: Record<string, Kind> = { p: 'pen', g: 'eraser', l: 'lasso', e: 'highlighter' };
const WRITERS: Kind[] = ['pen', 'fountain', 'pencil', 'marker', 'calligraphy', 'brush'];

/** P, G, L, E on a handwritten page. True when the key was one of them. */
export function toolKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return false;
  const kind = TOOL_KEYS[e.key.toLowerCase()];
  if (!kind || !getKeysOn() || !getLettersOn() || typingIn(e.target) || covered() || penDown()) return false;
  const t = kind === 'pen' ? WRITERS.map((k) => toolOfKind(k)).find(Boolean) : toolOfKind(kind);
  if (t) selectTool(t.id); else pickExtra(kind);
  return true;
}

/** Canc (or the backspace key) with something selected. */
export const deleteKey = (e: KeyboardEvent) => (e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
  && !e.repeat && getKeysOn() && !typingIn(e.target) && !covered() && !penDown();

/** What the sheet «Scorciatoie» shows. `opt`: only with the switch on ('all') or with the single letters on ('letters'). */
export const SHORTCUTS: { title: string; rows: { keys: string[]; text: string; opt?: 'all' | 'letters' }[] }[] = [
  { title: $t("Strumenti"), rows: [
    { keys: ['P'], text: $t("Penna"), opt: 'letters' },
    { keys: ['E'], text: $t("Evidenziatore"), opt: 'letters' },
    { keys: ['G'], text: $t("Gomma"), opt: 'letters' },
    { keys: ['L'], text: $t("Lazo"), opt: 'letters' },
  ] },
  { title: $t("Pagine a mano"), rows: [
    { keys: ['Ctrl+Z'], text: $t("Annulla") },
    { keys: ['Ctrl+Y', 'Ctrl+Maiusc+Z'], text: $t("Ripeti") },
    { keys: ['Canc'], text: $t("Elimina ciò che è selezionato"), opt: 'all' },
    { keys: ['Ctrl+C', 'Ctrl+X'], text: $t("Copia o taglia la selezione") },
    { keys: ['Ctrl+V'], text: $t("Incolla sotto il mouse") },
    { keys: ['Ctrl +', 'Ctrl −', 'Ctrl 0'], text: $t("Ingrandisci, riduci, torna al 100%") },
  ] },
  { title: $t("Note"), rows: [
    { keys: ['Ctrl+N'], text: $t("Nuova nota rapida"), opt: 'all' },
    { keys: ['Ctrl+F'], text: $t("Cerca nella nota") },
    { keys: ['Ctrl+B', 'Ctrl+I', 'Ctrl+U'], text: $t("Grassetto, corsivo, sottolineato nel testo") },
    { keys: ['Esc'], text: $t("Chiudi la finestra aperta") },
    { keys: ['F1'], text: $t("Apri questo elenco"), opt: 'all' },
  ] },
];
