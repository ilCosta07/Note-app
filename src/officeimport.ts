// Word (.docx) and PowerPoint (.pptx) files become handwriting pages to write on: each page / slide is
// drawn as it looks in the original (fonts, colours, pictures) and its text is kept for searching.
import { addFile } from './files';
import { newInkBlock, newNote, uid, type InkPage, type Note } from './db';
import { $t } from './i18n';

async function snap(el: HTMLElement, width: number) {
  const { toCanvas } = await import('html-to-image');
  return toCanvas(el, { width, pixelRatio: 2, skipFonts: false, backgroundColor: '#ffffff', cacheBust: false });
}
async function pageFrom(canvas: HTMLCanvasElement, text: string, wUnits: number): Promise<InkPage> {
  const png = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/png'));
  const hash = await addFile(png, 'image/png');
  const h = (wUnits * canvas.height) / canvas.width;
  return { id: uid(), strokes: [], w: wUnits, h, text: text.slice(0, 20000), items: [{ id: uid(), type: 'image', file: hash, x: 0, y: 0, w: wUnits, h }] };
}
function stage() {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:auto;background:#fff;color:#000;';
  document.body.appendChild(host);
  return host;
}

export async function importOffice(file: File, progress: (s: string) => void): Promise<Note> {
  const isPptx = /\.pptx$/i.test(file.name);
  const buf = await file.arrayBuffer();
  const host = stage();
  const pages: InkPage[] = [];
  try {
    if (!isPptx) {
      const { renderAsync } = await import('docx-preview');
      await renderAsync(buf, host, undefined, { inWrapper: false, ignoreLastRenderedPageBreak: false, breakPages: true, experimental: true });
      await new Promise((r) => setTimeout(r, 300));
      const sections = Array.from(host.querySelectorAll<HTMLElement>('section.docx'));
      for (let i = 0; i < sections.length; i++) {
        progress($t("Pagina {0} di {1}…", [i + 1, sections.length]));
        pages.push(await pageFrom(await snap(sections[i], sections[i].offsetWidth || 794), sections[i].innerText, 800));
      }
    } else {
      const { init } = await import('pptx-preview');
      const W = 960, H = 540;
      const viewer = init(host, { width: W, height: H, mode: 'list' } as never);
      await viewer.preview(buf);
      await new Promise((r) => setTimeout(r, 500));
      // Each slide is in its own wrapper; the list container scrolls, so let it show everything.
      host.querySelectorAll<HTMLElement>('.pptx-preview-wrapper').forEach((w) => { w.style.height = 'auto'; w.style.overflow = 'visible'; });
      const top = Array.from(host.querySelectorAll<HTMLElement>('[class^="pptx-preview-slide-wrapper"], [class*=" pptx-preview-slide-wrapper"]'))
        .filter((el, _i, all) => !all.some((o) => o !== el && o.contains(el)));
      for (let i = 0; i < top.length; i++) {
        progress($t("Diapositiva {0} di {1}…", [i + 1, top.length]));
        pages.push(await pageFrom(await snap(top[i], W), top[i].innerText, 1131));
      }
    }
  } finally { host.remove(); }
  if (!pages.length) throw new Error($t("nessuna pagina trovata nel file"));
  const block = newInkBlock({ kind: 'blank', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, 'custom', false, { w: Math.round((pages[0].w! * 210) / 800), h: Math.round((pages[0].h! * 210) / 800) });
  block.pages = pages;
  return { ...newNote(), title: file.name.replace(/\.(docx|pptx)$/i, ''), blocks: [block] };
}
