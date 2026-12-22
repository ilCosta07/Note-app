import { useEffect, useLayoutEffect, useRef } from 'react';
import { zoomGate } from '../zoom';
import type { InkPage as InkPageT } from '../db';
import {
  currentCase, currentTool, toolOfKind, drawAll, strokeBox, tiltAmount, drawStroke, eraseArea, getTools, hasNativeSPen, isSPenDown, notePenSeen, revealedTapes, strokeHit, strokeLayer,
  toolUnits, type DrawKind, type EraseMode, type Layer, type PenTool, type Stroke, type View,
  onTools,
  shiftStrokes, shiftItems,
  freshGroups,
  getLaser,
} from '../ink';
import { autoInk, paperStyle, type PaperSpec } from '../paper';
import { runSPenAction } from './InkBlock';
import { boxOf, getLassoMode, lassoClosed, rectInLasso, recognize, shapePoints, snapLine, strokeInLasso, type Pt, type Shape } from '../geometry';
import { linkClipboard, setLinkClipboard } from '../links';
import { groupLines, hwAvailable, hwSlow, mathWhy, ocr, pdfText, pdfWords, recognizeLines, recognizeMath, recognizeMathInfo, recognizeStrokes, selRects, selText, strokeBoxes, wordAt, type PdfWord } from '../textrec';
import { getMathSpot, looksLikeMath } from '../mathspot';
import { mathIntent } from '../mathintent';
import { asDot, handArrow, extendDashes, isScribble, makeShape, scribbled, snapDrag, type DashChain } from '../shapes';
import { getShapePref } from '../shapeprefs';
import { Calculator, ClipboardPaste, LineChart, Table2, Undo2, X } from 'lucide-react';
import { getTableSpot, guessTable } from '../tablespot';
import TableEditor from './TableEditor';
import MarkPopover from './MarkPopover';
import { textSelOn, useTextSel } from '../textsel';
import TextMarkBar, { type MarkKind } from './TextMarkBar';
import { getFile } from '../files';
import TextResult from './TextResult';
import Magnifier from './Magnifier';
import { useMag } from '../magnifier';
import { rulerEdge, setRuler, snapToEdge } from '../ruler';
import { uid, type InkBlock as InkBlockT, type LinkTarget, type PageItem } from '../db';
import Items from './Items';
import TextBoxEditor from './TextBox';
import { isTextBox, lastStyle } from '../textbox';
import { deleteKey } from '../shortcuts';
import { clipboard, clipEmpty, getPasteBarOn, setClip, SelectionBox, ShapeEditor } from './Selection';
import { withUndoGroup } from '../undogroup';
import { GraphEditor } from './GraphEditor';
import { useState } from 'react';
import { releasePdfPage, renderPdfRegion } from '../files';
import { ask, choose, notify, toast, toastUndo } from '../dialogs';
import { $t } from '../i18n';
import { alignWriting, getAutoAlign, rewriteNeatly, straightenLine } from '../handtidy';
import { fontWithSigns, hasFont, missingChars, writeParagraphs, writeText } from '../handfont';
import { formatResult, getCalcSure, getLiveCalc, quickCalc } from '../quickcalc';
import { approxCalc, exactCalc, isFractionForm, otherForm, resultText, setResultForm, type Frac } from '../exactcalc';
import { checkWords, getWordCheck, noteTranscripts, wordPrompt } from '../wordcheck';
import { MARK_SIZE } from '../marks';
import { haptic, tip } from '../access';
import { baseCalc } from '../bases';
import { planeFromTable, tablePoints } from '../plane';
import { clipToSheet, getOffClean, OFF_SHEET_WAIT } from '../offsheet';
import { onClock, onRecorder, play, recNow, seekTo } from '../recorder';
import { scrollerOf } from '../scroll';
import { dropInWorker, inkWorkerOn, renderInWorker } from '../inkrender';

interface Props {
  page: InkPageT;
  /** Page size in page units. */
  width: number;
  height: number;
  /** Width of the imported PDF page (without extra space), in page units. */
  bgWidth?: number;
  /** Screen pixels per page unit (includes zoom). */
  scale: number;
  paper: PaperSpec;
  layers: Layer[];
  activeLayer: string;
  /** prev = the strokes before this change, for undo (omitted for changes that should not be undoable). */
  onChange: (p: InkPageT, prev?: Stroke[], lastY?: number) => void;
  onActivate: () => void;
  onUndo: () => void;
  /** Where this page is, for links made from it. */
  linkInfo?: { note: string; page: string; label: string };
}

type Active = {
    id: number; mode: 'draw' | 'erase' | 'laser' | 'lasso' | 'text' | 'shape'; eraserR: number; eraseMode: EraseMode; stroke?: Stroke; strokes: Stroke[]; before: Stroke[];
    trail?: number[][]; poly?: Pt[]; edge?: ReturnType<typeof rulerEdge>; lastMove?: number; lastMoveTs?: number; lastX?: number; lastY?: number; shaped?: boolean; shapeBase?: { shape: Shape; at: [number, number] }; raw?: Stroke; shapedAt?: number; btn?: boolean; hold?: number; holdTick?: number; holdArmed?: number; split?: Map<Stroke, Stroke[]>; t0?: number; dirty?: [number, number, number, number]; eLast?: [number, number];
};

/** Extra area rendered around what is on screen, so short scrolls need no redraw. */
const BUFFER = 200;
/** Pages up to this many device pixels are drawn whole (≈ an A4 page filling a tablet screen, at full sharpness). */
const WHOLE_PAGE_PX = 9e6;
/**
 * 1.9.08: finished pictures (the page from the drawing worker, the blurry copy, the PDF) are shown on canvases
 * that only show pictures ("bitmaprenderer"). A drawing canvas on screen is copied again by the browser at every
 * frame in which anything on the page changes (the scroll cursor, the page number…): with two or three pages on
 * screen that took longer than a frame, which was the lag while scrolling from page to page.
 * localStorage pageBitmaps='0' goes back to the old way.
 */
const BITMAPS = typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function' && typeof ImageBitmapRenderingContext !== 'undefined'
  && (() => { try { return localStorage.getItem('pageBitmaps') !== '0'; } catch { return true; } })();
const showBitmap = (c: HTMLCanvasElement, bmp: ImageBitmap) => {
  if (c.width !== bmp.width || c.height !== bmp.height) { c.width = bmp.width; c.height = bmp.height; }
  (c.getContext('bitmaprenderer') as ImageBitmapRenderingContext).transferFromImageBitmap(bmp);
};
const clearBitmap = (c: HTMLCanvasElement) => { (c.getContext('bitmaprenderer') as ImageBitmapRenderingContext | null)?.transferFromImageBitmap(null); };

/**
 * One handwritten page. Only the part of the page that is on screen (plus a margin) is drawn,
 * at the full screen resolution: writing stays sharp at any zoom and memory stays small.
 */
/** Put a link back to `from` on the page `to` points at (stored straight into that note). */
async function addBackLink(to: LinkTarget, from: LinkTarget, label: string) {
  const { db, openNote, saveNote, normInk } = await import('../db');
  const raw = await db.notes.get(to.note);
  if (!raw) return;
  const note = await openNote(raw).catch(() => null);
  if (!note) return;
  const back: PageItem = { id: uid(), type: 'link', target: from, text: '↩ ' + label, x: (to.x ?? 40) + 8, y: Math.max(0, (to.y ?? 40) - 50), w: 200, h: 40 };
  let done = false;
  const blocks = note.blocks.map((b) => {
    if (b.type !== 'ink' || done) return b;
    const nb = normInk(b as InkBlockT);
    const pages = nb.pages.map((p) => (p.id === to.page ? ((done = true), { ...p, items: [...(p.items ?? []), back] }) : p));
    return done ? { ...nb, pages } : b;
  });
  if (!done) return;
  await saveNote({ ...note, blocks });
  dispatchEvent(new CustomEvent('note-updated', { detail: to.note }));
}

type Region = { x0: number; y0: number; x1: number; y1: number };
const layersKeyOf = (l: Layer[]) => l.map((x) => `${x.id}:${x.visible ? 1 : 0}:${x.opacity}`).join(',');

/**
 * The height of the digits and letters of a written calculation (boxes without the pen's margin): the middle height
 * of the strokes that are neither flat ("−", "=", fraction bars) nor dots, leaving out the much taller ones (∫,
 * brackets, the stem of a root) that made the result too big, and pieces of a letter that are much smaller.
 */
function writingHeight(bs: number[][]): number {
  const all = bs.map((b) => [b[2] - b[0], b[3] - b[1]]);
  const hs = all.filter(([w, h]) => h > Math.max(1, w * 0.35)).map(([, h]) => h).sort((a, b) => a - b);
  if (!hs.length) return Math.max(...all.map(([, h]) => h), 7);
  const med = hs[hs.length >> 1];
  const core = hs.filter((h) => h >= med * 0.6 && h <= med * 1.5);
  return core.length ? core[core.length >> 1] : med;
}

