import { useLayoutEffect, useRef, useState } from 'react';
import { obstacles, placeNear, visibleBounds } from '../fitbox';
import { Copy, Highlighter, StickyNote, Strikethrough, Underline, X } from 'lucide-react';
import { $t } from '../i18n';
import { useBackClose } from '../backkey';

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
  useBackClose(onClose);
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
  // Above the selected text if there is room, else below it, else over it; always inside the visible page.
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current, sh = el?.closest('.ink-sheet') as HTMLElement | null;
    if (!el || !sh) return;
    const p = placeNear({ x0: x, x1: x + 1, y0: y, y1: below }, W, el.offsetHeight, visibleBounds(sh), { prefer: 'above', gap: 10, above: 8, m: 4, avoid: obstacles(sh) });
    setAt((o) => (o && o.left === p.left && o.top === p.top ? o : { left: p.left, top: p.top }));
  });
  const left = at?.left ?? Math.max(4, Math.min(x, maxX - W - 4));
  const top = at?.top ?? (y > 130 ? y - 124 : below + 10);
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <div ref={ref} className="tmark" style={{ left, top, width: W }} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop}>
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
