// What a handwritten exercise asks, when it is written the way it is on paper: "d/dx x^3" (derivative), "∫ x^2 dx" or
// "∫_0^1 x^2 dx" (integral, with or without bounds), "lim x→0 sin(x)/x" (limit), f′(x) after f(x) = … (derivative),
// (x³ − x)′, F(x) after f(x) = … or "primitiva di …" (primitive), "Taylor …" / "MacLaurin …" (series).
// The math engine gets the right operation instead of reading the signs as ordinary letters.
import type { CasRequest } from './cas';

export type Intent = Pick<CasRequest, 'op' | 'input' | 'var' | 'a' | 'b' | 'point' | 'order' | 'what'>;

/** Outer brackets around the whole expression are dropped, but not in "(a)/(b)". */
function clean(s: string) {
  const t = s.trim();
  if (!t.startsWith('(') || !t.endsWith(')')) return t;
  let d = 0;
  for (let i = 0; i < t.length; i++) { if (t[i] === '(') d++; else if (t[i] === ')') { d--; if (d === 0 && i < t.length - 1) return t; } }
  return t.slice(1, -1).trim();
}
/** One bound of an integral: {…}, (…) or a single number / letter / ∞ written right after _ or ^. */
function bound(t: string, i: number): [string, number] | null {
  while (t[i] === ' ') i++;
  const open = t[i];
  if (open === '{' || open === '(') {
    const close = open === '{' ? '}' : ')';
    let d = 0;
    for (let j = i; j < t.length; j++) { if (t[j] === open) d++; else if (t[j] === close && !--d) return [t.slice(i + 1, j).trim(), j + 1]; }
    return null;
  }
  const m = /^(-?(?:\d+(?:[.,]\d+)?|pi|π|oo|∞|e|[a-z]))/i.exec(t.slice(i));
  return m ? [m[1], i + m[1].length] : null;
}
const inf = (p: string) => p.replace(/^\+?(∞|inf(inity)?|infinito)$/i, 'oo').replace(/^-(∞|inf(inity)?|infinito)$/i, '-oo').replace(/,/g, '.');
/** The variable of an expression: x if it is there, otherwise the first single letter that is not a known name. */
function varOf(e: string) {
  const s = e.replace(/\b(?:sqrt|pi|sin|sen|cos|tan|tg|log\d*|ln|exp|arc\w+|e)\b/g, ' ');
  if (/x/.test(s)) return 'x';
  return /([a-df-z])/i.exec(s)?.[1]?.toLowerCase() ?? 'x';
}
/** A function body written in a hurry: "si n(", "c^os(", "s^in(" are sin(, cos(; "x2" at the end of a term is x². */
function tidyBody(body: string, x: string): string {
  return body
    .replace(/(?<![a-z])(s\s*\^?\s*i\s*\^?\s*n|c\s*\^?\s*o\s*\^?\s*s|t\s*\^?\s*a\s*\^?\s*n|l\s*\^?\s*n|l\s*o\s*g|e\s*x\s*p)\s*(?=\()/g, (q) => q.replace(/[\s^]+/g, ''))
    .replace(new RegExp(`(?<![a-z])${x}\\s*([2-9])(?![\\d.,])`, 'g'), `${x}^$1`);
}
const PRIME = "'’′";

/** A word as the reader may split it ("prim itiva", "Tay lor"): spaces allowed between its letters. */
const spaced = (w: string) => [...w].join('\\s?');
const WORDS: [RegExp, string][] = [['primitiva', 'primitiva '], ['primitive', 'primitive '], ['derivata', 'derivata '], ['taylor', 'Taylor '], ['maclaurin', 'MacLaurin '], ['ordine', ' ordine ']]
  .map(([w, to]) => [new RegExp(spaced(w) + '(?:\\s?' + spaced('di') + '(?=\\s?[\\d(a-z]))?', 'gi'), to]);
/** Words of an exercise put back together, with a space after them (the reader may glue or split them). */
function words(t: string) {
  let s = t;
  for (const [re, to] of WORDS) s = s.replace(re, (m) => (/d\s?i$/i.test(m) ? `${to.trim()} di ` : to));
  // "in x = 1" glued to what comes before or after (e^xin x=1).
  return s.replace(/(?<=[\w)\s])i\s?n\s?(?=[a-z]\s*=)/gi, ' in ').replace(/\s+/g, ' ').trim();
}

