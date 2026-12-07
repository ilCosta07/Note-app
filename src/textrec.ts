// Text from handwriting (Android, ML Kit on the device), from imported PDFs (exact text) and from images (OCR).
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Stroke } from './ink';
import { strokeBox } from './ink';
import { getPdf } from './files';
import { $t, currentLang } from './i18n';

const Handwriting = registerPlugin<{ recognize(o: { strokes: number[][]; lang: string; w?: number; h?: number; pre?: string }): Promise<{ text: string; candidates?: string[] }> }>('Handwriting');
// Only in test builds (vite --mode test): a fake recogniser, so the browser tests can exercise what depends on it.
const hwMock = import.meta.env.MODE === 'test' ? (globalThis as { __hwMock?: (n: number) => string | Promise<string> }).__hwMock : undefined;
export const hasMlkit = () => mlkit();
const mlkit = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Handwriting');
// Which reader: Google's (Android only, very precise, its model comes from Google) or Gemma, all local and from
// this app's own models (the only one on the PC; on Android it can be chosen in Settings → Scrittura intelligente).
export type HwEngine = 'mlkit' | 'gemma';
export const getHwEngine = (): HwEngine => { if (!mlkit()) return 'gemma'; try { return localStorage.getItem('hwEngine') === 'gemma' ? 'gemma' : 'mlkit'; } catch { return 'mlkit'; } };
export const setHwEngine = (e: HwEngine) => { try { localStorage.setItem('hwEngine', e); } catch { /* ignore */ } dispatchEvent(new Event('hw-engine')); };
/** Gemma downloaded and checked (refreshed at start and when its state changes). */
let gemmaOk = false;
export const setGemmaOk = (v: boolean) => { if (gemmaOk !== v) { gemmaOk = v; dispatchEvent(new Event('hw-engine')); } };
void import('./gemma').then(async (g) => { if (g.gemmaOnDevice) setGemmaOk(await g.gemmaReady()); }).catch(() => {});
export const hwAvailable = () => !!hwMock || (getHwEngine() === 'mlkit' ? mlkit() : gemmaOk);
/** Reading with Gemma takes seconds: the things done by themselves while writing wait for a longer pause. */
export const hwSlow = () => !hwMock && getHwEngine() === 'gemma';

/** Group strokes into lines of writing (top to bottom), each line left to right. */
export function groupLines(strokes: Stroke[]) {
  // Small "shapes" count too: a "1", a "−" or a "0" can turn into a line or a circle if the pen rests a moment.
  const all = strokes.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape');
  const hs0 = all.filter((s) => !s.shape).map((s) => { const b = strokeBox(s); return b[3] - b[1]; }).sort((a, b) => a - b);
  const typical = Math.max(12, hs0[Math.floor(hs0.length / 2)] ?? 20);
  const ink = all.filter((s) => { if (!s.shape) return true; const b = strokeBox(s); return Math.max(b[2] - b[0], b[3] - b[1]) < typical * 3; });
  const boxes = ink.map((s) => ({ s, b: strokeBox(s) }));
  // The height of the writing from its tall strokes: "=", "+", "−", ":" and dots are short, and when they were the
  // majority ("56 : 7 =") the line looked a few units high and every dot became a line of its own.
  const hs = boxes.map(({ b }) => b[3] - b[1]).sort((a, b) => a - b);
  const tallH = hs.filter((h) => h >= (hs[hs.length - 1] ?? 0) * 0.4);
  const lineH = Math.max(12, tallH[tallH.length >> 1] ?? 20);
  boxes.sort((a, b) => (a.b[1] + a.b[3]) - (b.b[1] + b.b[3]));
  const out: { y: number; items: typeof boxes }[] = [];
  for (const it of boxes) {
    const cy = (it.b[1] + it.b[3]) / 2;
    const l = out.find((x) => Math.abs(x.y - cy) < lineH * 0.7);
    if (l) { l.items.push(it); l.y = (l.y * (l.items.length - 1) + cy) / l.items.length; } else out.push({ y: cy, items: [it] });
  }
  return out.sort((a, b) => a.y - b.y).map((l) => l.items.sort((a, b) => a.b[0] - b.b[0]).map((x) => x.s));
}

