// Functions drawn on the page: a small, safe reader of formulas like "sin x", "arctan(x)", "2x^2 - 1", "e^x",
// "|x|", "1/x", and the curve sampled into pieces (broken where it jumps, as tan x does).

type F = (x: number) => number;
const INVERSE: Record<string, (v: number) => number> = {
  sin: Math.asin, sen: Math.asin, cos: Math.acos, tan: Math.atan, tg: Math.atan, sinh: Math.asinh, cosh: Math.acosh, tanh: Math.atanh,
};
const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };
/** a^b, also for a negative base with an odd root (x^(1/3) of −8 is −2, as on paper). */
function pow(a: number, b: number): number {
  if (a < 0 && !Number.isInteger(b)) { const q = 1 / b, r = Math.round(q); if (Math.abs(q - r) < 1e-9 && r % 2 !== 0) return -Math.pow(-a, b); }
  return Math.pow(a, b);
}
const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan, cot: (v) => 1 / Math.tan(v), cotg: (v) => 1 / Math.tan(v),
  asin: Math.asin, arcsin: Math.asin, acos: Math.acos, arccos: Math.acos, atan: Math.atan, arctan: Math.atan, arctg: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sen: Math.sin,
  // log = natural logarithm, as in the calculator (log10 x, log2 x, log_3 x for other bases).
  ln: Math.log, log: Math.log, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, sign: Math.sign, sgn: Math.sign,
};

/** The formula as a function of x, or null when it cannot be read. */
export function parseFn(src: string): F | null {
  const s = src.toLowerCase().replace(/\s+/g, ' ').replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=\s*/, '')
    .replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^(' + [...m].map((c) => SUP[c]).join('') + ')')
    // x^{2}, e^{-x} (as LaTeX writes them)
    .replace(/[{]/g, '(').replace(/[}]/g, ')').trim();
  let i = 0;
  const peek = () => { while (s[i] === ' ') i++; return s[i]; };
  const word = () => { peek(); const m = /^[a-z]+/.exec(s.slice(i)); return m ? m[0] : ''; };
  // Grammar: sum := term (± term)*; term := unary ((*|/|implicit) unary)*; unary := -unary | power; power := atom (^ unary)?
  const sum = (): F => {
    let f = term();
    for (;;) {
      const c = peek();
      if (c === '+') { i++; const a = f, b = term(); f = (x) => a(x) + b(x); }
      else if (c === '-') { i++; const a = f, b = term(); f = (x) => a(x) - b(x); }
      else return f;
    }
  };
  const startsAtom = () => { const c = peek(); return c !== undefined && (/[0-9.(a-z]/.test(c)); }; // not "|": it closes |x|
  const term = (): F => {
    let f = unary();
    for (;;) {
      const c = peek();
      if (c === '*') { i++; const a = f, b = unary(); f = (x) => a(x) * b(x); }
      else if (c === '/') { i++; const a = f, b = unary(); f = (x) => a(x) / b(x); }
      else if (startsAtom()) { const a = f, b = unary(); f = (x) => a(x) * b(x); } // 2x, 3sin x, (x+1)(x-1)
      else return f;
    }
  };
  const unary = (): F => { if (peek() === '-') { i++; const a = unary(); return (x) => -a(x); } if (peek() === '+') { i++; return unary(); } return power(); };
  const power = (): F => {
    const a = atom();
    if (peek() === '^') { i++; const b = unary(); return (x) => pow(a(x), b(x)); }
    return a;
  };
  const atom = (): F => {
    const c = peek();
    if (c === '(') { i++; const f = sum(); if (peek() !== ')') throw new Error('('); i++; return f; }
    if (c === '|') { i++; const f = sum(); if (peek() !== '|') throw new Error('|'); i++; return (x) => Math.abs(f(x)); }
    const num = /^\d+(?:[.,]\d+)?|^[.,]\d+/.exec(s.slice(i));
    if (num) { i += num[0].length; const v = parseFloat(num[0].replace(',', '.')); return () => v; }
    // Logarithm in another base: log_3 x, log_(5) x, log3 x.
    const lb = /^log_?\(?(\d+(?:[.,]\d+)?)\)?/.exec(s.slice(i));
    if (lb) {
      i += lb[0].length;
      const base = parseFloat(lb[1].replace(',', '.'));
      const arg = peek() === '(' ? atom() : power();
      return (x) => Math.log(arg(x)) / Math.log(base);
    }
    const w = word();
    if (!w) throw new Error('?');
    // The longest known name at this point (so "sinx" is sin(x), "xsin" is x·sin, "pix" is π·x).
    for (const n of Object.keys(FUNCS).sort((a, b) => b.length - a.length)) {
      if (w.startsWith(n)) {
        i += n.length;
        const fn = FUNCS[n];
        // sin^2 x; sin^-1 x is arcsin x
        let pw: F | null = null;
        if (peek() === '^' && /^\^\s*\(?\s*-\s*1\s*\)?/.test(s.slice(i)) && INVERSE[n]) {
          i += (/^\^\s*\(?\s*-\s*1\s*\)?/.exec(s.slice(i)) as RegExpExecArray)[0].length;
          const inv = INVERSE[n];
          const arg = peek() === '(' ? atom() : power();
          return (x) => inv(arg(x));
        }
        if (peek() === '^') { i++; pw = atom(); }
        const arg = peek() === '(' ? atom() : power();
        return pw ? (x) => Math.pow(fn(arg(x)), pw!(x)) : (x) => fn(arg(x));
      }
    }
    if (w.startsWith('pi')) { i += 2; return () => Math.PI; }
    if (w[0] === 'x') { i += 1; return (x) => x; }
    if (w[0] === 'e') { i += 1; return () => Math.E; }
    throw new Error(w);
  };
  try {
    if (!s) return null;
    const f = sum();
    if (peek() !== undefined) return null;
    // It must give numbers somewhere.
    if (![0.5, 1, 2, -1].some((x) => Number.isFinite(f(x)))) return null;
    return f;
  } catch { return null; }
}

