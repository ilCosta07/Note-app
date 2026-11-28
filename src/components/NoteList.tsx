import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, hasInk, matches, newNote, noteText, openNote, purgeNotes, saveNote, type Note, type NoteKind } from '../db';
import { getSecureConfig, lock, useSecure } from '../secure';
import { SecureSettings } from './SecureView';
import { Timer as TimerIcon, CalendarDays, ChevronRight, FolderPlus, Palette, Pencil, ArrowLeft, FileUp, FileText, LayoutTemplate, ListChecks, Lock, PenLine, Pin, Plus, Settings, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react';
import { getDefaultSheet, PAGE_FORMATS, PAPER_PRESETS, paperLabel, paperStyle, type PaperSpec } from '../paper';
import { SheetEditor } from './PaperEditor';
import { newInkBlock } from '../db';
import { TEMPLATES } from '../templates';
import InkThumb from './InkThumb';
import { useSync } from '../sync';
import { createAgenda } from '../agenda';
import { getOrgs, childrenOf, FOLDER_COLORS, pathOf, saveFolder, subtree, useOrgs, type Folder } from '../orgs';
import FolderIcon from './FolderIcon';
import { FolderCard, FolderSheet, TagSheet } from './Folders';
import type { InkBlock } from '../db';
import type { View } from '../App';

export default function NoteList({ trash, secure = false, folder = null, go, onBack }: { trash: boolean; secure?: boolean; folder?: string | null; go: (v: View) => void; onBack: () => void }) {
  const orgs = useOrgs();
  const [pdfOnly, setPdfOnly] = useState(false);
  const [editFolder, setEditFolder] = useState<Folder | null>(null);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [secSettings, setSecSettings] = useState(false);
  const sync = useSync();
  const { config } = useSecure();
  const stored = useLiveQuery(() => db.notes.toArray(), []) ?? [];
  // Secure notes never appear outside the secure folder (not even in search); inside it, encrypted ones are decrypted.
  const [opened, setOpened] = useState(new Map<string, Note>());
  useEffect(() => {
    if (!secure) return;
    let alive = true;
    (async () => {
      const m = new Map<string, Note>();
      for (const n of stored) if (n.secure && n.enc) { try { m.set(n.id, await openNote(n)); } catch { /* locked */ } }
      if (alive) setOpened(m);
    })();
    return () => { alive = false; };
  }, [stored, secure]);
  const all = stored.filter((n) => !!n.secure === secure).map((n) => opened.get(n.id) ?? n);

  // Hidden ways to open the secure folder, as chosen inside the folder.
  const taps = useRef<number[]>([]);
  const press = useRef<number>();
  const openSecure = () => go({ name: 'secure' });
  const titleDown = () => { if (config?.access.longpress) press.current = window.setTimeout(openSecure, 2000); };
  const titleUp = () => {
    clearTimeout(press.current);
    if (!config?.access.taps) return;
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 2500), now];
    if (taps.current.length >= 5) { taps.current = []; openSecure(); }
  };
  const onSearch = (v: string) => {
    const code = getSecureConfig()?.access.code;
    if (!secure && code && v.trim().toLowerCase() === code.toLowerCase()) { setQ(''); openSecure(); return; }
    setQ(v);
  };

  const tags = useMemo(
    () => [...new Set(all.filter((n) => !n.deletedAt && !n.purged).flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b)),
    [all],
  );

  // Searching, filtering by tag or by PDF looks everywhere; otherwise the list shows the current folder.
  const flat = !!q || !!tag || pdfOnly || trash || secure;
  const known = new Set(orgs.folders.map((f) => f.id));
  const notes = all
    .filter((n) => !n.purged && (trash ? !!n.deletedAt : !n.deletedAt))
    .filter((n) => flat || (folder ? n.folder === folder : !n.folder || !known.has(n.folder)))
    .filter((n) => !tag || n.tags.includes(tag))
    .filter((n) => !pdfOnly || n.blocks.some((b) => b.type === 'ink' && (b as InkBlock).pages?.some((p) => p.bg)))
    .filter((n) => matches(n, q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

  const [menu, setMenu] = useState<'closed' | 'main' | 'paper' | 'template' | 'custom'>('closed');
  const [tagSheet, setTagSheet] = useState(false);
  const newFolder = () => {
    setMenu('closed');
    const name = prompt(folder ? 'Nome della sottocartella (o sezione)' : 'Nome della cartella (o quaderno)');
    if (!name) return;
    saveFolder({ id: crypto.randomUUID(), name, parent: folder, color: FOLDER_COLORS[orgs.folders.length % FOLDER_COLORS.length], icon: 'folder', cover: 'plain', order: Date.now() });
  };
  const [custom, setCustom] = useState(getDefaultSheet());

  const create = async (kind: NoteKind, paper?: PaperSpec, made?: Note) => {
    setMenu('closed');
    const n = made ?? newNote(kind, paper);
    if (secure) { n.secure = true; n.encrypt = !!config?.encryptNew; }
    if (tag && !n.tags.includes(tag)) n.tags = [...n.tags, tag];
    if (folder) n.folder = folder;
    await saveNote(n);
    go({ name: 'edit', id: n.id, secure });
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const officeInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const importPdf = async (file: File) => {
    setMenu('closed');
    setBusy('Importo il PDF…');
    try {
      const { addFile, getPdf, pdfPageSizes } = await import('../files');
      const hash = await addFile(file, 'application/pdf');
      const doc = await getPdf(hash);
      if (!doc) throw new Error('il file non sembra un PDF valido');
      const sizes = await pdfPageSizes(doc);
      const ptPerUnit = (210 / 800) * (72 / 25.4);
      const blk = newInkBlock({ kind: 'blank', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, 'custom', false,
        { w: Math.round((sizes[0].w / 72) * 25.4), h: Math.round((sizes[0].h / 72) * 25.4) });
      blk.pages = sizes.map((sz, i) => ({ id: crypto.randomUUID(), strokes: [], bg: { file: hash, page: i + 1 }, w: sz.w / ptPerUnit, h: sz.h / ptPerUnit }));
      // The PDF's own text, so the note can be found by searching for words in it.
      const { pdfText } = await import('../textrec');
      for (let i = 0; i < blk.pages.length; i++) { setBusy(`Leggo il testo… ${i + 1}/${blk.pages.length}`); blk.pages[i].text = (await pdfText(hash, i + 1, blk.pages[i].w!).catch(() => '')).slice(0, 20000); }
      setBusy('');
      await create('text', undefined, { ...newNote(), title: file.name.replace(/\.pdf$/i, ''), blocks: [blk] });
    } catch (e) {
      setBusy('Impossibile importare: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  const emptyTrash = async () => {
    if (!confirm('Eliminare definitivamente tutte le note nel cestino?')) return;
    await purgeNotes(notes);
  };

  return (
    <div className="screen">
      <header className="bar">
        {secure && !trash ? (
          <>
            <button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button>
            <span className="app-title secure-badge"><ShieldCheck size={18} /> Cartella sicura</span>
            <input className="search" type="search" placeholder="Cerca" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="icon" onClick={() => go({ name: 'list', trash: true, secure: true })} aria-label="Cestino" title="Cestino"><Trash2 size={20} /></button>
            <button className="icon" onClick={() => setSecSettings(!secSettings)} aria-label="Impostazioni cartella" title="Impostazioni cartella"><Settings size={20} /></button>
            <button className="icon" onClick={() => lock()} aria-label="Blocca" title="Blocca"><Lock size={20} /></button>
          </>
        ) : trash ? (
          <>
            <button className="icon" onClick={onBack} aria-label="Indietro"><ArrowLeft size={22} /></button>
            <h1>Cestino</h1>
            {notes.length > 0 && <button className="text-btn" onClick={emptyTrash}>Svuota</button>}
          </>
        ) : (
          <>
            <span className="app-title" onPointerDown={titleDown} onPointerUp={titleUp} onPointerLeave={() => clearTimeout(press.current)} onContextMenu={(e) => e.preventDefault()}>Note</span>
            <input className="search" type="search" placeholder="Cerca nelle note" value={q} onChange={(e) => onSearch(e.target.value)} />
            {config?.access.visible && <button className="icon" onClick={openSecure} aria-label="Cartella sicura" title="Cartella sicura"><ShieldCheck size={20} /></button>}
            {sync.state !== 'off' && (
              <span className={`sync-dot s-${sync.state}`} title={SYNC_LABEL[sync.state]} aria-label={SYNC_LABEL[sync.state]} />
            )}
            <button className="icon" onClick={() => dispatchEvent(new Event('open-timer'))} aria-label="Timer di studio" title="Timer di studio"><TimerIcon size={20} /></button>
            <button className="icon" onClick={() => go({ name: 'list', trash: true })} aria-label="Cestino" title="Cestino"><Trash2 size={20} /></button>
            <button className="icon" onClick={() => go({ name: 'settings' })} aria-label="Impostazioni" title="Impostazioni"><Settings size={20} /></button>
          </>
        )}
      </header>

      {!trash && !secure && folder && (
        <nav className="crumbs">
          <button onClick={() => go({ name: 'list' })}>Note</button>
          {pathOf(folder).map((f) => <span key={f.id}><ChevronRight size={14} /><button onClick={() => go({ name: 'list', folder: f.id })}>{f.name}</button></span>)}
          <button className="icon small" onClick={() => setEditFolder(orgs.folders.find((f) => f.id === folder) ?? null)} aria-label="Modifica cartella" title="Modifica cartella"><Pencil size={15} /></button>
        </nav>
      )}
      {!trash && (tags.length > 0 || !secure) && (
        <div className="chips">
          <button className={!tag && !pdfOnly ? 'chip on' : 'chip'} onClick={() => { setTag(null); setPdfOnly(false); }}>Tutte</button>
          {!secure && <button className={pdfOnly ? 'chip on' : 'chip'} onClick={() => setPdfOnly(!pdfOnly)}><FileText size={13} /> PDF</button>}
          {tags.map((t) => {
            const m = orgs.tags[t];
            return (
              <button key={t} className={tag === t ? 'chip on' : 'chip'} style={m ? { borderColor: m.color, ...(tag === t ? { background: m.color, color: '#fff' } : {}) } : undefined} onClick={() => setTag(tag === t ? null : t)}>
                {m?.icon ? <FolderIcon name={m.icon} size={13} /> : '#'}{t}
              </button>
            );
          })}
          {tags.length > 0 && !secure && <button className="chip ghost" onClick={() => setTagSheet(true)} title="Colori e icone delle etichette"><Palette size={13} /></button>}
        </div>
      )}
      {tagSheet && <TagSheet tags={tags} onClose={() => setTagSheet(false)} />}
      {editFolder && <FolderSheet folder={editFolder} notes={all} onClose={() => setEditFolder(null)} onDeleted={() => { setEditFolder(null); go({ name: 'list', folder: editFolder.parent ?? undefined }); }} />}

      <input ref={officeInput} type="file" accept=".docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          setMenu('closed'); setBusy('Importo il file…');
          try { const { importOffice } = await import('../officeimport'); const n = await importOffice(f, setBusy); setBusy(''); await create('text', undefined, n); }
          catch (err) { setBusy('Impossibile importare: ' + (err instanceof Error ? err.message : String(err))); }
        }} />
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importPdf(f); }} />
      {busy && <p className="toast busy" onClick={() => setBusy('')}>{busy}</p>}
      {secSettings && <SecureSettings onClose={() => setSecSettings(false)} />}
      <main className="grid">
        {!flat && childrenOf(folder).map((f) => (
          <FolderCard key={f.id} f={f} count={all.filter((n) => !n.deletedAt && !n.purged && n.folder && subtree(f.id).has(n.folder)).length}
            onOpen={() => go({ name: 'list', folder: f.id })} onEdit={() => setEditFolder(f)} />
        ))}
        {notes.length === 0 && (flat || childrenOf(folder).length === 0) && (
          <p className="empty">{trash ? 'Il cestino è vuoto.' : q || tag ? 'Nessuna nota trovata.' : secure ? 'La cartella sicura è vuota. Tocca + per creare una nota, oppure spostaci una nota esistente dal suo menu.' : 'Nessuna nota. Tocca + per crearne una.'}</p>
        )}
        {notes.map((n) => <Card key={n.id} note={n} trash={trash} onOpen={() => go({ name: 'edit', id: n.id, secure })} />)}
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
                <button onClick={() => fileInput.current?.click()}><FileUp size={20} /><span className="mi">Importa PDF<small>Per scriverci sopra</small></span></button>
                <button onClick={() => officeInput.current?.click()}><FileUp size={20} /><span className="mi">Importa Word o PowerPoint<small>Pagine e diapositive su cui scrivere</small></span></button>
                <button onClick={() => { const y = Number(prompt('Anno dell\'agenda', String(new Date().getFullYear() + (new Date().getMonth() > 8 ? 1 : 0)))); if (y > 1900 && y < 2200) create('text', undefined, createAgenda(y)); }}><CalendarDays size={20} /><span className="mi">Agenda collegata<small>Anno, mesi e settimane collegati</small></span></button>
                {!secure && <button onClick={newFolder}><FolderPlus size={20} /><span className="mi">{folder ? 'Nuova sottocartella o sezione' : 'Nuova cartella o quaderno'}</span></button>}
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
        {note.tags.map((t) => { const m = getOrgs().tags[t]; return <span key={t} className="tag" style={m ? { background: m.color, color: '#fff' } : undefined}>#{t}</span>; })}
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
