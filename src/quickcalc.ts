import { locale } from './i18n';
// "Calcoli vivi": a simple calculation written by hand (one operation between two numbers, like 12×4 = or 7:2 =)
// gets its result written right after the "=" in your handwriting. Anything longer gets the Solve button instead.

/** On by default; Settings → Scrittura intelligente. */
export const getLiveCalc = () => { try { return localStorage.getItem('liveCalc') !== '0'; } catch { return true; } };
export const setLiveCalc = (on: boolean) => { try { localStorage.setItem('liveCalc', on ? '1' : '0'); } catch { /* ignore */ } };
/** 1.9.08: a result is written by itself only when the reading of the handwriting is sure (nothing that the strokes
 *  show is missing from it); otherwise only the suggestion appears. On unless turned off. */
export const getCalcSure = () => { try { return localStorage.getItem('calcSure') !== '0'; } catch { return true; } };
export const setCalcSure = (on: boolean) => { try { localStorage.setItem('calcSure', on ? '1' : '0'); } catch { /* ignore */ } };

// A number: 3, 3,5, 3.5, or with the thousands written the Italian way (1.000, 12.500,75).
const NUM = '(-?(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?))';
const commaDecimal = () => (0.5).toLocaleString().includes(',');
/** "1.000" is a thousand where the decimal separator is the comma (Italian), 1 elsewhere. */
function parseNum(s: string): number {
  if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s) && (commaDecimal() || s.includes(','))) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return parseFloat(s.replace(',', '.'));
}
const ONE_OP = new RegExp(`^${NUM}([+\\-−–×x*·:÷/^])${NUM}(=?)$`, 'i');

export interface Quick { a: number; op: string; b: number; equals: boolean; value: number }

/** One operation between two numbers (with or without the "=" at the end); null for anything else. */
export function quickCalc(raw: string): Quick | null {
  const t = raw.replace(/\s+/g, '').replace(/²$/, '^2');
  const m = t.match(ONE_OP);
  if (!m) return null;
  const a = parseNum(m[1]), b = parseNum(m[3]);
  const op = m[2];
  let value: number;
  if (op === '+') value = a + b;
  else if ('-−–'.includes(op)) value = a - b;
  else if ('×x*·'.includes(op.toLowerCase())) value = a * b;
  else if (':÷/'.includes(op)) { if (b === 0) return null; value = a / b; }
  // −2² is −(2²) = −4, as written on paper (and as the math engine reads it).
  else { if (Math.abs(b) > 64) return null; value = a < 0 ? -Math.pow(-a, b) : Math.pow(a, b); }
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) return null;
  // Too small to be written with 4 decimals (it would read "≈ 0"): the Solve button instead.
  if (value !== 0 && Math.abs(value) < 1e-4) return null;
  return { a, op, b, equals: m[4] === '=', value };
}

