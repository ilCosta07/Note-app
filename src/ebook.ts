// E-books and web pages (EPUB, MOBI / AZW3 / AZW / PRC, FB2, HTML) become a note to read and write on:
// the book is laid out as a PDF (A5 pages, real selectable text, headings, bold / italic, pictures),
// then imported like any PDF, so search, text selection, highlights and handwriting all work on it.
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { PdfFonts } from './pdffonts';
import { COMPLEX } from './fontpacks';
import type { Note } from './db';
import { $t } from './i18n';

export const EBOOK_EXT = /\.(epub|mobi|azw3?|prc|fb2|html?|xhtml)$/i;

interface Chapter { doc: Document; img: (src: string) => Promise<Blob | null> }
interface Book { title: string; author?: string; lang?: string; chapters: () => AsyncGenerator<Chapter> }

// ---------- reading the formats ----------
const parse = (text: string, xml: boolean) => {
  if (xml) {
    const d = new DOMParser().parseFromString(text, 'application/xhtml+xml');
    if (!d.querySelector('parsererror')) return d;
  }
  return new DOMParser().parseFromString(text, 'text/html');
};
const join = (base: string, rel: string) => {
  if (/^[a-z]+:/i.test(rel)) return rel;
  const parts = base.split('/'); parts.pop();
  for (const p of decodeURIComponent(rel.split('#')[0]).split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
};

async function epub(file: Blob): Promise<Book> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(file);
  const read = (p: string) => zip.file(p)?.async('string') ?? Promise.resolve('');
  const cont = new DOMParser().parseFromString(await read('META-INF/container.xml'), 'application/xml');
  const opfPath = cont.querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error($t("EPUB non valido"));
  if (zip.file('META-INF/encryption.xml') && /EncryptedData/.test(await read('META-INF/encryption.xml')) && !/obfuscation/i.test(await read('META-INF/encryption.xml'))) throw new Error($t("questo e-book è protetto (DRM) e non si può aprire"));
  const opf = new DOMParser().parseFromString(await read(opfPath), 'application/xml');
  const man = new Map<string, { href: string; type: string }>();
  opf.querySelectorAll('manifest > item').forEach((it) => man.set(it.getAttribute('id')!, { href: join(opfPath, it.getAttribute('href')!), type: it.getAttribute('media-type') ?? '' }));
  const spine = Array.from(opf.querySelectorAll('spine > itemref')).filter((r) => r.getAttribute('linear') !== 'no').map((r) => man.get(r.getAttribute('idref')!)).filter(Boolean) as { href: string; type: string }[];
  const meta = (n: string) => opf.getElementsByTagNameNS('*', n)[0]?.textContent?.trim();
  return {
    title: meta('title') || '', author: meta('creator'), lang: meta('language'),
    async *chapters() {
      for (const it of spine) {
        const text = await read(it.href);
        if (!text) continue;
        yield { doc: parse(text, /xhtml|xml/.test(it.type) || /\.x?html?$/i.test(it.href)), img: async (src) => (await zip.file(join(it.href, src))?.async('blob')) ?? null };
      }
    },
  };
}

