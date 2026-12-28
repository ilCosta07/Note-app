import { Component, Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownToLine, Trash2 } from 'lucide-react';
import { normInk, uid, type InkBlock as InkBlockT, type InkPage as InkPageT, type PageItem } from '../db';
import { MM_PER_UNIT, currentCase, getTools, hasTool, layersFor, selectTool, contentBox, shiftItems, shiftStrokes, type Stroke } from '../ink';
import { scrollerOf } from '../scroll';
import { setRuler } from '../ruler';
import { pageSize, paperStyle } from '../paper';
import InkPage from './InkPage';
import { confirmAsk } from '../dialogs';
import { getPageView } from '../pageview';
import { getGestures } from '../gestures';
import { $t } from '../i18n';

/**
 * If something goes wrong inside one page (a drawing error, a loop of updates), only that page is built again a
 * moment later: the writing is saved in the note, so nothing is lost and the app does not stop.
 */
class PageGuard extends Component<{ children: ReactNode }, { n: number; bad: boolean }> {
  state = { n: 0, bad: false };
  private fails: number[] = [];
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) {
    console.warn('page error', e);
    const now = Date.now();
    this.fails = [...this.fails.filter((t) => now - t < 10000), now];
    // Three times in a few seconds: it would only fail again, so let the app's own error screen show it.
    if (this.fails.length >= 3) throw e;
    setTimeout(() => this.setState((s) => ({ n: s.n + 1, bad: false })), 50);
  }
  render() { return this.state.bad ? <div className="ink-sheet page-later" /> : <div key={this.state.n} style={{ display: 'contents' }}>{this.props.children}</div>; }
}

interface Props {
  block: InkBlockT;
  zoom: number;
  /** undo = the page and its strokes before this change (omitted for changes that should not be undoable). */
  onChange: (b: InkBlockT, undo?: { pageId: string; strokes: Stroke[]; items?: PageItem[] }, shift?: { pageId: string; dx: number; dy: number }) => void;
  onRemove: () => void;
  onActivate: () => void;
  onUndo: () => void;
  /** Note this block belongs to (for links). */
  noteId?: string;
  noteTitle?: string;
  /** 1.9.08: the typed blocks that come after a page ('' = before the first one). */
  between?: (pageId: string) => ReactNode;
}

/** Writing below this fraction of the last page adds a new blank page under it. */
const AUTO_PAGE_AT = 0.75;
/** Infinite canvas: writing this close to an edge (page units, ≈ 4 / 8 cm) makes room on that side. */
const EDGE_NEAR = 150, EDGE_FAR = 300, GROW = 800;


export const newPage = (infinite: boolean): InkPageT => ({ id: uid(), strokes: [], ...(infinite ? { height: 1100 } : {}) });

