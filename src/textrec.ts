// Text from handwriting (Android, ML Kit on the device), from imported PDFs (exact text) and from images (OCR).
import { readMine } from './myhand';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Stroke } from './ink';
import { strokeBox } from './ink';
import { getPdf } from './files';
import { $t, currentLang } from './i18n';
import { mathIntent } from './mathintent';

const Handwriting = registerPlugin<{ recognize(o: { strokes: number[][]; lang: string; w?: number; h?: number; pre?: string }): Promise<{ text: string; candidates?: string[] }> }>('Handwriting');
// Only in test builds (vite --mode test): a fake recogniser, so the browser tests can exercise what depends on it.
const hwMock = import.meta.env.MODE === 'test' ? (globalThis as { __hwMock?: (n: number, strokes?: Stroke[]) => string | Promise<string> }).__hwMock : undefined;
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
  if (!hwAvailable()) throw new Error($t("Per leggere la scrittura a mano scarica l’intelligenza artificiale: Impostazioni > Funzioni > Intelligenza artificiale."));
  if (hwMock) return Promise.all(groupLines(strokes).map((l) => readLine(l, lang)));
  if (getHwEngine() === 'gemma') return gemmaLines(strokes);
  const out: string[][] = [];
  // Always one entry per line (empty when nothing was read): callers match readings to lines by index.
  for (const line of groupLines(strokes)) out.push(await readLine(line, lang));
  return out;
}
/** Every reading of strokes taken as one line of writing, best first (Google's reader or the test reader). */
async function readLine(line: Stroke[], lang: string): Promise<string[]> {
  if (!line.length) return [];
  // (The test reader joins its readings with || or, when a reading may hold a |, with ␞.)
  if (hwMock) { const r = await hwMock(line.length, line); return r.split(r.includes('\u241e') ? '\u241e' : '||'); }
  if (getHwEngine() === 'gemma') { const g = (await gemmaLines(line)).map((c) => c[0] ?? '').filter(Boolean); return g.length ? [g.join(' ')] : []; }
  let t = 0;
  const sorted = [...line].sort((a, b) => strokeBox(a)[0] - strokeBox(b)[0]);
  const data = sorted.map((s) => { const a: number[] = []; for (let i = 0; i < s.pts.length; i += 3) { a.push(s.pts[i], s.pts[i + 1], t); t += 8; } t += 120; return a; });
  const bs = sorted.map(strokeBox);
  const w = Math.max(...bs.map((b) => b[2])) - Math.min(...bs.map((b) => b[0])), h = Math.max(...bs.map((b) => b[3])) - Math.min(...bs.map((b) => b[1]));
  const r = await Handwriting.recognize({ strokes: data, lang, w: Math.max(w, h * 2), h: h * 1.6 });
  return (r.candidates?.length ? r.candidates : [r.text]).filter(Boolean);
}

/**
 * Handwriting → a calculation the engine can read: every line's readings are turned into maths
 * (× : ÷ − ² , …) and the first one that is a valid calculation is taken.
 */
export async function recognizeMath(strokes: Stroke[], lang = hwLang()): Promise<string> {
  return (await recognizeMathInfo(strokes, lang)).text;
}
/**
 * A line written climbing or dropping, made level: the slope is the middle one between pairs of strokes of about the
 * same size side by side (Theil–Sen, so exponents, fractions and a second line hardly move it), and the strokes are
 * sheared back by it. Up to about 15°; a nearly level line is left as it is.
 */
export function level(strokes: Stroke[]): Stroke[] {
  if (strokes.length < 4) return strokes;
  const bs = strokes.map((s) => { const b = strokeBox(s); return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, bot: b[3], w: b[2] - b[0], h: b[3] - b[1] }; });
  const hs = bs.filter((b) => b.h >= b.w * 0.45).map((b) => b.h).sort((a, b) => a - b);
  const ref = hs.length ? hs[hs.length >> 1] : 8;
  // Writing over or under a fraction bar sits off the line: it would make a straight line look tilted (d/dx).
  const bars = bs.filter((b) => b.w >= ref * 1.2 && b.h <= b.w * 0.3);
  const body = bs.filter((b) => b.h >= ref * 0.6 && b.h <= ref * 1.6 && b.h >= b.w * 0.45 && !bars.some((r) => b.cx > r.cx - r.w * 0.6 && b.cx < r.cx + r.w * 0.6));
  const slopes: number[] = [];
  for (let i = 0; i < body.length; i++) for (let j = i + 1; j < body.length; j++) {
    const dx = body[j].cx - body[i].cx;
    if (Math.abs(dx) < ref * 1.2) continue;
    const k = (body[j].bot - body[i].bot) / dx;
    if (Math.abs(k) < 0.35) slopes.push(k);
  }
  if (slopes.length < 3) return strokes;
  slopes.sort((a, b) => a - b);
  const k = slopes[slopes.length >> 1];
  if (Math.abs(k) < 0.04) return strokes;
  const x0 = Math.min(...bs.map((b) => b.cx));
  return strokes.map((s) => { const pts = s.pts.slice(); for (let i = 0; i < pts.length; i += 3) pts[i + 1] -= k * (pts[i] - x0); const t = { ...s, pts }; unlevelled.set(t, s); return t; });
}
/** The stroke as it was written, before level() straightened its line (the shape of each sign as the person drew it). */
const unlevelled = new WeakMap<Stroke, Stroke>();
const asWritten = (ss: Stroke[]) => ss.map((s) => unlevelled.get(s) ?? s);
/** The order the strokes were written in (rows and pieces put them in another order). */
const drawn = new WeakMap<Stroke, number>();
const drawnRank = (s: Stroke) => drawn.get(s);

/** A fraction drawn as a stack: a flat bar with writing above it and below it, over the same place. */
function stackedBar(row: Stroke[]): boolean {
  const bx = row.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape').map((s) => {
    const p = rawPts(s);
    return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
  });
  const hs = bx.map((b) => b[3] - b[1]).filter((h, i) => (bx[i][2] - bx[i][0]) < h * 2.2).sort((a, b) => a - b);
  const ref = hs[hs.length >> 1] ?? 0;
  if (!ref) return false;
  return bx.some((b) => {
    const w = b[2] - b[0], h = b[3] - b[1];
    if (w < h * 3 || w < ref * 0.6) return false;
    const over = (o: number[]) => o !== b && (o[0] + o[2]) / 2 > b[0] && (o[0] + o[2]) / 2 < b[2] && (o[2] - o[0]) < w * 1.2;
    return bx.some((o) => over(o) && o[3] <= b[1] + ref * 0.15 && o[3] > b[1] - ref * 1.6) && bx.some((o) => over(o) && o[1] >= b[3] - ref * 0.15 && o[1] < b[3] + ref * 1.6);
  });
}
/** Small marks low on the line, as a decimal comma or point (the product dot is higher, at mid height). */
function lowMarks(row: Stroke[]): number {
  const bx = row.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape').map((s) => {
    const p = rawPts(s);
    return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
  });
  const tallB = bx.filter((b) => b[3] - b[1] > (b[2] - b[0]) * 0.8);
  const hs = tallB.map((b) => b[3] - b[1]).sort((a, b) => a - b), ref = hs[hs.length >> 1] ?? 0;
  if (!ref || tallB.length < 3) return 0;
  return bx.filter((b) => {
    // 1.9.08: a comma written quickly is longer (up to about half a digit) and comes down under the line: on the
    // tablet 1,25 × 0,8 + 3 read «125*0.8+3» wrote 103, because that comma was too big to be counted.
    const big = Math.max(b[2] - b[0], b[3] - b[1]);
    if (big > ref * 0.6 || b[2] - b[0] >= Math.max(0.5, b[3] - b[1]) * 2) return false; // (a short minus is flat)
    // (A piece of a bigger sign, the foot of a "[": not alone.)
    const gap = (o: number[]) => Math.max(o[0] - b[2], b[0] - o[2], o[1] - b[3], b[1] - o[3], 0);
    if (bx.some((o) => o !== b && Math.max(o[2] - o[0], o[3] - o[1]) > ref * 0.3 && gap(o) < ref * 0.08 && o[3] >= (b[1] + b[3]) / 2)) return false;
    // (The lower dot of a ":" has the other one over it.)
    if (bx.some((o) => o !== b && Math.max(o[2] - o[0], o[3] - o[1]) <= ref * 0.6 && Math.abs((o[0] + o[2]) - (b[0] + b[2])) / 2 < ref * 0.4 && o[3] < b[1])) return false;
    // The line where it is: the bottoms of the tall strokes on each side of it, close by.
    const near = tallB.filter((o) => Math.abs((o[0] + o[2]) / 2 - (b[0] + b[2]) / 2) < ref * 1.5 && o[3] - o[1] > ref * 0.6);
    const l = near.filter((o) => o[2] <= b[0] + ref * 0.2), r = near.filter((o) => o[0] >= b[2] - ref * 0.2);
    if (!l.length || !r.length) return false;
    const bot = Math.max(...near.map((o) => o[3])), top = Math.min(...near.map((o) => o[1]));
    // (A longer mark counts only as a comma: thin, going down below the bottom of the digits beside it.)
    if (big > ref * 0.3 && (b[3] <= bot + ref * 0.05 || b[2] - b[0] > (b[3] - b[1]) * 0.9)) return false;
    return (b[1] + b[3]) / 2 > bot - (bot - top) * 0.25;
  }).length;
}
/** A reading of numbers that keeps what the shape of the strokes shows: the fraction bars, exponents and roots read
 *  by their shape (shaped: the row put together from its parts), and the decimal commas written low on the line. */