/**
 * The curve of f for x in [x0, x1], scaled into the box (page units), as pieces of [x, y] points: broken where f is
 * not defined or jumps (asymptotes). y range: from the values, leaving out the extreme ones near asymptotes.
 */
export function plotFn(f: F, x0: number, x1: number, box: { x0: number; y0: number; x1: number; y1: number }, yRange?: [number, number]) {
  if (!(x1 > x0)) [x0, x1] = x1 < x0 ? [x1, x0] : [x0 - 1, x0 + 1]; // an empty range would give no curve (NaN)
  const n = 600, xs: number[] = [], ys: number[] = [];
  for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n; xs.push(x); ys.push(f(x)); }
  let ya: number, yb: number;
  if (yRange) [ya, yb] = yRange;
  else {
    const ok = ys.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    if (!ok.length) return { pieces: [] as [number, number][][], y0: -1, y1: 1 };
    ya = ok[Math.floor(ok.length * 0.03)]; yb = ok[Math.ceil(ok.length * 0.97) - 1];
    if (yb - ya < 1e-9) { ya -= 1; yb += 1; }
    const pad = (yb - ya) * 0.08; ya -= pad; yb += pad;
  }
  const W = box.x1 - box.x0, H = box.y1 - box.y0;
  const px = (x: number) => box.x0 + ((x - x0) / (x1 - x0)) * W;
  const py = (y: number) => box.y1 - ((y - ya) / (yb - ya)) * H;
  const pieces: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const y = ys[k];
    const inside = Number.isFinite(y) && y >= ya - (yb - ya) * 0.5 && y <= yb + (yb - ya) * 0.5;
    const jump = k > 0 && Number.isFinite(ys[k - 1]) && Math.abs(y - ys[k - 1]) > (yb - ya) * 0.8;
    if (!inside || jump) { if (cur.length > 1) pieces.push(cur); cur = []; if (!inside) continue; }
    cur.push([px(xs[k]), Math.min(box.y1 + H * 0.02, Math.max(box.y0 - H * 0.02, py(y)))]);
  }
  if (cur.length > 1) pieces.push(cur);
  // Fewer points where the curve is straight (lighter strokes).
  const thin = (p: [number, number][]) => p.filter((q, k) => k === 0 || k === p.length - 1 || k % 2 === 0);
  return { pieces: pieces.map(thin), y0: ya, y1: yb };
}