export default function InkPage({ linkInfo, page, width, height, bgWidth, scale, paper, layers, activeLayer, onChange, onActivate, onUndo }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  /** The finished picture from the drawing worker, shown as it is (see showBitmap). */
  const shown = useRef<HTMLCanvasElement>(null);
  const shownOn = useRef(false);
  const pdf = useRef<HTMLCanvasElement>(null);
  const cancelPdf = useRef<() => void>();
  const live = useRef<HTMLCanvasElement>(null);
  /** PDF pages: the highlighter on a canvas of its own, blended with the PDF (multiply) so the text stays sharp
   *  and black under it, as with a real highlighter on paper. On the other pages it is drawn with the ink. */
  const hl = useRef<HTMLCanvasElement>(null);
  const cssW = width * scale;
  const cssH = height * scale;
  const auto = autoInk(paper);
  const linkRef = useRef(linkInfo);
  linkRef.current = linkInfo;
  const props = useRef({ page, scale, layers, activeLayer, width, height, auto, bgWidth });
  props.current = { page, scale, layers, activeLayer, width, height, auto, bgWidth };
  const undoRef = useRef(onUndo); undoRef.current = onUndo;
  /** Something the app changed by itself: say what, with "Torna com'era" (one undo puts it all back). */
  const undoable = (msg: string) => toastUndo(msg, () => undoRef.current());
  useEffect(() => () => cancelPdf.current?.(), []);
  /** Region currently rendered, in CSS px of this page. */
  const region = useRef<Region | null>(null);

  const visible = () => {
    const r = sheet.current!.getBoundingClientRect();
    return {
      x0: Math.max(0, -r.left), y0: Math.max(0, -r.top),
      x1: Math.min(r.width, innerWidth - r.left), y1: Math.min(r.height, innerHeight - r.top),
    };
  };

  /** Size and place both canvases over `reg` and return a context for each, in page units. */
  const place = (c: HTMLCanvasElement, reg: { x0: number; y0: number; x1: number; y1: number }) => {
    const { scale } = props.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1); // sharp enough, and much lighter on memory
    const w = Math.max(1, Math.round((reg.x1 - reg.x0) * dpr)), h = Math.max(1, Math.round((reg.y1 - reg.y0) * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.style.left = `${reg.x0}px`; c.style.top = `${reg.y0}px`;
    c.style.width = `${reg.x1 - reg.x0}px`; c.style.height = `${reg.y1 - reg.y0}px`;
    // Low-latency drawing only for the line being drawn: on the other canvases it could show a half-drawn
    // frame (the page cleared but not yet redrawn), which made the writing blink.
    // A low-latency ("desynchronized") canvas draws straight to the screen, outside the page's normal frames: on
    // the tablet the page canvas showed a black frame when it was redrawn (a result written after "="). Only the
    // canvas of the line being drawn needs it.
    const ctx = c.getContext('2d', c === live.current ? { desynchronized: true } : undefined)!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -reg.x0 * dpr, -reg.y0 * dpr);
    return ctx;
  };
  const view = (): View => {
    const reg = region.current!, s = props.current.scale;
    return { x0: reg.x0 / s, y0: reg.y0 / s, x1: reg.x1 / s, y1: reg.y1 / s };
  };

  /**
   * The PDF page under the writing (imported PDFs), drawn sharp for the same region as the ink.
   * It is drawn on a hidden canvas first and shown only when complete: the old picture stays until then
   * (with the blurry copy of the whole page under it), so pages never flash white while scrolling.
   * While scrolling fast it waits until the page slows down, instead of starting and dropping drawings.
   */
  const bgTimer = useRef(0);
  const renderBg = (now = false) => {
    clearTimeout(bgTimer.current);
    if (now) drawBg(); else bgTimer.current = window.setTimeout(drawBg, 70);
  };
  const drawBg = () => {
    const reg = want(), c = pdf.current, bg = props.current.page.bg;
    cancelPdf.current?.();
    if (!reg || !c || !bg) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round((reg.x1 - reg.x0) * dpr)), h = Math.max(1, Math.round((reg.y1 - reg.y0) * dpr));
    const at = { ...reg };
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    let dead = false;
    const put = () => {
      c.style.left = `${at.x0}px`; c.style.top = `${at.y0}px`;
      c.style.width = `${at.x1 - at.x0}px`; c.style.height = `${at.y1 - at.y0}px`;
      c.style.visibility = '';
    };
    const stop = renderPdfRegion(bg.file, bg.page, off, (props.current.bgWidth ?? props.current.width) * props.current.scale, at.x0, at.y0, dpr, () => {
      if (BITMAPS) {
        // Shown as a finished picture: no copy of the whole PDF page at every frame while scrolling.
        void createImageBitmap(off).then((bmp) => {
          off.width = 0; off.height = 0;
          if (dead || !pdf.current) { bmp.close(); return; }
          showBitmap(c, bmp); put();
        }, () => { off.width = 0; off.height = 0; });
        return;
      }
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const ctx = c.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(off, 0, 0);
      put();
      off.width = 0; off.height = 0;
    });
    cancelPdf.current = () => { dead = true; stop(); off.width = 0; off.height = 0; };
  };
  const renderBuf = useRef<HTMLCanvasElement | null>(null);
  /** The strokes the sharp canvas shows now (to know if it can stand in for them). */
  const baseFor = useRef<Stroke[] | null>(null);
  /** Give back the big canvases' memory at once (the browser would otherwise wait for its next clean-up). */
  const freeCanvases = (all = false) => {
    hideShown();
    for (const c of [base.current, live.current, pdf.current, hl.current, renderBuf.current, ...(all ? [loInk.current, loPdf.current] : [])]) if (c) { if (BITMAPS && (c === pdf.current || c === loInk.current || c === loPdf.current)) clearBitmap(c); c.width = 0; c.height = 0; c.style.width = '0px'; }
    hlDrawn.current = null;
    liveUsed.current = false;
    baseFor.current = null;
    if (pdf.current) pdf.current.style.visibility = 'hidden';
  };
  useEffect(() => () => {
    clearTimeout(bgTimer.current);
    cancelPdf.current?.();
    freeCanvases(true);
    gen.current++; loGen.current++;
    dropInWorker(wkey.current);
    const bg = props.current.page.bg;
    if (bg) releasePdfPage(bg.file, bg.page);
  }, []);

  // ---- the highlighter under the PDF text ----
  const hlDrawn = useRef<{ list: Stroke[]; key: string } | null>(null);
  /** What goes on the ink canvas: on a PDF page everything but the highlighter (that has its own canvas). */
  const inkOf = (strokes: Stroke[]) => (props.current.page.bg && strokes.some((s) => s.tool === 'highlighter') ? strokes.filter((s) => s.tool !== 'highlighter') : strokes);
  const renderHl = (strokes = props.current.page.strokes, reg = region.current) => {
    const c = hl.current;
    if (!c) return;
    const list = reg && props.current.page.bg ? strokes.filter((s) => s.tool === 'highlighter') : [];
    if (!list.length) { if (c.width > 0) { c.width = 0; c.height = 0; c.style.width = '0px'; } hlDrawn.current = null; return; }
    const { scale: sc, auto: au } = props.current;
    const key = `${reg!.x0},${reg!.y0},${reg!.x1},${reg!.y1}|${sc}|${au}|${layersKeyOf(props.current.layers)}`;
    const was = hlDrawn.current;
    // Only redrawn when the highlighter strokes (or the place, zoom, layers) change: the eraser calls this at every move.
    if (was && c.width > 0 && was.key === key && was.list.length === list.length && was.list.every((s, i) => s === list[i])) return;
    drawAll(place(c, reg!), list, au, props.current.layers, { x0: reg!.x0 / sc, y0: reg!.y0 / sc, x1: reg!.x1 / sc, y1: reg!.y1 / sc });
    hlDrawn.current = { list, key };
  };
  // ---- drawing the sharp picture in the drawing worker (inkworker.ts) ----
  // While it is being drawn, the old picture stays (enlarged or shrunk with the page after a zoom, the blurry copy
  // where it does not reach) and the app keeps moving; region.current is still what the ink canvas shows.
  const wkey = useRef('');
  if (!wkey.current) wkey.current = uid();
  /** Drawings asked for: a newer one (or a zoom, or the page leaving the screen) makes the older ones useless. */
  const gen = useRef(0);
  const pend = useRef<{ gen: number; reg: Region; strokes: Stroke[] } | null>(null);
  /** The region the ink canvas will show once what was asked for is drawn. */
  const want = () => pend.current?.reg ?? region.current;
  const prioOf = () => {
    const r = sheet.current?.getBoundingClientRect();
    if (!r) return 9;
    const dy = r.bottom < 0 ? -r.bottom : r.top > innerHeight ? r.top - innerHeight : 0;
    return dy / innerHeight;
  };
  const useWorker = () => inkWorkerOn() && !(play.replay && play.rec);
  const tapesOn = (strokes: Stroke[]) => strokes.filter((s) => s.tool === 'tape' && revealedTapes.has(s));
  /** The drawing asked for is needed now (a pen touches the page): drawn here at once. */
  const finishPending = () => {
    const p = pend.current;
    if (!p) return;
    gen.current++; pend.current = null;
    region.current = p.reg;
    renderHere(moving.current?.under ?? props.current.page.strokes);
    clearLive(); clipLo();
  };
  const render = (all = props.current.page.strokes, target?: Region) => {
    // While something is dragged the page is drawn without it (it is on the drawing canvas).
    if (moving.current && all === props.current.page.strokes) all = moving.current.under;
    const reg = target ?? want();
    if (!reg || !base.current) return;
    const g = ++gen.current;
    pend.current = null;
    // PDF pages: the highlighter is drawn here at once on its own canvas (a few strokes), the rest in the worker.
    const strokes = inkOf(all);
    if (!strokes.length || !useWorker()) { region.current = reg; renderHere(all); return; }
    renderHl(all, reg);
    const dpr = Math.min(2, window.devicePixelRatio || 1), sc = props.current.scale;
    const w = Math.max(1, Math.round((reg.x1 - reg.x0) * dpr)), h = Math.max(1, Math.round((reg.y1 - reg.y0) * dpr));
    pend.current = { gen: g, reg, strokes: all };
    void renderInWorker(wkey.current, 'ink', strokes, {
      w, h, m: [dpr * sc, 0, 0, dpr * sc, -reg.x0 * dpr, -reg.y0 * dpr], auto: props.current.auto, layers: props.current.layers,
      view: { x0: reg.x0 / sc, y0: reg.y0 / sc, x1: reg.x1 / sc, y1: reg.y1 / sc }, tapes: tapesOn(strokes), prio: prioOf(),
    }).then((bmp) => {
      if (gen.current !== g || !base.current) { bmp?.close(); return; }
      pend.current = null;
      if (active.current) {
        // A pen went down meanwhile (finishPending already drew it): nothing to do. Otherwise try again after.
        bmp?.close();
        const again = () => { if (gen.current === g) { if (active.current) setTimeout(again, 150); else render(); } };
        setTimeout(again, 150);
        return;
      }
      region.current = reg;
      if (!bmp) { renderHere(all); clearLive(); clipLo(); return; } // the worker could not draw it
      const c = base.current;
      const s = shown.current;
      if (BITMAPS && s) {
        // 1.9.08: the picture is shown as it is, on a canvas that only shows pictures. A drawing canvas that
        // shows the page was copied again at every frame while scrolling (about 6 ms for each page on screen,
        // most of the lag between the pages), and handing the picture over costs nothing, where copying it
        // onto the canvas was the slowest step of every page that scrolls in.
        s.style.left = `${reg.x0}px`; s.style.top = `${reg.y0}px`;
        s.style.width = `${reg.x1 - reg.x0}px`; s.style.height = `${reg.y1 - reg.y0}px`;
        if (c.width > 0) { c.width = 0; c.height = 0; c.style.width = '0px'; }
        showBitmap(s, bmp);
        shownOn.current = true;
      } else {
        if (c.width !== bmp.width || c.height !== bmp.height) { c.width = bmp.width; c.height = bmp.height; }
        c.style.left = `${reg.x0}px`; c.style.top = `${reg.y0}px`;
        c.style.width = `${reg.x1 - reg.x0}px`; c.style.height = `${reg.y1 - reg.y0}px`;
        // 1.9.07: not low-latency (see place): a desynchronized page canvas was copied again at every frame while scrolling.
        const out = c.getContext('2d')!;
        out.setTransform(1, 0, 0, 1, 0, 0);
        out.globalCompositeOperation = 'copy';
        out.drawImage(bmp, 0, 0);
        out.globalCompositeOperation = 'source-over';
        bmp.close();
      }
      baseFor.current = all;
      clearLive(); clipLo();
      // Written (or changed) while it was being drawn: only the new lines are added, or it is asked for again.
      const now = props.current.page.strokes;
      if (now !== all && !moving.current) {
        if (appendedTo(all, now)) { drawOnTop(inkOf(now.slice(all.length))); baseFor.current = now; }
        else render(now);
      }
      checkLo();
    });
  };
  /** n is a with strokes added at the end, that can simply be drawn over the picture of a. */
  const appendedTo = (a: Stroke[], n: Stroke[]) => a.length > 0 && n.length > a.length && n[0] === a[0] && n[a.length - 1] === a[a.length - 1] && !(play.replay && play.rec)
    // A new highlighter goes under the writing (as drawAll draws it): drawn on top it would change look at the next full redraw.
    // Same for writing under a piece of tape (tape is drawn on top) or on a layer below another one.
    && !n.slice(a.length).some((s) => s.tool === 'highlighter' || strokeLayer(s) !== topLayer())
    && !a.some((s) => s.tool === 'tape');
  /** What the page shows is moved onto the ink canvas, to draw on it (new lines, a part drawn again). */
  const unfreeze = () => {
    const s = shown.current, c = base.current;
    if (!shownOn.current || !s || !c) return;
    if (c.width !== s.width || c.height !== s.height) { c.width = s.width; c.height = s.height; }
    c.style.left = s.style.left; c.style.top = s.style.top; c.style.width = s.style.width; c.style.height = s.style.height;
    const out = c.getContext('2d')!;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalCompositeOperation = 'copy';
    out.drawImage(s, 0, 0);
    out.globalCompositeOperation = 'source-over';
    hideShown();
  };
  function hideShown() {
    shownOn.current = false;
    const s = shown.current;
    if (s && s.width > 0) { clearBitmap(s); s.width = 0; s.height = 0; s.style.width = '0px'; }
  }
  /** The page has a sharp picture (on the ink canvas, or shown as it came from the worker). */
  const hasSharp = () => shownOn.current || (base.current?.width ?? 0) > 0;
  const drawOnTop = (add: Stroke[]) => {
    unfreeze();
    const reg = region.current, b = base.current;
    if (!reg || !b || b.width <= 0) return;
    const dpr = b.width / (reg.x1 - reg.x0), sc = props.current.scale;
    const ctx = b.getContext('2d')!;
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, -reg.x0 * dpr, -reg.y0 * dpr);
    drawAll(ctx, add, props.current.auto, props.current.layers, view());
  };
  /** Drawn on the main thread (no worker, replaying a recording, or needed this very moment). */
  const renderHere = (all = props.current.page.strokes) => {
    const reg = region.current;
    if (!reg || !base.current) return;
    renderHl(all);
    const strokes = inkOf(all);
    // A page with nothing written on it (most slides) needs no ink canvas at all.
    const fresh = baseFor.current === null;
    baseFor.current = null;
    if (!strokes.length) { hideShown(); if (base.current.width > 0) { base.current.width = 0; base.current.height = 0; base.current.style.width = '0px'; } return; }
    // A page that shows nothing yet (it is scrolling in) is drawn straight on its canvas: there is nothing that
    // could blink, and the copy from the hidden canvas was the slowest step of every page that scrolls in.
    if (fresh && !liveUsed.current) {
      drawAll(place(base.current, reg), strokes, props.current.auto, props.current.layers, view());
      baseFor.current = all;
      hideShown();
      return;
    }
    // Drawn on a hidden canvas first, then copied over in one go: the screen never shows the page cleared
    // but not yet redrawn (with low-latency canvases that showed as writing that blinked).
    const buf = (renderBuf.current ??= document.createElement('canvas'));
    const ctx = place(buf, reg);
    drawAll(ctx, strokes, props.current.auto, props.current.layers, view());
    const c = base.current;
    if (c.width !== buf.width || c.height !== buf.height) { c.width = buf.width; c.height = buf.height; }
    c.style.left = buf.style.left; c.style.top = buf.style.top; c.style.width = buf.style.width; c.style.height = buf.style.height;
    const out = c.getContext('2d')!;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalCompositeOperation = 'copy';
    out.drawImage(buf, 0, 0);
    out.globalCompositeOperation = 'source-over';
    baseFor.current = all;
    hideShown(); // drawn here: the picture from the worker is not shown any more (same task, so no blink)
    // The hidden copy stays only on the page being written on (it is as big as the page).
    if (!liveUsed.current) { buf.width = 0; buf.height = 0; }
  };

  // The canvas for the line being drawn is as big as the screen: it is made only on the page you write on
  // (first touch), not on every page that scrolls by.
  const liveUsed = useRef(false);
  // A fresh drawing canvas after the tool changes, a recording starts or stops, a panel closes or the app comes
  // back: on some Android tablets the low-latency canvas stopped showing the line being drawn after those (the
  // pen or the lasso became invisible while drawing, and the line appeared only when the pen was lifted).
  const [liveKey, setLiveKey] = useState(0);
  useEffect(() => {
    let lastTool = getTools().toolId;
    const renew = () => { if (liveUsed.current && !active.current) setLiveKey((k) => k + 1); };
    const offT = onTools(() => { const id = getTools().toolId; if (id !== lastTool) { lastTool = id; renew(); } });
    const offR = onRecorder(renew);
    const offC = onClock(() => { if (!play.playing) renew(); });
    const vis = () => { if (document.visibilityState === 'visible') renew(); };
    document.addEventListener('visibilitychange', vis);
    addEventListener('sheet-closed', renew);
    return () => { offT(); offR(); offC(); document.removeEventListener('visibilitychange', vis); removeEventListener('sheet-closed', renew); };
  }, []);
  const clearLive = () => { if (region.current && live.current && liveUsed.current) { place(live.current, region.current); if (moving.current) drawMoving(); } };

  // ---- a shape, a selection or a graph being dragged ----
  // 1.9.06: at every move the whole page was sent to the drawing worker, and each new move threw away the picture
  // that was not back yet: on a full page the shape stood still until the pen lifted. Now the page under it is
  // drawn once without what moves (only the part where it was), and at every move only what moves is drawn again,
  // on the drawing canvas above the page. When the change is saved the page is drawn whole, as always.
  const moving = useRef<{ old: Set<Stroke>; under: Stroke[]; now: Stroke[] } | null>(null);
  const drawMoving = () => {
    const m = moving.current, reg = region.current, c = live.current;
    if (!m || !reg || !c) return;
    liveUsed.current = true;
    // A highlighter figure being changed on a PDF stays under the text, as it is once done (it covered the text
    // while its handles were dragged).
    c.style.mixBlendMode = props.current.page.bg && m.now.length && m.now.every((s) => s.tool === 'highlighter') ? 'multiply' : '';
    const ctx = place(c, reg);
    drawAll(ctx, m.now, props.current.auto, props.current.layers, view());
  };
  /** Show `now` in place of `old` (strokes of the page) while they are dragged. */
  const showMoving = (old: Stroke[], now: Stroke[]) => {
    const m = moving.current;
    if (m && m.old.size === old.length && old.every((s) => m.old.has(s))) { m.now = now; drawMoving(); return; }
    const gone = new Set(old);
    const under = props.current.page.strokes.filter((s) => !gone.has(s));
    moving.current = { old: gone, under, now };
    if (pend.current) finishPending();
    // Where the strokes were (with their width): only that part of the page is drawn again, at once.
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of old) { const b = strokeBox(s), pad = s.size * 2 + 4; box[0] = Math.min(box[0], b[0] - pad); box[1] = Math.min(box[1], b[1] - pad); box[2] = Math.max(box[2], b[2] + pad); box[3] = Math.max(box[3], b[3] + pad); }
    if (!(old.length && under.length && renderPart(under, box))) render(under);
    drawMoving();
  };
  /** The drag is over: the page as it is now (with the change, once saved) is drawn whole. */
  const endMoving = (redraw = true) => {
    if (!moving.current) return;
    moving.current = null;
    if (!redraw) return;
    render();
    if (!pend.current) clearLive(); // drawn here at once; from the worker the drawing canvas is cleared when it arrives
  };
  // The drawing canvas and the hidden copy are as big as the screen (about 30 MB each on a tablet): after 20 s
  // without writing on this page they are given back, and made again at the next line (a fresh canvas, which is
  // also what keeps the low-latency drawing working on Android).
  const liveIdle = useRef(0);
  const freeLiveLater = () => {
    clearTimeout(liveIdle.current);
    liveIdle.current = window.setTimeout(() => {
      if (!liveUsed.current) return;
      if (active.current) { freeLiveLater(); return; }
      liveUsed.current = false;
      for (const c of [live.current, renderBuf.current]) if (c) { c.width = 0; c.height = 0; }
      setLiveKey((k) => k + 1);
    }, 20_000);
  };
  useEffect(() => () => clearTimeout(liveIdle.current), []);

  // ---- low-resolution copy of the whole page, under the sharp region ----
  // Shown where the sharp drawing does not reach (while zooming out or scrolling fast), so the
  // writing never disappears: it is just a little blurry for a moment.
  const loWrap = useRef<HTMLDivElement>(null);
  const loInk = useRef<HTMLCanvasElement>(null);
  const loPdf = useRef<HTMLCanvasElement>(null);
  const loGen = useRef(0);
  const lo = useRef({ dirty: true, has: false, timer: 0, cancel: undefined as undefined | (() => void) });
  const renderLo = () => {
    const c = loInk.current;
    if (!c) return;
    const { width, height, page, auto, layers, bgWidth } = props.current;
    const k = Math.min(1.25, Math.sqrt(2.4e6 / (width * height)));
    const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k));
    // 1.9.08: drawn aside and shown as a finished picture (see showBitmap), not on a canvas copied at every frame.
    const scratch = BITMAPS ? new OffscreenCanvas(w, h) : null;
    const ctx = (scratch ? scratch.getContext('2d') : c.getContext('2d'))! as CanvasRenderingContext2D;
    const done = () => { if (scratch) showBitmap(c, scratch.transferToImageBitmap()); };
    const b = shownOn.current ? shown.current : base.current, reg = region.current, sc = props.current.scale;
    loGen.current++;
    if (b && b.width > 0 && baseFor.current === page.strokes && !(play.replay && play.rec) && reg && reg.x0 <= 0 && reg.y0 <= 0 && reg.x1 >= width * sc - 1 && reg.y1 >= height * sc - 1) {
      // The whole page is already drawn sharp: the blurry copy is that picture made smaller (one copy instead of
      // drawing every stroke again, which doubled the work for each page that scrolls in).
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const dpr = b.width / (reg.x1 - reg.x0);
      const hc = hl.current; // PDF pages: the highlighter is on its own canvas, under the ink
      if (hc && hc.width > 0 && page.bg) ctx.drawImage(hc, -reg.x0 * dpr, -reg.y0 * dpr, width * sc * dpr, height * sc * dpr, 0, 0, w, h);
      ctx.drawImage(b, -reg.x0 * dpr, -reg.y0 * dpr, width * sc * dpr, height * sc * dpr, 0, 0, w, h);
      done();
    } else if (page.strokes.length && useWorker()) {
      // Drawn in the worker: the old copy stays until the new one is ready.
      const g = loGen.current, strokes = page.strokes;
      void renderInWorker(wkey.current, 'lo', strokes, { w, h, m: [k, 0, 0, k, 0, 0], auto, layers, tapes: tapesOn(strokes), prio: prioOf() + 0.5 }).then((bmp) => {
        if (loGen.current !== g || !loInk.current) { bmp?.close(); return; }
        const lc = loInk.current;
        if (!bmp) {
          const o = BITMAPS ? new OffscreenCanvas(w, h) : null;
          if (!o) { lc.width = w; lc.height = h; }
          const x = (o ? o.getContext('2d') : lc.getContext('2d'))! as CanvasRenderingContext2D;
          x.setTransform(k, 0, 0, k, 0, 0); drawAll(x, strokes, auto, layers, { x0: 0, y0: 0, x1: width, y1: height });
          if (o) showBitmap(lc, o.transferToImageBitmap());
          return;
        }
        if (BITMAPS) { showBitmap(lc, bmp); return; }
        if (lc.width !== w || lc.height !== h) { lc.width = w; lc.height = h; }
        const x = lc.getContext('2d')!;
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.globalCompositeOperation = 'copy'; x.drawImage(bmp, 0, 0); x.globalCompositeOperation = 'source-over';
        bmp.close();
      });
    } else {
      if (!scratch) { c.width = w; c.height = h; }
      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawAll(ctx, page.strokes, auto, layers, { x0: 0, y0: 0, x1: width, y1: height });
      done();
    }
    const pc = loPdf.current;
    if (pc && page.bg) {
      lo.current.cancel?.();
      pc.style.width = `${((bgWidth ?? width) / width) * 100}%`;
      if (BITMAPS) {
        const off = document.createElement('canvas'), g = loGen.current;
        off.width = Math.round((bgWidth ?? width) * k); off.height = h;
        let dead = false;
        const stop = renderPdfRegion(page.bg.file, page.bg.page, off, (bgWidth ?? width) * k, 0, 0, 1, () => {
          void createImageBitmap(off).then((bmp) => { off.width = 0; off.height = 0; if (dead || loGen.current !== g || !loPdf.current) bmp.close(); else showBitmap(loPdf.current, bmp); }, () => {});
        });
        lo.current.cancel = () => { dead = true; stop(); };
      } else {
        pc.width = Math.round((bgWidth ?? width) * k); pc.height = h;
        lo.current.cancel = renderPdfRegion(page.bg.file, page.bg.page, pc, (bgWidth ?? width) * k, 0, 0, 1);
      }
    }
    lo.current.dirty = false; lo.current.has = true;
  };
  const freeLo = () => {
    lo.current.cancel?.();
    loGen.current++;
    for (const c of [loInk.current, loPdf.current]) if (c) { if (BITMAPS) clearBitmap(c); c.width = 1; c.height = 1; }
    lo.current.has = false; lo.current.dirty = true;
  };
  /** Keep the copy only for pages near the screen (memory), and redraw it shortly after changes. */
  const checkLo = () => {
    if (!sheet.current) return;
    const r = sheet.current.getBoundingClientRect();
    const near = r.bottom > -1.5 * innerHeight && r.top < 2.5 * innerHeight && r.right > -innerWidth && r.left < 2 * innerWidth;
    if (!near) { if (lo.current.has) freeLo(); return; }
    if (lo.current.dirty && !lo.current.timer) lo.current.timer = window.setTimeout(() => { lo.current.timer = 0; if (!active.current) renderLo(); else lo.current.dirty = true; }, lo.current.has ? 500 : 60);
  };
  const loStrokes = useRef(page.strokes);
  useEffect(() => {
    lo.current.dirty = true;
    // Something was erased or moved away: the blurry copy is redrawn at once, or scrolling right after would show
    // the old writing for a moment where the sharp drawing does not reach yet.
    const now = new Set(page.strokes), removed = loStrokes.current.some((s) => !now.has(s));
    loStrokes.current = page.strokes;
    if (removed && lo.current.has && !active.current) { clearTimeout(lo.current.timer); lo.current.timer = 0; renderLo(); clipLo(); return; }
    checkLo();
  }, [page.strokes, layersKeyOf(layers), auto, page.bg?.file]);
  useEffect(() => () => { clearTimeout(lo.current.timer); lo.current.cancel?.(); }, []);
  /** The copy is hidden where the sharp drawing is (no doubled, darker lines). */
  const clipLo = () => {
    // Only the blurry ink is hidden (it would double the lines); the blurry PDF stays under the sharp one,
    // which is opaque, so it shows wherever the sharp picture is not ready yet.
    const w = loInk.current, reg = region.current;
    if (!w) return;
    const W = props.current.width * props.current.scale, H = props.current.height * props.current.scale;
    w.style.clipPath = reg ? `path(evenodd, 'M0 0H${W}V${H}H0Z M${reg.x0} ${reg.y0}V${reg.y1}H${reg.x1}V${reg.y0}Z')` : '';
  };

  /** Re-render if what is on screen is no longer covered by the rendered region. */
  const update = (force = false) => {
    checkLo();
    if (!sheet.current || active.current || zoomGate.busy) return;
    const v = visible();
    const sr0 = sheet.current.getBoundingClientRect();
    const dpr0 = Math.min(2, window.devicePixelRatio || 1);
    const wholeOk = sr0.width * sr0.height * dpr0 * dpr0 <= WHOLE_PAGE_PX;
    // A page drawn whole is prepared a little before it scrolls in (half a screen), so it never pops in;
    // it is let go once it is a screen away.
    const empty = wholeOk
      ? (region.current
        ? sr0.bottom < -innerHeight || sr0.top > 2 * innerHeight || sr0.right < -innerWidth || sr0.left > 2 * innerWidth
        : sr0.bottom < -0.5 * innerHeight || sr0.top > 1.5 * innerHeight || sr0.right < 0 || sr0.left > innerWidth)
      : v.x1 <= v.x0 || v.y1 <= v.y0;
    const reg = want();
    if (empty) {
      if (reg) {
        gen.current++; pend.current = null;
        region.current = null;
        clearTimeout(bgTimer.current); cancelPdf.current?.();
        freeCanvases();
        clipLo();
        const bg = props.current.page.bg;
        if (bg) releasePdfPage(bg.file, bg.page);
      }
      return;
    }
    // Whole page at once when it is not too big (the usual case at "fit to width"): drawn once, then scrolling
    // only moves it — no redrawing every few centimetres, which was what made pages and PDFs stutter.
    const sr = sr0;
    if (wholeOk) {
      if (!force && reg && reg.x0 === 0 && reg.y0 === 0 && reg.x1 === sr.width && reg.y1 === sr.height) return;
      render(undefined, { x0: 0, y0: 0, x1: sr.width, y1: sr.height });
      renderBg(!reg);
      clearLive();
      clipLo();
      return;
    }
    if (!force && reg && v.x0 >= reg.x0 && v.y0 >= reg.y0 && v.x1 <= reg.x1 && v.y1 <= reg.y1) return;
    // Always the size of the screen plus a margin, even where the page ends: the canvases keep their size
    // (only their position changes), so they are redrawn but never re-created — re-creating them at every
    // zoom or scroll near the edge of the page was slow (they are tens of megabytes each).
    const r = sheet.current.getBoundingClientRect();
    const sx0 = Math.floor(-r.left - BUFFER), sy0 = Math.floor(-r.top - BUFFER);
    render(undefined, { x0: sx0, y0: sy0, x1: sx0 + innerWidth + 2 * BUFFER, y1: sy0 + innerHeight + 2 * BUFFER });
    renderBg();
    clearLive();
    clipLo();
  };

  const layersKey = JSON.stringify(layers);
  // What the page was last drawn with: when only new strokes were added (the usual case while writing),
  // just those are drawn on top — not the whole page again, and not the PDF under it.
  // After a zoom the sharp pictures still have the old size until they are drawn again (the PDF takes a
  // moment): enlarge or shrink them at once with the page, so a small picture never shows first.
  const lastScale = useRef(scale);
  useLayoutEffect(() => {
    const k = scale / lastScale.current;
    lastScale.current = scale;
    if (!(k > 0) || k === 1) return;
    for (const c of [pdf.current, hl.current, base.current, shown.current, live.current]) {
      if (!c || !c.style.width) continue;
      const px = (v: string) => parseFloat(v) || 0;
      c.style.left = `${px(c.style.left) * k}px`; c.style.top = `${px(c.style.top) * k}px`;
      c.style.width = `${px(c.style.width) * k}px`; c.style.height = `${px(c.style.height) * k}px`;
    }
    if (region.current) { const r = region.current; region.current = { x0: r.x0 * k, y0: r.y0 * k, x1: r.x1 * k, y1: r.y1 * k }; }
    // A drawing asked for at the old zoom is of no use now (the page is asked for again at the new one).
    if (pend.current) { gen.current++; pend.current = null; }
  }, [scale]);
  // What was left outside the sheet for a while is removed (Settings → Penna e scrittura; "Torna com'era").
  const offTimer = useRef(0);
  // True while the lasso frame is open: what is selected is not trimmed under the hand.
  const selOpen = useRef(false);
  useEffect(() => {
    clearTimeout(offTimer.current);
    if (page.height !== undefined || !getOffClean()) return; // the infinite page grows instead
    const check = () => {
      if (active.current || selOpen.current) { offTimer.current = window.setTimeout(check, 5000); return; }
      const { page: pg, width: W, height: H } = props.current;
      const c = clipToSheet(pg.strokes, pg.items ?? [], W, H);
      if (!c) return;
      onChange({ ...pg, strokes: c.strokes, items: c.items }, pg.strokes);
      undoable($t("Tolto ciò che era rimasto fuori dal foglio"));
    };
    offTimer.current = window.setTimeout(check, OFF_SHEET_WAIT);
    return () => clearTimeout(offTimer.current);
  }, [page.strokes, page.items, width, height]);
  const drawn = useRef<{ strokes: Stroke[]; key: string } | null>(null);
  useLayoutEffect(() => {
    const key = `${width}|${height}|${scale}|${auto}|${layersKey}`;
    const prev = drawn.current;
    if (moving.current) {
      // A dragged shape or selection was saved (or undone): the page is drawn whole again.
      drawn.current = { strokes: page.strokes, key };
      if (prev && prev.key === key) { endMoving(); return; }
      endMoving(false);
    }
    drawn.current = { strokes: page.strokes, key };
    const reg = region.current, b = base.current;
    if (prev && prev.key === key && reg && b && !active.current && !zoomGate.busy) {
      const a = prev.strokes, n = page.strokes;
      if (appendedTo(a, n) && hasSharp()) { drawOnTop(inkOf(n.slice(a.length))); if (baseFor.current === a) baseFor.current = n; }
      else render();
      return;
    }
    update(true);
  }, [page.strokes, width, height, scale, auto, layersKey]);
  function topLayer() { const ls = props.current.layers; return ls.length ? ls[ls.length - 1].id : 'base'; }
  // Playing a recording: redraw only when what is "already written" changes, and follow the writing.
  useEffect(() => {
    let last = '';
    let followed: Stroke | null = null;
    return onClock(() => {
      const strokes = props.current.page.strokes;
      if (!strokes.some((s) => s.rec)) { if (last) { last = ''; render(); } return; }
      let n = 0, cur: Stroke | null = null;
      for (const s of strokes) if (s.rec === play.rec && (s.t ?? 0) <= play.t) { n++; if (!cur || (s.t ?? 0) > (cur.t ?? 0)) cur = s; }
      const key = play.replay && play.rec ? `${play.rec}:${n}` : '';
      if (key !== last) { last = key; render(); }
      // Follow: what is being written now stays in view.
      if (play.follow && play.playing && cur && cur !== followed && sheet.current) {
        followed = cur;
        const b = strokeBox(cur), sc = props.current.scale, r = sheet.current.getBoundingClientRect();
        const y = r.top + ((b[1] + b[3]) / 2) * sc;
        if (y < 80 || y > innerHeight - 80) dispatchEvent(new CustomEvent('rec-follow', { detail: { dy: y - innerHeight / 2 } }));
      }
    });
  }, []);
  useEffect(() => {
    let raf = 0;
    // The page moved: where it is on screen is read again at the next point of a line.
    const onScroll = () => { rectCache.current = null; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => update()); };
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('resize', onScroll);
    const relayout = () => update(true);
    addEventListener('ink-relayout', relayout);
    return () => { removeEventListener('scroll', onScroll, { capture: true }); removeEventListener('resize', onScroll); removeEventListener('ink-relayout', relayout); cancelAnimationFrame(raf); };
  }, []);

  // ---- input ----
  const active = useRef<Active | null>(null);
  // Lasso selection / shape being edited on this page.
  // Selected words of the PDF page (Seleziona testo): a..b are word indexes, done = the finger lifted.
  const [tsel, setTsel] = useState<{ words: PdfWord[]; a: number; b: number; done: boolean } | null>(null);
  const textSel = useTextSel();
  useEffect(() => { if (!textSel) setTsel(null); }, [textSel]);
  const startTextSel = async (e: React.PointerEvent<HTMLDivElement>) => {
    const pg = props.current.page;
    if (!pg.bg) return;
    try { sheet.current!.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone (quick tap): keep the stroke anyway */ }
    const { x, y } = toPage(e);
    active.current = { id: e.pointerId, mode: 'text', eraserR: 0, eraseMode: 'area', strokes: pg.strokes, before: pg.strokes };
    setSel(null);
    const words = await pdfWords(pg.bg.file, pg.bg.page, props.current.bgWidth ?? props.current.width);
    if (!words.length) { active.current = null; setTsel(null); toast($t("Questa pagina non ha testo selezionabile (è una scansione o un’immagine)")); return; }
    const i = wordAt(words, x, y);
    if (i < 0) { setTsel(null); if (active.current?.mode === 'text') active.current = null; return; }
    setTsel({ words, a: i, b: i, done: !active.current });
  };
  const applyMark = (kind: MarkKind, color: string) => {
    if (!tsel) return;
    const pg = props.current.page;
    const rects = selRects(tsel.words, tsel.a, tsel.b);
    const layer = props.current.activeLayer !== 'base' ? { layer: props.current.activeLayer } : {};
    const add: Stroke[] = rects.map((r) => {
      const h = r.y1 - r.y0;
      if (kind === 'highlight') return { tool: 'highlighter', color, size: h * 1.02, pressure: false, pts: [r.x0, (r.y0 + r.y1) / 2, 0.5, r.x1, (r.y0 + r.y1) / 2, 0.5], ...layer };
      const y = kind === 'underline' ? r.y1 - h * 0.06 : r.y0 + h * 0.52;
      return { tool: 'pen', color, size: Math.max(1, h * 0.075), pressure: false, pts: [r.x0, y, 0.5, r.x1, y, 0.5], ...layer };
    });
    onChange({ ...pg, strokes: [...pg.strokes, ...add] }, pg.strokes);
    setTsel(null);
  };
  const [sel, setSel] = useState<{ strokes: Stroke[]; items: PageItem[]; area?: { x0: number; y0: number; x1: number; y1: number } } | null>(null);
  // 1.9.08: tapping an empty spot with the lasso after Copia: «Incolla qui» right there.
  const [pasteSpot, setPasteSpot] = useState<{ x: number; y: number } | null>(null);
  selOpen.current = !!sel;
  // Annulla/Ripeti (or anything else) changed the page under the selection: the frame would point at writing
  // that is no longer there, so it closes.
  useEffect(() => {
    if (!sel) return;
    const on = new Set(page.strokes), ids = new Set((page.items ?? []).map((i) => i.id));
    if (sel.strokes.some((x) => !on.has(x)) || sel.items.some((i) => !ids.has(i.id))) setSel(null);
  }, [page.strokes, page.items]);
  const [preview, setPreview] = useState<{ strokes: Stroke[]; items: PageItem[] } | null>(null);
  const [shapeEdit, setShapeEdit] = useState<Stroke | null>(null);
  // A graph of the Shapes tool open for changes (one of its strokes).
  const [graphEdit, setGraphEdit] = useState<Stroke | null>(null);
  // Canc on the PC with a shape or a graph open for changes: it is taken off the page (Annulla brings it back).
  useEffect(() => {
    if (!shapeEdit && !graphEdit) return;
    const f = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !deleteKey(e)) return;
      e.preventDefault();
      const pg = props.current.page, gone = new Set(graphEdit ? graphMembers(graphEdit) : [shapeEdit!]);
      setShapeEdit(null); setGraphEdit(null);
      endMoving();
      onChange({ ...pg, strokes: pg.strokes.filter((s) => !gone.has(s)) }, pg.strokes);
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  });
  useEffect(() => { if (graphEdit && !page.strokes.includes(graphEdit)) setGraphEdit(null); }, [page.strokes]);
  // 1.9.06: after Annulla / Ripeti the shape being changed is another object (the one of before): the handles kept
  // the old one, and every change after that (fill, handles, moving) went nowhere. They follow the shape now, or close.
  const editPrev = useRef(page.strokes);
  useEffect(() => {
    const old = editPrev.current;
    editPrev.current = page.strokes;
    if (!shapeEdit || page.strokes.includes(shapeEdit)) return;
    const i = old.indexOf(shapeEdit), n = i >= 0 && old.length === page.strokes.length ? page.strokes[i] : undefined;
    setShapeEdit(n && n.shape && n.shape.kind === shapeEdit.shape?.kind ? n : null);
  }, [page.strokes]);
  // 1.9.06: a shape or selection low on the screen had its handles under the pen case, which took the touch: it could
  // not be made bigger from there. While handles are under it, the case fades and lets the touch through.
  const yielded = useRef(false);
  useLayoutEffect(() => {
    const open = !!(sel || shapeEdit || graphEdit);
    if (!open && !yielded.current) return;
    const pc = document.querySelector('.pencase') as HTMLElement | null;
    if (!pc) return;
    let under = false;
    if (open) {
      const r = pc.getBoundingClientRect();
      for (const h of document.querySelectorAll('.shape-handle, .sel-handle')) {
        const q = h.getBoundingClientRect();
        if (q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom) { under = true; break; }
      }
    }
    yielded.current = under;
    pc.classList.toggle('under-handle', under);
    // Only when a selection, a shape or a graph opens, changes or closes: not at every frame of a drag (reading
    // where things are on screen would make the page lay itself out again each time).
  }, [sel, shapeEdit, graphEdit]);
  const dashChain = useRef<DashChain>({ strokes: [], merged: null, last: 0 });
  const mag = useMag();
  const [textRes, setTextRes] = useState<{ busy: boolean; text: string } | null>(null);

  /** A picture of part of the page (writing + PDF under it), dark ink on white: what Gemma reads. */
  /** A picture of some writing; the PDF or slide underneath only when asked (a handwritten exercise is read without it). */
  const capture = async (strokes: Stroke[], b: { x0: number; y0: number; x1: number; y1: number }, withBg = true) => {
    const pad = 16, x0 = b.x0 - pad, y0 = b.y0 - pad, w = b.x1 - b.x0 + 2 * pad, h = b.y1 - b.y0 + 2 * pad;
    const k = Math.min(3, 1024 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    const pg = props.current.page;
    if (pg.bg && withBg) {
      const { renderPdfRegionNow } = await import('../files');
      await renderPdfRegionNow(pg.bg.file, pg.bg.page, c, (props.current.bgWidth ?? props.current.width) * k, x0 * k, y0 * k, 1).catch(() => {});
    }
    ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    drawAll(ctx, strokes, '#111111', props.current.layers);
    return c.toDataURL('image/png').split(',')[1];
  };

  // ---- spotting calculations while writing (Android: handwriting is recognised on the device) ----
  // The strokes of the line being written are grouped; when the pen rests, the group is read and,
  // if it looks like math, a small "Solve" button appears beside it. Writing again hides it.
  const burst = useRef<{ strokes: Stroke[]; box: { x0: number; y0: number; x1: number; y1: number } | null; last: number; timer: number }>({ strokes: [], box: null, last: 0, timer: 0 });
  const [spot, setSpot] = useState<{ strokes: Stroke[]; box: { x0: number; y0: number; x1: number; y1: number }; text: string; equals?: boolean } | null>(null);
  const spotTimer = useRef(0);
  // ---- a table written by hand: rows and columns of values → "Trasforma in tabella" ----
  const recentAt = useRef(new WeakMap<Stroke, number>());
  const tableTimer = useRef(0);
  const [tableSpot, setTableSpotState] = useState<{ box: { x0: number; y0: number; x1: number; y1: number }; rows: string[][]; remove: Stroke[] } | null>(null);
  const checkTable = () => {
    clearTimeout(tableTimer.current);
    if (!hwAvailable() || !getTableSpot()) return;
    tableTimer.current = window.setTimeout(async () => {
      if (active.current) return;
      const pg = props.current.page, now = performance.now();
      // What was written in the last two minutes (a table takes a while to fill in).
      const recent = pg.strokes.filter((s) => { const t = recentAt.current.get(s); return t !== undefined && now - t < 600000; });
      const g = guessTable(recent);
      if (!g) return;
      try {
        const rows: string[][] = [];
        for (const r of g.cells) {
          const row: string[] = [];
          for (const c of r) row.push(c.length ? (await recognizeStrokes(c)).replace(/\s+/g, ' ').trim() : '');
          rows.push(row);
        }
        if (active.current || props.current.page.strokes.length !== pg.strokes.length) return; // writing went on
        setSpot(null);
        setTableSpotState({ box: g.box, rows, remove: [...g.cells.flat(2), ...g.lines] });
      } catch { /* recognition unavailable */ }
    }, 2500);
  };
  useEffect(() => () => clearTimeout(tableTimer.current), []);
  const [tableEdit, setTableEdit] = useState<PageItem | null>(null);
  // 1.9.08: the text box being written (its first change is the step for Annulla, the next ones belong to it).
  const [textEdit, setTextEdit] = useState<PageItem | null>(null);
  const textStep = useRef(false);
  const openText = (it: PageItem) => { textStep.current = false; setSel(null); setTextEdit(it); };
  const saveText = (id: string, it: PageItem | null) => {
    const pg = props.current.page, items = pg.items ?? [], had = items.some((x) => x.id === id);
    if (!it && !had) return;
    const ni = !it ? items.filter((x) => x.id !== id) : had ? items.map((x) => (x.id === id ? it : x)) : [...items, it];
    onChange({ ...pg, items: ni.length ? ni : undefined }, textStep.current ? undefined : pg.strokes);
    textStep.current = true;
  };
  // ---- words written in a hurry: suggestions as marks next to them ----
  const wordCheck = async (strokes: Stroke[], quiet = false) => {
    if (!hwAvailable()) return 0;
    let ask: ((sentence: string, options: string[]) => Promise<string>) | undefined;
    try {
      const g = await import('../gemma');
      if (await g.gemmaReady()) ask = (sentence, options) => g.askGemma({ system: 'Sei un correttore di appunti scritti a mano. Rispondi con una sola parola.', prompt: wordPrompt(sentence, options), maxTokens: 12, temperature: 0 });
    } catch { /* no AI */ }
    // Test builds: a fake AI.
    const fake = import.meta.env.MODE === 'test' ? (globalThis as { __wordAsk?: typeof ask }).__wordAsk : undefined;
    if (fake) ask = fake;
    const found = await checkWords(strokes.filter((s) => !s.shape), noteTranscripts(), ask);
    const pg = props.current.page;
    // One mark per word (a word already marked is not marked again).
    const have = new Set((pg.items ?? []).filter((i) => i.word).map((i) => i.word!.box.join(',')));
    const items: PageItem[] = found.filter((f) => !have.has(f.box.join(','))).map((f) => ({
      id: uid(), type: 'mark', mark: 'word', x: f.box[2] + 2, y: f.box[1] - MARK_SIZE * 0.7, w: MARK_SIZE, h: MARK_SIZE,
      text: $t("Forse: {0}", [f.suggested]), word: f,
    }));
    if (items.length) onChange({ ...pg, items: [...(pg.items ?? []), ...items] }, pg.strokes);
    if (!quiet) toast(items.length ? $t("Parole da controllare: {0} (tocca la parola sottolineata)", [items.length]) : $t("Nessuna parola dubbia."));
    return items.length;
  };
  /** The word rewritten correctly in "Il mio carattere", in place of the hasty one. */
  const fixWord = (it: PageItem) => {
    const w = it.word; if (!w) return;
    const pg = props.current.page;
    const [x0, y0, x1, y1] = w.box, pad = 2;
    const inBox = pg.strokes.filter((s) => { const b = strokeBox(s); return b[0] >= x0 - pad && b[1] >= y0 - pad && b[2] <= x1 + pad && b[3] <= y1 + pad; });
    if (!inBox.length) return;
    const pen = inBox.find((s) => !s.shape) ?? inBox[0];
    const { pts: _p, shape: _s, ...penProps } = pen;
    const bs = inBox.map(strokeBox), hs = bs.map((b) => b[3] - b[1]).sort((a, b) => a - b);
    const xh = Math.max(4, hs[hs.length >> 1] * 0.75), base = bs.map((b) => b[3]).sort((a, b) => a - b)[bs.length >> 1];
    const neat = writeText(w.suggested, x0, base, xh, penProps);
    if (!neat) return;
    const gone = new Set(inBox);
    onChange({ ...pg, strokes: [...pg.strokes.filter((s) => !gone.has(s)), ...neat], items: (pg.items ?? []).filter((i) => i.id !== it.id) }, pg.strokes);
    undoable($t("Parola corretta"));
  };
  useEffect(() => {
    const f = () => { void wordCheck(props.current.page.strokes, true); };
    addEventListener('word-check-all', f);
    return () => removeEventListener('word-check-all', f);
  }, []);

  // ---- reminder marks: dragged and opened from the mark itself ----
  const [markOpen, setMarkOpen] = useState<string | null>(null);
  useEffect(() => {
    const mine = (id: string) => (props.current.page.items ?? []).some((i) => i.id === id);
    const move = (e: Event) => {
      const { id, dx, dy } = (e as CustomEvent).detail as { id: string; dx: number; dy: number };
      if (!mine(id)) return;
      const pg = props.current.page;
      onChange({ ...pg, items: (pg.items ?? []).map((i) => (i.id === id ? { ...i, x: i.x + dx, y: i.y + dy } : i)) }, pg.strokes);
    };
    const open = (e: Event) => { const id = (e as CustomEvent).detail as string; if (mine(id)) setMarkOpen(id); };
    addEventListener('mark-move', move); addEventListener('mark-open', open);
    return () => { removeEventListener('mark-move', move); removeEventListener('mark-open', open); };
  }, []);
  const updateMark = (id: string, patch: Partial<PageItem> | null) => {
    const pg = props.current.page;
    onChange({ ...pg, items: patch ? (pg.items ?? []).map((i) => (i.id === id ? { ...i, ...patch } : i)) : (pg.items ?? []).filter((i) => i.id !== id) }, pg.strokes);
  };
  const makeTable = (withGraph = false) => {
    const t = tableSpot;
    if (!t) return;
    setTableSpotState(null);
    const pg = props.current.page, gone = new Set(t.remove);
    const item: PageItem = { id: uid(), type: 'table', x: t.box.x0, y: t.box.y0, w: Math.max(60, t.box.x1 - t.box.x0), h: Math.max(30, t.box.y1 - t.box.y0), rows: t.rows };
    // "Fai il grafico": the table and, beside it (or under it if there is no room), the points on a plane.
    const room = props.current.width - (item.x + item.w + 30) >= 300;
    const plane = withGraph ? planeFromTable(t.rows, uid(), room ? item.x + item.w + 30 : item.x, room ? item.y : item.y + item.h + 20) : null;
    onChange({ ...pg, strokes: pg.strokes.filter((s) => !gone.has(s)), items: [...(pg.items ?? []), item, ...(plane ? [plane] : [])] }, pg.strokes);
    undoable(plane ? $t("Tabella e grafico fatti") : $t("Tabella fatta"));
  };

  // "Raddrizza le righe mentre scrivi": a moment after you stop, the line just written is turned level.
  const alignTimer = useRef(0);
  const autoStraighten = (st: Stroke) => {
    clearTimeout(alignTimer.current);
    if (!getAutoAlign() || st.shape) return;
    alignTimer.current = window.setTimeout(() => {
      if (active.current) return;
      const pg = props.current.page, now = performance.now();
      const b = strokeBox(st), h = Math.max(8, b[3] - b[1]);
      const line = pg.strokes.filter((s) => { const t = recentAt.current.get(s); if (t === undefined || now - t > 30000 || s.shape) return false; const q = strokeBox(s); return q[1] < b[3] + h * 0.8 && q[3] > b[1] - h * 0.8; });
      const fixed = straightenLine(line);
      if (!fixed) return;
      const m = new Map(line.map((s, i) => [s, fixed[i]]));
      fixed.forEach((x) => recentAt.current.set(x, now));
      onChange({ ...pg, strokes: pg.strokes.map((s) => m.get(s) ?? s) }, pg.strokes);
      undoable($t("Riga raddrizzata"));
    }, 2200);
  };
  const wordTimer = useRef(0);
  // Leaving the page (another note, the page rebuilt after an error, scrolled far away) stops what was pending.
  useEffect(() => () => {
    clearTimeout(alignTimer.current); clearTimeout(wordTimer.current);
    const a = active.current;
    if (a?.hold) clearInterval(a.hold);
    cancelAnimationFrame(eraseRaf.current);
  }, []);
  const noteStroke = (st: Stroke) => {
    recentAt.current.set(st, performance.now());
    autoStraighten(st);
    // "Segnala le parole poco chiare": a few seconds after you stop, the line just written is checked.
    clearTimeout(wordTimer.current);
    if (getWordCheck() && hwAvailable()) wordTimer.current = window.setTimeout(() => {
      if (active.current) return;
      const now = performance.now(), b = strokeBox(st), h = Math.max(8, b[3] - b[1]);
      const line = props.current.page.strokes.filter((s) => { const t = recentAt.current.get(s); if (t === undefined || now - t > 60000) return false; const q = strokeBox(s); return q[1] < b[3] + h * 0.8 && q[3] > b[1] - h * 0.8; });
      if (line.length >= 3) void wordCheck(line, true);
    }, hwSlow() ? 5000 : 2500);
    checkTable();
    if (!hwAvailable() || !getMathSpot()) { try { if (localStorage.getItem('mathDebug') === '1') console.log('[math] spento', JSON.stringify({ riconoscitore: hwAvailable(), calcoli: getMathSpot() })); } catch { /* ignore */ } return; }
    const b0 = strokeBox(st), sb = { x0: b0[0], y0: b0[1], x1: b0[2], y1: b0[3] };
    const g = burst.current, now = performance.now();
    // Same exercise: close to it, with distances measured in letter heights (not fixed units). Sideways only a
    // couple of letters (an unrelated word further along the row stays out); up and down a whole letter, so an
    // exponent, the bar of a fraction and its denominator stay together.
    const hs = g.strokes.map((x) => { const q = strokeBox(x); return q[3] - q[1]; }).filter((h) => h > 2).sort((a, b) => a - b);
    const ch = Math.max(8, hs.length ? hs[hs.length >> 1] : b0[3] - b0[1]);
    const dx = Math.max(40, ch * 3), dy = Math.max(8, ch * 1.1);
    const near = g.box && sb.x0 < g.box.x1 + dx && sb.x1 > g.box.x0 - dx && sb.y0 < g.box.y1 + dy && sb.y1 > g.box.y0 - dy;
    if (!g.box || now - g.last > 60000 || !near) { g.strokes = []; g.box = null; }
    g.strokes.push(st); g.last = now;
    g.box = g.box ? { x0: Math.min(g.box.x0, sb.x0), y0: Math.min(g.box.y0, sb.y0), x1: Math.max(g.box.x1, sb.x1), y1: Math.max(g.box.y1, sb.y1) } : sb;
    scheduleSpot();
  };
  /** Only what is still on the page counts: erased strokes leave the line being written. */
  const liveBurst = () => {
    const g = burst.current;
    const on = new Set(props.current.page.strokes);
    g.strokes = g.strokes.filter((x) => on.has(x));
    if (!g.strokes.length) { g.box = null; return g; }
    const bs = g.strokes.map(strokeBox);
    g.box = { x0: Math.min(...bs.map((b) => b[0])), y0: Math.min(...bs.map((b) => b[1])), x1: Math.max(...bs.map((b) => b[2])), y1: Math.max(...bs.map((b) => b[3])) };
    return g;
  };
  /** The last two strokes are an "=" (two short level bars, one above the other): the calculation is finished,
   *  so it is read almost at once instead of after the usual pause. */
  const equalsJustWritten = (st: Stroke[]) => {
    if (st.length < 3) return false;
    const [a, b] = st.slice(-2).map(strokeBox);
    const flat = (q: number[]) => q[2] - q[0] > 4 && q[3] - q[1] < (q[2] - q[0]) * 0.35;
    if (!flat(a) || !flat(b)) return false;
    const wa = a[2] - a[0], wb = b[2] - b[0];
    const overlap = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
    const gap = Math.abs((b[1] + b[3]) / 2 - (a[1] + a[3]) / 2);
    return overlap > Math.min(wa, wb) * 0.5 && gap > 2 && gap < Math.max(wa, wb) * 1.2 && Math.max(wa, wb) < Math.min(wa, wb) * 2.2;
  };
  const scheduleSpot = () => {
    const g = burst.current;
    clearTimeout(g.timer);
    g.timer = window.setTimeout(async () => {
      liveBurst();
      const strokes = [...g.strokes], box = g.box;
      // For the tests on a device: what the live calculation saw ("mathDebug" = 1 in the app's storage).
      const dbg = (() => { try { return localStorage.getItem('mathDebug') === '1'; } catch { return false; } })();
      if (dbg) console.log('[math] tratti', strokes.length, 'occupato', !!active.current);
      if (!box || strokes.length < 3 || strokes.length > 120 || active.current) return;
      try {
        let { text, equals, valid, sure } = await recognizeMathInfo(strokes);
        // f′(x) =, y′ =, F(x) = alone: what f (or y) is was written on the line above. That line is read too.
        if (/^[a-zA-Z]\s*(?:['’′]+|[1l/,]{1,2})\s*(?:\([^)]*\))?$|^[A-Z]\s*\(\s*[a-z]\s*\)$/.test(text.trim())) {
          const above = lineAbove(strokes, box);
          if (above.length) { const t2 = await recognizeMathInfo([...above, ...strokes]); if (mathIntent(t2.text)) { text = t2.text; valid = t2.valid; sure = t2.sure; } }
        }
        if (dbg) console.log('[math] letto', JSON.stringify({ text, equals, valid, sure }));
        if (dbg) { console.log('[math] perché', mathWhy()); console.log('[math] riquadri', strokeBoxes(strokes)); }
        // A reading that is not a calculation (stray letters, signs in a row): nothing is written, not a wrong result.
        if (!valid) return;
        if (burst.current.strokes.length !== strokes.length || active.current) return; // writing went on
        // A reading that leaves out something the strokes show (a minus, a raised digit): no result written by itself,
        // only the suggestion with the reading, to check before asking for the result.
        const auto = sure || !getCalcSure();
        // "Calcoli vivi": one operation between two numbers, ended with "=", gets its result written at once.
        // Number bases written by hand ("1011₂ =", "0x1F =", "13 → bin"): the converted number is written after it.
        const bc = auto && getLiveCalc() ? baseCalc(text + (equals && !/=\s*$/.test(text) ? '=' : '')) : null;
        if (bc && (equals || /→|->/.test(text))) {
          { const w = writeNear(strokes, bc, 'after'); if (w) { burst.current.strokes = []; burst.current.box = null; offerResult(w); return; } }
        }
        const q = quickCalc(text);
        // Numbers only (powers, brackets, fractions, the dot for "times"): worked out exactly and at once, without
        // waiting for the math engine. A result that is not a short decimal stays a simplified fraction.
        const ex = auto && equals && getLiveCalc() ? exactCalc(text) : null;
        if (dbg) console.log('[math] calcolo', JSON.stringify({ esatto: ex ? resultText(ex.value, false) : null, op: !!ex?.op, veloce: q ? formatResult(q.value) : null, vivi: getLiveCalc() }));
        if (ex?.op) {
          const shown = resultText(ex.value, /\//.test(text));
          const w = writeNear(strokes, shown, 'after');
          if (dbg) console.log('[math] scritto', !!w);
          if (w) { burst.current.strokes = []; burst.current.box = null; offerResult(w, ex.value, shown); return; }
        }
        // Logarithms, e and π (log 100, ln 1, e², 2π): worked out at once too, as a decimal when it is not exact.
        const ap = auto && equals && getLiveCalc() && !ex ? approxCalc(text) : null;
        if (ap !== null) {
          const w = writeNear(strokes, formatResult(ap), 'after');
          if (dbg) console.log('[math] decimale', ap, 'scritto', !!w);
          if (w) { burst.current.strokes = []; burst.current.box = null; offerResult(w); return; }
        }
        if (auto && q && equals && getLiveCalc()) {
          { const w = writeNear(strokes, formatResult(q.value), 'after'); if (w) { burst.current.strokes = []; burst.current.box = null; offerResult(w); return; } }
        }
        // Fractions and other two-storey writing are often misread as text: a horizontal bar with writing above
        // and below still counts as math (on tap the picture is read by the AI when the text is not usable).
        if (!looksLikeMath(text) && !q && !fractionLike(strokes)) return;
        setSpot({ strokes, box, text, equals });
        // The math engine starts now, while you decide: "Risultato" / "Passo per passo" answer sooner.
        if (!exactCalc(text)) void import('../cas').then((m) => m.warmCas()).catch(() => {});
        clearTimeout(spotTimer.current);
        spotTimer.current = window.setTimeout(() => setSpot(null), 12000);
      } catch (e) { if (dbg) console.log('[math] errore', String(e)); /* recognition unavailable: nothing to show */ }
    }, hwSlow() ? 2500 : equalsJustWritten(g.strokes) ? 350 : 1500);
  };
  /** The line of writing just above an exercise (where f(x) = … is, over f′(x) =): its strokes, or none. */
  const lineAbove = (ex: Stroke[], box: { x0: number; y0: number; x1: number; y1: number }) => {
    const hs = ex.map((x) => { const q = strokeBox(x); return q[3] - q[1]; }).sort((a, b) => a - b);
    const ch = Math.max(8, hs[hs.length >> 1] ?? 20);
    const mine = new Set(ex);
    const cand = props.current.page.strokes.filter((x) => {
      if (mine.has(x) || x.tool === 'highlighter' || x.tool === 'tape') return false;
      const q = strokeBox(x);
      return q[3] <= box.y0 + ch * 0.3 && q[3] > box.y0 - ch * 4 && q[2] > box.x0 - ch * 2 && q[0] < box.x1 + ch * 25;
    });
    if (!cand.length || cand.length > 80) return [];
    const rows = groupLines(cand);
    return rows[rows.length - 1] ?? [];
  };
  /** Something was erased: pieces left by the eraser stay part of the line; the suggestion is read again. */
  const afterErase = (pieces: Map<Stroke, Stroke[]>) => {
    const g = burst.current;
    for (const [from, to] of pieces) {
      const t = recentAt.current.get(from);
      if (t !== undefined) to.forEach((x) => recentAt.current.set(x, t));
      const i = g.strokes.indexOf(from);
      if (i >= 0) g.strokes.splice(i, 1, ...to);
    }
    setSpot(null);
    if (g.strokes.length && hwAvailable() && getMathSpot()) scheduleSpot();
  };
  useEffect(() => () => { clearTimeout(burst.current.timer); clearTimeout(spotTimer.current); }, []);
  /** A result written in your handwriting beside (after the "=") or under the exercise, with the exercise's pen. */
  /** The x-height of handwriting, from the boxes of its strokes: the usual height of the digits and letters, leaving
   *  out flat signs (+, =, −, bars), dots and small exponents, and the tall ones (∫, brackets, a digit written much
   *  bigger) that made the result too big. The ready-made digits are 1.4 x-heights tall. */
  const writtenXh = (bs: number[][]) => {
    const hs = bs.filter((b) => b[3] - b[1] >= (b[2] - b[0]) * 0.45).map((b) => b[3] - b[1]).sort((a, b) => a - b);
    if (!hs.length) return 6;
    const med = hs[hs.length >> 1];
    const core = hs.filter((h) => h >= med * 0.55 && h <= med * 1.5);
    return Math.max(3, (core[core.length >> 1] ?? med) / 1.42);
  };
  const writeNear = (ex: Stroke[], text: string, place: 'after' | 'below', pageId = props.current.page.id) => {
    const pg = props.current.page;
    if (pg.id !== pageId || !ex.length) return false;
    // strokeBox adds a margin for the pen's width: take it off, the result must match the drawn line itself.
    const bs = ex.map((s) => { const b = strokeBox(s), m = s.size * 1.5 + 1; return [b[0] + m, b[1] + m, b[2] - m, b[3] - m]; });
    // Size from the tall strokes (digits, letters), not from all of them: "+", "=" and "-" are short and made the
    // result much smaller than the numbers it answers. The ready-made digits are 1.4 x-heights tall.
    const xh = writtenXh(bs);
    // On the line of the "=": the result's digits are centred on it (1.4 x-heights tall, so the middle is 0.7 above
    // the baseline). Small raised exponents, brackets and fractions no longer move the result up or down.
    const flat = (b: number[]) => b[2] - b[0] > Math.max(3, (b[3] - b[1]) * 3);
    const byRight = bs.map((b, i) => [b, i] as const).sort((a, b) => b[0][2] - a[0][2]);
    const eq = byRight.length >= 2 && flat(byRight[0][0]) && flat(byRight[1][0]) ? [byRight[0][0], byRight[1][0]] : null;
    const base = place === 'after' && eq ? (eq[0][1] + eq[0][3] + eq[1][1] + eq[1][3]) / 4 + xh * 0.7
      : [...bs.map((b) => b[3])].sort((a, b) => a - b)[Math.floor(bs.length * 0.6)];
    const x0 = Math.min(...bs.map((b) => b[0])), x1 = Math.max(...bs.map((b) => b[2])), y1 = Math.max(...bs.map((b) => b[3]));
    const pen = ex.find((s) => !s.shape) ?? ex[0];
    const { pts: _p, shape: _s, group: _g, ...penProps } = pen;
    const f = fontWithSigns();
    const at = place === 'after' ? { x: x1 + xh * 0.5, y: base } : { x: x0, y: y1 + xh * 2.4 };
    const r = writeParagraphs(text, at.x, at.y, xh, 100000, { ...penProps, pressure: false }, f);
    if (import.meta.env.MODE === 'test') (globalThis as { __written?: string[] }).__written = [...((globalThis as { __written?: string[] }).__written ?? []), text];
    if (import.meta.env.MODE === 'test') (globalThis as { __writtenAt?: unknown }).__writtenAt = { y: at.y, xh, exBottoms: bs.map((b) => Math.round(b[3])) };
    try { if (localStorage.getItem('mathDebug') === '1') console.log('[math] risultato', JSON.stringify({ testo: text, mancano: r.missing })); } catch { /* ignore */ }
    if (!r.strokes.length || r.missing.length) return null;
    onChange({ ...pg, strokes: [...pg.strokes, ...r.strokes] }, pg.strokes);
    return r.strokes;
  };
  // After a result is written: a small chip next to it, for a few seconds and only until you write again, instead of
  // a message at the edge of the screen. It takes the result away ("Torna com'era") and, when there is one, changes
  // it into the other form (1/3 ⇄ 0,3333).
  const [resChip, setResChip] = useState<{ strokes: Stroke[]; value?: Frac; shown?: string; alt?: string } | null>(null);
  const resTimer = useRef(0);
  const offerResult = (written: Stroke[], value?: Frac, shown?: string) => {
    const alt = value && shown ? otherForm(value, shown) ?? undefined : undefined;
    clearTimeout(resTimer.current);
    setResChip({ strokes: written, value, shown, alt });
    resTimer.current = window.setTimeout(() => setResChip(null), alt ? 10000 : 6000);
  };
  const removeResult = () => {
    const rc = resChip;
    setResChip(null);
    if (!rc) return;
    const pg = props.current.page, gone = new Set(rc.strokes);
    if (!rc.strokes.some((x) => pg.strokes.includes(x))) return;
    onChange({ ...pg, strokes: pg.strokes.filter((x) => !gone.has(x)) }, pg.strokes);
  };
  const swapResult = () => {
    const rc = resChip;
    if (!rc?.alt || !rc.value) return;
    setResChip(null);
    const pg = props.current.page;
    const gone = new Set(rc.strokes);
    if (!rc.strokes.every((x) => pg.strokes.includes(x))) return;
    // The new text starts where the old one started, on the same line, at the same size, with the same pen.
    // (Box without the pen-width margin; the ready-made digits are 1.4 x-heights tall.)
    const bs = rc.strokes.map((s) => { const b = strokeBox(s), m = s.size * 1.5 + 1; return [b[0] + m, b[1] + m, b[2] - m, b[3] - m]; });
    const x0 = Math.min(...bs.map((b) => b[0]));
    const xh = Math.max(3, writingHeight(bs) / 1.4);
    const base = [...bs.map((b) => b[3])].sort((a, b) => a - b)[Math.floor(bs.length * 0.6)];
    const { pts: _p, shape: _s, group: _g, ...penProps } = rc.strokes[0];
    const r = writeParagraphs(rc.alt, x0, base, xh, 100000, { ...penProps, pressure: false }, fontWithSigns());
    if (!r.strokes.length || r.missing.length) return;
    onChange({ ...pg, strokes: [...pg.strokes.filter((x) => !gone.has(x)), ...r.strokes] }, pg.strokes);
    // The choice is kept: the next results are written the same way (also in Settings → Funzioni).
    setResultForm(isFractionForm(rc.alt) ? 'fraction' : 'number');
    offerResult(r.strokes, rc.value, rc.alt);
  };
  useEffect(() => () => clearTimeout(resTimer.current), []);
  const exprRef = useRef<{ strokes: Stroke[]; place: 'after' | 'below' } | null>(null);
  useEffect(() => {
    // The calculator (opened with "Passo per passo") writes its result back here.
    const f = (e: Event) => {
      const d = (e as CustomEvent).detail as { pageId: string; text: string };
      const ex = exprRef.current;
      if (!ex || d.pageId !== props.current.page.id) return;
      const on = new Set(props.current.page.strokes);
      if (!writeNear(ex.strokes.filter((x) => on.has(x)), d.text, ex.place, d.pageId)) toast($t("Non riesco a scrivere questo risultato a mano: usa “Inserisci nella nota”."));
    };
    addEventListener('calc-write', f);
    return () => removeEventListener('calc-write', f);
  }, []);
  const solveSpot = async (mode: 'steps' | 'result' = 'steps') => {
    const sp = spot;
    if (!sp) return;
    setSpot(null);
    // Only what is still on the page (something may have been erased meanwhile).
    const on = new Set(props.current.page.strokes);
    const strokes = sp.strokes.filter((x) => on.has(x));
    if (!strokes.length) return;
    const bs = strokes.map(strokeBox);
    const image = await capture(strokes, { x0: Math.min(...bs.map((b) => b[0])), y0: Math.min(...bs.map((b) => b[1])), x1: Math.max(...bs.map((b) => b[2])), y1: Math.max(...bs.map((b) => b[3])) }, false);
    const text = strokes.length === sp.strokes.length ? sp.text : await recognizeMath(strokes).catch(() => sp.text);
    // An exercise ending with "=" gets its result after the "="; an equation or anything else, under it.
    const ends = !!sp.equals || /=\s*$/.test(text);
    const place = ends ? 'after' as const : 'below' as const;
    const input = text.replace(/=\s*$/, '');
    exprRef.current = { strokes, place };
    if (mode === 'result') {
      const ex = exactCalc(input);
      if (ex) {
        const shown = resultText(ex.value, /\//.test(input));
        const w = writeNear(strokes, ends ? shown : '= ' + shown, place);
        if (w) { offerResult(w, ex.value, shown); return; }
      }
      const ap = approxCalc(input);
      if (ap !== null) { const t = formatResult(ap); const w = writeNear(strokes, ends ? t : '= ' + t, place); if (w) { offerResult(w); return; } }
      try {
        const { cas } = await import('../cas');
        const { resultPlain } = await import('../quickcalc');
        const { mathIntent } = await import('../mathintent');
        const it = mathIntent(input);
        // A function to draw goes to the calculator, which shows the graph and puts it in the note.
        if (it?.op === 'plot') throw new Error('plot');
        const r = await cas(it ?? { input, op: 'auto' });
        const plain = r.ok ? resultPlain(r.lines, r.nums, !/[a-z]/i.test(input.replace(/sqrt|pi|sin|cos|tan|log|ln/g, ''))) : null;
        const w = plain ? writeNear(strokes, ends ? plain : (/^[^=]*=/.test(plain) ? plain : '= ' + plain), it ? 'after' : place) : null;
        if (w) { offerResult(w); return; }
      } catch { /* the calculator shows what went wrong */ }
    }
    dispatchEvent(new CustomEvent('open-calc', { detail: { image, text: input, learn: mode === 'steps', write: { pageId: props.current.page.id } } }));
  };
  const laser = useRef<number[][]>([]);
  const laserRaf = useRef(0);
  const laserLoop = () => {
    cancelAnimationFrame(laserRaf.current);
    // Settings of the laser (tool options): only the dot, or a trail of the chosen length.
    const lp = getLaser();
    const life = lp.mode === 'dot' ? 300 : lp.trail;
    const tick = () => {
      const now = performance.now();
      const t = active.current?.trail ?? laser.current;
      const down = active.current?.mode === 'laser';
      // Only the dot: just the last point is kept (it fades once the pen is lifted).
      laser.current = lp.mode === 'dot' ? t.slice(-1).filter((p) => down || now - p[2] < life) : t.filter((p) => now - p[2] < life);
      if (active.current?.trail) active.current.trail = laser.current;
      if (!region.current || !live.current) return;
      const ctx = place(live.current, region.current);
      const sc = props.current.scale;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(255,0,0,0.8)'; ctx.shadowBlur = 8;
      for (let i = 1; i < laser.current.length; i++) {
        const [x0, y0, t0] = laser.current[i - 1], [x1, y1] = laser.current[i];
        const a = Math.max(0, 1 - (now - t0) / life);
        ctx.strokeStyle = `rgba(255,40,40,${a})`;
        ctx.lineWidth = 5 / sc;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      // The pointer itself: a bright dot where the pen is.
      const p = laser.current[laser.current.length - 1];
      if (p) {
        const a = down ? 1 : Math.max(0, 1 - (now - p[2]) / life);
        ctx.fillStyle = `rgba(255,50,50,${a})`; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 / sc, 0, Math.PI * 2); ctx.fill();
      }
      if (laser.current.length || down) laserRaf.current = requestAnimationFrame(tick);
    };
    tick();
  };

  useEffect(() => {
    // Stop the page from scrolling while the pen (or a drawing finger) is down;
    // fingers that only scroll keep the normal, smooth scrolling.
    const el = sheet.current!;
    const onTouch = (e: TouchEvent) => { if (active.current) e.preventDefault(); };
    el.addEventListener('touchstart', onTouch, { passive: false });
    el.addEventListener('touchmove', onTouch, { passive: false });
    return () => { el.removeEventListener('touchstart', onTouch); el.removeEventListener('touchmove', onTouch); };
  }, []);

  // While a line is drawn the page does not move: its position is read once per line, not at every point.
  const rectCache = useRef<{ r: DOMRect; at: number } | null>(null);
  const toPage = (e: PointerEvent | React.PointerEvent) => {
    const now = performance.now();
    let r = rectCache.current && active.current && now - rectCache.current.at < 250 ? rectCache.current.r : null;
    if (!r) { r = sheet.current!.getBoundingClientRect(); rectCache.current = { r, at: now }; }
    return { x: (e.clientX - r.left) / props.current.scale, y: (e.clientY - r.top) / props.current.scale };
  };
  const pressure = (e: PointerEvent) => {
    if (e.pointerType !== 'pen') return 0.5;
    const p = Math.max(0.05, e.pressure || 0.5);
    // With "tilt" on, a slanted pen widens the line (stored as extra pressure).
    return currentTool().tilt ? Math.min(1, p * (1 + 1.2 * tiltAmount(e))) : p;
  };

  const byTouch = useRef(false);
  // A second finger means a pinch: what the first finger started is dropped, not saved (no stray dot, no save).
  useEffect(() => {
    const cancel = () => {
      const a = active.current;
      if (!a || !byTouch.current) return;
      active.current = null;
      if (a.hold) clearInterval(a.hold);
      clearLive();
      render();
    };
    addEventListener('ink-pinch', cancel);
    return () => removeEventListener('ink-pinch', cancel);
  }, []);
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!active.current && live.current?.style.mixBlendMode) live.current.style.mixBlendMode = '';
    // The pen always wins over a finger: a palm (or finger) that touched first, with "the finger writes" on,
    // does not block the pen; what the palm was doing is dropped, nothing of it stays on the page.
    if (active.current && e.pointerType === 'pen' && byTouch.current) {
      const a = active.current;
      if (a.hold) clearInterval(a.hold);
      cancelAnimationFrame(eraseRaf.current);
      try { sheet.current?.releasePointerCapture(a.id); } catch { /* ignore */ }
      active.current = null;
      clearLive();
      if (a.mode === 'erase') render();
    }
    if (active.current) return; // one pointer at a time (ignores the palm while writing)
    if (spot) setSpot(null);
    if (resChip) setResChip(null);
    if (tableSpot) setTableSpotState(null);
    if (shapeEdit) setShapeEdit(null); // writing elsewhere puts the shape's handles away
    if (graphEdit) setGraphEdit(null);
    clearTimeout(burst.current.timer);
    byTouch.current = e.pointerType === 'touch';
    const st = getTools();
    const pdfSel = textSelOn() && !!props.current.page.bg;
    if (e.pointerType === 'pen') notePenSeen();
    else if (e.pointerType === 'touch' && e.isPrimary && st.fingerDraws && play.rec && onRecorded(e)) {
      // Player open and the finger lands on recorded writing: a tap there jumps the audio, it does not draw.
      fingerTap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      return;
    }
    else if (e.pointerType === 'touch' && (!(st.fingerDraws || pdfSel) || !e.isPrimary)) {
      // A finger tap (uncover tape, pick a figure, end the selection) works also with the wrist resting on the
      // screen: then the finger is not the "primary" touch, the wrist is. A large contact (palm) never taps.
      const palm = Math.max(e.width || 0, e.height || 0) > 44;
      if (!palm && (e.isPrimary || !(st.fingerDraws || pdfSel))) { toggleTape(e); fingerTap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; }
      return;
    } // finger scrolls / uncovers tape
    else if (e.pointerType === 'mouse' && e.button !== 0) return;
    const layer = props.current.layers.find((l) => l.id === props.current.activeLayer);
    if (layer && !layer.visible) { void notify($t("Il livello \"{0}\" è nascosto: rendilo visibile per scriverci.", [layer.name])); return; }
    onActivate();
    if (!region.current) update(true);
    finishPending();
    // A page still gliding after a scroll stops under the pen: it went on moving under the line and broke it in two.
    const pg = sheet.current?.closest<HTMLElement>('.ink-pages');
    if (pg) {
      const sc = scrollerOf(pg) ?? document.scrollingElement;
      sc?.scrollTo({ top: sc.scrollTop, behavior: 'instant' });
      pg.scrollTo({ left: pg.scrollLeft, behavior: 'instant' });
    }
    liveUsed.current = true; // a pen (or drawing finger) is on this page: it needs the drawing canvas
    freeLiveLater();
    // Writing, erasing or starting a new loop outside the selection ends it (inside, the selection box takes the touch).
    if (sel) setSel(null);
    if (pasteSpot) setPasteSpot(null);
    if (pdfSel) { startTextSel(e); return; }
    const tool: PenTool = currentTool(st);
    const pc = currentCase(st);
    // S Pen side button. In the Android app the button itself switches the selected tool (see spenSwitch);
    // elsewhere (pens on Windows) the browser reports it as buttons & 2 and only "eraser" is supported.
    const sideButton = e.pointerType === 'pen' && !hasNativeSPen() && !!(e.buttons & 2);
    let erase = tool.kind === 'eraser' || (e.pointerType === 'pen' && !!(e.buttons & 32));
    let eraser: PenTool | undefined = tool.kind === 'eraser' ? tool : undefined;
    if (sideButton && pc.spen === 'eraser') {
      erase = true;
      eraser = toolOfKind('eraser');
    } else if (sideButton && (pc.spen === 'undo' || pc.spen === 'previous')) {
      runSPenAction(pc.spen, onUndo);
      return;
    }
    try { sheet.current!.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone (quick tap): keep the stroke anyway */ }
    const { x, y } = toPage(e);
    const strokes = props.current.page.strokes;
    const sc = props.current.scale;
    const eraserR = (eraser ? toolUnits(eraser, sc) : 5 / (210 / 800)) / 2;
    const eraseMode: EraseMode = eraser?.eraseMode ?? 'area';
    if (tool.kind === 'laser') {
      // Laser pointer: a glowing trail that fades away, never saved.
      active.current = { id: e.pointerId, mode: 'laser', eraserR, eraseMode, strokes, before: strokes, trail: [[x, y, performance.now()]] };
      laserLoop();
      return;
    }
    if (tool.kind === 'lasso' && !erase) {
      setSel(null); setShapeEdit(null);
      active.current = { id: e.pointerId, mode: 'lasso', eraserR, eraseMode, strokes, before: strokes, poly: [[x, y]] };
      return;
    }
    if (tool.kind === 'shapes' && !erase) {
      // Shapes: drag from one corner to the other (or from start to end for lines and arrows).
      setSel(null); setShapeEdit(null);
      active.current = { id: e.pointerId, mode: 'shape', eraserR, eraseMode, strokes, before: strokes, poly: [[x, y], [x, y]] };
      return;
    }
    if (erase) {
      active.current = { id: e.pointerId, mode: 'erase', eraserR, eraseMode, strokes, before: strokes, eLast: [x, y] };
      eraseAt(x, y);
    } else {
      const stroke: Stroke = {
        tool: tool.kind as DrawKind, color: tool.color, size: Math.round(toolUnits(tool, sc) * 1000) / 1000, pressure: tool.pressure, ...(tool.opacity && tool.opacity !== 1 ? { opacity: tool.opacity } : {}), ...((tool.kind === 'highlighter' || tool.kind === 'tape') && tool.cap === 'round' ? { cap: 'round' as const } : {}), ...(tool.kind === 'tape' && tool.pattern ? { pattern: tool.pattern } : {}), ...(tool.dash && tool.kind !== 'tape' ? { dash: tool.dash } : {}),
        pts: [x, y, pressure(e.nativeEvent)], ...(props.current.activeLayer !== 'base' ? { layer: props.current.activeLayer } : {}), ...(recNow() ?? {}),
      };
      // Near the ruler, the line follows its edge.
      const edge = rulerEdge(e.clientX, e.clientY);
      if (edge) { const [sx, sy] = snapToEdge(edge, e.clientX, e.clientY); const r = sheet.current!.getBoundingClientRect(); stroke.pts[0] = (sx - r.left) / sc; stroke.pts[1] = (sy - r.top) / sc; }
      setRuler({ pxPerMm: sc / (210 / 800) });
      const a: Active = { id: e.pointerId, mode: 'draw', eraserR, eraseMode, stroke, strokes, before: strokes, edge, t0: performance.now(), lastMove: performance.now(), lastMoveTs: e.timeStamp, holdTick: performance.now(), lastX: e.clientX, lastY: e.clientY };
      active.current = a;
      // On a PDF the highlighter shows under the text while it is drawn too (see hl); the laser, the lasso and the
      // other tools on this canvas stay as they are.
      if (live.current) live.current.style.mixBlendMode = props.current.page.bg && tool.kind === 'highlighter' ? 'multiply' : '';
      // Draw and hold the pen still: the line becomes a neat shape.
      // Every writing tool, the highlighter too (a straight line to highlight with); not the tape.
      if (!edge && tool.kind !== 'tape') a.hold = window.setInterval(() => {
        const cur = active.current;
        if (!cur || cur !== a || cur.shaped) return;
        // After a moment when the page was busy (reading a calculation, saving), this check can run before the
        // pen movements that were waiting: the pen looks still while it was moving, and a bracket or a letter
        // became a shape (an arrow). A late check is skipped, so the waiting movements are counted first.
        const now = performance.now(), late = now - (cur.holdTick ?? now) > 250;
        cur.holdTick = now;
        if (late) { cur.lastMove = Math.max(cur.lastMove ?? 0, now - 300); return; }
        // The S Pen button is held (or was pressed while drawing): the pen stays still to press it, which is not
        // "hold to make a shape". Before, the line became a figure and the button then moved it instead of erasing.
        if (cur.btn || isSPenDown()) { cur.lastMove = now; cur.holdArmed = undefined; return; }
        if (now - (cur.lastMove ?? 0) < 600) { cur.holdArmed = undefined; return; }
        // Still for 0.6 s: checked once more a little later, after any pen movement that was still on its way.
        if (!cur.holdArmed) { cur.holdArmed = now; return; }
        if (now - cur.holdArmed < 180) return;
        const made = holdShape(cur, now);
        if (made === 'small') return;
        clearInterval(cur.hold);
        if (made) drawLive();
      }, 100);
      drawLive();
    }
  };

  /** Draw and hold the pen still: the line becomes a neat shape (true when it did). Also used when the pen lifts. */
  const holdShape = (cur: Active, now: number): boolean | 'small' => {
    // A dot or a tiny mark held still (thinking with the pen down) stays exactly as it is: never a shape.
    { const q = cur.stroke!.pts; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < q.length; i += 3) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
      // (The highlighter is wide: five widths were 2.5 cm, and a short straight stroke over a word stayed crooked.)
      if (Math.hypot(x1 - x0, y1 - y0) < Math.max(12, cur.stroke!.size * (cur.stroke!.tool === 'highlighter' ? 2.5 : 5), 16 / props.current.scale)) return 'small'; }
    let sh: Shape | null = null;
    // Whatever goes wrong while reading the drawing, the writing stays as it is (never a crash).
    try { sh = recognize(cur.stroke!.pts, getShapePref('horizon')); } catch { sh = null; }
    if (!sh) return false;
    cur.shaped = true;
    const p = cur.stroke!.pts;
    cur.shapeBase = { shape: sh, at: [p[p.length - 3], p[p.length - 2]] };
    cur.raw = cur.stroke; cur.shapedAt = now;
    cur.stroke = { ...cur.stroke!, pts: shapePoints(sh), shape: sh, pressure: false };
    haptic();
    tip('shape-hold', $t("Appena la forma diventa precisa, senza alzare la penna puoi ancora allungarla, ingrandirla o ruotarla."));
    return true;
  };

  // Tap on a piece of tape to uncover / cover what is underneath.
  const toggleTape = (e: React.PointerEvent) => {
    const { x, y } = toPage(e);
    const tape = [...props.current.page.strokes].reverse().find((s) => s.tool === 'tape' && strokeHit(s, x, y, 2));
    if (!tape) return;
    if (revealedTapes.has(tape)) revealedTapes.delete(tape); else revealedTapes.add(tape);
    render();
  };

  /** Draws again only a part of the page (page units) on the ink canvas, in one copy (no blink); false when the
   *  whole page has to be drawn instead. */
  const partBuf = useRef<HTMLCanvasElement | null>(null);
  const renderPart = (strokes: Stroke[], box: [number, number, number, number]) => {
    unfreeze();
    const reg = region.current, c = base.current;
    if (!reg || !c || !strokes.length || !baseFor.current || c.width <= 1) return false;
    const sc = props.current.scale, dpr = c.width / (reg.x1 - reg.x0);
    const dx0 = Math.max(0, Math.floor((box[0] * sc - reg.x0) * dpr) - 2), dy0 = Math.max(0, Math.floor((box[1] * sc - reg.y0) * dpr) - 2);
    const dx1 = Math.min(c.width, Math.ceil((box[2] * sc - reg.x0) * dpr) + 2), dy1 = Math.min(c.height, Math.ceil((box[3] * sc - reg.y0) * dpr) + 2);
    const w = dx1 - dx0, h = dy1 - dy0;
    if (w <= 0 || h <= 0) { baseFor.current = strokes; return true; }
    if (w * h > c.width * c.height * 0.6) return false; // most of the page: the usual way is as quick
    const buf = (partBuf.current ??= document.createElement('canvas'));
    if (buf.width < w || buf.height < h) { buf.width = Math.max(buf.width, w); buf.height = Math.max(buf.height, h); }
    const t = buf.getContext('2d')!;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.clearRect(0, 0, w, h);
    t.setTransform(dpr * sc, 0, 0, dpr * sc, -reg.x0 * dpr - dx0, -reg.y0 * dpr - dy0);
    const k = dpr * sc;
    renderHl(strokes);
    drawAll(t, inkOf(strokes), props.current.auto, props.current.layers, { x0: (dx0 + reg.x0 * dpr) / k, y0: (dy0 + reg.y0 * dpr) / k, x1: (dx1 + reg.x0 * dpr) / k, y1: (dy1 + reg.y0 * dpr) / k });
    const out = c.getContext('2d')!;
    out.save();
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.beginPath(); out.rect(dx0, dy0, w, h); out.clip();
    out.globalCompositeOperation = 'copy';
    out.drawImage(buf, 0, 0, w, h, dx0, dy0, w, h);
    out.restore();
    baseFor.current = strokes;
    return true;
  };

  const eraseRaf = useRef(0);
  const eraseAt = (x: number, y: number) => {
    const a = active.current!;
    const r = a.eraserR;
    const layer = props.current.activeLayer;
    const mine = (s: Stroke) => strokeLayer(s) === layer || (layer === 'base' && !props.current.layers.some((l) => l.id === strokeLayer(s)));
    let changed = false;
    let left: Stroke[];
    // A drawing made of several pieces (axes, solids…) goes away whole, with either eraser.
    const groups = new Set(a.strokes.filter((s) => s.group && mine(s) && strokeHit(s, x, y, r)).map((s) => s.group!));
    if (a.eraseMode === 'stroke') {
      left = a.strokes.filter((s) => !mine(s) || (!strokeHit(s, x, y, r) && !(s.group && groups.has(s.group))));
      changed = left.length !== a.strokes.length;
    } else {
      left = [];
      for (const s of a.strokes) {
        if (s.group && groups.has(s.group)) { changed = true; continue; }
        const pieces = mine(s) ? eraseArea(s, x, y, r) : null;
        if (pieces) { changed = true; left.push(...pieces); a.split = a.split ?? new Map(); a.split.set(s, pieces); } else left.push(s);
      }
    }
    if (changed) {
      // Where the page changed: around the eraser for cut lines, the whole box of a line that went away.
      const kept = new Set(left);
      const d = a.dirty ?? [Infinity, Infinity, -Infinity, -Infinity];
      const grow = (b: readonly number[]) => { if (b[0] < d[0]) d[0] = b[0]; if (b[1] < d[1]) d[1] = b[1]; if (b[2] > d[2]) d[2] = b[2]; if (b[3] > d[3]) d[3] = b[3]; };
      for (const s of a.strokes) {
        if (kept.has(s)) continue;
        if (a.split?.get(s) && !(s.group && groups.has(s.group))) { const m = r + s.size * 1.5 + 2; grow([x - m, y - m, x + m, y + m]); } else grow(strokeBox(s));
      }
      a.dirty = d;
      a.strokes = left;
      // One redraw per frame, however many pointer events arrive, and only of the part that changed (1.9.03:
      // redrawing and copying the whole page at every move made the eraser crawl on pages with many lines).
      cancelAnimationFrame(eraseRaf.current);
      eraseRaf.current = requestAnimationFrame(() => {
        if (active.current !== a) return;
        const box = a.dirty; a.dirty = undefined;
        if (!box || !renderPart(a.strokes, box)) render(a.strokes);
      });
    }
    // Show the eraser outline.
    if (region.current && live.current) {
      const ctx = place(live.current, region.current);
      const sc = props.current.scale;
      ctx.save(); ctx.strokeStyle = '#888'; ctx.lineWidth = 1 / sc; ctx.setLineDash([3 / sc, 3 / sc]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  };

  // The line being drawn: the canvas is prepared once per line; at every move only the area around the line
  // is cleared and the line drawn again (clearing the whole page-sized canvas each time was slow on tablets).
  const liveBox = useRef<{ stroke: Stroke; box: [number, number, number, number]; n: number } | null>(null);
  const drawLive = () => {
    const a = active.current, reg = region.current, c = live.current;
    if (!reg || !c || !a?.stroke) return;
    const st = a.stroke, p = st.pts;
    let lb = liveBox.current;
    let ctx: CanvasRenderingContext2D;
    if (!lb || lb.stroke !== st || st.shape) {
      ctx = place(c, reg);
      lb = liveBox.current = { stroke: st, box: [p[0], p[1], p[0], p[1]], n: 0 };
    } else {
      ctx = c.getContext('2d', { desynchronized: true })!;
      ctx.setLineDash([]); // nothing left over from the lasso or a guide line
      const dpr = Math.min(2, window.devicePixelRatio || 1), sc = props.current.scale;
      const pad = st.size * 2 + 4, [x0, y0, x1, y1] = lb.box;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(Math.floor((x0 - pad) * sc * dpr - reg.x0 * dpr), Math.floor((y0 - pad) * sc * dpr - reg.y0 * dpr), Math.ceil((x1 - x0 + 2 * pad) * sc * dpr) + 2, Math.ceil((y1 - y0 + 2 * pad) * sc * dpr) + 2);
      ctx.setTransform(dpr * sc, 0, 0, dpr * sc, -reg.x0 * dpr, -reg.y0 * dpr);
    }
    // Grow the box with the points added since the last draw.
    const b = lb.box;
    for (let i = lb.n; i < p.length; i += 3) { if (p[i] < b[0]) b[0] = p[i]; if (p[i] > b[2]) b[2] = p[i]; if (p[i + 1] < b[1]) b[1] = p[i + 1]; if (p[i + 1] > b[3]) b[3] = p[i + 1]; }
    lb.n = p.length;
    const l = props.current.layers.find((x) => x.id === props.current.activeLayer);
    ctx.globalAlpha = l?.opacity ?? 1;
    drawStroke(ctx, st, props.current.auto);
    ctx.globalAlpha = 1;
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    if (a.mode === 'text') {
      const { x, y } = toPage(e);
      setTsel((t) => { if (!t || !t.words.length) return t; const i = wordAt(t.words, x, y, 400); return i < 0 || i === t.b ? t : { ...t, b: i }; });
      return;
    }
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    const minStep = 0.6 / props.current.scale; // ~0.6 screen px, whatever the zoom
    // The S Pen button can be reported a moment after the pen touches: a line that has just
    // started becomes an eraser stroke (when the pen case uses the button as eraser).
    if (a.mode === 'draw' && !a.btn && e.pointerType === 'pen' && (isSPenDown() || (!hasNativeSPen() && (e.buttons & 2)))) {
      a.btn = true;
      clearInterval(a.hold);
      const pc = currentCase(getTools());
      // Pressed a moment after the line became a figure: the pen was held still to press the button, not to
      // make a shape. The line goes back to how it was drawn.
      if (a.shaped && a.raw && performance.now() - (a.shapedAt ?? 0) < 900) {
        a.stroke = a.raw; a.shaped = false; a.shapeBase = undefined;
      }
      if (pc.spen === 'eraser') {
        const eraser = toolOfKind('eraser');
        // What was drawn before the button stays on the page (just started: it is dropped, as before), the
        // rest of the movement erases. Never a figure that follows the pen.
        if (a.shaped || (a.stroke?.pts.length ?? 0) >= 60) {
          const pg = props.current.page, st = a.stroke!;
          let maxY = 0; for (let i = 1; i < st.pts.length; i += 3) maxY = Math.max(maxY, st.pts[i]);
          const next = [...pg.strokes, st];
          onChange({ ...pg, strokes: next }, pg.strokes, maxY);
          if (st.tool !== 'highlighter' && st.tool !== 'tape' && !st.shape) noteStroke(st);
          a.strokes = a.before = next;
        }
        a.mode = 'erase'; a.stroke = undefined; a.shaped = false; a.shapeBase = undefined;
        a.eraserR = (eraser ? toolUnits(eraser, props.current.scale) : 5 / (210 / 800)) / 2;
        a.eraseMode = eraser?.eraseMode ?? 'area';
        clearLive();
      } else if (a.shaped) {
        // Another use of the button (lasso, highlighter, undo…): the figure stays as it is, it no longer
        // follows the pen.
        a.shapeBase = undefined;
      }
    }
    if (a.mode === 'draw') {
      // Already a shape and the pen still down: moving it goes on shaping it (the end of a line follows the pen,
      // a figure grows, shrinks and turns around its centre), without lifting the pen first.
      if (a.shaped) {
        const base = a.shapeBase;
        if (base) {
          const { x, y } = toPage(e.nativeEvent);
          try {
            const sh = reshapeLive(base.shape, base.at, [x, y], getShapePref('horizon'));
            a.stroke = { ...a.stroke!, shape: sh, pts: shapePoints(sh) };
            drawLive();
          } catch { /* keep the shape as it was */ }
        }
        return;
      }
      if (Math.hypot(e.clientX - (a.lastX ?? 0), e.clientY - (a.lastY ?? 0)) > 3) { a.lastMove = performance.now(); a.lastMoveTs = e.timeStamp; a.lastX = e.clientX; a.lastY = e.clientY; }
    }
    for (const ev of events.length ? events : [e.nativeEvent]) {
      let { x, y } = toPage(ev);
      if (a.edge) { const [sx, sy] = snapToEdge(a.edge, ev.clientX, ev.clientY); const r = sheet.current!.getBoundingClientRect(); x = (sx - r.left) / props.current.scale; y = (sy - r.top) / props.current.scale; }
      if (a.mode === 'laser') { a.trail!.push([x, y, performance.now()]); continue; }
      if (a.mode === 'lasso') { const lp = a.poly![a.poly!.length - 1]; if (Math.hypot(x - lp[0], y - lp[1]) * props.current.scale >= 1.5) a.poly!.push([x, y]); continue; }
      if (a.mode === 'shape') { a.poly![1] = [x, y]; continue; }
      if (a.mode === 'erase') {
        // A fast swipe gives points far apart: the eraser also passes over the gap between them.
        const [lx, ly] = a.eLast ?? [x, y], d = Math.hypot(x - lx, y - ly), step = Math.max(2, a.eraserR * 0.8);
        for (let k = Math.min(200, Math.ceil(d / step)) - 1; k > 0; k--) { const t = 1 - k / Math.ceil(d / step); eraseAt(lx + (x - lx) * t, ly + (y - ly) * t); }
        eraseAt(x, y); a.eLast = [x, y];
      }
      else {
        const p = a.stroke!.pts;
        // Stabilisation: each point moves only part of the way towards the pen, smoothing out the shake.
        const k = Math.min(0.85, (getTools().stabilize ?? 0) * 0.085);
        const lx = p[p.length - 3], ly = p[p.length - 2];
        const sx = lx + (x - lx) * (1 - k), sy = ly + (y - ly) * (1 - k);
        if (Math.hypot(sx - lx, sy - ly) < minStep) continue;
        p.push(Math.round(sx * 100) / 100, Math.round(sy * 100) / 100, Math.round(pressure(ev) * 100) / 100);
      }
    }
    if (a.mode === 'draw') drawLive();
    if (a.mode === 'lasso') drawLasso(a.poly!);
    if (a.mode === 'shape' && region.current && live.current) {
      const ctx = place(live.current, region.current);
      for (const s of shapeStrokes(a.poly!)) drawStroke(ctx, s, props.current.auto);
    }
  };
  /** The strokes of the shape being dragged, with the shape tool's colour, size and options. */
  const shapeStrokes = (poly: Pt[], tap = false): Stroke[] => {
    const tool = currentTool(getTools());
    const id = tool.shape ?? 'rect';
    const b = snapDrag(id, poly[0], poly[1]);
    if (Math.hypot(b[0] - poly[0][0], b[1] - poly[0][1]) < 4 / props.current.scale) {
      if (!tap) return [];
      // A tap (no drag): a ready-made shape, 4 cm wide, centred where you tapped.
      const h = (40 * 800) / 210 / 2, [x, y] = poly[0];
      const flat = id === 'line' || id === 'curve' || id === 'arrow' || id === 'darrow';
      poly = [[x - h, flat ? y : y - h * (id === 'rect' || id === 'ellipse' ? 0.7 : 1)], [x + h, flat ? y : y + h * (id === 'rect' || id === 'ellipse' ? 0.7 : 1)]];
      return shapeStrokes(poly);
    }
    const base: Stroke = {
      tool: 'pen', color: tool.color, size: Math.round(toolUnits(tool, props.current.scale) * 1000) / 1000, pressure: false, pts: [],
      ...(tool.opacity && tool.opacity !== 1 ? { opacity: tool.opacity } : {}), ...(tool.fill ? { fill: tool.fill } : {}), ...(tool.dash ? { dash: tool.dash } : {}),
      ...(props.current.activeLayer !== 'base' ? { layer: props.current.activeLayer } : {}), ...(recNow() ?? {}),
    };
    return makeShape(id, poly[0], b, { ...base, head: tool.head, headK: tool.headK ?? 0.75, quad: tool.quad, waves: tool.waves, ticks: tool.ticks, fn: tool.fn, fnRange: tool.fnRange, fnAxes: tool.fnAxes });
  };
  useEffect(() => () => cancelAnimationFrame(laserRaf.current), []);

  /** The loop being drawn: the area it will select shows as soon as it encloses something (closed or not). */
  const lassoWasClosed = useRef(false);
  const lassoColor = useRef('');
  const drawLasso = (poly: Pt[]) => {
    if (!region.current || !live.current) return;
    const ctx = place(live.current, region.current);
    const sc = props.current.scale;
    const closed = lassoClosed(poly, 40 / sc);
    if (closed && !lassoWasClosed.current) haptic();
    lassoWasClosed.current = closed;
    // Its dashed line must not stay set on the live canvas (the pen would then write dashed until lifted).
    // 1.9.03: a softer loop, less "mechanical": the theme's accent, longer dashes with round ends, and a line that
    // curves through the points instead of joining them with straight bits.
    if (poly.length < 3 || !lassoColor.current) lassoColor.current = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2b8a76';
    ctx.save();
    ctx.strokeStyle = lassoColor.current; ctx.fillStyle = lassoColor.current;
    ctx.lineWidth = 2.2 / sc; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([10 / sc, 8 / sc]);
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length - 1; i++) ctx.quadraticCurveTo(poly[i][0], poly[i][1], (poly[i][0] + poly[i + 1][0]) / 2, (poly[i][1] + poly[i + 1][1]) / 2);
    if (poly.length > 1) ctx.lineTo(poly[poly.length - 1][0], poly[poly.length - 1][1]);
    if (closed) { ctx.closePath(); ctx.globalAlpha = 0.08; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.stroke();
    if (!closed) {
      // Where to come back to (to select by area); without closing, what the line touches is selected.
      ctx.setLineDash([]); ctx.globalAlpha = 0.28;
      ctx.beginPath(); ctx.arc(poly[0][0], poly[0][1], 7 / sc, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.setLineDash([]);
  };

  // ---- tap the writing done while recording (with the player open): the audio jumps to that moment ----
  const recordedAt = (e: React.PointerEvent) => {
    const { x, y } = toPage(e);
    const r = 12 / props.current.scale;
    return [...props.current.page.strokes].reverse().find((s) => s.rec === play.rec && strokeHit(s, x, y, r));
  };
  const onRecorded = (e: React.PointerEvent) => !!recordedAt(e);
  const audioTap = (e: React.PointerEvent) => {
    if (!play.rec) return false;
    const hit = recordedAt(e);
    if (!hit) return false;
    seekTo(hit.rec!, Math.max(0, (hit.t ?? 0) - 1500));
    return true;
  };

  // ---- circle with the pen, tap it with a finger: what is inside gets selected (like with the lasso) ----
  const fingerTap = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const circleTap = (e: React.PointerEvent) => {
    if (!getShapePref('circleSelect')) return;
    const { x, y } = toPage(e);
    const pg = props.current.page, r = 10 / props.current.scale;
    // The loop tapped: a closed stroke under the finger that goes around something.
    const loop = [...pg.strokes].reverse().find((s) => mineLayer(s) && !s.shape && s.tool !== 'highlighter' && s.tool !== 'tape' && strokeHit(s, x, y, r) && (() => {
      const poly: Pt[] = []; for (let i = 0; i < s.pts.length; i += 3) poly.push([s.pts[i], s.pts[i + 1]]);
      return lassoClosed(poly, 40 / props.current.scale);
    })());
    if (!loop) return;
    const poly: Pt[] = []; for (let i = 0; i < loop.pts.length; i += 3) poly.push([loop.pts[i], loop.pts[i + 1]]);
    const partial = getLassoMode() === 'partial';
    const strokes = withGroups(pg.strokes.filter((s) => s !== loop && mineLayer(s) && strokeInLasso(s, poly, partial)));
    const items = (pg.items ?? []).filter((i) => rectInLasso(i.x, i.y, i.w, i.h, poly, partial));
    if (!strokes.length && !items.length && !pg.bg) return;
    // The circle was only a way to select: it goes away.
    const rest = pg.strokes.filter((s) => s !== loop);
    onChange({ ...pg, strokes: rest }, pg.strokes);
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    setShapeEdit(null);
    setSel({ strokes, items, area: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } });
  };

  // ---- selection ----
  /** A drawing made of several pieces is selected whole. */
  const withGroups = (strokes: Stroke[]) => {
    const g = new Set(strokes.filter((s) => s.group).map((s) => s.group!));
    if (!g.size) return strokes;
    const sel = new Set(strokes);
    return props.current.page.strokes.filter((s) => sel.has(s) || (s.group && g.has(s.group)));
  };
  const mineLayer = (s: Stroke) => strokeLayer(s) === props.current.activeLayer || (props.current.activeLayer === 'base' && !props.current.layers.some((l) => l.id === strokeLayer(s)));
  /** 1.9.06: the picture, sticker, sticky note or table under a tap (the topmost one): a tap selects it, so it can be
   *  moved, resized or deleted without going round it with the lasso. Planes and links keep their own tap. */
  const tapItem = (x: number, y: number) => [...(props.current.page.items ?? [])].reverse()
    .find((i) => (i.type === 'image' || i.type === 'sticker' || i.type === 'sticky' || i.type === 'table') && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
  const selectItem = (it: PageItem) => setSel({ strokes: [], items: [it], area: { x0: it.x, y0: it.y, x1: it.x + it.w, y1: it.y + it.h } });
  const finishLasso = (poly: Pt[]) => {
    const pg = props.current.page;
    let len = 0; for (let i = 1; i < poly.length; i++) len += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
    if (len < 12 / props.current.scale) {
      // A tap: edit the shape under it, if any.
      const [x, y] = poly[0];
      const hit = [...pg.strokes].reverse().find((s) => s.shape && s.shape.kind !== 'path' && mineLayer(s) && strokeHit(s, x, y, 8 / props.current.scale));
      if (hit) setShapeEdit(hit);
      else { const gr = graphAt(x, y, true); const ti = gr ? null : tapItem(x, y); if (gr) openGraph(gr); else if (ti) selectItem(ti); else if (!clipEmpty() && getPasteBarOn()) setPasteSpot({ x, y }); }
      return;
    }
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const area = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    if (!lassoClosed(poly, 40 / props.current.scale)) {
      // An open line: selects what it passed over (strokes it touched, objects it crossed).
      const r = 6 / props.current.scale;
      const pts: Pt[] = [];
      for (let i = 0; i < poly.length; i++) {
        pts.push(poly[i]);
        const q = poly[i + 1];
        if (q) { const d = Math.hypot(q[0] - poly[i][0], q[1] - poly[i][1]), n = Math.floor(d / r); for (let k = 1; k < n; k++) pts.push([poly[i][0] + ((q[0] - poly[i][0]) * k) / n, poly[i][1] + ((q[1] - poly[i][1]) * k) / n]); }
      }
      // Cheap box tests first: on full pages only strokes near the line are checked point by point.
      const strokes = pg.strokes.filter((s) => {
        if (!mineLayer(s)) return false;
        const [bx0, by0, bx1, by1] = strokeBox(s);
        if (bx1 < area.x0 - r || bx0 > area.x1 + r || by1 < area.y0 - r || by0 > area.y1 + r) return false;
        return pts.some(([x, y]) => x >= bx0 - r && x <= bx1 + r && y >= by0 - r && y <= by1 + r && strokeHit(s, x, y, r));
      });
      const grouped = withGroups(strokes); strokes.splice(0, strokes.length, ...grouped);
      const items = (pg.items ?? []).filter((it) => pts.some(([x, y]) => x >= it.x && x <= it.x + it.w && y >= it.y && y <= it.y + it.h));
      if (strokes.length || items.length) setSel({ strokes, items, area: boxOf(strokes, items.map((it) => ({ x0: it.x, y0: it.y, x1: it.x + it.w, y1: it.y + it.h }))) ?? area });
      else toast($t("Passa sopra a ciò che vuoi selezionare, o fai un giro attorno"));
      return;
    }
    const partial = getLassoMode() === 'partial';
    const strokes = withGroups(pg.strokes.filter((s) => mineLayer(s) && strokeInLasso(s, poly, partial)));
    const items = (pg.items ?? []).filter((i) => rectInLasso(i.x, i.y, i.w, i.h, poly, partial));
    // On an imported PDF an empty area can be selected too, to read its text.
    if (strokes.length || items.length || pg.bg) setSel({ strokes, items, area });
  };
  /** Put the changed strokes/items in place of the selected ones (or remove them, or add new ones). */
  // "Allinea" and "In bella": first a preview on the page, then Applica (with "Torna com'era") or Annulla.
  const [tidy, setTidy] = useState<{ strokes: Stroke[]; label: string } | null>(null);
  const showTidy = (strokes: Stroke[], label: string) => {
    if (!sel) return;
    const gone = new Set(sel.strokes);
    render([...props.current.page.strokes.filter((s) => !gone.has(s)), ...strokes]);
    setTidy({ strokes, label });
  };
  const tidyDone = (ok: boolean) => {
    const t = tidy;
    setTidy(null);
    if (ok && t && sel) { replaceSel(t.strokes, sel.items, true); undoable(t.label); } else render();
  };
  const replaceSel = (strokes: Stroke[], items: PageItem[], keep = false, add = false) => {
    const pg = props.current.page;
    const old = sel ?? { strokes: [], items: [] };
    let ns: Stroke[];
    if (add) ns = [...pg.strokes, ...strokes];
    else if (strokes.length === old.strokes.length) { const m = new Map(old.strokes.map((s, i) => [s, strokes[i]])); ns = pg.strokes.map((s) => m.get(s) ?? s); }
    else { const gone = new Set(old.strokes); ns = [...pg.strokes.filter((s) => !gone.has(s)), ...strokes]; }
    const oldIds = new Set(old.items.map((i) => i.id));
    const ni = add ? [...(pg.items ?? []), ...items] : [...(pg.items ?? []).filter((i) => !oldIds.has(i.id)), ...items];
    setPreview(null);
    onChange({ ...pg, strokes: ns, items: ni.length ? ni : undefined }, pg.strokes);
    setSel(keep || add ? { strokes, items } : null);
  };
  // Preview while dragging the selection.
  useLayoutEffect(() => {
    if (!sel || !preview) { if (moving.current) endMoving(); else render(); return; }
    showMoving(sel.strokes, preview.strokes);
  }, [preview]);

  // Paste and insert (sticky notes, stickers, images) on this page.
  useEffect(() => {
    const onIns = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { pageId: string; paste?: boolean; item?: PageItem; link?: boolean; excerpt?: boolean; strokes?: Stroke[]; w?: number; h?: number; handText?: string; at?: [number, number]; textBox?: boolean; moved?: { strokes: Stroke[]; items: PageItem[] } };
      if (d.pageId !== props.current.page.id) return;
      const pg = props.current.page;
      const v = visible();
      const cx = ((v.x0 + v.x1) / 2) / props.current.scale, cy = ((v.y0 + v.y1) / 2) / props.current.scale;
      const myLayer = props.current.activeLayer !== 'base' ? props.current.activeLayer : undefined;
      if (d.textBox) {
        const r = sheet.current!.getBoundingClientRect(), sc = props.current.scale, W = props.current.width;
        const x = d.at ? (d.at[0] - r.left) / sc : cx - 150, y = d.at ? (d.at[1] - r.top) / sc : cy;
        const there = tapItem(x, y);
        if (there && isTextBox(there)) { openText(there); return; }
        const st = lastStyle(sc), fs = st.fs ?? 18, w = Math.min(W - 20, Math.max(160, fs * 14));
        // The tap is where the first line is written; near the right edge the box moves left to stay in the page.
        openText({ id: uid(), type: 'sticky', plain: true, text: '', ...st, x: Math.max(10, Math.min(x, W - w - 10)), y: Math.max(0, y - fs * 0.65), w, h: fs * 1.3 });
        return;
      }
      if (d.moved) {
        // 1.9.08: brought here with the lasso from another page (or from the note beside): it stays selected. A layer
        // this page does not have (another note, a layer of one page only) becomes the layer in use here.
        const ok = (l?: string) => !l || props.current.layers.some((x) => x.id === l && (!x.pageId || x.pageId === pg.id));
        const strokes = d.moved.strokes.map((s) => (ok(s.layer) ? s : { ...s, layer: myLayer }));
        const items = d.moved.items;
        onChange({ ...pg, strokes: [...pg.strokes, ...strokes], items: items.length ? [...(pg.items ?? []), ...items] : pg.items }, pg.strokes);
        setSel({ strokes, items });
        return;
      }
      if (d.link && linkClipboard) {
        // A link here, and a link back on the page it points to.
        const lc = linkClipboard;
        // The excerpt goes in the middle of what you see (not where it was on its own page), the link just under it.
        const eb = d.excerpt ? boxOf(clipboard.strokes, clipboard.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h }))) : null;
        const dx = eb ? cx - (eb.x0 + eb.x1) / 2 : 0, dy = eb ? cy - 30 - eb.y1 : 0;
        const strokes = d.excerpt ? shiftStrokes(clipboard.strokes, dx, dy).map((s) => ({ ...s, layer: props.current.activeLayer !== 'base' ? props.current.activeLayer : undefined })) : [];
        const items = d.excerpt ? (shiftItems(clipboard.items, dx, dy) ?? []).map((i) => ({ ...i, id: uid() })) : [];
        const here = { id: uid(), type: 'link' as const, target: lc.target, text: lc.label, x: cx - 110, y: eb ? cy - 22 : cy - 22, w: 220, h: 44 };
        onChange({ ...pg, strokes: [...pg.strokes, ...strokes], items: [...(pg.items ?? []), ...items, here] }, pg.strokes);
        setSel({ strokes, items: [...items, here] });
        const li = linkRef.current;
        if (li && lc.target.note) addBackLink(lc.target, { note: li.note, page: li.page, x: cx, y: cy }, li.label);
        return;
      }
      if (d.handText) {
        // Text written in "Il mio carattere" with the pen in use, wrapped to the visible part of the page.
        const t = currentTool();
        // Writing tools only (eraser, lasso… write with a ballpoint of the same colour).
        const kind: DrawKind = (['pen', 'fountain', 'pencil', 'calligraphy', 'brush', 'marker'] as string[]).includes(t.kind) ? t.kind as DrawKind : 'pen';
        const size = Math.max(0.8, Math.round(toolUnits(t, props.current.scale) * 1000) / 1000);
        const xh = Math.max(7, 5 + size * 1.6);
        const vw = (v.x1 - v.x0) / props.current.scale;
        const maxW = Math.max(120, Math.min(vw * 0.85, props.current.width - 60));
        const x0 = Math.max(20, cx - maxW / 2), y0 = Math.max(20 + xh * 2, cy - xh * 3);
        const r = writeParagraphs(d.handText, x0, y0, xh, maxW, { tool: kind, color: t.color, size, pressure: false, layer: props.current.activeLayer !== 'base' ? props.current.activeLayer : undefined });
        if (!r.strokes.length) { toast($t("Nel tuo carattere mancano le lettere di questo testo.")); return; }
        onChange({ ...pg, strokes: [...pg.strokes, ...r.strokes] }, pg.strokes);
        setSel({ strokes: r.strokes, items: [] });
        if (r.missing.length) toast($t("Lettere che non hai ancora scritto nel tuo carattere: {0}", [r.missing.join(' ')]));
        else undoable($t("Testo scritto con la tua grafia"));
        return;
      }
      if (d.strokes) {
        // Strokes made elsewhere (the signature): centred on screen and selected, ready to move.
        const ox = cx - (d.w ?? 0) / 2, oy = cy - (d.h ?? 0) / 2;
        const strokes = d.strokes.map((s) => ({ ...s, pts: s.pts.map((n, i) => (i % 3 === 0 ? n + ox : i % 3 === 1 ? n + oy : n)), layer: props.current.activeLayer !== 'base' ? props.current.activeLayer : undefined }));
        onChange({ ...pg, strokes: [...pg.strokes, ...strokes] }, pg.strokes);
        setSel({ strokes, items: [] });
        return;
      }
      if (d.paste) {
        // Where: the point tapped («Incolla», «Incolla qui», Ctrl+V), or a little lower and to the right of the
        // original when it is in view on this page, otherwise in the middle of what is on screen (1.9.08: a copy
        // from another page used to land where it was there, often out of view). Always inside the page.
        const cb = boxOf(clipboard.strokes, clipboard.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
        let dx = 20, dy = 20;
        if (cb) {
          const sc = props.current.scale, W = props.current.width, H = props.current.height;
          const bx = (cb.x0 + cb.x1) / 2, by = (cb.y0 + cb.y1) / 2;
          if (d.at) {
            const r = sheet.current!.getBoundingClientRect();
            dx = (d.at[0] - r.left) / sc - bx; dy = (d.at[1] - r.top) / sc - by;
          } else if (!(cb.x0 + 20 >= v.x0 / sc && cb.x1 + 20 <= v.x1 / sc && cb.y0 + 20 >= v.y0 / sc && cb.y1 + 20 <= v.y1 / sc)) { dx = cx - bx; dy = cy - by; }
          const fit = (a: number, b: number, size: number) => (a < 0 ? -a : b > size ? Math.max(-a, size - b) : 0);
          dx += fit(cb.x0 + dx, cb.x1 + dx, W); dy += fit(cb.y0 + dy, cb.y1 + dy, H);
        }
        // Moved (shapes with their corners too, see shiftStrokes), each group of the copy is a new group.
        const strokes = freshGroups(shiftStrokes(clipboard.strokes, dx, dy)).map((s) => ({ ...s, layer: myLayer }));
        const items = clipboard.items.map((i) => ({ ...i, id: uid(), x: i.x + dx, y: i.y + dy }));
        onChange({ ...pg, strokes: [...pg.strokes, ...strokes], items: [...(pg.items ?? []), ...items] }, pg.strokes);
        setSel({ strokes, items });
      } else if (d.item) {
        // Something already there: the new object goes a little lower and to the right, not on top of it.
        let x = cx - d.item.w / 2, y = cy - d.item.h / 2;
        const w = d.item.w, h = d.item.h;
        for (let i = 0; i < 12 && (pg.items ?? []).some((o) => Math.abs(o.x + o.w / 2 - (x + w / 2)) < 30 && Math.abs(o.y + o.h / 2 - (y + h / 2)) < Math.max(24, Math.min(o.h, h) * 0.6)); i++) { x += 24; y += Math.min(h, 60) + 10; }
        // A picture stays inside the page (a big one near the edge used to come out of it on one side).
        if (d.item.type === 'image' && w < props.current.width) x = Math.max(0, Math.min(x, props.current.width - w));
        const it = { ...d.item, x, y: Math.max(0, y) };
        onChange({ ...pg, items: [...(pg.items ?? []), it] }, pg.strokes);
        if (it.type === 'mark') setMarkOpen(it.text ? null : it.id); // a new empty mark opens to write in it
        else setSel({ strokes: [], items: [it] });
      }
    };
    addEventListener('ink-insert', onIns);
    return () => removeEventListener('ink-insert', onIns);
  }, []);

  /** The figure or line under a point (of the layer being written on), to adjust it again. */
  /** Everything readable in a selection: handwriting (recognised), PDF text under it, sticky notes, pictures (OCR). */
  const selectionText = async (sl: { strokes: Stroke[]; items: PageItem[]; area?: { x0: number; y0: number; x1: number; y1: number } }) => {
    const b = sl.area ?? boxOf(sl.strokes, sl.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
    const parts: string[] = [];
    if (sl.strokes.length && hwAvailable()) parts.push(await recognizeStrokes(sl.strokes));
    const pg = props.current.page;
    if (pg.bg && b) parts.push(await pdfText(pg.bg.file, pg.bg.page, props.current.bgWidth ?? props.current.width, b));
    for (const it of sl.items) {
      if (it.type === 'sticky' || it.type === 'link') { if (it.text) parts.push(it.text); continue; }
      if (it.type === 'image' && it.file) { const blob = await getFile(it.file); if (blob) parts.push(await ocr(blob)); }
    }
    return parts.filter(Boolean).join('\n').trim();
  };
  /** A graph of the Shapes tool under the point: on one of its lines, or (inBox) anywhere in its box. */
  const graphAt = (x: number, y: number, inBox: boolean) => {
    const r = 10 / props.current.scale;
    const list = [...props.current.page.strokes].reverse().filter((s) => s.graph && mineLayer(s));
    return list.find((s) => strokeHit(s, x, y, r)) ?? (inBox ? list.find((s) => {
      const g = s.graph!, a = -(g.rot ?? 0), dx = x - g.c[0], dy = y - g.c[1];
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= g.w / 2 + r && Math.abs(ly) <= g.h / 2 + r;
    }) : undefined) ?? null;
  };
  const openGraph = (s: Stroke) => { setShapeEdit(null); setSel(null); setGraphEdit(s); };
  const graphMembers = (s: Stroke) => props.current.page.strokes.filter((x) => x === s || (s.group && x.group === s.group));
  /** The strokes of a graph replaced by new ones, where the graph was (the order of the page stays). */
  const swapGraph = (old: Stroke[], n: Stroke[], list: Stroke[]) => {
    const gone = new Set(old);
    const out: Stroke[] = [];
    let put = false;
    for (const s of list) { if (gone.has(s)) { if (!put) { out.push(...n); put = true; } } else out.push(s); }
    if (!put) out.push(...n);
    return out;
  };
  const shapeAt = (x: number, y: number) => [...props.current.page.strokes].reverse().find((s) => s.shape && s.shape.kind !== 'path' && mineLayer(s) && strokeHit(s, x, y, 10 / props.current.scale));
  /**
   * A closed figure (polygon or ellipse) the point is inside of. With the pen (onlyFree) only a figure that is
   * filled or has nothing written inside: a tap inside a box full of notes stays a dot.
   */
  const shapeInside = (x: number, y: number, onlyFree = false) => {
    const pg = props.current.page;
    const inside = (s: Stroke) => {
      const sh = s.shape!;
      if (sh.kind === 'ellipse') {
        const [[x0, y0], [x1, y1]] = sh.v, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2, r = -(sh.rot ?? 0);
        const dx = (x - cx) * Math.cos(r) - (y - cy) * Math.sin(r), dy = (x - cx) * Math.sin(r) + (y - cy) * Math.cos(r);
        return rx > 0 && ry > 0 && (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
      }
      const v = sh.v;
      if (sh.kind !== 'polygon' || v.length < 4 || v[0][0] !== v[v.length - 1][0] || v[0][1] !== v[v.length - 1][1]) return false;
      let c = false;
      for (let i = 0, j = v.length - 2; i < v.length - 1; j = i++) if ((v[i][1] > y) !== (v[j][1] > y) && x < ((v[j][0] - v[i][0]) * (y - v[i][1])) / (v[j][1] - v[i][1]) + v[i][0]) c = !c;
      return c;
    };
    return [...pg.strokes].reverse().find((s) => {
      if (!s.shape || !mineLayer(s) || !inside(s)) return false;
      if (!onlyFree || s.fill) return true;
      const b = strokeBox(s);
      return !pg.strokes.some((o) => o !== s && !o.shape && (() => { const q = strokeBox(o); return q[0] > b[0] && q[2] < b[2] && q[1] > b[1] && q[3] < b[3]; })());
    });
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    // The system took the pointer back (a palm, a system gesture): what was written stays, but it is not a tap
    // and its position may be meaningless (0, 0 on some devices), so it is never used.
    const cancelled = e.type === 'pointercancel';
    const ft = fingerTap.current;
    if (ft && ft.id === e.pointerId && cancelled) fingerTap.current = null;
    else if (ft && ft.id === e.pointerId) {
      fingerTap.current = null;
      // A finger tap outside the selection ends it (or selects what a drawn circle encloses).
      if (Math.hypot(e.clientX - ft.x, e.clientY - ft.y) < 10 && performance.now() - ft.t < 400) { if (!audioTap(e)) { if (sel) setSel(null); const p0 = toPage(e); const hit = shapeAt(p0.x, p0.y) ?? shapeInside(p0.x, p0.y); const gr = hit ? null : graphAt(p0.x, p0.y, true); const pl = hit || gr ? null : [...(props.current.page.items ?? [])].reverse().find((i) => i.type === 'plane' && p0.x >= i.x && p0.x <= i.x + i.w && p0.y >= i.y && p0.y <= i.y + i.h);
        if (hit) setShapeEdit(hit); else if (gr) openGraph(gr); else if (pl) dispatchEvent(new CustomEvent('plane-edit', { detail: pl.id })); else { const ti = sel ? null : tapItem(p0.x, p0.y); if (ti) selectItem(ti); else circleTap(e); } } }
    }
    const a = active.current;
    if (!a || a.id !== e.pointerId) return;
    active.current = null;
    freeLiveLater();
    if (a.hold) clearInterval(a.hold);
    // 1.9.08: on the tablet, right after a note opened the page is busy (it loads), the checks of the held pen
    // came late and were skipped, and the first figure stayed crooked. The pen events keep their own times: if
    // the pen stood still for 0.8 s before lifting (and the S Pen button was not pressed), the figure is made now.
    if (a.hold && a.mode === 'draw' && !a.shaped && !cancelled && a.stroke && !a.btn && !isSPenDown() && e.timeStamp - (a.lastMoveTs ?? e.timeStamp) >= 780) holdShape(a, performance.now());
    if (a.mode === 'laser') { laser.current = a.trail ?? []; laserLoop(); return; }
    if (a.mode === 'lasso') { clearLive(); finishLasso(a.poly!); return; }
    if (a.mode === 'text') { setTsel((t) => (t ? { ...t, done: true } : t)); return; }
    if (a.mode === 'shape') {
      clearLive();
      const [[sx0, sy0], [sx1, sy1]] = a.poly!;
      if (Math.hypot(sx1 - sx0, sy1 - sy0) < 6 / props.current.scale) {
        const hit = shapeAt(sx0, sy0) ?? shapeInside(sx0, sy0);
        if (hit) { setShapeEdit(hit); return; } // tapping a figure (or inside it) opens it again instead of adding one
        const gr = graphAt(sx0, sy0, true);
        if (gr) { openGraph(gr); return; } // the same for a graph
        // A tap on empty paper: no figure of size zero (it would be invisible and hard to find).
        setShapeEdit(null); render(); return;
      }
      const add = shapeStrokes(a.poly!, true);
      const pg0 = props.current.page;
      if (add.length) {
        let maxY = 0;
        for (const s of add) for (let i = 1; i < s.pts.length; i += 3) maxY = Math.max(maxY, s.pts[i]);
        onChange({ ...pg0, strokes: [...pg0.strokes, ...add] }, pg0.strokes, maxY);
        // A simple figure is ready to adjust: corners, angles and turning handle appear at once.
        if (add.length === 1 && add[0].shape && add[0].shape.kind !== 'path') setShapeEdit(add[0]);
        // A graph: its options (formula, quadrants, waves…) are right there to change.
        else if (add[0].graph) setGraphEdit(add[0]);
      }
      return;
    }
    // The line being drawn stays until the finished one is on the page (two frames later), so the writing
    // never blinks between the two.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!active.current) clearLive(); }));
    const pg = props.current.page;
    // A short tap with the pen on a figure or line: it can be adjusted again (no dot is left).
    if (a.mode === 'draw' && !a.shaped && a.stroke && !cancelled) {
      const p = a.stroke.pts;
      let ext = 0; for (let i = 3; i < p.length; i += 3) ext = Math.max(ext, Math.hypot(p[i] - p[0], p[i + 1] - p[1]));
      if (ext < 4 / props.current.scale && performance.now() - (a.t0 ?? 0) < 400) {
        const hit = shapeAt(p[0], p[1]) ?? shapeInside(p[0], p[1], true);
        // (Not the dotted line being drawn: a tap next to it is its next dot.)
        if (hit && hit !== dashChain.current.merged) { render(); setShapeEdit(hit); return; }
        const gr = graphAt(p[0], p[1], false);
        if (gr) { render(); openGraph(gr); return; }
      }
    }
    if (a.mode === 'draw' && !cancelled) {
      // With stabilisation the line lags behind the pen: finish it exactly where the pen lifted.
      const { x, y } = toPage(e);
      const p = a.stroke!.pts;
      if (!a.shaped && !a.edge && (getTools().stabilize ?? 0) > 0 && Math.hypot(x - p[p.length - 3], y - p[p.length - 2]) > 0.5) p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, p[p.length - 1]);
    }
    if (a.mode === 'erase') {
      if (a.strokes !== a.before) { onChange({ ...pg, strokes: a.strokes }, a.before); afterErase(a.split ?? new Map()); }
      return;
    }
    let maxY = 0;
    for (let i = 1; i < a.stroke!.pts.length; i += 3) maxY = Math.max(maxY, a.stroke!.pts[i]);
    // Gestures with the pen (each can be turned off in Settings → Penna e scrittura → Forme e linee):
    // a zig-zag scribble over writing erases it; going round and round on one spot makes a filled dot.
    if (a.mode === 'draw' && !a.shaped && a.stroke!.tool !== 'highlighter' && a.stroke!.tool !== 'tape') {
      if (getShapePref('scribble') && isScribble(a.stroke!)) {
        const gone = new Set(scribbled(a.stroke!, pg.strokes.filter(mineLayer)));
        if (gone.size) { onChange({ ...pg, strokes: pg.strokes.filter((s) => !gone.has(s)) }, pg.strokes); dashChain.current.strokes = []; afterErase(new Map()); tip('scribble', $t("Uno scarabocchio a zig-zag sopra la scrittura la cancella. Se non lo vuoi, si spegne in Impostazioni > Strumenti e forme.")); return; }
      }
      if (getShapePref('arrows')) {
        // An arrow in one go, a line and then its head (a V, or two short strokes), straight or curved.
        const ah = handArrow(a.stroke!, pg.strokes.filter(mineLayer));
        if (ah) {
          const gone = new Set(ah.remove), at = pg.strokes.findIndex((x) => gone.has(x));
          const kept = pg.strokes.filter((x) => !gone.has(x));
          // The arrow takes the place of the line it came from (same layer order), or goes on top.
          const next = at >= 0 ? [...kept.slice(0, at), ah.add, ...kept.slice(at)] : [...kept, ah.add];
          onChange({ ...pg, strokes: next }, pg.strokes); dashChain.current.strokes = []; haptic(); tip('arrow', $t("La punta disegnata a mano ha trasformato la linea in una freccia precisa: toccala per curvarla o cambiare la punta.")); return;
        }
      }
      if (getShapePref('dot')) {
        const dot = asDot(a.stroke!, pg.strokes);
        if (dot) { onChange({ ...pg, strokes: [...pg.strokes, dot] }, pg.strokes, maxY); dashChain.current.strokes = []; return; }
      }
    }
    // A row of short dashes (or dots) along a line becomes one neat dashed (or dotted) line.
    const ch = dashChain.current;
    if (a.mode === 'draw' && !a.shaped && getShapePref('dashes')) {
      const stillThere = ch.merged ? pg.strokes.includes(ch.merged) : ch.strokes.every((s) => pg.strokes.includes(s));
      if (!stillThere) { ch.strokes = []; ch.merged = null; }
      const tidy = extendDashes(ch, a.stroke!, performance.now());
      if (tidy) {
        const drop = new Set<Stroke>([...ch.strokes, ...(ch.merged ? [ch.merged] : [])]);
        ch.merged = tidy;
        onChange({ ...pg, strokes: [...pg.strokes.filter((s) => !drop.has(s)), tidy] }, pg.strokes, maxY);
        // Ready to move or adjust (writing on hides the handles; going on along the line makes it longer).
        setShapeEdit(tidy);
        haptic();
        tip('dashes', $t("Una fila di trattini o puntini diventa una linea tratteggiata precisa; continuando lungo la linea si allunga."));
        return;
      }
    } else { ch.strokes = []; ch.merged = null; }
    onChange({ ...pg, strokes: [...pg.strokes, a.stroke!] }, pg.strokes, maxY);
    if (a.shaped && a.stroke!.shape) setShapeEdit(a.stroke!);
    if (a.mode === 'draw' && a.stroke!.tool !== 'highlighter' && a.stroke!.tool !== 'tape') noteStroke(a.stroke!);
  };

  return (
    <div ref={sheet} data-page={page.id} data-w={width} data-h={height} className={textSel && page.bg ? 'ink-sheet tsel' : 'ink-sheet'} style={{ width: cssW, height: cssH, ...(page.bg && !page.ext ? { background: '#fff' } : paperStyle(paper, scale, { w: bgWidth ?? width, h: height - (page.ext?.b ?? 0) }, page.tpl)) }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => e.preventDefault()}>
      <div ref={loWrap} className="ink-lo" aria-hidden>
        {page.bg && <canvas ref={loPdf} className="lo-pdf" />}
        <canvas ref={loInk} className="lo-ink" />
      </div>
      {page.bg && <canvas ref={pdf} className="ink-canvas" />}
      {page.bg && <canvas ref={hl} className="ink-canvas hl" />}
      {!!(page.items?.length) && <Items moving={!!(preview && sel)} auto={auto} items={preview && sel ? (page.items ?? []).map((it) => { const k = sel.items.findIndex((x) => x.id === it.id); return k >= 0 ? preview.items[k] : it; }) : textEdit ? page.items!.filter((it) => it.id !== textEdit.id) : page.items!} scale={scale} />}
      <canvas ref={shown} className="ink-canvas" />
      <canvas ref={base} className="ink-canvas" />
      <canvas key={liveKey} ref={live} className="ink-canvas live" />
      {markOpen && (() => { const it = (page.items ?? []).find((i) => i.id === markOpen); return it ? (
        <MarkPopover item={it} scale={scale} pageW={cssW} onChange={(p) => updateMark(it.id, p)} onDelete={() => { updateMark(it.id, null); setMarkOpen(null); }} onClose={() => setMarkOpen(null)}
          onFix={it.word && !missingChars(it.word.suggested.replace(/\s+/g, '')).length ? () => { fixWord(it); setMarkOpen(null); } : null} />
      ) : null; })()}
      {textEdit && <TextBoxEditor key={textEdit.id} item={textEdit} scale={scale} pageW={width} pageH={height} auto={auto}
        onSave={(it) => saveText(textEdit.id, it)} onClose={() => setTextEdit(null)} />}
      {tableEdit && (
        <TableEditor item={tableEdit} onClose={() => setTableEdit(null)}
          onSave={(it) => { const pg = props.current.page; onChange({ ...pg, items: (pg.items ?? []).map((x) => (x.id === it.id ? it : x)) }, pg.strokes); setSel(null); }}
          onGraph={(pl) => { const pg = props.current.page; onChange({ ...pg, items: [...(pg.items ?? []), pl] }, pg.strokes); }} />
      )}
      {tidy && (
        <div className="tidy-bar" role="dialog" aria-label={$t("Anteprima")} onPointerDown={(e) => e.stopPropagation()}>
          <span>{$t("Anteprima: {0}", [tidy.label.toLowerCase()])}</span>
          <button className="chip" onClick={() => tidyDone(false)}>{$t("Annulla")}</button>
          <button className="chip on" onClick={() => tidyDone(true)}>{$t("Applica")}</button>
        </div>
      )}
      {tableSpot && (
        <>
          <div className="table-spot" style={{ left: tableSpot.box.x0 * scale - 6, top: tableSpot.box.y0 * scale - 6, width: (tableSpot.box.x1 - tableSpot.box.x0) * scale + 12, height: (tableSpot.box.y1 - tableSpot.box.y0) * scale + 12 }} />
          <span className="math-spot table-chip" style={{ left: Math.max(0, Math.min(tableSpot.box.x0 * scale, cssW - (tablePoints(tableSpot.rows).length >= 2 ? 330 : 220))), top: tableSpot.box.y0 * scale - 44 < 0 ? Math.min(cssH - 44, tableSpot.box.y1 * scale + 8) : tableSpot.box.y0 * scale - 44 }} onPointerDown={(e) => e.stopPropagation()}>
            <button onClick={() => makeTable()}><Table2 size={16} /> {$t("Trasforma in tabella")}</button>
            {tablePoints(tableSpot.rows).length >= 2 && <button onClick={() => makeTable(true)}><LineChart size={16} /> {$t("Fai il grafico")}</button>}
            <button onClick={() => setTableSpotState(null)} aria-label={$t("No, grazie")}><X size={15} /></button>
          </span>
        </>
      )}
      {resChip && (() => {
        const bs = resChip.strokes.map(strokeBox);
        const x1 = Math.max(...bs.map((b) => b[2])), y0 = Math.min(...bs.map((b) => b[1]));
        return (
          <div className="math-spot res-chip" role="group" aria-label={$t("Risultato scritto")}
            style={{ left: Math.max(0, Math.min(x1 * scale + 6, cssW - (resChip.alt ? 190 : 44))), top: Math.max(0, y0 * scale - 4) }}
            onPointerDown={(e) => e.stopPropagation()}>
            <button onClick={removeResult} title={$t("Torna com’era")} aria-label={$t("Torna com’era")}><Undo2 size={15} /></button>
            {resChip.alt && resChip.shown && (() => {
              // Fraction or number: a small switch on the result; the one written is lit.
              const fr = isFractionForm(resChip.shown) ? resChip.shown : resChip.alt, num = fr === resChip.shown ? resChip.alt : resChip.shown;
              return (
                <span className="res-form" role="radiogroup" aria-label={$t("Risultato come")}>
                  <button role="radio" aria-checked={resChip.shown === fr} className={resChip.shown === fr ? 'on' : ''} onClick={resChip.shown === fr ? undefined : swapResult} title={$t("In frazione")}>{fr}</button>
                  <button role="radio" aria-checked={resChip.shown === num} className={resChip.shown === num ? 'on' : ''} onClick={resChip.shown === num ? undefined : swapResult} title={$t("In numero")}>{num}</button>
                </span>
              );
            })()}
          </div>
        );
      })()}
      {spot && (
        <div className="math-spot two" style={{ left: Math.max(0, Math.min(spot.box.x1 * scale - 60, cssW - 250)), top: spot.box.y0 * scale > 46 ? spot.box.y0 * scale - 44 : spot.box.y1 * scale + 8 }}
          onPointerDown={(e) => e.stopPropagation()} role="group" aria-label={$t("Risolvi l’esercizio")}>
          <Calculator size={16} />
          <button onClick={() => void solveSpot('steps')} title={$t("Un passaggio alla volta, il risultato alla fine")}>{$t("Passo per passo")}</button>
          <button className="primary" onClick={() => void solveSpot('result')} title={$t("Il risultato scritto subito con la tua grafia")}>{$t("Risultato")}</button>
        </div>
      )}
      {tsel && (
        <div className="tsel-layer" aria-hidden>
          {selRects(tsel.words, tsel.a, tsel.b).map((r, i) => <i key={i} style={{ left: r.x0 * scale, top: r.y0 * scale, width: (r.x1 - r.x0) * scale, height: (r.y1 - r.y0) * scale }} />)}
        </div>
      )}
      {tsel?.done && (() => {
        const rs = selRects(tsel.words, tsel.a, tsel.b);
        const top = Math.min(...rs.map((r) => r.y0)), bottom = Math.max(...rs.map((r) => r.y1)), left = Math.min(...rs.map((r) => r.x0));
        return <TextMarkBar x={left * scale} y={top * scale} below={bottom * scale} maxX={cssW}
          onMark={applyMark}
          onCopy={async () => { const t = selText(tsel.words, tsel.a, tsel.b); try { await navigator.clipboard.writeText(t); toast($t("Testo copiato")); } catch { setTextRes({ busy: false, text: t }); } setTsel(null); }}
          onSticky={() => { const t = selText(tsel.words, tsel.a, tsel.b); dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId: props.current.page.id, item: { id: uid(), type: 'sticky', color: '#fff3a3', text: t, x: 0, y: 0, w: 260, h: 160 } } })); setTsel(null); }}
          onClose={() => setTsel(null)} />;
      })()}
      {pasteSpot && !sel && (
        <button className="paste-here" style={{ left: pasteSpot.x * scale, top: pasteSpot.y * scale, ...(pasteSpot.y * scale < 60 ? { transform: "translate(-50%, 30%)" } : {}) }} onPointerDown={(e) => e.stopPropagation()}
          onClick={() => { const r = sheet.current!.getBoundingClientRect(); const at = [r.left + pasteSpot.x * scale, r.top + pasteSpot.y * scale]; setPasteSpot(null); dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId: props.current.page.id, paste: true, at } })); }}>
          <ClipboardPaste size={16} /> {$t("Incolla qui")}
        </button>
      )}
      {sel && (
        <SelectionBox scale={scale} strokes={sel.strokes} items={sel.items} area={!sel.strokes.length && !sel.items.length ? sel.area : undefined}
          // Only moved strokes: drawn straight away, without making the whole page again (React) at every move.
          onPreview={(st, it) => { if (it.length) setPreview({ strokes: st, items: it }); else showMoving(sel.strokes, st); }}
          onCommit={(st, it, keep) => replaceSel(st, it, keep)}
          onAdd={(st, it) => replaceSel(st, it, false, true)}
          drawGhost={(ctx, st) => drawAll(ctx, st, props.current.auto, props.current.layers)}
          onMoveTo={(pageId, st, it) => {
            // 1.9.08: taken off this page and put on the other one; on the same note one Annulla brings both back.
            const pg = props.current.page, gone = new Set(sel.strokes), ids = new Set(sel.items.map((i) => i.id));
            const rest = (pg.items ?? []).filter((i) => !ids.has(i.id));
            setSel(null); setPreview(null);
            withUndoGroup(() => {
              onChange({ ...pg, strokes: pg.strokes.filter((s) => !gone.has(s)), items: rest.length ? rest : undefined }, pg.strokes);
              dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId, moved: { strokes: st, items: it } } }));
            });
          }}
          onGraph={!sel.items.length && sel.strokes.length && sel.strokes.every((x) => x.graph && (x.group ?? x) === (sel.strokes[0].group ?? sel.strokes[0])) ? () => openGraph(sel.strokes[0]) : undefined}
          onLink={(excerpt) => {
            if (!linkInfo) { notify($t("Questa pagina non si può collegare: apri la nota dall’elenco e riprova.")); return; }
            const b = sel.area ?? boxOf(sel.strokes, sel.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
            setLinkClipboard({ target: { note: linkInfo.note, page: linkInfo.page, x: b?.x1, y: b?.y0 }, label: linkInfo.label });
            if (excerpt) setClip(sel.strokes, sel.items);
            void notify(excerpt ? $t("Estratto copiato. In un'altra nota: Inserisci > Incolla estratto con collegamento.") : $t("Collegamento copiato. In un'altra nota: Inserisci > Incolla collegamento."));
          }}
          onCard={async () => {
            // The circled part becomes the answer (handwriting kept as it is, plus its text); the question is typed.
            const b = boxOf(sel.strokes, sel.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
            const parts: string[] = [];
            try {
              if (sel.strokes.length && hwAvailable()) parts.push(await recognizeStrokes(sel.strokes));
              const pg = props.current.page;
              if (pg.bg && (sel.area ?? b)) parts.push(await pdfText(pg.bg.file, pg.bg.page, props.current.bgWidth ?? props.current.width, (sel.area ?? b)!));
              for (const it of sel.items) if ((it.type === 'sticky' || it.type === 'link') && it.text) parts.push(it.text);
            } catch { /* the card can still be written by hand */ }
            const text = parts.filter(Boolean).join('\n').trim();
            const area = sel.area ?? b;
            const imagePng = area ? await capture(sel.strokes, area).catch(() => undefined) : undefined;
            const { newCardFrom } = await import('./Deck');
            newCardFrom({ kind: 'basic', back: text, imagePng, backInk: sel.strokes.map((s) => ({ ...s, pts: [...s.pts] })),
              src: linkInfo ? { note: linkInfo.note, page: linkInfo.page, x: b?.x0, y: b?.y0, label: linkInfo.label } : undefined });
          }}
          onAssist={async (mode) => {
            // The text of the selection (handwriting read, PDF text, notes, pictures) for Gemma.
            toast($t("Leggo la selezione…"));
            let text = '';
            try { text = await selectionText(sel); } catch { /* none */ }
            // 1.9.07: scribbles read as «VVVI»: the AI answered like a chat («incolla il testo…»). A selection with no real
            // word (two letters or more, with a vowel) is not sent.
            const real = (text.match(/[\p{L}]{2,}/gu) ?? []).filter((w) => /[aeiouàèéìòóù]/i.test(w) && !/^(.)\1+$/i.test(w));
            if (text && real.length < 2 && mode !== 'traduci') { notify($t("Non riesco a leggere la scrittura selezionata: prova a scrivere più chiaro o a selezionare meno.")); return; }
            if (!text) { notify(sel.strokes.length && !hwAvailable() ? $t("Per leggere la scrittura a mano serve il riconoscimento della scrittura (Impostazioni > Funzioni).") : $t("Nella selezione non ho trovato testo da leggere.")); return; }
            dispatchEvent(new CustomEvent('ai-assist', { detail: { mode, text, note: linkRef.current?.note } }));
          }}
          onText={async () => {
            setTextRes({ busy: true, text: '' });
            try {
              const found = await selectionText(sel);
              setTextRes({ busy: false, text: found || (sel.strokes.length && !hwAvailable() ? $t("Il riconoscimento della scrittura a mano funziona nell’app Android (il testo riconosciuto si vede poi anche qui).") : $t("Nessun testo trovato.")) });
            } catch (e) { setTextRes({ busy: false, text: e instanceof Error ? e.message : String(e) }); }
          }}
          onReflow={sel.strokes.length > 1 ? async () => {
            const W = props.current.width, margin = 40;
            const i = await choose($t("Riadatta la scrittura a una larghezza"), [{ label: $t("Tutta la pagina") }, { label: $t("Metà pagina") }, { label: $t("Un terzo di pagina") }]);
            if (i == null) return;
            const { reflow } = await import('../reflow');
            showTidy(reflow(sel.strokes, (W - 2 * margin) / [1, 2, 3][i]), $t("Scrittura riadattata"));
          } : undefined}
          onAlign={sel.strokes.length ? async () => {
            // Straighten and line up; on Android the lines are also read, so list markers become digital.
            let texts: string[] | undefined;
            if (hwAvailable()) { try { texts = (await recognizeLines(sel.strokes)).map((c) => c[0] ?? ''); } catch { /* without */ } }
            showTidy(alignWriting(sel.strokes, texts), $t("Scrittura allineata"));
          } : undefined}
          onWords={sel.strokes.length && hwAvailable() ? () => { void wordCheck(sel.strokes); } : undefined}
          onNeat={sel.strokes.length && hwAvailable() ? async () => {
            if (!hasFont()) { notify($t("Prima crea il tuo carattere: Impostazioni > Funzioni > Il mio carattere. Scrivi una volta ogni lettera, poi l’app potrà riscrivere i tuoi appunti in bella.")); return; }
            toast($t("Riscrivo in bella…"));
            try {
              const r = await rewriteNeatly(sel.strokes);
              if (r.done) showTidy(r.strokes, $t("Riscritto in bella"));
              if (r.missing.length) notify($t("Mancano queste lettere nel tuo carattere: {0}. Aggiungile in Impostazioni > Funzioni > Il mio carattere; le righe che le usano sono rimaste com’erano.", [r.missing.join(' ')]));
            } catch (e) { notify(e instanceof Error ? e.message : String(e)); }
          } : undefined}
          onOrder={(to) => {
            // The selected writing, shapes and objects go above (drawn last) or below (drawn first) the rest.
            const pg = props.current.page, ss = new Set(sel.strokes), si = new Set(sel.items.map((i) => i.id));
            const inS = pg.strokes.filter((s) => ss.has(s)), outS = pg.strokes.filter((s) => !ss.has(s));
            const its = pg.items ?? [], inI = its.filter((i) => si.has(i.id)), outI = its.filter((i) => !si.has(i.id));
            const strokes = to === 'front' ? [...outS, ...inS] : [...inS, ...outS];
            const items = to === 'front' ? [...outI, ...inI] : [...inI, ...outI];
            if (strokes.every((s, i) => s === pg.strokes[i]) && items.every((x, i) => x === its[i])) return;
            onChange({ ...pg, strokes, items: items.length ? items : pg.items }, pg.strokes);
            undoable(to === 'front' ? $t("Portato avanti") : $t("Portato dietro"));
          }}
          onSolve={async () => {
            const b = sel.area ?? boxOf(sel.strokes, sel.items.map((i) => ({ x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h })));
            if (!b) return;
            const image = await capture(sel.strokes, b);
            const strokes = sel.strokes;
            setSel(null);
            // The calculator opens at once with the picture; the writing is read as a calculation meanwhile (it can
            // take a while with Gemma, or the first time) and fills the calculation when ready.
            const reading = strokes.length && hwAvailable() ? uid() : undefined;
            dispatchEvent(new CustomEvent('open-calc', { detail: { image, text: '', reading } }));
            if (!reading) return;
            const text = await Promise.race([recognizeMath(strokes).catch(() => ''), new Promise<string>((r) => setTimeout(() => r(''), 20000))]);
            dispatchEvent(new CustomEvent('calc-read', { detail: { reading, text } }));
          }}
          onEditText={async (it) => {
            if (it.type === 'table') { setTableEdit(it); return; }
            if (isTextBox(it)) { openText(it); return; }
            const t = await ask($t("Testo del post-it"), it.text ?? ''); if (t !== null) replaceSel(sel.strokes, sel.items.map((x) => (x.id === it.id ? { ...x, text: t } : x)), true);
          }}
          onClose={() => setSel(null)} />
      )}
      {mag.on && mag.pageId === page.id && (
        <Magnifier pageW={width} pageH={height} scale={scale} strokes={page.strokes} layers={layers} layer={activeLayer} auto={auto}
          onStroke={(st) => { const pg = props.current.page; onChange({ ...pg, strokes: [...pg.strokes, st] }, pg.strokes); }} />
      )}
      {textRes && (
        <TextResult res={textRes} onClose={() => setTextRes(null)}
          onSticky={(text) => { dispatchEvent(new CustomEvent('ink-insert', { detail: { pageId: props.current.page.id, item: { id: uid(), type: 'sticky', color: '#cdeffd', text, x: 0, y: 0, w: 260, h: 160 } } })); setTextRes(null); }}
          onAppend={(text) => { if (linkRef.current) dispatchEvent(new CustomEvent('append-text', { detail: { note: linkRef.current.note, text } })); setTextRes(null); }} />
      )}
      {shapeEdit && (
        <ShapeEditor scale={scale} stroke={shapeEdit}
          snapPts={page.strokes.filter((s) => s !== shapeEdit && s.shape && s.shape.kind !== 'path' && s.shape.kind !== 'ellipse').flatMap((s) => s.shape!.v)}
          snapLines={page.strokes.filter((s) => s !== shapeEdit && s.shape && s.shape.kind !== 'path').map((s) => { const q: Pt[] = []; for (let i = 0; i < s.pts.length; i += 3) q.push([s.pts[i], s.pts[i + 1]]); return q; })}
          onPreview={(n) => showMoving([shapeEdit], [n])}
          onCommit={(n) => { const pg = props.current.page; onChange({ ...pg, strokes: pg.strokes.map((s) => (s === shapeEdit ? n : s)) }, pg.strokes); setShapeEdit(n); }}
          onClose={() => { setShapeEdit(null); endMoving(); }} />
      )}
      {graphEdit && graphEdit.graph && (() => {
        const members = graphMembers(graphEdit);
        return (
          <GraphEditor key={graphEdit.group ?? 'g'} scale={scale} strokes={[graphEdit, ...members.filter((x) => x !== graphEdit)]}
            onPreview={(n) => showMoving(members, n)}
            onCommit={(n) => { const pg = props.current.page; onChange({ ...pg, strokes: swapGraph(graphMembers(graphEdit), n, pg.strokes) }, pg.strokes); setGraphEdit(n[0] ?? null); }}
            onClose={() => { setGraphEdit(null); if (moving.current) endMoving(); else render(); }} />
        );
      })()}
    </div>
  );
}

