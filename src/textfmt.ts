// Fonts and default text style for typed text (text notes and text blocks).
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-700.css';
import '@fontsource/lora/latin-400-italic.css';
import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import '@fontsource/atkinson-hyperlegible/latin-400-italic.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-400-italic.css';
import '@fontsource/caveat/latin-400.css';
import '@fontsource/caveat/latin-700.css';
import '@fontsource/playfair-display/latin-400.css';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/playfair-display/latin-400-italic.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-700.css';
import '@fontsource/courier-prime/latin-400-italic.css';
import { $t } from './i18n';

export const FONTS: { id: string; label: string; css: string }[] = [
  { id: 'system', label: $t("Standard"), css: "'Figtree', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { id: 'readable', label: $t("Molto leggibile"), css: "'Atkinson Hyperlegible', system-ui, sans-serif" },
  { id: 'rounded', label: $t("Arrotondato"), css: "'Nunito', system-ui, sans-serif" },
  { id: 'serif', label: $t("Libro"), css: "'Lora', Georgia, serif" },
  { id: 'elegant', label: $t("Elegante"), css: "'Playfair Display', Georgia, serif" },
  { id: 'hand', label: $t("Scritto a mano"), css: "'Caveat', cursive" },
  { id: 'typewriter', label: $t("Macchina da scrivere"), css: "'Courier Prime', 'Courier New', monospace" },
];
export const fontCss = (id?: string) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).css;
export const SIZES = [12, 14, 16, 18, 20, 24, 28, 32];

export interface TextDefaults { font: string; size: number }
export const getTextDefaults = (): TextDefaults => { try { return { font: 'system', size: 16, ...JSON.parse(localStorage.getItem('textDefaults') || '{}') }; } catch { return { font: 'system', size: 16 }; } };
export const setTextDefaults = (d: TextDefaults) => { try { localStorage.setItem('textDefaults', JSON.stringify(d)); } catch { /* ignore */ } dispatchEvent(new Event('text-defaults')); };

const OK_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DIV', 'P', 'BR', 'SPAN', 'FONT', 'UL', 'OL', 'LI', 'MARK', 'H1', 'H2', 'H3']);
const OK_STYLE = /^(color|background-color|text-align|font-weight|font-style|text-decoration(-line)?)$/;
/** Keep only simple formatting (bold, italic, colours, alignment, lists): nothing that runs or loads. */
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'TITLE', 'META', 'LINK']);
export function sanitizeHtml(html: string) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (DROP_TAGS.has(c.tagName)) { c.remove(); continue; }
      walk(c);
      if (!OK_TAGS.has(c.tagName)) { c.replaceWith(...Array.from(c.childNodes)); continue; }
      for (const a of Array.from(c.attributes)) {
        if (a.name === 'style') {
          const keep = (c as HTMLElement).style.cssText.split(';').map((x) => x.trim()).filter((x) => OK_STYLE.test(x.split(':')[0]?.trim() ?? '') && !/url\(/i.test(x));
          if (keep.length) c.setAttribute('style', keep.join('; ')); else c.removeAttribute('style');
        } else if (!(a.name === 'color' && c.tagName === 'FONT')) c.removeAttribute(a.name);
      }
    }
  };
  const root = doc.body.firstElementChild!;
  walk(root);
  return root.innerHTML;
}
export const escapeHtml = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/\n/g, '<br>');
