/**
 * «Impara la mia scrittura» (facoltativa, spenta all'inizio): i segni dei calcoli scritti dalla persona qualche volta,
 * tenuti solo sul dispositivo (localStorage), servono a leggere la sua scrittura. Ogni segno di un calcolo è
 * confrontato con i suoi campioni (nuvola di punti, come il riconoscitore $P); se tutti i segni sono riconosciuti con
 * sicurezza la lettura è questa, altrimenti resta quella del riconoscitore di Google.
 * Si spegne e si cancella dalle impostazioni (Calcoli → Impara la mia scrittura).
 */
import type { Stroke } from './ink';

export type HandSample = { ch: string; s: number[][] };

const KEY = 'myhand', ON = 'myhandOn';
const N = 40;

/** The signs asked for, in the order they are written in the settings (digits, signs, brackets, the letters of calculus). */
export const MY_SIGNS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '-', '×', ':', '/', '=', '(', ')', '[', ']', '{', '}', 'x', 'y', 'd', 'f', 'e', ',', '√', '∫'];

let cache: { at: string; samples: Prepared[] } | null = null;
type Prepared = { ch: string; pts: [number, number][]; aspect: number; n: number };

export const myHandOn = () => { try { return localStorage.getItem(ON) === '1'; } catch { return false; } };
export function setMyHandOn(on: boolean) { localStorage.setItem(ON, on ? '1' : '0'); }
export function mySamples(): HandSample[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') as HandSample[]; } catch { return []; }
}
export function saveMySamples(list: HandSample[]) { localStorage.setItem(KEY, JSON.stringify(list)); cache = null; }
export function addMySample(ch: string, strokes: number[][]) { saveMySamples([...mySamples(), { ch, s: strokes.map((p) => p.map((v) => Math.round(v * 10) / 10)) }]); }
/** Everything learnt is deleted (the switch goes off too). */
export function forgetMyHand() { localStorage.removeItem(KEY); localStorage.setItem(ON, '0'); cache = null; }
/** How many samples of each sign there are. */
export function myCounts(): Record<string, number> { const c: Record<string, number> = {}; for (const s of mySamples()) c[s.ch] = (c[s.ch] ?? 0) + 1; return c; }

function prepared(): Prepared[] {
  const raw = localStorage.getItem(KEY) || '[]';
  if (cache?.at === raw) return cache.samples;
  const samples = (mySamples()).map((x) => ({ ch: x.ch, ...cloud(x.s) }));
  cache = { at: raw, samples };
  return samples;
}

/** A sign as N points spread evenly along its strokes, centred and scaled to its larger side (the shape keeps its slant). */
export function cloud(strokes: number[][]): { pts: [number, number][]; aspect: number; n: number } {
  const lines = strokes.map((p) => { const o: [number, number][] = []; for (let i = 0; i + 1 < p.length; i += 2) o.push([p[i], p[i + 1]]); return o; }).filter((l) => l.length);
  let len = 0;
  for (const l of lines) for (let i = 1; i < l.length; i++) len += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
  const step = len / (N - 1) || 1;
  const out: [number, number][] = [];
  for (const l of lines) {
    out.push(l[0]);
    let acc = 0;
    for (let i = 1; i < l.length; i++) {
      let a = l[i - 1]; const b = l[i];
      let d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (acc + d >= step && d > 0) {
        const t = (step - acc) / d, q: [number, number] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        out.push(q); a = q; d = Math.hypot(b[0] - a[0], b[1] - a[1]); acc = 0;
      }
      acc += d;
    }
  }
  while (out.length > N) out.splice(Math.floor(out.length / 2), 1);
  while (out.length < N) out.push(out[out.length - 1] ?? [0, 0]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of out) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = Math.max(x1 - x0, y1 - y0) || 1, cx = out.reduce((a, p) => a + p[0], 0) / N, cy = out.reduce((a, p) => a + p[1], 0) / N;
  return { pts: out.map(([x, y]) => [(x - cx) / s, (y - cy) / s]), aspect: Math.log(((x1 - x0) || 0.1) / ((y1 - y0) || 0.1)), n: lines.length };
}

/** The two paths point by point in the order they were drawn, each point free to match a near one of the other
 *  (dynamic time warping in a band): a person draws each sign the same way every time. */
