// Formatted text (the sanitised HTML of a text block) as plain data: paragraphs made of runs.
// Every exporter (PDF, Word, HTML, Markdown) reads this, so formatting is kept the same everywhere.
import type { TextBlock } from './db';
import { escapeHtml, sanitizeHtml } from './textfmt';

export interface Run { text: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; bg?: string }
export interface Para { runs: Run[]; align?: 'left' | 'center' | 'right' | 'justify'; list?: 'ul' | 'ol'; n?: number; /** A title (1-3) */ h?: number }

/** CSS colour (rgb(), #abc, names the browser knows) to #rrggbb, or undefined. */
export function cssHex(c?: string | null): string | undefined {
  if (!c) return undefined;
  c = c.trim();
  if (!c || c === 'transparent' || c === 'inherit' || c === 'initial') return undefined;
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) return '#' + m[1].split('').map((x) => x + x).join('').toLowerCase();
  m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) return '#' + m[1].toLowerCase();
  m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i.exec(c);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return undefined;
    return '#' + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, '0')).join('');
  }
  try {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.fillStyle = '#000001'; ctx.fillStyle = c;
    const v = String(ctx.fillStyle);
    return v === '#000001' ? undefined : cssHex(v);
  } catch { return undefined; }
}

const BLOCK = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3']);

/** Splits a text block into paragraphs with styled runs. Plain-text blocks give one unstyled run per line. */
export function richParas(b: Pick<TextBlock, 'text' | 'html'>): Para[] {
  if (!b.html) return b.text.split('\n').map((t) => ({ runs: t ? [{ text: t }] : [] }));
  const doc = new DOMParser().parseFromString(`<div>${sanitizeHtml(b.html)}</div>`, 'text/html');
  const out: Para[] = [];
  let cur: Para | null = null;
  const open = (align?: Para['align'], list?: Para['list'], n?: number) => { cur = { runs: [], align, list, n }; out.push(cur); return cur; };
  const close = () => { cur = null; };
  type Ctx = Omit<Run, 'text'> & { align?: Para['align'] };
  const styleOf = (el: HTMLElement, c: Ctx): Ctx => {
    const n: Ctx = { ...c };
    const t = el.tagName, st = el.style;
    if (t === 'B' || t === 'STRONG' || /^H[1-3]$/.test(t) || st.fontWeight === 'bold' || +st.fontWeight >= 600) n.b = true;
    if (st.fontWeight === 'normal' || (st.fontWeight && +st.fontWeight < 600)) n.b = false;
    if (t === 'I' || t === 'EM' || st.fontStyle === 'italic') n.i = true;
    if (st.fontStyle === 'normal') n.i = false;
    const deco = `${st.textDecoration} ${st.textDecorationLine}`;
    if (t === 'U' || /underline/.test(deco)) n.u = true;
    if (t === 'S' || t === 'STRIKE' || /line-through/.test(deco)) n.s = true;
    const col = cssHex(st.color) ?? (t === 'FONT' ? cssHex(el.getAttribute('color')) : undefined);
    if (st.color || el.getAttribute('color')) n.color = col;
    if (st.backgroundColor) n.bg = cssHex(st.backgroundColor);
    if (t === 'MARK' && !n.bg) n.bg = '#fff59d';
    const a = st.textAlign as Para['align'] | 'start' | 'end' | '';
    if (a) n.align = a === 'start' ? 'left' : a === 'end' ? 'right' : (a as Para['align']);
    return n;
  };
  const walk = (node: Node, c: Ctx, list?: { kind: 'ul' | 'ol'; n: number }) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').replace(/ /g, ' ');
      if (!text) return;
      const p = cur ?? open(c.align);
      const { align: _a, ...rs } = c;
      const last = p.runs[p.runs.length - 1];
      const same = last && (['b', 'i', 'u', 's', 'color', 'bg'] as const).every((k) => last[k] === rs[k]);
      if (same) last.text += text; else p.runs.push({ text, ...rs });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    if (el.tagName === 'BR') { if (!cur) open(c.align); close(); return; }
    const nc = styleOf(el, c);
    if (el.tagName === 'UL' || el.tagName === 'OL') {
      close();
      const l = { kind: el.tagName === 'UL' ? 'ul' as const : 'ol' as const, n: 0 };
      for (const ch of Array.from(el.childNodes)) walk(ch, nc, l);
      close();
      return;
    }
    if (el.tagName === 'LI') {
      close();
      if (list) list.n++;
      open(nc.align, list?.kind ?? 'ul', list?.n);
      for (const ch of Array.from(el.childNodes)) walk(ch, nc);
      close();
      return;
    }
    if (BLOCK.has(el.tagName)) {
      close();
      if (nc.align && !c.align) open(nc.align);
      for (const ch of Array.from(el.childNodes)) walk(ch, nc, list);
      if (!el.childNodes.length) open(nc.align);
      if (/^H[1-3]$/.test(el.tagName)) { const p = out[out.length - 1] as Para | undefined; if (p && !p.list) p.h = +el.tagName[1]; }
      close();
      return;
    }
    for (const ch of Array.from(el.childNodes)) walk(ch, nc, list);
  };
  for (const ch of Array.from(doc.body.firstElementChild!.childNodes)) walk(ch, {});
  // A trailing empty paragraph from the editor's last <br> is not content.
  while (out.length && !out[out.length - 1].runs.length) out.pop();
  for (const p of out) if (!p.align || p.align === 'left') delete p.align;
  return out;
}

/** HTML of a text block, for the HTML export (already sanitised, or the escaped plain text). */
export function blockHtml(b: TextBlock) { return b.html != null ? sanitizeHtml(b.html) : escapeHtml(b.text); }

/** Markdown of one paragraph (bold, italic, strike; colours have no Markdown form and become <mark> for highlights). */
export function paraMd(p: Para) {
  const body = p.runs.map((r) => {
    let t = r.text.replace(/([*_`~\\[\]])/g, '\\$1');
    const lead = /^\s*/.exec(t)![0], tail = /\s*$/.exec(t)![0];
    t = t.trim();
    if (!t) return r.text;
    if (r.s) t = `~~${t}~~`;
    if (r.i) t = `*${t}*`;
    if (r.b && !p.h) t = `**${t}**`;
    if (r.u) t = `<u>${t}</u>`;
    if (r.bg) t = `<mark>${t}</mark>`;
    return lead + t + tail;
  }).join('');
  const prefix = p.h ? '#'.repeat(p.h + 1) + ' ' : p.list === 'ul' ? '- ' : p.list === 'ol' ? `${p.n ?? 1}. ` : '';
  return prefix + body;
}
