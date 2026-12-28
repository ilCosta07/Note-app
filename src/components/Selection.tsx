import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { colorName } from './colors';
import { onBackKey } from '../backkey';
import { deleteKey } from '../shortcuts';
import { Maximize2, WrapText, BringToFront, SendToBack, Minus, Plus, BookOpen, AlignLeft, SpellCheck, WandSparkles, AlignHorizontalSpaceAround, Baseline, Calculator, ChartSpline, ScanText, Copy, CopyPlus, Link2, FlipHorizontal2, FlipVertical2, Magnet, Palette, Radius, RotateCw, Scissors, Trash2, Type, X, Layers, ScrollText, Lightbulb, Languages } from 'lucide-react';
import { uid, type PageItem } from '../db';
import { regularize, alignOff, apply, boxOf, type Box, dragLocked, flipShape, identity, lockShape, offHorizon, rotateShape, shapeCenter, shapeOrientation, shapePoints, transformStroke, vertexAngle, type Pt, type Shape, type ShapeLock, type Xf } from '../geometry';
import { useShapePref } from '../shapeprefs';
import { isLefty } from '../hand';
import { ask, toast } from '../dialogs';
import type { Stroke } from '../ink';
import { $t, decSep } from '../i18n';
import { HeadSlider } from './HeadSlider';
import { Slider } from './Slider';
import { KindIcon } from './icons';
import { KINDS, freshGroups, currentCase, toolUnits, useTools, type DrawKind, type Kind, type PenTool } from '../ink';
const kindLabel = (k: Kind) => KINDS.find((x) => x.id === k)?.label ?? k;
const SEL_KINDS: DrawKind[] = ['pen', 'fountain', 'pencil', 'marker', 'calligraphy', 'brush', 'highlighter'];
import { haptic, tip } from '../access';
import { isTextBox } from '../textbox';
import { fitMenu, obstacles, onViewChange, placeNear, visibleBounds } from '../fitbox';

// Clipboard shared by every page and note.
export const clipboard: { strokes: Stroke[]; items: PageItem[] } = { strokes: [], items: [] };
/** 1.9.08: what was copied changes (the «Incolla» button appears, see PasteBar). */
export function setClip(strokes: Stroke[], items: PageItem[]) {
  clipboard.strokes = strokes.map((s) => ({ ...s })); clipboard.items = items.map((i) => ({ ...i }));
  dispatchEvent(new Event('ink-clip'));
}
export const clipEmpty = () => !clipboard.strokes.length && !clipboard.items.length;
/** 1.9.08: «Incolla» button after Copia / Taglia, and «Incolla qui» tapping an empty spot with the lasso (on by default). */
export const getPasteBarOn = () => { try { return localStorage.getItem('pasteBar') !== '0'; } catch { return true; } };
export const setPasteBarOn = (on: boolean) => { try { localStorage.setItem('pasteBar', on ? '1' : '0'); } catch { /* ignore */ } dispatchEvent(new Event('ink-clip')); };

/** 1.9.08: the page under a point of the screen (any note on screen, also the one beside with the split screen), or
 *  the nearest one when the pen lifts in the gap between two pages. */
export function sheetAt(x: number, y: number, near = 40): HTMLElement | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const sh = (el as HTMLElement).closest?.('.ink-sheet[data-page]') as HTMLElement | null;
    if (sh) return sh;
  }
  let best: HTMLElement | null = null, bd = near;
  for (const sh of Array.from(document.querySelectorAll<HTMLElement>('.ink-sheet[data-page]'))) {
    const r = sh.getBoundingClientRect();
    if (!r.width) continue;
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (d < bd) { bd = d; best = sh; }
  }
  return best;
}

