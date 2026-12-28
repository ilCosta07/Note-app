// Export a note as a Word document (.docx) or plain text.
import { isTextBox } from './textbox';
import { readingOrder } from './between';
import { AlignmentType, LevelFormat, ShadingType, Document, ExternalHyperlink, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { mindLines, noteText, normInk, type InkBlock, type Note, type TextBlock } from './db';
import { pagePng } from './exporter';
import { richParas } from './richmodel';
import { getTextDefaults } from './textfmt';
import { $t, currentLang } from './i18n';

/** Fonts every Windows / Office install has, closest to each app font. */
export const OFFICE_FONT: Record<string, string> = { system: 'Calibri', readable: 'Verdana', rounded: 'Trebuchet MS', serif: 'Georgia', elegant: 'Palatino Linotype', hand: 'Segoe Print', typewriter: 'Courier New' };
const ALIGN = { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED, left: AlignmentType.LEFT } as const;

function richDocx(b: TextBlock): Paragraph[] {
  const d = getTextDefaults();
  const font = OFFICE_FONT[b.font ?? d.font] ?? 'Calibri';
  const size = Math.round((b.size ?? d.size) * 1.5); // px → half points
  return richParas(b).map((p) => new Paragraph({
    alignment: p.align ? ALIGN[p.align] : undefined,
    ...(p.h ? { heading: p.h === 1 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3 } : {}),
    ...(p.list === 'ul' ? { bullet: { level: 0 } } : p.list === 'ol' ? { numbering: { reference: 'num', level: 0 } } : {}),
    children: p.runs.map((r) => new TextRun({
      text: r.text, font, size, bold: r.b, italics: r.i, strike: r.s,
      underline: r.u ? {} : undefined,
      color: r.color?.slice(1),
      shading: r.bg ? { type: ShadingType.CLEAR, color: 'auto', fill: r.bg.slice(1) } : undefined,
    })),
  }));
}

export function noteTxt(n: Note) {
  return [n.title, '', noteText({ ...n, blocks: readingOrder(n.blocks).map((x) => x.b) })].join('\n').trim() + '\n';
}

export async function noteDocx(n: Note): Promise<Blob> {
  const children: (Paragraph | Table)[] = [];
  if (n.title) children.push(new Paragraph({ text: n.title, heading: HeadingLevel.HEADING_1 }));
  for (const { b, from } of readingOrder(n.blocks)) {
    if (b.type === 'text') children.push(...richDocx(b));
    else if (b.type === 'checklist') b.items.forEach((i) => children.push(new Paragraph({ children: [new TextRun(`${i.done ? '☑' : '☐'} ${i.text}`)] })));
    else if (b.type === 'code') b.code.split('\n').forEach((t) => children.push(new Paragraph({ children: [new TextRun({ text: t || ' ', font: 'Consolas', size: 19 })] })));
    else if (b.type === 'mind') mindLines(b).forEach((l) => children.push(new Paragraph({ indent: { left: l.depth * 400 }, children: [new TextRun({ text: (l.depth ? '• ' : '') + l.text, bold: l.depth === 0 })] })));
    else if (b.type === 'table') children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: b.rows.map((r, ri) => new TableRow({ children: r.map((c) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: c, bold: ri === 0 && !!b.header })] })] })) })),
    }));
    else if (b.type === 'link' || b.type === 'web') {
      const url = b.type === 'web' ? b.url : b.url;
      const label = b.type === 'web' ? b.title : b.label;
      children.push(new Paragraph({ children: url ? [new ExternalHyperlink({ link: url, children: [new TextRun({ text: label, style: 'Hyperlink' })] })] : [new TextRun(label)] }));
    } else if (b.type === 'ink') {
      // Handwritten pages go in as pictures, one per page.
      const blk = normInk(b as InkBlock);
      for (let i = 0; i < blk.pages.length; i++) {
        const png = await pagePng(blk, i, 1400);
        const img = new Image(); img.src = URL.createObjectURL(png); await img.decode().catch(() => {});
        const w = 600, h = img.naturalWidth ? Math.round((w * img.naturalHeight) / img.naturalWidth) : 850;
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'png', data: new Uint8Array(await png.arrayBuffer()), transformation: { width: w, height: h } })] }));
      }
    }
  }
  return Packer.toBlob(new Document({
    creator: 'Note', title: n.title || $t("Nota"), sections: [{ children }],
    numbering: { config: [{ reference: 'num', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
  }));
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const blobUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });

/** A single self-contained web page: formatted text as in the app, handwritten pages as pictures inside it. */
export async function noteHtml(n: Note): Promise<string> {
  const { fontCss } = await import('./textfmt');
  const { blockHtml } = await import('./richmodel');
  const d = getTextDefaults();
  const out: string[] = [];
  for (const { b, from } of readingOrder(n.blocks)) {
    if (b.type === 'text') out.push(`<div class="t" style="font-family:${esc(fontCss(b.font ?? d.font))};font-size:${b.size ?? d.size}px">${blockHtml(b)}</div>`);
    else if (b.type === 'checklist') out.push(`<ul class="check">${b.items.map((i) => `<li${i.done ? ' class="done"' : ''}>${i.done ? '☑' : '☐'} ${esc(i.text)}</li>`).join('')}</ul>`);
    else if (b.type === 'code') out.push(`<pre><code>${esc(b.code)}</code></pre>`);
    else if (b.type === 'mind') out.push(mindLines(b).map((l) => `<p style="margin-left:${l.depth * 1.5}em">${l.depth ? '• ' : '<b>'}${esc(l.text)}${l.depth ? '' : '</b>'}</p>`).join(''));
    else if (b.type === 'table') out.push(`<table>${b.rows.map((r, ri) => `<tr>${r.map((c) => (ri === 0 && b.header ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</table>`);
    else if (b.type === 'link') out.push(`<p><a href="${esc(b.url ?? "")}">${esc(b.label || b.url || "")}</a></p>`);
    else if (b.type === 'web') out.push(`<p>${esc($t("Pagina web:"))} <a href="${esc(b.url)}">${esc(b.title)}</a></p>`);
    else if (b.type === 'ink') {
      const blk = normInk(b as InkBlock);
      for (let i = 0; i < blk.pages.length; i++) out.push(`<img class="page" alt="${esc($t("Pagina {0}", [from + i + 1]))}" src="${await blobUrl(await pagePng(blk, i, 1400))}">`);
    }
  }
  return `<!doctype html><html lang="${currentLang()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(n.title || $t('Nota'))}</title>
<style>body{max-width:820px;margin:32px auto;padding:0 18px;font:16px/1.5 system-ui,sans-serif;color:#1d1d1f}h1{font-size:28px}.t{margin:0 0 14px}
table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #ccc;padding:5px 9px}th{background:#f1f1f3}pre{background:#f4f4f6;padding:12px;border-radius:8px;overflow:auto}
ul.check{list-style:none;padding:0}li.done{text-decoration:line-through;color:#888}img.page{width:100%;margin:10px 0;border:1px solid #ddd;border-radius:6px}</style></head>
<body>${n.title ? `<h1>${esc(n.title)}</h1>` : ''}\n${out.join('\n')}\n</body></html>`;
}

/** Markdown: bold, italic, strike, lists, tables, code and links; underline and highlight as small HTML tags. */
export async function noteMd(n: Note): Promise<string> {
  const { paraMd } = await import('./richmodel');
  const out: string[] = [];
  if (n.title) out.push(`# ${n.title}`);
  for (const { b, from } of readingOrder(n.blocks)) {
    if (b.type === 'text') {
      // List items stay on consecutive lines; other paragraphs need a blank line between them in Markdown.
      const ps = richParas(b);
      out.push(ps.map((p, i) => (i && !(p.list && ps[i - 1].list) ? '\n' : '') + paraMd(p)).join('\n'));
    }
    else if (b.type === 'checklist') out.push(b.items.map((i) => `- [${i.done ? 'x' : ' '}] ${i.text}`).join('\n'));
    else if (b.type === 'code') out.push('```' + (b.lang ?? '') + '\n' + b.code + '\n```');
    else if (b.type === 'mind') out.push(mindLines(b).map((l) => (l.depth ? '  '.repeat(l.depth - 1) + '- ' + l.text : '**' + l.text + '**')).join('\n'));
    else if (b.type === 'table' && b.rows.length) {
      const cols = Math.max(...b.rows.map((r) => r.length));
      const row = (r: string[]) => '| ' + Array.from({ length: cols }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|')).join(' | ') + ' |';
      const head = b.header ? b.rows[0] : Array(cols).fill('');
      out.push([row(head), '|' + ' --- |'.repeat(cols), ...(b.header ? b.rows.slice(1) : b.rows).map(row)].join('\n'));
    } else if (b.type === 'link') out.push(b.url ? `[${b.label || b.url}](${b.url})` : `**${b.label || $t("Collegamento a una nota")}**`);
    else if (b.type === 'web') out.push(`[${b.title}](${b.url})`);
    else if (b.type === 'ink') {
      out.push($t("*({0} {0|pagina scritta|pagine scritte} a mano: {0|esportala|esportale} in PDF per {0|vederla|vederle})*", [normInk(b as InkBlock).pages.length]));
      // The text boxes of those pages, as text.
      for (const p of normInk(b as InkBlock).pages) for (const it of p.items ?? []) if (isTextBox(it) && it.text?.trim()) out.push(it.text.trim());
    }
  }
  return out.join('\n\n') + '\n';
}
