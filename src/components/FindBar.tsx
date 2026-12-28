// "Cerca nella nota" (like Ctrl+F): finds a word in the typed text, in imported PDF pages and in the handwriting
// (as read by the handwriting recogniser, kept in page.hw line by line) and goes to each place in turn.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { normInk, type InkBlock, type Note } from '../db';
import { strokeBox } from '../ink';
import { pageSize } from '../paper';
import { groupLines, pdfWords } from '../textrec';
import { scrollerOf } from '../scroll';
import { $t } from '../i18n';
import { TextIn } from './TextField';
import { useBackClose } from '../backkey';

type Box = { x0: number; y0: number; x1: number; y1: number };
type Hit =
  | { kind: 'ink'; block: string; page: number; box: Box; unitsW: number; what: 'pdf' | 'hw' }
  | { kind: 'text'; el: Element; start: number; end: number; node: Text }
  | { kind: 'field'; el: HTMLInputElement | HTMLTextAreaElement; start: number; end: number };

/** Lower case, without accents: "Perché" is found by "perche". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

type Stroke = InkBlock['pages'][number]['strokes'][number];
const boxOfStrokes = (ss: Stroke[]): Box => { const bs = ss.map(strokeBox); return { x0: Math.min(...bs.map((x) => x[0])), y0: Math.min(...bs.map((x) => x[1])), x1: Math.max(...bs.map((x) => x[2])), y1: Math.max(...bs.map((x) => x[3])) }; };

/**
 * Where the characters [a, b) of a recognised line are written. The line is cut into words at its widest
 * gaps between strokes (as many cuts as there are spaces in the text): a whole word is boxed exactly
 * around its own strokes, part of a word by the position of the letters inside it; the box is only
 * as tall as the strokes it covers. Before 1.9.04 the place was guessed along the whole line, as tall
 * as the line, and the box often covered the next word.
 */
export function wordBox(line: Stroke[], text: string, a: number, b: number): Box {
  const ss = line.map((s) => ({ s, bx: strokeBox(s) })).sort((p, q) => p.bx[0] - q.bx[0]);
  // Strokes that overlap sideways belong together (a "t" and its bar, the dot of an "i").
  const groups: { ss: Stroke[]; x0: number; x1: number }[] = [];
  for (const { s, bx } of ss) {
    const g = groups[groups.length - 1];
    if (g && bx[0] <= g.x1) { g.ss.push(s); g.x1 = Math.max(g.x1, bx[2]); } else groups.push({ ss: [s], x0: bx[0], x1: bx[2] });
  }
  // Words of the text, with where each starts and ends.
  const words: { a: number; b: number }[] = [];
  text.replace(/\S+/g, (w, at: number) => { words.push({ a: at, b: at + w.length }); return w; });
  let parts: Stroke[][];
  if (words.length > 1 && groups.length >= words.length) {
    // The (words − 1) widest gaps are the spaces.
    const gaps = groups.slice(1).map((g, i) => ({ i: i + 1, w: g.x0 - groups[i].x1 })).sort((p, q) => q.w - p.w).slice(0, words.length - 1).map((g) => g.i).sort((p, q) => p - q);
    parts = [];
    let from = 0;
    for (const cut of [...gaps, groups.length]) { parts.push(groups.slice(from, cut).flatMap((g) => g.ss)); from = cut; }
  } else parts = [];
  const pick = (ws: Stroke[], x0: number, x1: number): Box => {
    // Only the strokes in [x0, x1] give the height (a tall letter nearby does not stretch the box).
    const inside = ws.filter((s) => { const bx = strokeBox(s); return bx[2] >= x0 && bx[0] <= x1; });
    const bb = boxOfStrokes(inside.length ? inside : ws);
    return { x0: Math.max(bb.x0, x0), y0: bb.y0, x1: Math.min(bb.x1, x1), y1: bb.y1 };
  };
  if (parts.length === words.length) {
    const first = words.findIndex((w) => w.b > a), last = words.findIndex((w) => w.b >= b);
    if (first >= 0 && last >= first) {
      const ws = parts.slice(first, last + 1).flat();
      const fb = boxOfStrokes(parts[first]), lb = boxOfStrokes(parts[last]);
      const fw = words[first], lw = words[last];
      // Inside the first and the last word: by the letters' position in the word.
      const x0 = fb.x0 + ((fb.x1 - fb.x0) * Math.max(0, a - fw.a)) / Math.max(1, fw.b - fw.a);
      const x1 = lb.x0 + ((lb.x1 - lb.x0) * Math.min(lw.b - lw.a, b - lw.a)) / Math.max(1, lw.b - lw.a);
      return pick(ws, x0, x1);
    }
  }
  // Fallback: along the line, by the position of the letters.
  const all = line, lb = boxOfStrokes(all), n = Math.max(1, text.length);
  return pick(all, lb.x0 + ((lb.x1 - lb.x0) * a) / n, lb.x0 + ((lb.x1 - lb.x0) * b) / n);
}