/** Handwriting → text (Android only). */
/** The handwriting language follows the app's language (ML Kit names a few scripts its own way). */
const hwLang = () => ({ 'zh-Hans': 'zh-Hani-CN', 'zh-Hant': 'zh-Hani-TW', 'es-419': 'es', 'pt-BR': 'pt-BR', fil: 'fil' } as Record<string, string>)[currentLang()] ?? currentLang().split('-')[0];
export async function recognizeStrokes(strokes: Stroke[], lang = hwLang()): Promise<string> {
  return (await recognizeLines(strokes, lang)).map((c) => c[0] ?? '').filter(Boolean).join('\n');
}
/** Every reading of each line of writing, best first. */
export async function recognizeLines(strokes: Stroke[], lang = hwLang()): Promise<string[][]> {
  if (!hwAvailable()) throw new Error($t("Per leggere la scrittura a mano scarica l’intelligenza artificiale: Impostazioni → Funzioni → Intelligenza artificiale."));
  if (hwMock) return Promise.all(groupLines(strokes).map(async (l) => (await hwMock(l.length)).split('||')));
  if (getHwEngine() === 'gemma') return gemmaLines(strokes);
  const out: string[][] = [];
  for (const line of groupLines(strokes)) {
    let t = 0;
    const data = line.map((s) => { const a: number[] = []; for (let i = 0; i < s.pts.length; i += 3) { a.push(s.pts[i], s.pts[i + 1], t); t += 8; } t += 120; return a; });
    const bs = line.map(strokeBox);
    const w = Math.max(...bs.map((b) => b[2])) - Math.min(...bs.map((b) => b[0])), h = Math.max(...bs.map((b) => b[3])) - Math.min(...bs.map((b) => b[1]));
    const r = await Handwriting.recognize({ strokes: data, lang, w: Math.max(w, h * 2), h: h * 1.6 });
    const c = (r.candidates?.length ? r.candidates : [r.text]).filter(Boolean);
    // Always one entry per line (empty when nothing was read): callers match readings to lines by index.
    out.push(c);
  }
  return out;
}

/**
 * Handwriting → a calculation the engine can read: every line's readings are turned into maths
 * (× : ÷ − ² , …) and the first one that is a valid calculation is taken.
 */
export async function recognizeMath(strokes: Stroke[], lang = hwLang()): Promise<string> {
  return (await recognizeMathInfo(strokes, lang)).text;
}
/** As recognizeMath, also telling whether the calculation ended with "=" (a question waiting for its result). */
export async function recognizeMathInfo(strokes: Stroke[], lang = hwLang()): Promise<{ text: string; equals: boolean }> {
  // Fractions written as on paper, the raised dot for "times" and small raised exponents are found by their shape
  // first, and each piece is read on its own (Google's reader sees them as separate lines or as a decimal point).
  const lay = (hwMock || getHwEngine() === 'mlkit') ? mathLayout(strokes) : null;
  if (lay) {
    const rawParts = (await Promise.all(lay.map(async (p) => {
      if (p.k === 'dot') return '*';
      if (p.k === 'sym') return p.t === '∫' ? '∫ ' : p.t;
      if (p.k === 'root') return p.s.length ? `sqrt(${await readPart(p.s, lang)})` : '√';
      if (p.k === 'frac') {
        const [n, d] = [await readPart(p.num, lang), await readPart(p.den, lang)];
        // d/dx written as a fraction (the d often read as a 0 or a ∂).
        if (/^[d∂0o]$/i.test(n) && /^[d∂0o][a-z]$/i.test(d)) return `d/d${d.slice(1)} `;
        return `(${n})/(${d})`;
      }
      if (p.k === 'sup') { const e = await readPart(p.s, lang); return /^[-−]?[\w.,()]+$/.test(e) ? `^(${e})` : e; }
      return readPart(p.s, lang);
    })));
    // The letters before a bracket found by its shape: "1og10", "10910", "lo9" are log (with its base), "en", "In" ln.
    for (let i = 0; i + 1 < lay.length; i++) if (lay[i + 1].k === 'sym' && (lay[i + 1] as { t: string }).t === '(' && lay[i].k === 'run') {
      const t = rawParts[i], m = /^(.*?)([lI1|][oO0][g9q])(\d*)$/.exec(t);
      if (m && !/[a-z]$/i.test(m[1])) rawParts[i] = m[1] + 'log' + m[3];
      else rawParts[i] = t.replace(/(^|[^a-z])[lI1|eé][nh]$/, '$1ln');
    }
    const raw = rawParts.join('');
    const equals = /=\s*\??\s*$/.test(raw);
    // The brackets put around each piece go ("(3)/(4)", "^(10)"); written ones stay: 2(3), log(100).
    const text = mathText(raw).replace(/(^|[^\w.)])\((-?[\w.]+)\)/g, '$1$2');
    if (validMath(text)) return { text, equals };
  }
  const ls = await recognizeLines(strokes, lang);
  let equals = false;
  const pick = (cands: string[]) => {
    const norm = cands.map(mathText);
    const i = Math.max(0, norm.findIndex((t) => validMath(t)));
    if (cands[i] && /=\s*\??\s*$/.test(cands[i])) equals = true;
    return norm[i] ?? '';
  };
  const text = ls.map(pick).filter(Boolean).join('; ');
  return { text, equals };
}

