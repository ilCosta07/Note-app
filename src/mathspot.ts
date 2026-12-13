import { mathIntent } from './mathintent';
// Spotting calculations while writing: when the pen rests after a line that looks like math
// (an equation, an inequality, an expression with "="…), a small "Solve" button appears beside it.
// It never covers the writing and disappears as soon as you write again.

/** On by default; Settings → Penna e scrittura. */
export const getMathSpot = () => { try { return localStorage.getItem('mathSpot') !== '0'; } catch { return true; } };
export const setMathSpot = (on: boolean) => { try { localStorage.setItem('mathSpot', on ? '1' : '0'); } catch { /* ignore */ } };

const WORDS = /(arc)?(sin|sen|cos|tan|tg|cot)|ln|log|lim|sqrt|exp|max|min|det|mod/gi;

/** Does recognised handwriting look like something to calculate? Plain words do not. */
export function looksLikeMath(raw: string): boolean {
  const t = raw.replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/[×·]/g, '*');
  if (t.length < 3 || t.length > 120) return false;
  // Integrals, f′ after f(x) = …, primitives, Taylor and MacLaurin…: the exercise is understood as a whole.
  if (mathIntent(raw)) return true;
  if (!/[0-9xyzt]/i.test(t)) return false;
  // A function applied to something: log10(1000), ln(e^3), sin(30), √16, log_2(8).
  if (/^(log\d*|log_\d+|ln|sin|sen|cos|tan|tg|sqrt|exp|√)\s*\(?[^)]*\d/i.test(t) && t.length <= 40) return true;
  const letters = t.replace(WORDS, '').replace(/[^a-zA-ZÀ-ÿ]/g, '');
  const unknowns = letters.replace(/[xyzabcnkt]/gi, '');
  if (unknowns.length > 2) return false; // too many ordinary letters: it is text
  const ops = (t.match(/[+\-*/^=<>≤≥√∫:²³]/g) ?? []).length;
  if (/[=<>≤≥]/.test(t)) {
    const [l, r] = t.split(/[=<>≤≥]+/);
    return ops >= 1 && !!l && (r !== undefined) && /[0-9a-z)]/i.test(l);
  }
  // No equal sign: an operation between numbers (3+4·2), a derivative or integral, a limit.
  return (ops >= 2 && /\d/.test(t)) || /\d\)?[+\-*/^:]\(?\d/.test(t) || /∫|d\/d|lim/i.test(t);
}
