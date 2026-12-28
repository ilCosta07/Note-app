import { useRef, useState } from 'react';
import { colorName } from './colors';
import { ChevronRight, Folder as FolderI, FolderPlus, MoreVertical, X } from 'lucide-react';
import { db, saveNote, type Note } from '../db';
import { childrenOf, COVERS, deleteFolder, FOLDER_COLORS, FOLDER_COLOR_NAMES, getOrgs, isNotebook, saveFolder, setTagMeta, subtree, useOrgs, type Folder } from '../orgs';
import { getLessons, setLessons } from '../timetable';
const fcName = (c: string) => (FOLDER_COLOR_NAMES[c] ? $t(FOLDER_COLOR_NAMES[c]) : colorName(c));
import FolderIcon, { IconPicker } from './FolderIcon';
import { useFileUrl } from './Items';
import { ask, confirmAsk } from '../dialogs';
import { $t } from '../i18n';
import { TextIn } from './TextField';
import { textOn } from '../contrast';

/** Cover background for a folder: preset pattern in the folder colour, or an own photo. */
function useCover(f: Folder): React.CSSProperties {
  const url = useFileUrl(f.cover?.startsWith('file:') ? f.cover.slice(5) : undefined);
  if (url) return { background: `center / cover url("${url}")` };
  const c = COVERS.find((x) => x.id === f.cover) ?? COVERS[0];
  return { background: c.css, ['--folder-color' as string]: f.color };
}

/** Small mark next to a folder name: a little notebook or a little folder, in its colour. */
export function FolderMark({ f, size = 16 }: { f: Folder; size?: number }) {
  return isNotebook(f)
    ? <svg className="fmark" width={size * 0.82} height={size} viewBox="0 0 14 17" aria-hidden><rect x="1" y="1" width="12" height="15" rx="2.5" fill={f.color} /><rect x="3.5" y="1" width="1.6" height="15" fill="rgb(0 0 0 / .2)" /></svg>
    : <svg className="fmark" width={size} height={size * 0.82} viewBox="0 0 17 14" aria-hidden><path d="M1 3a2 2 0 0 1 2-2h3.5l1.5 1.5H14a2 2 0 0 1 2 2V11a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill={f.color} /></svg>;
}

/** A notebook cover (spine, optional band) or a folder with sheets peeking out. The name is written once, under it
 *  (1.9.09: it was on the cover too); it is also on the cover only when asked for. */
export function FolderFace({ f, big }: { f: Folder; big?: boolean }) {
  const cover = useCover(f);
  if (isNotebook(f)) return (
    <div className={'nb-cover' + (f.band === false ? ' noband' : '') + (big ? ' big' : '')} style={cover}>
      {f.showName === true && <span className={String(cover.background).includes('url(') ? 'nb-name on-pic' : 'nb-name'} style={String(cover.background).includes('url(') || !f.color ? undefined : { color: textOn(f.color), textShadow: 'none' }}>{f.name}</span>}
    </div>
  );
  return (
    <div className={'fold' + (big ? ' big' : '')} style={{ ['--fc' as string]: f.color }}>
      <span className="fold-back" /><span className="fold-sheet a" /><span className="fold-sheet b" />
      <span className="fold-front" style={f.color ? { color: textOn(f.color) } : undefined}><FolderIcon name={f.icon} size={big ? 24 : 20} />{f.showName === true && <span className="fold-name">{f.name}</span>}</span>
    </div>
  );
}

