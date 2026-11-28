import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { convertFormat, db, hasInk, newInkBlock, normInk, noteText, purgeNotes, saveNote, uid, type Block, type ChecklistBlock, type InkBlock as InkBlockT, type Note } from '../db';
import { clampZoom, getZoomPrefs } from '../zoom';
import type { Stroke } from '../ink';
import { ArrowLeft, Hash, Palette, Pin, Trash2, X } from 'lucide-react';
import { COLORS } from './colors';
import InkBlock, { runSPenAction } from './InkBlock';
import { currentCase, onSPen } from '../ink';
import InkToolbar from './InkToolbar';

type UndoEntry = { blockId: string; pageId: string; strokes: Stroke[] };

export default function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const [note, setNote] = useState<Note | null>(null);
  const [panel, setPanel] = useState<'none' | 'color' | 'tags'>('none');
  const [activeInk, setActiveInk] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoEntry[]>([]);
  const [redo, setRedo] = useState<UndoEntry[]>([]);
  const pending = useRef<Note | null>(null);
  const undoRef = useRef<() => void>(() => {});
  const timer = useRef<number>();
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    db.notes.get(id).then((n) => setNote(n ?? null));
  }, [id]);

  const flush = () => {
    window.clearTimeout(timer.current);
    if (pending.current) { saveNote(pending.current); pending.current = null; }
  };
  // Save when leaving the editor or when the app goes to the background.
  useEffect(() => {
    const onHide = () => document.hidden && flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flush();
      // Don't keep notes that were opened and left empty.
      db.notes.get(id).then((n) => {
        if (n && !n.deletedAt && !n.purged && !n.title.trim() && !n.tags.length && !noteText(n).trim() && !hasInk(n)) {
          // Never synced yet: just drop it. Otherwise delete it everywhere.
          n.dirty && n.createdAt === n.updatedAt ? db.notes.delete(n.id) : purgeNotes([n]);
        }
      });
    };
  }, [id]);

  // S Pen button pressed (reported by the Android app): instant actions run once, here.
  useEffect(() => onSPen((down) => {
    const action = currentCase().spen;
    if (down && (action === 'undo' || action === 'previous')) runSPenAction(action, () => undoRef.current());
  }), []);

  // Two-finger pinch zooms the handwritten pages (unless the zoom is locked).
  const hasNote = !!note;
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    let start: { d: number; z: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && !getZoomPrefs().locked && (e.target as Element).closest?.('.ink-pages')) start = { d: dist(e.touches), z: zoomRef.current };
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      setZoom(clampZoom(start.z * (dist(e.touches) / start.d)));
    };
    const onEnd = (e: TouchEvent) => { if (e.touches.length < 2) start = null; };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart); el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd); el.removeEventListener('touchcancel', onEnd);
    };
  }, [hasNote]);

  const update = (patch: Partial<Note> | ((n: Note) => Partial<Note>)) => {
    setNote((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
      pending.current = next;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 400);
      return next;
    });
  };

  if (!note) return <div className="screen"><header className="bar"><button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button></header></div>;

  const setBlock = (i: number, b: Block) => update({ blocks: note.blocks.map((x, j) => (j === i ? b : x)) });
  const removeBlock = (i: number) => {
    const blocks = note.blocks.filter((_, j) => j !== i);
    update({ blocks: blocks.length ? blocks : [{ id: uid(), type: 'text', text: '' }] });
  };
  const addBlock = (b: Block) => update({ blocks: [...note.blocks, b] });

  // Ink changes arrive from pointer events, so update by id on the latest state.
  const setInk = (b: InkBlockT, u?: { pageId: string; strokes: Stroke[] }) => {
    update((n) => ({ blocks: n.blocks.map((x) => (x.id === b.id ? b : x)) }));
    if (u) { setUndo((s) => [...s.slice(-99), { blockId: b.id, ...u }]); setRedo([]); }
  };
  const swapStrokes = (from: UndoEntry[], to: (f: (e: UndoEntry[]) => UndoEntry[]) => void, setFrom: (f: (e: UndoEntry[]) => UndoEntry[]) => void) => {
    const e = from[from.length - 1];
    setFrom((s) => s.slice(0, -1));
    const raw = note.blocks.find((x) => x.id === e?.blockId);
    if (!e || !raw || raw.type !== 'ink') return;
    const blk = normInk(raw);
    const page = blk.pages.find((p) => p.id === e.pageId);
    if (!page) return;
    to((s) => [...s, { blockId: blk.id, pageId: page.id, strokes: page.strokes }]);
    const nb = { ...blk, pages: blk.pages.map((p) => (p.id === page.id ? { ...p, strokes: e.strokes } : p)) };
    update((n) => ({ blocks: n.blocks.map((x) => (x.id === blk.id ? nb : x)) }));
  };
  undoRef.current = () => swapStrokes(undo, setRedo, setUndo);
  const inkBlocks = note.blocks.filter((b): b is InkBlockT => b.type === 'ink');
  const curRaw = inkBlocks.find((b) => b.id === activeInk) ?? inkBlocks[0];
  const currentInk = curRaw && normInk(curRaw);

  const toTrash = async () => {
    flush();
    await saveNote({ ...note, deletedAt: Date.now() });
    onBack();
  };
  const deleteForever = async () => {
    if (!confirm('Eliminare definitivamente questa nota?')) return;
    pending.current = null;
    await purgeNotes([note]);
    onBack();
  };

  const inTrash = !!note.deletedAt;

  return (
    <div className={`screen editor c-${note.color}`}>
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button>
        <span className="spacer" />
        {inTrash ? (
          <>
            <button className="text-btn" onClick={() => update({ deletedAt: null })}>Ripristina</button>
            <button className="text-btn danger" onClick={deleteForever}>Elimina</button>
          </>
        ) : (
          <>
            <button className={note.pinned ? 'icon on' : 'icon'} onClick={() => update({ pinned: !note.pinned })} title="Fissa in alto" aria-label="Fissa in alto"><Pin size={20} fill={note.pinned ? 'currentColor' : 'none'} /></button>
            <button className="icon" onClick={() => setPanel(panel === 'color' ? 'none' : 'color')} title="Colore" aria-label="Colore"><Palette size={20} /></button>
            <button className="icon" onClick={() => setPanel(panel === 'tags' ? 'none' : 'tags')} title="Etichette" aria-label="Etichette"><Hash size={20} /></button>
            <button className="icon" onClick={toTrash} title="Sposta nel cestino" aria-label="Sposta nel cestino"><Trash2 size={20} /></button>
          </>
        )}
      </header>

      {panel === 'color' && (
        <div className="panel colors">
          {COLORS.map((c) => (
            <button key={c.id} className={`swatch c-${c.id}${note.color === c.id ? ' on' : ''}`} title={c.label} aria-label={c.label} onClick={() => update({ color: c.id })} />
          ))}
        </div>
      )}
      {panel === 'tags' && <TagPanel tags={note.tags} onChange={(tags) => update({ tags })} />}

      <main className="page" ref={mainRef}>
        <input className="title" placeholder="Titolo" value={note.title} onChange={(e) => update({ title: e.target.value })} />
        {note.blocks.map((b, i) =>
          b.type === 'text' ? (
            <AutoText key={b.id} value={b.text} autoFocus={note.blocks.length === 1 && !note.title && !b.text}
              onChange={(text) => setBlock(i, { ...b, text })}
              onRemove={note.blocks.length > 1 ? () => removeBlock(i) : undefined} />
          ) : b.type === 'ink' ? (
            <InkBlock key={b.id} block={b} zoom={zoom} onChange={setInk} onRemove={() => removeBlock(i)} onActivate={() => setActiveInk(b.id)} onUndo={() => undoRef.current()} />
          ) : (
            <Checklist key={b.id} block={b} onChange={(nb) => setBlock(i, nb)} onRemove={() => removeBlock(i)} />
          ),
        )}
        {!inTrash && (
          <div className="add-row">
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'text', text: '' })}>+ Testo</button>
            <button className="text-btn" onClick={() => addBlock({ id: uid(), type: 'checklist', items: [{ id: uid(), text: '', done: false }] })}>+ Checklist</button>
            <button className="text-btn" onClick={() => { const b = newInkBlock(); addBlock(b); setActiveInk(b.id); }}>+ A mano</button>
          </div>
        )}
        <p className="muted small">Modificata {new Date(note.updatedAt).toLocaleString('it-IT')}</p>
      </main>
      {!inTrash && currentInk && (
        <InkToolbar sheet={currentInk} onSheet={(paper, format, landscape) => setInk(format === currentInk.format && landscape === !!currentInk.landscape ? { ...currentInk, paper } : { ...convertFormat(currentInk, format, landscape), paper })}
          zoom={zoom} onZoom={(z) => setZoom(clampZoom(z))}
          canUndo={undo.length > 0} canRedo={redo.length > 0}
          onUndo={() => undoRef.current()} onRedo={() => swapStrokes(redo, setUndo, setRedo)} />
      )}
    </div>
  );
}

