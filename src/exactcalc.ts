import { locale } from './i18n';
// Exact arithmetic for calculations written by hand (1.9.03): numbers, + − · : /, powers, brackets and
// fractions are worked out at once, on the device, with whole numbers of any size (no rounding).
// A result that is not a short decimal stays a simplified fraction (1/3), never "≈ 0,3333".

export interface Frac { n: bigint; d: bigint }

const abs = (a: bigint) => (a < 0n ? -a : a);
function gcd(a: bigint, b: bigint): bigint { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; }
export function frac(n: bigint, d: bigint = 1n): Frac {
  if (d === 0n) throw new Error('div0');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const add = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Frac, b: Frac) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
const div = (a: Frac, b: Frac) => frac(a.n * b.d, a.d * b.n);
const LIMIT = 10n ** 60n;
const tooBig = (f: Frac) => abs(f.n) > LIMIT || f.d > LIMIT;

/** Whole k-th root of a non-negative whole number, or null when it is not exact. */
function iroot(x: bigint, k: number): bigint | null {
  if (x < 0n) return null;
  if (x < 2n) return x;
  const g = Math.round(Math.pow(Number(x), 1 / k));
  if (!Number.isFinite(g) || g > 1e15) return null;
  const r = BigInt(g);
  for (const c of [r - 1n, r, r + 1n]) if (c >= 0n && c ** BigInt(k) === x) return c;
  return null;
}
function power(a: Frac, e: Frac): Frac {
  if (e.d > 12n) throw new Error('inexact');
  if (abs(e.n) > 400n) throw new Error('big');
  let b = a;
  if (e.d !== 1n) {
    const k = Number(e.d);
    const neg = b.n < 0n;
    if (neg && k % 2 === 0) throw new Error('inexact');
    const rn = iroot(abs(b.n), k), rd = iroot(b.d, k);
    if (rn === null || rd === null) throw new Error('inexact');
    b = frac(neg ? -rn : rn, rd);
  }
  const p = abs(e.n);
  let out = frac(b.n ** p, b.d ** p);
  if (e.n < 0n) out = div(frac(1n), out);
  return out;
}

type Tok = { k: 'num'; v: Frac } | { k: 'op'; v: string } | { k: '(' } | { k: ')' } | { k: 'sqrt' } | { k: 'fn'; v: 'log' | 'ln' | 'exp'; b?: number } | { k: 'const'; v: 'e' | 'pi' };

function parseNumber(s: string): Frac {
  const [i, f = ''] = s.split('.');
  return frac(BigInt((i || '0') + f), 10n ** BigInt(f.length));
}

function tokens(src: string): Tok[] | null {
  const t = src.replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/[×·⋅•∙✕*]/g, '*').replace(/[÷:]/g, '/')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\[/g, '(').replace(/\]/g, ')');
  const out: Tok[] = [];
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    // Where the comma is the decimal mark, "1.000" and "12.500,5" are thousands with dots ("0.001" is a decimal: no
    // thousands start with 0; it gave log10(0,001) = 0 on the tablet).
    const th = commaDecimal() ? /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?(?![\d.])/.exec(t.slice(i)) : null;
    if (th) { out.push({ k: 'num', v: parseNumber(th[0].replace(/\./g, '').replace(',', '.')) }); i += th[0].length; continue; }
    const m = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(t.slice(i));
    if (m) { out.push({ k: 'num', v: parseNumber(m[1].replace(',', '.')) }); i += m[1].length; continue; }
    if (t.startsWith('sqrt', i)) { out.push({ k: 'sqrt' }); i += 4; continue; }
    // Logarithms (log and ln are the natural one, as in the calculator and the graphs; log10, log_2… other bases),
    // e and π. Sines and cosines stay with the math engine (degrees or radians).
    const lb = /^log_?(\d+)(?=\()/i.exec(t.slice(i));
    if (lb) { const b = +lb[1]; if (b < 2) return null; out.push({ k: 'fn', v: 'log', b }); i += lb[0].length; continue; }
    const w = /^(log|ln|exp|pi|e)(?![a-z])/i.exec(t.slice(i));
    if (w) { const n = w[1].toLowerCase(); out.push(n === 'pi' || n === 'e' ? { k: 'const', v: n } : { k: 'fn', v: n as 'log' | 'ln' | 'exp' }); i += n.length; continue; }
    if (c === 'π') { out.push({ k: 'const', v: 'pi' }); i++; continue; }
    if (c === '√') { out.push({ k: 'sqrt' }); i++; continue; }
    if ('+-*/^'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    if (c === '(') { out.push({ k: '(' }); i++; continue; }
    if (c === ')') { out.push({ k: ')' }); i++; continue; }
    return null; // a letter or anything else: not a plain calculation
  }
  // Writing side by side multiplies: 2(3+1), (1+1)(2+2), 3√4.
  const res: Tok[] = [];
  for (const tk of out) {
    const prev = res[res.length - 1];
    if (prev && (prev.k === 'num' || prev.k === ')' || prev.k === 'const') && (tk.k === '(' || tk.k === 'sqrt' || tk.k === 'fn' || tk.k === 'const' || (tk.k === 'num' && prev.k !== 'num'))) res.push({ k: 'op', v: '*' });
    res.push(tk);
  }
  return res;
}

