import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Globe, Link2, PlayCircle, X } from 'lucide-react';
import { db, firstLine, type LinkTarget } from '../db';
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
export function Tabs({ ids, current, currentTitle, onTab, onClose, onSplit }: { ids: string[]; current: string; currentTitle?: string; onTab?: (id: string) => void; onClose?: (id: string) => void; onSplit?: (id: string) => void }) {
  // Only the title of the other tabs is kept. Before, every open note was read whole (all its handwriting) and
  // again after every change, also the one being written on: a second copy of it in memory, read again at every stroke.
  const others = ids.filter((x) => x !== current);
  const got = useLiveQuery(async () => (await db.notes.bulkGet(others)).map((n) => (n ? { title: n.title || firstLine(n), enc: !!n.enc, deletedAt: n.deletedAt, purged: n.purged } : undefined)), [others.join()]);
  const loaded = got && ids.map((x) => (x === current ? (currentTitle === undefined ? undefined : { title: currentTitle, enc: false, deletedAt: null, purged: false }) : got[others.indexOf(x)]));
  const notes = loaded ?? [];
  const bar = useRef<HTMLDivElement>(null);
  const holdT = useRef(0), held = useRef(false);
  const tabMenu = async (id: string) => {
    const { choose } = await import('../dialogs');
    const opts = [
      ...(id !== current && onSplit ? [{ label: $t("Apri affiancata"), run: () => onSplit(id) }] : []),
      { label: $t("Chiudi scheda"), run: () => onClose?.(id) },
    ];
    const i = await choose($t("Scheda"), opts.map((o) => ({ label: o.label })));
    if (i != null && i >= 0) opts[i].run();
  };
  useEffect(() => { bar.current?.querySelector('.tab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [current, ids.length]);
  // Notes deleted meanwhile (e.g. empty ones removed on leaving) lose their tab.
  const gone = (id: string, i: number) => { const n = notes[i]; return !!loaded && id !== current && (!n || !!n.deletedAt || !!n.purged); };
  // 1.9.09: a single tab only repeated the title of the note (and its Chiudi did what the house does).
  const alone = ids.filter((id, i) => !gone(id, i)).length < 2;
  return (
    <div className="tabs" ref={bar}>
      {!alone && ids.map((id, i) => {
        const n = notes[i];
        if (gone(id, i)) return null;
        const title = n ? (n.enc ? $t("Nota privata") : n.title || $t("Senza titolo")) : '…';
        return (
          <span key={id} className={id === current ? 'tab on' : 'tab'}>
            {/* 1.9.07 (giro grafico): one small button per tab (Chiudi); «Apri affiancata» is in the tab's menu (hold the tab, or right click). */}
            <button className="tab-title" onClick={() => { if (held.current) { held.current = false; return; } onTab?.(id); }} title={title}
              onPointerDown={() => { clearTimeout(holdT.current); held.current = false; holdT.current = window.setTimeout(() => { held.current = true; void tabMenu(id); }, 500); }}
              onPointerUp={() => clearTimeout(holdT.current)} onPointerLeave={() => clearTimeout(holdT.current)} onPointerCancel={() => clearTimeout(holdT.current)}
              onContextMenu={(e) => { e.preventDefault(); clearTimeout(holdT.current); void tabMenu(id); }}>{title}</button>
            <button className="tab-x" onClick={() => onClose?.(id)} title={$t("Chiudi scheda")} aria-label={$t("Chiudi scheda")}><X size={16} /></button>
          </span>
        );
      })}
    </div>
  );
}
