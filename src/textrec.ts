// Text from handwriting (Android, ML Kit on the device), from imported PDFs (exact text) and from images (OCR).
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Stroke } from './ink';
import { strokeBox } from './ink';
import { getPdf } from './files';

const Handwriting = registerPlugin<{ recognize(o: { strokes: number[][]; lang: string }): Promise<{ text: string }> }>('Handwriting');
export const hwAvailable = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Handwriting');

/** Group strokes into lines of writing (top to bottom), each line left to right. */
function lines(strokes: Stroke[]) {
  const ink = strokes.filter((s) => s.tool !== 'highlighter' && s.tool !== 'tape' && !s.shape);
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
export async function recognizeStrokes(strokes: Stroke[], lang = 'it'): Promise<string> {
  if (!hwAvailable()) throw new Error('Il riconoscimento della scrittura a mano funziona nell’app Android.');
  const out: string[] = [];
  for (const line of lines(strokes)) {
    let t = 0;
    const data = line.map((s) => { const a: number[] = []; for (let i = 0; i < s.pts.length; i += 3) { a.push(s.pts[i], s.pts[i + 1], t); t += 8; } t += 120; return a; });
    const r = await Handwriting.recognize({ strokes: data, lang });
    if (r.text) out.push(r.text);
  }
  return out.join('\n');
}

/** Exact text of an imported PDF page; only what is inside `box` (page units) when given. */
export async function pdfText(file: string, page: number, pageWidthUnits: number, box?: { x0: number; y0: number; x1: number; y1: number }) {
  const doc = await getPdf(file);
  if (!doc) return '';
  const pg = await doc.getPage(page);
  const vp = pg.getViewport({ scale: 1 });
  const k = pageWidthUnits / vp.width;
  const tc = await pg.getTextContent();
  const rows = new Map<number, { x: number; s: string }[]>();
  for (const it of tc.items as { str: string; transform: number[] }[]) {
    if (!it.str?.trim()) continue;
    const x = it.transform[4] * k, y = (vp.height - it.transform[5]) * k;
    if (box && (x < box.x0 - 5 || x > box.x1 || y < box.y0 || y > box.y1 + 10)) continue;
    const key = Math.round(y / 4);
    (rows.get(key) ?? rows.set(key, []).get(key)!).push({ x, s: it.str });
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r.sort((a, b) => a.x - b.x).map((x) => x.s).join(' ')).join('\n');
}

/** Printed text in a picture (works on every device; the language data is downloaded once). */
export async function ocr(image: Blob | HTMLCanvasElement): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const w = await createWorker(['ita', 'eng']);
  try { return (await w.recognize(image)).data.text.trim(); } finally { await w.terminate(); }
}
