// What a handwritten exercise asks, when it is written the way it is on paper: "d/dx x^3" (derivative),
// "∫ x^2 dx" or "∫_0^1 x^2 dx" (integral, with or without bounds), "lim x→0 sin(x)/x" (limit).
// The math engine gets the right operation instead of reading the signs as ordinary letters.
import type { CasRequest } from './cas';

export type Intent = Pick<CasRequest, 'op' | 'input' | 'var' | 'a' | 'b' | 'point' | 'order'>;

/** Outer brackets around the whole expression are dropped, but not in "(a)/(b)". */
function clean(s: string) {
  const t = s.trim();
  if (!t.startsWith('(') || !t.endsWith(')')) return t;
  let d = 0;
  for (let i = 0; i < t.length; i++) { if (t[i] === '(') d++; else if (t[i] === ')') { d--; if (d === 0 && i < t.length - 1) return t; } }
  return t.slice(1, -1).trim();
}

export function mathIntent(raw: string): Intent | null {
  const t = raw.trim().replace(/\s+/g, ' ').replace(/=\s*\??\s*$/, '').trim();
  // A number with its base (0b1011, 1011₂, 0x1F, 1F₁₆, "13 → bin"): the base converter.
  if (/^(?:0[bxo][0-9a-f]+|[0-9a-f]+\s*[₂₈]|[0-9a-f]+\s*₁[₀₆]|\(?[0-9a-f]+\)?_\(?(?:2|8|16)\)?|[-−]?\d+\s*(?:→|->)\s*(?:bin|oct|hex|dec)\w*)$/i.test(t)) return { op: 'bases', input: t.replace(/\s*(?:→|->).*$/, '') } as unknown as Intent;
  // d/dx read as two lines ("d sin(x); dx"): the top one is d and the function, the bottom one d and the variable.
  const dl = t.match(/^[d∂]\s+(.+?)\s*;\s*d\s*([a-z])$/i);
  if (dl) return { op: 'diff', input: clean(dl[1]), var: dl[2].toLowerCase() };
  // Derivative: d/dx f, d²/dx² f, (f)' with x
  let m = t.match(/^d\s*(?:\^?\s*([23²³]))?\s*\/\s*d\s*([a-z])\s*(?:\^?\s*[23²³])?\s*(.+)$/i);
  if (m) {
    const order = m[1] ? ({ '2': 2, '²': 2, '3': 3, '³': 3 } as Record<string, number>)[m[1]] : 1;
    return { op: 'diff', input: clean(m[3]), var: m[2].toLowerCase(), order };
  }
  // "derivata di …", "D(…)", "D[…]" or "D " + an expression with a variable and an operation (x^2, sin x…):
  // words that just start with a D ("Domani", "Dante", "Data 12/3") are not derivatives.
  m = t.match(/^derivata\s+(?:di\s+)?(.+)$/i) ?? t.match(/^D\s*([([].+)$/);
  if (!m) { const d = t.match(/^D\s+(.+)$/); if (d && /[a-z]/i.test(d[1]) && /[\^+\-−*/·×()²³√]|\b(?:sin|cos|tan|ln|log|exp|sqrt)\b/i.test(d[1])) m = d; }
  if (m) return { op: 'diff', input: clean(m[1]) };
  // Integral: ∫ or "int", optional bounds (_a^b, _{a}^{b}, a^b), body, d<var>
  // (The sign read as S or f by the reader; the d of dx as a 0.)
  m = t.match(/^(?:∫|int(?:egrale)?\b|[SJ](?=\s*[\w(]))\s*(?:_?\s*\{?([^\s{}^]+?)\}?\s*\^\s*\{?([^\s{}]+?)\}?\s+)?(.+?)\s*[d0∂]\s*([a-z])\s*$/i);
  if (m) return { op: 'integrate', input: clean(m[3]), var: m[4].toLowerCase(), ...(m[1] && m[2] ? { a: m[1], b: m[2] } : {}) };
  // Limit: lim x→a f, lim_{x->a} f, lim x to a f
  // (The arrow written by hand is often read as a plain dash: "lim x-0 sin(x)/x".)
  m = t.match(/^lim\s*_?\s*\{?\s*([a-z])\s*(?:->|→|—>|-+>?|—|–|to|tende a)\s*([^\s}]+)\s*\}?\s*(.+)$/i);
  if (m) return { op: 'limit', input: clean(m[3]), var: m[1].toLowerCase(), point: m[2].replace(/^\+?(∞|inf(inity)?|infinito)$/i, 'oo').replace(/^-(∞|inf(inity)?|infinito)$/i, '-oo') };
  // A function to draw: "y = x^2 - 1", "f(x) = sin(x)": the graph (the calculator opens on it, ready to put in the note).
  m = t.match(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*(.+)$/i);
  if (m && /x/i.test(m[1]) && !/y/i.test(m[1])) return { op: 'plot', input: clean(m[1]) };
  return null;
}
