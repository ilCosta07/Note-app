// "Indice" of a note: its pages (with a name you can give them and the first line written), the headings of
// typed text, the reminders and the bookmarks of recordings. Tap a line to go there.
import { Bookmark, FileText, Heading, ListTodo, Pencil, X } from 'lucide-react';
import type { InkBlock, Note } from '../db';
import { normInk } from '../db';
import { markInfo, noteMarks } from '../marks';
import { fmtTime, seekTo } from '../recorder';
import { ask } from '../dialogs';
import { $t } from '../i18n';
import { textOn } from '../contrast';

const firstLine = (s?: string) => (s ?? '').split('\n').map((l) => l.trim()).find((l) => l.length > 1)?.slice(0, 70) ?? '';

export default function Outline({ note, onClose, onRenamePage }: { note: Note; onClose: () => void; onRenamePage: (pageId: string, title: string) => void }) {
  const toPage = (pageId: string, then?: () => void) => {
    onClose();
    document.querySelector<HTMLElement>(`.page-wrap[data-page-id="${pageId}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (then) setTimeout(then, 400);
  };
  const toHeading = (blockId: string, n: number) => {
    onClose();
    const el = document.querySelectorAll<HTMLElement>(`[data-block-id="${blockId}"] h1, [data-block-id="${blockId}"] h2, [data-block-id="${blockId}"] h3`)[n];
    (el ?? document.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`))?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const rows: React.ReactNode[] = [];
  let pageNo = 0;
  for (const b of note.blocks) {
    if (b.type === 'ink') {
      const ink = normInk(b as InkBlock);
      ink.pages.forEach((p) => {
        pageNo++;
        const n = pageNo;
        const sub = firstLine(p.hw) || firstLine(p.text);
        rows.push(
          <div key={p.id} className="ol-row">
            <button className="ol-main" onClick={() => toPage(p.id)}>
              <span className="ol-ic"><FileText size={15} /></span>
              <span><b>{p.title || $t("Pagina {0}", [n])}</b>{(p.title || sub) && <small>{p.title ? $t("Pagina {0}", [n]) + (sub ? ' · ' + sub : '') : sub}</small>}</span>
            </button>
            <button className="icon small" aria-label={$t("Dai un nome alla pagina")} onClick={async () => { const t = await ask($t("Nome della pagina {0}", [n]), p.title ?? ''); if (t !== null) onRenamePage(p.id, t.trim()); }}><Pencil size={14} /></button>
          </div>,
        );
      });
      for (const r of ink.audio ?? []) for (const m of r.marks ?? []) {
        rows.push(
          <div key={`${r.id}-${m.t}`} className="ol-row sub">
            <button className="ol-main" onClick={() => { onClose(); seekTo(r.id, m.t); }}>
              <span className="ol-ic mark"><Bookmark size={14} /></span>
              <span><b>{m.label || $t("Segnalibro")}</b><small>{(r.title || $t("Registrazione")) + ' · ' + fmtTime(m.t)}</small></span>
            </button>
          </div>,
        );
      }
    } else if (b.type === 'text' && b.html) {
      const doc = new DOMParser().parseFromString(b.html, 'text/html');
      doc.querySelectorAll('h1, h2, h3').forEach((h, i) => {
        const lvl = +h.tagName[1];
        rows.push(
          <div key={`${b.id}-${i}`} className={`ol-row h${lvl}`}>
            <button className="ol-main" onClick={() => toHeading(b.id, i)}>
              <span className="ol-ic"><Heading size={14} /></span>
              <span><b>{h.textContent?.trim() || '…'}</b></span>
            </button>
          </div>,
        );
      });
    }
  }
  const marks = noteMarks(note).filter((m) => m.item.mark !== 'word');
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet outline" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={$t("Indice")}>
        <div className="sheet-handle" />
        <div className="panel-head"><b>{$t("Indice")}</b><button className="icon small" onClick={onClose} aria-label={$t("Chiudi")}><X size={18} /></button></div>
        <div className="ol-list">
          {rows.length ? rows : <p className="muted small">{$t("Qui compaiono le pagine a mano, i titoli del testo (pulsante Titolo nella barra di formattazione) e i segnalibri delle registrazioni: questa nota non ne ha ancora.")}</p>}
          {marks.length > 0 && <p className="set-sub">{$t("Promemoria")}</p>}
          {marks.map(({ pageId, page, item }) => (
            <div key={item.id} className={item.done ? 'ol-row done' : 'ol-row'}>
              <button className="ol-main" onClick={() => toPage(pageId, () => { document.querySelector<HTMLElement>(`[data-mark="${item.id}"]`)?.scrollIntoView({ block: 'center' }); })}>
                <span className="ol-ic" style={{ background: markInfo(item.mark).color, color: textOn(markInfo(item.mark).color) }}><ListTodo size={13} /></span>
                <span><b>{item.text || markInfo(item.mark).label}</b><small>{$t("Pagina {0}", [page + 1])}</small></span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