const QUICK = ['ink', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#ffeb3b', '#9e9e9e'];

export function transformItem(it: PageItem, t: Xf): PageItem {
  const [cx, cy] = apply(t, it.x + it.w / 2, it.y + it.h / 2);
  const w = it.w * t.k, h = it.h * t.k;
  // A text box grows with its text, like the handwriting selected with it (its width alone: the handle while writing).
  const fs = isTextBox(it) && t.k !== 1 ? { fs: Math.round((it.fs ?? 13) * t.k * 100) / 100 } : {};
  return { ...it, ...fs, x: cx - w / 2, y: cy - h / 2, w, h, rot: ((it.rot ?? 0) + (t.a * 180) / Math.PI) % 360 };
}

interface SelProps {
  scale: number;
  strokes: Stroke[];
  items: PageItem[];
  /** Live preview while dragging. */
  onPreview: (strokes: Stroke[], items: PageItem[]) => void;
  /** Replace the selected strokes/items with these (empty arrays = deleted). */
  onCommit: (strokes: Stroke[], items: PageItem[], keepSelected?: boolean) => void;
  onAdd: (strokes: Stroke[], items: PageItem[]) => void;
  onEditText: (it: PageItem) => void;
  /** Copy a link to the selection (excerpt = also copy what is selected). */
  onLink?: (excerpt: boolean) => void;
  /** Read the text of the selection (handwriting, PDF or picture). */
  onText?: () => void;
  /** Solve the exercise in the selection (opens the calculator, which reads it with Gemma). */
  onSolve?: () => void;
  /** Straighten and line up the writing (list markers become digital). */
  onAlign?: () => void;
  /** Lay the handwritten words out again in a new width. */
  onReflow?: () => void;
  /** Rewrite neatly in "Il mio carattere". */
  onNeat?: () => void;
  /** Check the hastily written words. */
  onWords?: () => void;
  /** Make a flashcard from the selection. */
  onCard?: () => void;
  /** Summary, explanation or translation of the selection with Gemma. */
  onAssist?: (mode: 'riassunto' | 'spiega' | 'traduci') => void;
  /** The selection is one graph of the Shapes tool: open its options. */
  onGraph?: () => void;
  /** Put the selection above everything else on the page, or below. */
  onOrder?: (to: 'front' | 'back') => void;
  /** 1.9.08: the selection was dragged onto another page (of this note or of the note beside): moved there. */
  onMoveTo?: (pageId: string, strokes: Stroke[], items: PageItem[]) => void;
  /** Draws strokes as on the page (for the copy that follows the pen outside the page). */
  drawGhost?: (ctx: CanvasRenderingContext2D, strokes: Stroke[]) => void;
  /** Selected area with nothing in it (on a PDF), for reading its text. */
  area?: { x0: number; y0: number; x1: number; y1: number };
  onClose: () => void;
}

/** Box around the selection: drag to move, corner to resize, top handle to rotate, plus actions. */
export function SelectionBox({ area, scale, strokes, items, onPreview, onCommit, onAdd, onEditText, onLink, onText, onSolve, onAlign, onNeat, onWords, onCard, onOrder, onAssist, onReflow, onGraph, onMoveTo, drawGhost, onClose }: SelProps) {
  // 1.9.02: the less used actions are grouped; one group open at a time.
  const [grp, setGrp] = useState<'' | 'move' | 'write' | 'study' | 'link'>('');
  const toggleGrp = (g: typeof grp) => { setGrp(grp === g ? '' : g); setColors(false); };
  // 1.9.07: Android back closes the open group first, then the selection (not the app).
  const grpRef = useRef(grp); grpRef.current = grp;
  const colRef = useRef(false);
  useEffect(() => onBackKey(() => { if (grpRef.current || colRef.current) { setGrp(''); setColors(false); } else onClose(); return true; }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const box = boxOf(strokes, [...items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })), ...(area ? [area] : [])]);
  const [colors, setColors] = useState(false);
  colRef.current = colors;
  const [sizePct, setSizePct] = useState(100);
  const [widthPct, setWidthPct] = useState(100);
  const sizeBase = useRef<{ strokes: Stroke[]; items: PageItem[] } | null>(null);
  const widthBase = useRef<number[] | null>(null);
  const toolsNow = useTools();
  const casePens = currentCase(toolsNow).tools.filter((p) => (SEL_KINDS as Kind[]).includes(p.kind));
  // A menu opened again starts from what the selection is now (100%).
  useEffect(() => { sizeBase.current = null; setSizePct(100); }, [grp]);
  useEffect(() => { widthBase.current = null; setWidthPct(100); }, [colors]);
  const drag = useRef<{ mode: 'move' | 'scale' | 'rotate'; sx: number; sy: number; t: Xf; r: DOMRect; sheet: HTMLElement; ghost?: HTMLDivElement | null; out?: boolean } | null>(null);
  // 1.9.08: Ctrl+C / Ctrl+X on the PC copy or cut the selection (then Ctrl+V or «Incolla» puts it anywhere).
  const keyRef = useRef<{ copy: () => void; cut: () => void; del: () => void } | null>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      // Canc: like «Elimina» (one Annulla brings it back). With two selections (split screen) one key, one deletion.
      if (deleteKey(e) && !e.defaultPrevented) { e.preventDefault(); keyRef.current?.del(); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'c' && k !== 'x') return;
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
      if (window.getSelection()?.toString()) return;
      e.preventDefault();
      if (k === 'c') keyRef.current?.copy(); else keyRef.current?.cut();
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
  // The copy that follows the pen outside the page is removed if the selection goes away mid-drag.
  useEffect(() => () => { drag.current?.ghost?.remove(); }, []);
  // While dragging: the transformation, and the box it gives (worked out once per frame, not at every render).
  const [live, setLive] = useState<{ t: Xf; box: Box } | null>(null);
  // Resizing: the line thickness follows the size (on) or stays as it is (off). Remembered on this device.
  const [scaleWidth, setScaleWidth] = useState(() => { try { return localStorage.getItem('selScaleWidth') !== '0'; } catch { return true; } });
  const [horizon] = useShapePref('horizon');
  const [turn, setTurn] = useState<{ deg: number; aligned: boolean } | null>(null);
  const pad = 6 / scale;
  const cx = box ? (box.x0 + box.x1) / 2 : 0, cy = box ? (box.y0 + box.y1) / 2 : 0;
  const t = live?.t ?? null;
  const shown = live?.box ?? box;
  const L = shown ? (shown.x0 - pad) * scale : 0, T = shown ? (shown.y0 - pad) * scale : 0;
  const W = shown ? (shown.x1 - shown.x0 + 2 * pad) * scale : 0, H = shown ? (shown.y1 - shown.y0 + 2 * pad) * scale : 0;

  // 1.9.04: the action bar and its menus always stay inside the visible part of the page: below the selection, or
  // above it, or (selection as big as the screen) inside it; the menus open downwards or upwards and never leave
  // the screen; the handles go inside the selection when it touches the edge of the page.
  const boxRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [env, setEnv] = useState<{ w: number; h: number } | null>(null);
  const [, setTick] = useState(0);
  const lefty = isLefty();
  useEffect(() => {
    const sh = boxRef.current?.closest('.ink-sheet') as HTMLElement | null;
    return sh ? onViewChange(sh, () => setTick((n) => n + 1)) : undefined;
  }, [!!box]);
  useLayoutEffect(() => {
    const sh = boxRef.current?.closest('.ink-sheet') as HTMLElement | null;
    if (!sh || !shown) return;
    setEnv((o) => (o && o.w === sh.offsetWidth && o.h === sh.offsetHeight ? o : { w: sh.offsetWidth, h: sh.offsetHeight }));
    const el = barRef.current;
    if (!el) return;
    const b = visibleBounds(sh);
    el.style.maxWidth = `${Math.max(120, Math.floor(b.x1 - b.x0 - 12))}px`;
    const p = placeNear({ x0: L, y0: T, x1: L + W, y1: T + H }, el.offsetWidth, el.offsetHeight, b, { align: lefty ? 'end' : 'start', gap: 12, above: 46, avoid: obstacles(sh) });
    setPos((o) => (o && o.left === p.left && o.top === p.top ? o : { left: p.left, top: p.top }));
    // The open menu: downwards or upwards, and shifted so that it stays whole on the screen.
    const pop = el.querySelector(':scope > .sel-colors') as HTMLElement | null;
    if (pop) {
      pop.classList.remove('up'); pop.style.transform = ''; pop.style.maxHeight = '';
      const f = fitMenu({ left: p.left, top: p.top, w: el.offsetWidth, h: el.offsetHeight }, pop.offsetWidth, pop.offsetHeight, b);
      pop.classList.toggle('up', f.up); pop.style.maxHeight = `${f.maxH}px`; pop.style.transform = f.dx ? `translateX(${f.dx}px)` : '';
    }
  });
  if (!box) return null;

  const start = (mode: 'move' | 'scale' | 'rotate') => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const sheetEl = (e.currentTarget as HTMLElement).closest('.ink-sheet') as HTMLElement;
    drag.current = { mode, sx: e.clientX, sy: e.clientY, t: identity(cx, cy), r: sheetEl.getBoundingClientRect(), sheet: sheetEl };
  };
  // The pen sends many more positions than the screen can show: only the newest one is worked out, once per
  // frame (a transformation of all the strokes at each position made the selection stutter). The last one is
  // always applied when the pen lifts.
  const frame = useRef(0);
  const lastPt = useRef<[number, number] | null>(null);
  const applyMove = () => {
    frame.current = 0;
    const d = drag.current, q = lastPt.current;
    if (!d || !q) return;
    const px = (q[0] - d.r.left) / scale, py = (q[1] - d.r.top) / scale;
    const sx = (d.sx - d.r.left) / scale, sy = (d.sy - d.r.top) / scale;
    const tr = identity(cx, cy);
    if (d.mode === 'move') {
      tr.dx = px - sx; tr.dy = py - sy;
      // 1.9.08: out of its page, the selection is shown by a copy above everything (the page would hide it, and
      // the next page would cover it): it can be taken to another page or to the note beside.
      const out = !!onMoveTo && (q[0] < d.r.left || q[0] > d.r.right || q[1] < d.r.top || q[1] > d.r.bottom);
      if (out) {
        if (!d.ghost) d.ghost = makeGhost(d);
        if (d.ghost) {
          d.ghost.style.display = '';
          d.ghost.style.transform = `translate(${tr.dx * scale}px, ${tr.dy * scale}px)`;
          d.sheet.classList.add('sel-out');
          if (!d.out) { const far = identity(cx, cy); far.dx = -1e5; onPreview(strokes.map((s) => transformStroke(s, far, true)), items.map((i) => transformItem(i, far))); }
          d.out = true; d.t = tr;
          const tgt = sheetAt(q[0], q[1]);
          for (const sh of Array.from(document.querySelectorAll('.ink-sheet.sel-drop'))) if (sh !== tgt) sh.classList.remove('sel-drop');
          if (tgt && tgt !== d.sheet) tgt.classList.add('sel-drop');
          return;
        }
      } else if (d.out) { d.out = false; if (d.ghost) d.ghost.style.display = 'none'; d.sheet.classList.remove('sel-out'); clearDrop(); }
    }
    else if (d.mode === 'scale') tr.k = Math.max(0.05, Math.hypot(px - cx, py - cy) / Math.max(1, Math.hypot(sx - cx, sy - cy)));
    else {
      tr.a = Math.atan2(py - cy, px - cx) - Math.atan2(sy - cy, sx - cx);
      // How far from the page's horizontal: a single shape by its own sides, anything else from where it started.
      const one = strokes.length === 1 && !items.length && strokes[0].shape && strokes[0].shape.kind !== 'path' ? strokes[0].shape : null;
      const base = one ? shapeOrientation(one) : 0;
      const off = offHorizon(base + tr.a);
      const aligned = horizon && Math.abs(off) < (3 * Math.PI) / 180;
      if (aligned) tr.a -= off;
      let deg = (((base + tr.a) * 180) / Math.PI) % 180; if (deg > 90) deg -= 180; if (deg <= -90) deg += 180;
      if (aligned && !turn?.aligned) haptic();
      setTurn({ deg: aligned ? Math.round(deg / 90) * 90 : deg, aligned });
    }
    d.t = tr;
    const ps = strokes.map((s) => transformStroke(s, tr, !scaleWidth)), pi = items.map((i) => transformItem(i, tr));
    setLive({ t: tr, box: boxOf(ps, pi.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h }))) ?? box });
    onPreview(ps, pi);
  };
  const clearDrop = () => { for (const sh of Array.from(document.querySelectorAll('.ink-sheet.sel-drop'))) sh.classList.remove('sel-drop'); };
  /** How much to shift [a, b] so that it stays inside [0, size] (the start wins if it is bigger). */
  const inside = (a: number, b: number, size: number) => (a < 0 ? -a : b > size ? Math.max(-a, size - b) : 0);
  /** The selection drawn once, above everything, to follow the pen outside its page. */
  const makeGhost = (d: NonNullable<typeof drag.current>): HTMLDivElement | null => {
    const b = box; if (!b) return null;
    const g = document.createElement('div');
    g.className = 'sel-ghost';
    g.style.left = `${d.r.left}px`; g.style.top = `${d.r.top}px`;
    const p = pad, x0 = b.x0 - p, y0 = b.y0 - p, w = b.x1 - b.x0 + 2 * p, h = b.y1 - b.y0 + 2 * p;
    if (strokes.length && drawGhost) {
      const c = document.createElement('canvas');
      let k = scale * Math.min(2, devicePixelRatio || 1);
      if (w * k > 4096 || h * k > 4096) k = Math.min(4096 / w, 4096 / h);
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      Object.assign(c.style, { left: `${x0 * scale}px`, top: `${y0 * scale}px`, width: `${w * scale}px`, height: `${h * scale}px` });
      const ctx = c.getContext('2d');
      if (ctx) { ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); try { drawGhost(ctx, strokes); } catch { /* the frame still shows */ } }
      g.appendChild(c);
    }
    for (const it of items) {
      const el = d.sheet.querySelector(`[data-iid="${it.id}"]`) as HTMLElement | null;
      if (!el) continue;
      const cl = el.cloneNode(true) as HTMLElement;
      cl.style.left = `${it.x * scale}px`; cl.style.top = `${it.y * scale}px`;
      g.appendChild(cl);
    }
    const fr = document.createElement('div');
    fr.className = 'sel-ghost-frame';
    Object.assign(fr.style, { left: `${x0 * scale}px`, top: `${y0 * scale}px`, width: `${w * scale}px`, height: `${h * scale}px` });
    g.appendChild(fr);
    document.body.appendChild(g);
    return g;
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return;
    e.stopPropagation();
    lastPt.current = [e.clientX, e.clientY];
    if (!frame.current) frame.current = requestAnimationFrame(applyMove);
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    // The last position counts: the selection ends exactly where the pen lifted.
    if (frame.current) cancelAnimationFrame(frame.current);
    if (e.type !== 'pointercancel') lastPt.current = [e.clientX, e.clientY];
    applyMove();
    const q = lastPt.current;
    drag.current = null; lastPt.current = null;
    setLive(null); setTurn(null);
    if (d.ghost) { d.ghost.remove(); d.ghost = null; }
    d.sheet.classList.remove('sel-out'); clearDrop();
    if (d.mode === 'move' && d.out && q && e.type !== 'pointercancel') {
      const ps = strokes.map((s) => transformStroke(s, d.t, true)), pi = items.map((i) => transformItem(i, d.t));
      const tgt = sheetAt(q[0], q[1]);
      if (tgt && tgt !== d.sheet && tgt.dataset.page && onMoveTo) {
        // Dropped on another page: the point under the pen stays under the pen; the size stays the same (in
        // page units) and the selection is kept inside the new page.
        const r = tgt.getBoundingClientRect(), tw = Number(tgt.dataset.w) || 800, th = Number(tgt.dataset.h) || 1131, ts = r.width / tw || scale;
        let ox = (q[0] - r.left) / ts - (q[0] - d.r.left) / scale, oy = (q[1] - r.top) / ts - (q[1] - d.r.top) / scale;
        const b = boxOf(ps, pi.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
        if (b) { ox += inside(b.x0 + ox, b.x1 + ox, tw); oy += inside(b.y0 + oy, b.y1 + oy, th); }
        const sh = identity(cx, cy); sh.dx = ox; sh.dy = oy;
        haptic();
        onMoveTo(tgt.dataset.page, ps.map((s) => transformStroke(s, sh, true)), pi.map((i) => transformItem(i, sh)));
        return;
      }
      // Dropped outside every page: it comes back inside its own page (it used to stay hidden under the next one).
      const b = boxOf(ps, pi.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
      const pw = Number(d.sheet.dataset.w) || d.r.width / scale, ph = Number(d.sheet.dataset.h) || d.r.height / scale;
      if (b) { d.t.dx += inside(b.x0, b.x1, pw); d.t.dy += inside(b.y0, b.y1, ph); }
    }
    // A tap on the text box already selected: write in it.
    if (d.mode === 'move' && q && e.type === 'pointerup' && !strokes.length && items.length === 1 && isTextBox(items[0]) && Math.hypot(q[0] - d.sx, q[1] - d.sy) < 5) { onPreview(strokes, items); onEditText(items[0]); return; }
    // Moved, resized or turned by hand: the sliders start again from here.
    sizeBase.current = null; setSizePct(100);
    onCommit(strokes.map((s) => transformStroke(s, d.t, !scaleWidth)), items.map((i) => transformItem(i, d.t)), true);
  };

  // 1.9.07: size and thickness with a slider, in percent of what the selection was when the menu opened: the page
  // follows the finger (preview) and the change is kept, with one undo, when the finger lifts.
  const sizeOf = (pct: number, base: { strokes: Stroke[]; items: PageItem[] }) => {
    const b = boxOf(base.strokes, base.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
    const tr = identity(b ? (b.x0 + b.x1) / 2 : cx, b ? (b.y0 + b.y1) / 2 : cy); tr.k = pct / 100;
    return { s: base.strokes.map((st) => transformStroke(st, tr, !scaleWidth)), i: base.items.map((it) => transformItem(it, tr)) };
  };
  // Only the thickness is taken from when the menu opened (a colour or pen chosen meanwhile stays).
  const widthOf = (pct: number, base: number[]) => strokes.map((st, n) => (st.tool === 'tape' ? st : { ...st, size: Math.max(0.05, Math.round((base[n] ?? st.size) * pct) / 100) }));
  const setSize = (pct: number, done: boolean) => {
    const base = sizeBase.current ?? (sizeBase.current = { strokes, items });
    setSizePct(pct);
    const r = sizeOf(pct, base);
    if (done) onCommit(r.s, r.i, true); else onPreview(r.s, r.i);
  };
  const setWidth = (pct: number, done: boolean) => {
    if (widthBase.current && widthBase.current.length !== strokes.length) widthBase.current = null;
    const base = widthBase.current ?? (widthBase.current = strokes.map((st) => st.size));
    setWidthPct(pct);
    const r = widthOf(pct, base);
    if (done) onCommit(r, items, true); else onPreview(r, items);
  };
  /** Retrace the selected writing with one of the pens of the pen case in use: its kind, colour, thickness and look. */
  const retrace = (p: PenTool) => {
    widthBase.current = null; setWidthPct(100);
    onCommit(strokes.map((st) => {
      if (st.tool === 'tape') return st;
      const { opacity: _o, cap: _c, dash: _d, ...rest } = st;
      return {
        ...rest, tool: p.kind as DrawKind, color: p.color, size: Math.round(toolUnits(p, scale) * 1000) / 1000, pressure: p.kind === 'highlighter' ? false : p.pressure,
        ...(p.opacity && p.opacity !== 1 ? { opacity: p.opacity } : {}), ...(p.kind === 'highlighter' && p.cap === 'round' ? { cap: 'round' as const } : {}), ...(p.dash ? { dash: p.dash } : {}),
      };
    }), items, true);
  };
  const copy = (quiet = false) => {
    setClip(strokes, items);
    // With the «Incolla» button the button itself says it (a message would cover it).
    if (!quiet && !getPasteBarOn()) toast($t("Copiato. Per incollare: Inserisci > Incolla."));
  };
  const cut = () => { copy(true); onCommit([], []); onClose(); if (!getPasteBarOn()) toast($t("Tagliato. Per incollare: Inserisci > Incolla.")); };
  keyRef.current = { copy: () => copy(), cut, del: () => { if (strokes.length || items.length) onCommit([], []); onClose(); } };
  const shift = identity(); shift.dx = 20; shift.dy = 20;

  return (
    <>
      <div ref={boxRef} className="sel-box" style={{ left: L, top: T, width: W, height: H }}
        onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <span className={`sel-handle scale${env && (L + W + 10 > env.w || T + H + 10 > env.h) ? ' in' : ''}`} onPointerDown={start('scale')} onPointerMove={move} onPointerUp={end} title={$t("Ridimensiona")} />
        <span className={`sel-handle rotate${T - 34 < 2 ? ' in' : ''}`} onPointerDown={start('rotate')} onPointerMove={move} onPointerUp={end} title={$t("Ruota")}><RotateCw size={12} /></span>
        {turn && <span className={`${turn.aligned ? 'shape-label turn ok sel-turn' : 'shape-label turn sel-turn'}${T - 52 < 8 ? ' in' : ''}`}>{turn.aligned ? $t("Allineata · {0}°", [turn.deg.toFixed(0)]) : `${turn.deg.toFixed(0)}°`}</span>}
      </div>
      {!t && (
        <div ref={barRef} className="sel-bar" style={{ left: pos?.left ?? L, top: pos?.top ?? T + H + 12 }} onPointerDown={(e) => e.stopPropagation()}>
          <button onClick={() => copy()} title={$t("Copia")} aria-label={$t("Copia")}><Copy size={17} /><span className="sel-l">{$t("Copia")}</span></button>
          <button onClick={cut} title={$t("Taglia")} aria-label={$t("Taglia")}><Scissors size={17} /><span className="sel-l">{$t("Taglia")}</span></button>
          <button onClick={() => onAdd(freshGroups(strokes.map((s) => transformStroke({ ...s, layer: s.layer }, shift))), items.map((i) => ({ ...transformItem(i, shift), id: uid() })))} title={$t("Duplica")} aria-label={$t("Duplica")}><CopyPlus size={17} /><span className="sel-l">{$t("Duplica")}</span></button>
          {strokes.length > 0 && <button className={colors ? 'on' : ''} onClick={() => { setColors(!colors); setGrp(''); }} title={$t("Colore, penna e spessore")} aria-label={$t("Colore, penna e spessore")}><Palette size={17} /><span className="sel-l">{$t("Colore")}</span></button>}
          {onGraph && <button onClick={onGraph} title={$t("Modifica il grafico")} aria-label={$t("Modifica il grafico")}><ChartSpline size={17} /><span className="sel-l">{$t("Grafico")}</span></button>}
          {items.length === 1 && (items[0].type === 'sticky' || items[0].type === 'table') && <button onClick={() => onEditText(items[0])} title={items[0].type === 'table' ? $t("Modifica tabella") : $t("Modifica testo")} aria-label={$t("Modifica testo")}><Type size={17} /><span className="sel-l">{$t("Testo")}</span></button>}
          <button className={grp === 'move' ? 'on' : ''} onClick={() => toggleGrp('move')} title={$t("Dimensione e ordine")} aria-label={$t("Dimensione e ordine")} aria-expanded={grp === 'move'}><Maximize2 size={17} /><span className="sel-l">{$t("Misura")}</span></button>
          {(onText || onAlign || onReflow || onWords || onNeat) && <button className={grp === 'write' ? 'on' : ''} onClick={() => toggleGrp('write')} title={$t("Scrittura: riconosci, allinea, riscrivi in bella")} aria-label={$t("Scrittura")} aria-expanded={grp === 'write'}><ScanText size={17} /><span className="sel-l">{$t("Scrittura")}</span></button>}
          {(onCard || onAssist || onSolve) && <button className={grp === 'study' ? 'on' : ''} onClick={() => toggleGrp('study')} title={$t("Studia: flashcard, risolvi, riassumi, spiega, traduci")} aria-label={$t("Studia")} aria-expanded={grp === 'study'}><BookOpen size={17} /><span className="sel-l">{$t("Studia")}</span></button>}
          {onLink && <button className={grp === 'link' ? 'on' : ''} onClick={() => toggleGrp('link')} title={$t("Collega")} aria-label={$t("Collega")} aria-expanded={grp === 'link'}><Link2 size={17} /><span className="sel-l">{$t("Collega")}</span></button>}
          <button className="sel-del" onClick={() => { onCommit([], []); onClose(); }} title={$t("Elimina")} aria-label={$t("Elimina")}><Trash2 size={17} /><span className="sel-l">{$t("Elimina")}</span></button>
          <button onClick={onClose} title={$t("Fine")} aria-label={$t("Fine selezione")}><X size={17} /><span className="sel-l">{$t("Fine")}</span></button>
          {grp === 'move' && (
            <div className="sel-colors link-menu sel-group">
              {/* Smaller / bigger in steps, also when the corner handle is off the screen after enlarging. */}
              <div className="sel-slider">
                <span>{$t("Dimensione")}</span>
                <Slider label={$t("Dimensione della selezione")} unit="%" value={sizePct} min={10} max={500} step={1}
                  onChange={(v) => setSize(v, false)} onDone={(v) => setSize(v, true)} />
              </div>
              <button onClick={() => setSize(Math.max(10, Math.round(sizePct / 1.2)), true)}><Minus size={16} /> {$t("Rimpicciolisci")}</button>
              <button onClick={() => setSize(Math.min(500, Math.round(sizePct * 1.2)), true)}><Plus size={16} /> {$t("Ingrandisci")}</button>
              {strokes.length > 0 && <button className={scaleWidth ? 'on' : ''} aria-pressed={scaleWidth}
                onClick={() => { const v = !scaleWidth; setScaleWidth(v); try { localStorage.setItem('selScaleWidth', v ? '1' : '0'); } catch { /* ignore */ } toast(v ? $t("Ingrandendo cresce anche lo spessore del tratto") : $t("Ingrandendo lo spessore del tratto resta uguale")); }}
                title={scaleWidth ? $t("Lo spessore cresce con la dimensione") : $t("Lo spessore resta uguale")}><Baseline size={16} /> {$t("Ingrandisci anche lo spessore")}</button>}
              {onOrder && <button onClick={() => onOrder('front')}><BringToFront size={16} /> {$t("Porta avanti")}</button>}
              {onOrder && <button onClick={() => onOrder('back')}><SendToBack size={16} /> {$t("Porta dietro")}</button>}
            </div>
          )}
          {grp === 'write' && (
            <div className="sel-colors link-menu sel-group">
              {onText && <button onClick={() => { setGrp(''); onText(); }}><ScanText size={16} /> {$t("Riconosci testo")}</button>}
              {onNeat && <button onClick={() => { setGrp(''); onNeat(); }}><WandSparkles size={16} /> {$t("Riscrivi in bella")}</button>}
              {onAlign && <button onClick={() => { setGrp(''); onAlign(); }}><AlignLeft size={16} /> {$t("Allinea la scrittura")}</button>}
              {onReflow && <button onClick={() => { setGrp(''); onReflow(); }}><WrapText size={16} /> {$t("Riadatta a un’altra larghezza")}</button>}
              {onWords && <button onClick={() => { setGrp(''); onWords(); }}><SpellCheck size={16} /> {$t("Controlla le parole scritte di fretta")}</button>}
            </div>
          )}
          {grp === 'study' && (
            <div className="sel-colors link-menu sel-group">
              {onCard && <button onClick={() => { setGrp(''); onCard(); }}><Layers size={16} /> {$t("Fai una flashcard")}</button>}
              {onSolve && <button onClick={() => { setGrp(''); onSolve(); }}><Calculator size={16} /> {$t("Risolvi l’esercizio")}</button>}
              {onAssist && <>
                <button onClick={() => { setGrp(''); onAssist('riassunto'); }}><ScrollText size={16} /> {$t("Riassumi")}</button>
                <button onClick={() => { setGrp(''); onAssist('spiega'); }}><Lightbulb size={16} /> {$t("Spiegami")}</button>
                <button onClick={() => { setGrp(''); onAssist('traduci'); }}><Languages size={16} /> {$t("Traduci")}</button>
              </>}
            </div>
          )}
          {grp === 'link' && onLink && (
            <div className="sel-colors link-menu sel-group">
              <button onClick={() => { onLink(false); setGrp(''); }}>{$t("Copia collegamento a questa parte")}</button>
              <button onClick={() => { onLink(true); setGrp(''); }}>{$t("Copia come estratto collegato")}</button>
            </div>
          )}
          {colors && (
            <div className="sel-colors sel-pen">
              {/* Like Samsung Notes: the selected writing can change colour, kind of pen and thickness. */}
              {casePens.length > 0 && (
                <div className="sel-case">
                  <span>{$t("Ripassa con una penna del portapenne")}</span>
                  <div className="sel-case-pens">
                    {casePens.map((p) => {
                      const same = strokes.every((st) => st.tool === 'tape' || (st.tool === p.kind && st.color === p.color));
                      const name = `${kindLabel(p.kind)}, ${p.color === 'ink' ? $t("inchiostro") : p.color}`;
                      return (
                        <button key={p.id} className={same ? 'on' : ''} title={name} aria-label={$t("Ripassa con: {0}", [name])} onClick={() => retrace(p)}>
                          <KindIcon kind={p.kind} size={17} />
                          <i style={{ background: p.color === 'ink' ? 'var(--ink-auto, var(--text))' : p.color }} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="sw-row">
                {QUICK.map((c) => <button key={c} className="sw" style={{ background: c === 'ink' ? 'var(--ink-auto, var(--text))' : c }} aria-label={colorName(c)} title={colorName(c)}
                  onClick={() => onCommit(strokes.map((s) => ({ ...s, color: c })), items, true)} />)}
              </div>
              <div className="sel-kinds">
                {SEL_KINDS.map((k) => (
                  <button key={k} title={kindLabel(k)} aria-label={kindLabel(k)} className={strokes.every((s) => s.tool === k) ? 'on' : ''}
                    onClick={() => onCommit(strokes.map((s) => (s.tool === 'tape' ? s : { ...s, tool: k, pressure: k === 'highlighter' ? false : s.pressure, ...(k === 'highlighter' && s.tool !== 'highlighter' ? { size: Math.max(s.size, 6) } : {}) })), items, true)}>
                    <KindIcon kind={k} size={17} />
                  </button>
                ))}
              </div>
              <div className="sel-slider">
                <span>{$t("Spessore")}</span>
                <Slider label={$t("Spessore della selezione")} unit="%" value={widthPct} min={10} max={500} step={1}
                  onChange={(v) => setWidth(v, false)} onDone={(v) => setWidth(v, true)} />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** Handles on the corners of a shape: drag a corner (it snaps to nearby corners if the magnet is on), turn it with
 * the top handle (it locks to the page's horizontal and says so), see angles with their arcs and side lengths,
 * and tap a length or an angle to type the exact value. */
export function ShapeEditor({ scale, stroke, snapPts = [], snapLines = [], onPreview, onCommit, onClose }: {
  scale: number; stroke: Stroke; snapPts?: Pt[];
  /** The outlines of the other shapes on the page (sides, circles): a dragged point can stick to them. */
  snapLines?: Pt[][]; onPreview: (s: Stroke) => void; onCommit: (s: Stroke) => void; onClose: () => void;
}) {
  const [sh, setSh] = useState<Shape>(stroke.shape!);
  useEffect(() => setSh(stroke.shape!), [stroke]);
  const [magnet, setMagnet] = useShapePref('magnet');
  const [arcs, setArcs] = useShapePref('arcs');
  const [horizon, setHorizon] = useShapePref('horizon');
  const [measures, setMeasures] = useShapePref('measures');
  const [angles, setAngles] = useShapePref('angles');
  const toolsRef = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState(stroke.fill);
  useEffect(() => setFill(stroke.fill), [stroke]);
  const drag = useRef<{ kind: 'vertex'; i: number } | { kind: 'rotate'; base: Shape; c: Pt; a0: number } | { kind: 'move'; base: Shape; p0: Pt } | null>(null);
  // While a handle is dragged, the options bar stays where it was (faded) instead of following the shape.
  const [dragging, setDragging] = useState(false);
  const [toolsPos, setToolsPos] = useState<{ left: number; top: number } | null>(null);
  const [, setTick] = useState(0);
  const [snapped, setSnapped] = useState<Pt | null>(null);
  const [guides, setGuides] = useState<[Pt, Pt][]>([]);
  const [turn, setTurn] = useState<{ deg: number; aligned: boolean } | null>(null);
  const isEllipse = sh.kind === 'ellipse';
  // An ellipse being adjusted that is caught at the circle (shows "Cerchio" and buzzes once).
  const [circle, setCircleState] = useState(false);
  const circleRef = useRef(false);
  const setCircle = (v: boolean) => { if (v && !circleRef.current) haptic(); circleRef.current = v; setCircleState(v); };
  const closed = sh.kind === 'polygon' && sh.v.length > 3 && sh.v[0][0] === sh.v[sh.v.length - 1][0] && sh.v[0][1] === sh.v[sh.v.length - 1][1];
  const ell = () => { const [[x0, y0], [x1, y1]] = sh.v; return { c: [(x0 + x1) / 2, (y0 + y1) / 2] as Pt, rx: Math.abs(x1 - x0) / 2, ry: Math.abs(y1 - y0) / 2, r: sh.rot ?? 0 }; };
  const turnPt = (p: Pt, c: Pt, a: number): Pt => [c[0] + (p[0] - c[0]) * Math.cos(a) - (p[1] - c[1]) * Math.sin(a), c[1] + (p[0] - c[0]) * Math.sin(a) + (p[1] - c[1]) * Math.cos(a)];
  // Ellipse: four points on the curve itself (right, left, bottom, top): each changes only the width or only the
  // height, the opposite side stays put. Other shapes: their corners.
  const handles: Pt[] = isEllipse ? (() => { const e = ell(); return [[e.rx, 0], [-e.rx, 0], [0, e.ry], [0, -e.ry]].map(([dx, dy]) => turnPt([e.c[0] + dx, e.c[1] + dy], e.c, e.r)); })() : closed ? sh.v.slice(0, -1) : sh.v;
  // 1.9.06: «Vuota» passed `undefined`, which a default value turns back into the current fill: the fill could never
  // be taken away. 'none' says it plainly, and an empty shape has no fill (nor its "no outline") at all.
  const withShape = (n: Shape, f: Stroke['fill'] | 'none' = fill): Stroke => {
    const st: Stroke = { ...stroke, shape: n, pts: shapePoints(n), fill: f === 'none' ? undefined : f };
    if (!st.fill) { delete st.fill; delete st.outline; }
    return st;
  };
  const center = shapeCenter(sh);
  const setVertex = (i: number, p: Pt): Shape => {
    if (isEllipse) {
      // 1.9.04: the centre and the axes stay where they are; the ellipse grows or shrinks the same on both
      // sides of its axis (it may be turned), so it does not wander off while it is adjusted.
      const e = ell(), horiz = i < 2;
      const ax: Pt = horiz ? [Math.cos(e.r), Math.sin(e.r)] : [-Math.sin(e.r), Math.cos(e.r)];
      let r = Math.max(1, Math.abs((p[0] - e.c[0]) * ax[0] + (p[1] - e.c[1]) * ax[1]));
      const other = horiz ? e.ry : e.rx;
      let round = sh.lock === 'circle';
      // A small catch at the circle: close to it, the two radii become equal (and the pen feels it).
      if (!round && Math.abs(r - other) < Math.max(2, other * 0.05)) { r = other; round = true; }
      setCircle(round && sh.lock !== 'circle');
      const rx = round ? r : horiz ? r : e.rx, ry = round ? r : horiz ? e.ry : r;
      return { ...sh, v: [[e.c[0] - rx, e.c[1] - ry], [e.c[0] + rx, e.c[1] + ry]] };
    }
    if (closed && sh.lock) return dragLocked(sh, i, p);
    const v = sh.v.map((q) => [...q] as Pt);
    v[i] = p;
    if (closed && i === 0) v[v.length - 1] = p;
    return { ...sh, v };
  };
  // Kind of figure kept while dragging corners: triangles and quadrilaterals.
  const nCorners = closed ? sh.v.length - 1 : 0;
  const locks: { id: ShapeLock | undefined; label: string }[] = isEllipse
    ? [{ id: undefined, label: $t("Libera") }, { id: 'circle', label: $t("Cerchio") }]
    : nCorners === 3
    ? [{ id: undefined, label: $t("Libero") }, { id: 'right', label: $t("Rettangolo") }, { id: 'iso', label: $t("Isoscele") }, { id: 'equi', label: $t("Equilatero") }]
    : nCorners === 4 ? [{ id: undefined, label: $t("Libero") }, { id: 'rect', label: $t("Rettangolo") }, { id: 'square', label: $t("Quadrato") }, { id: 'para', label: $t("Parallelogramma") }, { id: 'rhombus', label: $t("Rombo") }] : [];
  // Almost level figures come out exactly level (with «Orizzonte» on), never slightly tilted.
  const setLock = (l: ShapeLock | undefined) => { const n = lockShape(sh, l, horizon); setSh(n); onCommit(withShape(n)); };
  const makeRegular = (sides?: number) => { const n = regularize(sh, sides, horizon); if (n) { setSh(n); onCommit(withShape(n)); } };
  const mm = (u: number) => (u * 210) / 800;
  const unit = (mmv: number) => (mmv * 800) / 210;
  const label = (n: number) => (n >= 100 ? `${(n / 10).toFixed(1)} cm` : `${n.toFixed(0)} mm`).replace('.', decSep());
  const pageXY = (e: React.PointerEvent): Pt => { const r = (e.currentTarget as HTMLElement).closest('.ink-sheet')!.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };

  // Moving a handle: the newest pointer position is applied once per frame (a fast pen sends many more), so the
  // handle and the shape never fall behind; the last one is always applied when the pen lifts.
  const moveRaf = useRef(0);
  const movePt = useRef<Pt | null>(null);
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    movePt.current = pageXY(e);
    if (!moveRaf.current) moveRaf.current = requestAnimationFrame(() => { moveRaf.current = 0; applyMove(); });
  };
  const applyMove = () => {
    const d = drag.current, p0 = movePt.current;
    if (!d || !p0) return;
    let p: Pt = p0;
    if (d.kind === 'move') {
      // The whole figure or line follows the pen, from the first touch on it.
      const dx = p[0] - d.p0[0], dy = p[1] - d.p0[1];
      const n = { ...d.base, v: d.base.v.map((q) => [q[0] + dx, q[1] + dy] as Pt) };
      setSh(n); onPreview(withShape(n));
      return;
    }
    if (d.kind === 'vertex') {
      let hit: Pt | null = null;
      const lines: [Pt, Pt][] = [];
      const R = 12 / scale;
      if (magnet) {
        // 1. A corner nearby (of this or another shape).
        // (Not with a locked shape: its other corners move with this one, it would shrink onto itself.)
        const own = isEllipse || sh.lock ? [] : handles.filter((_, j) => j !== d.i);
        let best = R;
        for (const q of [...snapPts, ...own]) { const dd = Math.hypot(q[0] - p[0], q[1] - p[1]); if (dd < best) { best = dd; hit = q; } }
        // 2. Otherwise the outline of another shape: a side, a circle (an arrow sticks to what it points at).
        if (!hit) {
          let bd = R * 0.85;
          for (const L of snapLines) for (let k = 1; k < L.length; k++) {
            const a = L[k - 1], b = L[k], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy;
            const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0;
            const q: Pt = [a[0] + vx * t, a[1] + vy * t], dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (dd < bd) { bd = dd; hit = q; }
          }
        }
        if (hit) p = [hit[0], hit[1]];
      }
      // 3. Direction: the sides from the neighbouring points snap level, upright or at 45°. The guide is a short
      // segment through the two points of the side that snapped (not a line across the whole page).
      if (!hit && horizon && !isEllipse) {
        const nb: Pt[] = [];
        const nV = closed ? sh.v.length - 1 : sh.v.length;
        if (closed || d.i > 0) nb.push(sh.v[(d.i - 1 + nV) % nV]);
        if (closed || d.i < sh.v.length - 1) nb.push(sh.v[(d.i + 1) % nV]);
        const rays: { o: Pt; u: Pt }[] = [];
        for (const o of nb) {
          const a = Math.atan2(p[1] - o[1], p[0] - o[0]), q45 = Math.PI / 4, snapA = Math.round(a / q45) * q45;
          if (Math.abs(a - snapA) < (4 * Math.PI) / 180 && Math.hypot(p[0] - o[0], p[1] - o[1]) > R) rays.push({ o, u: [Math.cos(snapA), Math.sin(snapA)] });
        }
        if (rays.length === 2) {
          // Both sides snap: the corner where the two directions meet (if they are not parallel).
          const [A, B] = rays, den = A.u[0] * B.u[1] - A.u[1] * B.u[0];
          if (Math.abs(den) > 1e-6) {
            const t = ((B.o[0] - A.o[0]) * B.u[1] - (B.o[1] - A.o[1]) * B.u[0]) / den;
            const q: Pt = [A.o[0] + A.u[0] * t, A.o[1] + A.u[1] * t];
            if (Math.hypot(q[0] - p[0], q[1] - p[1]) < R * 1.5) p = q; else rays.pop();
          } else rays.pop();
        }
        if (rays.length === 1) { const { o, u } = rays[0], t = (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]; p = [o[0] + u[0] * t, o[1] + u[1] * t]; }
        for (const { o } of rays) {
          const vx = p[0] - o[0], vy = p[1] - o[1], l = Math.hypot(vx, vy) || 1, ext = 18 / scale;
          lines.push([[o[0] - (vx / l) * ext, o[1] - (vy / l) * ext], [p[0] + (vx / l) * ext, p[1] + (vy / l) * ext]]);
        }
      }
      setSnapped(hit); setGuides(lines);
      const n = setVertex(d.i, p);
      setSh(n); onPreview(withShape(n));
    } else {
      let a = Math.atan2(p[1] - d.c[1], p[0] - d.c[0]) - d.a0;
      let n = rotateShape(d.base, a, d.c);
      // Any side (not only the longest) snaps to the page's horizontal or vertical.
      const off = alignOff(n);
      const aligned = horizon && Math.abs(off) < (3 * Math.PI) / 180;
      if (aligned) { a -= off; n = rotateShape(d.base, a, d.c); }
      // The angle shown is how much the shape has turned since the handle was taken.
      let deg = (a * 180) / Math.PI % 360;
      if (deg > 180) deg -= 360; if (deg <= -180) deg += 360;
      setTurn({ deg, aligned: aligned || Math.abs(alignOff(n)) < 0.002 });
      setSh(n); onPreview(withShape(n));
    }
  };
  const onUp = () => {
    // The last position not applied yet (the pen lifted before the next frame).
    if (moveRaf.current) { cancelAnimationFrame(moveRaf.current); moveRaf.current = 0; applyMove(); }
    if (drag.current) commitLater.current = true;
    drag.current = null; movePt.current = null; setSnapped(null); setGuides([]); setTurn(null); setDragging(false); setCircle(false);
  };
  // The commit waits for the shape state just set by the last move (React applies it on the next render).
  const commitLater = useRef(false);
  useEffect(() => { if (commitLater.current) { commitLater.current = false; onCommit(withShape(sh)); } });

  // Exact values typed in: a side's length (the far corner moves along the side) or an angle (the next corner turns).
  const setLength = async (i: number) => {
    const p = sh.v[i], q = sh.v[i + 1];
    const cur = mm(Math.hypot(q[0] - p[0], q[1] - p[1]));
    const v = await ask($t("Lunghezza del lato in mm"), cur.toFixed(1).replace('.', decSep()), { numeric: true });
    const want = parseFloat((v ?? '').replace(',', '.'));
    if (!(want > 0)) return;
    const k = unit(want) / Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = setVertex(i + 1 === sh.v.length - 1 && closed ? 0 : i + 1, [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
    setSh(n); onCommit(withShape(n));
  };
  const setAngle = async (i: number) => {
    const n0 = sh.v.length - 1;
    const c = sh.v[i], prev = sh.v[(i - 1 + n0) % n0], nextI = (i + 1) % n0, next = sh.v[nextI];
    const v = await ask($t("Ampiezza dell’angolo in gradi"), vertexAngle(sh.v, i).toFixed(0), { numeric: true });
    const want = parseFloat((v ?? '').replace(',', '.'));
    if (!(want > 0 && want < 360)) return;
    const a1 = Math.atan2(prev[1] - c[1], prev[0] - c[0]), a2 = Math.atan2(next[1] - c[1], next[0] - c[0]);
    let dlt = a2 - a1; while (dlt > Math.PI) dlt -= 2 * Math.PI; while (dlt < -Math.PI) dlt += 2 * Math.PI;
    const na = a1 + Math.sign(dlt || 1) * (want * Math.PI) / 180, len = Math.hypot(next[0] - c[0], next[1] - c[1]);
    const n = setVertex(nextI, [c[0] + len * Math.cos(na), c[1] + len * Math.sin(na)]);
    setSh(n); onCommit(withShape(n));
  };

  const xs = handles.map((p) => p[0]), ys = handles.map((p) => p[1]);
  const top = Math.min(...ys), bottom = Math.max(...ys), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  // The turn handle is above the shape; if the shape touches the top of the page it goes below.
  const rotBelow = (top - 34 / scale) * scale < 8;
  const rotPos: Pt = rotBelow ? [mid, bottom + 34 / scale] : [mid, top - 34 / scale];
  // The options bar: always inside the visible part of the page, below the shape, or above it, or inside.
  useEffect(() => {
    const sh = toolsRef.current?.closest('.ink-sheet') as HTMLElement | null;
    return sh ? onViewChange(sh, () => setTick((n) => n + 1)) : undefined;
  }, []);
  useLayoutEffect(() => {
    const el = toolsRef.current, sh = el?.closest('.ink-sheet') as HTMLElement | null;
    if (!el || !sh || dragging) return;
    const b = visibleBounds(sh);
    el.style.maxWidth = `${Math.max(120, Math.min(740, Math.floor(b.x1 - b.x0 - 12)))}px`;
    const p = placeNear({ x0: Math.min(...xs) * scale, x1: Math.max(...xs) * scale, y0: top * scale, y1: bottom * scale }, el.offsetWidth, el.offsetHeight, b, { align: 'center', gap: rotBelow ? 62 : 22, above: rotBelow ? 30 : 66, avoid: obstacles(sh) });
    setToolsPos((o) => (o && o.left === p.left && o.top === p.top ? o : { left: p.left, top: p.top }));
  });
  const S = (p: Pt) => `${p[0] * scale} ${p[1] * scale}`;
  // Arc (or the small square of a right angle) inside each corner of a closed figure.
  const arcPath = (i: number) => {
    const n0 = sh.v.length - 1, c = sh.v[i], p = sh.v[(i - 1 + n0) % n0], q = sh.v[(i + 1) % n0];
    const a1 = Math.atan2(p[1] - c[1], p[0] - c[0]);
    let dlt = Math.atan2(q[1] - c[1], q[0] - c[0]) - a1; while (dlt > Math.PI) dlt -= 2 * Math.PI; while (dlt < -Math.PI) dlt += 2 * Math.PI;
    const r = 16 / scale, ang = vertexAngle(sh.v, i);
    const at = (a: number, rr = r): Pt => [c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a)];
    if (Math.abs(ang - 90) < 0.5) { const s1 = at(a1, r * 0.8), s3 = at(a1 + dlt, r * 0.8), s2: Pt = [s1[0] + s3[0] - c[0], s1[1] + s3[1] - c[1]]; return `M${S(s1)} L${S(s2)} L${S(s3)}`; }
    return `M${S(at(a1))} A${r * scale} ${r * scale} 0 0 ${dlt > 0 ? 1 : 0} ${S(at(a1 + dlt))}`;
  };

  return (
    <div className="shape-edit" onPointerDown={(e) => e.stopPropagation()}>
      <svg className="shape-guides" aria-hidden>
        {arcs && closed && handles.map((_, i) => <path key={i} d={arcPath(i)} />)}
        {turn?.aligned && (() => { const ext = 18; const x0 = Math.min(...handles.map((q) => q[0])) * scale - ext, x1 = Math.max(...handles.map((q) => q[0])) * scale + ext;
          return <line className="horizon" x1={x0} x2={x1} y1={center[1] * scale} y2={center[1] * scale} />; })()}
        {snapped && <circle className="snap" cx={snapped[0] * scale} cy={snapped[1] * scale} r={12} />}
        {guides.map(([a, b], i) => <line key={'g' + i} className="guide" x1={a[0] * scale} y1={a[1] * scale} x2={b[0] * scale} y2={b[1] * scale} />)}
      </svg>
      {/* The figure itself (its line, or its inside when closed) can be dragged to move it, at once. */}
      <svg className="shape-body" aria-hidden>
        {(() => { const q = shapePoints(sh); let d = ''; for (let i = 0; i < q.length; i += 3) d += `${i ? 'L' : 'M'}${(q[i] * scale).toFixed(1)} ${(q[i + 1] * scale).toFixed(1)}`;
          return <path d={d} className={closed || isEllipse ? 'area' : undefined} style={{ cursor: 'move' }}
            onPointerDown={(e) => { e.stopPropagation(); try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } drag.current = { kind: 'move', base: sh, p0: pageXY(e) }; setDragging(true); }}
            onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />; })()}
      </svg>
      {handles.map(([x, y], i) => (
        <span key={i} className="shape-handle" style={{ left: x * scale, top: y * scale }}
          title={sh.kind === 'line' && i > 0 && i < sh.v.length - 1 ? $t("Doppio tocco per togliere la curva qui") : undefined}
          onDoubleClick={() => { if (sh.kind === 'line' && i > 0 && i < sh.v.length - 1) { const n = { ...sh, v: sh.v.filter((_, j) => j !== i) }; setSh(n); onCommit(withShape(n)); } }}
          onPointerDown={(e) => { e.stopPropagation(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } drag.current = { kind: 'vertex', i }; setDragging(true); }}
          onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      ))}
      {/* Lines and arrows bend: drag a "+" between two points to add a bend point there (as many as you like). */}
      {sh.kind === 'line' && !turn && sh.v.slice(0, -1).map((p, i) => {
        const q = sh.v[i + 1], m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        return (
          <span key={'m' + i} className="shape-handle bend" style={{ left: m[0] * scale, top: m[1] * scale }} title={$t("Trascina per curvare")}
            onPointerDown={(e) => { e.stopPropagation(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const n = { ...sh, v: [...sh.v.slice(0, i + 1), m, ...sh.v.slice(i + 1)] }; setSh(n); drag.current = { kind: 'vertex', i: i + 1 }; setDragging(true); }}
            onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>+</span>
        );
      })}
      <span className="shape-handle rotate" style={{ left: rotPos[0] * scale, top: rotPos[1] * scale }} title={$t("Ruota")}
        onPointerDown={(e) => { e.stopPropagation(); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const p = pageXY(e); drag.current = { kind: 'rotate', base: sh, c: center, a0: Math.atan2(p[1] - center[1], p[0] - center[0]) }; setDragging(true); }}
        onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}><RotateCw size={12} /></span>
      {turn && <span className={turn.aligned ? 'shape-label turn ok' : 'shape-label turn'} style={{ left: rotPos[0] * scale, top: rotPos[1] * scale - 26 }}>{turn.aligned ? $t("Allineata · {0}°", [turn.deg.toFixed(0)]) : `${turn.deg.toFixed(0)}°`}</span>}
      {angles && closed && !turn && handles.map((p, i) => (
        <button key={'a' + i} className="shape-label" style={{ left: p[0] * scale, top: p[1] * scale - 26 }} disabled={!!sh.lock} onClick={() => void setAngle(i)} title={sh.lock ? '' : $t("Scrivi l’ampiezza esatta")}>{vertexAngle(sh.v, i).toFixed(0)}°</button>
      ))}
      {angles && sh.kind === 'line' && sh.v.length === 2 && !turn && (() => { let d = (shapeOrientation(sh) * 180) / Math.PI % 180; if (d > 90) d -= 180; if (d <= -90) d += 180; return <span className="shape-label" style={{ left: sh.v[1][0] * scale, top: sh.v[1][1] * scale - 26 }}>{Math.abs(d).toFixed(0)}°</span>; })()}
      {measures && !isEllipse && !(sh.kind === 'line' && sh.v.length > 2) && sh.v.slice(0, -1).map((p, i) => {
        const q = sh.v[i + 1];
        return <button key={'l' + i} className="shape-label len" style={{ left: ((p[0] + q[0]) / 2) * scale, top: ((p[1] + q[1]) / 2) * scale }} onClick={() => void setLength(i)} title={$t("Scrivi la lunghezza esatta")}>{label(mm(Math.hypot(q[0] - p[0], q[1] - p[1])))}</button>;
      })}
      {circle && (() => { const e = ell(); return <span className="shape-label turn ok" style={{ left: e.c[0] * scale, top: (e.c[1] - e.ry) * scale - 22 }}>{$t("Cerchio")}</span>; })()}
      {measures && isEllipse && (() => { const e = ell(); return (
        <span className="shape-label len" style={{ left: e.c[0] * scale, top: e.c[1] * scale }}>{label(mm(e.rx * 2))} × {label(mm(e.ry * 2))}</span>
      ); })()}
      <div className={dragging ? 'shape-tools still' : 'shape-tools'} ref={toolsRef} style={{ left: toolsPos?.left ?? mid * scale, top: toolsPos?.top ?? bottom * scale + 22, transform: 'none' }}>
        {/* Two tidy rows: what the figure is, then what is shown while it is changed, with «Fine» always at the end. */}
        {(locks.length > 0 || closed || isEllipse || (sh.kind === 'line' && (sh.arrow || sh.v.length > 2))) && <div className="st-row">
        {locks.length > 0 && (
          <span className="shape-locks" role="group" aria-label={$t("Tipo di figura")}>
            {locks.map((l) => <button key={l.label} className={sh.lock === l.id ? 'on' : ''} aria-pressed={sh.lock === l.id} onClick={() => setLock(l.id)}>{l.label}</button>)}
          </span>
        )}
        {(closed || isEllipse) && (
          <span className="shape-locks" role="group" aria-label={$t("Riempimento")}>
            {([[undefined, $t("Vuota")], [true, $t("Leggera")], ['solid', $t("Piena")]] as const).map(([f, l]) => (
              <button key={l} className={(fill ?? undefined) === (f ?? undefined) || (!fill && !f) ? 'on' : ''} onClick={() => { const v = f as Stroke['fill']; setFill(v); onCommit(withShape(sh, v ?? 'none')); }}>{l}</button>
            ))}
            {fill && <button className={stroke.outline === false ? 'on' : ''} aria-pressed={stroke.outline === false} title={$t("Tieni solo il riempimento, senza la linea intorno")}
              onClick={() => { const st = withShape(sh); if (stroke.outline === false) delete st.outline; else st.outline = false; onCommit(st); }}>{$t("Senza contorno")}</button>}
          </span>
        )}
        {sh.kind === 'line' && sh.arrow && (
          <span className="shape-head">
            <HeadSlider value={sh.headK ?? 1} onChange={(k) => setSh({ ...sh, headK: k })} onDone={() => onCommit(withShape(sh))} />
          </span>
        )}
        {sh.kind === 'line' && sh.v.length > 2 && <button onClick={() => { const n = { ...sh, v: [sh.v[0], sh.v[sh.v.length - 1]] }; setSh(n); onCommit(withShape(n)); }}>{$t("Raddrizza")}</button>}
        </div>}
        <div className="st-row">
        <div className="st-in">
        {closed && (
          <span className="shape-locks" role="group" aria-label={$t("Figura regolare")}>
            <button onClick={() => makeRegular()} title={$t("Tutti i lati e gli angoli uguali ({0} lati)", [handles.length])}>{$t("Regolare")}</button>
            <button disabled={handles.length <= 3} onClick={() => makeRegular(handles.length - 1)} aria-label={$t("Un lato in meno")} title={$t("Figura regolare con un lato in meno")}>−</button>
            <span className="sides-n" aria-live="polite">{$t("{0} lati", [handles.length])}</span>
            <button disabled={handles.length >= 12} onClick={() => makeRegular(handles.length + 1)} aria-label={$t("Un lato in più")} title={$t("Figura regolare con un lato in più")}>+</button>
          </span>
        )}
        <button className={measures ? 'on' : ''} aria-pressed={measures} onClick={() => setMeasures(!measures)} title={$t("Mostra le lunghezze dei lati (toccane una per scriverla esatta)")}>{$t("Lati")}</button>
        {!isEllipse && <button className={angles ? 'on' : ''} aria-pressed={angles} onClick={() => setAngles(!angles)} title={$t("Mostra le ampiezze degli angoli (toccane una per scriverla esatta)")}>{$t("Angoli")}</button>}
        <button className={magnet ? 'on' : ''} aria-pressed={magnet} onClick={() => setMagnet(!magnet)} title={$t("Gli spigoli si agganciano a quelli vicini")}><Magnet size={14} /> {$t("Calamita")}</button>
        <button className={horizon ? 'on' : ''} aria-pressed={horizon} onClick={() => setHorizon(!horizon)} title={$t("Ruotando, un lato qualsiasi si aggancia all’orizzontale o alla verticale della pagina")}><AlignHorizontalSpaceAround size={14} /> {$t("Orizzonte")}</button>
        {closed && <button className={arcs ? 'on' : ''} aria-pressed={arcs} onClick={() => setArcs(!arcs)} title={$t("Archi degli angoli")}><Radius size={14} /> {$t("Archi")}</button>}
        <button onClick={() => { const n = flipShape(sh, 'h'); setSh(n); onCommit(withShape(n)); }} title={$t("Specchia da sinistra a destra")} aria-label={$t("Specchia da sinistra a destra")}><FlipHorizontal2 size={14} /></button>
        <button onClick={() => { const n = flipShape(sh, 'v'); setSh(n); onCommit(withShape(n)); }} title={$t("Specchia dall’alto in basso")} aria-label={$t("Specchia dall’alto in basso")}><FlipVertical2 size={14} /></button>
        </div>
        <button className="done" onClick={onClose}>{$t("Fine")}</button>
        </div>
      </div>
    </div>
  );
}