/** One piece of a calculation, read as a single line: the first reading made only of maths signs. */
async function readPart(strokes: Stroke[], lang: string): Promise<string> {
  if (!strokes.length) return '';
  const ls = await recognizeLines(strokes, lang);
  // Readings without stray letters first ("+" read as "t", "5" as "b"): only digits, signs and function names.
  const signs = (x: string) => /^[\s\d+\-−–*×·:÷/^=().,√π²³|]+$/.test(x.replace(/sqrt|sin|cos|tan|log|ln|exp|pi|\be\b|x/g, ''));
  return ls.map((c) => c.find(signs) ?? c.find((x) => /^[\s\da-z+\-−–*×·:÷/^=().,√π²³]+$/i.test(x)) ?? c[0] ?? '').join('').replace(/\s+/g, '');
}

type LayPart = { k: 'run' | 'sup' | 'root'; s: Stroke[] } | { k: 'dot' } | { k: 'sym'; t: string } | { k: 'frac'; num: Stroke[]; den: Stroke[] };
/** The shape of a written calculation: fraction bars (with what is above and below), dots at mid height
 *  (times) and small raised writing (exponents), in order from left to right. Null when there is none. */
export function mathLayout(strokes: Stroke[]): LayPart[] | null {
  const ink = strokes.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape');
  if (ink.length < 2 || ink.length > 80) return null;
  // The points themselves (strokeBox adds the pen's width: a dot would look as big as a letter).
  const rawBox = (s: Stroke) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < s.pts.length; i += 3) { const x = s.pts[i], y = s.pts[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; };
  const box = new Map(ink.map((s) => [s, rawBox(s)]));
  const B = (s: Stroke) => box.get(s)!;
  const hs = ink.map((s) => B(s)[3] - B(s)[1]).sort((a, b) => a - b);
  const maxH = hs[hs.length - 1];
  const tall = hs.filter((h) => h >= maxH * 0.3);
  const ch = Math.max(6, tall[tall.length >> 1] ?? maxH);
  const used = new Set<Stroke>();
  const parts: { x: number; p: LayPart }[] = [];
  // Fraction bars: a long flat stroke with writing just above it and just below it.
  const flat = ink.filter((s) => { const b = B(s), w = b[2] - b[0], h = b[3] - b[1]; return w >= Math.max(10, ch * 0.5) && h <= w * 0.2; })
    .sort((a, b) => (B(b)[2] - B(b)[0]) - (B(a)[2] - B(a)[0]));
  for (const bar of flat) {
    if (used.has(bar)) continue;
    const b = B(bar), w = b[2] - b[0], cy = (b[1] + b[3]) / 2;
    // A small dot at the bar's height is a "times" between two fractions, not part of either.
    const dotHere = (s: Stroke) => { const q = B(s); return Math.max(q[2] - q[0], q[3] - q[1]) <= ch * 0.3 && Math.abs((q[1] + q[3]) / 2 - cy) < ch * 0.3; };
    const over = (s: Stroke) => { const q = B(s), cx = (q[0] + q[2]) / 2; return !dotHere(s) && cx > b[0] - w * 0.1 && cx < b[2] + w * 0.1; };
    const num = ink.filter((s) => s !== bar && !used.has(s) && over(s) && B(s)[3] <= cy + ch * 0.15 && B(s)[3] > cy - ch * 1.2);
    const den = ink.filter((s) => s !== bar && !used.has(s) && over(s) && B(s)[1] >= cy - ch * 0.15 && B(s)[1] < cy + ch * 1.2);
    if (!num.length || !den.length) continue;
    // Grow each side with what touches it (a tall numerator 12 + 1, a two-storey exponent…).
    const grow = (set: Stroke[], up: boolean) => {
      let more = true;
      while (more) {
        more = false;
        const x0 = Math.min(...set.map((s) => B(s)[0])), x1 = Math.max(...set.map((s) => B(s)[2]));
        for (const s of ink) {
          if (s === bar || used.has(s) || set.includes(s) || num.includes(s) || den.includes(s) || dotHere(s)) continue;
          const q = B(s);
          if (q[2] < x0 - 2 || q[0] > x1 + 2) continue;
          if (up ? q[3] <= cy + ch * 0.15 && q[3] > cy - ch * 2 : q[1] >= cy - ch * 0.15 && q[1] < cy + ch * 2) { set.push(s); more = true; }
        }
      }
    };
    grow(num, true); grow(den, false);
    [bar, ...num, ...den].forEach((s) => used.add(s));
    parts.push({ x: b[0], p: { k: 'frac', num, den } });
  }
  // The square root sign, in one stroke: a small tick on the left at mid height, down to the bottom, a long rise to
  // the top on the right (and maybe the bar over what is under it). Google's reader takes it for a 5 or a v.
  for (const s of ink) {
    if (used.has(s) || s.pts.length < 12) continue;
    const q = B(s), w = q[2] - q[0], h = q[3] - q[1];
    if (h < ch * 0.8 || w < h * 0.35) continue;
    const P: [number, number][] = []; for (let i = 0; i < s.pts.length; i += 3) P.push([s.pts[i], s.pts[i + 1]]);
    const [sx, sy] = P[0];
    let lo = 0; for (let i = 1; i < P.length; i++) if (P[i][1] > P[lo][1]) lo = i;
    let hi = lo; while (hi < P.length - 1 && P[hi][1] > q[1] + h * 0.12) hi++; // first reaches the top (where the bar starts)
    const [lx, ly] = P[lo], [hx, hy] = P[hi];
    const ok = sx <= q[0] + w * 0.3 && sy > q[1] + h * 0.3 && sy < q[3] - h * 0.1 // starts on the left, at mid height
      && ly >= q[3] - h * 0.08 && lx < hx && lo > 0 && lo < P.length - 2           // down to the bottom, then up
      && hy <= q[1] + h * 0.15 && hx > lx && hx - lx <= h * 1.2                         // a long rise to the top, on the right
      && P.slice(hi).every(([, y]) => y <= q[1] + h * 0.25);                          // then only the bar, flat on top
    if (!ok) continue;
    // What is under the bar goes inside the root; a short bar (or none): the root sign alone, before what follows.
    const under = ink.filter((o) => { if (o === s || used.has(o)) return false; const r = B(o), cx = (r[0] + r[2]) / 2; return cx > hx && cx < q[2] + ch * 0.15 && r[1] >= q[1] - ch * 0.1 && r[3] <= q[3] + ch * 0.3; });
    used.add(s); under.forEach((o) => used.add(o));
    parts.push({ x: q[0], p: { k: 'root', s: under } });
  }
  const rest = ink.filter((s) => !used.has(s));
  const special = new Map<Stroke, 'dot' | 'sup' | '(' | ')' | '∫'>();
  // Brackets by their shape: one tall, narrow curve, its ends on one side and its middle on the other. Google's
  // reader alone takes "(" for a 1 or a l (so "(2+3)" became "12+3)" and the calculation was wrong or missing).
  // The integral sign: a tall S, from the top on the right to the bottom on the left, its middle in the middle.
  for (const s of rest) {
    const q = B(s), w = q[2] - q[0], h = q[3] - q[1];
    if (h < ch * 1.3 || w > h * 0.5 || w < h * 0.1 || s.pts.length < 8) continue;
    const P: [number, number][] = []; for (let i = 0; i < s.pts.length; i += 3) P.push([s.pts[i], s.pts[i + 1]]);
    const [a, z] = [P[0], P[P.length - 1]], rel = (x: number) => (x - q[0]) / w;
    const m = P.reduce((b, p) => (Math.abs(p[1] - (q[1] + q[3]) / 2) < Math.abs(b[1] - (q[1] + q[3]) / 2) ? p : b), P[0]);
    if (a[1] <= q[1] + h * 0.25 && rel(a[0]) >= 0.5 && z[1] >= q[3] - h * 0.25 && rel(z[0]) <= 0.5 && rel(m[0]) > 0.25 && rel(m[0]) < 0.75) special.set(s, '∫');
  }
  for (const s of rest) {
    const q = B(s), w = q[2] - q[0], h = q[3] - q[1];
    if (special.has(s) || h < ch * 1.05 || w > h * 0.45 || w < h * 0.06 || s.pts.length < 15) continue;
    const P: [number, number][] = []; for (let i = 0; i < s.pts.length; i += 3) P.push([s.pts[i], s.pts[i + 1]]);
    const [a, z] = [P[0], P[P.length - 1]];
    if (Math.min(a[1], z[1]) > q[1] + h * 0.2 || Math.max(a[1], z[1]) < q[3] - h * 0.2) continue; // top to bottom
    // The point half way along the line.
    let len = 0; const seg: number[] = [0]; for (let i = 1; i < P.length; i++) { len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(len); }
    const m = P[seg.findIndex((d) => d >= len / 2)];
    const rel = (x: number) => (x - q[0]) / w;
    if (rel(m[0]) <= 0.25 && Math.min(rel(a[0]), rel(z[0])) >= 0.35 && Math.max(rel(a[0]), rel(z[0])) >= 0.65) special.set(s, '(');
    else if (rel(m[0]) >= 0.75 && Math.max(rel(a[0]), rel(z[0])) <= 0.65 && Math.min(rel(a[0]), rel(z[0])) <= 0.35) special.set(s, ')');
  }
  // The line the rest is written on: its baseline and middle (a fraction alone: the bar's height).
  // Writing on the line: tall enough, and not clearly raised (an exponent of two digits, "2¹⁰", must not move the
  // baseline up to its own).
  // Brackets reach above and below the writing: they do not count for the line.
  const line = rest.filter((s) => !special.has(s));
  const restMax = Math.max(0, ...line.map((s) => B(s)[3] - B(s)[1]));
  const big0 = line.filter((s) => B(s)[3] - B(s)[1] >= Math.max(ch * 0.5, restMax * 0.55));
  const lowest = Math.max(...big0.map((s) => B(s)[3]));
  const big = big0.filter((s) => B(s)[3] >= lowest - restMax * 0.45);
  const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
  const fr = parts[0]?.p.k === 'frac' ? flat.find((s) => used.has(s)) : undefined;
  const base = big.length ? med(big.map((s) => B(s)[3])) : fr ? (B(fr)[1] + B(fr)[3]) / 2 + ch * 0.5 : NaN;
  const top = big.length ? med(big.map((s) => B(s)[1])) : base - ch;
  const mid = (base + top) / 2, lh = Math.max(6, base - top);
  if (Number.isFinite(mid)) for (const s of rest) {
    if (special.has(s)) continue;
    const q = B(s), w = q[2] - q[0], h = q[3] - q[1], cy = (q[1] + q[3]) / 2;
    // A dot at mid height (a decimal point sits on the line).
    const tiny = (o: Stroke) => { const r = B(o); return Math.max(r[2] - r[0], r[3] - r[1]) <= Math.max(4, lh * 0.22); };
    // Two dots one above the other are ":" or "÷" (division), not two times signs.
    const paired = rest.some((o) => o !== s && tiny(o) && Math.abs((B(o)[0] + B(o)[2]) / 2 - (q[0] + q[2]) / 2) < lh * 0.3);
    if (tiny(s) && !paired && Math.abs(cy - mid) < lh * 0.28 && cy < base - lh * 0.22) { special.set(s, 'dot'); continue; }
    // Small writing whose bottom stays in the upper half, right after something written on the line.
    // (After anything written on the line, a letter too: "e²".)
    const onLine = (o: Stroke) => o !== s && !special.has(o) && B(o)[3] >= mid && B(o)[3] - B(o)[1] >= lh * 0.3;
    if (h >= lh * 0.12 && !tiny(s) && h <= lh * 1.0 && q[3] <= mid + lh * 0.08 && line.some((o) => onLine(o) && B(o)[2] <= q[0] + w * 0.5 && B(o)[2] > q[0] - lh * 1.2)) special.set(s, 'sup');
  }
  // Small pieces touching a raised digit are part of it (the flag of a 5, the bar of a 7): read alone they became
  // a minus ("2⁵−3³" was read "2^5--3^3").
  if (Number.isFinite(mid)) for (const s of rest) {
    if (special.has(s)) continue;
    const q = B(s);
    if ((q[1] + q[3]) / 2 >= mid - lh * 0.15) continue;
    const near = rest.find((o) => special.get(o) === 'sup' && q[0] <= B(o)[2] + 2 && q[2] >= B(o)[0] - 2 && q[1] <= B(o)[3] + 2 && q[3] >= B(o)[1] - 2);
    if (near) special.set(s, 'sup');
  }
  if (!parts.length && !special.size) return null;
  // A raised stroke touching another raised one belongs to the same exponent; runs in between are normal writing.
  const order = rest.slice().sort((a, b) => B(a)[0] - B(b)[0]);
  let cur: LayPart | null = null, lastX = -Infinity;
  const fracX = parts.map((x) => x.x);
  for (const s of order) {
    const k = special.get(s) ?? 'run';
    if (fracX.some((fx) => fx > lastX && fx <= B(s)[0])) cur = null;
    lastX = B(s)[0];
    if (k === 'dot') { parts.push({ x: B(s)[0], p: { k: 'dot' } }); cur = null; continue; }
    if (k === '(' || k === ')' || k === '∫') { parts.push({ x: B(s)[0], p: { k: 'sym', t: k } }); cur = null; continue; }
    if (cur && cur.k === k) { cur.s.push(s); continue; }
    cur = { k, s: [s] };
    parts.push({ x: B(s)[0], p: cur });
  }
  // A fraction sits between the pieces on its left and on its right: runs are cut where a fraction starts.
  parts.sort((a, b) => a.x - b.x);
  return parts.map((x) => x.p);
}

