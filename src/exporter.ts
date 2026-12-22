import { readingOrder } from './between';
import { drawTextBox, FILL_PAD, isTextBox, lineK, wrapLines } from './textbox';
import { tableSvgUrl } from './tablespot';
// Export a note as PDF (real page sizes, vector ink) or a page as PNG, then share / save it.
import { planeDataUrl } from './plane';
import { Capacitor } from '@capacitor/core';
import { BlendMode, degrees, LineCapStyle, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { stickerSrc } from './stickers';
import { normInk, type InkBlock, type InkPage, type Note, type PageItem , mindLines } from './db';
import { getFile, renderPdfRegion } from './files';
import { closedShape, contentBox, drawAll, layersFor, shiftItems, shiftStrokes, MM_PER_UNIT, nib, PRESSURE_KINDS, revealedTapes, strokeLayer, width as inkWidth, type Layer, type Stroke } from './ink';
import { autoInk, isTemplate, pageSize, pageSvg, paperIsDark, templateFor, type PaperSpec } from './paper';
import type { AgendaTpl } from './agenda';
import { richParas, type Para, type Run } from './richmodel';
import { PdfFonts } from './pdffonts';
import { getTextDefaults } from './textfmt';
import { $t } from './i18n';

const PT_PER_MM = 72 / 25.4;
const PT_PER_UNIT = MM_PER_UNIT * PT_PER_MM;

function hex(c: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
const rgbHex = (c: ReturnType<typeof rgb>) => '#' + [c.red, c.green, c.blue].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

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
  const alpha = Math.min(1, (s.tool === 'highlighter' ? 0.35 : s.tool === 'pencil' ? 0.8 : 1) * (s.opacity ?? 1)) * layerAlpha;
  const cap = s.tool === 'highlighter' || s.tool === 'tape' ? LineCapStyle.Butt : LineCapStyle.Round;
  const usePressure = s.pressure !== false && PRESSURE_KINDS.has(s.tool) && s.tool !== 'pencil';
  const segmented = usePressure || s.tool === 'calligraphy';
  // The highlighter is blended with what is under it (multiply), like on screen: the text of an imported PDF stays
  // black under it instead of being covered by the colour.
  const opts = { x: 0, y: top, scale: PT_PER_UNIT, borderColor: color, borderOpacity: alpha, borderLineCap: cap, ...(s.tool === 'highlighter' ? { blendMode: BlendMode.Multiply } : {}) };
  const p = s.pts;
  if (segmented && p.length > 6) {
    // Variable width: one short curved piece per point (same smoothing as on screen).
    const n = p.length / 3;
    let sx = p[0], sy = p[1];
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const last = i === n - 1;
      const ex = last ? x : (x + p[i * 3 + 3]) / 2, ey = last ? y : (y + p[i * 3 + 4]) / 2;
      const w = inkWidth(s, p[i * 3 + 2], usePressure) * nib(s, p[i * 3 - 3], p[i * 3 - 2], x, y);
      page.drawSvgPath(last ? `M ${sx} ${sy} L ${ex} ${ey}` : `M ${sx} ${sy} Q ${x} ${y} ${ex} ${ey}`, { ...opts, borderWidth: w });
      sx = ex; sy = ey;
    }
  } else {
    let w = s.size;
    if (s.pressure !== false && s.tool === 'pencil') { let t = 0; for (let i = 2; i < p.length; i += 3) t += p[i]; w = s.size * (0.5 + t / (p.length / 3)); }
    // A closed figure is closed in the file too: its first corner is joined like the others.
    page.drawSvgPath((s.shape && s.shape.kind !== 'ellipse' ? straightPath(p) : strokePath(p)) + (closedShape(s) ? ' Z' : ''), { ...opts, borderWidth: w, ...(s.shape?.arrow ? { borderLineCap: LineCapStyle.Round } : {}) });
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
const SUBST: Record<string, string> = { '→': '->', '←': '<-', '⇒': '=>', '′': "'", '″': '"', '✓': 'v', '≤': '<=', '≥': '>=', '≠': '!=', '\t': '    ' };
const safe = (t: string) => t.replace(/[→←⇒′″✓≤≥≠\t]/g, (c) => SUBST[c]).replace(/[^\x0a\x20-\x7e\xa0-\xff€‘’“”–—•…]/gu, '?');
/** Text the PDF fonts cannot write (emoji, Greek, Cyrillic, Arabic, Hebrew, Chinese…): it is drawn as a picture instead. */
const foreign = (t: string) => /[^\x0a\x20-\x7e\xa0-\xff€‘’“”–—•…→←⇒′″✓≤≥≠\t]/u.test(t);
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u;
/** Lines of text drawn by the browser (it knows every script and emoji), as PNGs one line high. */
async function pictureLines(text: string, sizePt: number, maxW: number, o: { bold?: boolean; italic?: boolean; color?: string; css?: string; align?: string } = {}) {
  const k = 4; // pixels per point
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = `${o.italic ? 'italic ' : ''}${o.bold ? '700 ' : ''}${sizePt * k}px ${o.css ?? 'Helvetica, Arial, "Noto Sans", sans-serif'}`;
  g.font = font;
  // Direction from the first letter, as the app's text does (dir=auto).
  const rtl = RTL.test(/\p{L}/u.exec(text)?.[0] ?? '');
  const lines: string[] = [];
  for (const para of text.replace(/\t/g, '    ').split('\n')) {
    let cur = '';
    // Words where there are spaces; one character at a time for scripts written without them.
    for (const w of para.match(/\s+|[\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff]|[^\s\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff]+/gu) ?? ['']) {
      if (g.measureText(cur + w).width / k > maxW && cur.trim()) { lines.push(cur); cur = w.trimStart(); } else cur += w;
    }
    lines.push(cur);
  }
  const out: { png: Uint8Array; w: number; h: number }[] = [];
  const lh = sizePt * 1.42;
  for (const l of lines) {
    c.width = Math.max(1, Math.ceil(maxW * k)); c.height = Math.ceil(lh * k);
    g.font = font; g.fillStyle = o.color ?? '#1c1c21'; g.textBaseline = 'alphabetic';
    g.direction = rtl ? 'rtl' : 'ltr';
    const align = o.align === 'center' ? 'center' : o.align === 'right' || (rtl && o.align !== 'left') ? 'right' : 'left';
    g.textAlign = align;
    g.fillText(l, align === 'center' ? c.width / 2 : align === 'right' ? c.width : 0, sizePt * 1.08 * k);
    const b = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    if (b) out.push({ png: new Uint8Array(await b.arrayBuffer()), w: maxW, h: lh });
  }
  return out;
}

class TextFlow {
  page: PDFPage | null = null;
  y = 0;
  constructor(private doc: PDFDocument, private font: PDFFont, private bold: PDFFont) {}
  private readonly W = 210 * PT_PER_MM;
  private readonly H = 297 * PT_PER_MM;
  private readonly M = 20 * PT_PER_MM;
  private newPage() { this.page = this.doc.addPage([this.W, this.H]); this.y = this.H - this.M; }
  end() { this.page = null; }
  mono: PDFFont | null = null;
  private wrap(text: string, f: PDFFont, size: number, maxW: number) {
    const out: string[] = [];
    for (const para of safe(text).split('\n')) {
      let cur = '';
      for (const w of para.split(/(\s+)/)) {
        const t = cur + w;
        if (f.widthOfTextAtSize(t, size) > maxW && cur.trim()) { out.push(cur); cur = w.trimStart(); } else cur = t;
      }
      out.push(cur);
    }
    return out;
  }
  private room(h: number) { if (!this.page || this.y - h < this.M) this.newPage(); }
  async line(text: string, size = 11, bold = false, indent = 0, color = rgb(0.11, 0.11, 0.13)) {
    const f = bold ? this.bold : this.font;
    if (foreign(text)) { await this.picture(text, size, indent, { bold, color: rgbHex(color) }); return; }
    for (const l of this.wrap(text, f, size, this.W - 2 * this.M - indent)) {
      this.room(size * 1.4);
      this.y -= size * 1.4;
      this.page!.drawText(l, { x: this.M + indent, y: this.y, size, font: f, color });
    }
  }
  /** Text in pictures, one line at a time (see pictureLines). */
  async picture(text: string, size: number, indent: number, o: Parameters<typeof pictureLines>[3] = {}) {
    for (const l of await pictureLines(text, size, this.W - 2 * this.M - indent, o)) {
      this.room(l.h);
      this.y -= l.h;
      this.page!.drawImage(await this.doc.embedPng(l.png), { x: this.M + indent, y: this.y - size * 0.42, width: l.w, height: l.h });
    }
  }
  /** A table with borders; each cell wraps its text. */
  async table(rows: string[][], header: boolean) {
    const cols = Math.max(1, ...rows.map((r) => r.length));
    const cw = (this.W - 2 * this.M) / cols, size = 10, lh = size * 1.35, pad = 4;
    for (let ri = 0; ri < rows.length; ri++) {
      const r = rows[ri];
      const f = header && ri === 0 ? this.bold : this.font;
      const pics = await Promise.all(Array.from({ length: cols }, (_, ci) => (foreign(r[ci] ?? '') ? pictureLines(r[ci], size, cw - 2 * pad, { bold: header && ri === 0 }) : null)));
      const cells = Array.from({ length: cols }, (_, ci) => (pics[ci] ? pics[ci]!.map(() => '') : this.wrap(r[ci] ?? '', f, size, cw - 2 * pad)));
      const h = Math.max(...cells.map((c) => c.length)) * lh + 2 * pad;
      this.room(h);
      const top = this.y;
      if (header && ri === 0) this.page!.drawRectangle({ x: this.M, y: top - h, width: cw * cols, height: h, color: rgb(0.92, 0.94, 0.98) });
      cells.forEach((c, ci) => {
        const x = this.M + ci * cw;
        this.page!.drawRectangle({ x, y: top - h, width: cw, height: h, borderColor: rgb(0.75, 0.77, 0.8), borderWidth: 0.6 });
        if (!pics[ci]) c.forEach((l, li) => this.page!.drawText(l, { x: x + pad, y: top - pad - (li + 1) * lh + 3, size, font: f, color: rgb(0.11, 0.11, 0.13) }));
      });
      for (let ci = 0; ci < cols; ci++) {
        const pl = pics[ci];
        if (pl) for (let li = 0; li < pl.length; li++) this.page!.drawImage(await this.doc.embedPng(pl[li].png), { x: this.M + ci * cw + pad, y: top - pad - (li + 1) * lh + 3 - size * 0.42, width: pl[li].w, height: lh });
      }
      this.y = top - h;
    }
  }
  /** Code: monospaced on a light grey band. */
  async code(text: string) {
    const f = this.mono!, size = 9.5, lh = size * 1.4;
    if (foreign(text)) { await this.picture(text, size, 6, { css: '"Courier New", monospace', color: '#262633' }); return; }
    const lines = this.wrap(text.replace(/\t/g, '    '), f, size, this.W - 2 * this.M - 12);
    for (const l of lines) {
      this.room(lh);
      this.page!.drawRectangle({ x: this.M, y: this.y - lh, width: this.W - 2 * this.M, height: lh, color: rgb(0.95, 0.95, 0.96) });
      this.y -= lh;
      this.page!.drawText(l, { x: this.M + 6, y: this.y + 3.5, size, font: f, color: rgb(0.15, 0.15, 0.2) });
    }
  }
  gap(h = 6) { this.y -= h; }
  /** Formatted paragraphs: fonts, bold/italic, colours, highlight, underline, strike, alignment and lists. */
  async rich(paras: Para[], fonts: PdfFonts, family: string, sizePx: number) {
    const base = sizePx * 0.7;
    const maxW = this.W - 2 * this.M;
    for (const p of paras) {
      const size = p.h ? base * (p.h === 1 ? 1.5 : 1.3) : base, lh = size * 1.42;
      if (p.h) this.gap(size * 0.3);
      const indent = p.list ? size * 1.6 : 0;
      const all = p.runs.map((r) => r.text).join('');
      if (foreign(all)) {
        // Mixed styles are kept only where the PDF can write them: here the paragraph keeps its font, size, colour and alignment.
        const r0 = p.runs[0];
        const { fontCss } = await import('./textfmt');
        const mark = p.list ? (p.list === 'ul' ? '• ' : `${p.n ?? 1}. `) : '';
        await this.picture(mark + all, size, p.list ? size * 0.6 : 0, { bold: !!r0?.b && p.runs.every((r) => r.b), italic: !!r0?.i && p.runs.every((r) => r.i), color: p.runs.length === 1 ? r0?.color : undefined, css: fontCss(family), align: p.align });
        continue;
      }
      // Words (with the spaces after them) in their own style and font.
      type Piece = { t: string; r: Run; f: PDFFont; w: number; space: boolean };
      const pieces: Piece[] = [];
      for (const r of p.runs) {
        const { font: f, std } = await fonts.get(family, !!r.b, !!r.i);
        const chars = std ? null : new Set(f.getCharacterSet());
        const clean = (t: string) => (std ? safe(t) : Array.from(t.replace(/\t/g, '    ')).map((ch) => (chars!.has(ch.codePointAt(0)!) ? ch : safe(ch))).join(''));
        for (const t of r.text.split(/(\s+)/)) if (t) { const c = clean(t); pieces.push({ t: c, r, f, w: f.widthOfTextAtSize(c, size), space: /^\s+$/.test(t) }); }
      }
      // Break into lines.
      const lines: Piece[][] = [[]];
      let w = 0;
      for (const pc of pieces) {
        const line = lines[lines.length - 1];
        if (!pc.space && w + pc.w > maxW - indent && line.some((x) => !x.space)) { while (line.length && line[line.length - 1].space) line.pop(); lines.push([pc]); w = pc.w; continue; }
        if (pc.space && !line.length && lines.length > 1) continue;
        line.push(pc); w += pc.w;
      }
      lines.forEach((line, li) => {
        this.room(lh);
        this.y -= lh;
        const page = this.page!;
        if (li === 0 && p.list) {
          const { font: f } = { font: this.font };
          const mark = p.list === 'ul' ? '•' : `${p.n ?? 1}.`;
          page.drawText(mark, { x: this.M + indent - f.widthOfTextAtSize(mark, size) - size * 0.4, y: this.y, size, font: f, color: rgb(0.11, 0.11, 0.13) });
        }
        const used = line.reduce((a, x) => a + x.w, 0);
        const free = maxW - indent - used;
        const spaces = line.filter((x) => x.space).length;
        const last = li === lines.length - 1;
        let x = this.M + indent + (p.align === 'center' ? free / 2 : p.align === 'right' ? free : 0);
        const extra = p.align === 'justify' && !last && spaces ? free / spaces : 0;
        for (const pc of line) {
          const pw = pc.w + (pc.space ? extra : 0);
          const col = pc.r.color ? hex(pc.r.color) : rgb(0.11, 0.11, 0.13);
          if (pc.r.bg) page.drawRectangle({ x, y: this.y - size * 0.28, width: pw, height: size * 1.22, color: hex(pc.r.bg) });
          if (!pc.space) page.drawText(pc.t, { x, y: this.y, size, font: pc.f, color: col });
          if (pc.r.u) page.drawLine({ start: { x, y: this.y - size * 0.14 }, end: { x: x + pw, y: this.y - size * 0.14 }, thickness: size * 0.06, color: col });
          if (pc.r.s) page.drawLine({ start: { x, y: this.y + size * 0.3 }, end: { x: x + pw, y: this.y + size * 0.3 }, thickness: size * 0.06, color: col });
          x += pw;
        }
      });
    }
  }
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
async function drawItems(doc: PDFDocument, page: PDFPage, items: PageItem[], hPt: number, font: PDFFont, fonts: PdfFonts, auto: string) {
  for (const it of items) {
    const w = it.w * PT_PER_UNIT, h = it.h * PT_PER_UNIT;
    // PDF rotates around the corner; place the corner so the item turns around its centre.
    const th = (-(it.rot ?? 0) * Math.PI) / 180;
    const cx = it.x * PT_PER_UNIT + w / 2, cy = hPt - it.y * PT_PER_UNIT - h / 2;
    const x = cx - (Math.cos(th) * w / 2 - Math.sin(th) * h / 2), y = cy - (Math.sin(th) * w / 2 + Math.cos(th) * h / 2);
    const rotate = degrees(-(it.rot ?? 0));
    if (it.type === 'link') {
      const label = it.linkStyle === 'full' && it.url ? it.url.replace(/^https?:\/\//, '') : it.text ?? '';
      page.drawText(safe(label), { x, y: y + h * 0.3, size: Math.min(10, h * 0.5), font, color: rgb(0.12, 0.43, 0.92) });
      if (it.linkStyle === 'card' && it.desc) page.drawText(safe(it.desc.slice(0, 120)), { x, y: y + h * 0.3 - 11, size: 8, font, color: rgb(0.35, 0.35, 0.35) });
      continue;
    }
    if (isTextBox(it)) { await pdfTextBox(doc, page, it, hPt, fonts, auto); continue; }
    if (it.type === 'sticky') {
      if (!it.plain) page.drawRectangle({ x, y, width: w, height: h, color: hex(it.color ?? '#fff3a3'), rotate });
      const size = (it.fs ?? 13) * PT_PER_UNIT;
      // Text lines are placed in the note's own (rotated) frame, measured from its centre.
      const c = Math.cos(th), sn = Math.sin(th);
      let ly = h / 2 - size * 1.4;
      const lines: string[] = [];
      for (const para of safe(it.text ?? '').split('\n')) {
        let cur = '';
        for (const word of para.split(' ')) {
          const t = cur ? cur + ' ' + word : word;
          if (font.widthOfTextAtSize(t, size) > w - size * 1.2 && cur) { lines.push(cur); cur = word; } else cur = t;
        }
        lines.push(cur);
      }
      for (const line of lines) {
        if (ly < -h / 2 + size * 0.4) break;
        const lx = -w / 2 + size * 0.6;
        page.drawText(line, { x: cx + lx * c - ly * sn, y: cy + lx * sn + ly * c, size, font, color: rgb(0.13, 0.13, 0.13), rotate });
        ly -= size * 1.3;
      }
      continue;
    }
    let src = '';
    if (it.type === 'sticker') src = stickerSrc(it.sticker);
    else if (it.type === 'plane' && it.plane) src = planeDataUrl(it);
    else if (it.type === 'table' && it.rows) src = tableSvgUrl(it);
    else if (it.file) { const b = await getFile(it.file); if (b) src = URL.createObjectURL(b); }
    if (!src) continue;
    const png = await pngOf(src, Math.min(1600, w * 3), Math.min(1600, h * 3));
    if (!png) continue;
    const im = await doc.embedPng(png);
    page.drawImage(im, { x, y, width: w, height: h, rotate });
  }
}

/** A text box, as text (it can be selected and searched in the PDF), with its font, colours and alignment. */
async function pdfTextBox(doc: PDFDocument, page: PDFPage, it: PageItem, hPt: number, fonts: PdfFonts, auto: string) {
  const k = PT_PER_UNIT, w = it.w * k, h = it.h * k, fs = it.fs ?? 13, size = fs * k, lh = size * lineK(it);
  const th = (-(it.rot ?? 0) * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), rotate = degrees(-(it.rot ?? 0));
  const cx = it.x * k + w / 2, cy = hPt - it.y * k - h / 2;
  /** A point of the box, from its top left corner, on the turned page. */
  const at = (x: number, y: number) => { const dx = x - w / 2, dy = h / 2 - y; return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c }; };
  const pad = FILL_PAD * k;
  if (it.fill) page.drawRectangle({ ...at(-pad, h + pad), width: w + 2 * pad, height: h + 2 * pad, color: hex(it.fill), rotate });
  const color = it.tc ?? (it.fill ? '#222222' : auto), text = it.text ?? '', bold = (it.fw ?? 400) >= 600;
  if (foreign(text)) {
    // Letters the PDF fonts do not have (Greek, emoji…): the box as a picture, drawn as on screen.
    const q = 4, cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(it.w * q)); cv.height = Math.max(1, Math.ceil(it.h * q));
    const g = cv.getContext('2d')!;
    g.scale(q, q);
    await drawTextBox(g, { ...it, fill: undefined, tc: color }, auto);
    const b = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'));
    if (b) page.drawImage(await doc.embedPng(new Uint8Array(await b.arrayBuffer())), { ...at(0, h), width: w, height: h, rotate });
    return;
  }
  const { font: f, std } = await fonts.get(it.font, bold, !!it.ital);
  const has = std ? null : new Set(f.getCharacterSet());
  const clean = (t: string) => (std ? safe(t) : Array.from(t.replace(/\t/g, '    ')).map((ch) => (ch === '\n' || has!.has(ch.codePointAt(0)!) ? ch : safe(ch))).join(''));
  wrapLines(clean(text), w + 0.5, (t) => f.widthOfTextAtSize(t, size)).forEach((l, i) => {
    if (!l) return;
    const free = w - f.widthOfTextAtSize(l, size);
    page.drawText(l, { ...at(it.al === 'center' ? free / 2 : it.al === 'right' ? free : 0, i * lh + lh / 2 + size * 0.34), size, font: f, color: hex(color), rotate });
  });
}

const sources = new Map<string, Promise<PDFDocument | null>>();
function sourcePdf(hash: string) {
  if (!sources.has(hash)) sources.set(hash, getFile(hash).then(async (b) => (b ? PDFDocument.load(await b.arrayBuffer(), { ignoreEncryption: true }) : null)).catch(() => null));
  return sources.get(hash)!;
}

export async function notePdf(note: Note): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(note.title || $t("Nota"));
  doc.setCreator($t("Note"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const flow = new TextFlow(doc, font, bold);
  flow.mono = await doc.embedFont(StandardFonts.Courier);
  const fonts = new PdfFonts(doc);
  const defs = getTextDefaults();
  // The title goes on the first text page; notes made only of handwriting (or an imported PDF) get no extra page.
  let titled = !note.title;
  const title = async () => { if (!titled) { titled = true; await flow.line(note.title, 18, true); flow.gap(); } };
  // Typed blocks between the handwritten pages (or the PDF's) come out in their place.
  for (const { b } of readingOrder(note.blocks)) {
    if (b.type !== 'ink') await title();
    if (b.type === 'text') { if (b.text.trim()) { await flow.rich(richParas(b), fonts, b.font ?? defs.font, b.size ?? defs.size); flow.gap(); } }
    else if (b.type === 'checklist') { for (const it of b.items) if (it.text.trim()) await flow.line(`${it.done ? '[x]' : '[  ]'} ${it.text}`, 11, false, 6); flow.gap(); }
    else if (b.type === 'table') { if (b.rows.some((r) => r.some((c) => c.trim()))) { await flow.table(b.rows, !!b.header); flow.gap(10); } }
    else if (b.type === 'code') { if (b.code.trim()) { await flow.code(b.code); flow.gap(10); } }
    else if (b.type === 'mind') { for (const l of mindLines(b)) await flow.line(`${'    '.repeat(l.depth)}${l.depth ? '• ' : ''}${l.text}`, l.depth ? 11 : 13, l.depth === 0, 4); flow.gap(); }
    else if (b.type === 'link') { await flow.line(b.url ? `${b.label} (${b.url})` : b.label, 11, false, 0, rgb(0.12, 0.43, 0.92)); flow.gap(); }
    else if (b.type === 'web') { await flow.line($t("Pagina web: {0}", [b.title]), 11, true); await flow.line(b.url, 10, false, 0, rgb(0.12, 0.43, 0.92)); flow.gap(); }
    else if (b.type === 'ink') {
      flow.end(); // handwritten pages start on their own page, at their real size
      const blk = normInk(b as InkBlock);
      const { w, h } = pageSize(blk.format, blk.landscape, blk.custom);
      for (const p0 of blk.pages) {
        const p = blk.format === 'infinite' ? cropInfinite(p0) : p0;
        const hu = blk.format === 'infinite' ? inkHeight(p) : p.h ?? h;
        const baseW = (p.w ?? w) * PT_PER_UNIT, baseH = hu * PT_PER_UNIT;
        // Extra space added to the page makes the exported page bigger too.
        const wPt = baseW + (p.ext?.r ?? 0) * PT_PER_UNIT, hPt = baseH + (p.ext?.b ?? 0) * PT_PER_UNIT;
        const page = doc.addPage([wPt, hPt]);
        if (p.ext) await drawPaperAny(doc, page, p.paper ?? blk.paper, wPt, hPt, p.tpl);
        if (p.bg) {
          // The original PDF page, kept as it is (vector text and images), with the writing on top.
          const src = await sourcePdf(p.bg.file);
          if (src) { const [emb] = await doc.embedPdf(src, [p.bg.page - 1]); page.drawPage(emb, { x: 0, y: hPt - baseH, width: baseW, height: baseH }); }
        } else await drawPaperAny(doc, page, p.paper ?? blk.paper, wPt, hPt, p.tpl);
        if (p.items?.length) await drawItems(doc, page, p.items, hPt, font, fonts, autoInk(p.paper ?? blk.paper));
        drawInk(page, p.strokes, layersFor(blk.layers!, p.id), autoInk(p.paper ?? blk.paper), hPt);
      }
    }
  }
  if (doc.getPageCount() === 0) await flow.line(' ');
  try { return await doc.save(); }
  // The source PDFs were kept for the whole app session (often tens of megabytes each): let go after each export.
  finally { sources.clear(); }
}

/** The infinite canvas is exported cut to what is written on it (plus a margin), not with its empty space. */
function cropInfinite(p: InkPage): InkPage {
  const b = contentBox(p);
  if (!b) return { ...p, height: pageSize('A4').h };
  const m = 60, dx = m - b.x0, dy = m - b.y0;
  return { ...p, strokes: shiftStrokes(p.strokes, dx, dy), items: shiftItems(p.items, dx, dy), w: Math.max(pageSize('A4').w, b.x1 - b.x0 + 2 * m), height: b.y1 - b.y0 + 2 * m };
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
  const p = blk.format === 'infinite' ? cropInfinite(blk.pages[pageIndex]) : blk.pages[pageIndex];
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
  // Sticky notes, pictures, stickers and links: under the ink, as on screen.
  for (const it of p.items ?? []) {
    ctx.save();
    ctx.translate(it.x + it.w / 2, it.y + it.h / 2);
    if (it.rot) ctx.rotate((it.rot * Math.PI) / 180);
    ctx.translate(-it.w / 2, -it.h / 2);
    if (isTextBox(it)) await drawTextBox(ctx, it, autoInk(p.paper ?? blk.paper));
    else if (it.type === 'sticky') {
      const fs = it.fs ?? 13, pad = it.plain ? 0 : 8, lh = Math.round(fs * (it.font === 'hand' ? 1.1 : 1.3));
      if (!it.plain) {
        ctx.fillStyle = it.color ?? '#fff3a3'; ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
        ctx.fillRect(0, 0, it.w, it.h); ctx.shadowColor = 'transparent';
      }
      const fam = it.font === 'hand' ? "'Caveat', cursive" : 'system-ui, sans-serif';
      ctx.fillStyle = it.tc ?? '#222'; ctx.font = `${it.fw ?? 400} ${fs}px ${fam}`; ctx.textBaseline = 'top';
      let y = pad;
      for (const para of (it.text ?? '').split('\n')) {
        let line = '';
        for (const word of para.split(' ')) {
          const t = line ? line + ' ' + word : word;
          if (ctx.measureText(t).width > it.w - pad * 2 && line) { ctx.fillText(line, pad, y); y += lh; line = word; } else line = t;
        }
        ctx.fillText(line, pad, y); y += lh;
        if (y > it.h - (it.plain ? 0 : 12)) break;
      }
    } else if (it.type === 'link') {
      ctx.fillStyle = '#1e6feb'; ctx.font = '600 13px system-ui, sans-serif'; ctx.textBaseline = 'top'; ctx.fillText(it.text ?? '', 4, 6);
    } else {
      let src = '';
      if (it.type === 'sticker') src = stickerSrc(it.sticker);
      else if (it.type === 'plane' && it.plane) src = planeDataUrl(it);
      else if (it.type === 'table' && it.rows) src = tableSvgUrl(it);
      else if (it.file) { const b = await getFile(it.file); if (b) src = URL.createObjectURL(b); }
      if (src) { const img = new Image(); img.src = src; try { await img.decode(); ctx.drawImage(img, 0, 0, it.w, it.h); } catch { /* skip */ } }
    }
    ctx.restore();
  }
  // Tape is exported covered.
  const tapes = p.strokes.filter((s) => s.tool === 'tape' && revealedTapes.has(s));
  tapes.forEach((t) => revealedTapes.delete(t));
  drawAll(ctx, p.strokes, autoInk(blk.paper), layersFor(blk.layers!, p.id));
  tapes.forEach((t) => revealedTapes.add(t));
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}

// ---- save / share ----
// Emoji and symbols are left out of file names: some systems refuse them (the file would be called "download").
const fileName = (title: string, ext: string) => `${(title || $t('Nota')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) || $t('Nota')}.${ext}`;

const MIME = { pdf: 'application/pdf', png: 'image/png', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', html: 'text/html', md: 'text/markdown', json: 'application/json' };
export async function shareFile(data: Uint8Array | Blob, title: string, ext: keyof typeof MIME) {
  const name = fileName(title, ext);
  const blob = data instanceof Blob ? data : new Blob([data], { type: MIME[ext] });
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res((r.result as string).split(',')[1]); r.readAsDataURL(blob); });
    const saved = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache });
    // The Android share sheet offers: save to Files / Drive, send, print, open in a PDF app…
    await Share.share({ title: name, url: saved.uri, dialogTitle: $t("Condividi o salva") });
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

/** A big file (a backup with recordings: hundreds of MB) saved on Android without ever holding it whole as text:
 *  written in pieces in Documenti/Note/Backup (or the app's own folder), then offered to "Condividi o salva".
 *  Returns where it was saved; elsewhere (PC, browser) it is downloaded as usual. */
export async function saveBigFile(blob: Blob, name: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return '';
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const b64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res((r.result as string).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  // Pieces of a multiple of 3 bytes: each one is base64 on its own, without padding in the middle of the file.
  const PIECE = 3 * 1024 * 1024;
  const write = async (dir: typeof Directory[keyof typeof Directory], path: string) => {
    await Filesystem.writeFile({ path, data: await b64(blob.slice(0, PIECE)), directory: dir, recursive: true });
    for (let k = PIECE; k < blob.size; k += PIECE) await Filesystem.appendFile({ path, data: await b64(blob.slice(k, k + PIECE)), directory: dir });
    return (await Filesystem.getUri({ path, directory: dir })).uri;
  };
  let uri: string, where: string;
  const root = await (await import('./backup')).backupRoot();
  try { uri = await write(Directory.Documents, `${root}/Backup/${name}`); where = `Documenti/${root}/Backup`; }
  catch { uri = await write(Directory.External, `Backup/${name}`); where = 'Android/data/it.ilcosta.note/files/Backup'; }
  // Not awaited: the share sheet stays open as long as the user wants, and the app already says where the file is.
  void Share.share({ title: name, url: uri, dialogTitle: $t("Condividi o salva") }).catch(() => { /* closed: the file stays saved */ });
  return where;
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