export function fitsShape(t: string, row: Stroke[], lay: LayPart[] | null, shaped: string): boolean {
  // With letters: the primes found by their shape must all be there (f″(x) x⁴ read «f'(x)x^4» gave 4x³ on the tablet).
  if (/[a-z]/i.test(t.replace(/sqrt|pi|log|ln|exp|\be\b/g, ''))) return !lay || !/'/.test(t) || (t.match(/'/g) ?? []).length >= lay.filter((p) => p.k === 'prime').length;
  if (!lay) return lowMarks(row) <= (t.match(/[.,]/g) ?? []).length;
  const c = (x: string, re: RegExp) => (x.match(re) ?? []).length, sh = mathText(shaped).replace(/∫\s*(?:_\{[^}]*\})?(?:\^\{[^}]*\})?/g, '');
  if (c(t, /\//g) < c(sh, /\//g) || c(t, /sqrt/g) < c(sh, /sqrt/g) || c(t, /\^/g) < c(sh, /\^/g)) return false;
  return lowMarks(row) <= c(t, /[.,]/g) + lay.filter((p) => p.k === 'dot').length;
}
/** 1.9.08: what the strokes show and the reading of a calculation of numbers leaves out, though the reading is a
 *  calculation (on the tablet, 22 Dec 2026, these wrote a wrong result): a minus read as a 1 ((2−5)² read «(215)^2»
 *  gave 46225), a small raised digit lost (√16 + 3² read «sqrt(16)+3» gave 7), a «/» where no fraction bar was drawn
 *  and no «:» was read (ln(1) read «11/11», brackets read «/»). The reading is then not sure: no result is written by
 *  itself (the suggestion still is). An empty list: nothing missing. */
export function shapeDoubts(t: string, row: Stroke[], lay: LayPart[] | null, raw: string): string[] {
  if (/[a-df-wyz]/i.test(t.replace(/sqrt|pi|log|ln|exp/g, ''))) return [];
  const bx = row.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape').map((s) => {
    const p = rawPts(s);
    return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
  });
  const tall = bx.filter((b) => b[3] - b[1] > (b[2] - b[0]) * 0.8).map((b) => b[3] - b[1]).sort((a, b) => a - b);
  const ref = tall[tall.length >> 1] ?? 0;
  if (!ref || tall.length < 2) return [];
  const out: string[] = [];
  const ov = (a: number[], b: number[]) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const w = (b: number[]) => Math.max(0.5, b[2] - b[0]);
  // Strokes written one over the other (the bar of a 5 or a 7, the two strokes of a +, a fraction and its bar) are one sign.
  const groups: number[][] = [];
  // (Each group: its box, how many strokes, how many of them flat.)
  for (const b of [...bx].sort((a, c) => a[0] - c[0])) {
    const fl = b[2] - b[0] >= Math.max(0.5, b[3] - b[1]) * 2.2 ? 1 : 0;
    const g = groups.find((q) => ov(q, b) > Math.min(w(q), w(b)) * 0.6);
    if (g) { g[0] = Math.min(g[0], b[0]); g[1] = Math.min(g[1], b[1]); g[2] = Math.max(g[2], b[2]); g[3] = Math.max(g[3], b[3]); g[4]++; g[5] += fl; }
    else groups.push([...b, 1, fl]);
  }
  // A minus: one flat stroke alone.
  // (Not the bar of a 5 or a 7 written apart: a minus is halfway up the digits beside it, not at their top.)
  const tallG = groups.filter((g) => g[3] - g[1] >= ref * 0.6 && g[3] - g[1] < ref * 1.6);
  const minus = groups.filter((g) => {
    if (g[4] !== 1 || g[2] - g[0] < Math.max(0.5, g[3] - g[1]) * 2.2 || g[2] - g[0] <= ref * 0.25) return false;
    const near = tallG.filter((o) => Math.abs((o[0] + o[2]) - (g[0] + g[2])) / 2 < ref * 1.5);
    const cy = (g[1] + g[3]) / 2;
    if (tallG.some((o) => ov(o, g) > -ref * 0.15 && Math.abs(cy - o[1]) < ref * 0.3)) return false; // on top of a digit
    return !near.length || cy > Math.min(...near.map((o) => o[1])) + ref * 0.3;
  }).length;
  if ((t.match(/[-−–]/g) ?? []).length < minus) out.push(`meno non letti (${minus})`);
  // A raised digit (or a few, as in ²⁰): small, not a dot nor a bar, in the upper part of the sign before it.
  let up = 0, base: number[] | null = null, prevUp = false;
  for (const g of groups) {
    const gw = g[2] - g[0], gh = g[3] - g[1], bh = base ? base[3] - base[1] : 0;
    // (An «=» is two flat strokes: not an exponent.)
    const small = Math.max(gw, gh) >= ref * 0.3 && gh < ref * 0.75 && gw < Math.max(0.5, gh) * 2.2 && g[5] < g[4];
    // (The upper dot of a «:» has the other one under it.)
    const colon = groups.some((o) => o !== g && o[1] > g[3] && Math.min(o[2], g[2]) - Math.max(o[0], g[0]) > -ref * 0.3 && Math.max(o[2] - o[0], o[3] - o[1]) < ref * 0.6);
    if (base && small && !colon && g[3] <= base[1] + bh * 0.6 && g[1] < base[1] + bh * 0.3) { if (!prevUp) up++; prevUp = true; continue; }
    prevUp = false;
    // (Only a sign on one line has an exponent: not a fraction, a bracket around it.)
    if (gh >= ref * 0.6) base = gh < ref * 1.6 && g[4] < 4 ? g : null;
  }
  if ((t.match(/\^|'/g) ?? []).length < up) out.push(`esponenti non letti (${up})`);
  const fr = lay ? lay.filter((p) => p.k === 'frac').length : 0;
  if ((t.match(/\//g) ?? []).length > fr + (raw.match(/[:÷]/g) ?? []).length) out.push('«/» senza linea di frazione');
  return out;
}
/** The row ends with an "=": two flat strokes one over the other, the last things written. */
function endsWithEq(row: Stroke[]): boolean {
  const bx = row.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape').map((s) => {
    const p = rawPts(s);
    return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
  }).sort((a, b) => a[2] - b[2]);
  if (bx.length < 3) return false;
  const [a, b] = bx.slice(-2), flat = (q: number[]) => q[2] - q[0] >= Math.max(1, q[3] - q[1]) * 2.2;
  const w = Math.max(a[2] - a[0], b[2] - b[0]);
  return flat(a) && flat(b) && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > w * 0.5 && Math.abs((a[1] + a[3]) - (b[1] + b[3])) / 2 > w * 0.12
    && Math.abs((a[1] + a[3]) - (b[1] + b[3])) / 2 < w * 0.9 && bx.slice(0, -2).every((q) => q[2] <= Math.max(a[2], b[2]));
}
/** A reading without the final "=" that was written (read as a 5, an s, a minus, or lost): put back. */
function withEq(t: string, eq: boolean): string {
  if (!eq || /=\s*\??\s*$/.test(t)) return t;
  return /[5sSñzZrR\-−–]\s*$/.test(t) ? t.replace(/[5sSñzZrR\-−–]\s*$/, '=') : `${t}=`;
}
/** Whether a reading of handwriting can be what was written. Readings of the tablet (13 Dec 2026) that gave a wrong
 *  result: log read as 109 or 108 (10910/0.0011), √ read as 1 with e⁰ as e0 (11441e0), a stacked fraction read flat
 *  (11+22 for (1 + 1/2)²), a derivative of nothing (d/dx /1³). */
export function handPlausible(t: string, row?: Stroke[]): boolean {
  if (/(?<![\d.])10[89]\d/.test(t)) return false;
  if (/\de\d/.test(t)) return false;
  if (/d\/d[a-z]\s*[/*^+=)]/.test(t)) return false;
  // Three 1s in a row: brackets or braces read as 1 (2·{3+[4−(1+1)]} read «2.3+(4-1)+1111» on the tablet, 13 Dec).
  if (/111/.test(t)) return false;
  // Numbers and one letter alone at the very end: the "=" read as a letter (√16 + 3² = read «sqrt(16)+3^2r»).
  if (/^[^a-z]*[\d)]\s*[a-wyz]\s*$/i.test(t.replace(/sqrt|pi|log(?:_\d+)?|ln|exp/g, '0'))) return false;
  // An exponent inside an exponent (2x² + 3x read «2^(x^2)+3x», the 2 before x taken as a base), x times x with a
  // digit between them (y′ = x² + 5x read «x2x5x»): never written by hand.
  if (/\d\s*\^\s*\(?[^()+\-=]*\^/.test(t) || /(?<![a-z])x\^?\{?\d+\}?x/.test(t)) return false;
  // A space inside a number (log10(1000) + ln(1) read «… +11 111»).
  if (/\d[ \t]+\d/.test(t)) return false;
  // A lone letter between two brackets in a calculation of numbers: the "+" of 3/4 + 2/5 read as t.
  if (/\)\s*[a-wyz]\s*\(/.test(t)) return false;
  // lim x - 0: the arrow not read, and what follows it maybe neither (∞ read as 0 gave 1/3 for lim x→∞ (2x+1)/(x+3)).
  if (/lim\s*[a-z]\s*[-−–]/.test(t)) return false;
  if (row && !/\/|∫|lim/.test(t) && stackedBar(row)) return false;
  // The letters left once the names (sin, lim, Taylor…), the function written on the left (f(x) =, y′ =), the d of
  // d/dx and dx and e are taken out: one variable at most, and never a letter that is a misread bracket (c, l, i, s, o).
  const rest = t.toLowerCase().replace(/\s+/g, '')
    .replace(/sqrt|sin|cos|tan|log|ln|exp|lim|taylor|maclaurin|ordine|primitiva|derivata|di(?=[\d(])|in(?=[a-z]=)|pi|oo/g, ' ')
    .replace(/(^|;)\s*[fyg]\s*'*\s*(\(\s*[a-z]\s*\))?\s*=?/g, '$1')
    .replace(/d\s*\/\s*d\s*[a-z]/g, ' ').replace(/d\s*[a-z]\s*$/, ' ').replace(/e(?=\^)|\be(?=[^a-z]|$)/g, ' ').replace(/_\{[^}]*\}|\^\{[^}]*\}/g, ' ');
  const vars = new Set(rest.match(/[a-z]/g) ?? []);
  if (vars.size > 1 || [...vars].some((v) => 'cilos'.includes(v))) return false;
  // ∫ eˣ dy, d/dy x³: the variable of the d is not in the function (a dx read as dy).
  const dv = (/∫/.test(t) ? /d\s*([a-z])\s*$/.exec(t.split(';')[0]) : null)?.[1] ?? /d\s*\/\s*d\s*([a-z])/.exec(t)?.[1];
  if (dv && vars.size && !vars.has(dv)) return false;
  return true;
}
/** As recognizeMath, also telling whether the calculation ended with "=" (a question waiting for its result). */
/** Why the last reading of a calculation was set aside, and the shapes found in its strokes (for the tests on a device). */
let why: string[] = [];
export const mathWhy = () => why.join(' | ');
/** The boxes of the strokes of a calculation, rounded (for the tests on a device: the same strokes again on the PC). */
export const strokeBoxes = (strokes: Stroke[]) => strokes.map((s) => { const p = rawPts(s); return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])), p.length].map(Math.round).join(','); }).join(' ');
export async function recognizeMathInfo(strokes: Stroke[], lang = hwLang()): Promise<{ text: string; equals: boolean; valid: boolean; sure: boolean }> {
  why = [];
  // Google's reader (and the test reader): integral signs, fractions written as on paper, the raised dot for "times",
  // small raised exponents and primes are found by their shape first, and each piece is read on its own (the reader
  // sees them as separate lines or as a decimal point). Several lines (f(x) = … and under it f′(x) =) are read one by one.
  if (hwMock || getHwEngine() === 'mlkit') {
    const out: string[] = [], rawOut: string[] = [];
    let equals = false, any = false, bad = false, unsure = false;
    strokes.forEach((s, i) => drawn.set(s, i));
    for (const row of mathRows(level(strokes))) {
      let lay = mathLayout(row);
      const eqEnd = endsWithEq(row);
      let t = '', eq = false, shaped = '';
      if (lay) {
        let raw = withEq(await composeLayout(lay, lang), eqEnd);
        shaped = raw;
        // An integral sign needs its d + variable (∫ x² dx): without it the tall stroke was a big digit (a 2, a 3)
        // or a bracket written fast, and it is read again as writing.
        if (lay.some((p) => p.k === 'int') && !/d\s*[a-zθ]\s*(=\s*\??\s*)?$/i.test(raw.replace(/[×✕✖]/g, 'x'))) {
          // The shapes found again without the integral: the raised stroke next to the tall one is then an exponent
          // (2⁵ − 3³ read «2^5-335» on the tablet, 14 Dec: the first 3 taken for ∫, the second for what follows).
          const again = mathLayout(row, true);
          const plain: LayPart[] = again ?? lay.map((p) => (p.k === 'int' ? { k: 'run', s: [...(p.sign ? [p.sign] : []), ...p.hi, ...p.lo] } : p));
          raw = withEq(await composeLayout(plain, lang), eqEnd);
          if (again) { lay = again; shaped = raw; }
        }
        eq = /=\s*\??\s*$/.test(raw);
        t = mathText(raw);
        if (!validMath(t)) t = '';
        else rawOut[out.length] = raw;
        // A row of words (Taylor, MacLaurin, ordine, primitiva, lim) where letters came out raised: a bouncing hand,
        // not exponents. The row read as one line is better there (e x is put back as eˣ afterwards).
        if (t && /taylor|maclaurin|ordine|primitiv|derivat|\blim/i.test(t.replace(/\s+/g, '')) && /\^\(?[a-df-wyz]/i.test(raw)) t = '';
      }
      if (!t) {
        // (With «Impara la mia scrittura», the person's own reading of the row when Google's readings are no calculation.)
        const google = (await readLine(row, lang)).map((g) => withEq(g, eqEnd)), mine = readMine(asWritten(row), google, drawnRank);
        // (After Google's readings: a whole row may hold a fraction, a prime or ∫, which the samples read flat.)
        const joined = [...google, ...(mine ? [mine] : [])];
        const norm = joined.map(mathText);
        const i = Math.max(0, norm.findIndex((x) => validMath(x)));
        t = norm[i] ?? '';
        eq = !!joined[i] && /=\s*\??\s*$/.test(joined[i]);
        rawOut[out.length] = joined[i] ?? '';
        // (f′(x) =, y′ =, F(x) = alone are fine: what f is was written on the line above.)
        if (t && !validMath(t) && !/^[a-zA-Z]\s*['’′]+\s*(?:\([^)]*\))?$|^[A-Z]\s*\(\s*[a-z]\s*\)$/.test(t.trim())) { bad = true; why.push(`non è un calcolo: «${t}»`); }
      }
      // A reading that cannot be what was written (log read as 109, √ as 1, a fraction flattened): no result from it.
      why.push(`riga ${out.length + 1}: forme ${lay ? lay.map((q) => q.k).join(',') : 'nessuna'}, = in fondo ${eqEnd ? 'sì' : 'no'}, segni bassi ${lowMarks(row)}${shaped ? ', a pezzi «' + shaped + '»' : ''}`);
      if (t && !handPlausible(t, row)) { bad = true; why.push(`impossibile: «${t}»`); }
      // What the shape of the strokes shows must be in the reading: the fraction bars, exponents and roots read by
      // their shape (the tablet, 13 Dec: 3/4·8/9 read «(3/4)*8», 2⁵−3³ read «2^5-335», 0,5²+0,75 read «0.5+0.75»),
      // and a decimal comma written low on the line (1,25 × 0,8 read «125*98»). Only for numbers: with letters a
      // raised letter or a prime may look like an exponent (s^in, (x³ − x)′).
      if (t && !fitsShape(t, row, lay, shaped)) { bad = true; why.push(`non segue la forma: «${t}»`); }
      if (t && !bad) { const d = shapeDoubts(t, row, lay, rawOut[out.length] ?? ''); if (d.length) { unsure = true; why.push(`incerta: ${d.join(', ')}`); } }
      if (t) { out.push(t); equals = eq; any = true; }
    }
    // f(x) = … and under it f′(x) =: the two rows read together, where the marks of the second are primes (f1x), f,'cx)).
    if (out.length === 2) {
      const both = mathText(`${out[0]}; ${rawOut[1] ?? ''}`);
      if (/^f\(x\)=[^;]+; (?:f'+|F)\(x\)$/.test(both) && validMath(both)) return { text: both, equals: true, valid: true, sure: !unsure };
    }
    if (any) return { text: joinRows(out), equals, valid: !bad, sure: !unsure };
  }
  const ls = await recognizeLines(strokes, lang);
  let equals = false;
  const pick = (cands: string[]) => {
    const norm = cands.map(mathText);
    const i = Math.max(0, norm.findIndex((t) => validMath(t)));
    if (cands[i] && /=\s*\??\s*$/.test(cands[i])) equals = true;
    return norm[i] ?? '';
  };
  const picked = ls.map(pick).filter(Boolean);
  return { text: picked.join('; '), equals, valid: picked.length > 0 && picked.every(validMath), sure: true };
}

/** The pieces of a calculation read and put together as text (before mathText). */
export async function composeLayout(lay: LayPart[], lang: string): Promise<string> {
  const parts = await Promise.all(lay.map(async (p) => {
    if (p.k === 'dot') return '*';
    if (p.k === 'sym') return p.t;
    if (p.k === 'root') return p.s.length ? `sqrt(${await readPart(p.s, lang)})` : '√';
    if (p.k === 'frac') {
      const [n, d] = await Promise.all([readPart(p.num, lang), readPart(p.den, lang)]);
      // d/dx written as a fraction (the d often read as a 0 or a ∂).
      if (/^[d∂0o]$/i.test(n) && /^[d∂0o][a-z]$/i.test(d)) return `d/d${d.slice(1)} `;
      return `(${wrap(n)}/${wrap(d)})`;
    }
    if (p.k === 'int') {
      const [lo, hi] = await Promise.all([readPart(p.lo, lang), readPart(p.hi, lang)]);
      return lo || hi ? `∫_{${lo || '0'}}^{${hi || '?'}} ` : '∫ ';
    }
    // A tick after a letter: a prime, whatever it looked like to the reader (' ’ 1 l / ,), unless it is clearly a digit.
    if (p.k === 'prime') { const d = await readPart(p.s, lang); return /^[02-9]$/.test(d) ? `^${d}` : "'"; }
    if (p.k === 'sup') { const e = (await readPart(p.s, lang)).replace(/^[×✕✖]$/, 'x'); return /^[-−]?[\w.,()]+$/.test(e) ? `^${wrap(e)}` : e; }
    return readPart(p.s, lang, true);
  }));
  // The letters before a bracket found by its shape: "1og10", "10910", "lo9" are log (with its base), "en", "In" ln.
  for (let i = 0; i + 1 < lay.length; i++) {
    const nx = lay[i + 1];
    if (nx.k !== 'sym' || nx.t !== '(' || lay[i].k !== 'run') continue;
    const t = parts[i], m = /^(.*?)([lI1|][oO0][g9q])(\d*)$/.exec(t);
    if (m && !/[a-z]$/i.test(m[1])) parts[i] = m[1] + 'log' + m[3];
    else parts[i] = t.replace(/(^|[^a-z])[lI1|eé][nh]$/, '$1ln');
  }
  return parts.join('');
}

/**
 * The rows of a written calculation. Lines of writing as groupLines makes them, joined again where one row belongs to
 * the next: the bounds of an integral, the numerator and the denominator of a fraction, an exponent written high.
 */
export function mathRows(strokes: Stroke[]): Stroke[][] {
  const rows = groupLines(strokes);
  if (rows.length < 2) return rows;
  const rb = (s: Stroke) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); } return [x0, y0, x1, y1]; };
  const info = (r: Stroke[]) => {
    const bs = r.map(rb), hs = bs.filter((b) => b[3] - b[1] >= (b[2] - b[0]) * 0.45).map((b) => b[3] - b[1]);
    const h = median(hs.length ? hs : bs.map((b) => b[3] - b[1]));
    const core = bs.filter((b) => b[3] - b[1] >= h * 0.5);
    return { bs, h: Math.max(1, h), top: median(core.map((b) => b[1])), bot: median(core.map((b) => b[3])), x0: Math.min(...bs.map((b) => b[0])), x1: Math.max(...bs.map((b) => b[2])), flatOnly: bs.every((b) => b[2] - b[0] >= (b[3] - b[1]) * 2.2) };
  };
  const linked = (a: Stroke[], b: Stroke[]) => {
    const A = info(a), Bi = info(b);
    const hx = Math.max(A.h, Bi.h);
    const xOver = Math.min(A.x1, Bi.x1) - Math.max(A.x0, Bi.x0) > -hx * 0.5;
    if (!xOver) return false;
    // A tall stroke of one row reaching well into the other (an integral sign and its bounds).
    const nearX = (q: number[], r: typeof A) => q[0] < r.x1 + hx * 0.5 && q[2] > r.x0 - hx * 0.5;
    if (A.bs.some((q) => q[3] - q[1] > A.h * 1.6 && q[3] > Bi.top - Bi.h * 0.4 && nearX(q, Bi)) || Bi.bs.some((q) => q[3] - q[1] > Bi.h * 1.6 && q[1] < A.bot + A.h * 0.4 && nearX(q, A))) return true;
    // A row that is only a bar, with writing just above and below: a fraction.
    const gap = Bi.top - A.bot;
    if ((A.flatOnly || Bi.flatOnly) && gap < hx * 1.2) return true;
    // A fraction bar in one row with its other side in the other: under (or over) most of that writing, and close to it.
    const isBar = (q: number[]) => q[2] - q[0] >= hx * 0.45 && q[3] - q[1] <= (q[2] - q[0]) * 0.22;
    // (Over most of that writing, or most of the bar over it: two fractions side by side, each with its own bar.)
    const spans = (q: number[], r: typeof A) => Math.min(q[2], r.x1) - Math.max(q[0], r.x0) >= Math.min(r.x1 - r.x0, q[2] - q[0]) * 0.5;
    // (A denominator written in a hurry can sit a full letter below the bar.)
    if (A.bs.some((q) => isBar(q) && spans(q, Bi) && Bi.top - q[3] < hx * 1.25 && Bi.top > q[1])) return true;
    // (Further down still when that row is only what sits under the bar.)
    if (A.bs.some((q) => isBar(q) && Bi.x0 > q[0] - hx * 0.3 && Bi.x1 < q[2] + hx * 0.3 && Bi.top - q[3] < hx * 1.7 && Bi.top > q[1])) return true;
    // (The writing before the fraction, 2 + ½, comes down past the bar: its bottom may be a little under it.)
    if (Bi.bs.some((q) => isBar(q) && spans(q, A) && q[1] - A.bot < hx * 1.25 && A.bot < q[3] + hx * 0.5)) return true;
    // Smaller writing just over or under bigger writing (an exponent or a bound written a little apart).
    if (Math.min(A.h, Bi.h) <= Math.max(A.h, Bi.h) * 0.72 && gap < hx * 0.45) return true;
    return false;
  };
  const out = [rows[0]];
  for (const r of rows.slice(1)) { if (linked(out[out.length - 1], r)) out[out.length - 1] = [...out[out.length - 1], ...r]; else out.push(r); }
  return out;
}

/** A piece put together with others: in brackets unless it is a plain number or one letter. */
const wrap = (t: string) => (/^-?(?:[\d.,]+|[a-z])$/i.test(t) ? t : `(${t})`);
/** One piece of a calculation, read as a single line: the first reading made only of maths signs (words too, for a
 *  run of writing: "primitiva di", "Taylor"), without spaces inside small pieces (exponents, bounds). */
async function readPart(strokes: Stroke[], lang: string, words = false): Promise<string> {
  if (!strokes.length) return '';
  const c = await readLine(strokes, lang);
  // «Impara la mia scrittura»: the person's own samples read each sign (Google's reader settles a 1 written like a 7).
  if (!words) { const mine = readMine(asWritten(strokes), c, drawnRank); if (mine) return mine; }
  // Readings without stray letters first ("+" read as "t", "5" as "b"): only digits, signs and function names.
  const signs = (x: string) => /^[\s\d+\-−–*×·:÷/^=().,√π²³|]+$/.test(x.replace(/sqrt|sin|cos|tan|log|ln|exp|pi|\be\b|x/g, ''));
  // (A lone letter x read also as "×": the letter, a times sign alone is never a piece.)
  if (!words && c.some((x) => /^\s*[xX]\s*$/.test(x)) && c.some((x) => /^\s*[×✕✖]\s*$/.test(x))) return 'x';
  const t = (words ? undefined : c.find(signs)) ?? c.find((x) => /^[\s\da-z+\-−–*×·:÷/^=().,√π²³'’∫|<>]+$/i.test(x)) ?? c[0] ?? '';
  if (words) return t.replace(/\s+/g, ' ').trim();
  // A small piece (exponent, bound, numerator…) is mostly a number: l, I, | are 1 and o, O are 0 there.
  const n = t.replace(/\s+/g, '');
  return /^[lI|]$/.test(n) ? '1' : /\d/.test(n) ? n.replace(/(?<=\d|^)[lI|](?=\d|$)/g, '1').replace(/(?<=\d)[oO]|[oO](?=\d)/g, '0') : n;
}

export type LayPart = { k: 'run' | 'sup'; s: Stroke[] } | { k: 'dot' } | { k: 'frac'; num: Stroke[]; den: Stroke[] }
  | { k: 'int'; lo: Stroke[]; hi: Stroke[]; sign?: Stroke } | { k: 'prime'; s: Stroke[] } | { k: 'root'; s: Stroke[] } | { k: 'sym'; t: '(' | ')' };
type Box = [number, number, number, number];
const median = (a: number[]) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };
/** The points of a stroke (strokeBox adds the pen's width: a dot would look as big as a letter). */
const rawPts = (s: Stroke): [number, number][] => { const o: [number, number][] = []; for (let i = 0; i < s.pts.length; i += 3) o.push([s.pts[i], s.pts[i + 1]]); return o; };
/** How far the stroke strays from the straight line between two of its points, on each side (signed). */
function sideDev(p: [number, number][], a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  let pos = 0, neg = 0;
  for (const q of p) { const c = ((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L; if (c > pos) pos = c; if (c < neg) neg = c; }
  return { pos, neg: -neg, L };
}

/**
 * The shape of a written calculation, from left to right: integral signs (with their bounds), fraction bars (with what
 * is above and below), dots at mid height (times), small raised writing (exponents) and primes (f′, y″). Null when
 * there is none of these. Everything is measured against the writing next to it, not against one line for the whole
 * calculation: small, slanted or uneven writing (a line that climbs, a digit a bit lower) still reads right.
 */
export function mathLayout(strokes: Stroke[], noInt = false): LayPart[] | null {
  const ink = strokes.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape');
  if (ink.length < 2 || ink.length > 80) return null;
  const box = new Map<Stroke, Box>(ink.map((s) => { const p = rawPts(s); return [s, [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]]; }));
  const B = (s: Stroke) => box.get(s)!;
  const W = (s: Stroke) => B(s)[2] - B(s)[0], H = (s: Stroke) => B(s)[3] - B(s)[1];
  const CX = (s: Stroke) => (B(s)[0] + B(s)[2]) / 2, CY = (s: Stroke) => (B(s)[1] + B(s)[3]) / 2;
  // The size of the writing: the middle height of the strokes that are not flat (bars, minus) and not dots.
  const hs0 = ink.filter((s) => W(s) < H(s) * 2.2).map(H);
  const big0 = hs0.filter((h) => h >= median(hs0) * 0.45);
  const ref = Math.max(3, median(big0.length ? big0 : hs0.length ? hs0 : ink.map(W)));
  // Flat: a bar or a minus (a dot drawn as a tiny dash is a dot, not a bar).
  const isFlat = (s: Stroke) => W(s) >= H(s) * 2.2 && W(s) > Math.max(2.5, ref * 0.26);
  const used = new Set<Stroke>();
  const parts: { x: number; p: LayPart }[] = [];

  // ---- fraction bars: a long flat stroke with writing just above it and just below it ----
  // (A bar drawn on a slope is taller than a flat one: still a bar when it is a straight line.)
  const chordDev = (s: Stroke) => { const p = rawPts(s), a = p[0], z = p[p.length - 1], d = sideDev(p, a, z); return Math.max(d.pos, d.neg); };
  const flat = ink.filter((s) => !used.has(s) && W(s) >= ref * 0.45 && (H(s) <= W(s) * 0.22 || (H(s) <= W(s) * 0.36 && chordDev(s) <= W(s) * 0.07))).sort((a, b) => W(b) - W(a));
  for (const bar of flat) {
    if (used.has(bar)) continue;
    const b = B(bar), w = W(bar), cy = CY(bar);
    // Above or below the bar: (almost) all of it within the bar's length (a "+" or "=" next to it is not).
    const over = (s: Stroke) => { const cx = CX(s), q = B(s); return cx > b[0] - w * 0.02 && cx < b[2] + w * 0.02 && Math.min(q[2], b[2] + w * 0.12) - Math.max(q[0], b[0] - w * 0.12) >= W(s) * 0.6; };
    // A dot at the bar's height, beside it, is a times sign between fractions, not part of them.
    const dotBeside = (s: Stroke) => Math.max(W(s), H(s)) <= Math.max(2.5, ref * 0.26) && Math.abs(CY(s) - cy) < ref * 0.45;
    // A sign written right next to the bar, touching it or over its end: the "+" (its upright crosses the bar's line,
    // its crossbar lies on it), the "-" or "=" that follows. It is not part of the numerator or the denominator.
    const atEnd = (s: Stroke) => CX(s) < b[0] + ref * 0.7 || CX(s) > b[2] - ref * 0.7 || B(s)[0] > b[2] - ref * 0.3 || B(s)[2] < b[0] + ref * 0.3;
    // (Centred on the bar's line, or crossed by a short flat stroke of its own: a digit running into the bar is neither.)
    const crossbar = (s: Stroke) => ink.some((o) => o !== s && o !== bar && W(o) >= H(o) * 1.5 && W(o) < ref * 1.2 && B(o)[0] < CX(s) && B(o)[2] > CX(s) && CY(o) > B(s)[1] && CY(o) < B(s)[3]);
    const across = (s: Stroke) => atEnd(s) && H(s) < ref * 1.1 && B(s)[1] < cy - ref * 0.12 && B(s)[3] > cy + ref * 0.12 && (Math.abs(CY(s) - cy) < ref * 0.3 || crossbar(s));
    const ups = ink.filter((s) => s !== bar && !used.has(s) && across(s));
    const pastEnd = (s: Stroke) => B(s)[2] > b[2] + ref * 0.1 || B(s)[0] < b[0] - ref * 0.1;
    const meets = (s: Stroke, o: Stroke) => B(s)[0] <= B(o)[2] && B(o)[0] <= B(s)[2] && B(s)[1] <= B(o)[3] && B(o)[1] <= B(s)[3];
    const sideSign = (s: Stroke) => atEnd(s) && H(s) < ref * 1.1 && (
      ups.includes(s) || // the upright of a "+" across the bar's line
      (Math.abs(CY(s) - cy) < ref * 0.35 && H(s) < ref * 0.45 && (pastEnd(s) || ups.some((o) => meets(s, o)))) || // its crossbar, a minus
      (isFlat(s) && Math.abs(CY(s) - cy) < ref * 0.7 && pastEnd(s))); // a bar of "=" beside it
    const keep = (s: Stroke) => s !== bar && !used.has(s) && !dotBeside(s) && !sideSign(s);
    // Written in a hurry a digit can run into the bar: still above (below) it when most of it is on that side.
    const num = ink.filter((s) => keep(s) && over(s) && (B(s)[3] <= cy + ref * 0.15 || (B(s)[3] <= cy + ref * 0.45 && CY(s) < cy - ref * 0.3)) && B(s)[3] > cy - ref * 1.6);
    const den = ink.filter((s) => keep(s) && over(s) && (B(s)[1] >= cy - ref * 0.15 || (B(s)[1] >= cy - ref * 0.45 && CY(s) > cy + ref * 0.3)) && B(s)[1] < cy + ref * 1.6);
    // A short stroke on the bar's line that belongs to the digit it touches (the top of a 5, the foot of a 1):
    // with the denominator when it touches a stroke of it, with the numerator when it touches only the numerator.
    const near = (s: Stroke, o: Stroke) => { const t = ref * 0.15; return B(s)[0] <= B(o)[2] + t && B(o)[0] <= B(s)[2] + t && B(s)[1] <= B(o)[3] + t && B(o)[1] <= B(s)[3] + t; };
    for (const s of ink) {
      if (s === bar || used.has(s) || ups.includes(s) || dotBeside(s) || H(s) > ref * 0.5 || CX(s) < b[0] - ref * 0.3 || CX(s) > b[2] + ref * 0.3) continue;
      if (W(s) >= H(s) * 1.6 && pastEnd(s) && (CX(s) > b[2] || CX(s) < b[0])) continue; // a bar of the "=" after it, even touching the digits
      const glued = [...num, ...den].some((o) => o !== s && meets(s, o));
      if (!glued && (ups.some((o) => meets(s, o)) || (isFlat(s) && pastEnd(s) && W(s) > ref * 0.5 && Math.abs(CY(s) - cy) < ref * 0.7))) continue; // the crossbar of a "+", a bar of "="
      const inN = num.includes(s), inD = den.includes(s);
      const tie = sideSign(s) ? meets : near; // a sign beside the bar joins only what it really touches
      let tN = num.some((o) => o !== s && tie(s, o)), tD = den.some((o) => o !== s && tie(s, o));
      if (tN && tD) { tN = num.some((o) => o !== s && meets(s, o)); tD = den.some((o) => o !== s && meets(s, o)); } // the one it really touches
      if (tD && !tN) { if (inN) num.splice(num.indexOf(s), 1); if (!inD) den.push(s); }
      else if (tN && !tD) { if (inD) den.splice(den.indexOf(s), 1); if (!inN) num.push(s); }
      else if (inN && inD) den.splice(den.indexOf(s), 1); // on the line, touching nothing: one side only
    }
    (globalThis as any).__fdbg?.push({ bar: B(bar), ref, num: num.map(B), den: den.map(B), ups: ups.map(B) });
    if (!num.length || !den.length) continue;
    // A "=" is two bars of the same length, one over the other, with nothing else between them.
    if (num.length === 1 && den.length === 1 && [num[0], den[0]].every((o) => isFlat(o))) continue;
    // Grow each side with what touches it (a tall numerator 12 + 1, a two-storey exponent…).
    const grow = (set: Stroke[], up: boolean) => {
      let more = true;
      while (more) {
        more = false;
        const x0 = Math.min(...set.map((s) => B(s)[0])), x1 = Math.max(...set.map((s) => B(s)[2]));
        for (const s of ink) {
          if (s === bar || used.has(s) || set.includes(s) || num.includes(s) || den.includes(s) || sideSign(s)) continue;
          const q = B(s);
          if (Math.min(q[2], x1 + ref * 0.15) - Math.max(q[0], x0 - ref * 0.15) < W(s) * 0.5) continue;
          if (CX(s) < b[0] - ref * 0.1 || CX(s) > b[2] + ref * 0.1) continue; // beside the bar (a "+" written low before it)
          if ((isFlat(s) || dotBeside(s)) && Math.abs(CY(s) - cy) < ref * 0.5) continue; // a "=", "−" or "·" next to the bar
          if (up ? q[3] <= cy + ref * 0.15 && q[3] > cy - ref * 2 : q[1] >= cy - ref * 0.15 && q[1] < cy + ref * 2) { set.push(s); more = true; }
        }
      }
    };
    grow(num, true); grow(den, false);
    [bar, ...num, ...den].forEach((s) => used.add(s));
    // (Placed a little in from the bar's left end: a bar drawn in a hurry starts under the sign before it, the dot of ·.)
    parts.push({ x: Math.min(b[0] + ref * 0.4, ...[...num, ...den].map((o) => B(o)[0])), p: { k: 'frac', num, den } });
  }
  // ---- integral signs: a tall stroke shaped like a long S (not a bracket, not a straight slash, no crossbar as an f) ----
  // (noInt: the row has no d + variable, so a tall stroke was a big digit, its raised neighbour an exponent: 3³.)
  for (const s of noInt ? [] : ink) {
    if (used.has(s)) continue; // already in a fraction
    const h = H(s), w = W(s);
    const others = ink.filter((o) => o !== s && !isFlat(o)).map(H);
    const oref = others.length ? median(others.filter((x) => x >= median(others) * 0.45)) : ref;
    if (h < Math.max(oref * 1.9, 8) || w > h * 0.75) continue;
    const p = rawPts(s);
    const top = p.reduce((m, q) => (q[1] < m[1] ? q : m)), bot = p.reduce((m, q) => (q[1] > m[1] ? q : m));
    if (top[0] < bot[0]) continue; // it leans the wrong way: the top of ∫ is on the right
    const d = sideDev(p, top, bot);
    // It bends both ways (a long S, or a straight stroke with a hook at each end), not one way like ( or ).
    if (!(d.pos > h * 0.03 && d.neg > h * 0.03)) continue;
    // Its middle between its ends (a bracket bulges out at the middle: "(" is leftmost there, ")" rightmost).
    { const bb = B(s), mid = p.reduce((m, q) => (Math.abs(q[1] - (bb[1] + bb[3]) / 2) < Math.abs(m[1] - (bb[1] + bb[3]) / 2) ? q : m));
      const rx = (mid[0] - bb[0]) / Math.max(1, w);
      if (rx < 0.15 || rx > 0.85) continue; }
    // A "2" or a "z" written tall: a long flat run along the bottom (the tail of ∫ only curls a little).
    const low = p.filter((q) => q[1] > B(s)[3] - h * 0.15).map((q) => q[0]);
    if (Math.max(...low) - Math.min(...low) > h * 0.45) continue;
    // An "f": a short bar across the middle.
    const b = B(s);
    if (ink.some((o) => o !== s && isFlat(o) && W(o) < h * 0.6 && B(o)[0] < CX(s) && B(o)[2] > CX(s) && CY(o) > b[1] + h * 0.15 && CY(o) < b[3] - h * 0.3)) continue;
    // Bounds: small writing at the top right and at the bottom (right or below), before the body starts.
    const reach = b[2] + ref * 0.35;
    const zone = (o: Stroke, up: boolean) => !used.has(o) && o !== s && B(o)[0] < reach && B(o)[2] > b[0] - h * 0.2 && H(o) < h * 0.5 &&
      (up ? CY(o) < b[1] + h * 0.3 && B(o)[3] < b[1] + h * 0.5 : CY(o) > b[3] - h * 0.3 && B(o)[1] > b[1] + h * 0.55);
    const grow = (set: Stroke[], up: boolean) => {
      for (let more = true; more; ) {
        more = false;
        const x1 = Math.max(...set.map((o) => B(o)[2]));
        for (const o of ink) {
          if (set.includes(o) || used.has(o) || o === s) continue;
          const near = B(o)[0] < x1 + ref * 0.6 && B(o)[0] > b[0];
          const sameRow = set.some((t) => Math.abs(CY(t) - CY(o)) < Math.max(H(t), ref * 0.4) * 0.7);
          if (near && sameRow && H(o) < h * 0.5) { set.push(o); more = true; }
        }
      }
    };
    const hi = ink.filter((o) => zone(o, true)), lo = ink.filter((o) => zone(o, false));
    if (hi.length) grow(hi, true);
    if (lo.length) grow(lo, false);
    [s, ...hi, ...lo].forEach((o) => used.add(o));
    parts.push({ x: b[0], p: { k: 'int', lo, hi, sign: s } });
  }

  const bareRoots: number[] = [], roots: Stroke[][] = []; // right ends of root signs with nothing under a bar (√16 written without one)
  // ---- the square root sign, in one stroke: a small tick on the left at mid height, down to the bottom, a long rise
  // to the top on the right (and maybe the bar over what is under it). Google's reader takes it for a 5 or a v. ----
  for (const s of ink) {
    if (used.has(s) || s.pts.length < 12) continue;
    const q = B(s), w = W(s), h = H(s);
    if (h < ref * 0.8 || w < h * 0.35) continue;
    const P = rawPts(s);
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
    const under = ink.filter((o) => { if (o === s || used.has(o)) return false; const r = B(o), cx = (r[0] + r[2]) / 2; return cx > hx && cx < q[2] + ref * 0.15 && r[1] >= q[1] - ref * 0.1 && r[3] <= q[3] + ref * 0.3; });
    used.add(s); under.forEach((o) => used.add(o));
    if (!under.length) bareRoots.push(q[2]);
    else roots.push(under);
    parts.push({ x: q[0], p: { k: 'root', s: under } });
  }

  const bars = parts.filter((x) => x.p.k === 'frac').map((x) => flat.find((f) => B(f)[0] === x.x && used.has(f))!).filter(Boolean);

  // ---- the rest, measured against its neighbours ----
  // The other stroke of a sign of two (the flag of a 5, the second stroke of a 4) that comes out past the end of the
  // fraction bar or of the root's bar: it goes with its sign (2/5 + 1/5 read (1/5)⁵ on the PC tests).
  {
    const close = (a: Stroke, b: Stroke) => { const r = Math.max(0.8, ref * 0.15), pb = rawPts(b); return rawPts(a).some(([x, y]) => pb.some(([u, v]) => Math.hypot(x - u, y - v) < r)); };
    const groups = [...parts.flatMap((x) => (x.p.k === 'frac' ? [x.p.num, x.p.den] : [])), ...roots];
    for (const g of groups) for (const o of ink) {
      if (used.has(o) || !g.length) continue;
      const d = g.find((m) => close(o, m) && B(o)[0] >= B(m)[0] && B(o)[0] < B(m)[2] && B(o)[1] >= B(m)[1] - ref * 0.1 && B(o)[3] <= B(m)[3] + ref * 0.1
        // (A flat piece only at the top, as the flag of a 5: an "=" or a dot after it stays out.)
        && Math.max(W(o), H(o)) > ref * 0.2 && !(isFlat(o) && CY(o) > B(m)[1] + H(m) * 0.3)
        && !(W(o) >= H(o) * 2 && ink.some((e) => e !== o && !used.has(e) && W(e) >= H(e) * 2 && Math.abs(CY(e) - CY(o)) < ref * 0.6 && Math.min(B(e)[2], B(o)[2]) - Math.max(B(e)[0], B(o)[0]) > W(o) * 0.4)));
      if (d) { g.push(o); used.add(o); }
    }
    // √16 under a short bar: the digit right after the last one under it, with no gap, is part of the same number.
    for (const g of roots) for (let more = true; more; ) {
      more = false;
      const x2 = Math.max(...g.map((m) => B(m)[2])), last = g.reduce((a, m) => (B(m)[2] > B(a)[2] ? m : a));
      const n = ink.filter((o) => !used.has(o) && B(o)[0] > B(last)[0] && B(o)[0] < x2 + ref * 0.3 && !isFlat(o) && Math.max(W(o), H(o)) > ref * 0.3
        && Math.abs(CY(o) - CY(last)) < ref * 0.35 && Math.abs(H(o) - H(last)) < Math.max(H(last), H(o)) * 0.45).sort((a, b) => B(a)[0] - B(b)[0])[0];
      if (n) { g.push(n); used.add(n); more = true; }
    }
  }
  const rest = ink.filter((s) => !used.has(s)).sort((a, b) => B(a)[0] - B(b)[0]);
  const tiny = (s: Stroke) => Math.max(W(s), H(s)) <= Math.max(2.5, ref * 0.26);
  const tall = (s: Stroke) => !isFlat(s) && !tiny(s) && H(s) >= ref * 0.5;
  /** Something written right under this stroke (the dot of an i, the bar of a 5): it is part of that letter. */
  // (Not the "=" that starts right after an exponent: 2³= with the 3 over the start of its top bar.)
  const onTopOf = (s: Stroke, side = 0.15) => rest.some((o) => o !== s && !(isFlat(o) && B(o)[0] > CX(s) - ref * 0.05) && B(o)[1] > B(s)[3] - ref * 0.1 && CX(s) > B(o)[0] - ref * side && CX(s) < B(o)[2] + ref * side && B(o)[1] < B(s)[3] + ref * 0.9);
  const kind = new Map<Stroke, 'sup' | 'dot' | 'prime'>();
  // Brackets by their shape: one tall, narrow curve, its ends on one side and its middle on the other. Google's
  // reader alone takes "(" for a 1 or a l (so "(2+3)" became "12+3)" and the calculation was wrong or missing).
  // They stay in the writing the rest is measured against, but are never an exponent, a prime or a dot.
  const brk = new Map<Stroke, '(' | ')'>();
  for (const s of rest) {
    const q = B(s), w = W(s), h = H(s);
    if (w < h * 0.06 || s.pts.length < 15) continue;
    // The writing around it: a bracket written in a hurry is hardly taller than the digits, but it reaches as high as
    // they do and goes down below their line (square brackets and braces too). A 1, a 7 or a 3 stay on the line.
    const nb = rest.filter((o) => o !== s && !isFlat(o) && H(o) >= ref * 0.6 && H(o) <= ref * 1.4 && Math.abs(CX(o) - CX(s)) < ref * 3);
    const out = nb.length >= 2 && q[1] <= median(nb.map((o) => B(o)[1])) + ref * 0.05 && q[3] >= median(nb.map((o) => B(o)[3])) + ref * 0.12;
    if (h < ref * (out ? 0.85 : 1.05) || w > h * (out ? 0.55 : 0.45)) continue;
    const P = rawPts(s);
    const [a, z] = [P[0], P[P.length - 1]];
    if (Math.min(a[1], z[1]) > q[1] + h * 0.2 || Math.max(a[1], z[1]) < q[3] - h * 0.2) continue; // top to bottom
    // The point half way along the line.
    let len = 0; const seg: number[] = [0]; for (let i = 1; i < P.length; i++) { len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(len); }
    const m = P[seg.findIndex((d) => d >= len / 2)];
    const rel = (x: number) => (x - q[0]) / w;
    // Inside a word (the stem of a small t, an l): writing close on both sides and not clearly taller than it.
    const side = (left: boolean) => rest.filter((o) => o !== s && !isFlat(o) && !tiny(o) && (left ? B(o)[2] <= q[0] + w * 0.5 && B(o)[2] > q[0] - ref * 1.2 : B(o)[0] >= q[2] - w * 0.5 && B(o)[0] < q[2] + ref * 1.2));
    const L = side(true), R = side(false);
    const gapL = Math.min(...L.map((o) => q[0] - B(o)[2])), gapR = Math.min(...R.map((o) => B(o)[0] - q[2]));
    const nh = median([...L, ...R].map(H));
    // A bar across it: the stem of a t or an f.
    if (rest.some((o) => o !== s && isFlat(o) && B(o)[0] < CX(s) && B(o)[2] > CX(s) && CY(o) > q[1] - h * 0.1 && CY(o) < q[3] - h * 0.3)) continue;
    if (!out && L.length && R.length && gapL < ref * 0.3 && gapR < ref * 0.3 && h < nh * 1.3) continue;
    // One bulge (a bracket), not two with a notch between them (a 3, a written B or E). Braces { } reach below the
    // line ("out") and keep their notch.
    if (!out) { const t = Math.max(w * 0.3, 1.2); let turns = 0, dir = 0, ext = P[0][0];
      for (const [x] of P) {
        if (dir === 0) { if (Math.abs(x - ext) > t) { dir = x > ext ? 1 : -1; ext = x; } continue; }
        if (dir > 0 ? x > ext : x < ext) ext = x;
        else if (Math.abs(x - ext) > t) { turns++; dir = -dir; ext = x; }
      }
      if (turns >= 2) continue; }
    // Slanted writing: the middle measured against the line from one end to the other ([ and ] written leaning).
    const cx = a[0] + ((z[0] - a[0]) * (m[1] - a[1])) / ((z[1] - a[1]) || 1), dev = (m[0] - cx) / h;
    if ((rel(m[0]) <= 0.25 && Math.min(rel(a[0]), rel(z[0])) >= 0.35 && Math.max(rel(a[0]), rel(z[0])) >= 0.65) || (out && dev <= -0.1)) brk.set(s, '(');
    else if ((rel(m[0]) >= 0.75 && Math.max(rel(a[0]), rel(z[0])) <= 0.65 && Math.min(rel(a[0]), rel(z[0])) <= 0.35) || (out && dev >= 0.1)) brk.set(s, ')');
  }
  /** Shaped like "(" even when the bracket test above was not sure: narrow, its middle at the left, its ends at the right. */
  const openLike = (o: Stroke) => {
    if (W(o) > H(o) * 0.55 || H(o) < ref * 0.9) return false;
    const P = rawPts(o), bb = B(o), w = Math.max(1, W(o)), ym = (bb[1] + bb[3]) / 2;
    const mid = P.reduce((m, q) => (Math.abs(q[1] - ym) < Math.abs(m[1] - ym) ? q : m));
    const r = (q: number[]) => (q[0] - bb[0]) / w;
    return r(mid) < 0.4 && Math.max(r(P[0]), r(P[P.length - 1])) > 0.55 && Math.min(r(P[0]), r(P[P.length - 1])) > 0.2;
  };
  /** The letter or digit a stroke follows: the nearest tall stroke ending just before it. */
  /** The same score on the whole sign (all strokes over the same place: a small-looking stroke of a 4 that is not small). */
  const signScore = (s: Stroke, o: Stroke) => {
    const b = B(s).slice();
    for (const n of rest) if (n !== s && n !== o && !isFlat(n) && Math.min(B(n)[2], b[2]) - Math.max(B(n)[0], b[0]) > Math.min(W(n), b[2] - b[0]) * 0.5) { b[0] = Math.min(b[0], B(n)[0]); b[1] = Math.min(b[1], B(n)[1]); b[2] = Math.max(b[2], B(n)[2]); b[3] = Math.max(b[3], B(n)[3]); }
    return (1 - (b[3] - b[1]) / H(o)) + (B(o)[3] - b[3]) / H(o);
  };
  const baseOf = (s: Stroke) => {
    let best: Stroke | null = null;
    for (const o of rest) {
      if (o === s || !tall(o) || kind.get(o) || brk.get(o) === '(' || openLike(o)) continue; // nothing is raised after "("
      if (B(o)[2] > B(s)[0] + W(s) * 0.5 || B(o)[0] >= B(s)[0] || B(o)[2] < B(s)[0] - ref * 1.1) continue;
      if (!best || B(o)[2] > B(best)[2]) best = o;
    }
    // A product dot between them (3·2³): what follows the dot starts again on the line.
    if (best && rest.some((n) => n !== s && n !== best && tiny(n) && CX(n) > B(best!)[2] - ref * 0.1 && CX(n) < B(s)[0] + ref * 0.05 && CY(n) > B(best!)[1] + H(best!) * 0.2 && CY(n) < B(best!)[3] - H(best!) * 0.05)) return null;
    return best;
  };
  /** An end of s on the line of o (drawn from it, as the arm of an r). */
  const touches = (s: Stroke, o: Stroke) => { const p = rawPts(s), e = [p[0], p[p.length - 1]], r = Math.max(0.8, ref * 0.12); return rawPts(o).some((a) => e.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < r)); };
  /** The two strokes cross (the two strokes of a 4, of a t written fast). */
  const crosses = (s: Stroke, o: Stroke) => {
    const a = rawPts(s), b = rawPts(o);
    const side = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
      const d1 = side(b[j - 1], b[j], a[i - 1]), d2 = side(b[j - 1], b[j], a[i]), d3 = side(a[i - 1], a[i], b[j - 1]), d4 = side(a[i - 1], a[i], b[j]);
      if (d1 * d2 < 0 && d3 * d4 < 0) return true;
    }
    return false;
  };
  const straight = (s: Stroke) => { const p = rawPts(s); if (p.length < 2) return true; const d = sideDev(p, p[0], p[p.length - 1]); return d.L > 0 && Math.max(d.pos, d.neg) <= Math.max(0.8, d.L * 0.22); }; // (a shaky hand bends a tick a little)
  for (const s of rest) {
    if (isFlat(s) || brk.has(s)) continue;
    // Joined to a stroke that goes on lower down: a piece of that letter (the short arm of a y, of a 4).
    // (Not a sign written over the corner of the one before it: the 2 of 3² touching the top of a big 3.)
    if (rest.some((n) => n !== s && B(n)[3] > B(s)[3] + ref * 0.3 && CX(n) > B(s)[0] && Math.min(B(n)[2], B(s)[2]) - Math.max(B(n)[0], B(s)[0]) > W(s) * 0.3 && (touches(s, n) || touches(n, s) || crosses(s, n)))) continue;
    const o = baseOf(s);
    const q = B(s);
    // A tick high up after a letter or a bracket: a prime (f′, y′, (…)′). A straight short line, steep, with nothing under it.
    const crossed = rest.some((n) => n !== s && B(n)[0] < q[2] - W(s) * 0.2 && B(n)[2] > q[0] + W(s) * 0.2 && B(n)[1] < q[3] - H(s) * 0.2 && B(n)[3] > q[1] + H(s) * 0.2);
    if (o && !crossed && !touches(s, o) && straight(s) && H(s) >= W(s) * 0.7 && H(s) >= H(o) * 0.18 && H(s) <= H(o) * 0.6 && q[3] <= B(o)[1] + H(o) * 0.45 && !onTopOf(s)) {
      const next = rest.find((n) => n !== s && B(n)[0] > q[0] && B(n)[0] < q[2] + ref * 0.5 && !isFlat(n));
      // Followed by more small raised writing (2¹⁰): an exponent, not a prime.
      if (!next || !(H(next) <= H(o) * 0.85 && B(next)[3] <= B(o)[1] + H(o) * 0.55 && !straight(next))) { kind.set(s, 'prime'); continue; }
    }
    if (tiny(s)) continue;
    // Part of a sign drawn across a flat stroke: the upright of a "+", the head of an arrow "→".
    if (rest.some((n) => n !== s && isFlat(n) && (crosses(s, n) || ((touches(s, n) || touches(n, s)) && CX(n) < CX(s))))) continue;
    // Small raised writing right after a letter or a digit: an exponent.
    // (Clearly raised: it may be almost as tall as a small letter, x², e².)
    const raise = (B(o ?? s)[3] - q[3]) / Math.max(1, H(o ?? s));
    // (It starts after the letter: the arm of an r or a k starts on its stem.)
    // Or as big as the letter but written well above it: its top much higher, its bottom over the letter's middle.
    const high = o && q[1] <= B(o)[1] - H(o) * 0.35 && q[3] <= CY(o) + H(o) * 0.08 && H(s) <= H(o) * 1.5 && B(o)[3] - q[3] >= H(o) * 0.45;
    // Sharing its place with writing that comes down to the line: a stroke of a sign on the line (the two strokes of a 4).
    const onLine = !!o && rest.some((n) => n !== s && n !== o && !isFlat(n) && (Math.min(B(n)[2], q[2]) - Math.max(B(n)[0], q[0]) > W(s) * 0.3 || (CX(n) > q[0] + W(s) * 0.15 && CX(n) < q[2] - W(s) * 0.05 && B(n)[1] < q[3])) && B(n)[3] > q[3] + H(o) * 0.12 && B(n)[3] >= B(o)[3] - H(o) * 0.3);
    // (Clearly raised writing may start over the end of a big, slanted base: 3² with the 2 over the 3's corner.)
    const startsAfter = o && (q[0] > B(o)[2] - W(s) * 0.25 || (q[3] <= CY(o) && q[0] > B(o)[2] - W(s) * 0.6 && CX(s) > B(o)[2]));
    if (o && !onLine && startsAfter && !(touches(s, o) && q[0] < B(o)[2] + ref * 0.05 && q[1] > B(o)[1] - H(o) * 0.2 && (W(o) < H(o) * 0.45 || (B(o)[3] - q[3]) / H(o) < 0.33)) && (high || (H(s) <= H(o) * (raise >= 0.85 ? 1.3 : raise >= 0.6 ? 1.05 : 0.88) && q[3] <= B(o)[1] + H(o) * (brk.has(o) ? 0.45 : 0.58) && q[1] <= B(o)[1] + H(o) * 0.22)
      // Written low in a hurry: smaller and a little raised together make it an exponent (2³ with the 3 at the top of the 2).
      // A third of the base above its bottom, not bigger than it, its top not below the base's: an exponent written low.
      || (!brk.has(o) && H(s) <= H(o) * 0.95 && raise >= 0.33 && q[1] <= B(o)[1] + H(o) * 0.2
        && !rest.some((n) => n !== s && n !== o && !isFlat(n) && (Math.min(B(n)[2], q[2]) - Math.max(B(n)[0], q[0]) > W(s) * 0.3 || (CX(n) > q[0] + W(s) * 0.15 && CX(n) < q[2] - W(s) * 0.05 && B(n)[1] < q[3])) && B(n)[3] > q[3] + H(o) * 0.12))
      || (!brk.has(o) && H(s) <= H(o) * 0.8 && q[1] <= B(o)[1] + H(o) * 0.15 && (1 - H(s) / H(o)) + raise >= 0.62 && signScore(s, o) >= 0.62
        // …but not when it shares its place with writing that comes down to the line (the two strokes of a 4, d/dx).
        && !rest.some((n) => n !== s && n !== o && !isFlat(n) && (Math.min(B(n)[2], q[2]) - Math.max(B(n)[0], q[0]) > W(s) * 0.3 || (CX(n) > q[0] + W(s) * 0.15 && CX(n) < q[2] - W(s) * 0.05 && B(n)[1] < q[3])) && B(n)[3] > q[3] + H(o) * 0.12))) && !onTopOf(s)) { kind.set(s, 'sup'); continue; }
  }
  // More of the same exponent: the stroke right next to a raised one, at its height (2¹⁰, x⁻¹, e^(2x)). A bar joins
  // only when more raised writing follows it (x⁻¹), never after it (the "=" after x² stays on the line).
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < rest.length; i++) {
    const s = rest[i];
    if (kind.get(s) || brk.has(s)) continue;
    const q = B(s);
    const nb = (isFlat(s) ? [rest[i + 1]] : [rest[i - 1], rest[i + 1], rest[i - 2], rest[i + 2]]).filter((t): t is Stroke => !!t && kind.get(t) === 'sup' && B(t)[0] - q[2] < ref * 0.7 && q[0] - B(t)[2] < ref * 0.7);
    for (const sup of nb) {
      const t = B(sup), th = Math.max(H(sup), ref * 0.35);
      if (!(q[3] <= t[3] + th * 0.35 && q[1] >= t[1] - th * 0.6 && H(s) <= th * 1.4) || (tiny(s) && !isFlat(s))) continue;
      if (isFlat(s) && !(B(sup)[0] > q[0] && !isFlat(sup))) continue;
      // Joined to a taller stroke that is not raised: part of a letter on the line (the round of the d of dx).
      if (rest.some((n) => n !== s && kind.get(n) !== 'sup' && H(n) > th * 1.4 && (touches(s, n) || touches(n, s) || crosses(s, n)))) continue;
      // The flag of a 5 (flat, on the top of a stroke on the line under it) or a stroke of a "+" (crossing a flat one).
      if (isFlat(s) && rest.some((n) => n !== s && kind.get(n) !== 'sup' && !isFlat(n) && B(n)[0] < q[2] && B(n)[2] > q[0] && Math.abs(B(n)[1] - q[1]) < ref * 0.3 && B(n)[3] > q[3] + ref * 0.3)) continue;
      if (rest.some((n) => n !== s && kind.get(n) !== 'sup' && (isFlat(n) !== isFlat(s)) && crosses(s, n))) continue;
      kind.set(s, 'sup'); break;
    }
  }
  // Dots for "times": small round marks clearly above the line next to them (a decimal point sits on it).
  for (const s of rest) {
    if (kind.get(s) || !tiny(s) || isFlat(s)) continue;
    if (W(s) >= Math.max(H(s), 0.5) * 3 || (W(s) >= Math.max(H(s), 0.5) * 1.8 && W(s) >= ref * 0.18)) continue; // a short dash: a minus written small, not a dot
    if (rest.some((o) => o !== s && tiny(o) && Math.abs(CX(o) - CX(s)) < ref * 0.35)) continue; // ":" and "÷"
    if (onTopOf(s, 0.4)) continue; // the dot of an i or a j (slanted: a little to the left of its stem)
    if (rest.some((o) => o !== s && touches(s, o))) continue; // a small piece of a letter (the bar of an F or an f)
    const left = [...rest].reverse().find((o) => tall(o) && !kind.get(o) && B(o)[2] <= CX(s) + ref * 0.15 && B(o)[0] < B(s)[0] && B(o)[2] > CX(s) - ref * 1.6);
    const right = rest.find((o) => tall(o) && !kind.get(o) && B(o)[0] >= CX(s) && B(o)[0] < CX(s) + ref * 1.6);
    const nb = [left, right].filter((x): x is Stroke => !!x);
    const cy = CY(s);
    if (nb.length) {
      const bot = median(nb.map((n) => B(n)[3])), top = median(nb.map((n) => B(n)[1])), hh = Math.max(1, bot - top);
      // (A comma comes down to the line: its tail reaches the bottom of the digits, 1,25.)
      if (cy < bot - hh * 0.2 && cy > top + hh * 0.05 && B(s)[3] < Math.min(...nb.map((n) => B(n)[3])) - hh * 0.1) kind.set(s, 'dot');
    } else {
      // Between two fractions: at the height of their bars.
      const bar = bars.find((f) => Math.abs(CY(f) - cy) < ref * 0.6 && Math.max(B(f)[0] - CX(s), CX(s) - B(f)[2], 0) < ref * 1.5);
      if (bar) kind.set(s, 'dot');
    }
  }
  if (!parts.length && !kind.size && !brk.size) return null;
  // Right after a root sign with no bar, a tall thin stroke is the 1 of √16, not a closing bracket.
  for (const s of rest) if (brk.get(s) === ')' && bareRoots.some((x) => B(s)[0] >= x - ref * 0.3 && B(s)[0] < x + ref * 0.8 && !rest.some((o) => o !== s && B(o)[2] <= B(s)[0] && B(o)[0] >= x - ref * 0.1))) brk.delete(s);
  // In order: a raised stroke touching another raised one belongs to the same exponent; runs in between are normal writing.
  let cur: LayPart | null = null, lastX = -Infinity;
  const cuts = parts.map((x) => x.x);
  for (const s of rest) {
    const k = brk.get(s) ?? kind.get(s) ?? 'run';
    if (cuts.some((fx) => fx > lastX && fx <= B(s)[0])) cur = null;
    lastX = B(s)[0];
    if (k === 'dot') { parts.push({ x: B(s)[0], p: { k: 'dot' } }); cur = null; continue; }
    if (k === '(' || k === ')') { parts.push({ x: B(s)[0], p: { k: 'sym', t: k } }); cur = null; continue; }
    if (k === 'prime') { parts.push({ x: B(s)[0], p: { k: 'prime', s: [s] } }); cur = null; continue; }
    if (cur && cur.k === k) { cur.s.push(s); continue; }
    cur = { k, s: [s] };
    parts.push({ x: B(s)[0], p: cur });
  }
  parts.sort((a, b) => a.x - b.x);
  return parts.map((x) => x.p);
}

/** A written calculation as the engine reads it: × · → *, ÷ : → /, − → -, ² → ^2, 3,5 → 3.5, "o" between digits → 0… */
/**
 * Readings of writing done in a hurry, put right by what can only make sense (each rule names the case it fixes).
 * These are mistakes of the reader on small, shaky or fast handwriting, measured with tests/features/calcoli-a-mano.cjs.
 */
function hurried(t0: string): string {
  let t = t0
    // "y == x²": one equals sign read twice.
    .replace(/={2,}/g, '=')
    // Function names split by the reader: "s in(x)", "si n(x)", "c os(x)".
    .replace(/(?<![a-z])(s\s*i\s*n|c\s*o\s*s|t\s*a\s*n|l\s*o\s*g|e\s*x\s*p)\s*(?=\()/g, (q) => q.replace(/\s+/g, ''))
    // "2×+1": a times sign where only the letter x fits (before +, −, ), =, / or at the end).
    .replace(/(\d)\s*\*\s*(?=[+\-)=/]|$)/g, '$1x');
  // Primes read as 1, l, |, /, a comma, a star or a raised mark: f1(x), f'1(x), f(,x), f'('x), f^,'(x).
  t = t.replace(/(?<![a-z])([fFgy])\s*((?:\^?\s*[’'′1l|/,*]\s*){0,3})\(\s*([’'′,]?)\s*([a-z])\s*\)/g, (_m, f: string, ticks: string, inner: string, v: string) => {
    const n = Math.min(3, (ticks.match(/[’'′1l|/,*]/g) ?? []).length + (inner ? 1 : 0));
    return `${f}${"'".repeat(n)}(${v})`;
  });
  t = t.replace(/(?<![a-z])([fy]'+)\s*\^\s*\(\s*(?=\()/g, '$1'); // f''^((x)…: a stray raised mark before the bracket
  // (x³ − x)1 =, y1 =, y / =: the prime read as a 1, an l, a slash.
  t = t.replace(/\)\s*\^\s*[({]?\s*[1l|'’]\s*[)}]?(?=\s*(?:=|;|$))/g, ")'").replace(/\)\s*[1l|/,](?=\s*(?:=|;|$))/g, ")'").replace(/(^|;\s*)([yf])\s*[1l|/,](?=\s*(?:=|;|$))/g, "$1$2'");
  // e x, ex: e to the x where a product would be odd (MacLaurin ex, ∫ ex dx, lim (ex − 1)/x).
  t = t.replace(/(?<![a-z\d])e\s?x(?=\s*(?:d[a-z]\b|[+\-*/)=;]|\s+in\b|in\s|in\s*[a-z]\s*=|$))/g, 'e^x');
  // An integral: 3x2 is 3x² (no one writes 3·x·2 under ∫), and its bounds read on the line: ∫ 01 x² dx, 0∫2 …, ∫ 1 2 3x² dx.
  if ((/[∫]/.test(t) && /d\s*[a-z]\s*=?\s*$/.test(t.split(';')[0])) || /primitiv|derivat/i.test(t)) {
    t = t.replace(/(\d)([xyt])\s?([2-9])(?=\s*(?:d[a-z]|[+\-*/)=]|$))/g, '$1$2^$3');
    t = t.replace(/^(\d)\s*∫\s*\^?\s*(\d)\s*/, '∫_{$1}^{$2} ').replace(/^∫\s*([0-9])\s*([0-9])\s*(?=[a-z(√\d])/, '∫_{$1}^{$2} ');
  }
  // Function names with a letter raised or doubled by a bouncing hand: s^iin(x), si^n(x), c^os(x) are sin, cos.
  for (const f of ['sin', 'cos', 'tan', 'log', 'exp']) {
    const re = new RegExp(`(?<![a-z])${[...f].map((c) => `${c}+`).join('[\\s^()]{0,3}')}(?=\\s*\\()`, 'g');
    t = t.replace(re, f);
  }
  // Taylor ex, MacLaurinex: the function is eˣ (written right after the word).
  t = t.replace(/(taylor|maclaurin)\s*e\s?x(?![a-z(])/gi, '$1 e^x').replace(/(taylor|maclaurin)\s*e\s?x(?=in\b|in\s*[a-z]\s*=)/gi, '$1 e^x ');
  if (/∫/.test(t)) {
    // The round of the d of dx taken into the exponent: x^(2d)dx, x^(2dx), x²ddx.
    t = t.replace(/\^\(\s*(\d+)\s*d\s*\)\s*d\s*([a-z])/g, '^$1 d$2').replace(/\^\(\s*(\d+)\s*d\s*([a-z])\s*\)\s*(?=$|=|;)/g, '^$1 d$2').replace(/(?<![a-z])d\s*d\s*([a-z])(?=\s*(?:=|;|$))/g, 'd$1');
    // Bounds read on the line, the upper one raised: ∫ 0^1 x² dx, ∫ 1^23x² dx (one digit each).
    t = t.replace(/∫\s*(\d)\s*\^\s*\(?(\d)\)?(?=\s*(?:\d|[a-z(√]))/, '∫_{$1}^{$2} ');
  }
  // In a row of words (Taylor, MacLaurin, ordine, primitiva, lim): letters raised by a bouncing hand are not exponents.
  if (/taylor|maclaurin|ordine|primitiv|derivat|\blim/i.test(t.replace(/\s+/g, ''))) t = t.replace(/\^\(?([a-df-wz][a-z]*)\)?/gi, '$1');
  return t;
}
/** The rows of a calculation put together: an integral's lower bound read as a row of its own ("∫ 2 (x+1) dx; 0"). */
function joinRows(rows: string[]): string {
  // The lower bound missing under the sign and found as a row of its own (∫^1 x² dx; 0).
  if (rows.length === 2 && /^\d$/.test(rows[1].trim()) && /^∫_\{0\}\^\{[^}]+\}/.test(rows[0]) && /d\s*[a-z]\s*$/.test(rows[0])) return rows[0].replace(/^∫_\{0\}/, `∫_{${rows[1].trim()}}`);
  if (rows.length === 2 && /^\d$/.test(rows[1].trim())) {
    const m = /^∫\s*(\d)\s*(?=[a-z(√\d])(.*)$/.exec(rows[0]);
    if (m && /d\s*[a-z]\s*$/.test(m[2])) return `∫_{${rows[1].trim()}}^{${m[1]}} ${m[2]}`;
  }
  return rows.join('; ');
}

export function mathText(raw: string): string {
  // "log" and "ln" before a bracket with a letter read as a digit or a capital (1og(, lo9(, In(, 1n(); "109(" stays a number.
  let t = guessBrackets(fixBrackets(roundBrackets(misread(raw.trim()))))
    .replace(/(^|[^a-z])([lI1|][oO0][g9q])(?=\s*\()/g, (m, a: string, w: string) => (/^[1|]0 ?9$/.test(w) ? m : a + 'log'))
    .replace(/(^|[^a-z])[lI1|eé]n(?=\s*\()/g, '$1ln')
    // One minus read as two ("2^5--3^3"): a double minus is never written by hand without a bracket.
    .replace(/[-−–—]\s*[-−–—]/g, '-')
    // An x read as a times sign where only a letter fits: before an exponent, after the d of dx, at the start.
    .replace(/[×✕✖]\s*(?=\^)/g, 'x').replace(/\^\(?\s*[×✕✖]\s*\)?/g, '^x').replace(/(?<=\bd|∫\s*.*\sd)\s*[×✕✖](?=\s*(?:=|$))/g, 'x').replace(/^[×✕✖]/, 'x').replace(/^([SJ∫]\s*(?:_\{[^}]*\}\^\{[^}]*\})?\s*)[×✕✖]/, '$1x')
    .replace(/[−–—‐]/g, '-').replace(/[×✕✖⋅·•∙]/g, '*').replace(/[÷]/g, '/')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi')
    // √16 with its 1 read as l or | (a root of a letter l is never written).
    .replace(/√\s*[l|I](?=\s*\d)/g, '√1').replace(/√\s*([\d.]+|[a-z]|\([^)]*\))/g, 'sqrt($1)').replace(/√/g, 'sqrt')
    .replace(/(\d|\))\s*:\s*(?=[\d(])/g, '$1/')
    .replace(/[’′´`]/g, "'").replace(/″/g, "''").replace(/[ʃ]/g, '∫')
    .replace(/(?<=\d)[oO](?=\d)/g, '0').replace(/(?<=\d)[oO](?![a-z(])/g, '0').replace(/(?<=\d)[lI|](?=\d)/g, '1')
    // A "1" read as l, I or | before a decimal mark or after a sign (an odd "|" is not an absolute value).
    .replace(/(?<![\w)])[lI](?=[.,]?\d)/g, '1').replace(/(?<=[+\-*/(=^]\s*)[lI|](?=\s*(?:[)+\-*/=^]|$))/g, '1')
    .replace(/(\d),(\d)/g, '$1.$2');
  if ((t.match(/\|/g) ?? []).length % 2) t = t.replace(/(?<![\w)])\|(?=[.,]?\d)/, '1');
  t = t.replace(/(\d),(\d)/g, '$1.$2')
    // The raised dot read as a decimal point next to a bracket: 2.(3+4), (2+1).3 are products.
    .replace(/(\d|\))\s*\.\s*(?=\()/g, '$1*').replace(/\)\s*\.\s*(?=[\d(a-z])/g, ')*');
  // The integral sign read as a letter (S, J, ʃ, an f not followed by a bracket) when the line ends with d + a variable.
  if (/d\s*[a-z]\s*(?:=\s*\??)?\s*$/.test(t)) t = t.replace(/^(?:[SJ∫]|f(?!\s*\())\s*(?=[\w(_√-])/, '∫ ').replace(/^∫\s*_/, '∫_');
  // An exponent read on the line (written low, in a hurry): a variable followed by a digit, as in ∫ x2 dx, y = x2 + 5x,
  // is x². Only after a sign or at the start (3x2 = stays a product, log2 and x1 in a word stay as they are).
  t = t.replace(/(?<![\w.)])([xytX])([2-9])(?=\s*(?:d[a-z]\b|[+\-*/=);]|$))/g, (_m, v: string, n: string) => `${v.toLowerCase()}^${n}`)
    // The same after a bracket: (2+1)2 is (2+1)² (a product is written 2(2+1), never with the number after).
    .replace(/\)([2-9])(?=\s*(?:[+\-*/=)]|$))/g, ')^$1');
    // "3x3=" or "3 x 3": with nothing to find after "=", x between numbers is a times sign.
  const question = /=\s*\??\s*$/.test(t) || !t.includes('=');
  if (question && !/[a-wyzA-WYZ]/.test(t.replace(/sqrt|pi|sin|cos|tan|log|ln/g, ''))) t = t.replace(/(\d|\))\s*[xX]\s*(?=[\d(/])/g, '$1*');
  // 1.9.08: a «+» written fast is read «t» (tablet: 1/2 + 1/3 read «1/2t1/3», no result). Between two numbers,
  // with no other letter around, it can only be a plus (t as a variable has a letter or a power next to it).
  if (!/[a-su-zA-Z]/.test(t.replace(/sqrt|pi|sin|cos|tan|log|ln/g, ''))) t = t.replace(/(\d|\))\s*t\s*(?=[\d(])/g, '$1+');
  t = t.replace(/X/g, 'x');
  t = hurried(t);
  t = oneVar(t, /∫/.test(t));
  if (question) t = t.replace(/=\s*\??\s*$/, '');
  return t.replace(/\s+/g, ' ').trim();
}
/**
 * Signs the reader on the tablet gets wrong in small, fast handwriting (its readings of 8 December 2026): "=" read as ñ or
 * as a minus at the end of a row or after f(x), f read as t before its bracket, r and y in place of the x of a calculus
 * row, a product dot read as a decimal point in "7.8 =".
 */
function misread(t0: string): string {
  const rows = t0.split(/\s*;\s*/).map((r) => {
    let t = r.replace(/ñ/g, '=');
    // A row asking for something ends with "=": a minus at its very end is the equals sign (one bar lost).
    t = t.replace(/([\w)'²³])\s*[-−–]\s*$/, '$1=');
    // f(x) − x⁴: a function being defined (no other "=" in the row).
    if (!t.includes('=')) t = t.replace(/^([fFgyh]\s*['’1l|/,]*\s*\(\s*[a-z]\s*\))\s*[-−–]\s*(?=[\w(√])/, '$1=').replace(/^(y\s*['’′]+)\s*[-−–]\s*(?=[\w(√])/, '$1=');
    // t'(x), t(x) =: an f with a short crossbar.
    t = t.replace(/^t(?=\s*['’′1l|/,]*\s*\(\s*[a-z]\s*\))/, 'f');
    // y′ E x² + 5x: the equals sign read as a capital E.
    t = t.replace(/^([yf]\s*['’′]+\s*(?:\(\s*x\s*\))?)\s*E(?=\s*[\w(])/, '$1=');
    // 7.8 = alone: nobody asks for a decimal number on its own, the raised dot was read low.
    t = t.replace(/^(\d+)\s*\.\s*(\d+)\s*=\s*$/, '$1·$2=');
    return t;
  });
  // f(x) = …; f′(x) =: the second row asks for a derivative of the function just defined, so its marks between f and the
  // variable are primes and its bracket (f1x), f,'cx), fllcx), t11(x), f'(x1). The first row is the definition: f1x) = ….
  const ask = /^[ft]\s*([’'′1l|/,(cs]*?)\s*([a-z×*])\s*[)1l|]\s*=?\s*$/;
  if (rows.length === 2 && ask.test(rows[1]) && /^[ftF]\s*[(1lcs|]\s*[a-z×*]\s*[)1l|]\s*[=\-–−]\s*\S/.test(rows[0])) {
    const marks = ask.exec(rows[1])![1].replace(/\s+/g, '');
    const n = Math.max(1, Math.min(3, marks.length - (/[(cs1l|]$/.test(marks) ? 1 : 0)));
    rows[0] = rows[0].replace(/^[ftF]\s*[(1lcs|]\s*[a-z×*]\s*[)1l|]\s*[=\-–−]\s*/, 'f(x)=');
    rows[1] = `f${"'".repeat(n)}(x)=`;
  }
  // f(x) = …; F(x) =: a primitive asked; its brackets and variable read badly (F1xl, F(x1, F(r)).
  const prim = /^F\s*[(1lcs|]\s*[a-z×*]\s*[)1l|]\s*=?\s*$/;
  if (rows.length === 2 && prim.test(rows[1]) && /^[ftF]\s*[(1lcs|]\s*[a-z×*]\s*[)1l|]\s*[=\-–−]\s*\S/.test(rows[0])) {
    rows[0] = rows[0].replace(/^[ftF]\s*[(1lcs|]\s*[a-z×*]\s*[)1l|]\s*[=\-–−]\s*/, 'f(x)=').replace(/(?<![a-z])[yr](?![a-z])/g, 'x');
    rows[1] = 'F(x)=';
  }
  // f′(x) x³ + 2x, f″(x) = …: a derivative asked in one row, its primes and brackets read as 1, l, /, c, s (f'cxlx³,
  // f''1xl×4, t'/(x)x4, fl(x1 = x²sin(x)). Only with at least one prime and something after the bracket.
  if (rows.length === 1) {
    const m = /^f?\s*[ft]\s*([’'′1l|/,(cs^\s]*?)\s*[x×*]\s*[)1l|]+\s*(?:=|[-−–](?=\s*[\w(]))?\s*(\S.*)$/.exec(rows[0]);
    if (m && /[x×*r]/.test(m[2]) && !/=/.test(m[2])) {
      const k = m[1].replace(/[\s^]/g, '');
      const ticks = (k.match(/[’'′1l|/,]/g) ?? []).length - (/[(cs]/.test(k) ? 0 : 1);
      if (ticks >= 1) rows[0] = `f${"'".repeat(Math.min(3, ticks))}(x)=${m[2].replace(/^[*×]/, 'x')}`;
    }
  }
  let t = rows.join('; ')
    // d/dx with its d read as an a or an o: (d/(ax)) ln(x² + 1).
    .replace(/\(?\s*d\s*\/\s*\(?\s*[ao]\s*([xyt])\s*\)?\s*\)?/g, 'd/d$1 ')
    // log read as 109 or 108 (the tablet, 13 Dec: «1092/32,» for log2(32), «10910/0.0011» for log10(0.001)), its
    // brackets read as a slash, a 1, a comma: only when the whole group is there, base and argument.
    .replace(/(?<![\d.,])10[89gq]\s*(\d{1,2})?\s*[/(lc|]\s*(\d+(?:[.,]\d+)?)\s*[,)1l|J](?=\s*(?:=|;|$|[+\-*/·]))/g, (_m, b: string | undefined, a: string) => (b ? `log_${b}(${a})` : `log(${a})`))
    // lim split or with its l read as a bracket: "l im", "li m", "(im x→".
    .replace(/(^|;\s*)(?:l\s*i\s*m|\(\s*im)(?=\s*[a-z*×✕X]?\s*→)/g, '$1lim')
    // The point of a limit read as the letter o: x→o.
    .replace(/(→\s*)[*×]\s*(?=[oO0])/g, '$1')
    .replace(/(→\s*-?)[oO](?![a-z]|$)/g, '$10').replace(/(→\s*-?)[oO](?=sin|cos|tan|log|ln|e|\()/g, '$10')
    // Taylor/MacLaurin: "ordin e2", "ordin^e2" are "ordine 2"; the point read with a minus or an l: in x-1, in x=l.
    .replace(/o\s*r\s*d\s*i\s*n\s*e(?=\s*\d)/gi, 'ordine').replace(/ordin\s*\^?\s*\(?e\)?\s*(?=\d)/gi, 'ordine ')
    .replace(/(taylor|maclaurin)\s*e\s?[yr*×](?=\s*(?:in|$|;))/gi, '$1 e^x')
    .replace(/(\bin\s*[a-z×*]\s*)[-−–](\s*\d)(?=\s*(?:ordine|;|$))/gi, '$1=$2')
    .replace(/(in\s*x\s*)[-−–](\s*\d)(?=\s*ordine)/gi, '$1=$2')
    .replace(/(\bin\s*[a-z×*]\s*=\s*)[lI|](?=\s*(?:ordine|;|$))/gi, '$11')
    // A function name followed by its bracket read as a letter or a 1: sin1x1, cos(xl, sinsx), sincx1, tanlx).
    .replace(/(?<=^|[^a-z]|taylor|maclaurin|lim)(sin|cos|tan|log|ln|exp)\s*[(1lcs|]\s*([a-z×*])\s*[)1l|](?![\da-ce-z(])/gi, '$1($2)');
  // An integral, its sign maybe read as S, J or f and its lower bound maybe before it (0f1 x² dx).
  const integ = /^\s*(?:\d\s*)?[SJfʃ∫]/.test(t) && /d\s*[a-zX]\s*=?\s*$/.test(t.split(';')[0]);
  if (integ) {
    t = t
      .replace(/^(\s*(?:[0-9oO]\s*)?)[SJfʃ]/, '$1∫')
      // Bounds on the line: ∫ 02 (x+1) dx, ∫ 1^2 3x² dx, ∫ o1 x² dx, 0f1 x² dx, 0f21x+1)dx (the upper bound right after the sign).
      .replace(/^\s*([0-9oO])\s*[SJfʃ∫]\s*\^?\s*(\d)(?=\s*[\da-z(√sl|])/, (_m, a: string, b: string) => `∫_{${a.replace(/o/i, '0')}}^{${b}} `)
      .replace(/^\s*∫\s*([0-9oO])\s*(?:\^\s*\{?\s*(\d)\s*\}?|(\d))(?=\s*[\da-z(√|])/, (_m, a: string, b?: string, c?: string) => `∫_{${a.replace(/o/i, '0')}}^{${b ?? c}} `)
      // The integrand's brackets read as letters or 1: ∫ s2x+11 dx, ∫ 1x+1l dx.
      .replace(/^((?:∫_\{\d\}\^\{\d\})?\s*[SJfʃ∫]?\s*(?:_\{\d\}\^\{\d\})?\s*)[(cls1l|]([^()]*[+\-][^()]*?)[)1l|]\s*(?=d\s*[a-z]\s*=?\s*$)/, '$1($2)');
  }
  return oneVar(t, integ);
}
/** One variable in a calculus row (∫ … dx, d/dx, f′, lim, primitiva, Taylor): a stray r or y where x is used is an
 *  x. Run on the raw reading and again on the finished text (primes and ∫ found only there). */
function oneVar(t: string, integ: boolean): string {
  const calc = integ || /∫|\bd\s*\/\s*d|\bd[a-z]\s*=?\s*$|['’′]|(?:^|;\s*)[fFy]\s*[1l|/,]+\s*\(|lim|primitiv|derivat|taylor|maclaurin/i.test(t);
  const bare = (c: string) => new RegExp(`(?<![a-z])${c}(?![a-z])`, 'g');
  const dv = (integ ? /d\s*([a-z])\s*=?\s*$/ : /\bd\s*([a-z])\s*=?\s*$/).exec(t.split(';')[0])?.[1] ?? /d\s*\/\s*d\s*([a-z])/.exec(t)?.[1];
  if (calc) {
    const xs = (t.match(bare('x')) ?? []).length + (t.match(/[×✕✖X]/g) ?? []).length + (t.match(/(?<![a-z])x(?=\s*d\s*[a-z]\s*=?\s*$)/g) ?? []).length
      + (t.match(/in\s*x(?=\s*=)|\^\s*x/g) ?? []).length;
    // ∫ r² dx, ∫ x² dr: x wins when it is written anywhere else (the variable is never the only odd one).
    // ∫ x² da, d/da x³: a variable of integration or derivation found nowhere in the function, with x in it, is the x
    // misread (a dx read as da gave «a x² + C» on the tablet).
    if (dv && dv !== 'x' && xs > 0) {
      const body = t.replace(/d\s*[a-z]\s*=?\s*$/, '').replace(/d\s*\/\s*d\s*[a-z]/g, '');
      if (!new RegExp(`(?<![a-z])${dv}(?![a-z])`).test(body)) {
        t = (integ ? t.replace(/d\s*[a-z](?=\s*=?\s*$)/, 'dx') : t).replace(/(d\s*\/\s*d)\s*[a-z](?![a-z])/, '$1x');
      }
    }
    if (xs > 0 || dv === 'x') {
      t = t.replace(/(?<![a-z])d\s*[ry](?=\s*=?\s*$)/, 'dx').replace(/(d\s*\/\s*d)\s*[ry]\b/, '$1x');
      // y stays when it names a function (y = …, y′ =).
      t = t.replace(bare('r'), 'x').replace(/(?<![a-z])y(?![a-z'’′\s=]|\s*=)/g, 'x');
      // The variable of a limit or of a Taylor point read as y, r or a times sign: lim y→0, lim*→2, in y=1.
      t = t.replace(/(lim\s*)[yr*×✕X](?=\s*→)/g, '$1x').replace(/(in\s*)[yr*×](?=\s*=)/g, '$1x');
      // e to the x with its x read as y, r or a times sign: (ey − 1), e* − 1, Taylor er in x = 1.
      t = t.replace(/(?<![a-z])e\s?[yr*×](?=\s*(?:[-+)]|in|$|d\s*x\s*=?\s*$))/g, 'e^x');
      // ∫ e^r dx, ∫ y² dx: the letter right before the d of dx.
      if (integ) t = t.replace(/(?<![a-z])[ry](?=\s*dx\s*=?\s*$)/, 'x');
      // A letter after an opening bracket read as a times sign: (* − 2).
      t = t.replace(/\(\s*[*×✕](?=\s*[-+])/g, '(x').replace(/\(\s*[*×✕]\s*\)/g, '(x)');
      if (/lim/.test(t)) t = t.replace(/\/\s*[*×✕]\s*(?=;|$)/, '/x');
    }
    // A limit's fraction with the numerator's brackets read as letters or 1: lim x→2 1x²−41/(x−2), lim x→∞ c2x+11/(x+3).
    if (/lim/.test(t)) t = t.replace(/(→\s*(?:∞|\d))\s*[(cls1l|]((?:[^()/;]|\([^()]*\))*[+\-](?:[^()/;]|\([^()]*\))*?)[)1l|]\s*\/\s*(?=[(\w])/, '$1($2)/');
  }
  // y′ = y² + 5y, y = x² + 5y: y names the function, so its variable is x.
  t = t.split(/\s*;\s*/).map((r) => { const m = /^(y\s*['’′]*\s*=)(.*)$/.exec(r); return m && /(?<![a-z])y(?![a-z])/.test(m[2]) ? m[1] + m[2].replace(/(?<![a-z])y(?![a-z])/g, 'x') : r; }).join('; ');
  // Taylor or MacLaurin with no x at all: the only variable, read as y or r, is x (cos(y), e^r).
  if (/taylor|maclaurin|primitiv/i.test(t) && !/(?<![a-z])[x×*](?![a-z])/.test(t)) {
    t = t.replace(/(?<=\()\s*[yr]\s*(?=\))/g, 'x').replace(/(?<![a-z])e\s?\^?\s*[yr](?![a-z])/g, 'e^x');
    if (/primitiv/i.test(t)) t = t.replace(/(?<![a-z])[yr](?![a-z])/g, 'x');
  }
  return t;
}
/** An opening bracket read as s, c, l, 1 or | and a closing one read as 1, l or | (3-s1+1), (3-11+1)…): only where a
 *  bracket is missing, at the place that makes a group with a sign in it. */
function guessBrackets(t: string): string {
  for (let k = 0; k < 3; k++) {
    let depth = 0, bad = -1;
    for (let i = 0; i < t.length; i++) { if (t[i] === '(') depth++; else if (t[i] === ')') { if (--depth < 0) { bad = i; break; } } }
    if (bad >= 0) {
      // The nearest letter-like mark after a sign, with a sign between it and the lone ")".
      let at = -1;
      const fits = (i: number) => /[scl1|LE]/.test(t[i]) && (i === 0 || /[-+*/=(:·\s]/.test(t[i - 1])) && /[\d(a-z]/.test(t[i + 1] ?? '') && /[-+*/]/.test(t.slice(i + 1, bad));
      for (let i = bad - 1; i >= 0; i--) {
        if (t[i] === '(' || t[i] === ')') break;
        if (fits(i)) { at = i; break; }
      }
      // Not found in the last group: the nearest one further back (an outer bracket read as 1: (3 + 14 − (1 + 1))).
      if (at < 0) {
        for (let i = bad - 1; i >= 0; i--) {
          if (!fits(i)) continue;
          const u = t.slice(0, i) + '(' + t.slice(i + 1, bad + 1);
          let d = 0, ok = true;
          for (const ch of u) { if (ch === '(') d++; else if (ch === ')' && --d < 0) { ok = false; break; } }
          if (ok) { at = i; break; }
        }
      }
      if (at < 0) break;
      t = t.slice(0, at) + '(' + t.slice(at + 1);
      continue;
    }
    if (depth > 0) {
      const open = t.lastIndexOf('(');
      let at = -1;
      for (let i = open + 2; i < t.length; i++) {
        if (t[i] === ')' || t[i] === '(') break;
        if (/[1l|J]/.test(t[i]) && /[\da-z)]/i.test(t[i - 1]) && /[-+*/]/.test(t.slice(open + 1, i)) && (i + 1 >= t.length || /[-+*/=)^;\s]/.test(t[i + 1]))) { at = i; break; }
      }
      if (at < 0) break;
      t = t.slice(0, at) + ')' + t.slice(at + 1);
      continue;
    }
    break;
  }
  return t;
}
/** Square brackets and braces as round ones, [2+(3−1)]·4, {…}: the same for the calculation. The braces of the
 *  bounds of an integral (∫_{0}^{1}) stay. */
function roundBrackets(t: string): string {
  const keep: boolean[] = [];
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '[') out += '(';
    else if (c === ']') out += ')';
    else if (c === '{') { const k = /[_^]\s*$/.test(out); keep.push(k); out += k ? '{' : '('; }
    else if (c === '}') out += keep.length ? (keep.pop() ? '}' : ')') : ')';
    else out += c;
  }
  return out;
}
/** A bracket read as a capital letter (L, E for "(" or "[" or "{", J for ")" or "]"), only where a bracket is missing. */
function fixBrackets(t: string): string {
  const bal = (x: string) => (x.match(/\(/g) ?? []).length - (x.match(/\)/g) ?? []).length;
  for (let i = 0; i < 3 && bal(t) < 0; i++) { const u = t.replace(/(^|[-+*/(=·.×:\s])[LE](?=\s*[\d(])/, '$1('); if (u === t) break; t = u; }
  for (let i = 0; i < 3 && bal(t) > 0; i++) { const u = t.replace(/(?<=[\d)])\s*J(?=\s*(?:[)+\-*/.=·:^]|$))/, ')'); if (u === t) break; t = u; }
  return t;
}
/** Brackets that close, no two signs in a row (except a minus), something on both sides of "=". */
export function validMath(t: string): boolean {
  if (!t || !/\d|x|\be\b|pi/.test(t)) return false;
  let depth = 0;
  for (const ch of t) { if (ch === '(') depth++; else if (ch === ')') { depth--; if (depth < 0) return false; } }
  if (depth !== 0) return false;
  if (/[+*/^.]\s*[+*/^=.)]|[=(]\s*[+*/^)]|^\s*[*/^=]|[+\-*/^=(]\s*$/.test(t)) return false;
  if (/[^0-9a-z+\-*/^=<>().,;\s!|\[\]'∫_{}→∞θ]/i.test(t)) return false;
  // Integrals, derivatives (f′, d/dx), primitives, Taylor and MacLaurin: understood as a whole.
  if (mathIntent(t)) return true;
  // Few different letters (x, y, f…): f(x) = x³ + 2x is maths, a word is not.
  // Derivatives, integrals and limits: d/dx, ∫ … dx, lim x→0 are signs, not unknowns.
  const letters = t.replace(/d\/d[a-z]|\bd[a-z]\s*$|lim\s*[a-z]|sqrt|pi|sin|cos|tan|log|ln|exp|oo/g, '').replace(/[^a-z]/gi, '');
  // Letters that are almost never unknowns (i, l, m, o, s, u, v, w, capitals): a misreading of scribbled signs. Better to
  // write nothing than a wrong result (√144 + e⁰ read "sqrt(344) me^0M" gave "2√86 M m").
  if (/[ijlmoqsuvwA-EG-Z]/.test(letters)) return false;
  return new Set(letters.toLowerCase()).size <= 3 && letters.length <= 10;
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
