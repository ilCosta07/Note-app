import { useEffect, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import type { PageItem } from '../db';
import { MARK_KINDS } from '../marks';
import { $t } from '../i18n';

/** The note of a reminder mark: what is missing or to do, its kind, done or not. */
export default function MarkPopover({ item, scale, pageW, onChange, onDelete, onClose }: {
  item: PageItem; scale: number; pageW: number; onChange: (p: Partial<PageItem>) => void; onDelete: () => void; onClose: () => void;
}) {
  const [text, setText] = useState(item.text ?? '');
  useEffect(() => setText(item.text ?? ''), [item.id]);
  const save = () => { if (text !== (item.text ?? '')) onChange({ text }); };
  const cx = (item.x + item.w / 2) * scale, cy = (item.y + item.h / 2) * scale;
  return (
    <div className="mark-pop" style={{ left: Math.max(4, Math.min(cx - 20, pageW - 310)), top: cy + 22 }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="mark-kinds">
        {MARK_KINDS.map((k) => (
          <button key={k.id} className={(item.mark ?? 'todo') === k.id ? 'on' : ''} onClick={() => onChange({ mark: k.id })}><i style={{ background: k.color }} /> {k.label}</button>
        ))}
      </div>
      <textarea autoFocus value={text} placeholder={$t("Per esempio: manca la slide 13")} onChange={(e) => setText(e.target.value)} onBlur={save} />
      <div className="row">
        <button className={item.done ? 'btn on' : 'btn'} onClick={() => { save(); onChange({ done: !item.done }); }}><Check size={15} /> {item.done ? $t("Fatto") : $t("Segna come fatto")}</button>
        <button className="btn" onClick={onDelete} aria-label={$t("Elimina")}><Trash2 size={15} /></button>
        <button className="btn" onClick={() => { save(); onClose(); }} aria-label={$t("Chiudi")}><X size={15} /></button>
      </div>
    </div>
  );
}
