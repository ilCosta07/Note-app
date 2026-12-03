import { useLiveQuery } from 'dexie-react-hooks';
import { History as HistoryIcon, X } from 'lucide-react';
import { db, fullVersion, noteText, openNote, type Note } from '../db';
import { confirmAsk } from '../dialogs';
import { $t, locale } from '../i18n';

/** Earlier versions of a note (kept on this device); restoring keeps the current one as a version too. */
export default function History({ noteId, onRestore, onClose }: { noteId: string; onRestore: (n: Note) => void; onClose: () => void }) {
  const versions = useLiveQuery(() => db.versions.where('noteId').equals(noteId).reverse().toArray(), [noteId]) ?? [];
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <div className="sheet" onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="panel-head"><b><HistoryIcon size={16} /> {$t("Cronologia delle versioni")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <p className="muted small">{$t("Una copia ogni 10 minuti di modifiche, le ultime 30, salvate su questo dispositivo.")}</p>
        {versions.length === 0 && <p className="muted">{$t("Ancora nessuna versione precedente.")}</p>}
        <div className="more-list">
          {versions.map((v, i) => (
            <div key={v.id} className="cust-row">
              <span className="cust-label">
                <b>{new Date(v.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</b>{i === 0 && <span className="muted small"> {$t("· più recente")}</span>}
                <br /><span className="muted small">{v.note.enc ? $t("Nota cifrata") : (noteText(v.note).trim().slice(0, 80) || v.note.title || '—')}</span>
              </span>
              {i > 0 && <button className="btn" onClick={async () => { if (await confirmAsk($t("Ripristinare questa versione? Quella attuale resta nella cronologia."))) onRestore(await openNote(await fullVersion(v.note))); }}>{$t("Ripristina")}</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
