import { useState } from 'react';
import { Bell, Check, Plus, X } from 'lucide-react';
import type { Note } from '../db';
import { MARK_SIZE, isLate, markInfo, noteMarks, whenLabel } from '../marks';
import { MarkIcon } from './MarkIcon';
import { TextIn } from './TextField';
import { $t } from '../i18n';

const uid = () => Math.random().toString(36).slice(2, 10);

/** All the reminder marks of a note: tap one to go to it; tick it when done; write a new one in the box on top. */
export default function MarksList({ note, pageId: here, onClose, onToggle }: { note: Note; /** the page on screen: new reminders go there */ pageId?: string; onClose: () => void; onToggle: (pageId: string, id: string) => void }) {
  const [text, setText] = useState('');
  const [showDone, setShowDone] = useState(false);
  const all = noteMarks(note);
  // To do: the ones with a time first (soonest first), then the others in page order. Done ones apart.
  const todo = all.filter((m) => !m.item.done).sort((a, b) => (a.item.at ?? Infinity) - (b.item.at ?? Infinity));
  const done = all.filter((m) => m.item.done);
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
  const add = () => {
    const t = text.trim();
    if (!t || !here) return;
    // Straight onto the page on screen, with its text: no need to go through Inserisci.
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId: here, item: { id: uid(), type: 'mark', mark: 'todo', text: t, x: 0, y: 0, w: MARK_SIZE, h: MARK_SIZE } } }));
    setText('');
  };
  const row = ({ pageId, page, item }: (typeof all)[number]) => {
    const info = markInfo(item.mark);
    return (
      <div key={item.id} className={item.done ? 'ml-row done' : 'ml-row'}>
        <button className="ml-check" onClick={() => onToggle(pageId, item.id)} aria-pressed={!!item.done} aria-label={$t("Segna come fatto")}>{item.done && <Check size={14} />}</button>
        <button className="ml-main" onClick={() => go(pageId, item.id)}>
          <span className="ml-ic" style={{ background: info.color }}><MarkIcon kind={item.mark} size={14} color="#fff" /></span>
          <span><b>{item.text || info.label}</b>
            <small>{$t("Pagina {0}", [page + 1])} · {info.label}{!!item.at && <> · <span className={isLate(item) ? 'ml-when late' : 'ml-when'}><Bell size={11} /> {whenLabel(item.at)}</span></>}</small></span>
        </button>
      </div>
    );
  };
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet marks-list" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={$t("Promemoria della nota")}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Promemoria della nota")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        {!!here && (
          <div className="ml-new">
            <TextIn value={text} placeholder={$t("Scrivi un promemoria e premi Invio")} aria-label={$t("Nuovo promemoria")} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
            <button className="btn primary" onClick={add} disabled={!text.trim()} aria-label={$t("Aggiungi un promemoria")}><Plus size={18} /></button>
          </div>
        )}
        {!all.length && <p className="muted small">{$t("Nessun promemoria in questa nota.")}</p>}
        {todo.map(row)}
        {done.length > 0 && <button className="ml-sec text-btn" onClick={() => setShowDone(!showDone)}>{showDone ? $t("Nascondi i fatti") : $t("Fatti ({0})", [done.length])}</button>}
        {showDone && done.map(row)}
      </div>
    </div>
  );
}
