// Export a note as a Word document (.docx) or plain text.
import { AlignmentType, Document, ExternalHyperlink, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { noteText, normInk, type InkBlock, type Note } from './db';
import { pagePng } from './exporter';

export function noteTxt(n: Note) {
  return [n.title, '', noteText(n)].join('\n').trim() + '\n';
}

export async function noteDocx(n: Note): Promise<Blob> {
  const children: (Paragraph | Table)[] = [];
  if (n.title) children.push(new Paragraph({ text: n.title, heading: HeadingLevel.HEADING_1 }));
  for (const b of n.blocks) {
    if (b.type === 'text') b.text.split('\n').forEach((t) => children.push(new Paragraph({ children: [new TextRun(t)] })));
    else if (b.type === 'checklist') b.items.forEach((i) => children.push(new Paragraph({ children: [new TextRun(`${i.done ? '☑' : '☐'} ${i.text}`)] })));
    else if (b.type === 'code') b.code.split('\n').forEach((t) => children.push(new Paragraph({ children: [new TextRun({ text: t || ' ', font: 'Consolas', size: 19 })] })));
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
  return Packer.toBlob(new Document({ creator: 'Note', title: n.title || 'Nota', sections: [{ children }] }));
}
