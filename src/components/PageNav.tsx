import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, FilePlus2, Trash2, X } from 'lucide-react';
import { uid, type InkBlock, type InkPage } from '../db';
import { drawAll, layersFor } from '../ink';
import { autoInk, pageSize, paperStyle, PAPER_KINDS, type PaperKind } from '../paper';
import { renderPdfRegionNow } from '../files';
import { newPage } from './InkBlock';
import { confirmAsk, notify } from '../dialogs';
import { $t } from '../i18n';
import { scrollerOf } from '../scroll';
import { nativeScrollbar } from '../sharein';

const pageEls = (blockId: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(`.ink-pages[data-block="${blockId}"] .page-wrap`));

/** Index of the page in the middle of the screen. */
function currentPage(blockId: string) {
  const els = pageEls(blockId);
  const mid = innerHeight / 2;
  let best = 0, bestD = Infinity;
  els.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
export const goToPage = (blockId: string, i: number) => { const el = pageEls(blockId)[i]; if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 70 }); };

export function useCurrentPage(blockId: string | undefined) {
  const [page, setPage] = useState(0);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!blockId) return;
    let raf = 0, timer = 0;
    // The cursor shows only when the pages really scroll up or down: not when the note opens, the pages slide
    // sideways or a list in a panel scrolls. Each scrolling element's last vertical position is kept.
    const tops = new WeakMap<object, number>();
    const doc = document.scrollingElement as HTMLElement | null;
    if (doc) tops.set(doc, doc.scrollTop);
    const on = (e: Event) => {
      const t = e.target as Document | HTMLElement;
      const el = t instanceof Document ? (document.scrollingElement as HTMLElement) : t;
      const first = pageEls(blockId)[0];
      if (!el || !first || !(el === document.scrollingElement || el.contains(first))) return;
      const top = el.scrollTop, before = tops.get(el);
      tops.set(el, top);
      if (before === undefined ? top === 0 : Math.abs(top - before) < 1) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setPage(currentPage(blockId)));
      setMoving(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setMoving(false), 1500);
    };
    setPage(currentPage(blockId));
    addEventListener('scroll', on, { capture: true, passive: true });
    return () => { removeEventListener('scroll', on, { capture: true }); cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [blockId]);
  return { page, moving };
}

/**
 * Thin scroll cursor on the right edge: it follows the scrolling smoothly (not page by page) and can be dragged
 * to move through the whole note. While moving, "page n of N" shows lower down, half transparent, and fades
 * away when the scrolling stops.
 */
export function PageScroller({ blockId, count }: { blockId: string; count: number }) {
  const { page, moving } = useCurrentPage(blockId);
  const [drag, setDrag] = useState(false);
  const [frac, setFrac] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef(0);
  /** Where the pages start and end (screen coordinates) and the element that scrolls them. */
  const span = () => {
    const els = pageEls(blockId);
    if (!els.length) return null;
    const a = els[0].getBoundingClientRect().top, b = els[els.length - 1].getBoundingClientRect().bottom;
    const sc = scrollerOf(els[0].closest('.ink-pages') as HTMLElement);
    return { a, b, sc };
  };
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const sp = span();
      if (!sp) return;
      const len = sp.b - sp.a - innerHeight;
      setFrac(len > 0 ? Math.min(1, Math.max(0, -sp.a / len)) : 0);
    }); };
    on();
    addEventListener('scroll', on, { capture: true, passive: true });
    addEventListener('resize', on);
    return () => { removeEventListener('scroll', on, { capture: true }); removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [blockId]);
  // One cursor only: Android's own scrollbar on the side of the app goes away while this one is there.
  useEffect(() => { nativeScrollbar(false); return () => nativeScrollbar(true); }, []);
  if (count < 2) return null;
  const THUMB = 48;
  const moveTo = (clientY: number) => {
    const r = track.current!.getBoundingClientRect(), sp = span();
    if (!sp) return;
    const f = Math.min(1, Math.max(0, (clientY - grab.current - r.top) / Math.max(1, r.height - THUMB)));
    const len = sp.b - sp.a - innerHeight;
    const dy = sp.a + f * Math.max(0, len); // how far the pages must move up
    if (sp.sc && sp.sc !== document.scrollingElement) sp.sc.scrollTop += dy; else window.scrollBy(0, dy);
  };
  const show = moving || drag;
  return (
    <>
      <div ref={track} className={show ? 'page-scroller show' : 'page-scroller'}
        onPointerDown={(e) => {
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
          const r = track.current!.getBoundingClientRect(), top = r.top + frac * (r.height - THUMB);
          // Grabbing the cursor keeps it under the finger; tapping elsewhere on the track jumps there.
          grab.current = e.clientY >= top && e.clientY <= top + THUMB ? e.clientY - top : THUMB / 2;
          setDrag(true); moveTo(e.clientY);
        }}
        onPointerMove={(e) => drag && moveTo(e.clientY)}
        onPointerUp={() => setDrag(false)} onPointerCancel={() => setDrag(false)}
        aria-label={$t("Scorri le pagine")} role="scrollbar" aria-valuenow={page + 1} aria-valuemin={1} aria-valuemax={count}>
        <div className={drag ? 'page-cursor on' : 'page-cursor'} style={{ top: `calc(${frac} * (100% - ${THUMB}px))`, height: THUMB }} />
      </div>
      <div className={show ? 'page-count show' : 'page-count'} aria-live="polite">{page + 1} / {count}</div>
    </>
  );
}