export function mathIntent(raw: string): Intent | null {
  let t = raw.trim().replace(/\s+/g, ' ').replace(/=\s*\??\s*$/, '').trim();
  if (/[a-z]{4}/i.test(t.replace(/\s/g, ''))) t = words(t);
  if (!t) return null;
  // A number with its base (0b1011, 1011₂, 0x1F, 1F₁₆, "13 → bin"): the base converter.
  if (/^(?:0[bxo][0-9a-f]+|[0-9a-f]+\s*[₂₈]|[0-9a-f]+\s*₁[₀₆]|\(?[0-9a-f]+\)?_\(?(?:2|8|16)\)?|[-−]?\d+\s*(?:→|->)\s*(?:bin|oct|hex|dec)\w*)$/i.test(t)) return { op: 'bases', input: t.replace(/\s*(?:→|->).*$/, '') } as unknown as Intent;
  // d/dx read as two lines ("d sin(x); dx"): the top one is d and the function, the bottom one d and the variable.
  const dl = t.match(/^[d∂]\s+(.+?)\s*;\s*d\s*([a-z])$/i);
  if (dl) return { op: 'diff', input: clean(dl[1]), var: dl[2].toLowerCase() };
  // Several lines (f(x) = …; f′(x)): what the last one asks, with the definitions written above it.
  const rows = t.split(/\s*;\s*/).filter(Boolean);
  if (rows.length > 1) {
    const last = rows[rows.length - 1];
    const defs = rows.slice(0, -1);
    // f′(x), f''(x), y′, f'(2): the derivative of what f (or y) was said to be. F(x): its primitive.
    const pm = new RegExp(`^([a-zA-Z])\\s*([${PRIME}]+|[1l/,]{1,2}(?=\\s*\\(|$))\\s*(?:\\(\\s*([^)]*)\\s*\\))?$`).exec(last);
    const fm = /^([A-Z])\s*\(\s*([a-z])\s*\)$/.exec(last);
    for (const d of defs.reverse()) {
      const dm = /^([a-zA-Z])\s*(?:\(\s*([a-z])\s*\))?\s*=\s*(.+)$/.exec(d);
      if (!dm) continue;
      const [, name, v, body] = dm;
      const x = v || varOf(body);
      if (pm && pm[1] === name) {
        const order = /^[1l/,]+$/.test(pm[2]) ? pm[2].length : [...pm[2]].length;
        return { op: 'diff', input: clean(body), var: x, order: Math.min(order, 3), ...(pm[3] && pm[3] !== x ? { point: pm[3] } : {}) };
      }
      if (fm && fm[1] === name.toUpperCase() && name === name.toLowerCase()) return { op: 'integrate', input: clean(body), var: fm[2] };
    }
    return mathIntent(last);
  }
  // The derivative written as f′(x) followed by the function, on one line: "f'(x) x³+2x", "f'(x) = x² sin(x)",
  // "y' = x² + 5x", "f''(x) x⁴"; f'(2) x³: the derivative at 2.
  {
    // The prime read as 1, l, / or a comma before the bracket, or slipped inside it ("f('x)").
    const t1 = t.replace(/^([a-zA-Z])\s*(['’′])\s*[1l/,](?=\s*\()/, '$1$2$2').replace(/^([a-zA-Z])\s*\(\s*(['’′]+)\s*/, '$1$2(').replace(/^([a-zA-Z])\s*[1l/,](?=\s*\(\s*[a-z]\s*\))/, "$1'")
      // A small raised tick taken for an exponent: "f^1(x)", "f^,(x)", "f^(11)(x)" (f″).
      .replace(/^([a-zA-Z])\s*\^\s*\(?\s*([1l/,'’′]{1,2})\s*\)?(?=\s*\(\s*[\w.]+\s*\))/, (_m, f: string, p: string) => f + "'".repeat(p.length));
    const fp = new RegExp(`^([a-zA-Z])\\s*([${PRIME}]+)\\s*(?:\\(\\s*([^()]*?)\\s*\\))?\\s*(?:=\\s*)?(.+)$`).exec(t1);
    if (fp && /[a-z]/i.test(fp[4]) && !/=/.test(fp[4]) && !/^\(\s*[\w.]*\s*\)$/.test(fp[4].trim())) {
      const inner = fp[3] ?? '';
      const v = /^[a-z]$/i.test(inner) ? inner.toLowerCase() : null;
      // Written in a hurry: "x3" is x³ (an exponent the reader put on the line), "si n(" is sin(.
      const raw = fp[4].trim();
      const x = v ?? varOf(raw);
      const body = tidyBody(raw, x);
      const order = Math.min(3, [...fp[2]].length);
      return { op: 'diff', input: clean(body), var: x, order, ...(inner && !v ? { point: inner } : {}) };
    }
  }
  // Derivative: d/dx f, d²/dx² f, (d/dx) f
  let m = t.replace(/^\(\s*(d\s*\^?\s*[23²³]?)\s*\/\s*\(?\s*(d\s*[a-z]\s*(?:\^?\s*[23²³])?)\s*\)?\s*\)/i, '$1/$2 ').match(/^d\s*(?:\^?\s*([23²³]))?\s*\/\s*d\s*([a-z])\s*(?:\^?\s*[23²³])?\s*(.+)$/i);
  if (m) {
    const order = m[1] ? ({ '2': 2, '²': 2, '3': 3, '³': 3 } as Record<string, number>)[m[1]] : 1;
    // d/dr x³, d/dy sin(x): the x of dx misread. The variable of the function, when it has only one.
    let v = m[2].toLowerCase();
    const vars = new Set(m[3].replace(/\b(?:sin|cos|tan|cot|ln|log|exp|sqrt|pi|arcsin|arccos|arctan)\b/g, '').replace(/\be\b/g, '').match(/[a-z]/gi)?.map((c) => c.toLowerCase()) ?? []);
    if (!vars.has(v)) { if (vars.size === 1) v = [...vars][0]; else return null; }
    return { op: 'diff', input: clean(m[3]), var: v, order };
  }
  // (x³ − x)′ or (…)'': the derivative of what is in brackets.
  m = new RegExp(`^(\\(.+\\))\\s*([${PRIME}]+)$`).exec(t);
  if (m && clean(m[1]) !== m[1]) return { op: 'diff', input: clean(m[1]), var: varOf(m[1]), order: Math.min(3, [...m[2]].length) };
  // "derivata di …", "D(…)", "D[…]" or "D " + an expression with a variable and an operation (x^2, sin x…):
  // words that just start with a D ("Domani", "Dante", "Data 12/3") are not derivatives.
  m = t.match(/^derivata\s+(?:prima\s+|seconda\s+)?(?:di\s+)?(.+)$/i) ?? t.match(/^D\s*([([].+)$/);
  if (!m) { const d = t.match(/^D\s+(.+)$/); if (d && /[a-z]/i.test(d[1]) && /[\^+\-−*/·×()²³√]|\b(?:sin|cos|tan|ln|log|exp|sqrt)\b/i.test(d[1])) m = d; }
  if (m) return { op: 'diff', input: clean(m[1]), ...(/^derivata\s+seconda/i.test(t) ? { order: 2 } : {}) };
  // Primitive: "primitiva di …", "primitive di …", "trova la primitiva di …"
  m = t.match(/^(?:(?:trova|calcola)\s+(?:la\s+|le\s+)?)?primitiv[ae]\s+(?:di\s+)?(.+)$/i);
  if (m) return { op: 'integrate', input: clean(m[1].replace(/\s*d\s*([a-z])$/, '')), var: /d\s*([a-z])$/.exec(m[1])?.[1] ?? varOf(m[1]) };
  // Integral: ∫ or "int", optional bounds (_a^b, _{a}^{b}, _(a)^(b)), body, d<var> (missing: the variable of the body).
  // (The sign read as S or J by the reader; the d of dx as a 0 or ∂.)
  m = /^(?:∫|int(?:egrale)?\b(?:\s+(?:di|of)\b)?|[SJ](?=\s*[\w(].*[d0∂]\s*[a-z]$)(?!in\b|in\())\s*/.exec(t) ?? /^(?:∫|int(?:egrale)?\b(?:\s+(?:di|of)\b)?)\s*/i.exec(t);
  if (m) {
    let i = m[0].length, a: string | undefined, b: string | undefined;
    if (t[i] === '_') { const lo = bound(t, i + 1); if (lo) { i = lo[1]; while (t[i] === ' ') i++; if (t[i] === '^') { const hi = bound(t, i + 1); if (hi) { a = lo[0]; b = hi[0]; i = hi[1]; } } } }
    const rest = t.slice(i).trim();
    const dm = /^(.*?)\s*[d0∂]\s*([a-z])$/i.exec(rest);
    const body = dm ? dm[1] : rest;
    if (body && b !== '?') return { op: 'integrate', input: clean(body.replace(/^\*\s*/, '')), var: (dm?.[2] ?? varOf(body)).toLowerCase(), ...(a !== undefined && b !== undefined ? { a: inf(a), b: inf(b) } : {}) };
  }
  // Limit: lim x→a f, lim_{x->a} f, lim x to a f
  // (The arrow written by hand is often read as a plain dash: "lim x-0 sin(x)/x".)
  // Written in a hurry, the parts run together ("limx→0(1-cos(x))/x^2"): the point is only a number, ∞ or a
  // constant, and what follows it is the function. "l im" is lim, the x read as × (*), the 0 read as o.
  {
    const lt = t.replace(/^l\s*i\s*m(?=\s*[_{(a-z*×→-])/i, 'lim').replace(/^lim\s*[*×](?=\s*(?:->|→|-))/, 'lim x');
    m = lt.match(/^lim\s*_?\s*\{?\s*([a-z])\s*(?:->|→|—>|-+>?|—|–|to\b|tende a)\s*[*×]?\s*([+-]?\s*(?:\d+(?:[.,]\d+)?|∞|oo|inf(?:inity|inito)?|pi|π|e\b|o(?![a-z])|o(?=\(|sin|cos|tan|ln|log|sqrt|e\^))|[+-]?∞)\s*[+-]?\s*\}?\s*(.+)$/i);
    if (m) {
      const pt = m[2].replace(/\s+/g, '').replace(/^([+-]?)o$/i, '$10').replace(/^π$/, 'pi');
      const x = m[1].toLowerCase();
      return { op: 'limit', input: clean(tidyBody(m[3].replace(/^[*^]\s*/, ''), x)), var: x, point: inf(pt) };
    }
  }
  // A function to draw: "y = x^2 - 1", "f(x) = sin(x)": the graph (the calculator opens on it, ready to put in the note).
  m = t.match(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*(.+)$/i);
  if (m && /x/i.test(m[1]) && !/y/i.test(m[1])) return { op: 'plot', input: clean(m[1]) };
  // Taylor and MacLaurin: "Taylor e^x", "MacLaurin sin(x) ordine 5", "sviluppo di Taylor di ln(x) in x = 1 ordine 3".
  m = t.match(/^(?:(?:lo\s+)?sviluppo\s+(?:in\s+serie\s+)?(?:di\s+)?)?(t\s?aylor|mac\s*-?\s*laurin|mc\s*laurin|maclaurin)\s*(?:di\s+)?(.+)$/i);
  if (m) {
    let body = m[2];
    let order = 4, point = '0';
    const om = /\s*,?\s*(?:all'|al|di)?\s*(?:ord\s*ine|grado|n\s*=)\s*(\d+)\s*$/i.exec(body);
    if (om) { order = Math.min(12, Math.max(1, parseInt(om[1]))); body = body.slice(0, om.index); }
    const pm2 = /\s*,?\s*(?:in|centrat[oa]\s+in|attorno\s+a|intorno\s+a|per)\s+(?:([a-z])\s*(?:_?0|₀)?\s*=\s*)?(-?[\w.,/π]+)\s*$/i.exec(body)
      ?? /\s*,?\s*([a-z])\s*(?:_?0|₀)\s*=\s*(-?[\w.,/π]+)\s*$/i.exec(body);
    if (pm2 && !/^mac|^mc/i.test(m[1])) { point = pm2[2].replace(',', '.').replace(/^[lI|]$/, '1').replace(/^[oO]$/, '0'); body = body.slice(0, pm2.index); }
    else if (pm2) body = body.slice(0, pm2.index);
    body = body.trim();
    if (!body) return null;
    return { op: 'series', input: clean(body), var: varOf(body), point, order: order + 1, what: 'peano' };
  }
  // ∫ written without the sign but with its d<var> at the end is not guessed: it could be a product with d.
  return null;
}
