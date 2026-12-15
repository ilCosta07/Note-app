import { Check, CircleAlert, CircleHelp, ListTodo, Plus, Star, X } from 'lucide-react';
import type { Note } from '../db';
import { markInfo, noteMarks } from '../marks';
import { $t } from '../i18n';

/** All the reminder marks of a note: tap one to go to it; tick it when done. */
export default function MarksList({ note, onClose, onToggle }: { note: Note; onClose: () => void; onToggle: (pageId: string, id: string) => void }) {
  const marks = noteMarks(note);
  const go = (pageId: string, id: string) => {
    onClose();
    const wrap = document.querySelector<HTMLElement>(`.page-wrap[data-page-id="${pageId}"]`);
    wrap?.scrollIntoView({ block: 'start' });
    // Once the page is on screen (and built), bring the mark to the middle and open it.
    setTimeout(() => {
      document.querySelector<HTMLElement>(`[data-mark="${id}"]`)?.scrollIntoView({ block: 'center', inline: 'center' });
      dispatchEvent(new CustomEvent('mark-open', { detail: id }));
    }, 350);
  };
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet marks-list" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={$t("Promemoria della nota")}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Promemoria della nota")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        {!marks.length && <p className="muted small">{$t("Nessun promemoria in questa nota.")}</p>}
        <button className="btn ml-add" onClick={() => { onClose(); dispatchEvent(new Event('open-insert')); }}><Plus size={18} /> {$t("Aggiungi un promemoria")}</button>
        {marks.map(({ pageId, page, item }) => {
          const info = markInfo(item.mark);
          const Icon = item.mark === 'important' ? Star : item.mark === 'question' ? CircleHelp : item.mark === 'missing' ? CircleAlert : ListTodo;
          return (
            <div key={item.id} className={item.done ? 'ml-row done' : 'ml-row'}>
              <button className="ml-check" onClick={() => onToggle(pageId, item.id)} aria-pressed={!!item.done} aria-label={$t("Segna come fatto")}>{item.done && <Check size={14} />}</button>
              <button className="ml-main" onClick={() => go(pageId, item.id)}>
                <span className="ml-ic" style={{ background: info.color }}><Icon size={14} color="#fff" /></span>
                <span><b>{item.text || info.label}</b><small>{$t("Pagina {0}", [page + 1])} · {info.label}</small></span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