/** Side panel with page thumbnails: jump, add, duplicate, move, delete. */
export function PageSidebar({ block, onChange, onClose }: { block: InkBlock; onChange: (b: InkBlock) => void; onClose: () => void }) {
  const { page: current } = useCurrentPage(block.id);
  const infinite = block.format === 'infinite';
  const setPages = (pages: InkPage[]) => onChange({ ...block, pages });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= block.pages.length) return;
    const pages = [...block.pages];
    [pages[i], pages[j]] = [pages[j], pages[i]];
    setPages(pages);
    setTimeout(() => goToPage(block.id, j), 50);
  };
  const remove = async (i: number) => {
    if (block.pages.length === 1) return void notify($t("È l'unica pagina: per eliminarla elimina il foglio."));
    if (block.pages[i].strokes.length && !(await confirmAsk($t("Eliminare la pagina {0}?", [i + 1])))) return;
    setPages(block.pages.filter((_, j) => j !== i));
  };
  // "Inserisci una pagina qui dopo": its sheet and size.
  const [adding, setAdding] = useState<number | null>(null);
  const [kind, setKind] = useState<PaperKind | 'note'>('note');
  const [sameSize, setSameSize] = useState(true);
  const insert = (at: number, p: InkPage) => {
    const pages = [...block.pages];
    pages.splice(at, 0, p);
    setPages(pages);
    setTimeout(() => goToPage(block.id, at), 50);
  };

  return (
    <aside className="page-sidebar">
      <div className="panel-head"><b>{$t("Pagine")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
      <div className="thumbs">
        {block.pages.map((p, i) => (
          <div key={p.id} className={i === current ? 'thumb on' : 'thumb'}>
            <button className="thumb-btn" onClick={() => goToPage(block.id, i)} aria-label={$t("Vai alla pagina {0}", [i + 1])}>
              <LazyThumb block={block} page={p} />
              <span>{i + 1}</span>
            </button>
            {i === current && (
              <div className="thumb-actions">
                <button className="icon small" onClick={() => move(i, -1)} disabled={i === 0} title={$t("Sposta su")} aria-label={$t("Sposta su")}><ArrowUp size={15} /></button>
                <button className="icon small" onClick={() => move(i, 1)} disabled={i === block.pages.length - 1} title={$t("Sposta giù")} aria-label={$t("Sposta giù")}><ArrowDown size={15} /></button>
                <button className="icon small" onClick={() => insert(i + 1, { ...p, id: uid(), strokes: p.strokes.map((s) => ({ ...s })) })} title={$t("Duplica")} aria-label={$t("Duplica pagina")}><Copy size={15} /></button>
                <button className="icon small" onClick={() => remove(i)} title={$t("Elimina")} aria-label={$t("Elimina pagina")}><Trash2 size={15} /></button>
                {!infinite && <button className="icon small" onClick={() => setAdding(adding === i ? null : i)} title={$t("Inserisci una pagina qui dopo")} aria-label={$t("Inserisci una pagina dopo questa")}><FilePlus2 size={15} /></button>}
              </div>
            )}
            {i === current && adding === i && (
              <div className="insert-page" role="group" aria-label={$t("Nuova pagina")}>
                <b>{$t("Nuova pagina dopo la {0}", [i + 1])}</b>
                <span className="muted small">{$t("Foglio")}</span>
                <select value={kind} onChange={(e) => setKind(e.target.value as PaperKind | 'note')} aria-label={$t("Foglio")}>
                  <option value="note">{$t("Come la nota")}</option>
                  {PAPER_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                </select>
                {(p.w || p.h || p.bg) && <>
                  <span className="muted small">{$t("Misura")}</span>
                  <div className="seg full">
                    <button className={sameSize ? 'on' : ''} onClick={() => setSameSize(true)}>{$t("Come questa pagina")}</button>
                    <button className={!sameSize ? 'on' : ''} onClick={() => setSameSize(false)}>{$t("Formato della nota")}</button>
                  </div>
                </>}
                <button className="btn primary" onClick={() => {
                  const np: InkPage = { ...newPage(false), ...(sameSize && (p.w || p.h) ? { w: p.w, h: p.h } : {}),
                    ...(kind !== 'note' ? { paper: { ...block.paper, kind, spacing: PAPER_KINDS.find((k) => k.id === kind)?.spacings[1] ?? PAPER_KINDS.find((k) => k.id === kind)?.spacings[0] ?? block.paper.spacing } } : {}) };
                  insert(i + 1, np); setAdding(null);
                }}><FilePlus2 size={16} /> {$t("Inserisci")}</button>
              </div>
            )}
          </div>
        ))}
        {!infinite && (
          <button className="thumb-add" onClick={() => insert(block.pages.length, newPage(false))}><FilePlus2 size={18} /> {$t("Aggiungi pagina")}</button>
        )}
      </div>
    </aside>
  );
}


// 1.9.07: PDF thumbnails go through a small queue (at most two drawn together, the newest first, the ones that
// scrolled away dropped) and stay in a cache of 240 pictures, so scrolling back shows them at once.
const thumbCache = new Map<string, ImageBitmap>();
function remember(key: string, bmp: ImageBitmap) {
  thumbCache.set(key, bmp);
  while (thumbCache.size > 240) { const k = thumbCache.keys().next().value as string; thumbCache.get(k)?.close(); thumbCache.delete(k); }
}
const jobs: { run: () => Promise<void>; dead: boolean }[] = [];
let running = 0;
function pump() {
  while (running < 2 && jobs.length) {
    const j = jobs.pop()!;
    if (j.dead) continue;
    running++;
    void j.run().catch(() => {}).finally(() => { running--; pump(); });
  }
}
function thumbJob(run: () => Promise<void>) {
  const j = { run, dead: false };
  jobs.push(j); setTimeout(pump, 0);
  return () => { j.dead = true; };
}

export function PageThumb({ block, page, width = 110 }: { block: InkBlock; page: InkPage; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w: bw, h: ph } = pageSize(block.format, block.landscape, block.custom);
  const w = page.w ?? bw;
  const h = block.format === 'infinite' ? page.height ?? 1100 : page.h ?? ph;
  const bgRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!page.bg || !bgRef.current) return;
    const c = bgRef.current, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(W * dpr); c.height = Math.round(h * (W / w) * dpr);
    const key = `${page.bg.file}:${page.bg.page}:${c.width}`;
    const hit = thumbCache.get(key);
    if (hit) { c.getContext('2d')!.drawImage(hit, 0, 0); return; }
    const { file, page: no } = page.bg;
    // 1.9.07: one or two PDF thumbnails at a time (a fast scroll used to start dozens together: 6 frames a second).
    return thumbJob(async () => {
      await renderPdfRegionNow(file, no, c, W, 0, 0, dpr);
      try { remember(key, await createImageBitmap(c)); } catch { /* old WebView: no cache */ }
    });
  }, [page.bg?.file, page.bg?.page]);
  const W = width;
  const scale = W / w;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = W * dpr; c.height = h * scale * dpr;
    const ctx = c.getContext('2d')!;
    const auto = autoInk(page.paper ?? block.paper), ls = layersFor(block.layers ?? [], page.id);
    const ink = (k: CanvasRenderingContext2D) => { k.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0); drawAll(k, page.strokes, auto, ls.length ? ls : undefined); };
    ink(ctx);
    if (!page.items?.length) return;
    // Post-its, pictures… under the writing: prepared aside and swapped in when ready, so the thumbnail never blinks.
    let live = true;
    void (async () => {
      const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height;
      const k = c2.getContext('2d')!;
      k.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      await (await import('../itemsthumb')).drawItemsSmall(k, page.items!, auto);
      if (!live) return;
      ink(k);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(c2, 0, 0);
    })();
    return () => { live = false; };
  }, [page.strokes, page.items, block.paper, block.layers, scale, h]);
  const size = { width: W, height: h * scale };
  if (page.bg) return (
    <span className="thumb-stack" style={size}>
      <canvas ref={bgRef} className="thumb-canvas" style={size} />
      <canvas ref={ref} className="thumb-canvas over" style={size} />
    </span>
  );
  return <canvas ref={ref} className="thumb-canvas" style={{ ...size, ...paperStyle(page.paper ?? block.paper, scale, { w, h }, page.tpl) }} />;
}