/**
 * Which line of writing each line of text belongs to (in order). Same count: one to one. Fewer texts (lines read
 * as nothing are not kept): the lines are skipped where the lengths fit best, comparing how long each text is with
 * how wide its line is. More texts than lines: null (the writing changed since it was read).
 */
export function matchLines(texts: string[], lines: Stroke[][]): number[] | null {
  const n = texts.length, m = lines.length;
  if (!n || n > m) return null;
  if (n === m) return texts.map((_, i) => i);
  const width = lines.map((l) => { const b = boxOfStrokes(l); return Math.max(1, b.x1 - b.x0); });
  const chars = texts.map((t) => Math.max(1, t.trim().length));
  const words = texts.map((t) => t.trim().split(/\s+/).length);
  // Pieces of writing apart from each other along the line (as in wordBox): a line of three words has at least three.
  const pieces = lines.map((l) => {
    const bs = l.map(strokeBox).sort((p, q) => p[0] - q[0]);
    let n = 0, x1 = -Infinity;
    for (const b of bs) { if (b[0] > x1) n++; x1 = Math.max(x1, b[2]); }
    return n;
  });
  // best[i][j]: texts 0..i-1 placed on lines 0..j-1.
  const INF = 1e9;
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(INF));
  const from = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const align = (cw: number) => {
    // A line with fewer pieces than the text has words is hardly its line (a drawing is often one long stroke).
    const cost = (i: number, j: number) => Math.abs(Math.log((chars[i] * cw) / width[j])) + (pieces[j] < words[i] ? 2 : 0) + (pieces[j] > chars[i] * 2 ? 1 : 0);
    for (const r of best) r.fill(INF);
    for (let j = 0; j <= m; j++) best[0][j] = 0;
    for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) {
      const take = best[i - 1][j - 1] + cost(i - 1, j - 1), skip = best[i][j - 1];
      if (take <= skip) { best[i][j] = take; from[i][j] = 1; } else { best[i][j] = skip; from[i][j] = 0; }
    }
    const out = new Array<number>(n);
    for (let i = n, j = m; i > 0; j--) if (from[i][j]) { out[i - 1] = j - 1; i--; }
    return out;
  };
  // Width of one letter: first from all the lines, then again from the lines chosen (the extra ones made it larger).
  let out = align(width.reduce((a, b) => a + b, 0) / chars.reduce((a, b) => a + b, 0));
  out = align(out.reduce((a, j) => a + width[j], 0) / chars.reduce((a, b) => a + b, 0));
  return out;
}

const hasHighlights = () => typeof CSS !== 'undefined' && !!(CSS as any).highlights && typeof (window as any).Highlight === 'function';
const clearHit = () => { if (hasHighlights()) (CSS as any).highlights.delete('find-hit'); };

