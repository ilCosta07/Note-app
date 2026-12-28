// 1.9.09: post-its, pictures, stickers, planes, tables and text boxes in the small previews (home, page list): before,
// only the writing was there and a page made of post-its or pictures looked empty.
import type { PageItem } from './db';
import { drawTextBox, isTextBox, wrapLines } from './textbox';
import { fontCss } from './textfmt';
import { stickerSrc } from './stickers';

const picture = (src: string) => new Promise<HTMLImageElement | null>((res) => {
  const im = new Image();
  im.onload = () => res(im); im.onerror = () => res(null);
  im.src = src;
});

/** Draws the objects of a page on a canvas already scaled to page units. */
export async function drawItemsSmall(ctx: CanvasRenderingContext2D, items: PageItem[], auto: string): Promise<void> {
  for (const it of items) {
    // Loaded first: nothing is awaited while the canvas is moved and turned.
    let img: CanvasImageSource | null = null, iw = 1, ih = 1, done = () => {};
    try {
      if (it.type === 'image' && it.file) {
        const { getFile } = await import('./files');
        const b = await getFile(it.file);
        if (b) { const bmp = await createImageBitmap(b); img = bmp; iw = bmp.width; ih = bmp.height; done = () => bmp.close(); }
      } else {
        const src = it.type === 'sticker' ? stickerSrc(it.sticker) : it.type === 'plane' && it.plane ? (await import('./plane')).planeDataUrl(it) : '';
        const im = src ? await picture(src) : null;
        if (im) { img = im; iw = im.naturalWidth || it.w; ih = im.naturalHeight || it.h; }
      }
    } catch { /* a missing picture is skipped */ }
    if (it.type === 'mark' || it.type === 'link' || (!img && it.type !== 'sticky' && it.type !== 'table')) continue;
    ctx.save();
    ctx.translate(it.x + it.w / 2, it.y + it.h / 2); ctx.rotate(((it.rot ?? 0) * Math.PI) / 180); ctx.translate(-it.w / 2, -it.h / 2);
    if (isTextBox(it)) await drawTextBox(ctx, it, auto);
    else if (img) { const k = Math.min(it.w / iw, it.h / ih); ctx.drawImage(img, (it.w - iw * k) / 2, (it.h - ih * k) / 2, iw * k, ih * k); }
    else if (it.type === 'sticky') {
      const fs = it.fs ?? 13, pad = fs * 0.6;
      ctx.fillStyle = it.color ?? '#fff3a3'; ctx.fillRect(0, 0, it.w, it.h);
      ctx.beginPath(); ctx.rect(0, 0, it.w, it.h); ctx.clip();
      ctx.fillStyle = '#222222'; ctx.font = `${it.fw ?? 400} ${fs}px ${fontCss(it.font)}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      wrapLines(it.text ?? '', it.w - 2 * pad, (t) => ctx.measureText(t).width).forEach((l, i) => ctx.fillText(l, pad, pad + fs + i * fs * 1.3));
    } else if (it.rows?.length) {
      const n = Math.max(...it.rows.map((r) => r.length)), cw = it.w / n, rh = it.h / it.rows.length;
      ctx.strokeStyle = 'rgb(128 128 128 / 0.7)'; ctx.lineWidth = 1; ctx.fillStyle = auto; ctx.font = `400 14px ${fontCss()}`; ctx.textAlign = 'left';
      it.rows.forEach((r, i) => r.forEach((c, j) => { ctx.strokeRect(j * cw, i * rh, cw, rh); ctx.fillText(c.slice(0, Math.ceil(cw / 7)), j * cw + 5, i * rh + Math.min(rh - 4, 18)); }));
    }
    ctx.restore();
    done();
  }
}