/** 1.9.07: a thumbnail drawn only once it comes near the screen. The grid of a 500-page PDF drew 1500 canvases at once
 *  (8.5 s on the tablet); now it opens at once and the pages appear while scrolling. */
export function LazyThumb(p: { block: InkBlock; page: InkPage; width?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    // Drawn only if it stays near the screen for a moment: a fast scroll passes over the pages without drawing them all.
    let t = 0;
    const io = new IntersectionObserver((e) => {
      clearTimeout(t);
      if (e[e.length - 1].isIntersecting) t = window.setTimeout(() => { setNear(true); io.disconnect(); }, 120);
    }, { rootMargin: '300px' });
    io.observe(el);
    return () => { clearTimeout(t); io.disconnect(); };
  }, [near]);
  if (near) return <PageThumb {...p} />;
  const { w: bw, h: ph } = pageSize(p.block.format, p.block.landscape, p.block.custom);
  const W = p.width ?? 110, w = p.page.w ?? bw, h = p.block.format === 'infinite' ? p.page.height ?? 1100 : p.page.h ?? ph;
  return <span ref={box} className="thumb-canvas thumb-wait" style={{ display: 'block', width: W, height: (h * W) / w }} />;
}

/** All pages as a grid: tap to select (several at once), drag to reorder, then move / copy / delete. */
export function PageGrid({ block, onChange, onClose }: { block: InkBlock; onChange: (b: InkBlock) => void; onClose: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const start = useRef<{ id: string; x: number; y: number; moved: boolean; armed: boolean; held?: boolean; t: number } | null>(null);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // The grid scrolls with the finger; only a page held (long press) is dragged instead.
  const gridEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = gridEl.current;
    if (!el) return;
    const f = (e: TouchEvent) => { if (start.current?.held) e.preventDefault(); };
    el.addEventListener('touchmove', f, { passive: false });
    return () => el.removeEventListener('touchmove', f);
  }, []);
  const pages = block.pages;
  const selected = pages.filter((p) => sel.has(p.id));
  const set = (ps: InkPage[]) => onChange({ ...block, pages: ps });
  const moveTo = (front: boolean) => { const rest = pages.filter((p) => !sel.has(p.id)); set(front ? [...selected, ...rest] : [...rest, ...selected]); };
  // 1.9.07: after «Duplica» the copies stay selected (the choice used to vanish).
  const dup = () => { const out: InkPage[] = [], copies = new Set<string>(); for (const p of pages) { out.push(p); if (sel.has(p.id)) { const id = uid(); copies.add(id); out.push({ ...p, id, strokes: p.strokes.map((s) => ({ ...s })) }); } } set(out); setSel(copies); };
  /** A blank page next to the selected page(s), same size as the one next to it. */
  const addNear = (after: boolean) => {
    const idx = pages.map((p, i) => (sel.has(p.id) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return;
    const refP = pages[after ? Math.max(...idx) : Math.min(...idx)];
    const np: InkPage = { ...newPage(false), ...(refP.w || refP.h ? { w: refP.w, h: refP.h } : {}) };
    const out = [...pages];
    out.splice((after ? Math.max(...idx) + 1 : Math.min(...idx)), 0, np);
    set(out); setSel(new Set());
  };
  const del = async () => {
    if (selected.length >= pages.length) return void notify($t("Non puoi eliminare tutte le pagine."));
    if (!(await confirmAsk(selected.length === 1 ? $t("Eliminare la pagina selezionata?") : $t("Eliminare {0} {0|pagina|pagine}?", [selected.length])))) return;
    set(pages.filter((p) => !sel.has(p.id))); setSel(new Set());
  };
  const indexAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-grid-i]') as HTMLElement | null;
    return el ? Number(el.dataset.gridI) : null;
  };
  const drop = () => {
    if (!drag) return;
    const from = pages.findIndex((p) => p.id === drag.id);
    // Dragging a selected page moves the whole selection.
    const moving = sel.has(drag.id) ? selected : [pages[from]];
    const ids = new Set(moving.map((p) => p.id));
    const target = pages[drag.over];
    const rest = pages.filter((p) => !ids.has(p.id));
    let at = target ? rest.findIndex((p) => p.id === target.id) : rest.length;
    if (at < 0) at = rest.length;
    if (drag.over > from) at += 1;
    rest.splice(Math.min(at, rest.length), 0, ...moving);
    set(rest);
    setDrag(null);
  };
  return (
    <div className="page-grid">
      <header className="bar">
        <button className="icon" onClick={onClose} aria-label={$t("Chiudi")}><X size={22} /></button>
        <h1>{sel.size ? (sel.size === 1 ? $t("1 selezionata") : $t("{0} {0|selezionata|selezionate}", [sel.size])) : (pages.length === 1 ? $t("1 pagina") : $t("{0} {0|pagina|pagine}", [pages.length]))}</h1>
        {sel.size < pages.length && <button className="text-btn" onClick={() => setSel(new Set(pages.map((p) => p.id)))}>{$t("Seleziona tutte")}</button>}
        {sel.size > 0 && <button className="text-btn" onClick={() => setSel(new Set())}>{$t("Annulla selezione")}</button>}
      </header>
      <p className="muted small grid-hint">{$t("Tocca una pagina per aprirla. Tieni premuto per selezionarla (poi trascinala per spostarla, o tocca altre pagine).")}</p>
      {/* 1.9.07: the actions sit at the bottom, away from the corner where the note has its ⋮ menu (a tap there deleted pages). */}
      {sel.size > 0 && <div className="pick-bar grid-actions" role="toolbar" aria-label={$t("Pagine selezionate")}>
        {block.format !== 'infinite' && <>
          <button className="pick-act grid-add-before" onClick={() => addNear(false)}><FilePlus2 size={18} /><span>{$t("Nuova prima")}</span></button>
          <button className="pick-act grid-add-after" onClick={() => addNear(true)}><FilePlus2 size={18} /><span>{$t("Nuova dopo")}</span></button>
        </>}
        <button className="pick-act" onClick={() => moveTo(true)}><ArrowUp size={18} /><span>{$t("All'inizio")}</span></button>
        <button className="pick-act" onClick={() => moveTo(false)}><ArrowDown size={18} /><span>{$t("Alla fine")}</span></button>
        <button className="pick-act" onClick={dup}><Copy size={18} /><span>{$t("Duplica")}</span></button>
        <button className="pick-act danger" onClick={del}><Trash2 size={18} /><span>{$t("Elimina")}</span></button>
      </div>}
      <div className="grid-pages" ref={gridEl}>
        {pages.map((p, i) => (
          <div key={p.id} data-grid-i={i} className={`grid-page${sel.has(p.id) ? ' on' : ''}${drag?.over === i ? ' over' : ''}${drag?.id === p.id ? ' dragging' : ''}`}
            // 1.9.07: a tap opens the page (as everywhere else); a long press selects it and then it can be dragged.
            // While some pages are selected, a tap adds or removes a page. Moving before the long press scrolls.
            onPointerDown={(e) => {
              const el = e.currentTarget as HTMLElement, pid = e.pointerId;
              const s: { id: string; x: number; y: number; moved: boolean; armed: boolean; held?: boolean; t: number } = { id: p.id, x: e.clientX, y: e.clientY, moved: false, armed: sel.size > 0, t: 0 };
              s.t = window.setTimeout(() => { s.armed = true; s.held = true; try { el.setPointerCapture(pid); } catch { /* gone */ } setSel((x) => new Set(x).add(p.id)); try { navigator.vibrate?.(15); } catch { /* ignore */ } }, 450);
              start.current = s;
            }}
            onPointerMove={(e) => {
              const s = start.current;
              if (!s) return;
              const far = Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10;
              if (!s.held && far) { clearTimeout(s.t); start.current = null; return; }
              if (s.held && !s.moved && far) { s.moved = true; setDrag({ id: s.id, over: i }); }
              if (s.moved) { const t = indexAt(e.clientX, e.clientY); if (t !== null) setDrag({ id: s.id, over: t }); }
            }}
            onPointerCancel={() => { const s = start.current; if (s) clearTimeout(s.t); start.current = null; setDrag(null); }}
            onPointerUp={() => {
              const s = start.current; start.current = null;
              if (!s) return;
              clearTimeout(s.t);
              if (s.moved) drop();
              else if (s.held) { /* selected by the long press */ }
              else if (sel.size > 0) toggle(p.id);
              else { onClose(); setTimeout(() => goToPage(block.id, i), 80); }
            }}
            onContextMenu={(e) => e.preventDefault()}>
            <LazyThumb block={block} page={p} width={130} />
            <span className="grid-no">{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Inserisci pagina": new blank pages before or after the page on screen (or at a chosen number), with the sheet and size to use. */
export function InsertPageSheet({ block, onChange, onClose, where = 'after' }: { block: InkBlock; onChange: (b: InkBlock) => void; onClose: () => void; where?: 'before' | 'after' }) {
  const { page: cur0 } = useCurrentPage(block.id);
  const total = block.pages.length;
  const [ref0] = useState(() => Math.min(cur0, total - 1));
  const [w, setW] = useState<'before' | 'after'>(where);
  const [count, setCount] = useState(1);
  const [kind, setKind] = useState<PaperKind | 'note'>('note');
  const ref = block.pages[ref0];
  const odd = !!(ref.w || ref.h || ref.bg);
  const [sameSize, setSameSize] = useState(true);
  const go = () => {
    const at = w === 'before' ? ref0 : ref0 + 1;
    const k = PAPER_KINDS.find((x) => x.id === kind);
    const made: InkPage[] = Array.from({ length: count }, () => ({
      ...newPage(false),
      ...(odd && sameSize && (ref.w || ref.h) ? { w: ref.w, h: ref.h } : {}),
      ...(kind !== 'note' && k ? { paper: { ...block.paper, kind: k.id, spacing: k.spacings[1] ?? k.spacings[0] ?? block.paper.spacing } } : {}),
    }));
    const pages = [...block.pages];
    pages.splice(at, 0, ...made);
    onChange({ ...block, pages });
    onClose();
    setTimeout(() => goToPage(block.id, at), 80);
  };
  return (
    <div className="sheet-backdrop" style={{ zIndex: 55 }} onPointerDown={onClose}>
      <div className="sheet insert-page-sheet" role="dialog" aria-label={$t("Inserisci pagina")} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Inserisci pagina")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <p className="muted small" style={{ margin: 0 }}>{$t("Pagina di riferimento: la {0} di {1}", [ref0 + 1, total])}</p>
        <div className="seg full" role="group" aria-label={$t("Dove")}>
          <button className={w === 'before' ? 'on' : ''} onClick={() => setW('before')}>{$t("Prima della {0}", [ref0 + 1])}</button>
          <button className={w === 'after' ? 'on' : ''} onClick={() => setW('after')}>{$t("Dopo la {0}", [ref0 + 1])}</button>
        </div>
        <span className="muted small">{$t("Quante pagine")}</span>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <button className="btn" onClick={() => setCount((c) => Math.max(1, c - 1))} aria-label={$t("Meno pagine")}>−</button>
          <b className="ins-count" style={{ minWidth: 28, textAlign: 'center' }}>{count}</b>
          <button className="btn" onClick={() => setCount((c) => Math.min(50, c + 1))} aria-label={$t("Più pagine")}>+</button>
        </div>
        <span className="muted small">{$t("Foglio")}</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as PaperKind | 'note')} aria-label={$t("Foglio")} style={{ font: 'inherit', padding: 8, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
          <option value="note">{$t("Come la nota")}</option>
          {PAPER_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        {odd && <>
          <span className="muted small">{$t("Misura")}</span>
          <div className="seg full">
            <button className={sameSize ? 'on' : ''} onClick={() => setSameSize(true)}>{$t("Come questa pagina")}</button>
            <button className={!sameSize ? 'on' : ''} onClick={() => setSameSize(false)}>{$t("Formato della nota")}</button>
          </div>
        </>}
        <button className="btn primary ins-go" onClick={go}><FilePlus2 size={16} /> {count === 1 ? $t("Inserisci la pagina") : $t("Inserisci {0} {0|pagina|pagine}", [count])}</button>
      </div>
    </div>
  );
}
