// Number bases: binary (also two's complement, "CA2"), octal, decimal, hexadecimal. Big numbers are exact
// (BigInt). Used by the calculator ("Converti tra basi") and by live results written by hand ("1011₂ =").

export type Base = 2 | 8 | 10 | 16;
export const BASE_NAMES: Record<Base, string> = { 2: 'bin', 8: 'oct', 10: 'dec', 16: 'hex' };
const DIGITS = '0123456789abcdef';
const SUB: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };

/** Digits in a base → value (no sign), or null when a digit does not belong to that base. */
export function parseDigits(d: string, base: Base): bigint | null {
  const s = d.toLowerCase().replace(/[\s_.'’]/g, '');
  if (!s) return null;
  let v = 0n;
  for (const c of s) { const k = DIGITS.indexOf(c); if (k < 0 || k >= base) return null; v = v * BigInt(base) + BigInt(k); }
  return v;
}

/**
 * A number with its base, as people write it: 0b1011, 1011b, 1011₂, (1011)₂, 1011_2, 0x1F, 1Fh, 1F₁₆, 0o17, 17₈,
 * or a plain decimal. Returns the value (negative allowed) and the base it was written in.
 */
export function parseBased(raw: string): { value: bigint; base: Base } | null {
  let t = raw.trim().replace(/\s+/g, '').replace(/[₀-₉]+$/, (m) => '_' + [...m].map((c) => SUB[c]).join(''));
  let neg = false;
  if (/^[-−–]/.test(t)) { neg = true; t = t.slice(1); }
  let m: RegExpExecArray | null, digits = '', base: Base = 10;
  if ((m = /^0([bxo])([0-9a-f_]+)$/i.exec(t))) { base = ({ b: 2, x: 16, o: 8 } as const)[m[1].toLowerCase() as 'b' | 'x' | 'o']; digits = m[2]; }
  else if ((m = /^\(?([0-9a-f]+)\)?_?\(?(2|8|10|16)\)?$/i.exec(t)) && /[_)]/.test(t)) { digits = m[1]; base = +m[2] as Base; }
  else if ((m = /^([01]+)b$/i.exec(t))) { digits = m[1]; base = 2; }
  else if ((m = /^([0-9a-f]+)h$/i.exec(t))) { digits = m[1]; base = 16; }
  else if ((m = /^([0-7]+)o$/i.exec(t))) { digits = m[1]; base = 8; }
  else if ((m = /^\d+$/.exec(t))) { digits = m[0]; base = 10; }
  else return null;
  const v = parseDigits(digits, base);
  return v === null ? null : { value: neg ? -v : v, base };
}

/** The value written in a base (negative values with a minus sign). */
export function toBase(v: bigint, base: Base, groups = false): string {
  const neg = v < 0n; let n = neg ? -v : v;
  let s = n === 0n ? '0' : '';
  while (n > 0n) { s = DIGITS[Number(n % BigInt(base))] + s; n /= BigInt(base); }
  s = s.toUpperCase();
  if (groups && (base === 2 || base === 16)) s = s.replace(new RegExp(`\\B(?=(\\w{${base === 2 ? 4 : 4}})+$)`, 'g'), ' ');
  return (neg ? '−' : '') + s;
}

/** Fewest bits that hold v in two's complement (at least 4, rounded up to 4, 8, 16, 32, 64…). */
export function bitsFor(v: bigint): number {
  for (const b of [4, 8, 16, 32, 64, 128]) { const lim = 1n << BigInt(b - 1); if (v >= -lim && v < lim) return b; }
  return 256;
}
/** v in two's complement on `bits` bits (null when it does not fit). */
export function toTwos(v: bigint, bits: number): string | null {
  const lim = 1n << BigInt(bits - 1);
  if (v < -lim || v >= lim) return null;
  const u = v < 0n ? (1n << BigInt(bits)) + v : v;
  return u.toString(2).padStart(bits, '0');
}
/** Bits read as two's complement: the first bit is the sign. */
export function fromTwos(bits: string): bigint | null {
  const b = bits.replace(/[\s_]/g, '');
  if (!/^[01]+$/.test(b)) return null;
  const u = BigInt('0b' + b);
  return b[0] === '1' ? u - (1n << BigInt(b.length)) : u;
}

/**
 * A conversion written by hand: "1011₂ =" (→ decimal), "0x1F =", "13 → bin", "13 in esadecimale", "13₁₀ = ?₂".
 * Returns the text to write after it, or null.
 */
export function baseCalc(raw: string): string | null {
  const t = raw.replace(/[₀-₉]+/g, (m) => '_' + [...m].map((c) => SUB[c]).join('')).replace(/\s+/g, ' ').trim().replace(/[=?]+\s*$/, '').trim();
  // The target must be clear: a name ("→ bin", "in esadecimale"), "in base 2", or a "?" / a subscript after the "="
  // ("= ?₂", "= _2"). A plain "13 = 2" (or writing misread that way) is not a conversion.
  const to = /(?:→|->|\bin\b|\ba\b)\s*(bin\w*|ott\w*|oct\w*|dec\w*|esa\w*|hex\w*)\s*$/i.exec(t)
    ?? /(?:→|->|\bin\b|\ba\b)\s*base\s*(2|8|10|16)\s*$/i.exec(t) ?? /(?:→|->)\s*(2|8|10|16)\s*$/.exec(t)
    ?? /=\s*\?+\s*_?\(?(2|8|10|16)\)?$/.exec(t) ?? /=\s*_\(?(2|8|10|16)\)?$/.exec(t);
  const src = (to ? t.slice(0, to.index) : t).trim();
  const n = parseBased(src);
  if (!n) return null;
  let target: Base;
  if (to) {
    const w = to[1].toLowerCase();
    target = w.startsWith('bin') || w === '2' ? 2 : w.startsWith('ot') || w.startsWith('oc') || w === '8' ? 8 : w.startsWith('dec') || w === '10' ? 10 : 16;
  } else {
    if (n.base === 10) return null; // a plain number with "=": nothing to convert
    target = 10;
  }
  if (target === n.base) return null;
  const sub = target === 10 ? '' : ['', '', '₂', '', '', '', '', '', '₈', '', '', '', '', '', '', '', '₁₆'][target];
  return toBase(n.value, target) + sub;
}
