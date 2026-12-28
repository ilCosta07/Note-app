import { openMarks } from '../marks';
import NewSheet from './NewSheet';
import { Component, lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, firstLine, matches, newNote, openNote, purgeNotes, saveNote, scanNotes, slimNote, type Note, type NoteKind } from '../db';
import { getSecureConfig, lock, useSecure } from '../secure';
import { SecureSettings } from './SecureView';
import { CalendarDays, ChevronLeft, GraduationCap, Home, ListTodo, LayoutGrid, List, Type, Zap, Timer as TimerIcon, ChevronRight, FolderPlus, Palette, Pencil, ArrowLeft, FileUp, FileText, ListChecks, Lock, PenLine, Pin, Plus, Star, Settings, ShieldCheck, Trash2 , EllipsisVertical, ArrowDownUp, Sparkles, CalendarClock, Mic, ScanLine, Check, CheckSquare, FolderInput, Hash, X, Layers } from 'lucide-react';
import { lessonLabel, lessonNote, lessonNow, useLessons } from '../timetable';
import { gemmaAvailable } from '../gemma';
import { getDefaultSheet, PAGE_FORMATS, paperLabel, type PaperSpec } from '../paper';
import { newInkBlock } from '../db';
import NotePreview from './NotePreview';
import { useSync } from '../sync';
import { getOrgs, childrenOf, FOLDER_COLORS, pathOf, saveFolder, subtree, useOrgs, type Folder } from '../orgs';
import FolderIcon from './FolderIcon';
import { FolderCard, FolderMark, FolderSheet, TagSheet } from './Folders';
import { maybeTour } from './Tutorial';
import type { InkBlock } from '../db';
import type { View } from '../App';
import { ask, choose, confirmAsk, toast } from '../dialogs';
import { getBottomNavOn, getRecentsOn } from '../access';
import { getScanOn } from '../scan';
import { getStatsOn } from '../studylog';
import { whereIn } from '../search';
import { $t, locale } from '../i18n';
import { onBackKey } from '../backkey';
import { textOn } from '../contrast';
import { TextIn } from './TextField';
const StatsBox = lazy(() => import('./StatsBox'));

