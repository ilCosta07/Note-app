// Export a note as PDF (real page sizes, vector ink) or a page as PNG, then share / save it.
import { Capacitor } from '@capacitor/core';
import { degrees, LineCapStyle, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { stickerSrc } from './stickers';
import { normInk, type InkBlock, type InkPage, type Note, type PageItem } from './db';
import { getFile, renderPdfRegion } from './files';
import { drawAll, layersFor, MM_PER_UNIT, nib, PRESSURE_KINDS, revealedTapes, strokeLayer, width as inkWidth, type Layer, type Stroke } from './ink';
import { autoInk, isTemplate, pageSize, pageSvg, paperIsDark, templateFor, type PaperSpec } from './paper';
import type { AgendaTpl } from './agenda';

const PT_PER_MM = 72 / 25.4;
const PT_PER_UNIT = MM_PER_UNIT * PT_PER_MM;

function hex(c: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

// ---- ink ----
function strokePath(p: number[]) {
  const n = p.length / 3;
  let d = `M ${p[0]} ${p[1]}`;
  if (n === 1) return d + ` L ${p[0] + 0.01} ${p[1]}`;
  for (let i = 1; i < n - 1; i++) {
    const x = p[i * 3], y = p[i * 3 + 1];
    d += ` Q ${x} ${y} ${(x + p[i * 3 + 3]) / 2} ${(y + p[i * 3 + 4]) / 2}`;
  }
  return d + ` L ${p[(n - 1) * 3]} ${p[(n - 1) * 3 + 1]}`;
}

function straightPath(p: number[]) {
  let d = `M ${p[0]} ${p[1]}`;
  for (let i = 3; i < p.length; i += 3) d += ` L ${p[i]} ${p[i + 1]}`;
  return d;
}

function drawStrokePdf(page: PDFPage, s: Stroke, auto: string, layerAlpha: number, top: number) {
  const color = hex(s.color === 'ink' ? auto : s.color);
  const alpha = (s.tool === 'highlighter' ? 0.35 : s.tool === 'pencil' ? 0.8 : 1) * layerAlpha;
  const cap = s.tool === 'highlighter' || s.tool === 'tape' ? LineCapStyle.Butt : LineCapStyle.Round;
  const usePressure = s.pressure !== false && PRESSURE_KINDS.has(s.tool) && s.tool !== 'pencil';
  const segmented = usePressure || s.tool === 'calligraphy';
  const opts = { x: 0, y: top, scale: PT_PER_UNIT, borderColor: color, borderOpacity: alpha, borderLineCap: cap };
  const p = s.pts;
  if (segmented && p.length > 6) {
    // Variable width: one short segment per point pair.
    for (let i = 3; i < p.length; i += 3) {
      const w = inkWidth(s, (p[i - 1] + p[i + 2]) / 2, usePressure) * nib(s, p[i - 3], p[i - 2], p[i], p[i + 1]);
      page.drawSvgPath(`M ${p[i - 3]} ${p[i - 2]} L ${p[i]} ${p[i + 1]}`, { ...opts, borderWidth: w });
    }
  } else {
    let w = s.size;
    if (s.pressure !== false && s.tool === 'pencil') { let t = 0; for (let i = 2; i < p.length; i += 3) t += p[i]; w = s.size * (0.5 + t / (p.length / 3)); }
    page.drawSvgPath(s.shape && s.shape.kind !== 'ellipse' ? straightPath(p) : strokePath(p), { ...opts, borderWidth: w });
  }
}

function drawInk(page: PDFPage, strokes: Stroke[], layers: Layer[], auto: string, top: number) {
  const known = new Set(layers.map((l) => l.id));
  for (const l of layers) {
    if (!l.visible || l.opacity <= 0) continue;
    const mine = strokes.filter((s) => (known.has(strokeLayer(s)) ? strokeLayer(s) : layers[0].id) === l.id);
    for (const s of mine) if (s.tool === 'highlighter') drawStrokePdf(page, s, auto, l.opacity, top);
    for (const s of mine) if (s.tool !== 'highlighter' && s.tool !== 'tape') drawStrokePdf(page, s, auto, l.opacity, top);
    for (const s of mine) if (s.tool === 'tape') drawStrokePdf(page, s, auto, l.opacity, top);
  }
}

// ---- paper ----
function drawPaper(page: PDFPage, spec: PaperSpec, wPt: number, hPt: number) {
  page.drawRectangle({ x: 0, y: 0, width: wPt, height: hPt, color: hex(spec.bg) });
  const dark = paperIsDark(spec);
  const custom = spec.line !== 'auto';
  const lineC = custom ? hex(spec.line) : dark ? rgb(1, 1, 1) : rgb(0, 0, 0);
  const soft = custom ? 0.9 : dark ? 0.16 : 0.13;
  const strong = custom ? 1 : dark ? 0.3 : 0.25;
  const g = spec.spacing * PT_PER_MM;
  const hLine = (y: number, op = soft, t = 0.5) => page.drawLine({ start: { x: 0, y: hPt - y }, end: { x: wPt, y: hPt - y }, thickness: t, color: lineC, opacity: op });
  const vLine = (x: number, op = soft, t = 0.5) => page.drawLine({ start: { x, y: 0 }, end: { x, y: hPt }, thickness: t, color: lineC, opacity: op });
  switch (spec.kind) {
    case 'lines': for (let y = 12 * PT_PER_MM + g; y < hPt; y += g) hLine(y); break;
    case 'grid': for (let y = g; y < hPt; y += g) hLine(y); for (let x = g; x < wPt; x += g) vLine(x); break;
    case 'dots':
      for (let y = g / 2; y < hPt; y += g) for (let x = g / 2; x < wPt; x += g) page.drawCircle({ x, y: hPt - y, size: 0.6, color: lineC, opacity: strong });
      break;
    case 'millimeter': {
      const mm = PT_PER_MM;
      for (let i = 1; i * mm < Math.max(wPt, hPt); i++) {
        const op = i % 10 === 0 ? strong : i % 5 === 0 ? soft * 1.4 : soft * 0.7;
        const t = i % 10 === 0 ? 0.6 : 0.25;
        if (i * mm < hPt) hLine(i * mm, op, t);
        if (i * mm < wPt) vLine(i * mm, op, t);
      }
      break;
    }
    case 'music':
      for (let top = 0; top < hPt; top += g * 10) for (let k = 0; k < 5; k++) { const y = top + g * (2 + k); if (y < hPt) hLine(y, strong, 0.5); }
      break;
  }
  if (spec.margin && (spec.kind === 'lines' || spec.kind === 'grid')) {
    page.drawLine({ start: { x: 25 * PT_PER_MM, y: 0 }, end: { x: 25 * PT_PER_MM, y: hPt }, thickness: 0.8, color: rgb(0.9, 0.22, 0.21), opacity: 0.55 });
  }
}

/** Lined/grid papers are drawn as vector lines; templates (Cornell, planner…) as a sharp image. */
async function drawPaperAny(doc: PDFDocument, page: PDFPage, spec: PaperSpec, wPt: number, hPt: number, tpl?: AgendaTpl) {
  if (!tpl && !isTemplate(spec.kind)) return drawPaper(page, spec, wPt, hPt);
  page.drawRectangle({ x: 0, y: 0, width: wPt, height: hPt, color: hex(spec.bg) });
  const wmm = wPt / PT_PER_MM, hmm = hPt / PT_PER_MM;
  const svg = pageSvg(spec, tpl, wmm, hmm)!;
  const png = await pngOf(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, Math.min(2480, wmm * 8), Math.min(3508, hmm * 8));
  if (png) page.drawImage(await doc.embedPng(png), { x: 0, y: 0, width: wPt, height: hPt });
}

// ---- text blocks ----
/** Standard PDF fonts only know Western characters: replace anything else. */
const safe = (t: string) => t.replace(/[^\x09\x0a\x20-\x7e\xa0-\xff€‘’“”–—•…]/gu, '?');

class TextFlow {
  page: PDFPage | null = null;
  y = 0;
  constructor(private doc: PDFDocument, private font: PDFFont, private bold: PDFFont) {}
  private readonly W = 210 * PT_PER_MM;
  private readonly H = 297 * PT_PER_MM;
  private readonly M = 20 * PT_PER_MM;
  private newPage() { this.page = this.doc.addPage([this.W, this.H]); this.y = this.H - this.M; }
  end() { this.page = null; }
  line(text: string, size = 11, bold = false, indent = 0) {
    const f = bold ? this.bold : this.font;
    const maxW = this.W - 2 * this.M - indent;
    const words = safe(text).split(/(\s+)/);
    let cur = '';
    const out: string[] = [];
    for (const w of words) {
      const t = cur + w;
      if (f.widthOfTextAtSize(t, size) > maxW && cur.trim()) { out.push(cur); cur = w.trimStart(); } else cur = t;
    }
    out.push(cur);
    for (const l of out) {
      if (!this.page || this.y - size * 1.4 < this.M) this.newPage();
      this.y -= size * 1.4;
      this.page!.drawText(l, { x: this.M + indent, y: this.y, size, font: f, color: rgb(0.11, 0.11, 0.13) });
    }
  }
  gap(h = 6) { this.y -= h; }
}

// ---- page items (sticky notes, images, stickers) ----
async function pngOf(src: string, w: number, h: number): Promise<Uint8Array | null> {
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { return null; }
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  return b ? new Uint8Array(await b.arrayBuffer()) : null;
}
async function drawItems(doc: PDFDocument, page: PDFPage, items: PageItem[], hPt: number, font: PDFFont) {
  for (const it of items) {
    const w = it.w * PT_PER_UNIT, h = it.h * PT_PER_UNIT;
    // PDF rotates around the corner; place the corner so the item turns around its centre.
    const th = (-(it.rot ?? 0) * Math.PI) / 180;
    const cx = it.x * PT_PER_UNIT + w / 2, cy = hPt - it.y * PT_PER_UNIT - h / 2;
    const x = cx - (Math.cos(th) * w / 2 - Math.sin(th) * h / 2), y = cy - (Math.sin(th) * w / 2 + Math.cos(th) * h / 2);
    const rotate = degrees(-(it.rot ?? 0));
    if (it.type === 'link') {
      page.drawText(safe(it.text ?? ''), { x, y: y + h * 0.3, size: Math.min(10, h * 0.5), font, color: rgb(0.12, 0.43, 0.92) });
      continue;
    }
    if (it.type === 'sticky') {
      page.drawRectangle({ x, y, width: w, height: h, color: hex(it.color ?? '#fff3a3'), rotate });
      const size = 13 * PT_PER_UNIT;
      // Text lines are placed in the note's own (rotated) frame, measured from its centre.
      const c = Math.cos(th), sn = Math.sin(th);
      let ly = h / 2 - size * 1.4;
      for (const line of safe(it.text ?? '').split('\n')) {
        if (ly < -h / 2) break;
        const lx = -w / 2 + size * 0.6;
        page.drawText(line, { x: cx + lx * c - ly * sn, y: cy + lx * sn + ly * c, size, font, color: rgb(0.13, 0.13, 0.13), maxWidth: w - size * 1.2, rotate });
        ly -= size * 1.35;
      }
      continue;
    }
    let src = '';
    if (it.type === 'sticker') src = stickerSrc(it.sticker);
    else if (it.file) { const b = await getFile(it.file); if (b) src = URL.createObjectURL(b); }
    if (!src) continue;
    const png = await pngOf(src, Math.min(1600, w * 3), Math.min(1600, h * 3));
    if (!png) continue;
    const im = await doc.embedPng(png);
    page.drawImage(im, { x, y, width: w, height: h, rotate });
  }
}

const sources = new Map<string, Promise<PDFDocument | null>>();
function sourcePdf(hash: string) {
  if (!sources.has(hash)) sources.set(hash, getFile(hash).then(async (b) => (b ? PDFDocument.load(await b.arrayBuffer(), { ignoreEncryption: true }) : null)).catch(() => null));
  return sources.get(hash)!;
}

export async function notePdf(note: Note): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(note.title || 'Nota');
  doc.setCreator('Note');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const flow = new TextFlow(doc, font, bold);
  // The title goes on the first text page; notes made only of handwriting (or an imported PDF) get no extra page.
  let titled = !note.title;
  const title = () => { if (!titled) { titled = true; flow.line(note.title, 18, true); flow.gap(); } };
  for (const b of note.blocks) {
    if (b.type !== 'ink') title();
    if (b.type === 'text') { for (const para of b.text.split('\n')) flow.line(para); flow.gap(); }
    else if (b.type === 'checklist') { for (const it of b.items) flow.line(`${it.done ? '[x]' : '[  ]'} ${it.text}`, 11, false, 6); flow.gap(); }
    else {
      flow.end(); // handwritten pages start on their own page, at their real size
      const blk = normInk(b as InkBlock);
      const { w, h } = pageSize(blk.format, blk.landscape, blk.custom);
      for (const p of blk.pages) {
        const hu = blk.format === 'infinite' ? inkHeight(p) : p.h ?? h;
        const baseW = (p.w ?? w) * PT_PER_UNIT, baseH = hu * PT_PER_UNIT;
        // Extra space added to the page makes the exported page bigger too.
        const wPt = baseW + (p.ext?.r ?? 0) * PT_PER_UNIT, hPt = baseH + (p.ext?.b ?? 0) * PT_PER_UNIT;
        const page = doc.addPage([wPt, hPt]);
        if (p.ext) await drawPaperAny(doc, page, blk.paper, wPt, hPt, p.tpl);
        if (p.bg) {
          // The original PDF page, kept as it is (vector text and images), with the writing on top.
          const src = await sourcePdf(p.bg.file);
          if (src) { const [emb] = await doc.embedPdf(src, [p.bg.page - 1]); page.drawPage(emb, { x: 0, y: hPt - baseH, width: baseW, height: baseH }); }
        } else await drawPaperAny(doc, page, blk.paper, wPt, hPt, p.tpl);
        if (p.items?.length) await drawItems(doc, page, p.items, hPt, font);
        drawInk(page, p.strokes, layersFor(blk.layers!, p.id), autoInk(blk.paper), hPt);
      }
    }
  }
  if (doc.getPageCount() === 0) flow.line(' ');
  return doc.save();
}

/** The infinite page is exported only down to the last line written (plus a margin). */
function inkHeight(p: InkPage) {
  let maxY = 0;
  for (const s of p.strokes) for (let i = 1; i < s.pts.length; i += 3) maxY = Math.max(maxY, s.pts[i]);
  return Math.max(pageSize('A4').h, Math.min(p.height ?? 1100, maxY + 80));
}

/** One handwritten page as a PNG image, `px` pixels wide. */
export async function pagePng(blkRaw: InkBlock, pageIndex: number, px = 2000): Promise<Blob> {
  const blk = normInk(blkRaw);
  const p = blk.pages[pageIndex];
  const { w: bw, h } = pageSize(blk.format, blk.landscape, blk.custom);
  const w = p.w ?? bw;
  const hu = blk.format === 'infinite' ? inkHeight(p) : p.h ?? h;
  const scale = px / w;
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round(hu * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = blk.paper.bg; ctx.fillRect(0, 0, c.width, c.height);
  if (p.bg) {
    const bgc = document.createElement('canvas'); bgc.width = c.width; bgc.height = c.height;
    await new Promise<void>((res) => { renderPdfRegion(p.bg!.file, p.bg!.page, bgc, c.width, 0, 0, 1); setTimeout(res, 1500); });
    ctx.drawImage(bgc, 0, 0);
  } else if (isTemplate(blk.paper.kind)) {
    ctx.fillStyle = blk.paper.bg; ctx.fillRect(0, 0, c.width, c.height);
    const img = new Image();
    img.src = `data:image/svg+xml;utf8,${encodeURIComponent(templateFor(blk.paper, w * MM_PER_UNIT, hu * MM_PER_UNIT))}`;
    try { await img.decode(); ctx.drawImage(img, 0, 0, c.width, c.height); } catch { /* ignore */ }
  } else drawPaperCanvas(ctx, blk.paper, scale, c.width, c.height);

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  // Tape is exported covered.
  const tapes = p.strokes.filter((s) => s.tool === 'tape' && revealedTapes.has(s));
  tapes.forEach((t) => revealedTapes.delete(t));
  drawAll(ctx, p.strokes, autoInk(blk.paper), layersFor(blk.layers!, p.id));
  tapes.forEach((t) => revealedTapes.add(t));
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}

// ---- save / share ----
const fileName = (title: string, ext: string) => `${(title || 'Nota').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 60) || 'Nota'}.${ext}`;

const MIME = { pdf: 'application/pdf', png: 'image/png', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', json: 'application/json' };
export async function shareFile(data: Uint8Array | Blob, title: string, ext: keyof typeof MIME) {
  const name = fileName(title, ext);
  const blob = data instanceof Blob ? data : new Blob([data], { type: MIME[ext] });
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res((r.result as string).split(',')[1]); r.readAsDataURL(blob); });
    const saved = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache });
    // The Android share sheet offers: save to Files / Drive, send, print, open in a PDF app…
    await Share.share({ title: name, url: saved.uri, dialogTitle: 'Condividi o salva' });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Sheet pattern on a canvas (`scale` = pixels per page unit). */
