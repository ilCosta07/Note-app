// The app's side of the drawing worker (inkworker.ts): pages ask for a picture of their strokes and get it
// back a moment later, without stopping the app. Where workers or OffscreenCanvas are missing, or the
// worker fails, `inkWorkerOn()` is false and pages draw on the main thread as before.
import type { FromWorker, ToWorker } from './inkworker';
import type { Layer, Stroke, View } from './inkdraw';
import { packedStrokes } from './db';

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
/** The worker answered at least once; until then a watchdog turns it off if it never does (e.g. blocked by the page's origin). */
let heard = false, watch = 0;
const waiting = new Map<number, (b: ImageBitmap | null) => void>();
/** What the worker holds for each page (the same array = nothing to send). */
const sent = new Map<string, Stroke[]>();

function get(): Worker | null {
  if (broken) return null;
  if (worker) return worker;
  try {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('no OffscreenCanvas');
    // Tests can turn it off, to compare with drawing on the main thread.
    if (localStorage.getItem('inkWorker') === '0') throw new Error('off');
    worker = new Worker(new URL('./inkworker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      heard = true; clearTimeout(watch);
      const f = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.err) console.warn('[ink worker]', e.data.err);
      f?.(e.data.bmp ?? null);
    };
    worker.onerror = (e) => { console.warn('[ink worker] off:', e.message); stop(); };
  } catch { broken = true; worker = null; }
  return worker;
}
function stop() {
  broken = true;
  worker?.terminate(); worker = null;
  sent.clear();
  for (const f of waiting.values()) f(null);
  waiting.clear();
}

export const inkWorkerOn = () => !!get();
/** Drawings not back yet (the tests wait for 0 to measure how long a sharp redraw takes). */
export const inkPending = () => waiting.size;
(globalThis as { __inkPending?: () => number }).__inkPending = inkPending;

/** Send the page's strokes, or only the new ones when strokes were just added at the end (writing). */
function sync(w: Worker, key: string, strokes: Stroke[]) {
  const old = sent.get(key);
  if (old === strokes) return;
  if (old && old.length && strokes.length > old.length && strokes[0] === old[0] && strokes[old.length - 1] === old[old.length - 1]) {
    w.postMessage({ t: 'add', key, strokes: strokes.slice(old.length) } satisfies ToWorker);
  } else {
    // A whole page goes in the packed form the notes are saved in (one block of numbers, usually ready already):
    // copying thousands of stroke objects to the worker took tens of milliseconds per page on a tablet.
    const k = strokes.length > 8 ? packedStrokes(strokes) : null;
    w.postMessage((k ? { t: 'setp', key, pts: k.pts, lens: k.lens, meta: k.meta } : { t: 'set', key, strokes }) satisfies ToWorker);
  }
  sent.set(key, strokes);
}

/**
 * A picture of `strokes`, w × h device pixels, drawn with the transform m (page units → pixels).
 * Resolves to null when the drawing was replaced by a newer one of the same page, or the worker failed.
 * prio: how far the page is from the screen (0 = on screen, drawn first).
 */
export function renderInWorker(key: string, slot: string, strokes: Stroke[], o: { w: number; h: number; m: [number, number, number, number, number, number]; auto: string; layers: Layer[]; view?: View; tapes: Stroke[]; prio: number }): Promise<ImageBitmap | null> {
  const w = get();
  if (!w) return Promise.resolve(null);
  try {
    sync(w, key, strokes);
    const id = nextId++;
    if (!heard && !watch) watch = window.setTimeout(() => { if (!heard) { console.warn('[ink worker] off: no answer'); stop(); } }, 5000);
    const p = new Promise<ImageBitmap | null>((res) => waiting.set(id, res));
    w.postMessage({ t: 'render', id, key, slot, ...o } satisfies ToWorker);
    return p;
  } catch (e) {
    console.warn('[ink worker] off:', e);
    stop();
    return Promise.resolve(null);
  }
}

/** The page left the screen for good (closed note): the worker forgets its strokes. */
export function dropInWorker(key: string) {
  if (!sent.has(key)) return;
  sent.delete(key);
  worker?.postMessage({ t: 'drop', key } satisfies ToWorker);
}