/** A number as it is written by hand here: decimal comma, at most 4 decimals, no "≈". */
export function formatResult(v: number, decimalSep = (0.5).toLocaleString(locale()).includes(',') ? ',' : '.'): string {
  const r = Math.round(v * 1e4) / 1e4;
  // 1.9.03: written without "≈" (the exact form, a fraction or a root, is given when there is one).
  return (Object.is(r, -0) ? '0' : String(r)).replace('.', decimalSep).replace('-', '−');
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
// ^2 / ^{2} only: ^{20} or ^25 are not squares.
const SQ = /\^(?:\{2\}|2(?![\d.,]))/g, CU = /\^(?:\{3\}|3(?![\d.,]))/g;
/** A result of the math engine (LaTeX) as plain text that can be written by hand; null if it is too complex. */
export function latexToPlain(tex: string): string | null {
  let t = tex
    .replace(/\\left|\\right|\\,|\\;|\\!|\\displaystyle/g, '')
    .replace(/\\cdot|\\times/g, '·')
    .replace(/\\pi/g, 'π')
    .replace(/\\(?:operatorname\{)?(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|ln|log|exp)\}?/g, '$1')
    .replace(/\\approx/g, '≈')
    .replace(/\\leq?/g, '≤').replace(/\\geq?/g, '≥')
    // Squares, cubes and other raised numbers first, so a fraction like \frac{x^{3}}{3} has no braces left inside.
    .replace(SQ, '²').replace(CU, '³')
    .replace(/\^\{(\d+)\}|\^(\d)/g, (_, d: string, d1: string) => [...(d ?? d1)].map((c) => SUP[+c]).join('')).replace(/\^\{x\}/g, 'ˣ');
  // \frac{a}{b} → a/b (with brackets when a or b has an operation), innermost first.
  for (let i = 0; i < 6 && /\\frac/.test(t); i++) {
    t = t.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (all: string, a: string, b: string, at: number, src: string) => {
      const f = `${/[+\-−·]/.test(a) ? `(${a})` : a}/${/[+\-−·/]/.test(b) ? `(${b})` : b}`;
      // \frac{2}{3}x is (2/3)x, not 2/3x (which reads 2/(3x)).
      return /^\s*[\w(√π\\]/.test(src.slice(at + all.length)) ? `(${f})` : f;
    });
  }
  t = t.replace(/\\sqrt\{([^{}]*)\}/g, (_, a: string) => (/^[\w.,]+$/.test(a) ? `√${a}` : `√(${a})`))
    .replace(SQ, '²').replace(CU, '³')
    .replace(/[{}]/g, '').replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
  if (/\\|\^|_/.test(t) || t.length > 64) return null;
  return t.replace(/(\d)\.(\d)/g, (0.5).toLocaleString().includes(',') ? '$1,$2' : '$1.$2').replace(/-/g, '−');
}

/** The result lines of the math engine as one short plain text ("x = 2; x = −3"), or null if not writable. */
export function resultPlain(lines?: string[], nums?: (string | null)[], numeric = false): string | null {
  // Only numbers in the exercise: the value as a number (7:2 → 3,5), not as a fraction.
  if (numeric && lines?.length === 1 && nums?.[0] != null && Number.isFinite(Number(nums[0]))) {
    const v = Number(nums[0]);
    // Very large or very small numbers would be written wrong (1e+21, ≈ 0): not written by hand.
    if (Math.abs(v) >= 1e12 || (v !== 0 && Math.abs(v) < 1e-4)) return null;
    // Not exact with 4 decimals: the exact form when it is short (1/3, √2, 2√3), never "≈ …".
    if (Math.abs(Math.round(v * 1e4) / 1e4 - v) > 1e-9 && !lines[0].startsWith('@')) {
      const p = latexToPlain(lines[0]);
      if (p && p.length <= 16 && !/≈/.test(p)) return p;
    }
    return formatResult(v);
  }
  const parts = (lines ?? []).map((l) => (l.startsWith('@') ? (l.includes('|') ? l.split('|').slice(1).join('|') : null) : l)).filter((x): x is string => !!x)
    // "d/dx(…) = result", "∫… dx = result", "lim … = result": only what comes after the last "=".
    // A Taylor or MacLaurin polynomial (with its o(…)): what comes after the "=" too.
    .map((l) => ((/^\\(frac\{d|int|lim)/.test(l.trim()) || /o\\left\(/.test(l)) && l.includes('=') ? l.slice(l.lastIndexOf('=') + 1).trim() : l))
    // "= 14" (a derivative at a point): the value only.
    .map((l) => l.replace(/^=\s*/, ''));
  if (!parts.length || parts.length > 3) return null;
  // The value of a derivative at a point comes last and is what is asked.
  if (parts.length === 2 && (lines ?? [])[0]?.startsWith('\\frac{d') && (lines ?? [])[1]?.startsWith('=')) parts.splice(0, 1);
  const series = (lines ?? []).some((l) => /o\\left\(/.test(l));
  const p = parts.map(latexToPlain);
  if (p.some((x) => !x)) return null;
  const out = p.join('; ');
  return out.length > (series ? 64 : 40) ? null : out;
}