async function findAll(note: Note, q: string): Promise<Hit[]> {
  const needle = fold(q.trim());
  if (!needle) return [];
  const hits: Hit[] = [];
  const root = document.querySelector(`[data-note="${note.id}"]`);
  // The title and other typed fields (inputs keep their text out of the page's text).
  root?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input.title, input.check-text, textarea').forEach((el) => {
    if (el.closest('.find-bar')) return;
    const ft = fold(el.value);
    let at = ft.indexOf(needle);
    while (at >= 0) { hits.push({ kind: 'field', el, start: at, end: at + needle.length }); at = ft.indexOf(needle, at + needle.length); }
  });
  for (const b0 of note.blocks) {
    if (b0.type === 'ink') {
      const b = normInk(b0 as InkBlock);
      const base = pageSize(b.format, b.landscape, b.custom);
      for (const [pi, p] of b.pages.entries()) {
        const pw = p.w ?? base.w, unitsW = pw + (p.ext?.r ?? 0);
        // 1.9.08: text boxes and sticky notes: the whole box.
        for (const it of p.items ?? []) if (it.type === 'sticky' && it.text && fold(it.text).includes(needle)) hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'hw', box: { x0: it.x, y0: it.y, x1: it.x + it.w, y1: it.y + it.h } });
        // Imported PDF: its own words, with their places.
        if (p.bg && p.text && fold(p.text).includes(needle)) {
          const words = await pdfWords(p.bg.file, p.bg.page, pw).catch(() => []);
          const parts = needle.split(/\s+/);
          for (let i = 0; i < words.length; i++) {
            if (!fold(words[i].s).includes(parts[0])) continue;
            // Several words: the following ones must match too.
            let ok = true, j = i;
            for (let k = 1; k < parts.length && ok; k++) { j = i + k; ok = j < words.length && fold(words[j].s).includes(parts[k]); }
            if (!ok) continue;
            const ws = words.slice(i, j + 1);
            // Only the letters found: "ciao" in "ciaone" boxes "ciao", not the whole word.
            const fw = ws[0], lw = ws[ws.length - 1], ff = fold(fw.s), lf = fold(lw.s);
            const fa = ff.indexOf(parts[0]), la = ws.length > 1 ? lf.indexOf(parts[parts.length - 1]) : fa;
            const lEnd = la + parts[parts.length - 1].length;
            const x0 = fw.x0 + ((fw.x1 - fw.x0) * fa) / Math.max(1, ff.length), x1 = lw.x0 + ((lw.x1 - lw.x0) * lEnd) / Math.max(1, lf.length);
            hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'pdf', box: { x0, y0: Math.min(...ws.map((w) => w.y0)), x1, y1: Math.max(...ws.map((w) => w.y1)) } });
          }
        }
        // Handwriting: the recognised lines are in the same order as the lines of writing on the page.
        if (p.hw && fold(p.hw).includes(needle)) {
          // Lines read as nothing (a drawing, a squiggle) are left out of page.hw: each line of text is matched to its
          // line of writing by length (before 1.9.05 a different count boxed the whole page).
          const texts = p.hw.split('\n').filter((t) => t.trim());
          const lines = groupLines(p.strokes).filter((l) => l.length);
          const at = matchLines(texts, lines);
          if (at) {
            texts.forEach((t, i) => {
              const ft = fold(t);
              let k = ft.indexOf(needle);
              while (k >= 0) {
                hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'hw', box: wordBox(lines[at[i]], ft, k, k + needle.length) });
                k = ft.indexOf(needle, k + needle.length);
              }
            });
          } else if (p.strokes.length) {
            // The writing changed since it was read: at least the page.
            hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'hw', box: boxOfStrokes(p.strokes) });
          }
        }
      }
    }
  }
  // Typed text: straight in the page (text blocks, checklists, tables, code).
  if (root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest((n.parentElement.closest('.between-gap') ? '' : '.ink-pages, ') + '.bar, .find-bar, .ink-topbar, button, .tabs, textarea, pre[aria-hidden]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const ft = fold(n.data);
      let at = ft.indexOf(needle);
      while (at >= 0) { hits.push({ kind: 'text', el: n.parentElement!, node: n, start: at, end: at + needle.length }); at = ft.indexOf(needle, at + needle.length); }
    }
  }
  // In reading order, top to bottom as they are on screen (before 1.9.05 the arrows went through the title, then
  // all the handwriting, then the typed text, jumping up and down the note).
  const where = (h: Hit, idx: number): [number, number] => {
    try {
      if (h.kind === 'field') { const r = h.el.getBoundingClientRect(); return [r.top + (h.start / Math.max(1, h.el.value.length)) * 0.01, r.left]; }
      if (h.kind === 'text') { const r = document.createRange(); r.setStart(h.node, h.start); r.setEnd(h.node, h.end); const b = r.getBoundingClientRect(); return [b.top, b.left]; }
      const wrap = document.querySelectorAll<HTMLElement>(`[data-note="${note.id}"] .ink-pages[data-block="${h.block}"] .page-wrap`)[h.page];
      const sheet = wrap?.querySelector<HTMLElement>('.ink-sheet');
      if (sheet) { const r = sheet.getBoundingClientRect(), k = r.width / h.unitsW; return [r.top + h.box.y0 * k, r.left + h.box.x0 * k]; }
    } catch { /* keep the order found */ }
    return [Number.NaN, idx];
  };
  const keyed = hits.map((h, idx) => ({ h, idx, w: where(h, idx) }));
  if (keyed.every((x) => !Number.isNaN(x.w[0]))) {
    // Same line (a few pixels apart): left to right.
    keyed.sort((a, b) => (Math.abs(a.w[0] - b.w[0]) > 6 ? a.w[0] - b.w[0] : a.w[1] - b.w[1]) || a.idx - b.idx);
    return keyed.map((x) => x.h);
  }
  return hits;
}

