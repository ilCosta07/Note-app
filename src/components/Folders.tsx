import { useRef, useState } from 'react';
import { ChevronRight, Folder as FolderI, MoreVertical, X } from 'lucide-react';
import { db, saveNote, type Note } from '../db';
import { childrenOf, COVERS, deleteFolder, FOLDER_COLORS, getOrgs, saveFolder, setTagMeta, subtree, useOrgs, type Folder } from '../orgs';
import FolderIcon, { IconPicker } from './FolderIcon';
import { useFileUrl } from './Items';
import { ask, confirmAsk } from '../dialogs';
import { $t } from '../i18n';

/** Cover background for a folder: preset pattern in the folder colour, or an own photo. */
function useCover(f: Folder): React.CSSProperties {
  const url = useFileUrl(f.cover?.startsWith('file:') ? f.cover.slice(5) : undefined);
  if (url) return { background: `center / cover url("${url}")` };
  const c = COVERS.find((x) => x.id === f.cover) ?? COVERS[0];
  return { background: c.css, ['--folder-color' as string]: f.color };
}

export function FolderCard({ f, count, onOpen, onEdit }: { f: Folder; count: number; onOpen: () => void; onEdit: () => void }) {
  const cover = useCover(f);
  const subs = childrenOf(f.id).length;
  return (
    <article className="folder-card" onClick={onOpen}>
      <div className="folder-cover" style={cover}><span className="folder-badge" style={{ color: f.color }}><FolderIcon name={f.icon} size={18} /></span></div>
      <div className="folder-info">
        <b>{f.name}</b>
        <span className="muted small">{count === 1 ? $t("1 nota") : $t("{0} note", [count])}{subs ? ` · ${subs} ${subs === 1 ? 'sezione' : 'sezioni'}` : ''}</span>
      </div>
      <button className="icon small folder-more" onClick={(e) => { e.stopPropagation(); onEdit(); }} aria-label={$t("Modifica cartella")}><MoreVertical size={16} /></button>
    </article>
  );
}

/** Edit a folder / notebook: name, colour, icon, cover, where it is; or delete it. */
export function FolderSheet({ folder, notes, onClose, onDeleted }: { folder: Folder; notes: Note[]; onClose: () => void; onDeleted: () => void }) {
  const orgs = useOrgs();
  const [f, setF] = useState<Folder>(folder);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Folder>) => { const n = { ...f, ...p }; setF(n); saveFolder(n); };
  const cover = useCover(f);
  const inside = subtree(f.id);
  const parents = orgs.folders.filter((x) => !inside.has(x.id));
  const remove = async () => {
    const own = notes.filter((n) => n.folder === f.id);
    const subs = orgs.folders.filter((x) => x.parent === f.id).length;
    const where = f.parent ? $t("nella cartella superiore") : $t("nella schermata principale");
    const what = [own.length ? (own.length === 1 ? $t("la nota") : $t("le {0} note", [own.length])) : '', subs ? (subs === 1 ? $t("la sottocartella") : $t("le {0} sottocartelle", [subs])) : ''].filter(Boolean).join(' e ');
    if (!await confirmAsk($t("Eliminare la cartella “{0}”?", [f.name]) + (what ? $t("\n{0} che contiene passa{1} {2}: nessuna nota viene eliminata.", [what[0].toUpperCase() + what.slice(1), own.length + subs > 1 ? 'no' : '', where]) : ''))) return;
    for (const n of own) await saveNote({ ...n, folder: f.parent ?? undefined });
    deleteFolder(f.id);
    onDeleted();
  };
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Cartella / quaderno")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <div className="folder-preview" style={cover}><span className="folder-badge" style={{ color: f.color }}><FolderIcon name={f.icon} size={22} /></span></div>
        <input className="secret-pw" value={f.name} onChange={(e) => set({ name: e.target.value })} aria-label={$t("Nome")} />
        <p className="panel-label">{$t("Colore")}</p>
        <div className="sw-row">{FOLDER_COLORS.map((c) => <button key={c} className={f.color === c ? 'sw on' : 'sw'} style={{ background: c }} aria-label={c} onClick={() => set({ color: c })} />)}</div>
        <p className="panel-label">{$t("Icona (per materia)")}</p>
        <IconPicker value={f.icon} onPick={(i) => set({ icon: i })} />
        <p className="panel-label">{$t("Copertina")}</p>
        <div className="covers">
          {COVERS.map((c) => <button key={c.id} className={f.cover === c.id ? 'cover on' : 'cover'} title={c.label} style={{ background: c.css, ['--folder-color' as string]: f.color }} onClick={() => set({ cover: c.id })} />)}
          <button className={f.cover?.startsWith('file:') ? 'cover on own' : 'cover own'} onClick={() => file.current?.click()}>{$t("Foto")}</button>
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
          const fl = e.target.files?.[0]; e.target.value = '';
          if (!fl) return;
          const { addFile } = await import('../files');
          set({ cover: 'file:' + (await addFile(fl, fl.type || 'image/jpeg')) });
        }} />
        <p className="panel-label">{$t("Si trova in")}</p>
        <select className="select" value={f.parent ?? ''} onChange={(e) => set({ parent: e.target.value || null })}>
          <option value="">{$t("Schermata principale")}</option>
          {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn danger" onClick={remove}>{$t("Elimina cartella")}</button>
      </div>
    </div>
  );
}

