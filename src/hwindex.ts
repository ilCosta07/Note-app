// Handwriting → searchable text, in the background (Android: ML Kit on the device).
// Works for every note, not only the one open: notes are queued when they are closed, and at start-up the
// app catches up with pages written before (or on another device). The result is stored in page.hw,
// which the search reads — and which syncs, so the PC can find handwriting recognised on the tablet.
import { useEffect, useState } from 'react';
import { db, normInk, openNote, saveNote, scanNotes, type InkBlock, type Note } from './db';
import { hwAvailable, recognizeStrokes } from './textrec';

export interface HwStatus { state: 'off' | 'idle' | 'working' | 'error'; done: number; left: number; msg?: string }
let status: HwStatus = { state: 'idle', done: 0, left: 0 };
const set = (s: Partial<HwStatus>) => { status = { ...status, ...s }; dispatchEvent(new Event('hw-status')); };
export const getHwStatus = () => (hwAvailable() ? status : { ...status, state: 'off' as const });
export function useHwStatus() {
  const [s, setS] = useState(getHwStatus());
  useEffect(() => { const f = () => setS(getHwStatus()); addEventListener('hw-status', f); return () => removeEventListener('hw-status', f); }, []);
  return s;
}

// 1.9.07: reading the writing of a long note ran while the user scrolled (groupLines on every page): scrolling
// went at 20 frames a second. Now each page waits until hands have been still for a moment.
let lastInput = 0;
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'scroll', 'keydown'])
  addEventListener(ev, () => { lastInput = performance.now(); }, { capture: true, passive: true });
/** Resolves once there has been no touch, scroll or key for `ms`, at an idle moment of the page. */
export async function waitQuiet(ms = 1200) {
  for (;;) {
    const left = lastInput + ms - performance.now();
    if (left <= 0) break;
    await new Promise((r) => setTimeout(r, left + 20));
  }
  await new Promise<void>((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 1000 }) : setTimeout(r, 0)));
}

/** Fingerprint of a page's writing: when it changes, the page is read again. */
export const hwSig = (p: { strokes: { pts: number[] }[] }) => `${p.strokes.length}:${p.strokes[p.strokes.length - 1]?.pts.length ?? 0}`;

const queue = new Set<string>();
let timer = 0, running = false, openId: string | null = null;

/** The editor tells which note is open: that one is read by the editor itself. */
export function setOpenNote(id: string | null) { openId = id; if (id === null) schedule(); }
export function queueHw(id: string) { if (!hwAvailable()) return; queue.add(id); set({ left: queue.size }); schedule(); }
function schedule(ms = 2500) { clearTimeout(timer); timer = window.setTimeout(() => void run(), ms); }

/** Reads the pages of a note whose writing changed. Returns the note with page.hw filled, or null if nothing changed. */
export async function recognizeNote(n: Note): Promise<Note | null> {
  let changed = false;
  const blocks = [];
  for (const b of n.blocks) {
    if (b.type !== 'ink') { blocks.push(b); continue; }
    const nb = normInk(b as InkBlock);
    const pages = [];
    for (const p of nb.pages) {
      const sig = hwSig(p);
      if (p.hwSig === sig) { pages.push(p); continue; }
      if (p.strokes.length) await waitQuiet();
      const text = p.strokes.length ? await recognizeStrokes(p.strokes) : '';
      pages.push({ ...p, hw: text, hwSig: sig });
      changed = true;
    }
    blocks.push({ ...nb, pages });
  }
  return changed ? { ...n, blocks } : null;
}

async function run() {
  if (running || !hwAvailable()) return;
  running = true;
  try {
    for (const id of Array.from(queue)) {
      if (id === openId) continue;
      await waitQuiet();
      queue.delete(id);
      set({ state: 'working', left: queue.size });
      const raw = await db.notes.get(id);
      if (!raw || raw.deletedAt || raw.purged) continue;
      let note: Note;
      try { note = await openNote(raw); } catch { continue; } // locked secure note: later
      const done = await recognizeNote(note);
      if (!done) continue;
      // Someone may have edited the note meanwhile: only fill the pages whose writing is still the same.
      const now = await db.notes.get(id);
      if (!now || id === openId) { queue.add(id); continue; }
      const cur = await openNote(now);
      const byId = new Map(done.blocks.flatMap((b) => (b.type === 'ink' ? normInk(b as InkBlock).pages : [])).map((p) => [p.id, p]));
      const merged: Note = { ...cur, blocks: cur.blocks.map((b) => {
        if (b.type !== 'ink') return b;
        const nb = normInk(b as InkBlock);
        return { ...nb, pages: nb.pages.map((p) => { const r = byId.get(p.id); return r && r.hwSig === hwSig(p) ? { ...p, hw: r.hw, hwSig: r.hwSig } : p; }) };
      }) };
      await saveNote(merged);
      set({ done: status.done + 1 });
    }
    set({ state: 'idle', left: queue.size, msg: undefined });
  } catch (e) {
    set({ state: 'error', msg: e instanceof Error ? e.message : String(e) });
  } finally {
    running = false;
  }
}

/** At start-up: every note with handwriting not read yet goes in the queue. */
export async function catchUpHw() {
  if (!hwAvailable()) return;
  await waitQuiet(2000);
  // One note at a time: at start-up the notes are never all in memory together.
  const pending = await scanNotes((n) => !n.deletedAt && !n.purged && !n.enc && n.blocks.some((b) => b.type === 'ink' && normInk(b as InkBlock).pages.some((p) => p.strokes.length && p.hwSig !== hwSig(p))) && n.id);
  for (const id of pending) queue.add(id);
  set({ left: queue.size });
  schedule(6000);
}

/** Settings → "Rileggi tutta la scrittura a mano": forget the old results and read everything again. */
export async function rereadAllHw() {
  for (const id of await scanNotes((n) => !n.deletedAt && !n.purged && !n.enc && n.blocks.some((b) => b.type === 'ink') && n.id)) queue.add(id);
  // Clearing the fingerprints makes every page count as changed.
  for (const id of queue) {
    const raw = await db.notes.get(id);
    if (!raw) continue;
    const blocks = raw.blocks.map((b) => (b.type !== 'ink' ? b : { ...normInk(b as InkBlock), pages: normInk(b as InkBlock).pages.map((p) => ({ ...p, hwSig: undefined })) }));
    await db.notes.put({ ...raw, blocks });
  }
  set({ left: queue.size, state: 'idle' });
  schedule(500);
}

/** A quick test from Settings: recognises a word written by the app itself ("ciao"), downloading the model if needed. */
export async function testHw(): Promise<string> {
  // A plain "ciao" written as strokes (page units, rough letter shapes).
  const pt = (pts: number[][]) => ({ tool: 'pen' as const, color: '#000', size: 2, pressure: false, pts: pts.flatMap(([x, y]) => [x, y, 0.5]) });
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => { const o: number[][] = []; for (let a = a0; a <= a1; a += 0.25) o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); return o; };
  const strokes = [
    pt(arc(20, 30, 10, 0.6, 5.7)), // c
    pt([[38, 22], [38, 40]]), pt([[38, 14], [38, 15]]), // i
    pt([...arc(56, 31, 9, 0, 6.3), [65, 22], [65, 40]]), // a
    pt(arc(82, 31, 9, 0, 6.4)), // o
  ];
  return recognizeStrokes(strokes as never);
}