async function mobi(file: Blob): Promise<Book> {
  const [{ MOBI }, { unzlibSync }] = await Promise.all([import('foliate-js/mobi.js'), import('fflate')]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const book: any = await new MOBI({ unzlib: unzlibSync }).open(file);
  return {
    title: book.metadata?.title ?? '', lang: typeof book.metadata?.language === 'string' ? book.metadata.language : undefined, author: Array.isArray(book.metadata?.author) ? book.metadata.author.join(', ') : undefined,
    async *chapters() {
      for (const s of book.sections) {
        if (s.linear === 'no') continue;
        const url = await s.load();
        const text = await (await fetch(url)).text();
        yield { doc: parse(text, /^<\?xml|xmlns=/.test(text.slice(0, 500))), img: async (src) => { try { return await (await fetch(src)).blob(); } catch { return null; } } };
      }
    },
  };
}

/** FictionBook (.fb2): XML with sections, titles, emphasis and base64 pictures. */
async function fb2(file: Blob): Promise<Book> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder('ascii').decode(raw.slice(0, 200));
  const enc = /encoding="([^"]+)"/i.exec(head)?.[1] ?? 'utf-8';
  const x = new DOMParser().parseFromString(new TextDecoder(enc).decode(raw), 'application/xml');
  if (x.querySelector('parsererror')) throw new Error($t("file FB2 non valido"));
  const bins = new Map<string, Blob>();
  for (const b of Array.from(x.getElementsByTagName('binary'))) {
    const bytes = Uint8Array.from(atob((b.textContent ?? '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    bins.set(b.getAttribute('id') ?? '', new Blob([bytes], { type: b.getAttribute('content-type') ?? 'image/jpeg' }));
  }
  const html = document.implementation.createHTMLDocument('');
  const conv = (n: Node, depth: number): Node | null => {
    if (n.nodeType === 3) return html.createTextNode(n.textContent ?? '');
    if (n.nodeType !== 1) return null;
    const el = n as Element;
    const tag = el.localName;
    const map: Record<string, string> = { p: 'p', emphasis: 'i', strong: 'b', strikethrough: 's', sup: 'sup', sub: 'sub', code: 'code', epigraph: 'blockquote', cite: 'blockquote', poem: 'div', stanza: 'div', v: 'p', 'text-author': 'p', subtitle: 'h4', 'empty-line': 'br', a: 'span', table: 'table', tr: 'tr', td: 'td', th: 'td' };
    let out: Element;
    if (tag === 'title') out = html.createElement(`h${Math.min(6, depth + 1)}`);
    else if (tag === 'section' || tag === 'body') out = html.createElement('section');
    else if (tag === 'image') { const i = html.createElement('img'); i.setAttribute('src', (el.getAttribute('l:href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? el.getAttribute('xlink:href') ?? '').replace(/^#/, '')); return i; }
    else if (map[tag]) out = html.createElement(map[tag]);
    else out = html.createElement('span');
    for (const c of Array.from(el.childNodes)) { const k = conv(c, tag === 'section' ? depth + 1 : depth); if (k) out.appendChild(k); }
    return out;
  };
  const desc = x.getElementsByTagName('title-info')[0];
  const author = desc?.getElementsByTagName('author')[0];
  const bodies = Array.from(x.getElementsByTagName('body')).filter((b) => b.getAttribute('name') !== 'notes');
  return {
    title: desc?.getElementsByTagName('book-title')[0]?.textContent?.trim() ?? '',
    author: author ? ['first-name', 'last-name'].map((t) => author.getElementsByTagName(t)[0]?.textContent?.trim()).filter(Boolean).join(' ') : undefined,
    async *chapters() {
      for (const b of bodies) {
        // Each top-level section is a chapter (starts on a new page).
        const secs = Array.from(b.children).filter((c) => c.localName === 'section');
        for (const part of secs.length ? secs : [b]) {
          const d = document.implementation.createHTMLDocument('');
          const k = conv(part, 0); if (k) d.body.appendChild(k);
          yield { doc: d, img: async (id) => bins.get(id) ?? null };
        }
      }
    },
  };
}

async function html(file: Blob): Promise<Book> {
  const d = parse(await file.text(), false);
  return { title: d.title, async *chapters() { yield { doc: d, img: async (src) => { try { return /^(data|blob):/.test(src) ? await (await fetch(src)).blob() : null; } catch { return null; } } }; } };
}

// ---------- laying the book out ----------
type Run = { t: string; b?: boolean; i?: boolean; u?: boolean; mono?: boolean };
type Item = { kind: 'p'; runs: Run[]; h?: number; align?: 'center' | 'right' | 'left'; indent?: number; bullet?: string; pre?: boolean } | { kind: 'img'; src: string } | { kind: 'hr' };

const SKIP = new Set(['script', 'style', 'head', 'title', 'noscript', 'template', 'nav']);
const BLOCKS = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'aside', 'main', 'blockquote', 'figure', 'figcaption', 'li', 'ul', 'ol', 'dl', 'dt', 'dd', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'table', 'tr', 'tbody', 'thead', 'center', 'body', 'html', 'address']);

/** Flattens a chapter's HTML into paragraphs, headings, pictures and rules. */
function items(doc: Document): Item[] {
  const out: Item[] = [];
  let cur: Extract<Item, { kind: 'p' }> | null = null;
  const close = () => { if (cur && cur.runs.some((r) => r.t.trim())) { const r = cur.runs; r[0].t = r[0].t.replace(/^\s+/, ''); r[r.length - 1].t = r[r.length - 1].t.replace(/\s+$/, ''); out.push(cur); } cur = null; };
  type St = { b?: boolean; i?: boolean; u?: boolean; mono?: boolean; h?: number; align?: 'center' | 'right' | 'left'; indent: number; pre?: boolean; bullet?: string };
  const walk = (n: Node, st: St) => {
    if (n.nodeType === 3) {
      let t = (n.textContent ?? '').replace(/[­​-‍﻿]/g, '');
      if (!st.pre) t = t.replace(/\s+/g, ' ');
      if (!t || (!st.pre && t === ' ' && !cur)) return;
      if (!cur) { cur = { kind: 'p', runs: [], h: st.h, align: st.align, indent: st.indent, pre: st.pre, bullet: st.bullet }; st.bullet = undefined; }
      if (st.pre) { const lines = t.split('\n'); lines.forEach((l, i) => { if (i) { close(); cur = { kind: 'p', runs: [], indent: st.indent, pre: true }; } cur!.runs.push({ t: l || ' ', mono: true }); }); return; }
      const last = cur.runs[cur.runs.length - 1];
      if (last && last.b === st.b && last.i === st.i && last.u === st.u && last.mono === st.mono) last.t += t; else cur.runs.push({ t, b: st.b, i: st.i, u: st.u, mono: st.mono });
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.localName.toLowerCase();
    if (SKIP.has(tag)) return;
    if (tag === 'br') { if (cur) close(); return; }
    if (tag === 'hr') { close(); out.push({ kind: 'hr' }); return; }
    if (tag === 'img' || tag === 'image') {
      const src = el.getAttribute('src') ?? el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? el.getAttribute('xlink:href');
      if (src) { close(); out.push({ kind: 'img', src }); }
      return;
    }
    const s: St = { ...st };
    const style = (el.getAttribute('style') ?? '').toLowerCase();
    const cls = (el.getAttribute('class') ?? '').toLowerCase();
    if (tag === 'b' || tag === 'strong' || /font-weight:\s*(bold|[6-9]00)/.test(style) || /\bbold\b/.test(cls)) s.b = true;
    if (tag === 'i' || tag === 'em' || tag === 'cite' || tag === 'var' || /font-style:\s*italic/.test(style) || /\bitalic\b/.test(cls)) s.i = true;
    if (tag === 'u' || /underline/.test(style)) s.u = true;
    if (tag === 'code' || tag === 'tt' || tag === 'kbd' || tag === 'samp') s.mono = true;
    const m = /^h([1-6])$/.exec(tag);
    if (m) { s.h = +m[1]; s.b = true; }
    if (tag === 'center' || /text-align:\s*center/.test(style) || /\bcenter/.test(cls)) s.align = 'center';
    else if (/text-align:\s*right/.test(style)) s.align = 'right';
    if (tag === 'blockquote' || tag === 'dd') s.indent = st.indent + 1;
    if (tag === 'pre') s.pre = true;
    const block = BLOCKS.has(tag);
    if (block) close();
    if (tag === 'ul' || tag === 'ol') {
      let k = 0;
      for (const c of Array.from(el.children)) { if (c.localName.toLowerCase() === 'li') { k++; walk(c, { ...s, indent: st.indent + 1, bullet: tag === 'ol' ? `${k}.` : '•' }); close(); } }
      return;
    }
    if (tag === 'tr') {
      // A table row becomes one line with its cells separated.
      const cells = Array.from(el.children).map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (cells.length) out.push({ kind: 'p', runs: [{ t: cells.join('  ·  '), b: el.querySelector('th') !== null }], indent: st.indent });
      return;
    }
    for (const c of Array.from(el.childNodes)) walk(c, s);
    if (block) close();
  };
  walk(doc.body ?? doc.documentElement, { indent: 0 });
  close();
  return out;
}

const MM = 72 / 25.4;
const PW = 148 * MM, PH = 210 * MM, MX = 16 * MM, MT = 18 * MM, MB = 20 * MM;

/** Puts the book on A5 PDF pages. */
type Parsed = { items: Item[]; img: Chapter['img'] };
type Fallback = { data: ArrayBuffer; ranges: [number, number][]; whole?: boolean };
async function layout(book: Book, chapters: Parsed[], fallback: Fallback[], progress: (s: string) => void): Promise<{ bytes: Uint8Array; extraText: string[] }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(book.title || $t("Libro"));
  if (book.author) pdf.setAuthor(book.author);
  pdf.setCreator($t("Note"));
  const fonts = new PdfFonts(pdf);
  const mono = (await fonts.get('typewriter')).font;
  const body = (await fonts.get('serif')).font;
  let page: PDFPage | null = null, y = 0, empty = true;
  const filled = new Set<PDFPage>();
  const newPage = () => { page = pdf.addPage([PW, PH]); y = PH - MT; empty = true; };
  const room = (h: number) => { if (!page || y - h < MB) newPage(); };
  const ink = rgb(0.1, 0.1, 0.12);
  const glyphs = new Map<PDFFont, Set<number>>();
  const setOf = (f: PDFFont) => { let g = glyphs.get(f); if (!g) { try { g = new Set(f.getCharacterSet()); } catch { g = new Set(); } glyphs.set(f, g); } return g; };
  // Alphabets downloaded for this book: embedded only when a character needs them.
  const fb = fallback.map((x) => ({ ...x, font: null as PDFFont | null }));
  const fbFont = async (cp: number) => {
    // A piece that cannot be read is skipped (the next one covering the character is tried).
    for (const x of fb) {
      if (!x.ranges.some(([a, b]) => cp >= a && cp <= b)) continue;
      if (x.font === null) { try { x.font = await pdf.embedFont(new Uint8Array(x.data), { subset: !x.whole }); } catch { x.font = undefined as never; } }
      if (x.font && setOf(x.font).has(cp)) return x.font;
    }
    return null;
  };
  const subst = (ch: string) => (ch === '\u00a0' ? ' ' : /[\u2010-\u2015]/.test(ch) ? '-' : /[\u2018\u2019]/.test(ch) ? "'" : /[\u201c\u201d]/.test(ch) ? '"' : '?');
  /** Splits text into parts, each in a font that has its characters (the book font first, then the alphabets). */
  const parts = async (f: PDFFont, t: string) => {
    const out: { t: string; f: PDFFont }[] = [];
    for (const ch of Array.from(t)) {
      const cp = ch.codePointAt(0)!;
      let use = f, c = ch;
      if (!setOf(f).has(cp)) { const alt = await fbFont(cp); if (alt) use = alt; else c = subst(ch); }
      const last = out[out.length - 1];
      if (last && last.f === use) last.t += c; else out.push({ t: c, f: use });
    }
    return out;
  };
  // Text drawn as pictures (scripts with joined or right-to-left letters), kept for the search, by page.
  const extra = new Map<PDFPage, string[]>();
  // Title page.
  newPage();
  if (book.title) {
    await para({ kind: 'p', runs: [{ t: book.title, b: true }], h: 1, align: 'center' }, PH * 0.35);
    if (book.author) await para({ kind: 'p', runs: [{ t: book.author, i: true }], align: 'center' });
  }

  async function para(it: Extract<Item, { kind: 'p' }>, startY?: number) {
    const size = it.h ? [0, 17, 14.5, 12.5, 11.5, 11, 10.5][it.h] : it.pre ? 8.5 : 10.5;
    const lh = size * (it.h ? 1.3 : 1.45);
    const left = MX + (it.indent ?? 0) * 12, maxW = PW - MX - left;
    if (startY !== undefined) y = startY;
    if (it.h) { room(lh * 3); if (!empty) y -= size * 0.9; }
    if (COMPLEX.test(it.runs.map((r) => r.t).join(''))) { await complexPara(it, size, lh, left, maxW); y -= it.h ? size * 0.6 : size * 0.45; return; }
    type P = { t: string; f: PDFFont; w: number; sp: boolean; u?: boolean; parts: { t: string; f: PDFFont }[] };
    const ps: P[] = [];
    // Words split at spaces; Chinese / Japanese characters can break anywhere.
    const TOK = /(\s+|[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF][\u3001\u3002\uFF0C\uFF0E\uFF1A\uFF1B\uFF01\uFF1F\u300D\u300F]?)/u;
    for (const r of it.runs) {
      const f = r.mono ? mono : (await fonts.get('serif', !!r.b, !!r.i)).font;
      for (const t of it.pre ? [r.t] : r.t.split(TOK)) if (t) {
        const pp = await parts(f, t);
        const text = pp.map((x) => x.t).join('');
        ps.push({ t: text, f, parts: pp, w: pp.reduce((a, x) => a + x.f.widthOfTextAtSize(x.t, size), 0), sp: /^\s+$/.test(t) && !it.pre, u: r.u });
      }
    }
    const lines: P[][] = [[]];
    let w = 0;
    for (const p of ps) {
      const line = lines[lines.length - 1];
      if (!p.sp && w + p.w > maxW && line.some((x) => !x.sp)) { while (line.length && line[line.length - 1].sp) line.pop(); lines.push([p]); w = p.w; continue; }
      if (p.sp && !line.length) continue;
      // A single word longer than the line (a URL…) is cut.
      if (!p.sp && p.w > maxW && p.parts.length === 1) { const f = p.parts[0].f; let s = ''; for (const ch of p.t) { if (f.widthOfTextAtSize(s + ch, size) > maxW) { lines[lines.length - 1].push({ ...p, t: s, parts: [{ t: s, f }], w: f.widthOfTextAtSize(s, size) }); lines.push([]); s = ''; } s += ch; } p.t = s; p.parts = [{ t: s, f }]; p.w = f.widthOfTextAtSize(s, size); }
      lines[lines.length - 1].push(p); w += p.w;
    }
    lines.forEach((line, li) => {
      room(lh);
      y -= lh;
      empty = false; filled.add(page!);
      if (li === 0 && it.bullet) page!.drawText(it.bullet, { x: left - 3 - body.widthOfTextAtSize(it.bullet, size), y, size, font: body, color: ink });
      const used = line.reduce((a, x) => a + x.w, 0), free = maxW - used, spaces = line.filter((x) => x.sp).length;
      const justify = !it.h && !it.align && !it.pre && li < lines.length - 1 && spaces > 0 && free < maxW * 0.35;
      let x = left + (it.align === 'center' ? free / 2 : it.align === 'right' ? free : 0);
      for (const p of line) {
        const pw = p.w + (justify && p.sp ? free / spaces : 0);
        if (!p.sp) { let px = x; for (const q of p.parts) { page!.drawText(q.t, { x: px, y, size, font: q.f, color: ink }); px += q.f.widthOfTextAtSize(q.t, size); } }
        if (p.u) page!.drawLine({ start: { x, y: y - 1.5 }, end: { x: x + pw, y: y - 1.5 }, thickness: 0.5, color: ink });
        x += pw;
      }
    });
    y -= it.h ? size * 0.6 : size * 0.45;
  }

  /**
   * Arabic, Hebrew, Indian scripts, Thai…: letters join, change shape or run right to left, which only the
   * device's own text engine does well. Each line is drawn as a sharp picture with the device's fonts.
   */
  async function complexPara(it: Extract<Item, { kind: 'p' }>, size: number, lh: number, left: number, maxW: number) {
    const text = it.runs.map((r) => r.t).join('').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const rtl = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(text);
    const K = 4; // picture pixels per PDF point: sharp when zoomed
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    const font = `${it.h || it.runs.every((r) => r.b) ? 'bold ' : ''}${size * K}px "Noto Serif", "Noto Naskh Arabic", "Noto Sans", serif`;
    g.font = font;
    // Words (also for scripts without spaces, like Thai) from the browser's own word breaker.
    const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
    const words = Seg ? Array.from(new Seg(undefined, { granularity: 'word' }).segment(text), (x) => x.segment) : text.split(/(\s+)/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const t = cur + w;
      if (g.measureText(t).width / K > maxW && cur.trim()) { lines.push(cur.trim()); cur = w.trimStart(); } else cur = t;
    }
    if (cur.trim()) lines.push(cur.trim());
    for (const line of lines) {
      room(lh);
      y -= lh;
      const w = Math.min(maxW, g.measureText(line).width / K + 2);
      c.width = Math.ceil(w * K); c.height = Math.ceil(lh * K);
      g.font = font; g.fillStyle = '#1a1a1f'; g.textBaseline = 'alphabetic'; g.direction = rtl ? 'rtl' : 'ltr';
      g.textAlign = rtl ? 'right' : 'left';
      g.fillText(line, rtl ? c.width : 0, lh * K * 0.72);
      const png = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      if (!png) continue;
      const im = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()));
      const x = it.align === 'center' ? left + (maxW - w) / 2 : rtl ? left + maxW - w : left;
      page!.drawImage(im, { x, y: y - lh * 0.28, width: w, height: lh });
      empty = false; filled.add(page!);
      (extra.get(page!) ?? extra.set(page!, []).get(page!)!).push(line);
    }
  }

  const embedded = new Map<string, PDFImage | null>();
  async function image(blob: Blob | null, key: string) {
    if (!blob) return;
    let im = embedded.get(key);
    if (im === undefined) {
      im = null;
      try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (/png/.test(blob.type) || (bytes[0] === 0x89 && bytes[1] === 0x50)) im = await pdf.embedPng(bytes);
        else if (/jpe?g/.test(blob.type) || (bytes[0] === 0xff && bytes[1] === 0xd8)) im = await pdf.embedJpg(bytes);
        else {
          // GIF, WebP, SVG…: redrawn as PNG.
          const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode();
          const c = document.createElement('canvas'); c.width = Math.min(1600, img.naturalWidth || 800); c.height = Math.round(c.width * ((img.naturalHeight || 600) / (img.naturalWidth || 800)));
          const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          const png = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
          if (png) im = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()));
        }
      } catch { im = null; }
      embedded.set(key, im);
    }
    if (!im) return;
    const maxW = PW - 2 * MX, maxH = PH - MT - MB;
    let w = Math.min(maxW, im.width * 0.75), h = (w * im.height) / im.width;
    if (h > maxH) { h = maxH; w = (h * im.width) / im.height; }
    if (w < 6 || h < 6) return;
    room(h + 6);
    y -= h + 4;
    page!.drawImage(im, { x: (PW - w) / 2, y, width: w, height: h }); filled.add(page!);
    y -= 6; empty = false;
  }

  let n = 0;
  for (const ch of chapters) {
    progress($t("Impagino il libro… capitolo {0} di {1}", [++n, chapters.length]));
    if (!empty) newPage();
    for (const it of ch.items) {
      if (it.kind === 'p') await para(it);
      else if (it.kind === 'hr') { room(14); y -= 7; page!.drawLine({ start: { x: PW * 0.35, y }, end: { x: PW * 0.65, y }, thickness: 0.6, color: rgb(0.6, 0.6, 0.6) }); y -= 7; }
      else await image(await ch.img(it.src).catch(() => null), it.src);
    }
  }
  if (pdf.getPageCount() <= 1 && n === 0) throw new Error($t("non ho trovato testo nel libro"));
  // Pages left empty (a chapter made only of things that are not shown) are dropped.
  const all = pdf.getPages();
  for (let i = all.length - 1; i >= 0; i--) if (!filled.has(all[i]) && pdf.getPageCount() > 1) pdf.removePage(i);
  const kept = pdf.getPages();
  return { bytes: await pdf.save(), extraText: kept.map((pg) => (extra.get(pg) ?? []).join('\n')) };
}

