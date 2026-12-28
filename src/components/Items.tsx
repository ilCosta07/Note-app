import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { MarkIcon } from './MarkIcon';
import { isLate, markInfo } from '../marks';
import type { PageItem } from '../db';
import { getFile } from '../files';
import { stickerSrc } from '../stickers';
import { LinkChip } from './LinkChip';
import { Table2 } from 'lucide-react';
import { planeDataUrl } from '../plane';
import { openTarget, openUrl } from '../links';
import { $t } from '../i18n';
import { FONTS } from '../textfmt';
import { FILL_PAD } from '../textbox';

/** The text with some phrases marked like a highlighter pen (the guide's key words). */
function highlighted(text: string, hl?: string[]) {
  const words = (hl ?? []).filter((w) => w && text.includes(w));
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`);
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="hl-mark" style={{ background: 'linear-gradient(transparent 52%, #f3e3a3 52%, #f3e3a3 92%, transparent 92%)', color: 'inherit', padding: '0 1px' }}>{part}</mark> : part));
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

const urls = new Map<string, string>();
/** Object URL of a stored file (images placed on pages). */
export function useFileUrl(hash?: string) {
  const [url, setUrl] = useState(hash ? urls.get(hash) ?? '' : '');
  useEffect(() => {
    if (!hash || urls.has(hash)) { if (hash) setUrl(urls.get(hash)!); return; }
    let alive = true;
    getFile(hash).then((b) => { if (b && alive) { const u = URL.createObjectURL(b); urls.set(hash, u); setUrl(u); } });
    return () => { alive = false; };
  }, [hash]);
  return url;
}

export const STICKY_COLORS = ['#fff3a3', '#ffd6e0', '#cdeffd', '#d4f5d0', '#ffe2c2', '#e6dcff'];

/** Sticky notes, images and stickers on a page. Ink is drawn above them, so they can be annotated. */
export default function Items({ items, scale, moving, auto }: { items: PageItem[]; scale: number; moving?: boolean; /** The sheet's automatic ink, for text boxes. */ auto?: string }) {
  // 1.9.06: while they are dragged, turned or resized, pictures are moved by the graphics card (a photo turned at
  // every frame was drawn again whole each time).
  return (
    <div className={moving ? 'page-items moving' : 'page-items'}>
      {items.map((it) => <Item key={it.id} it={it} scale={scale} auto={auto} />)}
    </div>
  );
}

function Item({ it, scale, auto }: { it: PageItem; scale: number; auto?: string }) {
  const url = useFileUrl(it.type === 'image' ? it.file : undefined);
  const style: React.CSSProperties = {
    left: it.x * scale, top: it.y * scale, width: it.w * scale, height: it.h * scale,
    transform: it.rot ? `rotate(${it.rot}deg)` : undefined,
  };
  if (it.type === 'plane' && it.plane) {
    return (
      <div data-iid={it.id} className="item plane-item" style={style}>
        <img src={planeDataUrl(it)} alt={$t("Piano cartesiano")} draggable={false} />
        {/* 1.9.04: every plane can be changed (data, functions, axes), not only the ones with a table. */}
        {<button className="plane-edit" style={{ fontSize: Math.max(9, 12 * scale) }} onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); dispatchEvent(new CustomEvent('plane-edit', { detail: it.id })); }}><Table2 size={Math.max(10, 13 * scale)} /> {it.plane.data ? $t("Dati") : $t("Modifica")}</button>}
      </div>
    );
  }
  if (it.type === 'link') {
    const open = (e: React.MouseEvent) => { e.stopPropagation(); if (it.url) openUrl(it.url, it.text); else if (it.target) openTarget(it.target); };
    const fs = Math.max(8, (it.fs ?? 13) * scale);
    if (it.linkStyle === 'card') {
      return (
        <div data-iid={it.id} className="item link-card" style={{ ...style, height: 'auto', fontSize: fs }} onPointerDown={(e) => e.stopPropagation()} onClick={open} role="link" title={it.url}>
          {it.thumb && <img src={it.thumb} alt="" draggable={false} />}
          <span className="lc-txt"><b>{it.text}</b>{it.desc && <span>{it.desc}</span>}<small>{it.url ? hostOf(it.url) : $t("Nota")}</small></span>
        </div>
      );
    }
    if (it.linkStyle === 'button') return <div data-iid={it.id} className="item link-btn-item" style={{ ...style, width: 'auto', height: 'auto', fontSize: fs }}><button style={it.color ? { background: it.color, boxShadow: 'none', fontWeight: it.fw } : undefined} onPointerDown={(e) => e.stopPropagation()} onClick={open}>{it.text}</button></div>;
    if (it.linkStyle === 'short') return <div data-iid={it.id} className="item link-short" style={{ ...style, width: 'auto', height: 'auto', fontSize: fs }}><a href={it.url ?? '#'} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.preventDefault(); open(e); }}>{it.text}</a></div>;
    return <div data-iid={it.id} className="item link-item" style={{ ...style, height: 'auto', fontSize: fs }}><LinkChip compact label={it.linkStyle === 'full' && it.url ? it.url.replace(/^https?:\/\//, '') : it.text ?? $t("Collegamento")} url={it.url} target={it.target} /></div>;
  }
  if (it.type === 'mark') return <MarkItem it={it} scale={scale} />;
  if (it.type === 'table' && it.rows) {
    // Text grows with the page zoom, like handwriting.
    return (
      <div data-iid={it.id} className="item table-item" style={{ ...style, fontSize: 14 * scale }}>
        <table><tbody>{it.rows.map((r, i) => <tr key={i}>{r.map((c, j) => i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>)}</tr>)}</tbody></table>
      </div>
    );
  }
  if (it.type === 'sticky') {
    const font = it.font ? FONTS.find((f) => f.id === it.font)?.css : undefined;
    const look: React.CSSProperties = it.plain ? { background: it.fill ?? 'transparent', boxShadow: it.fill ? `0 0 0 ${FILL_PAD * scale}px ${it.fill}` : 'none', padding: 0, overflow: 'visible', fontStyle: it.ital ? 'italic' : undefined, textAlign: it.al } : { background: it.color ?? STICKY_COLORS[0] };
    return (
      <div data-iid={it.id} className="item sticky" style={{ ...style, ...look, fontSize: (it.fs ?? 13) * scale, fontFamily: font, fontWeight: it.fw, color: it.tc ?? (it.plain && !it.fill ? auto : undefined),
        lineHeight: it.font === 'hand' ? 1.05 : undefined }}>
        {it.text ? highlighted(it.text, it.hl) : <span className="sticky-empty">{$t("Post-it")}</span>}
      </div>
    );
  }
  const src = it.type === 'sticker' ? stickerSrc(it.sticker) : url;
  return src ? <img data-iid={it.id} className="item" style={style} src={src} alt="" draggable={false} decoding="async" /> : <div data-iid={it.id} className="item loading" style={style} />;
}

/** A reminder mark: a small round icon, always the same size on screen; drag it to move it, tap to open it. */
function MarkItem({ it, scale }: { it: PageItem; scale: number }) {
  // A word written in a hurry: only underlined (wavy, like a spell checker); the guess shows when it is tapped.
  if (it.mark === 'word' && it.word) {
    const [x0, , x1, y1] = it.word.box;
    return (
      <button className="word-flag" data-mark={it.id} style={{ left: x0 * scale, top: y1 * scale + 1, width: Math.max(12, (x1 - x0) * scale) }}
        title={$t("Parola da controllare: tocca per vedere cosa intendevi")} aria-label={$t("Parola da controllare")}
        onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); dispatchEvent(new CustomEvent('mark-open', { detail: it.id })); }} />
    );
  }
  const info = markInfo(it.mark);
  const drag = useRef<{ x: number; y: number; moved: boolean; dx: number; dy: number; raf: number } | null>(null);
  // While dragged, the mark is moved on screen directly (a translate, no redraw): it stays under the pen
  // instead of trailing behind it; the page gets the new place when the pen lifts.
  const shift = (el: HTMLElement, dx: number, dy: number) => { el.style.translate = dx || dy ? `${dx}px ${dy}px` : ''; };
  const btn = useRef<HTMLButtonElement>(null);
  // The new place arrived from the page: the temporary shift is no longer needed (no jump back in between).
  useLayoutEffect(() => { if (btn.current && !drag.current) shift(btn.current, 0, 0); }, [it.x, it.y, scale]);
  const cx = (it.x + it.w / 2) * scale, cy = (it.y + it.h / 2) * scale;
  return (
    <button ref={btn} className={it.done ? 'mark-item done' : 'mark-item'} data-mark={it.id} style={{ left: cx, top: cy, background: info.color }}
      title={it.text || info.label} aria-label={`${info.label}: ${it.text ?? ''}`}
      onPointerDown={(e) => { e.stopPropagation(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } drag.current = { x: e.clientX, y: e.clientY, moved: false, dx: 0, dy: 0, raf: 0 }; }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true;
        if (!d.moved) return;
        // One move on screen per frame, however many events the pen sends (a pen sends hundreds a second).
        d.dx = dx; d.dy = dy;
        if (!d.raf) { const el = e.currentTarget as HTMLElement; d.raf = requestAnimationFrame(() => { d.raf = 0; shift(el, d.dx, d.dy); }); }
      }}
      onPointerCancel={(e) => { const d = drag.current; if (d) cancelAnimationFrame(d.raf); drag.current = null; shift(e.currentTarget as HTMLElement, 0, 0); }}
      onPointerUp={(e) => {
        const d = drag.current; drag.current = null;
        const el = e.currentTarget as HTMLElement;
        if (!d) return;
        cancelAnimationFrame(d.raf);
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        // Moved: it stays where the pen left it until the page puts it there for good.
        if (d.moved) { shift(el, dx, dy); setTimeout(() => { if (!drag.current) shift(el, 0, 0); }, 600); dispatchEvent(new CustomEvent('mark-move', { detail: { id: it.id, dx: dx / scale, dy: dy / scale } })); }
        else dispatchEvent(new CustomEvent('mark-open', { detail: it.id }));
      }}>
      <MarkIcon kind={it.mark} size={16} strokeWidth={2.2} />
      {!!it.at && !it.done && <Bell className={isLate(it) ? 'mark-bell late' : 'mark-bell'} size={11} strokeWidth={3} />}
      {it.done && <Check className="mark-done" size={11} strokeWidth={3} />}
    </button>
  );
}
