import { useEffect, useRef, useState } from 'react';
import { Check, FileDown, FolderPlus, Home, Plus, Star, X } from 'lucide-react';
import { scanNotes } from '../db';
import { childrenOf, FOLDER_COLORS, getOrgs, pathOf, saveFolder, useOrgs } from '../orgs';
import { FolderMark } from './Folders';
import { ask } from '../dialogs';
import { hookImportAsk, type ImportReq } from '../importask';
import { $t } from '../i18n';
import { TextIn } from './TextField';
import { useBackClose } from '../backkey';

const cleanTag = (t: string) => t.trim().replace(/^#/, '').toLowerCase();

/** Asked after a file is imported: name, folder, tags, favourite. Skipping keeps the note as it came out. */
/** Folders chosen in the last imports (most recent first), offered first next time. */
const recentFolders = (): string[] => { try { return JSON.parse(localStorage.getItem('importFolders') || '[]'); } catch { return []; } };
const keepRecent = (id: string) => { try { localStorage.setItem('importFolders', JSON.stringify([id, ...recentFolders().filter((x) => x !== id)].slice(0, 5))); } catch { /* ignore */ } };

/** Asked after a file is imported: name, folder, tags, favourite. Skipping keeps the note as it came out. */
export default function ImportSheet() {
  const [list, setList] = useState<ImportReq[]>([]);
  useEffect(() => { hookImportAsk((r) => setList((l) => [...l, r])); return () => hookImportAsk(null); }, []);
  const cur = list[0];
  if (!cur) return null;
  // Files still to come: the ones waiting here, or the ones the import says will follow.
  const rest = Math.max(list.length - 1, cur.rest ?? 0);
  return <Sheet key={cur.note.id} req={cur} rest={rest} done={(n, same) => {
    cur.resolve(n, same);
    if (same) {
      // «Stesse scelte per gli altri file»: folder, tags and favourite go to every file waiting; each keeps its name.
      for (const r of list.slice(1)) r.resolve({ ...r.note, folder: n.folder, tags: [...new Set([...(r.note.tags ?? []), ...(n.tags ?? [])])], fav: n.fav }, true);
      setList([]);
    } else setList((l) => l.slice(1));
  }} />;
}

function Sheet({ req, rest, done }: { req: ImportReq; rest: number; done: (n: ImportReq["note"], same?: boolean) => void }) {
  useOrgs();
  const n0 = req.note;
  const [title, setTitle] = useState(n0.title || req.fileName.replace(/\.[^.]+$/, ''));
  const [folder, setFolder] = useState(req.folder ?? n0.folder ?? '');
  const [tags, setTags] = useState<string[]>([...new Set([...(n0.tags ?? []), ...(req.tag ? [req.tag] : [])])]);
  const [fav, setFav] = useState(!!n0.fav);
  const [draft, setDraft] = useState('');
  const [known, setKnown] = useState<{ t: string; k: number }[]>([]);
  const [all, setAll] = useState(false);
  const [find, setFind] = useState('');
  const [same, setSame] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Tags already used, the most used first.
  useEffect(() => { scanNotes((x) => !x.deletedAt && !x.purged && !x.secure ? x.tags : null).then((l) => {
    const c = new Map<string, number>();
    for (const t of l.flat()) c.set(t, (c.get(t) ?? 0) + 1);
    setKnown([...c].map(([t, k]) => ({ t, k })).sort((a, b) => b.k - a.k || a.t.localeCompare(b.t)));
  }); }, []);
  const folders = getOrgs().folders;
  const byId = new Map(folders.map((f) => [f.id, f]));
  // A few folders at hand: the one chosen, the one the import started from, the last ones used, then the first ones.
  const quick = [...new Set([folder, req.folder ?? '', ...recentFolders(), ...childrenOf(null).map((f) => f.id)])].filter((id) => id && byId.has(id)).slice(0, 6);
  const pages = n0.blocks.reduce((s, b) => s + (b.type === 'ink' ? b.pages.length : 0), 0);
  const addTag = (raw: string) => {
    const add = raw.split(/[,;\n]+/).map(cleanTag).filter(Boolean);
    if (add.length) setTags((x) => [...new Set([...x, ...add])]);
    setDraft('');
  };
  const toggleTag = (t: string) => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  const save = () => {
    const t = draft ? [...new Set([...tags, ...draft.split(/[,;]+/).map(cleanTag)])].filter(Boolean) : tags;
    if (folder) keepRecent(folder);
    done({ ...n0, title: title.trim() || n0.title, folder: folder || undefined, tags: t, fav: fav || undefined }, same);
  };
  const skip = () => done(n0);
  const newFolder = async () => {
    const name = (await ask($t("Nome della nuova cartella"), ''))?.trim();
    if (!name) return;
    const id = crypto.randomUUID();
    saveFolder({ id, name, parent: folder || null, color: FOLDER_COLORS[folders.length % FOLDER_COLORS.length], icon: 'folder', cover: 'plain', order: Date.now() });
    setFolder(id); setAll(false);
  };
  // 1.9.08: the Android back key works like X («Salta»): before, the app went to the background with the window open.
  useBackClose(skip);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dlg-backdrop')) { e.stopPropagation(); skip(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const d = cleanTag(draft);
  const suggest = known.filter((x) => !tags.includes(x.t) && (!d || x.t.includes(d))).slice(0, 10);
  const label = (id: string) => pathOf(id).map((p) => p.name).join(' › ');
  const f = find.trim().toLowerCase();
  const tree = (parent: string | null, depth: number): React.ReactNode[] => childrenOf(parent).flatMap((x) => {
    const kids = tree(x.id, depth + 1);
    const hit = !f || x.name.toLowerCase().includes(f);
    if (!hit && !kids.length) return [];
    return [
      <button key={x.id} type="button" role="option" aria-selected={folder === x.id} className={folder === x.id ? 'more-item on' : 'more-item'} style={{ paddingLeft: 8 + (f ? 0 : depth * 18) }}
        onClick={() => { setFolder(x.id); setAll(false); setFind(''); }}><FolderMark f={x} />{f ? label(x.id) : x.name}{folder === x.id && <Check size={15} className="import-check" />}</button>,
      ...kids,
    ];
  });
  return (
    // 1.9.05: a tap outside does not throw the choices away (only «Salta», X or Esc).
    <div className="sheet-backdrop import-sheet-bd" style={{ zIndex: 60 }} onPointerDown={(e) => e.stopPropagation()}>
      <div ref={box} className="sheet import-sheet" role="dialog" aria-label={$t("Dettagli del file importato")} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b><FileDown size={16} style={{ verticalAlign: -2 }} /> {$t("File importato")}</b><button className="icon small" onClick={skip} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <p className="muted small" style={{ margin: 0 }}>{req.fileName}{pages ? ` · ${pages === 1 ? $t("1 pagina") : $t("{0} {0|pagina|pagine}", [pages])}` : ''}{rest > 0 ? ` · ${rest === 1 ? $t("ancora 1 file") : $t("ancora {0} file", [rest])}` : ''}</p>
        <label className="muted small">{$t("Titolo")}</label>
        <TextIn className="import-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label={$t("Titolo")} />
        <label className="muted small">{$t("Cartella")}</label>
        <div className="import-folders" role="group" aria-label={$t("Cartella")}>
          <button type="button" className={!folder ? 'chip on' : 'chip'} onClick={() => setFolder('')}><Home size={13} /> {$t("Schermata principale")}</button>
          {quick.map((id) => <button key={id} type="button" className={folder === id ? 'chip on' : 'chip'} data-folder={id} onClick={() => setFolder(id)} title={label(id)}><FolderMark f={byId.get(id)!} size={13} /> {byId.get(id)!.name}</button>)}
          {folders.length > quick.length && <button type="button" className={all ? 'chip on' : 'chip'} onClick={() => setAll(!all)} aria-expanded={all}>{$t("Tutte le cartelle…")}</button>}
          <button type="button" className="chip" onClick={() => void newFolder()}><FolderPlus size={13} /> {$t("Nuova")}</button>
        </div>
        {folder && pathOf(folder).length > 1 && <p className="muted small import-path">{label(folder)}</p>}
        {all && (
          <div className="import-tree">
            {folders.length > 8 && <TextIn type="search" className="import-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder={$t("Cerca una cartella")} aria-label={$t("Cerca una cartella")} />}
            <div className="more-list" role="listbox" aria-label={$t("Tutte le cartelle")}>{tree(null, 0)}</div>
          </div>
        )}
        <label className="muted small">{$t("Etichette")}</label>
        <div className="import-tags">
          {tags.map((t) => <button key={t} type="button" className="chip on" onClick={() => toggleTag(t)} aria-label={$t("Togli l'etichetta {0}", [t])}>#{t} <X size={12} /></button>)}
          <TextIn className="import-tag-in" type="text" placeholder={$t("Nuova etichetta")} value={draft}
            onChange={(e) => { const v = e.target.value; if (/[,;]/.test(v)) addTag(v); else setDraft(v); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(draft); } }} aria-label={$t("Aggiungi etichetta")} enterKeyHint="done" />
          {d && <button type="button" className="chip add" onClick={() => addTag(draft)}><Plus size={13} /> {$t("Aggiungi")}</button>}
        </div>
        {suggest.length > 0 && <div className="import-tags sugg"><span className="muted small">{$t("Già usate:")}</span>{suggest.map((x) => <button key={x.t} type="button" className="chip" onClick={() => { toggleTag(x.t); setDraft(''); }}>#{x.t}</button>)}</div>}
        <label className="import-fav"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> <Star size={14} /> {$t("Metti tra i preferiti")}</label>
        {rest > 0 && <label className="import-fav import-same"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> {rest === 1 ? $t("Stessa cartella ed etichette anche per l’altro file") : $t("Stessa cartella ed etichette anche per {0|l’altro file|gli altri {0} file}", [rest])}</label>}
        <div className="row" style={{ gap: 8, marginTop: 4 }}>
          <button className="btn" onClick={skip}>{$t("Salta")}</button>
          <span className="spacer" />
          <button className="btn primary import-ok" onClick={save}>{$t("Conferma")}</button>
        </div>
      </div>
    </div>
  );
}
