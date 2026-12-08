// Draws handwritten pages away from the app's main thread (1.9.04). Drawing a page full of writing again
// after a zoom or when it scrolls in took up to a second on a tablet, and the whole app stood still meanwhile:
// here it is drawn on an OffscreenCanvas while zooming, scrolling and writing go on, and the picture is
// handed back when it is ready. The strokes of each page are kept here, so only what changed is sent.
import { drawAll, revealedTapes, type Layer, type Stroke, type View } from './inkdraw';

export type ToWorker =
  | { t: 'set'; key: string; strokes: Stroke[] }
  | { t: 'setp'; key: string; pts: Float64Array | Float32Array; lens: Uint32Array; meta: string }
  | { t: 'add'; key: string; strokes: Stroke[] }
  | { t: 'drop'; key: string }
  | { t: 'render'; id: number; key: string; slot: string; w: number; h: number; m: [number, number, number, number, number, number]; auto: string; layers: Layer[]; view?: View; tapes: Stroke[]; prio: number };
export type FromWorker = { id: number; bmp?: ImageBitmap; err?: string };

const pages = new Map<string, Stroke[]>();
/** Waiting drawings: only the newest one of each slot (a page's sharp picture, its blurry copy) is drawn, nearest to the screen first. */
const jobs = new Map<string, Extract<ToWorker, { t: 'render' }>>();
let timer = 0;
let canvas: OffscreenCanvas | null = null;
let idle = 0;

const post = (m: FromWorker, tr?: Transferable[]) => (self as unknown as Worker).postMessage(m, tr ?? []);

function next() {
  timer = 0;
  let job: Extract<ToWorker, { t: 'render' }> | undefined;
  for (const j of jobs.values()) if (!job || j.prio < job.prio) job = j;
  if (!job) return;
  jobs.delete(job.slot);
  try {
    const strokes = pages.get(job.key) ?? [];
    if (!canvas) canvas = new OffscreenCanvas(job.w, job.h);
    else if (canvas.width !== job.w || canvas.height !== job.h) { canvas.width = job.w; canvas.height = job.h; }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, job.w, job.h);
    ctx.setTransform(...job.m);
    // Tape that is uncovered on the page is uncovered here too (it is kept by where it is, not by object).
    for (const s of job.tapes) revealedTapes.add(s);
    drawAll(ctx as unknown as CanvasRenderingContext2D, strokes, job.auto, job.layers, job.view);
    for (const s of job.tapes) revealedTapes.delete(s);
    // Finish the drawing here: otherwise part of the work can be left for when the picture is shown, on the app's thread.
    ctx.getImageData(0, 0, 1, 1);
    const bmp = canvas.transferToImageBitmap();
    post({ id: job.id, bmp }, [bmp]);
  } catch (e) {
    post({ id: job.id, err: String(e) });
  }
  if (jobs.size) timer = setTimeout(next, 0) as unknown as number;
  // The canvas can be as big as a page at full sharpness: given back when nothing was drawn for a while.
  clearTimeout(idle);
  idle = setTimeout(() => { canvas = null; }, 15_000) as unknown as number;
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.t === 'set') pages.set(m.key, m.strokes);
  else if (m.t === 'setp') {
    // Unpacked here, away from the app: each stroke's points are a view on the block (no copy).
    const meta = JSON.parse(m.meta) as Omit<Stroke, 'pts'>[];
    let o = 0;
    pages.set(m.key, meta.map((s, i) => { const n = m.lens[i]; const pts = m.pts.subarray(o, o + n) as unknown as number[]; o += n; return { ...s, pts } as Stroke; }));
  }
  else if (m.t === 'add') pages.set(m.key, (pages.get(m.key) ?? []).concat(m.strokes));
  else if (m.t === 'drop') { pages.delete(m.key); for (const [s, j] of jobs) if (j.key === m.key) { jobs.delete(s); post({ id: j.id }); } }
  else {
    const old = jobs.get(m.slot);
    if (old) post({ id: old.id }); // replaced by a newer drawing of the same page: nothing to show for it
    jobs.set(m.slot, m);
    // A little later, so that a newer request for the same page (still scrolling, still zooming) can replace it.
    if (!timer) timer = setTimeout(next, 0) as unknown as number;
  }
};