export function FindBar({ note, onClose }: { note: Note; onClose: () => void }) {
  useBackClose(onClose);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const mark = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    input.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => { removeEventListener('keydown', esc); mark.current?.remove(); clearHit(); };
  }, []);
  useEffect(() => {
    let stop = false;
    const t = setTimeout(async () => {
      setBusy(true);
      const h = await findAll(note, q);
      if (stop) return;
      setBusy(false); setHits(h); setI(0);
      if (h.length) show(h[0]); else mark.current?.remove();
    }, 250);
    return () => { stop = true; clearTimeout(t); };
  }, [q, note]);

  const show = (h: Hit) => {
    mark.current?.remove();
    clearHit();
    if (h.kind === 'field') {
      // Marked around the field (selecting inside it would take the cursor away from the search).
      h.el.scrollIntoView({ block: 'center' });
      const host = h.el.offsetParent as HTMLElement | null;
      if (!host) return;
      const m = document.createElement('div');
      m.className = 'find-mark';
      Object.assign(m.style, { left: `${h.el.offsetLeft - 3}px`, top: `${h.el.offsetTop - 3}px`, width: `${h.el.offsetWidth + 6}px`, height: `${h.el.offsetHeight + 6}px` });
      host.appendChild(m);
      mark.current = m;
      return;
    }
    if (h.kind === 'text') {
      const r = document.createRange();
      try { r.setStart(h.node, h.start); r.setEnd(h.node, h.end); } catch { return; }
      h.el.scrollIntoView({ block: 'center' });
      // 1.9.08: the word is lit with the page's highlight, not selected: a selection in the text took the focus away
      // from the search box (the keyboard closed at the first letter typed).
      if (hasHighlights()) { (CSS as any).highlights.set('find-hit', new (window as any).Highlight(r)); return; }
      const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
      keepFocus();
      return;
    }
    const wrap = document.querySelectorAll<HTMLElement>(`[data-note="${note.id}"] .ink-pages[data-block="${h.block}"] .page-wrap`)[h.page];
    const sheet = wrap?.querySelector<HTMLElement>('.ink-sheet');
    if (!sheet) return;
    const k = () => sheet.getBoundingClientRect().width / h.unitsW;
    // Bring the place to the middle of the screen (up/down and sideways).
    const r0 = sheet.getBoundingClientRect(), kk = k();
    const cy = r0.top + ((h.box.y0 + h.box.y1) / 2) * kk, cx = r0.left + ((h.box.x0 + h.box.x1) / 2) * kk;
    const pages = sheet.closest<HTMLElement>('.ink-pages');
    const sc = pages ? scrollerOf(pages) : null;
    // Only when it is not already well in view (1.9.05: going to the next one on the same line, or back and forth
    // between two words on screen, no longer makes the page jump at every step).
    const view = (sc && sc !== document.scrollingElement ? sc : document.documentElement).getBoundingClientRect();
    const top = Math.max(view.top, 0) + 60, bottom = Math.min(view.bottom, innerHeight) - 80;
    const y0 = r0.top + h.box.y0 * kk, y1 = r0.top + h.box.y1 * kk;
    if (y0 < top || y1 > bottom) {
      const dy = cy - (top + bottom) / 2;
      if (sc && sc !== document.scrollingElement) sc.scrollTop += dy; else window.scrollBy(0, dy);
    }
    if (pages && (cx < 40 || cx > innerWidth - 40)) pages.scrollLeft += cx - innerWidth / 2;
    const m = document.createElement('div');
    m.className = 'find-mark ink';
    // In percent of the sheet: the mark stays on the word while zooming. A thin margin only (1.5 units).
    const unitsH = sheet.getBoundingClientRect().height / kk, pad = 1.5;
    const pc = (v: number, of: number) => `${(v / of) * 100}%`;
    Object.assign(m.style, { left: pc(h.box.x0 - pad, h.unitsW), top: pc(h.box.y0 - pad, unitsH), width: pc(h.box.x1 - h.box.x0 + 2 * pad, h.unitsW), height: pc(h.box.y1 - h.box.y0 + 2 * pad, unitsH) });
    sheet.appendChild(m);
    mark.current = m;
  };
  /** Old browsers without the highlight: the selection took the focus, give it back (no scrolling, the keyboard stays). */
  const keepFocus = () => { const el = input.current; if (el && document.activeElement !== el) el.focus({ preventScroll: true }); };
  const step = (d: number) => { if (!hits.length) return; const n = (i + d + hits.length) % hits.length; setI(n); show(hits[n]); };

  return (
    <div className="find-bar" role="search" onPointerDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}>
      <TextIn ref={input} className="find-input" value={q} placeholder={$t("Cerca nella nota")} aria-label={$t("Cerca nella nota")}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowUp' || e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') onClose(); }} />
      <span className="find-count" aria-live="polite">{q.trim() ? (busy ? '…' : hits.length ? `${i + 1} / ${hits.length}` : $t("Nessuno")) : ''}</span>
      <button className="icon small" onClick={() => step(-1)} disabled={!hits.length} aria-label={$t("Precedente")} title={$t("Precedente")}><ChevronUp size={18} /></button>
      <button className="icon small" onClick={() => step(1)} disabled={!hits.length} aria-label={$t("Successivo")} title={$t("Successivo")}><ChevronDown size={18} /></button>
      <button className="icon small" onClick={onClose} aria-label={$t("Chiudi la ricerca")} title={$t("Chiudi")}><X size={18} /></button>
    </div>
  );
}
