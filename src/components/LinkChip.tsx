import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Columns2, Globe, Link2, PlayCircle, X } from 'lucide-react';
import { db, type LinkTarget } from '../db';
import { isVideo, openTarget, openUrl } from '../links';
import { confirmAsk } from '../dialogs';
import { $t } from '../i18n';

/** A link to a web page / video, or to another note or part of it. */
export function LinkChip({ label, url, target, onRemove, compact }: { label: string; url?: string; target?: LinkTarget; onRemove?: () => void; compact?: boolean }) {
  const Icon = url ? (isVideo(url) ? PlayCircle : Globe) : Link2;
  return (
    <span className={compact ? 'link-chip compact' : 'link-chip'} onPointerDown={(e) => e.stopPropagation()}>
      <button className="link-main" onClick={(e) => { e.stopPropagation(); if (url) openUrl(url, label); else if (target) openTarget(target); }} title={url ?? $t("Apri il collegamento")}>
        <Icon size={compact ? 14 : 16} /> <span>{label}</span>
      </button>
      {onRemove && <button className="link-x" onClick={async () => (await confirmAsk($t("Togliere il collegamento?"))) && onRemove()} aria-label={$t("Togli collegamento")}><X size={13} /></button>}
    </span>
  );
}

/** Open notes as tabs (like a browser); a tab can also be shown beside the current one. */
export function Tabs({ ids, current, onTab, onClose, onSplit }: { ids: string[]; current: string; onTab?: (id: string) => void; onClose?: (id: string) => void; onSplit?: (id: string) => void }) {
  const loaded = useLiveQuery(() => db.notes.bulkGet(ids), [ids.join()]);
  const notes = loaded ?? [];
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { bar.current?.querySelector('.tab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [current, ids.length]);
  return (
    <div className="tabs" ref={bar}>
      {ids.map((id, i) => {
        const n = notes[i];
        // Notes deleted meanwhile (e.g. empty ones removed on leaving) lose their tab.
        if (loaded && id !== current && (!n || n.deletedAt || n.purged)) return null;
        const title = n ? (n.enc ? $t("Nota privata") : n.title || $t("Senza titolo")) : '…';
        return (
          <span key={id} className={id === current ? 'tab on' : 'tab'}>
            <button className="tab-title" onClick={() => onTab?.(id)} title={title}>{title}</button>
            {id !== current && onSplit && <button className="tab-x" onClick={() => onSplit(id)} title={$t("Apri affiancata")} aria-label={$t("Apri affiancata")}><Columns2 size={13} /></button>}
            <button className="tab-x" onClick={() => onClose?.(id)} title={$t("Chiudi scheda")} aria-label={$t("Chiudi scheda")}><X size={13} /></button>
          </span>
        );
      })}
    </div>
  );
}