/** A written calculation as the engine reads it: × · → *, ÷ : → /, − → -, ² → ^2, 3,5 → 3.5, "o" between digits → 0… */
export function mathText(raw: string): string {
  // "log" and "ln" before a bracket with a letter read as a digit or a capital (1og(, lo9(, In(, 1n(); "109(" stays a number.
  let t = raw.trim()
    .replace(/(^|[^a-z])([lI1|][oO0][g9q])(?=\s*\()/g, (m, a: string, w: string) => (/^[1|]0 ?9$/.test(w) ? m : a + 'log'))
    .replace(/(^|[^a-z])[lI1|eé]n(?=\s*\()/g, '$1ln')
    // One minus read as two ("2^5--3^3"): a double minus is never written by hand without a bracket.
    .replace(/[-−–—]\s*[-−–—]/g, '-')
    .replace(/[−–—‐]/g, '-').replace(/[×✕✖⋅·•∙]/g, '*').replace(/[÷]/g, '/')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi').replace(/√\s*([\d.]+|[a-z]|\([^)]*\))/g, 'sqrt($1)').replace(/√/g, 'sqrt')
    .replace(/(\d|\))\s*:\s*(?=[\d(])/g, '$1/')
    .replace(/(?<=\d)[oO](?=\d)/g, '0').replace(/(?<=\d)[lI|](?=\d)/g, '1')
    .replace(/(\d),(\d)/g, '$1.$2')
    // The raised dot read as a decimal point next to a bracket: 2.(3+4), (2+1).3 are products.
    .replace(/(\d|\))\s*\.\s*(?=\()/g, '$1*').replace(/\)\s*\.\s*(?=\d)/g, ')*');
  // "3x3=" or "3 x 3": with nothing to find after "=", x between numbers is a times sign.
  const question = /=\s*\??\s*$/.test(t) || !t.includes('=');
  if (question && !/[a-wyzA-WYZ]/.test(t.replace(/sqrt|pi|sin|cos|tan|log|ln/g, ''))) t = t.replace(/(\d|\))\s*[xX]\s*(?=[\d(])/g, '$1*');
  t = t.replace(/X/g, 'x');
  if (question) t = t.replace(/=\s*\??\s*$/, '');
  return t.replace(/\s+/g, ' ').trim();
}
/** Brackets that close, no two signs in a row (except a minus), something on both sides of "=". */
export function validMath(t: string): boolean {
  if (!t || !/\d|x|\be\b|pi/.test(t)) return false;
  let depth = 0;
  for (const ch of t) { if (ch === '(') depth++; else if (ch === ')') { depth--; if (depth < 0) return false; } }
  if (depth !== 0) return false;
  if (/[+*/^.]\s*[+*/^=.)]|[=(]\s*[+*/^)]|^\s*[*/^=]|[+\-*/^=(]\s*$/.test(t)) return false;
  if (/[^0-9a-z+\-*/^=<>().,;\s!|\[\]∫→]/i.test(t)) return false;
  // Derivatives, integrals and limits: d/dx, ∫ … dx, lim x→0 are signs, not unknowns.
  const letters = t.replace(/d\/d[a-z]|\bd[a-z]\s*$|lim\s*[a-z]|sqrt|pi|sin|cos|tan|log|ln|exp|oo/g, '').replace(/[^a-z]/gi, '');
  return letters.length <= 3;
}

/** Exact text of an imported PDF page; only what is inside `box` (page units) when given. */
export async function pdfText(file: string, page: number, pageWidthUnits: number, box?: { x0: number; y0: number; x1: number; y1: number }) {
  const doc = await getPdf(file);
  if (!doc) return '';
  const pg = await doc.getPage(page);
  const vp = pg.getViewport({ scale: 1 });
  const k = pageWidthUnits / vp.width;
  const tc = await pg.getTextContent();
  const rows = new Map<number, { x: number; w: number; h: number; s: string }[]>();
  for (const it of tc.items as { str: string; transform: number[]; width: number }[]) {
    if (!it.str?.trim()) continue;
    const x = it.transform[4] * k, y = (vp.height - it.transform[5]) * k;
    if (box && (x < box.x0 - 5 || x > box.x1 || y < box.y0 || y > box.y1 + 10)) continue;
    const key = Math.round(y / 4);
    (rows.get(key) ?? rows.set(key, []).get(key)!).push({ x, w: (it.width || 0) * k, h: Math.abs(it.transform[3]) * k || 10, s: it.str });
  }
  // Pieces of the same word (a change of font splits them) are joined without a space.
  const join = (r: { x: number; w: number; h: number; s: string }[]) => r.sort((a, b) => a.x - b.x).reduce((acc, it, i) => {
    if (!i) return it.s;
    const prev = r[i - 1];
    const touching = it.x - (prev.x + prev.w) < it.h * 0.12;
    return acc + (touching || /\s$/.test(acc) || /^\s/.test(it.s) ? '' : ' ') + it.s;
  }, '');
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => join(r)).join('\n');
}

