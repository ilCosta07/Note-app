// 1.9.08: text boxes on the page: a page object of type `sticky` with `plain` (no paper, no shadow), so older versions
// of the app show them too. Sizes are in page units: the text grows with the zoom, like the handwriting.
import type { PageItem } from './db';
import { fontCss } from './textfmt';

export const isTextBox = (it?: PageItem | null): boolean => !!it && it.type === 'sticky' && !!it.plain;
export const BOX_SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80];
/** Space of the coloured background around the text, in page units. */
export const FILL_PAD = 6;
export const lineK = (it: PageItem) => (it.font === 'hand' ? 1.05 : 1.3);

export type BoxStyle = Pick<PageItem, 'font' | 'fs' | 'fw' | 'tc' | 'ital' | 'al' | 'fill'>;
export const styleOf = ({ font, fs, fw, tc, ital, al, fill }: PageItem): BoxStyle => ({ font, fs, fw, tc, ital, al, fill });
/** The look of the last box written is the look of the next one. */
export const lastStyle = (scale: number): BoxStyle => {
  // The first time: easy to read at the zoom in use (on a phone 18 units are 8 pixels).
  const first = { font: 'system', fs: BOX_SIZES.find((s) => s >= 18 && s * scale >= 14) ?? 40 };
  try { return { ...first, ...JSON.parse(localStorage.getItem('textBoxStyle') || '{}') }; } catch { return first; }
};
export const rememberStyle = (s: BoxStyle) => { try { localStorage.setItem('textBoxStyle', JSON.stringify(s)); } catch { /* ignore */ } };

/** Asks for a new text box: the next tap on a page chooses where (see TextBoxPlacer). */
export const startTextBox = () => { dispatchEvent(new Event('textbox-arm')); };

/** Lines of a text in a width: at the spaces, and inside a word only when the word alone is too long (as on screen). */
export function wrapLines(text: string, width: number, measure: (t: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const w of para.split(/(\s+)/)) {
      if (!w) continue;
      if (!cur || /^\s/.test(w) || measure(cur + w) <= width) cur += w;
      else { out.push(cur.trimEnd()); cur = w; }
      while (!/^\s*$/.test(cur) && measure(cur.trimEnd()) > width) {
        const chars = Array.from(cur);
        let n = chars.length - 1;
        while (n > 1 && measure(chars.slice(0, n).join('')) > width) n--;
        if (n < 1) break;
        out.push(chars.slice(0, n).join('')); cur = chars.slice(n).join('');
      }
    }
    out.push(cur.trimEnd());
  }
  return out;
}

/** Draws a text box on a canvas whose origin is the box's corner (page as image, preview of the note). */
export async function drawTextBox(ctx: CanvasRenderingContext2D, it: PageItem, auto: string) {
  const fs = it.fs ?? 13, lh = fs * lineK(it);
  const font = `${it.ital ? 'italic ' : ''}${it.fw ?? 400} ${fs}px ${fontCss(it.font)}`;
  try { await document.fonts.load(font); } catch { /* the system font is used */ }
  ctx.font = font; ctx.textBaseline = 'alphabetic';
  if (it.fill) { ctx.fillStyle = it.fill; ctx.fillRect(-FILL_PAD, -FILL_PAD, it.w + 2 * FILL_PAD, it.h + 2 * FILL_PAD); }
  ctx.fillStyle = it.tc ?? (it.fill ? '#222222' : auto);
  ctx.textAlign = it.al ?? 'left';
  const x = it.al === 'center' ? it.w / 2 : it.al === 'right' ? it.w : 0;
  const m = ctx.measureText('Hg'), asc = m.fontBoundingBoxAscent ?? fs * 0.93, desc = m.fontBoundingBoxDescent ?? fs * 0.25;
  wrapLines(it.text ?? '', it.w + 0.5, (t) => ctx.measureText(t).width)
    .forEach((l, i) => ctx.fillText(l, x, i * lh + (lh - asc - desc) / 2 + asc));
  ctx.textAlign = 'left';
}
