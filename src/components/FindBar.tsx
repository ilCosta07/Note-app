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
            hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'pdf', box: { x0: Math.min(...ws.map((w) => w.x0)), y0: Math.min(...ws.map((w) => w.y0)), x1: Math.max(...ws.map((w) => w.x1)), y1: Math.max(...ws.map((w) => w.y1)) } });
          }
        }
        // Handwriting: the recognised lines are in the same order as the lines of writing on the page.
        if (p.hw && fold(p.hw).includes(needle)) {
          const texts = p.hw.split('\n');
          const lines = groupLines(p.strokes).filter((l) => l.length);
          const boxOf = (ss: typeof p.strokes) => { const bs = ss.map(strokeBox); return { x0: Math.min(...bs.map((x) => x[0])), y0: Math.min(...bs.map((x) => x[1])), x1: Math.max(...bs.map((x) => x[2])), y1: Math.max(...bs.map((x) => x[3])) }; };
          if (texts.length === lines.length) {
            texts.forEach((t, i) => {
              const ft = fold(t);
              let at = ft.indexOf(needle);
              while (at >= 0) {
                // Roughly where in the line: by the position of the word in the text.
                const lb = boxOf(lines[i]), w = lb.x1 - lb.x0, n = Math.max(1, ft.length);
                const x0 = lb.x0 + (w * at) / n, x1 = lb.x0 + (w * (at + needle.length)) / n;
                hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'hw', box: { x0: Math.max(lb.x0, x0 - 4), y0: lb.y0, x1: Math.min(lb.x1, x1 + 4), y1: lb.y1 } });
                at = ft.indexOf(needle, at + needle.length);
              }
            });
          } else if (p.strokes.length) {
            // The writing changed since it was read: at least the page.
            hits.push({ kind: 'ink', block: b.id, page: pi, unitsW, what: 'hw', box: boxOf(p.strokes) });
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
    m.className = 'find-mark';
    const pad = 3 / kk;
    Object.assign(m.style, { left: `${(h.box.x0 - pad) * kk}px`, top: `${(h.box.y0 - pad) * kk}px`, width: `${(h.box.x1 - h.box.x0 + 2 * pad) * kk}px`, height: `${(h.box.y1 - h.box.y0 + 2 * pad) * kk}px` });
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
