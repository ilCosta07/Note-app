import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Check, Italic, Minus, Move, PaintBucket, Plus, Trash2 } from 'lucide-react';
import type { PageItem } from '../db';
import { fontCss, FONTS } from '../textfmt';
import { useAboveCase } from '../abovecase';
import { BOX_SIZES, FILL_PAD, lineK, rememberStyle, styleOf } from '../textbox';
import { obstacles, onViewChange, placeNear, visibleBounds } from '../fitbox';
import { onBackKey } from '../backkey';
import { useTapSpot } from '../tapspot';
import { sheetAt } from './Selection';
import { colorName } from './colors';
import { TextArea } from './TextField';
import { $t } from '../i18n';

const COLORS = ['', '#e53935', '#fb8c00', '#2e7d32', '#1e88e5', '#8e24aa', '#757575'];
const FILLS = ['', '#ffffff', '#fff3a3', '#d4f5d0', '#cdeffd', '#ffd6e0'];
const MIN_W = 40;

/**
 * A text box being written, in its place on the page and with its own look. What is typed goes into the note while
 * typing (closing the app loses nothing); from opening to closing it is one step for Annulla.
 */
export default function TextBoxEditor({ item, scale, pageW, pageH, auto, onSave, onClose }: {
  item: PageItem; scale: number; pageW: number; pageH: number;
  /** The automatic ink of the sheet: dark on light paper, light on dark paper. */ auto: string;
  /** The box as it is now; null = empty or deleted. */ onSave: (it: PageItem | null) => void; onClose: () => void;
}) {
  const [it, setIt] = useState(item);
  const now = useRef(it);
  const saved = useRef(item);
  const box = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null), bar = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const cb = useRef({ onSave, onClose }); cb.current = { onSave, onClose };
  const save = () => {
    clearTimeout(timer.current);
    const v = now.current;
    if (v === saved.current) return;
    saved.current = v;
    cb.current.onSave(v.text?.trim() ? v : null);
  };
  const set = (p: Partial<PageItem>, late = false) => {
    now.current = { ...now.current, ...p };
    setIt(now.current);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(save, late ? 350 : 0);
  };
  const look = (p: Partial<PageItem>) => { set(p); rememberStyle(styleOf(now.current)); area.current?.focus({ preventScroll: true }); };
  const close = () => { save(); cb.current.onClose(); };

  const [fontsIn, setFontsIn] = useState(0);
  // As tall as its text (page units).
  useLayoutEffect(() => {
    const el = area.current!;
    el.style.height = '0px';
    const px = el.scrollHeight;
    el.style.height = `${px}px`;
    const h = Math.round((px / scale) * 10) / 10;
    if (Math.abs(h - now.current.h) > 0.5) {
      // The height alone is not a change made by the person: a box only opened and closed stays as it was.
      const same = now.current === saved.current;
      now.current = { ...now.current, h };
      if (same) saved.current = now.current;
      setIt(now.current);
    }
  }, [it.text, it.w, it.fs, it.font, it.fw, it.ital, scale, fontsIn]);
  // A font used for the first time arrives a moment later, with other widths: the height is measured again.
  useEffect(() => {
    let alive = true;
    document.fonts?.load(`${it.ital ? 'italic ' : ''}${it.fw ?? 400} 16px ${fontCss(it.font)}`).then((l) => { if (alive && l.length) setFontsIn((n) => n + 1); }).catch(() => { /* system font */ });
    return () => { alive = false; };
  }, [it.font, it.fw, it.ital]);

  useEffect(() => {
    const el = area.current!;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    // Anything touched outside ends the writing (and that tap goes on to do its own thing, except on the page itself).
    const out = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && box.current?.parentElement?.querySelector('.tbox-bar')?.contains(t)) return;
      if (t && box.current?.contains(t)) return;
      if (t?.closest('.ink-sheet[data-page]')) { e.stopPropagation(); e.preventDefault(); }
      close();
    };
    const hide = () => { if (document.visibilityState === 'hidden') save(); };
    addEventListener('pointerdown', out, true);
    document.addEventListener('visibilitychange', hide);
    addEventListener('pagehide', save);
    const off = onBackKey(() => { close(); return true; });
    return () => { removeEventListener('pointerdown', out, true); document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', save); off(); save(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The bar next to the box, always inside the visible part of the page (also with the keyboard open).
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const sh = box.current?.closest('.ink-sheet') as HTMLElement | null; return sh ? onViewChange(sh, () => tick((n) => n + 1)) : undefined; }, []);
  useLayoutEffect(() => {
    const sh = box.current?.closest('.ink-sheet') as HTMLElement | null, el = bar.current;
    if (!sh || !el) return;
    const b = visibleBounds(sh);
    // The title row and the tool bar stay over the page: the bar must not end up under them.
    const top = sh.getBoundingClientRect().top;
    for (const f of document.querySelectorAll('.editor > .bar, .ink-topbar')) { const r = f.getBoundingClientRect(); if (r.width > innerWidth / 2 && r.top < innerHeight / 3 && r.height) b.y0 = Math.max(b.y0, r.bottom - top); }
    el.style.maxWidth = `${Math.max(160, Math.floor(b.x1 - b.x0 - 12))}px`;
    const p = placeNear({ x0: it.x * scale, y0: it.y * scale, x1: (it.x + it.w) * scale, y1: (it.y + it.h) * scale }, el.offsetWidth, el.offsetHeight, b, { gap: 16, above: 34, prefer: 'above', avoid: obstacles(sh) });
    setPos((o) => (o && o.left === p.left && o.top === p.top ? o : { left: p.left, top: p.top }));
  });

  // The grip moves the box, the handle on the right changes its width (the text wraps again).
  const drag = useRef<{ kind: 'move' | 'width'; x: number; y: number; it: PageItem } | null>(null);
  const start = (kind: 'move' | 'width') => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    drag.current = { kind, x: e.clientX, y: e.clientY, it: now.current };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / scale, dy = (e.clientY - d.y) / scale;
    if (d.kind === 'width') set({ w: Math.max(MIN_W, Math.min(pageW - d.it.x, d.it.w + dx)) }, true);
    else set({ x: Math.max(0, Math.min(pageW - Math.min(d.it.w, pageW), d.it.x + dx)), y: Math.max(0, Math.min(pageH - 10, d.it.y + dy)) }, true);
  };
  const end = () => { if (drag.current) { drag.current = null; save(); } };

  const fs = it.fs ?? 13;
  const size = (dir: 1 | -1) => { const n = dir > 0 ? BOX_SIZES.find((s) => s > fs + 0.01) : [...BOX_SIZES].reverse().find((s) => s < fs - 0.01); if (n) look({ fs: n }); };
  const keep = (e: React.PointerEvent | React.MouseEvent) => { e.stopPropagation(); if ((e.target as Element).tagName !== 'SELECT') e.preventDefault(); }; // the keyboard stays open
  const bold = (it.fw ?? 400) >= 600;
  return (
    <>
      <div ref={box} className="tbox-edit" style={{ left: it.x * scale, top: it.y * scale, width: it.w * scale, transform: it.rot ? `rotate(${it.rot}deg)` : undefined,
        ...(it.fill ? { background: it.fill, boxShadow: `0 0 0 ${FILL_PAD * scale}px ${it.fill}` } : {}) }}
        onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
        <TextArea ref={area} rows={1} value={it.text ?? ''} placeholder={$t("Scrivi qui…")} aria-label={$t("Casella di testo")}
          style={{ fontFamily: fontCss(it.font), fontSize: fs * scale, fontWeight: it.fw, fontStyle: it.ital ? 'italic' : undefined, textAlign: it.al, lineHeight: lineK(it), color: it.tc ?? (it.fill ? '#222' : auto) }}
          onChange={(e) => set({ text: e.target.value }, true)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); look({ fw: bold ? undefined : 700 }); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); look({ ital: !it.ital || undefined }); } }} />
        <span className="tbox-grip" role="button" title={$t("Sposta la casella")} aria-label={$t("Sposta la casella")} onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><Move size={14} /></span>
        <span className="tbox-width" role="button" title={$t("Larghezza della casella")} aria-label={$t("Larghezza della casella")} onPointerDown={start('width')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
      </div>
      <div ref={bar} className="fmt-bar tbox-bar" style={{ left: pos?.left ?? it.x * scale, top: pos?.top ?? 0 }} onPointerDown={keep} onMouseDown={keep} onPointerUp={(e) => e.stopPropagation()}>
        <select className="fmt-font" value={it.font ?? 'system'} onChange={(e) => look({ font: e.target.value })} aria-label={$t("Carattere")} style={{ fontFamily: fontCss(it.font) }}>
          {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <span className="fmt-size">
          <button onClick={() => size(-1)} aria-label={$t("Testo più piccolo")}><Minus size={14} /></button>
          <b>{Math.round(fs)}</b>
          <button onClick={() => size(1)} aria-label={$t("Testo più grande")}><Plus size={14} /></button>
        </span>
        <button className={bold ? 'on' : ''} aria-pressed={bold} onClick={() => look({ fw: bold ? undefined : 700 })} aria-label={$t("Grassetto")} title={$t("Grassetto")}><Bold size={17} /></button>
        <button className={it.ital ? 'on' : ''} aria-pressed={!!it.ital} onClick={() => look({ ital: !it.ital || undefined })} aria-label={$t("Corsivo")} title={$t("Corsivo")}><Italic size={17} /></button>
        {([['left', AlignLeft, $t("Allinea a sinistra")], ['center', AlignCenter, $t("Centra")], ['right', AlignRight, $t("Allinea a destra")]] as const).map(([v, Icon, l]) => (
          <button key={v} className={(it.al ?? 'left') === v ? 'on' : ''} aria-pressed={(it.al ?? 'left') === v} onClick={() => look({ al: v === 'left' ? undefined : v })} aria-label={l} title={l}><Icon size={17} /></button>
        ))}
        <span className="fmt-colors" aria-label={$t("Colore del testo")}>
          {COLORS.map((c) => <button key={c || 'auto'} className={(it.tc ?? '') === c ? 'fmt-sw on' : 'fmt-sw'} style={{ background: c || (it.fill ? '#222' : auto) }} onClick={() => look({ tc: c || undefined })}
            aria-label={c ? $t("Colore {0}", [colorName(c).toLowerCase()]) : $t("Colore automatico")} title={c ? colorName(c) : $t("Automatico")} />)}
        </span>
        <span className="fmt-colors" aria-label={$t("Sfondo della casella")}>
          <PaintBucket size={15} className="muted" />
          {FILLS.map((c) => <button key={c || 'none'} className={`fmt-sw${c ? '' : ' none'}${(it.fill ?? '') === c ? ' on' : ''}`} style={{ background: c || 'transparent' }} onClick={() => look({ fill: c || undefined })}
            aria-label={c ? $t("Sfondo {0}", [colorName(c).toLowerCase()]) : $t("Nessuno sfondo")} title={c ? colorName(c) : $t("Nessuno sfondo")} />)}
        </span>
        <button onClick={() => { now.current = { ...now.current, text: '' }; close(); }} aria-label={$t("Elimina la casella")} title={$t("Elimina la casella")}><Trash2 size={17} /></button>
        <button className="on" onClick={close} aria-label={$t("Fine")} title={$t("Fine")}><Check size={17} /></button>
      </div>
    </>
  );
}

/** «Tocca il punto dove scrivere»: the next tap on a page opens a new text box there (or the box already there). */
export function TextBoxPlacer() {
  const [armed, setArmed] = useState(false);
  useEffect(() => { const f = () => setArmed(true); addEventListener('textbox-arm', f); return () => removeEventListener('textbox-arm', f); }, []);
  useTapSpot(armed, (x, y) => {
    const sh = sheetAt(x, y, 0);
    if (!sh?.dataset.page) return false;
    setArmed(false);
    dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId: sh.dataset.page, textBox: true, at: [x, y] } }));
    return true;
  }, () => setArmed(false));
  const bar = useRef<HTMLDivElement>(null);
  const bottom = useAboveCase(bar, armed);
  if (!armed) return null;
  return (
    <div ref={bar} className="paste-bar armed" style={{ bottom }} role="status" onPointerDown={(e) => e.stopPropagation()}>
      <span className="paste-hint">{$t("Tocca il punto dove scrivere")}</span>
      <button className="chip" onClick={() => setArmed(false)}>{$t("Annulla")}</button>
    </div>
  );
}