function AutoText({ value, onChange, onRemove, autoFocus }: { value: string; onChange: (v: string) => void; onRemove?: () => void; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  }, [value]);
  return (
    <div className="block">
      <textarea ref={ref} className="text-block" rows={1} placeholder="Scrivi qui…" value={value} autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Backspace' && !value && onRemove) { e.preventDefault(); onRemove(); } }} />
    </div>
  );
}

function Checklist({ block, onChange, onRemove }: { block: ChecklistBlock; onChange: (b: ChecklistBlock) => void; onRemove: () => void }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const setItems = (items: ChecklistBlock['items']) => onChange({ ...block, items });
  const ordered = [...block.items.filter((i) => !i.done), ...block.items.filter((i) => i.done)];

  return (
    <div className="block checklist">
      {ordered.map((it) => (
        <div key={it.id} className={it.done ? 'check done' : 'check'}>
          <input type="checkbox" checked={it.done} aria-label="Fatto"
            onChange={() => setItems(block.items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))} />
          <input className="check-text" value={it.text} placeholder="Elemento" autoFocus={focusId === it.id}
            onChange={(e) => setItems(block.items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const nid = uid();
                const idx = block.items.findIndex((x) => x.id === it.id);
                const items = [...block.items];
                items.splice(idx + 1, 0, { id: nid, text: '', done: false });
                setFocusId(nid);
                setItems(items);
              } else if (e.key === 'Backspace' && !it.text) {
                e.preventDefault();
                const items = block.items.filter((x) => x.id !== it.id);
                items.length ? setItems(items) : onRemove();
              }
            }} />
          <button className="icon small" aria-label="Rimuovi" onClick={() => {
            const items = block.items.filter((x) => x.id !== it.id);
            items.length ? setItems(items) : onRemove();
          }}><X size={16} /></button>
        </div>
      ))}
      <button className="text-btn" onClick={() => { const nid = uid(); setFocusId(nid); setItems([...block.items, { id: nid, text: '', done: false }]); }}>+ Elemento</button>
    </div>
  );
}

function TagPanel({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [v, setV] = useState('');
  const add = () => {
    const t = v.trim().replace(/^#/, '').toLowerCase();
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setV('');
  };
  return (
    <div className="panel tags">
      {tags.map((t) => (
        <button key={t} className="chip on" onClick={() => onChange(tags.filter((x) => x !== t))} title="Rimuovi">#{t} <X size={12} /></button>
      ))}
      <input placeholder="Nuova etichetta" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} onBlur={add} />
    </div>
  );
}
