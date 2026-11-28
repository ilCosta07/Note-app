import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownToLine, FilePlus2, Trash2 } from 'lucide-react';
import { normInk, uid, type InkBlock as InkBlockT, type InkPage as InkPageT } from '../db';
import { currentCase, getTools, selectTool, type Stroke } from '../ink';
import { pageSize } from '../paper';
import InkPage from './InkPage';

interface Props {
  block: InkBlockT;
  zoom: number;
  /** undo = the page and its strokes before this change (omitted for changes that should not be undoable). */
  onChange: (b: InkBlockT, undo?: { pageId: string; strokes: Stroke[] }) => void;
  onRemove: () => void;
  onActivate: () => void;
  onUndo: () => void;
}

export default function InkBlock({ block: raw, zoom, onChange, onRemove, onActivate, onUndo }: Props) {
  const block = normInk(raw);
  const wrap = useRef<HTMLDivElement>(null);
  const [availW, setAvailW] = useState(0);
  const blockRef = useRef(block);
  blockRef.current = block;

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setAvailW(el.clientWidth));
    ro.observe(el);
    setAvailW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const { w, h } = pageSize(block.format, block.landscape);
  const infinite = block.format === 'infinite';
  // 100% = the page fills the available width.
  const scale = availW ? (availW / w) * zoom : 0;

  const setPage = (i: number, p: InkPageT, prev?: Stroke[]) => {
    const b = blockRef.current;
    onChange({ ...b, pages: b.pages.map((x, j) => (j === i ? p : x)) }, prev ? { pageId: p.id, strokes: prev } : undefined);
  };
  const insertPage = (at: number) => {
    const pages = [...block.pages];
    pages.splice(at, 0, { id: uid(), strokes: [], ...(infinite ? { height: 1100 } : {}) });
    onChange({ ...block, pages });
  };
  const deletePage = (i: number) => {
    if (block.pages.length === 1) { if (confirm('Eliminare questo foglio a mano?')) onRemove(); return; }
    if (block.pages[i].strokes.length && !confirm(`Eliminare la pagina ${i + 1}?`)) return;
    onChange({ ...block, pages: block.pages.filter((_, j) => j !== i) });
  };

  return (
    <div className="block ink-block" ref={wrap}>
      <div className="ink-pages">
        {scale > 0 && block.pages.map((p, i) => (
          <div key={p.id} className="page-wrap">
            <InkPage page={p} width={w} height={infinite ? p.height ?? 1100 : h} scale={scale} paper={block.paper} grows={infinite}
              onChange={(np, prev) => setPage(i, np, prev)} onActivate={onActivate} onUndo={onUndo} />
            <div className="page-foot" style={{ width: Math.min(w * scale, availW) }}>
              {!infinite && <span className="muted small">Pagina {i + 1} di {block.pages.length}</span>}
              <span className="spacer" />
              {infinite ? (
                <button className="text-btn" onClick={() => setPage(i, { ...p, height: (p.height ?? 1100) + 600 })}><ArrowDownToLine size={16} /> Più spazio</button>
              ) : (
                <button className="text-btn" onClick={() => insertPage(i + 1)} title="Aggiungi una pagina dopo questa"><FilePlus2 size={16} /> Pagina</button>
              )}
              <button className="icon small" onClick={() => deletePage(i)} title={block.pages.length > 1 ? 'Elimina pagina' : 'Elimina foglio'} aria-label="Elimina pagina"><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </div>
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