export default function NoteList({ trash, secure = false, folder = null, go, onBack }: { trash: boolean; secure?: boolean; folder?: string | null; go: (v: View) => void; onBack: () => void }) {
  const orgs = useOrgs();
  // What kind of notes to show, in which order and how (remembered on this device).
  const [kind, setKind] = useState<'all' | 'ink' | 'text' | 'pdf' | 'fav' | 'todo'>('all');
  const pdfOnly = kind === 'pdf';
  const [sort, setSortS] = useState<'updated' | 'created' | 'title'>(() => { try { return (localStorage.getItem('listSort') as 'updated') || 'updated'; } catch { return 'updated'; } });
  const [view, setViewS] = useState<'grid' | 'list' | 'cal'>(() => { try { return (localStorage.getItem('listView') as 'grid') || 'grid'; } catch { return 'grid'; } });
  const setSort = (v: typeof sort) => { setSortS(v); try { localStorage.setItem('listSort', v); } catch { /* ignore */ } };
  const setView = (v: typeof view) => { setViewS(v); try { localStorage.setItem('listView', v); } catch { /* ignore */ } };
  const [editFolder, setEditFolder] = useState<Folder | null>(null);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [secSettings, setSecSettings] = useState(false);
  const sync = useSync();
  const { config } = useSecure();
  // Light copies, read one note at a time: the list does not keep every stroke of every page in memory
  // (thousands of handwritten notes could close the app on a phone). Saving a light copy is safe (see saveNote).
  const stored = useLiveQuery(() => scanNotes(slimNote), []) ?? [];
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

  const hasFav = useMemo(() => all.some((n) => n.fav && !n.deletedAt && !n.purged), [all]);
  // Notes with reminder marks still to deal with ("Da completare").
  const hasTodo = useMemo(() => all.some((n) => !n.deletedAt && !n.purged && openMarks(n) > 0), [all]);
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
    .filter((n) => kind === 'all' || (kind === 'todo' ? openMarks(n) > 0 : kind === 'fav' ? !!n.fav : kind === 'pdf' ? isPdf(n) : kind === 'ink' ? isInk(n) && !isPdf(n) : !isInk(n)))
    .filter((n) => matches(n, q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned)
      || (sort === 'title' ? (a.title || '\uffff').localeCompare(b.title || '\uffff', locale(), { numeric: true, sensitivity: 'base' }) : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt));

  // Cards appear in batches as you scroll, so hundreds of notes open quickly.
  const goRef = useRef(go); goRef.current = go;
  // 1.9.07: several notes at once (long press on a card, or «Seleziona»): move, tag, favourite, trash, restore.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const pickedRef = useRef(picked); pickedRef.current = picked;
  const togglePick = useCallback((id: string) => setPicked((p) => { const n = new Set(p ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  useEffect(() => { if (!picked) return; return onBackKey(() => { setPicked(null); return true; }); }, [!!picked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPicked(null); }, [folder, trash, secure]);
  const openCard = useCallback((id: string) => { if (pickedRef.current) togglePick(id); else goRef.current({ name: 'edit', id, secure }); }, [secure, togglePick]);
  const longPick = useCallback((id: string) => setPicked((p) => { const n = new Set(p ?? []); n.add(id); return n; }), []);
  const [shown, setShown] = useState(60);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setShown((v) => v + 60); }, { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, notes.length > shown]);

  const [menu, setMenu] = useState<'closed' | 'main' | 'paper' | 'more'>('closed');
  const [tagSheet, setTagSheet] = useState(false);
  const newFolder = async () => {
    setMenu('closed');
    const name = await ask(folder ? $t("Nome della sottocartella (o sezione)") : $t("Nome della cartella (o quaderno)"));
    const clean = name?.trim().replace(/\s+/g, ' ');
    if (!clean) return; // nothing or only spaces: no folder without a name
    saveFolder({ id: crypto.randomUUID(), name: clean, parent: folder, color: FOLDER_COLORS[orgs.folders.length % FOLDER_COLORS.length], icon: 'folder', cover: 'plain', order: Date.now() });
  };

  const create = async (kind: NoteKind, paper?: PaperSpec, made?: Note) => {
    setMenu('closed');
    const n = made ?? newNote(kind, paper);
    if (secure) { n.secure = true; n.encrypt = !!config?.encryptNew; }
    if (tag && !n.tags.includes(tag)) n.tags = [...n.tags, tag];
    if (folder) n.folder = folder;
    await saveNote(n);
    go({ name: 'edit', id: n.id, secure });
  };

  // Ctrl+N on the PC (App.tsx): a quick note made here, like from the + button.
  useEffect(() => {
    if (trash) return;
    const f = () => void create('ink');
    addEventListener('new-ink-note', f);
    return () => removeEventListener('new-ink-note', f);
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { if (!secure && !trash) maybeTour('tourList'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** One "Importa file" for everything: the kind of file is recognised by itself. Several files at once are
   *  imported one after the other and stay in the list; a file already imported is noticed first. */
  const noteFrom = async (file: File): Promise<Note> => {
    const name = file.name.toLowerCase();
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) { const { pdfNote } = await import('../importers'); return pdfNote(file, file.name, setBusy); }
    if (/\.(epub|mobi|azw3?|prc|fb2|html?|xhtml)$/.test(name)) { const { ebookNote } = await import('../ebook'); return ebookNote(file, setBusy); }
    if (name.endsWith('.docx') || name.endsWith('.pptx')) { const { importOffice } = await import('../officeimport'); return importOffice(file, setBusy); }
    if (file.type.startsWith('image/')) { const { imageNote } = await import('../importers'); return imageNote(file, file.name); }
    if (file.type.startsWith('text/') || /\.(txt|md)$/.test(name)) { const { textNote } = await import('../importers'); return textNote(await file.text(), file.name.replace(/\.[^.]+$/, '')); }
    throw new Error($t("questo tipo di file non è supportato (PDF, e-book EPUB / MOBI / AZW3 / FB2, Word, PowerPoint, pagine web, immagini o testo)"));
  };
  const importFiles = async (files: File[]) => {
    setMenu('closed');
    const many = files.length > 1;
    let done = 0;
    const failed: string[] = [];
    let openAfter: string | null = null;
    let same: Note | null = null;
    for (const [i, file] of files.entries()) {
      setBusy(many ? $t("Importo {0} di {1}: {2}…", [i + 1, files.length, file.name]) : $t("Importo il file…"));
      try {
        const { hashBlob } = await import('../files');
        const hash = await hashBlob(file);
        const twin = await db.notes.filter((n) => !n.deletedAt && !n.purged && n.src?.hash === hash).first();
        if (twin) {
          setBusy('');
          const c = await choose($t("«{0}» è già stato importato nella nota «{1}».", [file.name, twin.title || $t("Senza titolo")]), [{ label: $t("Apri quella nota") }, { label: $t("Importalo di nuovo") }, { label: $t("Salta questo file") }]);
          // With several files the others are still imported; the note asked for opens at the end.
          if (c === 0) { if (!many) { go({ name: 'edit', id: twin.id }); return; } openAfter = twin.id; continue; }
          if (c !== 1) continue;
        }
        const n = await noteFrom(file);
        n.src = { hash, name: file.name };
        // 1.9.07: imported from inside a folder (or a tag), the file stays there, also when the details are skipped
        // (before it went to the main screen).
        if (folder && !n.folder) n.folder = folder;
        if (tag && !(n.tags ?? []).includes(tag)) n.tags = [...(n.tags ?? []), tag];
        setBusy('');
        // Just imported: ask where to put it and how to mark it (folder, tags, title, favourite).
        // 1.9.05: «Stessa cartella ed etichette anche per gli altri file»: asked once for all of them.
        let m = n;
        if (!secure && same) m = { ...n, folder: same.folder, tags: [...new Set([...(n.tags ?? []), ...(same.tags ?? [])])], fav: same.fav };
        else if (!secure) {
          const { askImport } = await import('../importask');
          const r = await askImport({ note: n, fileName: file.name, folder: folder ?? undefined, tag: tag ?? undefined, rest: files.length - 1 - i });
          m = r.note;
          if (r.same) same = m;
        }
        if (secure) { m.secure = true; m.encrypt = !!config?.encryptNew; }
        await saveNote(m);
        if (!many) { go({ name: 'edit', id: m.id, secure }); return; }
        done++;
      } catch (e) {
        console.error('import', e instanceof Error ? e.stack : e);
        if (!many) { setBusy($t("Impossibile importare «{0}»: il file è danneggiato o in un formato che l'app non sa leggere.", [file.name])); return; }
        failed.push(file.name);
      }
    }
    setBusy('');
    if (many) toast(failed.length ? $t("{0|Importato|Importati} {0} file; non riusciti: {1}", [done, failed.join(', ')]) : $t("{0|Importato|Importati} {0} file", [done]));
    if (openAfter) go({ name: 'edit', id: openAfter, secure });
  };

  const emptyTrash = async () => {
    if (!(await confirmAsk($t("Eliminare definitivamente tutte le note nel cestino?"), { ok: $t("Svuota") }))) return;
    await purgeNotes(notes);
  };

  return (
    <div className="screen">
      <header className="bar list-bar">
        {secure && !trash ? (
          <>
            <button className="icon" onClick={onBack} aria-label={$t("Indietro")}><ArrowLeft size={22} /></button>
            <span className="app-title secure-badge"><ShieldCheck size={18} /> {$t("Cartella sicura")}</span>
            <TextIn className="search" type="search" placeholder={$t("Cerca")} value={q} onChange={(e) => setQ(e.target.value)} />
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
            <TextIn className="search" type="search" placeholder={$t("Cerca")} value={q} onChange={(e) => onSearch(e.target.value)} />
            {sync.state !== 'off' && (
              <span className={`sync-dot s-${sync.state}`} title={SYNC_LABEL[sync.state]} aria-label={SYNC_LABEL[sync.state]} />
            )}
            {/* 1.9.03: the ⋮ menu first, Settings at the corner (easier to reach). */}
            <button className="icon" onClick={() => setMenu(menu === 'more' ? 'closed' : 'more')} aria-label={$t("Altro")} title={$t("Altro")} aria-expanded={menu === 'more'}><EllipsisVertical size={20} /></button>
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
        multiple onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) void importFiles(fs); }} />
      {busy && <p className="toast busy" onClick={() => setBusy('')}>{busy}</p>}
      {secSettings && <SecureSettings onClose={() => setSecSettings(false)} />}
      <div className="lib">
      {!trash && !secure && (
        <aside className="lib-side" aria-label={$t("Cartelle ed etichette")}>
          <button className={!folder && !tag && kind === 'all' ? 'side-row on' : 'side-row'} onClick={() => { setTag(null); setKind('all'); go({ name: 'list' }); }}><Home size={17} /> {$t("Tutte le note")}</button>
          <button className={kind === 'fav' ? 'side-row on' : 'side-row'} onClick={() => { setTag(null); setKind('fav'); }}><Star size={17} /> {$t("Preferite")}</button>
          <p className="side-head">{$t("Cartelle")}</p>
          {(() => {
            const rows: React.ReactNode[] = [];
            const walk = (parent: string | null, depth: number) => childrenOf(parent).forEach((f) => {
              rows.push(<button key={f.id} className={folder === f.id ? 'side-row on' : 'side-row'} style={{ paddingLeft: 12 + depth * 16 }} onClick={() => go({ name: 'list', folder: f.id })}><FolderMark f={f} size={17} /> {f.name}</button>);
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
      {/* The strips of the home step aside while searching or selecting notes. */}
      {!trash && !secure && !folder && !q.trim() && !picked && <LessonNow go={go} />}
      {!trash && (
        <div className="chips-row"><div className="chips">
          <button className={!tag && kind === 'all' ? 'chip on' : 'chip'} onClick={() => { setTag(null); setKind('all'); }}>{$t("Tutte")}</button>
          {(kind === 'fav' || hasFav) && <button className={kind === 'fav' ? 'chip on' : 'chip'} onClick={() => setKind(kind === 'fav' ? 'all' : 'fav')}><Star size={13} /> {$t("Preferite")}</button>}
          {(kind === 'todo' || hasTodo) && <button className={kind === 'todo' ? 'chip on' : 'chip'} onClick={() => setKind(kind === 'todo' ? 'all' : 'todo')}><ListTodo size={13} /> {$t("Da completare")}</button>}
          <button className={kind === 'ink' ? 'chip on' : 'chip'} onClick={() => setKind(kind === 'ink' ? 'all' : 'ink')}><PenLine size={13} /> {$t("A mano")}</button>
          <button className={kind === 'text' ? 'chip on' : 'chip'} onClick={() => setKind(kind === 'text' ? 'all' : 'text')}><Type size={13} /> {$t("Testo")}</button>
          {!secure && <button className={pdfOnly ? 'chip on' : 'chip'} onClick={() => setKind(pdfOnly ? 'all' : 'pdf')}><FileText size={13} /> {$t("PDF")}</button>}
          {tags.length > 0 && <span className="chip-sep" />}
          {tags.map((t) => {
            const m = orgs.tags[t];
            return (
              <button key={t} className={tag === t ? 'chip on' : 'chip'} style={m ? { borderColor: m.color, ...(tag === t ? { background: m.color, color: textOn(m.color) } : {}) } : undefined} onClick={() => setTag(tag === t ? null : t)}>
                {m?.icon ? <FolderIcon name={m.icon} size={13} /> : '#'}{t}
              </button>
            );
          })}
          {tags.length > 0 && !secure && <button className="chip ghost" onClick={() => setTagSheet(true)} title={$t("Colori e icone delle etichette")}><Palette size={13} /></button>}
        </div>
        {/* Phone: sort and view in one small button at the end of the row, instead of a second row of controls (1.9.03). */}
        <button className="icon list-compact" aria-label={$t("Ordine e vista")} title={$t("Ordine e vista")} onClick={async () => {
          const opts: { label: string; hint?: string; v: () => void }[] = [
            { label: $t("Modificate di recente"), hint: sort === 'updated' ? $t("in uso") : undefined, v: () => setSort('updated') },
            { label: $t("Create di recente"), hint: sort === 'created' ? $t("in uso") : undefined, v: () => setSort('created') },
            { label: $t("Titolo (A–Z)"), hint: sort === 'title' ? $t("in uso") : undefined, v: () => setSort('title') },
            { label: $t("Seleziona più note"), v: () => setPicked(new Set()) },
            { label: $t("Vista a griglia"), hint: view === 'grid' ? $t("in uso") : undefined, v: () => setView('grid') },
            { label: $t("Vista per giorno"), hint: view === 'list' ? $t("in uso") : undefined, v: () => setView('list') },
            { label: $t("Calendario"), hint: view === 'cal' ? $t("in uso") : undefined, v: () => setView('cal') },
          ];
          const i = await choose($t("Ordine e vista"), opts.map(({ label, hint }) => ({ label, hint })));
          if (i != null && i >= 0) opts[i].v();
        }}><ArrowDownUp size={18} /></button>
        <div className="list-tools">
          <select className="select small" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={$t("Ordina")}>
            <option value="updated">{$t("Modificate di recente")}</option>
            <option value="created">{$t("Create di recente")}</option>
            <option value="title">{$t("Titolo (A–Z)")}</option>
          </select>
          <button className={picked ? 'chip on' : 'chip'} onClick={() => setPicked(picked ? null : new Set())} title={$t("Seleziona più note insieme (anche tenendo premuta una nota)")}><CheckSquare size={14} /> {$t("Seleziona")}</button>
          <div className="seg mini" role="group" aria-label={$t("Vista")}>
            <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')} aria-label={$t("Vista a griglia")} title={$t("Griglia")}><LayoutGrid size={15} /></button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-label={$t("Vista per giorno")} title={$t("Per giorno")}><List size={15} /></button>
            <button className={view === 'cal' ? 'on' : ''} onClick={() => setView('cal')} aria-label={$t("Calendario")} title={$t("Calendario: giorno, settimana e mese")}><CalendarDays size={15} /></button>
          </div>
        </div>
        </div>
      )}
      {!trash && !folder && !q.trim() && !picked && (() => {
        // Flashcards waiting today (a deck's own count also limits the new cards per day).
        const now = Date.now();
        const decks = stored.filter((n) => !n.deletedAt && !n.purged && !!n.secure === secure).map((n) => {
          const d = n.blocks.find((b) => b.type === 'cards');
          if (!d || d.type !== 'cards') return null;
          const due = d.cards.filter((c) => !c.off && c.sched && c.sched.state !== 0 && c.sched.due <= now).length;
          const fresh = Math.min(d.cards.filter((c) => !c.off && (!c.sched || c.sched.state === 0)).length, d.newPerDay ?? 20);
          return due + fresh ? { n, k: due + fresh } : null;
        }).filter((x): x is { n: Note; k: number } => !!x).sort((a, b) => b.k - a.k);
        if (!decks.length) return null;
        const tot = decks.reduce((a, x) => a + x.k, 0);
        return (
          <button className="study-banner" onClick={async () => {
            if (decks.length === 1) { go({ name: 'edit', id: decks[0].n.id, secure }); return; }
            const i = await choose($t("Quale mazzo ripassi?"), decks.map((x) => ({ label: x.n.title || $t("Mazzo senza titolo"), hint: $t("{0} {0|carta|carte}", [x.k]) })));
            if (i != null && i >= 0) go({ name: 'edit', id: decks[i].n.id, secure });
          }}>
            <Layers size={20} /><span><b>{$t("Da studiare oggi: {0} {0|carta|carte}", [tot])}</b><small>{decks.length === 1 ? decks[0].n.title || $t("Mazzo senza titolo") : $t("in {0} mazzi", [decks.length])}</small></span><ChevronRight size={18} />
          </button>
        );
      })()}
      {/* Statistiche di studio (Impostazioni → Funzioni): only on the home page, once something was studied. */}
      {!trash && !secure && !folder && !tag && !q.trim() && !picked && kind === 'all' && getStatsOn() && <Suspense fallback={null}><StatsBox /></Suspense>}
      {/* "Recenti": the notes worked on last, one tap away (Settings → Aspetto, can be hidden). */}
      {/* Hidden when the list itself already starts with the last modified notes (same order, no filter): it only repeated them. */}
      {!trash && !folder && !q.trim() && getRecentsOn() && !(sort === 'updated' && view !== 'cal' && kind === 'all' && !tag) && (() => {
        const rec = all.filter((n) => !n.deletedAt && !n.purged).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
        if (rec.length < 3) return null;
        return (
          <nav className="recents" aria-label={$t("Recenti")}>
            <span className="recents-l">{$t("Recenti")}</span>
            {rec.map((n) => <button key={n.id} className="recent" onClick={() => openCard(n.id)} title={n.title || firstLine(n) || $t("Senza titolo")}>{n.enc ? $t("Nota privata") : n.title || firstLine(n) || $t("Senza titolo")}</button>)}
          </nav>
        );
      })()}
      {/* "Chiedi alle tue note" lives in the search: type a question, then ask the on-device AI (only where it exists). */}
      {!trash && q.trim().length > 2 && gemmaAvailable() && (
        <button className="ask-ai" onClick={() => dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'ask', q: q.trim() } }))}>
          <Sparkles size={18} /><span><b>{$t("Chiedi all’IA")}</b><small>{$t("«{0}» — risponde citando nota, pagina e minuto", [q.trim()])}</small></span>
        </button>
      )}
      {view === 'cal' && !trash && <NotesByDate notes={notes} render={(n) => <CardGuard key={n.id}><Card note={n} trash={false} onOpen={openCard} onLong={longPick} picked={picked ? picked.has(n.id) : undefined} /></CardGuard>} />}
      {!(view === 'cal' && !trash) && <main className={view === 'list' && !trash ? 'grid as-list' : 'grid'}>
        {!flat && childrenOf(folder).map((f) => (
          <FolderCard key={f.id} f={f} count={all.filter((n) => !n.deletedAt && !n.purged && n.folder && subtree(f.id).has(n.folder)).length}
            onOpen={() => go({ name: 'list', folder: f.id })} onEdit={() => setEditFolder(f)} />
        ))}
        {notes.length === 0 && (flat || childrenOf(folder).length === 0) && (
          <p className="empty">{trash ? $t("Il cestino è vuoto.") : q || tag ? $t("Nessuna nota trovata.") : secure ? $t("La cartella sicura è vuota. Tocca + per creare una nota, oppure spostaci una nota esistente dal suo menu.") : $t("Nessuna nota. Tocca + per crearne una.")}</p>
        )}
        {(() => {
          // Vista per giorno (1.9.04): l'elenco diviso in «Oggi», «Ieri», «Questa settimana»…, se l'ordine è per data.
          const byDay = view === 'list' && !trash && sort !== 'title';
          const field = sort === 'created' ? 'createdAt' : 'updatedAt';
          let last = '';
          return notes.slice(0, shown).flatMap((n) => {
            const card = <CardGuard key={n.id}><Card note={n} trash={trash} onOpen={openCard} onLong={longPick} picked={picked ? picked.has(n.id) : undefined} q={q} /></CardGuard>;
            if (!byDay) return [card];
            const g = n.pinned ? $t("Fissate") : dayGroup(n[field]);
            if (g === last) return [card];
            last = g;
            return [<h3 key={'d-' + g} className="day-head">{g}</h3>, card];
          });
        })()}
        {notes.length > shown && <div ref={more} className="more-cards" aria-hidden />}
      </main>}
      </div>
      </div>

      {picked && <PickBar ids={picked} notes={notes} allTags={tags} trash={trash} onAll={() => setPicked(new Set(notes.map((n) => n.id)))} onDone={() => setPicked(null)} />}
      {!trash && !secure && !picked && <BottomNav kind={kind} home={!folder && !tag && kind === 'all'} onHome={() => { setTag(null); setKind('all'); go({ name: 'list' }); }} onFav={() => { setTag(null); setKind('fav'); }} onTrash={() => go({ name: 'list', trash: true })} onSettings={() => go({ name: 'settings' })} />}
      {menu === 'paper' && (
        <NewSheet onClose={() => setMenu('closed')} onCreateNote={(n) => void create('text', undefined, n)} onCreate={(paper, format, landscape, c) => create('text', undefined, { ...newNote(), blocks: [newInkBlock(paper, format, landscape, c)] })} />
      )}
      {!trash && menu !== 'closed' && menu !== 'paper' && (
        <div className="fab-backdrop" onClick={() => setMenu('closed')}>
          <div className={menu === 'more' ? 'fab-menu top-menu' : 'fab-menu'} onClick={(e) => e.stopPropagation()}>
            {menu === 'more' && (
              <>
                <button onClick={() => void newFolder()}><FolderPlus size={20} /><span className="mi">{folder ? $t("Nuova sottocartella") : $t("Nuova cartella")}<small>{folder ? $t("Una sezione dentro questa cartella") : $t("Anche come quaderno, con colore e copertina")}</small></span></button>
                <button onClick={() => { setMenu('closed'); dispatchEvent(new Event('open-timer')); }}><TimerIcon size={20} /><span className="mi">{$t("Timer di studio")}</span></button>
                {config?.access.visible && <button onClick={() => { setMenu('closed'); void openSecure(); }}><ShieldCheck size={20} /><span className="mi">{$t("Cartella sicura")}</span></button>}
                <button onClick={() => { setMenu('closed'); go({ name: 'list', trash: true }); }}><Trash2 size={20} /><span className="mi">{$t("Cestino")}</span></button>
              </>
            )}
            {menu === 'main' && (
              <>
                <button onClick={() => create('ink')}><Zap size={20} /><span className="mi">{$t("Nota rapida")}<small>{sheetLabel()}</small></span></button>
                <button onClick={() => create('text')}><Type size={20} /><span className="mi">{$t("Testo")}<small>{$t("Scritto con la tastiera, con tabelle, codice e link")}</small></span></button>
                <button onClick={() => create('checklist')}><ListChecks size={20} /><span className="mi">{$t("Checklist")}</span></button>
                <button onClick={async () => { const { newDeck } = await import('./Deck'); void create('text', undefined, newDeck()); }}><GraduationCap size={20} /><span className="mi">{$t("Flashcard")}<small>{$t("Un mazzo da ripassare, con quiz e data dell’esame")}</small></span></button>
                {getScanOn() && <button onClick={() => { setMenu('closed'); dispatchEvent(new Event('open-scan')); }}><ScanLine size={20} /><span className="mi">{$t("Scansiona fogli")}<small>{$t("Con la fotocamera: raddrizzati e puliti, per scriverci sopra")}</small></span></button>}
                <button onClick={() => fileInput.current?.click()}><FileUp size={20} /><span className="mi">{$t("Importa file")}<small>{$t("PDF, e-book (EPUB, Kindle), Word, PowerPoint, immagini, testo")}</small></span></button>
                <button onClick={() => setMenu('paper')}><Plus size={20} /><span className="mi">{$t("Altro foglio o modello…")}<small>{$t("Formati, righe e quadretti, modelli, agenda dell’anno")}</small></span></button>
              </>
            )}
          </div>
        </div>
      )}
      {!trash && !picked && (
        <button className={menu === 'main' ? 'fab open' : 'fab'} onClick={() => setMenu(menu === 'main' ? 'closed' : 'main')} aria-label={$t("Nuova nota")}><Plus size={30} /></button>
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
const Card = memo(function Card({ note, trash, onOpen: open, onLong, picked, q = '' }: { note: Note; trash: boolean; onOpen: (id: string) => void; onLong?: (id: string) => void; picked?: boolean; q?: string }) {
  const hits = q.trim() && !note.enc ? whereIn(note, q) : [];
  // Long press (half a second, without moving) selects the note; the click that follows is not an «open».
  const press = useRef<{ t: number; x: number; y: number; fired: boolean } | null>(null);
  const onOpen = () => { if (press.current?.fired) { press.current = null; return; } open(note.id); };
  const down = (e: React.PointerEvent) => {
    if (!onLong || e.button > 0) return;
    const p = { t: 0, x: e.clientX, y: e.clientY, fired: false };
    p.t = window.setTimeout(() => { p.fired = true; onLong(note.id); try { navigator.vibrate?.(15); } catch { /* ignore */ } }, 500);
    press.current = p;
  };
  const cancel = (e: React.PointerEvent) => { const p = press.current; if (p && !p.fired && (e.type !== 'pointermove' || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10)) { clearTimeout(p.t); press.current = null; } };
  const checklists = note.blocks.filter((b) => b.type === 'checklist').flatMap((b) => (b.type === 'checklist' ? b.items : []));
  const done = checklists.filter((i) => i.done).length;
  return (
    <article className={`card c-${note.color}${picked ? ' picked' : ''}${picked !== undefined ? ' picking' : ''}`} onClick={onOpen} onPointerDown={down} onPointerMove={cancel} onPointerUp={cancel} onPointerCancel={cancel}
      onContextMenu={(e) => { if (onLong) e.preventDefault(); }} aria-pressed={picked}>
      {picked !== undefined && <span className="pick-mark" aria-hidden>{picked && <Check size={15} />}</span>}
      {note.fav && <span className="fav-mark" title={$t("Preferita")}><Star size={14} fill="currentColor" /></span>}
      {note.pinned && <span className="pin-mark" title={$t("Fissata")}><Pin size={14} fill="currentColor" /></span>}
      <NotePreview note={note} />
      <h2>{note.title || <span className="muted">{(!note.enc && firstLine(note)) || $t("Senza titolo")}</span>}</h2>
      <footer>
        <time className="card-date" dateTime={new Date(note.updatedAt).toISOString()}>{fmtDate(note.updatedAt)}</time>
        {openMarks(note) > 0 && <span className="mark-badge" title={$t("Promemoria da completare")}><ListTodo size={12} /> {openMarks(note)}</span>}
        {checklists.length > 0 && <span className="muted check-count"><ListChecks size={13} /> {done}/{checklists.length}</span>}
        {note.tags.map((t) => { const m = getOrgs().tags[t]; return <span key={t} className="tag" style={m ? { background: m.color, color: textOn(m.color) } : undefined}>#{t}</span>; })}
        {trash && (
          <button className="text-btn" onClick={(e) => { e.stopPropagation(); saveNote({ ...note, deletedAt: null }); }}>{$t("Ripristina")}</button>
        )}
      </footer>
      {hits.length > 0 && (
        <div className="hit-row" onClick={(e) => e.stopPropagation()}>
          {hits.map((h, k) => (
            <button key={k} className="hit" onClick={() => {
              open(note.id);
              // Then to the spot: the page, or the recording at that minute.
              if (h.page) setTimeout(() => dispatchEvent(new CustomEvent('goto', { detail: { note: note.id, page: h.page } })), 300);
              if (h.rec) setTimeout(() => dispatchEvent(new CustomEvent('open-rec', { detail: { note: note.id, rec: h.rec!.id, t: h.rec!.t } })), 500);
            }}>{h.label}</button>
          ))}
        </div>
      )}
    </article>
  );
});

/** The group of a date in the day-by-day list: today, yesterday, this week, this month, then month by month. */
const dayGroup = (t: number) => {
  const d = new Date(t), now = new Date();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const day = 864e5;
  if (t >= start.getTime()) return $t("Oggi");
  if (t >= start.getTime() - day) return $t("Ieri");
  const monday = new Date(start); monday.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (t >= monday.getTime()) return $t("Questa settimana");
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return $t("Questo mese");
  const m = d.toLocaleDateString(locale(), { month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  return m.charAt(0).toUpperCase() + m.slice(1);
};

const fmtDate = (t: number) => {
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};

const SYNC_LABEL = { off: '', syncing: $t("Sincronizzazione…"), ok: $t("Sincronizzato"), offline: $t("Offline: sincronizzo appena torna la rete"), error: $t("Errore di sincronizzazione") };

function sheetLabel() {
  const d = getDefaultSheet();
  const f = PAGE_FORMATS.find((x) => x.id === d.format)!;
  return `${f.id === 'custom' && d.custom ? `${d.custom.w}×${d.custom.h} mm` : f.label}${d.landscape ? ` · ${$t("Orizzontale")}` : ''} · ${paperLabel(d.paper)}`;
}

/** The notes by date: a month with the number of notes of each day; the notes of the chosen day, week or month. */
function NotesByDate({ notes, render }: { notes: Note[]; render: (n: Note) => ReactNode }) {
  const [by, setBy] = useState<'updatedAt' | 'createdAt'>('updatedAt');
  const [span, setSpan] = useState<'day' | 'week' | 'month'>('day');
  const [day, setDay] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  const key = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const n of notes) m.set(key(n[by]), (m.get(key(n[by])) ?? 0) + 1); return m; }, [notes, by]);
  // Monday first; the grid shows whole weeks.
  const first = new Date(month); first.setDate(1 - ((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; }).filter((d, i) => i < 35 || d.getMonth() === month.getMonth());
  const from = new Date(day), to = new Date(day);
  if (span === 'week') { from.setDate(day.getDate() - ((day.getDay() + 6) % 7)); to.setTime(from.getTime()); to.setDate(from.getDate() + 7); }
  else if (span === 'month') { from.setDate(1); to.setTime(from.getTime()); to.setMonth(from.getMonth() + 1); }
  else to.setDate(day.getDate() + 1);
  const list = notes.filter((n) => n[by] >= from.getTime() && n[by] < to.getTime()).sort((a, b) => b[by] - a[by]);
  const loc = locale();
  const today = key(Date.now());
  const label = span === 'day' ? day.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' })
    : span === 'week' ? $t("Settimana dal {0}", [from.toLocaleDateString(loc, { day: 'numeric', month: 'long' })])
    : from.toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  const week = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc, { weekday: 'narrow' }));
  return (
    <div className="nbd">
      <div className="nbd-cal">
        <div className="nbd-head">
          <button className="icon" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label={$t("Mese precedente")}><ChevronLeft size={18} /></button>
          <b>{month.toLocaleDateString(loc, { month: 'long', year: 'numeric' })}</b>
          <button className="icon" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label={$t("Mese successivo")}><ChevronRight size={18} /></button>
        </div>
        <div className="nbd-grid">
          {week.map((w, i) => <span key={i} className="nbd-wd">{w}</span>)}
          {cells.map((d) => {
            const k = key(d.getTime()), c = counts.get(k) ?? 0;
            const inRange = d >= from && d < to;
            return (
              <button key={k} className={`nbd-day${d.getMonth() !== month.getMonth() ? ' out' : ''}${k === today ? ' today' : ''}${inRange ? ' sel' : ''}`} onClick={() => { setDay(d); if (span === 'month') setSpan('day'); }} aria-label={d.toLocaleDateString(loc) + (c ? ` · ${c}` : '')}>
                <span>{d.getDate()}</span>{c > 0 && <i>{c > 9 ? '9+' : c}</i>}
              </button>
            );
          })}
        </div>
        <div className="seg mini full">
          {(['day', 'week', 'month'] as const).map((s2) => <button key={s2} className={span === s2 ? 'on' : ''} onClick={() => { setSpan(s2); if (s2 === 'month') setDay(new Date(month)); }}>{s2 === 'day' ? $t("Giorno") : s2 === 'week' ? $t("Settimana") : $t("Mese")}</button>)}
        </div>
        <div className="seg mini full">
          <button className={by === 'updatedAt' ? 'on' : ''} onClick={() => setBy('updatedAt')}>{$t("Modificate")}</button>
          <button className={by === 'createdAt' ? 'on' : ''} onClick={() => setBy('createdAt')}>{$t("Create")}</button>
        </div>
      </div>
      <div className="nbd-list">
        <p className="set-sub">{label} · {list.length === 1 ? $t("1 nota") : $t("{0} note", [list.length])}</p>
        <main className="grid">{list.length ? list.map(render) : <p className="empty">{$t("Nessuna nota in questo periodo.")}</p>}</main>
      </div>
    </div>
  );
}

/** Phone only (CSS): the main places one thumb away. Settings → Aspetto can turn it off. */
function BottomNav({ kind, home, onHome, onFav, onTrash, onSettings }: { kind: string; home: boolean; onHome: () => void; onFav: () => void; onTrash: () => void; onSettings: () => void }) {
  const [on, setOn] = useState(getBottomNavOn);
  useEffect(() => { const f = () => setOn(getBottomNavOn()); addEventListener('bottomnav', f); return () => removeEventListener('bottomnav', f); }, []);
  if (!on) return null;
  return (
    <nav className="bnav" aria-label={$t("Navigazione")}>
      <button className={home ? 'on' : ''} onClick={onHome}><Home size={21} /><span>{$t("Note")}</span></button>
      <button className={kind === 'fav' ? 'on' : ''} onClick={onFav}><Star size={21} /><span>{$t("Preferite")}</span></button>
      <button onClick={onTrash}><Trash2 size={21} /><span>{$t("Cestino")}</span></button>
      <button onClick={onSettings}><Settings size={21} /><span>{$t("Impostazioni")}</span></button>
    </nav>
  );
}

/** At lesson time (Settings → Orario delle lezioni): the lesson, with its notes and the recorder one tap away. */
function LessonNow({ go }: { go: (v: { name: 'edit'; id: string }) => void }) {
  useLessons();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  // The next lesson of the day stays at the top of the home all day, not only in the last 15 minutes.
  const ln = lessonNow(new Date(), 24 * 60);
  if (!ln) return null;
  const when = !ln.startsIn ? $t("Ora") : ln.startsIn <= 60 ? $t("Tra {0} min", [ln.startsIn]) : $t("Alle {0}", [ln.lesson.start]);
  const open = async (record: boolean) => {
    const n = await lessonNote(ln.lesson);
    go({ name: 'edit', id: n.id });
    if (record) setTimeout(() => dispatchEvent(new Event('rec-start')), 700);
  };
  return (
    <section className="lesson-now" aria-label={$t("Lezione")}>
      <span className="lesson-l"><span className="lesson-ic"><CalendarClock size={18} /></span><span><small>{ln.startsIn ? $t("Prossima lezione") : $t("Lezione in corso")} · {when}</small><b>{lessonLabel(ln.lesson)}</b></span></span>
      <span className="lesson-btns">
        <button className="btn soft" onClick={() => void open(false)}><PenLine size={15} /> {$t("Appunti della lezione")}</button>
        <button className="btn quiet" onClick={() => void open(true)}><Mic size={15} /> {$t("Registra")}</button>
      </span>
    </section>
  );
}

/** 1.9.07: the bar of a selection of notes (long press on a card, or «Seleziona»). */
function PickBar({ ids, notes, allTags, trash, onAll, onDone }: { ids: Set<string>; notes: Note[]; allTags: string[]; trash: boolean; onAll: () => void; onDone: () => void }) {
  const list = notes.filter((n) => ids.has(n.id));
  const n = list.length;
  const each = async (f: (x: Note) => Note) => { for (const x of list) await saveNote(f(x)); };
  const move = async () => {
    const fs = getOrgs().folders;
    const label = (id: string) => pathOf(id).map((f) => f.name).join(' › ');
    const opts = [{ label: $t("Schermata principale"), id: '' }, ...fs.map((f) => ({ label: label(f.id), id: f.id })).sort((a, b) => a.label.localeCompare(b.label, locale(), { numeric: true }))];
    const i = await choose($t("Dove sposto {0|la nota|le {0} note}?", [n]), opts.map((o) => ({ label: o.label })));
    if (i == null || i < 0) return;
    await each((x) => ({ ...x, folder: opts[i].id || undefined }));
    toast($t("{0} {0|nota spostata|note spostate} in «{1}»", [n, opts[i].label]));
    onDone();
  };
  const tagIt = async () => {
    // 1.9.07: every tag of the app (not only those already used in this folder).
    const tags = [...allTags].sort((a, b) => a.localeCompare(b, locale()));
    const i = tags.length ? await choose($t("Quale etichetta metto a {0} {0|nota|note}?", [n]), [...tags.map((t) => ({ label: '#' + t })), { label: $t("Nuova etichetta…") }]) : tags.length;
    if (i == null || i < 0) return;
    const t = i < tags.length ? tags[i] : (await ask($t("Nome della nuova etichetta")))?.trim().replace(/^#/, '');
    if (!t) return;
    await each((x) => (x.tags.includes(t) ? x : { ...x, tags: [...x.tags, t] }));
    toast($t("Etichetta «{0}» messa a {1} {1|nota|note}", [t, n]));
    onDone();
  };
  const allFav = n > 0 && list.every((x) => x.fav);
  const fav = async () => { await each((x) => ({ ...x, fav: allFav ? undefined : true })); onDone(); };
  const toTrash = async () => {
    if (!(await confirmAsk($t("Spostare {0} {0|nota|note} nel cestino?", [n]), { ok: $t("Sposta nel cestino"), danger: true }))) return;
    const now = Date.now();
    await each((x) => ({ ...x, deletedAt: now }));
    toast($t("{0} {0|nota|note} nel cestino", [n]), { label: $t("Annulla"), run: () => { for (const x of list) void saveNote({ ...x, deletedAt: null }); } });
    onDone();
  };
  const restore = async () => { await each((x) => ({ ...x, deletedAt: null })); toast($t("{0} {0|nota ripristinata|note ripristinate}", [n])); onDone(); };
  const purge = async () => {
    if (!(await confirmAsk($t("Eliminare definitivamente {0} {0|nota|note}? Non si {0|potrà|potranno} più recuperare.", [n]), { ok: $t("Elimina"), danger: true }))) return;
    await purgeNotes(list);
    onDone();
  };
  return (
    <div className="pick-bar" role="toolbar" aria-label={$t("Note selezionate")}>
      <button className="icon" onClick={onDone} aria-label={$t("Fine selezione")} title={$t("Fine selezione")}><X size={20} /></button>
      <b className="pick-count">{n ? $t("{0} {0|selezionata|selezionate}", [n]) : $t("Tocca le note da selezionare")}</b>
      <button className="chip" onClick={onAll}>{$t("Tutte")}</button>
      {trash ? <>
        <button className="pick-act" disabled={!n} onClick={() => void restore()}><ArrowLeft size={18} /><span>{$t("Ripristina")}</span></button>
        <button className="pick-act danger" disabled={!n} onClick={() => void purge()}><Trash2 size={18} /><span>{$t("Elimina")}</span></button>
      </> : <>
        <button className="pick-act" disabled={!n} onClick={() => void move()}><FolderInput size={18} /><span>{$t("Sposta")}</span></button>
        <button className="pick-act" disabled={!n} onClick={() => void tagIt()}><Hash size={18} /><span>{$t("Etichetta")}</span></button>
        <button className="pick-act" disabled={!n} onClick={() => void fav()}><Star size={18} fill={allFav ? 'currentColor' : 'none'} /><span>{allFav ? $t("Togli preferita") : $t("Preferita")}</span></button>
        <button className="pick-act danger" disabled={!n} onClick={() => void toTrash()}><Trash2 size={18} /><span>{$t("Cestino")}</span></button>
      </>}
    </div>
  );
}