/** expr := term (('+'|'-') term)*; term := unary (('*'|'/') unary)*; unary := '-' unary | pow; pow := atom ('^' unary)? */
function evaluate(tk: Tok[]): Frac {
  let p = 0;
  const peek = () => tk[p];
  const isOp = (v: string) => { const x = peek(); return !!x && x.k === 'op' && x.v === v; };
  const expr = (): Frac => {
    let v = term();
    while (isOp('+') || isOp('-')) { const o = (tk[p++] as { v: string }).v; const r = term(); v = o === '+' ? add(v, r) : sub(v, r); }
    return v;
  };
  const term = (): Frac => {
    let v = unary();
    while (isOp('*') || isOp('/')) { const o = (tk[p++] as { v: string }).v; const r = unary(); v = o === '*' ? mul(v, r) : div(v, r); if (tooBig(v)) throw new Error('big'); }
    return v;
  };
  const unary = (): Frac => {
    if (isOp('-')) { p++; const v = unary(); return frac(-v.n, v.d); }
    if (isOp('+')) { p++; return unary(); }
    return pow();
  };
  const pow = (): Frac => {
    const b = atom();
    if (isOp('^')) { p++; const v = power(b, unary()); if (tooBig(v)) throw new Error('big'); return v; }
    return b;
  };
  const atom = (): Frac => {
    const x = tk[p++];
    if (!x) throw new Error('end');
    if (x.k === 'num') return x.v;
    if (x.k === 'sqrt') return power(atom(), frac(1n, 2n));
    if (x.k === 'fn') return exactLog(x.v, atom(), x.b);
    if (x.k === 'const') throw new Error('inexact');
    if (x.k === '(') { const v = expr(); if (tk[p++]?.k !== ')') throw new Error('bracket'); return v; }
    throw new Error('syntax');
  };
  const v = expr();
  if (p !== tk.length) throw new Error('syntax');
  return v;
}

/** log in base b of a power of b (log10(1000) = 3, log2(1/8) = −3) and ln 1 = 0 are exact; any other value is not. */
function exactLog(f: 'log' | 'ln' | 'exp', a: Frac, b?: number): Frac {
  if (f === 'exp') { if (a.n === 0n) return frac(1n); throw new Error('inexact'); }
  if (a.n <= 0n) throw new Error('domain');
  if (a.n === 1n && a.d === 1n) return frac(0n);
  if (!b) throw new Error('inexact');
  const B = BigInt(b);
  const pw = (x: bigint) => { let k = 0; while (x > 1n && x % B === 0n) { x /= B; k++; } return x === 1n ? k : -1; };
  if (a.d === 1n) { const k = pw(a.n); if (k >= 0) return frac(BigInt(k)); }
  if (a.n === 1n) { const k = pw(a.d); if (k >= 0) return frac(BigInt(-k)); }
  throw new Error('inexact');
}

/** The same calculations as a decimal number, for logarithms, e and π whose value is not exact (e² = 7,3891). */
export function approxCalc(raw: string): number | null {
  const s = raw.trim().replace(/=\s*\??\s*$/, '');
  if (!s || s.length > 120 || s.includes('=')) return null;
  const tk = tokens(s);
  if (!tk || !tk.some((t) => t.k === 'fn' || t.k === 'const')) return null;
  let p = 0;
  const isOp = (v: string) => { const x = tk[p]; return !!x && x.k === 'op' && x.v === v; };
  const expr = (): number => { let v = term(); while (isOp('+') || isOp('-')) { const o = (tk[p++] as { v: string }).v; const r = term(); v = o === '+' ? v + r : v - r; } return v; };
  const term = (): number => { let v = unary(); while (isOp('*') || isOp('/')) { const o = (tk[p++] as { v: string }).v; const r = unary(); v = o === '*' ? v * r : v / r; } return v; };
  const unary = (): number => { if (isOp('-')) { p++; return -unary(); } if (isOp('+')) { p++; return unary(); } return pw(); };
  const pw = (): number => { const b = atom(); if (isOp('^')) { p++; return Math.pow(b, unary()); } return b; };
  const atom = (): number => {
    const x = tk[p++];
    if (!x) throw new Error('end');
    if (x.k === 'num') return Number(x.v.n) / Number(x.v.d);
    if (x.k === 'const') return x.v === 'e' ? Math.E : Math.PI;
    if (x.k === 'sqrt') return Math.sqrt(atom());
    if (x.k === 'fn') { const a = atom(); return x.v === 'exp' ? Math.exp(a) : x.b ? Math.log(a) / Math.log(x.b) : Math.log(a); }
    if (x.k === '(') { const v = expr(); if (tk[p++]?.k !== ')') throw new Error('bracket'); return v; }
    throw new Error('syntax');
  };
  try { const v = expr(); return p === tk.length && Number.isFinite(v) && Math.abs(v) < 1e15 ? v : null; } catch { return null; }
}

