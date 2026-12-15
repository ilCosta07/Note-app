// 1.9.07: the AI sometimes writes formulas in LaTeX («$\lim_{x \to 0} \frac{\sin x}{x} = 1$»), which a student cannot
// read. They are turned into plain text with math signs («lim(x→0) sin x/x = 1»). Text without LaTeX is left as it is.

const SYM: Record<string, string> = {
  to: '→', rightarrow: '→', Rightarrow: '⇒', implies: '⇒', leftarrow: '←', Leftarrow: '⇐', iff: '⇔', Leftrightarrow: '⇔', leftrightarrow: '↔', mapsto: '↦',
  infty: '∞', cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '~', propto: '∝',
  int: '∫', iint: '∬', oint: '∮', sum: 'Σ', prod: 'Π', partial: '∂', nabla: '∇', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨', wedge: '∧', vee: '∨', circ: '∘', degree: '°', angle: '∠', perp: '⊥', parallel: '∥', ldots: '…', cdots: '⋯', dots: '…',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  mathbb: '', quad: ' ', qquad: '  ', ',': ' ', ';': ' ', '!': '', ' ': ' ', left: '', right: '', big: '', Big: '', displaystyle: '', limits: '',
};
const BB: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' };
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', n: 'ⁿ', i: 'ⁱ', x: 'ˣ' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', n: 'ₙ', i: 'ᵢ', x: 'ₓ' };
const FUN = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'deg', 'gcd'];

/** The {…} group starting at i (s[i] === '{'): its content and the index after it. */
function group(s: string, i: number): [string, number] {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}
/** One argument after a command: a {group} or a single character. */
function arg(s: string, i: number): [string, number] {
  while (s[i] === ' ') i++;
  if (s[i] === '{') return group(s, i);
  if (s[i] === '\\') { const m = /^\\[a-zA-Z]+/.exec(s.slice(i)); if (m) return [m[0], i + m[0].length]; }
  return [s[i] ?? '', i + 1];
}
const paren = (t: string) => (/^[\p{L}\p{N}.]+$/u.test(t) || /^\(.*\)$/.test(t) ? t : `(${t})`);
const script = (t: string, map: Record<string, string>, mark: string) => {
  if (t && [...t].every((c) => map[c])) return [...t].map((c) => map[c]).join('');
  return mark + ([...t].length === 1 ? t : `(${t})`);
};

/** LaTeX math (without the $) to plain text. */
export function texToPlain(src: string): string {
  let out = '';
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(src.slice(i));
      const name = m ? m[1] : '';
      i += 1 + name.length;
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const [a, j] = arg(src, i); const [b, k] = arg(src, j); i = k;
        out += `${paren(texToPlain(a))}/${paren(texToPlain(b))}`;
      } else if (name === 'sqrt') {
        let n = '';
        if (src[i] === '[') { const e = src.indexOf(']', i); n = src.slice(i + 1, e); i = e + 1; }
        const [a, j] = arg(src, i); i = j;
        out += (n === '3' ? '∛' : n === '4' ? '∜' : n ? `${n}√` : '√') + paren(texToPlain(a));
      } else if (name === 'mathbb') {
        const [a, j] = arg(src, i); i = j; out += BB[a] ?? a;
      } else if (['text', 'mathrm', 'mathbf', 'mathit', 'operatorname', 'textbf', 'textit', 'mbox', 'vec', 'overline', 'bar', 'hat', 'mathcal'].includes(name)) {
        const [a, j] = arg(src, i); i = j;
        const t = texToPlain(a);
        out += name === 'vec' ? t + '⃗' : name === 'overline' || name === 'bar' ? t + '̅' : t;
      } else if (FUN.includes(name)) out += name + (name === 'lim' ? '' : ' ');
      else if (name in SYM) out += SYM[name];
      else if (name === '{' || name === '}' || name === '%' || name === '$' || name === '&' || name === '#' || name === '_') out += name;
      else if (name === '\\') out += ' ';
      else out += name;
    } else if (c === '^' || c === '_') {
      const [a, j] = arg(src, i + 1); i = j;
      const t = texToPlain(a);
      // lim_{x \to 0} reads as lim(x→0); ∫_a^b as ∫[a→b] would be strange: a plain subscript.
      if (c === '_' && /lim$|max$|min$|sup$|inf$/.test(out.trimEnd())) { out = out.trimEnd() + `(${t.replace(/\s+/g, '')})`; continue; }
      out += c === '^' ? script(t, SUP, '^') : script(t, SUB, '_');
    } else if (c === '{' || c === '}') { i++; }
    else if (c === '&') { out += ' '; i++; }
    else { out += c; i++; }
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

/** Text with $…$, $$…$$, \(…\) or \[…\] formulas: the formulas become plain text. */
export function plainMath(t: string): string {
  if (!/[$\\]/.test(t)) return t;
  let s = t
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => texToPlain(m))
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => texToPlain(m))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => texToPlain(m))
    // $…$ only when it looks like math (a money amount like «5$ e 3$» stays).
    .replace(/\$([^$\n]{1,200}?)\$/g, (all, m) => (/[\\^_{}=+\-*/<>]|^[a-zA-Z]$|^[a-zA-Z]\w?\d?$/.test(m) ? texToPlain(m) : all));
  // Commands left outside any $ (the model forgot them).
  if (/\\(frac|sqrt|lim|int|sum|to|infty|cdot|alpha|beta|pi|theta|leq|geq|neq)\b/.test(s)) s = s.replace(/\\(?:frac|dfrac|sqrt)\s*\{[^\n]*?\}(?:\s*\{[^\n]*?\})?|\\[a-zA-Z]+(?:_\{[^}]*\}|\^\{[^}]*\})?/g, (m) => texToPlain(m));
  return s;
}
