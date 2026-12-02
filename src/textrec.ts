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
  const hs = boxes.map(({ b }) => b[3] - b[1]).sort((a, b) => a - b);
  const lineH = Math.max(12, hs[Math.floor(hs.length / 2)] ?? 20);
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

/** A written calculation as the engine reads it: × · → *, ÷ : → /, − → -, ² → ^2, 3,5 → 3.5, "o" between digits → 0… */
export function mathText(raw: string): string {
  let t = raw.trim()
    .replace(/[−–—‐]/g, '-').replace(/[×✕✖⋅·•∙]/g, '*').replace(/[÷]/g, '/')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi').replace(/√\s*([\d.]+|[a-z]|\([^)]*\))/g, 'sqrt($1)').replace(/√/g, 'sqrt')
    .replace(/(\d)\s*:\s*(?=[\d(])/g, '$1/')
    .replace(/(?<=\d)[oO](?=\d)/g, '0').replace(/(?<=\d)[lI|](?=\d)/g, '1')
    .replace(/(\d),(\d)/g, '$1.$2');
  // "3x3=" or "3 x 3": with nothing to find after "=", x between numbers is a times sign.
  const question = /=\s*\??\s*$/.test(t) || !t.includes('=');
  if (question && !/[a-wyzA-WYZ]/.test(t.replace(/sqrt|pi|sin|cos|tan|log|ln/g, ''))) t = t.replace(/(\d|\))\s*[xX]\s*(?=[\d(])/g, '$1*');
  t = t.replace(/X/g, 'x');
  if (question) t = t.replace(/=\s*\??\s*$/, '');
  return t.replace(/\s+/g, ' ').trim();
}
/** Brackets that close, no two signs in a row (except a minus), something on both sides of "=". */
export function validMath(t: string): boolean {
  if (!t || !/\d|x/.test(t)) return false;
  let depth = 0;
  for (const ch of t) { if (ch === '(') depth++; else if (ch === ')') { depth--; if (depth < 0) return false; } }
  if (depth !== 0) return false;
  if (/[+*/^.]\s*[+*/^=.)]|[=(]\s*[+*/^)]|^\s*[*/^=]|[+\-*/^=(]\s*$/.test(t)) return false;
  if (/[^0-9a-z+\-*/^=<>().,;\s!|\[\]]/i.test(t)) return false;
  const letters = t.replace(/sqrt|pi|sin|cos|tan|log|ln|oo/g, '').replace(/[^a-z]/gi, '');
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
