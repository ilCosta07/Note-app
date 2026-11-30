import { Component, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, hasInk, matches, newNote, noteText, openNote, purgeNotes, saveNote, type Note, type NoteKind } from '../db';
import { getSecureConfig, lock, useSecure } from '../secure';
import { SecureSettings } from './SecureView';
import { Home, LayoutGrid, List, Type, Zap, Timer as TimerIcon, CalendarDays, ChevronRight, FolderPlus, Palette, Pencil, ArrowLeft, FileUp, FileText, LayoutTemplate, ListChecks, Lock, PenLine, Pin, Plus, Settings, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react';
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
import { maybeTour } from './Tutorial';
import type { InkBlock } from '../db';
import type { View } from '../App';
import { ask, confirmAsk } from '../dialogs';
import { $t, locale } from '../i18n';

export default function NoteList({ trash, secure = false, folder = null, go, onBack }: { trash: boolean; secure?: boolean; folder?: string | null; go: (v: View) => void; onBack: () => void }) {
  const orgs = useOrgs();
  // What kind of notes to show, in which order and how (remembered on this device).
  const [kind, setKind] = useState<'all' | 'ink' | 'text' | 'pdf'>('all');
  const pdfOnly = kind === 'pdf';
  const [sort, setSortS] = useState<'updated' | 'created' | 'title'>(() => { try { return (localStorage.getItem('listSort') as 'updated') || 'updated'; } catch { return 'updated'; } });
  const [view, setViewS] = useState<'grid' | 'list'>(() => { try { return (localStorage.getItem('listView') as 'grid') || 'grid'; } catch { return 'grid'; } });
  const setSort = (v: typeof sort) => { setSortS(v); try { localStorage.setItem('listSort', v); } catch { /* ignore */ } };
  const setView = (v: typeof view) => { setViewS(v); try { localStorage.setItem('listView', v); } catch { /* ignore */ } };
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
  const flat = !!q || !!tag || kind !== 'all' || trash || secure;
  const isInk = (n: Note) => n.blocks[0]?.type === 'ink';
  const isPdf = (n: Note) => n.blocks.some((b) => b.type === 'ink' && (b as InkBlock).pages?.some((p) => p.bg));
  const known = new Set(orgs.folders.map((f) => f.id));
  const notes = all
    .filter((n) => !n.purged && (trash ? !!n.deletedAt : !n.deletedAt))
    .filter((n) => flat || (folder ? n.folder === folder : !n.folder || !known.has(n.folder)))
    .filter((n) => !tag || n.tags.includes(tag))
    .filter((n) => kind === 'all' || (kind === 'pdf' ? isPdf(n) : kind === 'ink' ? isInk(n) && !isPdf(n) : !isInk(n)))
    .filter((n) => matches(n, q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned)
      || (sort === 'title' ? (a.title || '\uffff').localeCompare(b.title || '\uffff', locale()) : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt));

  // Cards appear in batches as you scroll, so hundreds of notes open quickly.
  const goRef = useRef(go); goRef.current = go;
  const openCard = useCallback((id: string) => goRef.current({ name: 'edit', id, secure }), [secure]);
  const [shown, setShown] = useState(60);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setShown((v) => v + 60); }, { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, notes.length > shown]);

  const [menu, setMenu] = useState<'closed' | 'main' | 'new' | 'paper' | 'template' | 'custom'>('closed');
  const [tagSheet, setTagSheet] = useState(false);
  const newFolder = async () => {
    setMenu('closed');
    const name = await ask(folder ? $t("Nome della sottocartella (o sezione)") : $t("Nome della cartella (o quaderno)"));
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
  const [busy, setBusy] = useState('');
  useEffect(() => { if (!secure && !trash) maybeTour('tourList'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** One "Importa file" for everything: the kind of file is recognised by itself. */
  const importFile = async (file: File) => {
    setMenu('closed');
    const name = file.name.toLowerCase();
    setBusy($t("Importo il file…"));
    try {
      let n: Note;
      if (file.type === 'application/pdf' || name.endsWith('.pdf')) { const { pdfNote } = await import('../importers'); n = await pdfNote(file, file.name, setBusy); }
      else if (/\.(epub|mobi|azw3?|prc|fb2|html?|xhtml)$/.test(name)) { const { ebookNote } = await import('../ebook'); n = await ebookNote(file, setBusy); }
      else if (name.endsWith('.docx') || name.endsWith('.pptx')) { const { importOffice } = await import('../officeimport'); n = await importOffice(file, setBusy); }
      else if (file.type.startsWith('image/')) { const { imageNote } = await import('../importers'); n = await imageNote(file, file.name); }
      else if (file.type.startsWith('text/') || /\.(txt|md)$/.test(name)) { const { textNote } = await import('../importers'); n = textNote(await file.text(), file.name.replace(/\.[^.]+$/, '')); }
      else throw new Error($t("questo tipo di file non è supportato (PDF, e-book EPUB / MOBI / AZW3 / FB2, Word, PowerPoint, pagine web, immagini o testo)"));
      setBusy('');
      await create('text', undefined, n);
    } catch (e) {
      console.error('import', e instanceof Error ? e.stack : e); setBusy($t("Impossibile importare: ") + (e instanceof Error ? e.message : String(e)));
    }
  };

  const emptyTrash = async () => {
    if (!(await confirmAsk($t("Eliminare definitivamente tutte le note nel cestino?"), { ok: $t("Svuota") }))) return;
    await purgeNotes(notes);
  };

  return (
    <div className="screen">
      <header className="bar">
        {secure && !trash ? (
          <>
            <button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
            <span className="app-title secure-badge"><ShieldCheck size={18} /> {$t("Cartella sicura")}</span>
            <input className="search" type="search" placeholder={$t("Cerca")} value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="icon" onClick={() => go({ name: 'list', trash: true, secure: true })} aria-label={$t("Cestino")} title={$t("Cestino")}><Trash2 size={20} /></button>
            <button className="icon" onClick={() => setSecSettings(!secSettings)} aria-label={$t("Impostazioni cartella")} title={$t("Impostazioni cartella")}><Settings size={20} /></button>
            <button className="icon" onClick={() => lock()} aria-label={$t("Blocca")} title={$t("Blocca")}><Lock size={20} /></button>
          </>
        ) : trash ? (
          <>
            <button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
            <h1>{$t("Cestino")}</h1>
            {notes.length > 0 && <button className="text-btn" onClick={emptyTrash}>{$t("Svuota")}</button>}
          </>
        ) : (
          <>
            <span className="app-title" onPointerDown={titleDown} onPointerUp={titleUp} onPointerLeave={() => clearTimeout(press.current)} onContextMenu={(e) => e.preventDefault()}>{$t("Note")}</span>
            <input className="search" type="search" placeholder={$t("Cerca")} value={q} onChange={(e) => onSearch(e.target.value)} />
            {config?.access.visible && <button className="icon" onClick={openSecure} aria-label={$t("Cartella sicura")} title={$t("Cartella sicura")}><ShieldCheck size={20} /></button>}
            {sync.state !== 'off' && (
              <span className={`sync-dot s-${sync.state}`} title={SYNC_LABEL[sync.state]} aria-label={SYNC_LABEL[sync.state]} />
            )}
            <button className="icon" onClick={newFolder} aria-label={folder ? $t("Nuova sottocartella") : $t("Nuova cartella")} title={folder ? $t("Nuova sottocartella o sezione") : $t("Nuova cartella o quaderno")}><FolderPlus size={20} /></button>
            <button className="icon" onClick={() => dispatchEvent(new Event('open-timer'))} aria-label={$t("Timer di studio")} title={$t("Timer di studio")}><TimerIcon size={20} /></button>
            <button className="icon" onClick={() => go({ name: 'list', trash: true })} aria-label={$t("Cestino")} title={$t("Cestino")}><Trash2 size={20} /></button>
            <button className="icon" onClick={() => go({ name: 'settings' })} aria-label={$t("Impostazioni")} title={$t("Impostazioni")}><Settings size={20} /></button>
          </>
        )}
      </header>

      {!trash && !secure && folder && (
        <nav className="crumbs">
          <button onClick={() => go({ name: 'list' })}>{$t("Note")}</button>
          {pathOf(folder).map((f) => <span key={f.id}><ChevronRight size={14} /><button onClick={() => go({ name: 'list', folder: f.id })}>{f.name}</button></span>)}
          <button className="icon small" onClick={() => setEditFolder(orgs.folders.find((f) => f.id === folder) ?? null)} aria-label={$t("Modifica cartella")} title={$t("Modifica cartella")}><Pencil size={15} /></button>
        </nav>
      )}
      {tagSheet && <TagSheet tags={tags} onClose={() => setTagSheet(false)} />}
      {editFolder && <FolderSheet folder={editFolder} notes={all} onClose={() => setEditFolder(null)} onDeleted={() => { setEditFolder(null); go({ name: 'list', folder: editFolder.parent ?? undefined }); }} />}

      <input ref={fileInput} type="file" hidden
        accept="application/pdf,.pdf,.epub,.mobi,.azw,.azw3,.prc,.fb2,.html,.htm,.xhtml,application/epub+zip,.docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/*,.txt,.md,text/plain,text/markdown"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
      {busy && <p className="toast busy" onClick={() => setBusy('')}>{busy}</p>}
      {secSettings && <SecureSettings onClose={() => setSecSettings(false)} />}
      <div className="lib">
      {!trash && !secure && (
        <aside className="lib-side" aria-label={$t("Cartelle ed etichette")}>
          <button className={!folder && !tag && kind === 'all' ? 'side-row on' : 'side-row'} onClick={() => { setTag(null); setKind('all'); go({ name: 'list' }); }}><Home size={17} /> {$t("Tutte le note")}</button>
          <p className="side-head">{$t("Cartelle")}</p>
          {(() => {
            const rows: React.ReactNode[] = [];
            const walk = (parent: string | null, depth: number) => childrenOf(parent).forEach((f) => {
              rows.push(<button key={f.id} className={folder === f.id ? 'side-row on' : 'side-row'} style={{ paddingLeft: 12 + depth * 16 }} onClick={() => go({ name: 'list', folder: f.id })}><span style={{ color: f.color }}><FolderIcon name={f.icon} size={17} /></span> {f.name}</button>);
              walk(f.id, depth + 1);
            });
            walk(null, 0);
            return rows.length ? rows : <p className="side-empty">{$t("Nessuna cartella")}</p>;
          })()}
          <button className="side-row ghost" onClick={newFolder}><FolderPlus size={17} /> {$t("Nuova cartella")}</button>
          {tags.length > 0 && <p className="side-head">{$t("Etichette")}</p>}
          {tags.map((t) => { const m = orgs.tags[t]; return <button key={t} className={tag === t ? 'side-row on' : 'side-row'} onClick={() => setTag(tag === t ? null : t)}><span className="tag-dot" style={{ background: m?.color ?? 'var(--border)' }} /> {t}</button>; })}
          <p className="side-head" />
          <button className="side-row" onClick={() => go({ name: 'list', trash: true })}><Trash2 size={17} /> {$t("Cestino")}</button>
        </aside>
      )}
      <div className="lib-main">
      {!trash && (
        <div className="chips-row"><div className="chips">
          <button className={!tag && kind === 'all' ? 'chip on' : 'chip'} onClick={() => { setTag(null); setKind('all'); }}>{$t("Tutte")}</button>
          <button className={kind === 'ink' ? 'chip on' : 'chip'} onClick={() => setKind(kind === 'ink' ? 'all' : 'ink')}><PenLine size={13} /> {$t("A mano")}</button>
          <button className={kind === 'text' ? 'chip on' : 'chip'} onClick={() => setKind(kind === 'text' ? 'all' : 'text')}><Type size={13} /> {$t("Testo")}</button>
          {!secure && <button className={pdfOnly ? 'chip on' : 'chip'} onClick={() => setKind(pdfOnly ? 'all' : 'pdf')}><FileText size={13} /> {$t("PDF")}</button>}
          {tags.length > 0 && <span className="chip-sep" />}
          {tags.map((t) => {
            const m = orgs.tags[t];
            return (
              <button key={t} className={tag === t ? 'chip on' : 'chip'} style={m ? { borderColor: m.color, ...(tag === t ? { background: m.color, color: '#fff' } : {}) } : undefined} onClick={() => setTag(tag === t ? null : t)}>
                {m?.icon ? <FolderIcon name={m.icon} size={13} /> : '#'}{t}
              </button>
            );
          })}
          {tags.length > 0 && !secure && <button className="chip ghost" onClick={() => setTagSheet(true)} title={$t("Colori e icone delle etichette")}><Palette size={13} /></button>}
        </div>
        <div className="list-tools">
          <select className="select small" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={$t("Ordina")}>
            <option value="updated">{$t("Modificate di recente")}</option>
            <option value="created">{$t("Create di recente")}</option>
            <option value="title">{$t("Titolo (A–Z)")}</option>
          </select>
          <div className="seg mini" role="group" aria-label={$t("Vista")}>
            <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')} aria-label={$t("Vista a griglia")} title={$t("Griglia")}><LayoutGrid size={15} /></button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-label={$t("Vista a elenco")} title={$t("Elenco")}><List size={15} /></button>
          </div>
        </div>
        </div>
      )}
      <main className={view === 'list' && !trash ? 'grid as-list' : 'grid'}>
        {!flat && childrenOf(folder).map((f) => (
          <FolderCard key={f.id} f={f} count={all.filter((n) => !n.deletedAt && !n.purged && n.folder && subtree(f.id).has(n.folder)).length}
            onOpen={() => go({ name: 'list', folder: f.id })} onEdit={() => setEditFolder(f)} />
        ))}
        {notes.length === 0 && (flat || childrenOf(folder).length === 0) && (
          <p className="empty">{trash ? $t("Il cestino è vuoto.") : q || tag ? $t("Nessuna nota trovata.") : secure ? $t("La cartella sicura è vuota. Tocca + per creare una nota, oppure spostaci una nota esistente dal suo menu.") : $t("Nessuna nota. Tocca + per crearne una.")}</p>
        )}
        {notes.slice(0, shown).map((n) => <CardGuard key={n.id}><Card note={n} trash={trash} onOpen={openCard} /></CardGuard>)}
        {notes.length > shown && <div ref={more} className="more-cards" aria-hidden />}
      </main>
      </div>
      </div>

      {!trash && menu !== 'closed' && (
        <div className="fab-backdrop" onClick={() => setMenu('closed')}>
          <div className="fab-menu" onClick={(e) => e.stopPropagation()}>
            {menu === 'main' && (
              <>
                <button onClick={() => create('ink')}><Zap size={20} /><span className="mi">{$t("Nota rapida")}<small>{sheetLabel()}</small></span></button>
                <button onClick={() => create('checklist')}><ListChecks size={20} /><span className="mi">{$t("Checklist")}</span></button>
                <button onClick={() => setMenu('new')}><Plus size={20} /><span className="mi">{$t("Nuova nota…")}<small>{$t("A mano con un altro foglio, testo, modello, agenda")}</small></span></button>
                <button onClick={() => fileInput.current?.click()}><FileUp size={20} /><span className="mi">{$t("Importa file")}<small>{$t("PDF, e-book (EPUB, Kindle), Word, PowerPoint, immagini, testo")}</small></span></button>
              </>
            )}
            {menu === 'new' && (
              <>
                <p className="menu-title">{$t("Nuova nota")}</p>
                <button onClick={() => setMenu('paper')}><PenLine size={20} /><span className="mi">{$t("A mano")}<small>{$t("Scegli formato e foglio")}</small></span></button>
                <button onClick={() => create('text')}><FileText size={20} /><span className="mi">{$t("Di testo")}<small>{$t("Testo, tabelle, codice e link")}</small></span></button>
                <button onClick={() => setMenu('template')}><LayoutTemplate size={20} /><span className="mi">{$t("Da modello")}<small>{$t("Lista della spesa, diario, lezione…")}</small></span></button>
                <button onClick={async () => { const y = Number(await ask($t("Anno dell'agenda"), String(new Date().getFullYear() + (new Date().getMonth() > 8 ? 1 : 0)), { numeric: true })); if (y > 1900 && y < 2200) create('text', undefined, createAgenda(y)); }}><CalendarDays size={20} /><span className="mi">{$t("Agenda")}<small>{$t("Anno, mesi e settimane collegati")}</small></span></button>
              </>
            )}
            {menu === 'paper' && (
              <>
                <p className="menu-title">{$t("Scegli il foglio")}</p>
                {PAPER_PRESETS.map((p) => (
                  <button key={p.label} onClick={() => create('ink', p.spec)}><span className="paper-sample" style={paperStyle(p.spec, 0.2)} /><span className="mi">{p.label}</span></button>
                ))}
                <button onClick={() => setMenu('custom')}><SlidersHorizontal size={20} /><span className="mi">{$t("Personalizza…")}</span></button>
              </>
            )}
            {menu === 'custom' && (
              <div className="custom-paper">
                <SheetEditor paper={custom.paper} format={custom.format} landscape={custom.landscape} custom={custom.custom} onChange={(paper, format, landscape, c) => setCustom({ paper, format, landscape, custom: c })} />
                <button className="btn primary" onClick={() => create('text', undefined, { ...newNote(), blocks: [newInkBlock(custom.paper, custom.format, custom.landscape, custom.custom)] })}>{$t("Crea nota")}</button>
              </div>
            )}
            {menu === 'template' && (
              <>
                <p className="menu-title">{$t("Scegli un modello")}</p>
                {TEMPLATES.map((t) => (
                  <button key={t.id} onClick={() => create('text', undefined, t.make())}><t.icon size={20} /><span className="mi">{t.label}</span></button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
      {!trash && (
        <button className={menu !== 'closed' ? 'fab open' : 'fab'} onClick={() => setMenu(menu === 'closed' ? 'main' : 'closed')} aria-label={$t("Nuova nota")}><Plus size={30} /></button>
      )}
    </div>
  );
}

/** A damaged note shows as an empty card instead of breaking the whole list. */
class CardGuard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? <article className="card"><h3>?</h3></article> : this.props.children; }
}

// Memoised: typing in the search box or opening a menu does not redraw every card.
const Card = memo(function Card({ note, trash, onOpen: open }: { note: Note; trash: boolean; onOpen: (id: string) => void }) {
  const onOpen = () => open(note.id);
  const checklists = note.blocks.filter((b) => b.type === 'checklist').flatMap((b) => (b.type === 'checklist' ? b.items : []));
  const done = checklists.filter((i) => i.done).length;
  const preview = noteText(note).split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, 220);
  const ink = note.blocks[0]?.type === 'ink';
  return (
    <article className={`card c-${note.color}`} onClick={onOpen}>
      {note.pinned && <span className="pin-mark" title={$t("Fissata")}><Pin size={14} fill="currentColor" /></span>}
      {note.title && <h2>{note.title}</h2>}
      {ink && <InkThumb note={note} />}
      {preview && <p className={ink ? 'short' : undefined}>{preview}</p>}
      {!ink && <InkThumb note={note} />}
      {!note.title && !preview && !hasInk(note) && <p className="muted">{$t("Nota vuota")}</p>}
      <footer>
        <time className="card-date" dateTime={new Date(note.updatedAt).toISOString()}>{fmtDate(note.updatedAt)}</time>
        {checklists.length > 0 && <span className="muted check-count"><ListChecks size={13} /> {done}/{checklists.length}</span>}
        {note.tags.map((t) => { const m = getOrgs().tags[t]; return <span key={t} className="tag" style={m ? { background: m.color, color: '#fff' } : undefined}>#{t}</span>; })}
        {trash && (
          <button className="text-btn" onClick={(e) => { e.stopPropagation(); saveNote({ ...note, deletedAt: null }); }}>{$t("Ripristina")}</button>
        )}
      </footer>
    </article>
  );
});

const fmtDate = (t: number) => {
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};

const SYNC_LABEL = { off: '', syncing: $t("Sincronizzazione…"), ok: $t("Sincronizzato"), offline: $t("Offline: sincronizzo appena torna la rete"), error: $t("Errore di sincronizzazione") };

function sheetLabel() {
  const d = getDefaultSheet();
  const f = PAGE_FORMATS.find((x) => x.id === d.format)!;
  return `${f.id === 'custom' && d.custom ? `${d.custom.w}×${d.custom.h} mm` : f.label}${d.landscape ? ' orizzontale' : ''} · ${paperLabel(d.paper)}`;
}
