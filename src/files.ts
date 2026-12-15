// Files attached to notes (imported PDFs, later images). Each file is stored once, named by the
// SHA-256 of its content, so the same PDF imported twice takes space only once. Files are kept on
// the device and uploaded to Supabase Storage in parts (the free plan accepts up to 50 MB per object).
import type * as PdfjsT from 'pdfjs-dist';
import { db } from './db';

// The PDF engine is big: it is loaded the first time a PDF is shown, not when the app starts.
let pdfjsP: Promise<typeof PdfjsT> | null = null;
export const loadPdfjs = () => (pdfjsP ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  .then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m; }));

/**
 * How every PDF is opened: with the standard PDF fonts and the character maps shipped inside the app
 * (public/pdfjs), never the device's own fonts. A PDF that does not carry its fonts (Helvetica, Times, Arial…)
 * would otherwise be drawn with other fonts of other widths, and its words would overlap. Works offline.
 */
export const pdfOpts = (data: Uint8Array) => ({
  data,
  standardFontDataUrl: new URL('pdfjs/standard_fonts/', document.baseURI).href,
  cMapUrl: new URL('pdfjs/cmaps/', document.baseURI).href,
  cMapPacked: true,
  useSystemFonts: false,
  isEvalSupported: false,
});

const PART = 40 * 1024 * 1024;
const BUCKET = 'files';

export async function hashBlob(b: Blob) {
  const buf = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
  return Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Keep a file on this device (and queue it for upload). Returns its id. */
export async function addFile(blob: Blob, type: string) {
  const hash = await hashBlob(blob);
  if (!(await db.files.get(hash))) await db.files.put({ hash, blob, type, size: blob.size, uploaded: 0 });
  return hash;
}

// ---- remote storage (used by sync.ts) ----
type Supa = import('@supabase/supabase-js').SupabaseClient;

export async function uploadPending(supabase: Supa, uid: string) {
  const pending = await db.files.where('uploaded').equals(0).toArray();
  for (const f of pending) {
    const dir = `${uid}/${f.hash}`;
    const parts = Math.max(1, Math.ceil(f.size / PART));
    for (let i = 0; i < parts; i++) {
      const { error } = await supabase.storage.from(BUCKET).upload(`${dir}/part-${i}`, f.blob.slice(i * PART, (i + 1) * PART), { upsert: true, contentType: 'application/octet-stream' });
      if (error && !/exists/i.test(error.message)) throw error;
    }
    const meta = new Blob([JSON.stringify({ size: f.size, type: f.type, parts })], { type: 'application/json' });
    const { error } = await supabase.storage.from(BUCKET).upload(`${dir}/meta.json`, meta, { upsert: true, contentType: 'application/json' });
    if (error) throw error;
    await db.files.update(f.hash, { uploaded: 1 });
  }
}

let remote: { supabase: Supa; uid: string } | null = null;
export const setRemote = (r: typeof remote) => { remote = r; };

/** The file's content: from the device, or downloaded once from the account's storage. */
export async function getFile(hash: string): Promise<Blob | null> {
  const local = await db.files.get(hash);
  if (local) return local.blob;
  if (!remote) return null;
  const dir = `${remote.uid}/${hash}`;
  const m = await remote.supabase.storage.from(BUCKET).download(`${dir}/meta.json`);
  if (m.error || !m.data) return null;
  const meta = JSON.parse(await m.data.text()) as { size: number; type: string; parts: number };
  const chunks: Blob[] = [];
  for (let i = 0; i < meta.parts; i++) {
    const r = await remote.supabase.storage.from(BUCKET).download(`${dir}/part-${i}`);
    if (r.error || !r.data) return null;
    chunks.push(r.data);
  }
  const blob = new Blob(chunks, { type: meta.type });
  await db.files.put({ hash, blob, type: meta.type, size: meta.size, uploaded: 1 });
  return blob;
}

// ---- PDF documents ----
const docs = new Map<string, Promise<PdfjsT.PDFDocumentProxy | null>>();
// An open PDF holds the whole file and what pdf.js made from it (fonts, pictures), often tens of megabytes, and
// before it stayed open until the app was closed: also the PDFs only drawn once for the previews of the home.
// Now a PDF nobody has used for two minutes is closed (it opens again by itself, in a moment, when needed).
const PDF_IDLE = 120_000;
const lastUse = new Map<string, number>();
const busy = new Map<string, number>();
let sweepTimer = 0;
const touch = (hash: string) => {
  lastUse.set(hash, Date.now());
  if (!sweepTimer) sweepTimer = window.setTimeout(sweepPdfs, PDF_IDLE / 2);
};
const hold = (hash: string, d: number) => { busy.set(hash, (busy.get(hash) ?? 0) + d); touch(hash); };
function sweepPdfs() {
  sweepTimer = 0;
  const now = Date.now();
  for (const [hash, p] of [...docs]) {
    if ((busy.get(hash) ?? 0) > 0 || now - (lastUse.get(hash) ?? 0) < PDF_IDLE) continue;
    docs.delete(hash); lastUse.delete(hash); busy.delete(hash);
    void p.then((d) => d?.destroy()).catch(() => {});
  }
  if (docs.size) sweepTimer = window.setTimeout(sweepPdfs, PDF_IDLE / 2);
}
export function getPdf(hash: string) {
  touch(hash);
  let p = docs.get(hash);
  if (!p) {
    hold(hash, 1);
    p = getFile(hash).then(async (b) => {
      if (!b) return null;
      const d = await (await loadPdfjs()).getDocument(pdfOpts(new Uint8Array(await b.arrayBuffer()))).promise;
      // Reading its pages (text, previews, import) counts as using it.
      const page = d.getPage.bind(d);
      d.getPage = (n: number) => { touch(hash); return page(n); };
      return d;
    }).catch(() => null).finally(() => hold(hash, -1));
    docs.set(hash, p);
    p.then((d) => { if (!d && docs.get(hash) === p) docs.delete(hash); });
  }
  return p;
}

/** Page sizes of a PDF, in points. */
export async function pdfPageSizes(doc: PdfjsT.PDFDocumentProxy) {
  const sizes: { w: number; h: number }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const v = pg.getViewport({ scale: 1 });
    sizes.push({ w: v.width, h: v.height });
  }
  return sizes;
}