/** Opens an e-book / web page file and makes the note (pages of the book, ready to annotate). */
export async function ebookNote(file: File, progress: (s: string) => void): Promise<Note> {
  const name = file.name.toLowerCase();
  progress($t("Apro il libro…"));
  let book: Book;
  if (name.endsWith('.epub')) book = await epub(file);
  else if (/\.(mobi|azw3?|prc)$/.test(name)) {
    try { book = await mobi(file); } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      throw new Error(/encrypt|drm/i.test(m) ? $t("questo e-book è protetto (DRM) e non si può aprire") : $t("non riesco a leggere questo file Kindle: ") + m);
    }
  } else if (name.endsWith('.fb2')) book = await fb2(file);
  else book = await html(file);
  // Read the whole book first: its characters tell which alphabets are needed.
  const chapters: Parsed[] = [];
  for await (const ch of book.chapters()) chapters.push({ items: items(ch.doc), img: ch.img });
  const text = (book.title ?? '') + (book.author ?? '') + chapters.flatMap((c) => c.items.map((i) => (i.kind === 'p' ? i.runs.map((r) => r.t).join('') : ''))).join('');
  const { packsFor, missing, ensure } = await import('./fontpacks');
  const packs = packsFor(text, book.lang);
  let fallback: Fallback[] = [];
  if (packs.length) {
    const m = await missing(packs, text).catch(() => ({ files: 1, bytes: 0 }));
    let ok = true;
    if (m.files) {
      const { confirmAsk } = await import('./dialogs');
      const kb = Math.max(50, Math.round(m.bytes / 1024));
      ok = await confirmAsk($t("Questo libro usa: {0}. Scarico i caratteri che servono (circa {1}, una volta sola, poi restano sul dispositivo)?", [packs.map((p) => p.label.split(' (')[0]).join(', '), kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB']), { ok: $t("Scarica") });
    }
    if (ok) {
      try { fallback = await ensure(packs, text, progress); } catch (e) {
        const { notify } = await import('./dialogs');
        await notify($t("Non riesco a scaricare i caratteri (") + (e instanceof Error ? e.message : String(e)) + $t("). Il libro si apre lo stesso, ma alcune lettere saranno sostituite da “?”."));
      }
    }
  }
  const { bytes, extraText } = await layout(book, chapters, fallback, progress);
  const { pdfNote } = await import('./importers');
  const note = await pdfNote(new Blob([bytes], { type: 'application/pdf' }), (book.title || file.name.replace(/\.[^.]+$/, '')) + '.pdf', progress);
  // Lines drawn as pictures are still found by the search.
  const blk = note.blocks[0];
  if (blk?.type === 'ink') blk.pages.forEach((p, i) => { if (extraText[i]) p.text = ((p.text ?? '') + '\n' + extraText[i]).trim(); });
  return note;
}
