import { useState } from 'react';
import { Copy, Highlighter, StickyNote, Strikethrough, Underline, X } from 'lucide-react';
import { $t } from '../i18n';

export type MarkKind = 'highlight' | 'underline' | 'strike';

const HL = ['#ffeb3b', '#a5d6a7', '#90caf9', '#f48fb1', '#ffcc80'];
const PEN = ['#e53935', '#1e88e5', '#2e7d32', '#212121', '#8e24aa'];
const KEY = 'textMark';
type Last = { kind: MarkKind; hl: string; pen: string };
const load = (): Last => { try { return { kind: 'highlight', hl: HL[0], pen: PEN[0], ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { kind: 'highlight', hl: HL[0], pen: PEN[0] }; } };

/** The little bar over selected PDF text: highlight / underline / strike in a colour, copy, make a sticky note. */
export default function TextMarkBar({ x, y, below, maxX, onMark, onCopy, onSticky, onClose }: {
  x: number; y: number; below: number; maxX: number;
  onMark: (k: MarkKind, color: string) => void; onCopy: () => void; onSticky: () => void; onClose: () => void;
}) {
  const [last, setLast] = useState(load);
  const pick = (kind: MarkKind, color?: string) => {
    const n = { ...last, kind, ...(color ? (kind === 'highlight' ? { hl: color } : { pen: color }) : {}) };
    setLast(n);
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignore */ }
    if (color) onMark(kind, color);
  };
  const colors = last.kind === 'highlight' ? HL : PEN;
  const cur = last.kind === 'highlight' ? last.hl : last.pen;
  const W = 300;
  const left = Math.max(4, Math.min(x, maxX - W - 4));
  const top = y > 130 ? y - 124 : below + 10;
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <div className="tmark" style={{ left, top, width: W }} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop}>
      <div className="tmark-row">
        <button className={last.kind === 'highlight' ? 'on' : ''} onClick={() => pick('highlight')} aria-label={$t("Evidenzia")} title={$t("Evidenzia")}><Highlighter size={18} /></button>
        <button className={last.kind === 'underline' ? 'on' : ''} onClick={() => pick('underline')} aria-label={$t("Sottolinea")} title={$t("Sottolinea")}><Underline size={18} /></button>
        <button className={last.kind === 'strike' ? 'on' : ''} onClick={() => pick('strike')} aria-label={$t("Barra")} title={$t("Barra")}><Strikethrough size={18} /></button>
        <i className="fmt-sep" />
        <button onClick={onCopy} aria-label={$t("Copia il testo")} title={$t("Copia il testo")}><Copy size={18} /></button>
        <button onClick={onSticky} aria-label={$t("Testo in un post-it")} title={$t("Testo in un post-it")}><StickyNote size={18} /></button>
        <span className="spacer" />
        <button onClick={onClose} aria-label={$t("Chiudi")} title={$t("Chiudi")}><X size={18} /></button>
      </div>
      <div className="tmark-row">
        <span className="tmark-hint">{last.kind === 'highlight' ? $t("Evidenzia in") : last.kind === 'underline' ? $t("Sottolinea in") : $t("Barra in")}</span>
        {colors.map((c) => (
          <button key={c} className={`tmark-sw${c === cur ? ' cur' : ''}`} style={{ background: c }} onClick={() => pick(last.kind, c)} aria-label={`${last.kind === 'highlight' ? $t("Evidenzia") : last.kind === 'underline' ? $t("Sottolinea") : $t("Barra")} ${c}`} />
        ))}
      </div>
    </div>
  );
}