function dtw(a: [number, number][], b: [number, number][]): number {
  const band = 6, INF = 1e9;
  let prev = new Float64Array(N + 1).fill(INF), cur = new Float64Array(N + 1).fill(INF);
  prev[0] = 0;
  for (let i = 1; i <= N; i++) {
    cur.fill(INF);
    for (let j = Math.max(1, i - band); j <= Math.min(N, i + band); j++) {
      const d = Math.hypot(a[i - 1][0] - b[j - 1][0], a[i - 1][1] - b[j - 1][1]);
      cur[j] = d + Math.min(prev[j], prev[j - 1], cur[j - 1]);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[N] / N;
}
/** $P: each point of one cloud matched greedily to the nearest free point of the other, from a few starting places. */
function cloudDist(a: [number, number][], b: [number, number][]): number {
  const step = Math.floor(Math.sqrt(N));
  let best = Infinity;
  for (let i = 0; i < N; i += step) best = Math.min(best, greedy(a, b, i), greedy(b, a, i));
  return best;
}
function greedy(a: [number, number][], b: [number, number][], start: number): number {
  const used = new Uint8Array(N);
  let sum = 0, i = start;
  do {
    let min = Infinity, idx = -1;
    for (let j = 0; j < N; j++) if (!used[j]) { const d = (a[i][0] - b[j][0]) ** 2 + (a[i][1] - b[j][1]) ** 2; if (d < min) { min = d; idx = j; } }
    used[idx] = 1;
    sum += (1 - ((i - start + N) % N) / N) * Math.sqrt(min);
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
}

/** The best signs for these strokes, nearest first (distance: shape, with its proportions and its number of strokes). */
export function classify(strokes: number[][], only?: (ch: string) => boolean): { ch: string; d: number }[] {
  const c = cloud(strokes), best = new Map<string, number>();
  for (const t of prepared()) {
    if (only && !only(t.ch)) continue;
    const d = dtw(c.pts, t.pts) + Math.abs(c.aspect - t.aspect) * 0.06 + (c.n === t.n ? 0 : 0.04);
    if (d < (best.get(t.ch) ?? Infinity)) best.set(t.ch, d);
  }
  return [...best].map(([ch, d]) => ({ ch, d })).sort((x, y) => x.d - y.d);
}

const flat = (s: Stroke) => { const o: number[] = []; for (let i = 0; i < s.pts.length; i += 3) o.push(s.pts[i], s.pts[i + 1]); return o; };
const boxOf = (ss: Stroke[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of ss) for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); } return [x0, y0, x1, y1]; };

/** The strokes of a piece of a calculation in signs, left to right: strokes over the same place are one sign (=, +, 4, x).
 *  Inside a sign the strokes keep the order they were written in (the samples are compared in that order). */
export function signs(strokes: Stroke[], rank?: (s: Stroke) => number | undefined): Stroke[][] {
  const order = new Map(strokes.map((s, i) => [s, rank?.(s) ?? i]));
  const items = strokes.map((s) => ({ s: [s], b: boxOf([s]) })).sort((a, b) => a.b[0] - b.b[0]);
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < items.length && !merged; i++) for (let j = i + 1; j < items.length && !merged; j++) {
      const a = items[i].b, b = items[j].b;
      const ov = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), w = Math.min(a[2] - a[0], b[2] - b[0]);
      if (ov > Math.max(w * 0.45, 0.5)) {
        items[i] = { s: [...items[i].s, ...items[j].s], b: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] };
        items.splice(j, 1); merged = true;
      }
    }
  }
  return items.sort((a, b) => a.b[0] - b.b[0]).map((x) => x.s.sort((p, q) => order.get(p)! - order.get(q)!));
}

/** Signs that mean the same in a calculation (a bracket is a bracket, × and x are told apart later). */
const same = (c: string) => ({ '[': '(', '{': '(', ']': ')', '}': ')' }[c] ?? c);

/**
 * The signs of a piece as the person's own samples see them: for each, the sign nearest to its samples and the ones
 * almost as near (a 1 and a 7 written alike). Null when a sign is like none of the samples (then Google's reader decides).
 */
export function mineSigns(strokes: Stroke[], rank?: (s: Stroke) => number | undefined): string[][] | null {
  if (!myHandOn() || !strokes.length) return null;
  if (prepared().length < 10) return null;
  const parts = signs(strokes, rank);
  const hs = parts.map((p) => { const b = boxOf(p); return b[3] - b[1]; }).sort((a, b) => a - b);
  const mh = hs[hs.length >> 1] || 1;
  const out: string[][] = [];
  for (const p of parts) {
    const b = boxOf(p), w = b[2] - b[0], h = b[3] - b[1];
    // A dot (decimal point, product): too small for its shape to say anything.
    if (Math.max(w, h) < mh * 0.25) { out.push(['.', ',']); continue; }
    // Small and low on the line: a comma or a point (Google's reader says which).
    const rowBot = Math.max(...parts.map((q) => boxOf(q)[3]).sort((a, z) => a - z).slice(0, Math.max(1, parts.length >> 1)));
    if (Math.max(w, h) < mh * 0.55 && b[1] > rowBot - mh * 0.45) { out.push([',', '.']); continue; }
    // (∫, primes and dots are found by their size and place, before this.)
    const r = classify(p.map(flat), (ch) => ch !== '∫' && ch !== "'");
    if (!r.length || r[0].d > 0.16) return null;
    const near = r.filter((x) => x.d <= r[0].d * 1.3 + 0.01).map((x) => same(x.ch));
    out.push([...new Set(near)]);
  }
  return out;
}

/**
 * The piece read with the person's own samples. Where a sign is not clearly one sign, the reading of Google's reader
 * (cands) decides when it agrees with the samples everywhere; otherwise nothing (Google's reading stays).
 */
export function readMine(strokes: Stroke[], cands: string[] = [], rank?: (s: Stroke) => number | undefined): string | null {
  const ss = mineSigns(strokes, rank);
  if (!ss) return null;
  for (const c of cands) {
    const t = [...c.replace(/\s+/g, '').replace(/[xX✕✖]/g, '×')];
    if (t.length === ss.length && t.every((ch, i) => ss[i].map((x) => x.replace(/x/, '×')).includes(same(ch)))) return ss.map((opts, i) => (opts.includes(same(t[i])) ? same(t[i]) : opts[0])).join('');
  }
  // (A sign that could be two and Google's reader not agreeing: Google's reading stays.)
  return ss.every((o) => o.length === 1) ? ss.map((o) => o[0]).join('') : null;
}