/** Printed text in a picture (works on every device; the language data is downloaded once). */
export async function ocr(image: Blob | HTMLCanvasElement): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const w = await createWorker(['ita', 'eng']);
  try { return (await w.recognize(image)).data.text.trim(); } finally { await w.terminate(); }
}

/** One word of a PDF page with its box, in page units; `line` numbers the lines in reading order. */
export interface PdfWord { s: string; x0: number; y0: number; x1: number; y1: number; line: number }
const wordCache = new Map<string, Promise<PdfWord[]>>();

/** Every word of an imported PDF page, in the PDF's own reading order, with its position. */
export function pdfWords(file: string, page: number, pageWidthUnits: number): Promise<PdfWord[]> {
  const key = `${file}|${page}|${Math.round(pageWidthUnits)}`;
  if (!wordCache.has(key)) wordCache.set(key, (async () => {
    const doc = await getPdf(file);
    if (!doc) return [];
    const pg = await doc.getPage(page);
    const vp = pg.getViewport({ scale: 1 });
    const k = pageWidthUnits / vp.width;
    const tc = await pg.getTextContent();
    const out: PdfWord[] = [];
    let line = -1, lastBase = NaN, lastX = Infinity, glued = false;
    for (const it of tc.items as { str: string; transform: number[]; width: number; height: number }[]) {
      if (!it.str?.trim()) continue;
      const [a, b, , d, e, f] = it.transform;
      if (Math.abs(b) > 0.01 * Math.abs(a || 1)) continue; // rotated text: not selectable here
      const h = (Math.abs(d) || it.height || 10) * k;
      const base = (vp.height - f) * k, x = e * k, w = (it.width || 0) * k;
      // A new line when the baseline moves, or the text jumps back to the left.
      if (!(Math.abs(base - lastBase) < h * 0.5) || x < lastX - h) line++;
      lastBase = base;
      // Continues the previous piece without a gap (a font change inside a word)?
      glued = out.length > 0 && out[out.length - 1].line === line && Math.abs(x - lastX) < h * 0.12 && !/^\s/.test(it.str);
      const cw = w / Math.max(1, it.str.length);
      // Words; Chinese and Japanese characters are words of their own (no spaces in those languages).
      const re = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+/gu;
      let m: RegExpExecArray | null;
      while ((m = re.exec(it.str))) {
        const x0 = x + m.index * cw, x1 = x0 + m[0].length * cw;
        const prev = out[out.length - 1];
        if (glued && m.index === 0 && prev && !CJK.test(prev.s) && !CJK.test(m[0])) { prev.s += m[0]; prev.x1 = x1; continue; }
        out.push({ s: m[0], x0, x1, y0: base - h * 0.8, y1: base + h * 0.22, line });
      }
      lastX = x + w;
    }
    return out;
  })().catch(() => []));
  return wordCache.get(key)!;
}