/**
 * Draw part of a PDF page into a canvas: the page is shown `cssW` CSS pixels wide, and the canvas
 * covers the region starting at (x0, y0) of it. Returns a function that cancels the drawing.
 */
/** Like renderPdfRegion, but waits until the picture is drawn (for one-off captures). */
export async function renderPdfRegionNow(hash: string, pageNo: number, canvas: HTMLCanvasElement, cssW: number, x0: number, y0: number, dpr: number) {
  hold(hash, 1);
  try {
    const doc = await getPdf(hash);
    if (!doc) return;
    const page = await doc.getPage(pageNo);
    const vp = page.getViewport({ scale: (cssW / page.getViewport({ scale: 1 }).width) * dpr });
    const ctx = canvas.getContext('2d')!;
    await page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -x0 * dpr, -y0 * dpr] }).promise;
  } finally { hold(hash, -1); }
}

/** Free what pdf.js keeps for a page (decoded images, drawing lists) once the page is off screen. */
export function releasePdfPage(hash: string, pageNo: number) {
  const p = docs.get(hash);
  if (!p) return;
  void p.then((doc) => doc?.getPage(pageNo)).then((pg) => pg?.cleanup()).catch(() => {});
}

// 1.9.07: PDF pages are drawn one at a time, the newest request first. pdf.js draws on the page's own thread in
// slices: with many pages started together during a fast scroll every frame carried several slices (a 500-page
// PDF scrolled at 18–23 frames a second). A page that leaves the screen before its turn is never drawn.
const pdfQueue: { run: () => Promise<void>; dead: boolean; drop: () => void }[] = [];
let pdfBusy = false;
function pdfNext() {
  while (!pdfBusy && pdfQueue.length) {
    const j = pdfQueue.pop()!;
    if (j.dead) { j.drop(); continue; }
    pdfBusy = true;
    void j.run().finally(() => { pdfBusy = false; setTimeout(pdfNext, 0); });
  }
}
/** onDone runs only when the drawing finished (not when it was cancelled). */
export function renderPdfRegion(hash: string, pageNo: number, canvas: HTMLCanvasElement, cssW: number, x0: number, y0: number, dpr: number, onDone?: () => void) {
  let task: { cancel: () => void; promise: Promise<void> } | null = null;
  let cancelled = false;
  hold(hash, 1);
  const run = async () => {
    try {
      const doc = await getPdf(hash);
      if (!doc || cancelled) return;
      const page = await doc.getPage(pageNo);
      if (cancelled) return;
      const vp = page.getViewport({ scale: (cssW / page.getViewport({ scale: 1 }).width) * dpr });
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-x0 * dpr, -y0 * dpr, vp.width, vp.height); // white only where the PDF page is
      task = page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -x0 * dpr, -y0 * dpr] });
      try { await task.promise; if (!cancelled) onDone?.(); } catch { /* cancelled */ }
    } catch { /* file gone */ } finally { hold(hash, -1); }
  };
  const job = { run, dead: false, drop: () => hold(hash, -1) };
  pdfQueue.push(job);
  setTimeout(pdfNext, 0);
  return () => { cancelled = true; job.dead = true; task?.cancel(); };
}