export function FolderCard({ f, count, onOpen, onEdit }: { f: Folder; count: number; onOpen: () => void; onEdit: () => void }) {
  const subs = childrenOf(f.id).length;
  return (
    <article className="folder-card look" onClick={onOpen}>
      <FolderFace f={f} />
      {/* In the day-by-day list: a small icon, all rows the same. */}
      <span className="folder-ic" aria-hidden><FolderMark f={f} size={24} /></span>
      <div className="folder-info">
        <b>{f.name}</b>
        <span className="muted small">{count === 1 ? $t("1 nota") : $t("{0} note", [count])}{subs ? ' · ' + (subs === 1 ? $t('1 sezione') : $t('{0} sezioni', [subs])) : ''}</span>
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
  // A name left empty (or only spaces) goes back to the one it had when the sheet opened.
  const firstName = useRef(f.name.trim() || $t("Cartella"));
  const tidyName = () => { const t = f.name.trim().replace(/\s+/g, ' '); if (t !== f.name) set({ name: t || firstName.current }); };
  const close = () => { tidyName(); onClose(); };
  const nb = isNotebook(f);
  const inside = subtree(f.id);
  const parents = orgs.folders.filter((x) => !inside.has(x.id));
  const remove = async () => {
    const own = notes.filter((n) => n.folder === f.id);
    const subs = orgs.folders.filter((x) => x.parent === f.id).length;
    const where = f.parent ? $t("nella cartella superiore") : $t("nella schermata principale");
    const what = [own.length ? (own.length === 1 ? $t("1 nota") : $t("{0} note", [own.length])) : '', subs ? (subs === 1 ? $t("1 sottocartella") : $t("{0} {0|sottocartella|sottocartelle}", [subs])) : ''].filter(Boolean).join($t(" e "));
    if (!await confirmAsk($t("Eliminare la cartella “{0}”?", [f.name]) + (what ? '\n' + $t("Quello che contiene ({0}) passa {1}: nessuna nota viene eliminata.", [what, where]) : ''))) return;
    for (const n of own) await saveNote({ ...n, folder: f.parent ?? undefined });
    // The lessons of the timetable that kept their notes here follow them (their notes went to a folder that was gone).
    const less = getLessons();
    if (less.some((l) => l.folder === f.id)) setLessons(less.map((l) => (l.folder === f.id ? { ...l, folder: f.parent ?? undefined } : l)));
    deleteFolder(f.id);
    onDeleted();
  };
  return (
    <div className="sheet-backdrop" onPointerDown={close}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{nb ? $t("Quaderno") : $t("Cartella")}</b><button className="icon small" onClick={close} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <div className="folder-preview look"><FolderFace f={f} big /></div>
        <TextIn className="secret-pw" value={f.name} onChange={(e) => set({ name: e.target.value })} aria-label={$t("Nome")}
          onBlur={tidyName} />
        <div className="seg full" role="group" aria-label={$t("Tipo")}>
          <button className={nb ? 'on' : ''} onClick={() => set({ kind: 'notebook', cover: f.cover && f.cover !== 'plain' ? f.cover : f.cover ?? 'plain' })}>{$t("Quaderno")}</button>
          <button className={nb ? '' : 'on'} onClick={() => set({ kind: 'folder' })}>{$t("Cartella")}</button>
        </div>
        <p className="panel-label">{$t("Colore")}</p>
        <div className="sw-row">{FOLDER_COLORS.map((c) => <button key={c} className={f.color === c ? 'sw on' : 'sw'} style={{ background: c }} aria-label={fcName(c)} title={fcName(c)} onClick={() => set({ color: c })} />)}
          <label className="sw wheel" title={$t("Altri colori")}><input type="color" value={/^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#4f7fb8'} onChange={(e) => set({ color: e.target.value })} aria-label={$t("Altri colori")} /></label>
        </div>
        {nb && <>
          <p className="panel-label">{$t("Copertina")}</p>
          <div className="covers">
            {COVERS.map((c) => <button key={c.id} className={(f.cover ?? 'plain') === c.id ? 'cover on' : 'cover'} title={c.label} style={{ background: c.css, ['--folder-color' as string]: f.color }} onClick={() => set({ cover: c.id })}><span>{c.label}</span></button>)}
            <button className={f.cover?.startsWith('file:') ? 'cover on own' : 'cover own'} onClick={() => file.current?.click()}>{$t("Foto")}</button>
          </div>
          <label className="switch-row">{$t("Elastico")}<input type="checkbox" className="switch" checked={f.band !== false} onChange={(e) => set({ band: e.target.checked })} /></label>
        </>}
        <label className="switch-row">{$t("Nome anche sulla copertina")}<input type="checkbox" className="switch" checked={f.showName === true} onChange={(e) => set({ showName: e.target.checked })} /></label>
        <p className="panel-label">{$t("Icona (per materia)")}</p>
        <IconPicker value={f.icon} onPick={(i) => set({ icon: i })} />
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
          const fl = e.target.files?.[0]; e.target.value = '';
          if (!fl) return;
          const { addFile } = await import('../files');
          set({ kind: 'notebook', cover: 'file:' + (await addFile(fl, fl.type || 'image/jpeg')) });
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
      <button className={note.folder === f.id ? 'more-item on' : 'more-item'} style={{ paddingLeft: 12 + depth * 20 }} onClick={() => onMove(f.id)}>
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
          {/* Debug 1.9.06: a new folder right here, instead of a hint that sent you back to the home screen. */}
          <button className="more-item" onClick={async () => {
            const name = (await ask($t("Nome della cartella (o quaderno)")))?.trim().replace(/\s+/g, ' ');
            if (!name) return;
            const id = crypto.randomUUID();
            saveFolder({ id, name, parent: null, color: FOLDER_COLORS[getOrgs().folders.length % FOLDER_COLORS.length], icon: 'folder', cover: 'plain', order: Date.now() });
            onMove(id);
          }}><span className="more-ic"><FolderPlus size={18} /></span>{$t("Nuova cartella")}</button>
        </div>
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
                    <div className="sw-row">{FOLDER_COLORS.map((c) => <button key={c} className={m?.color === c ? 'sw on' : 'sw'} style={{ background: c }} aria-label={fcName(c)} title={fcName(c)} onClick={() => setTagMeta(t, { color: c, icon: m?.icon })} />)}</div>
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
