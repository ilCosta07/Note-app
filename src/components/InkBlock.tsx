import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Trash2 } from 'lucide-react';
import { normInk, uid, type InkBlock as InkBlockT, type InkPage as InkPageT, type PageItem } from '../db';
import { MM_PER_UNIT, currentCase, getTools, layersFor, selectTool, contentBox, shiftItems, shiftStrokes, type Stroke } from '../ink';
import { scrollerOf } from '../scroll';
import { setRuler } from '../ruler';
import { pageSize } from '../paper';
import InkPage from './InkPage';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';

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
}

/** Writing below this fraction of the last page adds a new blank page under it. */
const AUTO_PAGE_AT = 0.75;
/** Infinite canvas: writing this close to an edge (page units, ≈ 4 / 8 cm) makes room on that side. */
const EDGE_NEAR = 150, EDGE_FAR = 300, GROW = 800;


export const newPage = (infinite: boolean): InkPageT => ({ id: uid(), strokes: [], ...(infinite ? { height: 1100 } : {}) });

export default function InkBlock({ block: raw, zoom, onChange, onRemove, onActivate, onUndo, noteId, noteTitle }: Props) {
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
  const scale = availW ? (fullW / (infinite ? w : maxW)) * zoom : 0;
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
  // Measuring tools follow the zoom, so their centimetres always match the sheet.
  useEffect(() => { if (scale > 0) setRuler({ pxPerMm: scale / MM_PER_UNIT }); }, [scale]);

  const setPage = (i: number, p: InkPageT, prev?: Stroke[], lastY?: number) => {
    const b = blockRef.current;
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
    onChange({ ...b, pages }, prev ? { pageId: p.id, strokes: prev, items: prevItems } : undefined, shift);
  };
  const deleteSheet = async () => { if (await confirmAsk($t("Eliminare questo foglio a mano?"))) onRemove(); };

  return (
    <div className={infinite ? 'block ink-block infinite' : 'block ink-block'} ref={wrap}>
      <div className="ink-pages" data-block={block.id} style={{ marginLeft: -bleed.l, marginRight: -bleed.r }}>
        <div className="ink-pages-inner" style={infinite ? undefined : { paddingLeft: bleed.l, paddingRight: bleed.r }}>
          {scale > 0 && block.pages.map((p, i) => (
            <div key={p.id} className="page-wrap" data-page={i} data-page-id={p.id}>
              <InkPage page={p} width={ew(p)} height={eh(p)} bgWidth={pw(p)} scale={scale} paper={block.paper}
                layers={layersFor(block.layers!, p.id)}
                activeLayer={layersFor(block.layers!, p.id).some((l) => l.id === block.activeLayer) ? block.activeLayer! : 'base'}
                onChange={(np, prev, lastY) => setPage(i, np, prev, lastY)} onActivate={onActivate} onUndo={onUndo}
                linkInfo={noteId ? { note: noteId, page: p.id, label: `${noteTitle || $t('Nota')} · ${$t('p. {0}', [i + 1])}` } : undefined} />
            </div>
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
    if (st.prevToolId && currentCase(st).tools.some((x) => x.id === st.prevToolId)) selectTool(st.prevToolId);
  }
}
