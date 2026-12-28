import { useEffect, useRef, useState } from 'react';
import { Bell, Check, Trash2, X } from 'lucide-react';
import { MarkIcon } from './MarkIcon';
import { getNotifyPrefs } from '../notify';
import '../extras.css';
import type { PageItem } from '../db';
import { MARK_KINDS, isLate, quickTimes, whenLabel } from '../marks';
import { $t } from '../i18n';
import { TextArea } from './TextField';
import { useBackClose } from '../backkey';

/** The note of a reminder mark: what is missing or to do, its kind, done or not. */
export default function MarkPopover({ item, scale, pageW, onChange, onDelete, onClose, onFix }: {
  item: PageItem; scale: number; pageW: number; onChange: (p: Partial<PageItem>) => void; onDelete: () => void; onClose: () => void;
  /** A word to check: rewrite it correctly (with "Il mio carattere"); null when the font lacks its letters. */
  onFix?: (() => void) | null;
}) {
  useBackClose(onClose);
  const [text, setText] = useState(item.text ?? '');
  useEffect(() => setText(item.text ?? ''), [item.id]);
  const save = () => { if (text !== (item.text ?? '')) onChange({ text }); };
  // The text is kept even when the box is closed by touching the page (it used to be lost without a blur).
  const latest = useRef({ text, saved: item.text ?? '', onChange });
  latest.current = { text, saved: item.text ?? '', onChange };
  useEffect(() => () => { const l = latest.current; if (l.text !== l.saved) l.onChange({ text: l.text }); }, []);
  const box = useRef<HTMLDivElement>(null);
  // Always fully on screen, also for a mark near the bottom of the page.
  useEffect(() => { requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })); }, [item.id]);
  const cx = (item.x + item.w / 2) * scale, cy = (item.y + item.h / 2) * scale;
  if (item.mark === 'word' && item.word) {
    const w = item.word;
    return (
      <div className="mark-pop" style={{ left: Math.max(4, Math.min(cx - 20, pageW - 310)), top: cy + 22 }} onPointerDown={(e) => e.stopPropagation()}>
        <p className="wc-line">{$t("Hai scritto")} <b>«{w.written}»</b></p>
        <p className="wc-line">{$t("Forse volevi scrivere")} <b className="wc-sug">«{w.suggested}»</b></p>
        <p className="muted small">{w.source === 'audio' ? $t("Dalla registrazione: è la parola detta in quel momento.") : $t("Suggerita dall’intelligenza artificiale, dal resto della frase.")}</p>
        <div className="row">
          {onFix ? <button className="btn primary" onClick={onFix}><Check size={15} /> {$t("Correggi")}</button>
            : <span className="muted small">{$t("Per correggerla in bella crea il tuo carattere (Impostazioni > Funzioni > Il mio carattere).")}</span>}
          <button className="btn" onClick={onDelete}>{$t("Ignora")}</button>
          <button className="btn" onClick={onClose} aria-label={$t("Chiudi")}><X size={15} /></button>
        </div>
      </div>
    );
  }
  return (
    <div ref={box} className="mark-pop" style={{ left: Math.max(4, Math.min(cx - 20, pageW - 310)), top: cy + 22 }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="mark-kinds">
        {MARK_KINDS.map((k) => (
          <button key={k.id} className={(item.mark ?? 'todo') === k.id ? 'on' : ''} onClick={() => onChange({ mark: k.id })}><MarkIcon kind={k.id} size={14} color={k.color} /> {k.label}</button>
        ))}
      </div>
      <When at={item.at} late={isLate(item)} onChange={(at) => onChange({ at })} />
      <TextArea autoFocus value={text} placeholder={$t("Per esempio: manca la slide 13")} onChange={(e) => setText(e.target.value)} onBlur={save} />
      <div className="row">
        <button className={item.done ? 'btn on' : 'btn'} onClick={() => { save(); onChange({ done: !item.done }); }}><Check size={15} /> {item.done ? $t("Fatto") : $t("Segna come fatto")}</button>
        <button className="btn" onClick={onDelete} aria-label={$t("Elimina")}><Trash2 size={15} /></button>
        <button className="btn" onClick={() => { save(); onClose(); }} aria-label={$t("Chiudi")}><X size={15} /></button>
      </div>
    </div>
  );
}

/** Day and time of the reminder: ready-made choices, or any day and time. */
function When({ at, late, onChange }: { at?: number; late: boolean; onChange: (at: number | undefined) => void }) {
  const local = (t: number) => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const [other, setOther] = useState(false);
  const quick = quickTimes();
  return (
    <div className="mark-when">
      <div className="mw-line">
        <Bell size={15} />
        {at ? <b className={late ? 'late' : ''}>{whenLabel(at)}</b> : <span className="muted">{$t("Ricordamelo")}</span>}
        {!!at && <button className="icon" onClick={() => onChange(undefined)} aria-label={$t("Nessun promemoria")}><X size={14} /></button>}
      </div>
      <div className="mw-quick">
        {quick.map((q) => <button key={q.label} className={at === q.at ? 'chip on' : 'chip'} onClick={() => onChange(q.at)}>{q.label}</button>)}
        <button className={other ? 'chip on' : 'chip'} onClick={() => setOther(!other)}>{$t("Altro giorno")}</button>
      </div>
      {other && <input type="datetime-local" value={at ? local(at) : ''} aria-label={$t("Ricordamelo il")} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).getTime() : undefined)} />}
      {!!at && !getNotifyPrefs().on && <p className="muted small">{$t("Per ricevere la notifica accendi Promemoria e avvisi in Impostazioni > Funzioni.")}</p>}
    </div>
  );
}
