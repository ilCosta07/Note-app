// "Calcoli vivi": a simple calculation written by hand (one operation between two numbers, like 12×4 = or 7:2 =)
// gets its result written right after the "=" in your handwriting. Anything longer gets the Solve button instead.

/** On by default; Settings → Scrittura intelligente. */
export const getLiveCalc = () => { try { return localStorage.getItem('liveCalc') !== '0'; } catch { return true; } };
export const setLiveCalc = (on: boolean) => { try { localStorage.setItem('liveCalc', on ? '1' : '0'); } catch { /* ignore */ } };

const NUM = '(-?\\d+(?:[.,]\\d+)?)';
const ONE_OP = new RegExp(`^${NUM}([+\\-−–×x*·:÷/^])${NUM}(=?)$`, 'i');

export interface Quick { a: number; op: string; b: number; equals: boolean; value: number }

/** One operation between two numbers (with or without the "=" at the end); null for anything else. */
export function quickCalc(raw: string): Quick | null {
  const t = raw.replace(/\s+/g, '').replace(/²$/, '^2');
  const m = t.match(ONE_OP);
  if (!m) return null;
  const a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[3].replace(',', '.'));
  const op = m[2];
  let value: number;
  if (op === '+') value = a + b;
  else if ('-−–'.includes(op)) value = a - b;
  else if ('×x*·'.includes(op.toLowerCase())) value = a * b;
  else if (':÷/'.includes(op)) { if (b === 0) return null; value = a / b; }
  else { if (Math.abs(b) > 64) return null; value = Math.pow(a, b); }
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) return null;
  return { a, op, b, equals: m[4] === '=', value };
}

/** A number as it is written by hand here: decimal comma, at most 4 decimals ("≈" when rounded). */
export function formatResult(v: number, decimalSep = (0.5).toLocaleString().includes(',') ? ',' : '.'): string {
  const r = Math.round(v * 1e4) / 1e4;
  const exact = Math.abs(r - v) < 1e-9;
  const s = String(r).replace('.', decimalSep).replace('-', '−');
  return (exact ? '' : '≈ ') + s;
}

/** A result of the math engine (LaTeX) as plain text that can be written by hand; null if it is too complex. */
export function latexToPlain(tex: string): string | null {
  let t = tex
    .replace(/\\left|\\right|\\,|\\;|\\!|\\displaystyle/g, '')
    .replace(/\\cdot|\\times/g, '·')
    .replace(/\\pi/g, 'π')
    .replace(/\\approx/g, '≈')
    .replace(/\\leq?/g, '≤').replace(/\\geq?/g, '≥')
    // Squares and cubes first, so a fraction like \frac{x^{3}}{3} has no braces left inside.
    .replace(/\^\{?2\}?/g, '²').replace(/\^\{?3\}?/g, '³');
  // \frac{a}{b} → a/b (with brackets when a or b has an operation), innermost first.
  for (let i = 0; i < 6 && /\\frac/.test(t); i++) {
    t = t.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a: string, b: string) => `${/[+\-−·]/.test(a) ? `(${a})` : a}/${/[+\-−·/]/.test(b) ? `(${b})` : b}`);
  }
  t = t.replace(/\\sqrt\{([^{}]*)\}/g, (_, a: string) => (/^[\w.,]+$/.test(a) ? `√${a}` : `√(${a})`))
    .replace(/\^\{?2\}?/g, '²').replace(/\^\{?3\}?/g, '³')
    .replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  if (/\\|\^|_/.test(t) || t.length > 40) return null;
  return t.replace(/(\d)\.(\d)/g, (0.5).toLocaleString().includes(',') ? '$1,$2' : '$1.$2').replace(/-/g, '−');
}

/** The result lines of the math engine as one short plain text ("x = 2; x = −3"), or null if not writable. */
export function resultPlain(lines?: string[], nums?: (string | null)[], numeric = false): string | null {
  // Only numbers in the exercise: the value as a number (7:2 → 3,5), not as a fraction.
  if (numeric && lines?.length === 1 && nums?.[0] != null && Number.isFinite(Number(nums[0]))) return formatResult(Number(nums[0]));
  const parts = (lines ?? []).map((l) => (l.startsWith('@') ? (l.includes('|') ? l.split('|').slice(1).join('|') : null) : l)).filter((x): x is string => !!x)
    // "d/dx(…) = result", "∫… dx = result", "lim … = result": only what comes after the last "=".
    .map((l) => (/^\\(frac\{d|int|lim)/.test(l.trim()) && l.includes('=') ? l.slice(l.lastIndexOf('=') + 1).trim() : l));
  if (!parts.length || parts.length > 3) return null;
  const p = parts.map(latexToPlain);
  if (p.some((x) => !x)) return null;
  const out = p.join('; ');
  return out.length > 40 ? null : out;
}