export interface Exact { value: Frac; /** Something to do was there (not just a number copied out). */ op: boolean }

/** A calculation with numbers only, worked out exactly; null when it has letters, is not exact, or is wrong. */
export function exactCalc(raw: string): Exact | null {
  const s = raw.trim().replace(/=\s*\??\s*$/, '');
  if (!s || s.length > 120 || s.includes('=')) return null;
  const tk = tokens(s);
  if (!tk || !tk.length) return null;
  const op = tk.some((t) => t.k === 'op' && !(t.v === '-' && tk.indexOf(t) === 0)) || tk.some((t) => t.k === 'sqrt' || t.k === 'fn');
  try { return { value: evaluate(tk), op }; } catch { return null; }
}

/** The value as a decimal number (for "In numero"). */
export const toNumber = (f: Frac) => Number(f.n) / Number(f.d);

/** Whole, or a decimal that ends within 6 digits (1/8 = 0,125); 1/3 does not. */
export function decimalDigits(f: Frac): number | null {
  let d = f.d, k2 = 0, k5 = 0;
  while (d % 2n === 0n) { d /= 2n; k2++; }
  while (d % 5n === 0n) { d /= 5n; k5++; }
  if (d !== 1n) return null;
  const k = Math.max(k2, k5);
  return k <= 6 ? k : null;
}

/** The decimal mark of the app's language (not the device's): 0,5 in Italian. */
const commaDecimal = () => { try { return (0.5).toLocaleString(locale()).includes(','); } catch { return true; } };
const sep = () => (commaDecimal() ? ',' : '.');
const minus = (s: string) => s.replace(/^-/, '−');

/** Exact decimal text of a value that has one (0,125), with the decimal comma. */
function exactDecimal(f: Frac, k: number): string {
  const neg = f.n < 0n, n = abs(f.n) * 10n ** BigInt(k) / f.d;
  const s = n.toString().padStart(k + 1, '0');
  const out = k ? `${s.slice(0, -k)}${sep()}${s.slice(-k)}` : s;
  return (neg ? '−' : '') + out;
}

/** "Frazione" (1/3, exact) or "numero" (0,3333: rounded to 4 decimals, written without "≈"). */
/** auto: a fraction when the exercise has one or the decimal does not end, otherwise the decimal;
 *  fraction / number: always that one (chosen in Settings or on the result itself). */
export type ResultForm = 'auto' | 'fraction' | 'number';
export const getResultForm = (): ResultForm => { try { const v = localStorage.getItem('resultForm'); return v === 'number' || v === 'fraction' ? v : 'auto'; } catch { return 'auto'; } };
export const setResultForm = (f: ResultForm) => { try { localStorage.setItem('resultForm', f); } catch { /* ignore */ } };

/** How a value is written: whole or short decimal as it is, otherwise a simplified fraction (or rounded number). */
export function formatExact(f: Frac, form: ResultForm = getResultForm()): string {
  if (f.d === 1n) return minus(f.n.toString());
  const k = decimalDigits(f);
  if (form === 'fraction') return `${minus(f.n.toString())}/${f.d.toString()}`;
  if (k !== null) return exactDecimal(f, k);
  if (form === 'number') return formatNumber(toNumber(f));
  return `${minus(f.n.toString())}/${f.d.toString()}`;
}
/** The other way of writing a value that is not whole (fraction ⇄ number); null when there is only one. */
export function otherForm(f: Frac, shown: string): string | null {
  if (f.d === 1n) return null;
  const fr = `${minus(f.n.toString())}/${f.d.toString()}`;
  const num = decimalDigits(f) !== null ? exactDecimal(f, decimalDigits(f)!) : formatNumber(toNumber(f));
  return shown === fr ? num : fr;
}
/** A number rounded to 4 decimals with the decimal comma, never with "≈". */
export function formatNumber(v: number): string {
  const r = Math.round(v * 1e4) / 1e4;
  return (Object.is(r, -0) ? '0' : String(r)).replace('.', sep()).replace('-', '−');
}

/** What is written after the "=": one form only (1.9.03, Ia: never "1/2 = 0,5"). A fraction in the exercise (3/6)
 *  gives a simplified fraction, unless numbers were chosen; other results as formatExact. */
export function resultText(f: Frac, fractionInExercise: boolean, form: ResultForm = getResultForm()): string {
  if (fractionInExercise && f.d !== 1n && form === 'auto') return `${minus(f.n.toString())}/${f.d.toString()}`;
  return formatExact(f, form);
}
/** Is this written form the fraction (and not the number)? */
export const isFractionForm = (shown: string) => /^−?\d+\/\d+$/.test(shown.trim());