function drawPaperCanvas(ctx: CanvasRenderingContext2D, spec: PaperSpec, scale: number, W: number, H: number) {
  ctx.fillStyle = spec.bg;
  ctx.fillRect(0, 0, W, H);
  const mm = scale / MM_PER_UNIT;
  const g = spec.spacing * mm;
  const dark = paperIsDark(spec);
  const col = spec.line !== 'auto' ? spec.line : dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.13)';
  const lines = (ys: number[], xs: number[], width: number, alpha = 1) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineWidth = width; ctx.beginPath();
    for (const y of ys) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    for (const x of xs) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    ctx.stroke(); ctx.restore();
  };
  const range = (from: number, step: number, max: number) => { const r: number[] = []; for (let v = from; v < max; v += step) r.push(v); return r; };
  const w = Math.max(1, mm * 0.18);
  switch (spec.kind) {
    case 'lines': lines(range(12 * mm + g, g, H), [], w); break;
    case 'grid': lines(range(g, g, H), range(g, g, W), w); break;
    case 'millimeter': lines(range(mm, mm, H), range(mm, mm, W), w * 0.5, 0.6); lines(range(10 * mm, 10 * mm, H), range(10 * mm, 10 * mm, W), w * 1.5); break;
    case 'music': lines(range(0, g * 10, H).flatMap((t) => [2, 3, 4, 5, 6].map((k) => t + g * k)), [], w * 1.2); break;
    case 'dots':
      ctx.fillStyle = col;
      for (let y = g / 2; y < H; y += g) for (let x = g / 2; x < W; x += g) { ctx.beginPath(); ctx.arc(x, y, Math.max(1.5, mm * 0.3), 0, 7); ctx.fill(); }
      break;
  }
  if (spec.margin && (spec.kind === 'lines' || spec.kind === 'grid')) {
    ctx.save(); ctx.strokeStyle = 'rgba(229,57,53,0.55)'; ctx.lineWidth = Math.max(1.5, mm * 0.3);
    ctx.beginPath(); ctx.moveTo(25 * mm, 0); ctx.lineTo(25 * mm, H); ctx.stroke(); ctx.restore();
  }
}