/** The word nearest to a point (within `max` page units), or -1. */
export function wordAt(words: PdfWord[], x: number, y: number, max = 40) {
  let best = -1, bd = max;
  words.forEach((w, i) => {
    const dx = x < w.x0 ? w.x0 - x : x > w.x1 ? x - w.x1 : 0;
    const dy = y < w.y0 ? w.y0 - y : y > w.y1 ? y - w.y1 : 0;
    const d = Math.hypot(dx, dy * 2); // being on the right line matters more than being near the word
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** Boxes of the selected words, one per line. */
export function selRects(words: PdfWord[], a: number, b: number) {
  const [i0, i1] = a <= b ? [a, b] : [b, a];
  const rects: { x0: number; y0: number; x1: number; y1: number }[] = [];
  let cur: (typeof rects)[number] | null = null, curLine = -1;
  for (let i = i0; i <= i1; i++) {
    const w = words[i];
    if (!w) continue;
    if (w.line !== curLine || !cur) { cur = { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 }; rects.push(cur); curLine = w.line; }
    else { cur.x0 = Math.min(cur.x0, w.x0); cur.x1 = Math.max(cur.x1, w.x1); cur.y0 = Math.min(cur.y0, w.y0); cur.y1 = Math.max(cur.y1, w.y1); }
  }
  return rects;
}

const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/u;
export function selText(words: PdfWord[], a: number, b: number) {
  const [i0, i1] = a <= b ? [a, b] : [b, a];
  let t = '';
  for (let i = i0; i <= i1; i++) {
    const w = words[i], p = words[i - 1];
    const sep = i === i0 ? '' : w.line !== p.line ? (CJK.test(w.s) ? '' : '\n') : CJK.test(w.s) || CJK.test(p.s) || w.x0 - p.x1 < (w.y1 - w.y0) * 0.12 ? '' : ' ';
    t += sep + w.s;
  }
  return t.replace(/-\n(?=\p{Ll})/gu, '');
}

// ---- reading handwriting with Gemma (local): the lines are drawn as one picture and read line by line ----
function linesPng(lines: Stroke[][]): string {
  const all = lines.flat(), bs = all.map(strokeBox);
  const x0 = Math.min(...bs.map((b) => b[0])) - 12, y0 = Math.min(...bs.map((b) => b[1])) - 12;
  const w = Math.max(...bs.map((b) => b[2])) + 12 - x0, h = Math.max(...bs.map((b) => b[3])) + 12 - y0;
  // About 40 px per line of writing: enough for the model, small enough to be quick.
  const hs = bs.map((b) => b[3] - b[1]).sort((a, b) => a - b);
  const k = Math.max(0.5, Math.min(4, 40 / Math.max(8, hs[hs.length >> 1] ?? 20), 1400 / Math.max(w, h)));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111';
  for (const s of all) {
    ctx.lineWidth = Math.max(1.4 / k, s.size);
    ctx.beginPath();
    for (let i = 0; i < s.pts.length; i += 3) (i ? ctx.lineTo(s.pts[i], s.pts[i + 1]) : ctx.moveTo(s.pts[i], s.pts[i + 1]));
    if (s.pts.length <= 3) ctx.lineTo(s.pts[0] + 0.5, s.pts[1]);
    ctx.stroke();
  }
  return c.toDataURL('image/png').split(',')[1];
}

async function gemmaLines(strokes: Stroke[]): Promise<string[][]> {
  const lines = groupLines(strokes);
  if (!lines.length) return [];
  const { askGemma } = await import('./gemma');
  const out = await askGemma({
    system: 'You transcribe handwriting exactly, character by character. You never correct, translate or complete it.',
    prompt: `The picture shows ${lines.length} line(s) of handwriting (notes in "${currentLang()}", or math). Write each line on its own row, exactly as written, keeping digits, signs (+ − × : / = ^ ( ) √ ²) and punctuation. Reply with the ${lines.length} row(s) only, nothing else.`,
    image: linesPng(lines), temperature: 0, maxTokens: 60 * lines.length + 40,
  });
  const rows = out.replace(/```[a-z]*\n?|```/g, '').split('\n').map((r) => r.trim()).filter(Boolean);
  // One reading per line; if the model joined or split lines, the text is still returned in order.
  if (rows.length === lines.length) return rows.map((r) => [r]);
  return rows.length ? [[rows.join(' ')]] : [];
}
