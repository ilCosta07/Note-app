// The app is in Italian only (from 1.9.04). Texts are still written as $t('Annulla') so that
// other languages can come back without touching the rest of the code: the work on the 54
// languages (language files, choice in the settings and at the first launch, translation tools)
// is kept in the branch `archivio/lingue`. How to bring it back: docs/Lingue-archivio.md.

/** The text, with {0}, {1}… filled from args; {0|carta|carte} is the first word when the number is 1, else the second. */
export function $t(key: string, args?: unknown[]): string {
  if (!args) return key;
  return key
    .replace(/\{(\d)\|([^|{}]*)\|((?:[^{}]|\{\d\})*)\}/g, (_, i: string, one: string, many: string) => (Number(args[+i]) === 1 ? one : many))
    .replace(/\{(\d)\}/g, (_, i: string) => String(args[+i] ?? ''));
}

/** Like $t, but {0}, {1}… become the given pieces (e.g. bold words). */
export function $tx<T>(key: string, parts: T[]): (string | T)[] {
  return key.split(/(\{\d\})/).filter((x) => x !== '').map((x) => { const m = /^\{(\d)\}$/.exec(x); return m ? parts[+m[1]] : x; });
}

export const currentLang = () => 'it';
/** For dates and numbers. */
export const locale = () => 'it-IT';

export function initLang() {
  // An old choice of another language (before 1.9.04) is forgotten: the app is in Italian.
  try { localStorage.removeItem('lang'); } catch { /* ignore */ }
  const el = document.documentElement;
  el.lang = 'it';
  el.dir = 'ltr';
}

/** Decimal separator: "," in Italian, always with Latin digits. */
export const decSep = () => ',';
/** "0.4" → "0,4". */
export const dec = (s: string | number) => String(s).replace('.', decSep());
