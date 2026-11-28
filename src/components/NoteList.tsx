import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, hasInk, matches, newNote, noteText, purgeNotes, saveNote, type Note, type NoteKind } from '../db';
import { ArrowLeft, FileText, LayoutTemplate, ListChecks, PenLine, Pin, Plus, Settings, SlidersHorizontal, Trash2 } from 'lucide-react';
import { getDefaultSheet, PAGE_FORMATS, PAPER_PRESETS, paperLabel, paperStyle, type PaperSpec } from '../paper';
import { SheetEditor } from './PaperEditor';
import { newInkBlock } from '../db';
import { TEMPLATES } from '../templates';
import InkThumb from './InkThumb';
import { useSync } from '../sync';
import type { View } from '../App';

export default function NoteList({ trash, go, onBack }: { trash: boolean; go: (v: View) => void; onBack: () => void }) {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const sync = useSync();
  const all = useLiveQuery(() => db.notes.toArray(), []) ?? [];

  const tags = useMemo(
    () => [...new Set(all.filter((n) => !n.deletedAt && !n.purged).flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b)),
    [all],
  );

  const notes = all
    .filter((n) => !n.purged && (trash ? !!n.deletedAt : !n.deletedAt))
    .filter((n) => !tag || n.tags.includes(tag))
    .filter((n) => matches(n, q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

  const [menu, setMenu] = useState<'closed' | 'main' | 'paper' | 'template' | 'custom'>('closed');
  const [custom, setCustom] = useState(getDefaultSheet());

  const create = async (kind: NoteKind, paper?: PaperSpec, made?: Note) => {
    setMenu('closed');
    const n = made ?? newNote(kind, paper);
    if (tag && !n.tags.includes(tag)) n.tags = [...n.tags, tag];
    await db.notes.put(n);
    go({ name: 'edit', id: n.id });
  };

  const emptyTrash = async () => {
    if (!confirm('Eliminare definitivamente tutte le note nel cestino?')) return;
    await purgeNotes(notes);
  };

  return (
    <div className="screen">
      <header className="bar">
        {trash ? (
          <>
            <button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button>
            <h1>Cestino</h1>
            {notes.length > 0 && <button className="text-btn" onClick={emptyTrash}>Svuota</button>}
          </>
        ) : (
          <>
            <input className="search" type="search" placeholder="Cerca nelle note" value={q} onChange={(e) => setQ(e.target.value)} />
            {sync.state !== 'off' && (
              <span className={`sync-dot s-${sync.state}`} title={SYNC_LABEL[sync.state]} aria-label={SYNC_LABEL[sync.state]} />
            )}
            <button className="icon" onClick={() => go({ name: 'list', trash: true })} aria-label="Cestino" title="Cestino"><Trash2 size={20} /></button>
            <button className="icon" onClick={() => go({ name: 'settings' })} aria-label="Impostazioni" title="Impostazioni"><Settings size={20} /></button>
          </>
        )}
      </header>

      {!trash && tags.length > 0 && (
        <div className="chips">
          <button className={!tag ? 'chip on' : 'chip'} onClick={() => setTag(null)}>Tutte</button>
          {tags.map((t) => (
            <button key={t} className={tag === t ? 'chip on' : 'chip'} onClick={() => setTag(tag === t ? null : t)}>#{t}</button>
          ))}
        </div>
      )}

      <main className="grid">
        {notes.length === 0 && (
          <p className="empty">{trash ? 'Il cestino è vuoto.' : q || tag ? 'Nessuna nota trovata.' : 'Nessuna nota. Tocca + per crearne una.'}</p>
        )}
        {notes.map((n) => <Card key={n.id} note={n} trash={trash} onOpen={() => go({ name: 'edit', id: n.id })} />)}
      </main>

      {!trash && menu !== 'closed' && (
        <div className="fab-backdrop" onClick={() => setMenu('closed')}>
          <div className="fab-menu" onClick={(e) => e.stopPropagation()}>
            {menu === 'main' && (
              <>
                <button onClick={() => create('ink')}><PenLine size={20} /><span className="mi">Nota a mano<small>{sheetLabel()}</small></span></button>
                <button onClick={() => setMenu('paper')}><SlidersHorizontal size={20} /><span className="mi">Nota a mano: scegli foglio…</span></button>
                <button onClick={() => create('text')}><FileText size={20} /><span className="mi">Nota di testo</span></button>
                <button onClick={() => create('checklist')}><ListChecks size={20} /><span className="mi">Checklist</span></button>
                <button onClick={() => setMenu('template')}><LayoutTemplate size={20} /><span className="mi">Da modello…</span></button>
              </>
            )}
            {menu === 'paper' && (
              <>
                <p className="menu-title">Scegli il foglio</p>
                {PAPER_PRESETS.map((p) => (
                  <button key={p.label} onClick={() => create('ink', p.spec)}><span className="paper-sample" style={paperStyle(p.spec, 0.2)} /><span className="mi">{p.label}</span></button>
                ))}
                <button onClick={() => setMenu('custom')}><SlidersHorizontal size={20} /><span className="mi">Personalizza…</span></button>
              </>
            )}
            {menu === 'custom' && (
              <div className="custom-paper">
                <SheetEditor paper={custom.paper} format={custom.format} landscape={custom.landscape} custom={custom.custom} onChange={(paper, format, landscape, c) => setCustom({ paper, format, landscape, custom: c })} />
                <button className="btn primary" onClick={() => create('text', undefined, { ...newNote(), blocks: [newInkBlock(custom.paper, custom.format, custom.landscape, custom.custom)] })}>Crea nota</button>
              </div>
            )}
            {menu === 'template' && (
              <>
                <p className="menu-title">Scegli un modello</p>
                {TEMPLATES.map((t) => (
                  <button key={t.id} onClick={() => create('text', undefined, t.make())}><t.icon size={20} /><span className="mi">{t.label}</span></button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
      {!trash && (
        <button className={menu !== 'closed' ? 'fab open' : 'fab'} onClick={() => setMenu(menu === 'closed' ? 'main' : 'closed')} aria-label="Nuova nota"><Plus size={30} /></button>
      )}
    </div>
  );
}

function Card({ note, trash, onOpen }: { note: Note; trash: boolean; onOpen: () => void }) {
  const checklists = note.blocks.filter((b) => b.type === 'checklist').flatMap((b) => (b.type === 'checklist' ? b.items : []));
  const done = checklists.filter((i) => i.done).length;
  const preview = noteText(note).trim().slice(0, 220);
  return (
    <article className={`card c-${note.color}`} onClick={onOpen}>
      {note.pinned && <span className="pin-mark" title="Fissata"><Pin size={14} fill="currentColor" /></span>}
      {note.title && <h2>{note.title}</h2>}
      {preview && <p>{preview}</p>}
      <InkThumb note={note} />
      {!note.title && !preview && !hasInk(note) && <p className="muted">Nota vuota</p>}
      <footer>
        {checklists.length > 0 && <span className="muted check-count"><ListChecks size={13} /> {done}/{checklists.length}</span>}
        {note.tags.map((t) => <span key={t} className="tag">#{t}</span>)}
        {trash && (
          <button className="text-btn" onClick={(e) => { e.stopPropagation(); saveNote({ ...note, deletedAt: null }); }}>Ripristina</button>
        )}
      </footer>
    </article>
  );
}

const SYNC_LABEL = { off: '', syncing: 'Sincronizzazione…', ok: 'Sincronizzato', offline: 'Offline: sincronizzo appena torna la rete', error: 'Errore di sincronizzazione' };

function sheetLabel() {
  const d = getDefaultSheet();
  const f = PAGE_FORMATS.find((x) => x.id === d.format)!;
  return `${f.id === 'custom' && d.custom ? `${d.custom.w}×${d.custom.h} mm` : f.label}${d.landscape ? ' orizzontale' : ''} · ${paperLabel(d.paper)}`;
}
