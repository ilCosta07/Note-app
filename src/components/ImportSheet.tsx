import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, Star, X } from 'lucide-react';
import { scanNotes } from '../db';
import { getOrgs, pathOf } from '../orgs';
import { hookImportAsk, type ImportReq } from '../importask';
import { $t } from '../i18n';

const cleanTag = (t: string) => t.trim().replace(/^#/, '').toLowerCase();

/** Asked after a file is imported: name, folder, tags, favourite. Skipping keeps the note as it came out. */
export default function ImportSheet() {
  const [list, setList] = useState<ImportReq[]>([]);
  useEffect(() => { hookImportAsk((r) => setList((l) => [...l, r])); return () => hookImportAsk(null); }, []);
  const cur = list[0];
  if (!cur) return null;
  return <Sheet key={cur.note.id} req={cur} done={(n) => { cur.resolve(n); setList((l) => l.slice(1)); }} />;
}

function Sheet({ req, done }: { req: ImportReq; done: (n: ImportReq["note"]) => void }) {
  const n0 = req.note;
  const [title, setTitle] = useState(n0.title || req.fileName.replace(/\.[^.]+$/, ''));
  const [folder, setFolder] = useState(req.folder ?? n0.folder ?? '');
  const [tags, setTags] = useState<string[]>([...new Set([...(n0.tags ?? []), ...(req.tag ? [req.tag] : [])])]);
  const [fav, setFav] = useState(!!n0.fav);
  const [draft, setDraft] = useState('');
  const [known, setKnown] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { scanNotes((x) => !x.deletedAt && !x.purged && !x.secure ? x.tags : null).then((all) => setKnown([...new Set(all.flat())].sort())); }, []);
  const folders = useMemo(() => {
    const fs = getOrgs().folders;
    return fs.map((f) => ({ id: f.id, label: pathOf(f.id).map((p) => p.name).join(' › ') })).sort((a, b) => a.label.localeCompare(b.label));
  }, []);
  const pages = n0.blocks.reduce((s, b) => s + (b.type === 'ink' ? b.pages.length : 0), 0);
  const addTag = (raw: string) => { const t = cleanTag(raw); if (t && !tags.includes(t)) setTags((x) => [...x, t]); setDraft(''); };
  const save = () => {
    const t = draft ? [...new Set([...tags, cleanTag(draft)])].filter(Boolean) : tags;
    done({ ...n0, title: title.trim() || n0.title, folder: folder || undefined, tags: t, fav: fav || undefined });
  };
  const skip = () => done(n0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); skip(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const suggest = known.filter((t) => !tags.includes(t) && (!draft || t.includes(cleanTag(draft)))).slice(0, 8);
  return (
    <div className="sheet-backdrop import-sheet-bd" style={{ zIndex: 60 }} onPointerDown={skip}>
      <div ref={box} className="sheet import-sheet" role="dialog" aria-label={$t("Dettagli del file importato")} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b><FileDown size={16} style={{ verticalAlign: -2 }} /> {$t("File importato")}</b><button className="icon small" onClick={skip} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <p className="muted small" style={{ margin: 0 }}>{req.fileName}{pages ? ` · ${pages === 1 ? $t("1 pagina") : $t("{0} pagine", [pages])}` : ''}</p>
        <label className="muted small">{$t("Titolo")}</label>
        <input className="import-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label={$t("Titolo")} />
        <label className="muted small">{$t("Cartella")}</label>
        <select className="import-folder" value={folder} onChange={(e) => setFolder(e.target.value)} aria-label={$t("Cartella")}>
          <option value="">{$t("Nessuna (in cima)")}</option>
          {folders.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <label className="muted small">{$t("Etichette")}</label>
        <div className="import-tags">
          {tags.map((t) => <button key={t} className="chip on" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={$t("Togli l'etichetta {0}", [t])}>#{t} <X size={12} /></button>)}
          <input className="import-tag-in" type="text" placeholder={$t("Aggiungi etichetta")} value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(draft); } }} aria-label={$t("Aggiungi etichetta")} />
        </div>
        {suggest.length > 0 && <div className="import-tags sugg">{suggest.map((t) => <button key={t} className="chip" onClick={() => addTag(t)}>#{t}</button>)}</div>}
        <label className="import-fav"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> <Star size={14} /> {$t("Metti tra i preferiti")}</label>
        <div className="row" style={{ gap: 8, marginTop: 4 }}>
          <button className="btn" onClick={skip}>{$t("Salta")}</button>
          <span className="spacer" />
          <button className="btn primary import-ok" onClick={save}>{$t("Conferma")}</button>
        </div>
      </div>
    </div>
  );
}
