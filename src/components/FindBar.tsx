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
          const texts = p.hw.split('\n');
          const lines = groupLines(p.strokes).filter((l) => l.length);
          if (texts.length === lines.length) {
            texts.forEach((t, i) => {
              const ft = fold(t);
              let at = ft.indexOf(needle);
              while (at >= 0) {
                hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'hw', box: wordBox(lines[i], ft, at, at + needle.length) });
                at = ft.indexOf(needle, at + needle.length);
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
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('.ink-pages, .bar, .find-bar, .ink-topbar, button, .tabs, textarea, pre[aria-hidden]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const ft = fold(n.data);
      let at = ft.indexOf(needle);
      while (at >= 0) { hits.push({ kind: 'text', el: n.parentElement!, node: n, start: at, end: at + needle.length }); at = ft.indexOf(needle, at + needle.length); }
    }
  }
  return hits;
}

export function FindBar({ note, onClose }: { note: Note; onClose: () => void }) {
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
    return () => { removeEventListener('keydown', esc); mark.current?.remove(); };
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
      const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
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
    const dy = cy - innerHeight / 2;
    if (sc && sc !== document.scrollingElement) sc.scrollTop += dy; else window.scrollBy(0, dy);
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
  const step = (d: number) => { if (!hits.length) return; const n = (i + d + hits.length) % hits.length; setI(n); show(hits[n]); };

  return (
    <div className="find-bar" role="search">
      <input ref={input} className="find-input" value={q} placeholder={$t("Cerca nella nota")} aria-label={$t("Cerca nella nota")}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') onClose(); }} />
      <span className="find-count" aria-live="polite">{q.trim() ? (busy ? '…' : hits.length ? `${i + 1} / ${hits.length}` : $t("Nessuno")) : ''}</span>
      <button className="icon small" onClick={() => step(-1)} disabled={!hits.length} aria-label={$t("Precedente")} title={$t("Precedente")}><ChevronUp size={18} /></button>
      <button className="icon small" onClick={() => step(1)} disabled={!hits.length} aria-label={$t("Successivo")} title={$t("Successivo")}><ChevronDown size={18} /></button>
      <button className="icon small" onClick={onClose} aria-label={$t("Chiudi la ricerca")} title={$t("Chiudi")}><X size={18} /></button>
    </div>
  );
}