/** Choose the folder of a note. */
export function MoveSheet({ note, onMove, onClose }: { note: Note; onMove: (folder: string | undefined) => void; onClose: () => void }) {
  useOrgs();
  const row = (f: Folder, depth: number): React.ReactNode => (
    <div key={f.id}>
      <button className={note.folder === f.id ? 'more-item on' : 'more-item'} style={{ paddingLeft: 6 + depth * 18 }} onClick={() => onMove(f.id)}>
        <span className="more-ic" style={{ color: f.color }}><FolderIcon name={f.icon} size={18} /></span>{f.name}
      </button>
      {childrenOf(f.id).map((c) => row(c, depth + 1))}
    </div>
  );
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Sposta in…")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <div className="more-list">
          <button className={!note.folder ? 'more-item on' : 'more-item'} onClick={() => onMove(undefined)}><span className="more-ic"><FolderI size={18} /></span>{$t("Schermata principale")}</button>
          {childrenOf(null).map((f) => row(f, 0))}
        </div>
        {getOrgs().folders.length === 0 && <p className="muted small">{$t("Non hai ancora cartelle: creane una dal pulsante + nella schermata principale.")}</p>}
      </div>
    </div>
  );
}

/** Colour and icon of each tag. */
export function TagSheet({ tags, onClose }: { tags: string[]; onClose: () => void }) {
  const orgs = useOrgs();
  const [open, setOpen] = useState<string | null>(null);
  const rename = async (t: string) => {
    const n = (await ask($t("Nuovo nome dell’etichetta"), t))?.trim().replace(/^#/, '').toLowerCase();
    if (!n || n === t) return;
    for (const note of await db.notes.toArray()) if (note.tags.includes(t)) await saveNote({ ...note, tags: [...new Set(note.tags.map((x) => (x === t ? n : x)))] });
    if (orgs.tags[t]) { setTagMeta(n, orgs.tags[t]); setTagMeta(t, null); }
  };
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Etichette")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <div className="more-list">
          {tags.map((t) => {
            const m = orgs.tags[t];
            return (
              <div key={t}>
                <button className="more-item" onClick={() => setOpen(open === t ? null : t)}>
                  <span className="tag-dot" style={{ background: m?.color ?? 'var(--border)' }}>{m?.icon && <FolderIcon name={m.icon} size={13} color="#fff" />}</span>
                  #{t}<span className="spacer" /><ChevronRight size={16} />
                </button>
                {open === t && (
                  <div className="tag-edit">
                    <div className="sw-row">{FOLDER_COLORS.map((c) => <button key={c} className={m?.color === c ? 'sw on' : 'sw'} style={{ background: c }} aria-label={c} onClick={() => setTagMeta(t, { color: c, icon: m?.icon })} />)}</div>
                    <IconPicker value={m?.icon} size={16} onPick={(i) => setTagMeta(t, { color: m?.color ?? FOLDER_COLORS[0], icon: i })} />
                    <div className="row"><button className="text-btn" onClick={() => rename(t)}>{$t("Rinomina")}</button>{m && <button className="text-btn" onClick={() => setTagMeta(t, null)}>{$t("Togli colore")}</button>}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