/** A fraction drawn by hand: a long, flat stroke with writing above it and below it. */
function fractionLike(strokes: Stroke[]): boolean {
  const bs = strokes.map(strokeBox);
  return bs.some((b) => {
    const w = b[2] - b[0], h = b[3] - b[1];
    if (w < 12 || h > w * 0.18) return false;
    const over = (q: number[]) => q[2] > b[0] && q[0] < b[2];
    const up = bs.some((q) => q !== b && over(q) && q[3] <= b[1] + h + 2);
    const down = bs.some((q) => q !== b && over(q) && q[1] >= b[3] - h - 2);
    return up && down;
  });
}

/** A shape changed by the pen still pressed after it formed: a straight line's end follows the pen (snapping to
 *  level / upright / 45°); a curve's end follows; a figure is scaled and turned around its centre. */
function reshapeLive(sh: Shape, from: [number, number], to: [number, number], snap: boolean): Shape {
  if (sh.kind === 'line') {
    const v = sh.v.map((p) => [p[0], p[1]] as [number, number]);
    const end: [number, number] = [to[0], to[1]];
    v[v.length - 1] = v.length === 2 && snap ? snapLine(v[0], end) : end;
    return { ...sh, v };
  }
  const xs = sh.v.map((p) => p[0]), ys = sh.v.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const d0 = Math.hypot(from[0] - cx, from[1] - cy), d1 = Math.hypot(to[0] - cx, to[1] - cy);
  if (d0 < 4) return sh;
  const k = Math.max(0.2, Math.min(5, d1 / d0));
  let turn = Math.atan2(to[1] - cy, to[0] - cx) - Math.atan2(from[1] - cy, from[0] - cx);
  if (sh.kind === 'ellipse') {
    // 1.9.04: an ellipse grows and shrinks the same on every side of its centre, and its axes stay as they were
    // drawn (it no longer turns with the pen): to turn it there is the handle above it.
    const v = sh.v.map(([px, py]) => [cx + (px - cx) * k, cy + (py - cy) * k] as [number, number]);
    void turn;
    return { ...sh, v };
  }
  // Snap the turn to the page's straight angles when close.
  if (snap) { const deg = (turn * 180) / Math.PI; const r = Math.round(deg / 90) * 90; if (Math.abs(deg - r) < 4) turn = (r * Math.PI) / 180; }
  const co = Math.cos(turn), si = Math.sin(turn);
  return { ...sh, v: sh.v.map(([px, py]) => { const dx = (px - cx) * k, dy = (py - cy) * k; return [cx + dx * co - dy * si, cy + dx * si + dy * co] as [number, number]; }) };
}