export default function InkBlock({ block: raw, zoom, onChange, onRemove, onActivate, onUndo, noteId, noteTitle, between }: Props) {
  const block = normInk(raw);
  const wrap = useRef<HTMLDivElement>(null);
  const [availW, setAvailW] = useState(0);
  const blockRef = useRef(block);
  blockRef.current = block;

  // The pages scroll across the whole width of the note (edge to edge), not only inside the text column:
  // zoomed in, no empty strips remain at the sides. At 100% the page still sits in the column.
  const [bleed, setBleed] = useState({ l: 0, r: 0 });
  useLayoutEffect(() => {
    const el = wrap.current!;
    const measure = () => {
      setAvailW(el.clientWidth);
      const pane = (el.closest('.editor') as HTMLElement | null)?.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const root = document.documentElement.classList;
      const minL = Math.max(pane?.left ?? 0, root.contains('bar-left') && !root.contains('reading') ? 62 : 0);
      const maxR = Math.min(pane?.right ?? innerWidth, innerWidth - (root.contains('bar-right') && !root.contains('reading') ? 62 : 0));
      const l = Math.max(0, Math.round(r.left - minL)), rr = Math.max(0, Math.round(maxR - r.right));
      setBleed((b) => (b.l === l && b.r === rr ? b : { l, r: rr }));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    addEventListener('resize', measure);
    const mo = new MutationObserver(measure);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => { ro.disconnect(); removeEventListener('resize', measure); mo.disconnect(); };
  }, []);

  const { w, h } = pageSize(block.format, block.landscape, block.custom);
  const infinite = block.format === 'infinite';
  // Pages of an imported PDF keep their own size; 100% = the widest page fills the available width.
  const pw = (p: InkPageT) => p.w ?? w;
  const ph = (p: InkPageT) => (infinite ? p.height ?? 1100 : p.h ?? h);
  const ew = (p: InkPageT) => pw(p) + (p.ext?.r ?? 0);
  const eh = (p: InkPageT) => ph(p) + (p.ext?.b ?? 0);
  const maxW = Math.max(...block.pages.map(pw));
  // The infinite canvas has no margins: it spans the whole width of the note, and growing does not shrink it.
  const fullW = infinite ? availW + bleed.l + bleed.r : availW;
  // Two or four pages at once: two columns; with four, two rows fit the screen's height too.
  const [view, setView] = useState(getPageView);
  useEffect(() => { const f = () => setView(getPageView()); addEventListener('page-view', f); return () => removeEventListener('page-view', f); }, []);
  const cols = infinite || view === 1 || block.pages.length < 2 ? 1 : 2;
  const GAP = 16;
  const maxH = Math.max(...block.pages.map(ph));
  const fit = cols === 1 ? fullW / (infinite ? w : maxW)
    : Math.min((fullW - GAP) / (2 * maxW), view === 4 ? (innerHeight - 170 - GAP) / (2 * maxH) : Infinity);
  const scale = availW ? fit * zoom : 0;
  // Side margins: at 100% the page sits in the text column; as it grows they shrink, and a page as wide as
  // the screen (or wider) touches both edges — no empty strip to scroll to sideways.
  // Free scrolling: wide empty margins on every side (in styles.css) let the page move past its edges.
  // The side margins below are written on the element and would cancel them, so they are left out then.
  const [free, setFree] = useState(() => getGestures().freeScroll);
  useEffect(() => { const f = () => setFree(getGestures().freeScroll); addEventListener('gestures-changed', f); return () => removeEventListener('gestures-changed', f); }, []);
  const side = free ? undefined : (() => {
    const pageW = Math.max(...block.pages.map(ew)) * scale, both = bleed.l + bleed.r;
    const slack = Math.max(0, availW + both - pageW);
    return both ? { paddingLeft: Math.min(bleed.l, (slack * bleed.l) / both), paddingRight: Math.min(bleed.r, (slack * bleed.r) / both) } : { paddingLeft: 0, paddingRight: 0 };
  })();
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  // After the canvas grew to the left / upwards, scroll by the same amount so the writing stays still.
  const moved = useRef<{ dx: number; dy: number } | null>(null);
  useLayoutEffect(() => {
    const m = moved.current;
    if (!m) return;
    moved.current = null;
    const pages = wrap.current?.querySelector<HTMLElement>('.ink-pages');
    if (!pages) return;
    if (m.dx) pages.scrollLeft += m.dx * scaleRef.current;
    if (m.dy) { const sc = scrollerOf(pages); if (sc) sc.scrollTop += m.dy * scaleRef.current; else window.scrollBy(0, m.dy * scaleRef.current); }
  }, [block]);
  // Only pages near the screen are really built (their canvases, PDF pictures and images take tens of MB each);
  // the others are empty sheets of the same size, so scrolling and page numbers stay exactly the same.
  // Built pages are kept a little longer than they are needed, so going back and forth does not rebuild them.
  const [near, setNear] = useState<Set<string>>(() => new Set(block.pages.slice(0, 3).map((p) => p.id)));
  useEffect(() => {
    const host = wrap.current;
    if (!host || !scale) return;
    const vh = innerHeight, vw = innerWidth;
    const want = new Set<string>(), keep = new Set<string>();
    const check = () => {
      want.clear(); keep.clear();
      host.querySelectorAll<HTMLElement>('.page-wrap').forEach((el) => {
        const r = el.getBoundingClientRect(), id = el.dataset.pageId!;
        if (r.bottom > -vh * 1.2 && r.top < vh * 2.2 && r.right > -vw && r.left < vw * 2) want.add(id);
        if (r.bottom > -vh * 3 && r.top < vh * 4) keep.add(id);
      });
      setNear((cur) => {
        let changed = false;
        const next = new Set<string>();
        for (const id of cur) if (keep.has(id)) next.add(id); else changed = true;
        for (const id of want) if (!next.has(id)) { next.add(id); changed = true; }
        return changed ? next : cur;
      });
    };
    let raf = 0;
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; check(); }); };
    check();
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('resize', onScroll);
    addEventListener('ink-relayout', onScroll);
    return () => { removeEventListener('scroll', onScroll, { capture: true }); removeEventListener('resize', onScroll); removeEventListener('ink-relayout', onScroll); cancelAnimationFrame(raf); };
  }, [scale, block.pages.length]);

  // Measuring tools follow the zoom, so their centimetres always match the sheet.
  useEffect(() => { if (scale > 0) setRuler({ pxPerMm: scale / MM_PER_UNIT }); }, [scale]);

  const setPage = (i: number, p: InkPageT, prev?: Stroke[], lastY?: number) => {
    const b = blockRef.current;
    // The page is found by its id: a late change (a timer of the page, e.g. the word check or straightening)
    // must not land on another page if pages were added, moved or deleted in the meantime.
    if (b.pages[i]?.id !== p.id) {
      const j = b.pages.findIndex((x) => x.id === p.id);
      if (j < 0) return;
      i = j;
    }
    let shift: { pageId: string; dx: number; dy: number } | undefined;
    if (infinite) {
      // Infinite canvas: writing near any edge makes room on that side (like the new page under a normal note).
      const box = contentBox(p);
      if (box) {
        let W = p.w ?? w, H = p.height ?? 1100;
        const dx = box.x0 < EDGE_NEAR ? GROW : 0, dy = box.y0 < EDGE_NEAR ? GROW : 0;
        if (box.x1 + dx > W + dx - EDGE_FAR) W += GROW;
        if (box.y1 + dy > H + dy - EDGE_FAR) H += GROW;
        if (dx || dy) {
          p = { ...p, strokes: shiftStrokes(p.strokes, dx, dy), items: shiftItems(p.items, dx, dy) };
          W += dx; H += dy;
          if (prev) prev = shiftStrokes(prev, dx, dy);
          shift = { pageId: p.id, dx, dy };
          moved.current = { dx, dy };
        }
        if (W !== (p.w ?? w) || H !== (p.height ?? 1100)) p = { ...p, w: W, height: H };
      }
    }
    let pages = b.pages.map((x, j) => (j === i ? p : x));
    if (lastY !== undefined) {
      if (!infinite && !p.bg && i === pages.length - 1 && lastY > ph(p) * AUTO_PAGE_AT) {
        // Writing in the last quarter of the last page: a blank page appears underneath.
        pages = [...pages, newPage(false)];
      }
    }
    // Undo restores the page's strokes and its objects (sticky notes, images, stickers) together.
    const prevItems = shift ? shiftItems(b.pages[i]?.items, shift.dx, shift.dy) : b.pages[i]?.items;
    // 1.9.08: two pages changed one after the other (the lasso moving something to another page) must both stay:
    // the second change starts from the first, not from the block of the last drawing.
    blockRef.current = { ...b, pages };
    onChange({ ...b, pages }, prev ? { pageId: p.id, strokes: prev, items: prevItems } : undefined, shift);
  };
  // Typed blocks between the pages: as wide as the text column, not as the enlarged page, and always in view when the
  // page is scrolled sideways (they are read and written at their own size).
  const gap = (pageId: string) => {
    const c = between?.(pageId);
    return c ? <div className="between-gap" style={{ width: availW, left: bleed.l, right: bleed.r }}>{c}</div> : null;
  };
  const deleteSheet = async () => { if (await confirmAsk($t("Eliminare questo foglio a mano?"))) onRemove(); };

  return (
    <div className={infinite ? 'block ink-block infinite' : 'block ink-block'} ref={wrap}>
      <div className="ink-pages" data-block={block.id} style={{ marginLeft: -bleed.l, marginRight: -bleed.r }}>
        <div className={cols > 1 ? 'ink-pages-inner cols' : 'ink-pages-inner'} style={infinite ? undefined : cols > 1 ? { gridTemplateColumns: `repeat(${cols}, max-content)`, columnGap: GAP } : side}>
          {scale > 0 && gap('')}
          {scale > 0 && block.pages.map((p, i) => (
            // 1.9.07: the empty sheets far from the screen are skipped by the browser when it paints (a 500-page PDF
            // scrolled and zoomed at 4–20 frames a second); their size stays exact, so nothing moves.
            <Fragment key={p.id}>
            <div className="page-wrap" data-page={i} data-page-id={p.id}
              style={!near.has(p.id) && !infinite ? { contentVisibility: 'auto', containIntrinsicSize: `${ew(p) * scale}px ${eh(p) * scale}px` } : undefined}>
              {!near.has(p.id) ? (
                <div className="ink-sheet page-later" style={{ width: ew(p) * scale, height: eh(p) * scale, ...(p.bg ? { background: '#fff' } : paperStyle(p.paper ?? block.paper, scale, { w: pw(p), h: ph(p) }, p.tpl)) }} />
              ) : <PageGuard key={p.id}><InkPage page={p} width={ew(p)} height={eh(p)} bgWidth={pw(p)} scale={scale} paper={p.paper ?? block.paper}
                layers={layersFor(block.layers!, p.id)}
                activeLayer={layersFor(block.layers!, p.id).some((l) => l.id === block.activeLayer) ? block.activeLayer! : 'base'}
                onChange={(np, prev, lastY) => setPage(i, np, prev, lastY)} onActivate={onActivate} onUndo={onUndo}
                linkInfo={noteId ? { note: noteId, page: p.id, label: `${noteTitle || $t('Nota')} · ${$t('p. {0}', [i + 1])}` } : undefined} /></PageGuard>}
            </div>
            {gap(p.id)}
            </Fragment>
          ))}
        </div>
      </div>
      {infinite && (
        <div className="page-foot">
          <button className="text-btn" onClick={() => setPage(0, { ...block.pages[0], height: (block.pages[0].height ?? 1100) + 800 })}><ArrowDownToLine size={16} /> {$t("Più spazio")}</button>
          <button className="icon small" onClick={deleteSheet} title={$t("Elimina foglio")} aria-label={$t("Elimina foglio")}><Trash2 size={16} /></button>
        </div>
      )}
    </div>
  );
}

/** Runs an instant S Pen action ("undo" or "previous tool"). */
export function runSPenAction(action: string, onUndo: () => void) {
  if (action === 'undo') onUndo();
  else if (action === 'previous') {
    const st = getTools();
    if (st.prevToolId && hasTool(st.prevToolId, st)) selectTool(st.prevToolId);
  }
}
