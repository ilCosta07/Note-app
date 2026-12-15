// Live transcription while recording: the microphone's sound is also taken as plain 16 kHz samples, and every
// second the newest piece is turned into text by the fastest speech model on the device (Base); each sentence, once
// over, is read again with the precise one (Small) and corrected on screen. The text shows
// under the recording bar right away; when the recording ends, the precise transcription (if on) replaces it.
import { useEffect, useState } from 'react';
import { engine, holdForLive, liveSpeeds, liveWork, releaseLive, transcribeWav, wav16k, type Segment } from './transcribe';

const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const getLive = () => get('liveStt', '1') === '1';
export const setLive = (on: boolean) => { try { localStorage.setItem('liveStt', on ? '1' : '0'); } catch { /* ignore */ } };
/** Where it can work: the Android and PC apps (and test builds). */
export const liveAvailable = () => !!engine || (import.meta.env.MODE === 'test' && !!(globalThis as { __liveMock?: unknown }).__liveMock);

const RATE = 16000;
/** Read again every this many seconds of new sound: the text follows the voice almost word by word. */
const STEP = 0.8;
/** The window read each time: from the last settled words to now, SETTLE to MAX_WIN seconds (when longer, the older
 *  words settle). */
const SETTLE = 4, MAX_WIN = 7;
let ctx: AudioContext | null = null;
let node: ScriptProcessorNode | null = null;
let src: MediaStreamAudioSourceNode | null = null;
let buf: Float32Array[] = [], bufLen = 0, bufStart = 0; // the window's samples, and the recording time (ms) where it starts
let fresh = 0; // samples added since the last reading
let timer = 0, isPaused: () => boolean = () => false, now: () => number = () => 0;
/** segs: settled text; tail: the part just said, still being corrected. */
let state: { segs: Segment[]; tail: Segment[]; working: boolean; on: boolean } = { segs: [], tail: [], working: false, on: false };
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
export const getLiveState = () => state;
// Test builds: the whole live text, for the transcription tests (the bar shows only its last line).
if (import.meta.env.MODE === 'test') (globalThis as { __liveState?: () => typeof state }).__liveState = () => state;
export function useLiveText() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return state;
}

/** Starts listening to the recording's microphone; `elapsed` gives the recording time in ms (pauses left out). */
export function startLive(stream: MediaStream, elapsed: () => number, paused: () => boolean) {
  // Anything left from before is dropped at once (not with stopLive, which finishes later and would turn this off).
  clearInterval(timer);
  try { node?.disconnect(); src?.disconnect(); void ctx?.close(); } catch { /* ignore */ }
  node = null; src = null; ctx = null; buf = []; bufLen = 0;
  if (!getLive() || !liveAvailable()) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    try { ctx = new AC({ sampleRate: RATE }); } catch { ctx = new AC(); }
    const ratio = ctx.sampleRate / RATE;
    src = ctx.createMediaStreamSource(stream);
    node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (isPaused()) return;
      const inp = e.inputBuffer.getChannelData(0);
      // Down to 16 kHz when the device would not open the sound at that rate (average of each group).
      let out: Float32Array;
      if (ratio === 1) out = new Float32Array(inp);
      else { const n = Math.floor(inp.length / ratio); out = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.floor(i * ratio); j < Math.floor((i + 1) * ratio); j++) { s += inp[j]; c++; } out[i] = c ? s / c : 0; } }
      if (!bufLen) bufStart = Math.max(0, now() - (out.length / RATE) * 1000);
      buf.push(out); bufLen += out.length; fresh += out.length;
    };
    src.connect(node); node.connect(ctx.destination);
  } catch { stopLive(); return; }
  now = elapsed; isPaused = paused;
  state = { segs: [], tail: [], working: false, on: true };
  fresh = 0;
  tell();
  // The models are loaded and run once now, on a second of faint noise, while the teacher is still starting, so no
  // reading waits for a model to load later (loading Small at the first pause stopped the text for many seconds in the
  // middle of the lesson). Nothing said meanwhile is lost: it is read as soon as they are ready. A long transcription
  // still running (e.g. one left half-done) waits until the recording ends: the live text comes first.
  state = { ...state, working: true };
  precise.length = 0;
  const noise = new Float32Array(RATE); for (let i = 0; i < noise.length; i++) noise[i] = (Math.random() - 0.5) * 0.04;
  const w = wav16k(noise);
  const warm = holdForLive().then(() => transcribeWav(w, 'quick', true)).then(() => transcribeWav(w, 'precise', true)).catch(() => [] as Segment[]);
  liveWork.pending = warm;
  void warm.finally(() => { if (liveWork.pending === warm) liveWork.pending = null; state = { ...state, working: false }; });
  timer = window.setInterval(() => void step(), 200);
}

/** Is there speech in these samples (16 kHz)? Frames of 30 ms clearly louder than the room's own noise, for at least
 *  a third of a second in all. A steady noise (a fan, a quiet room with the microphone turned up) is not speech. */
export function hasSpeech(a: Float32Array, rate = RATE): boolean {
  const n = Math.round(rate * 0.03);
  const rms: number[] = [];
  for (let i = 0; i + n <= a.length; i += n) { let e = 0; for (let k = i; k < i + n; k += 2) e += a[k] * a[k]; rms.push(Math.sqrt(e / (n / 2))); }
  if (!rms.length) return false;
  const sorted = [...rms].sort((x, y) => x - y);
  const floor = sorted[Math.floor(sorted.length * 0.2)];
  const loud = rms.filter((r) => r > Math.max(0.004, floor * 3)).length;
  return loud * 0.03 >= 0.33;
}

/** Which listening a reading belongs to: a reading that ends after stopLive gave up on it is dropped. */
let gen = 0;
async function step(final = false) {
  if (state.working || !bufLen || (!final && fresh < STEP * RATE)) return;
  const g = gen;
  fresh = 0;
  const all = new Float32Array(bufLen);
  let o = 0; for (const b of buf) { all.set(b, o); o += b.length; }
  const dur = (all.length / RATE) * 1000, start = bufStart;
  // Silence is not sent (it would only produce invented words); a long silence just moves the window on.
  let peak = 0; for (let i = 0; i < all.length; i += 16) peak = Math.max(peak, Math.abs(all[i]));
  // 1.9.07: with the stronger microphone (Aula, Aula grande) a quiet room is above that level, and Whisper made up a
  // sentence from it («Il video è stato scoperto…»). Now a window is read only if it has some speech in it.
  if (peak < 0.01 || !hasSpeech(all)) { if (dur > 3000 || final) { drop(all.length); state = { ...state, tail: [] }; tell(); } return; }
  state = { ...state, working: true }; tell();
  const p = transcribeWav(wav16k(all)).catch(() => [] as Segment[]);
  liveWork.pending = p;
  const got = (await p).map((x) => ({ ...x, t0: x.t0 + start, t1: x.t1 + start }));
  if (liveWork.pending === p) liveWork.pending = null;
  if (g !== gen) return;
  // What ended a moment ago is settled; the last words stay open to corrections. The window is kept short
  // (SETTLE to MAX_WIN seconds): a longer one is read more slowly at every step, so on a slow tablet the text fell
  // further and further behind, and Whisper's 64 words per reading cut the rest of a long window away.
  let settled: Segment[] = [], open: Segment[] = got;
  if (final) { settled = got; open = []; }
  else if (dur >= SETTLE * 1000 && got.length) {
    const limit = start + dur - (dur >= MAX_WIN * 1000 ? 2000 : 1500);
    let k = 0; while (k < got.length && got[k].t1 <= limit) k++;
    settled = got.slice(0, k); open = got.slice(k);
    // A single long sentence: its first words are settled, at the time they were about to be said.
    if (!settled.length && dur >= MAX_WIN * 1000) { const [a, b] = splitAt(got[0], limit); if (a) { settled = [a]; open = [...(b ? [b] : []), ...got.slice(1)]; } }
  }
  let cut = 0;
  if (settled.length) {
    // A quarter of a second is kept: the end time Whisper gives can be a little late, and the first word of the next
    // sentence was lost with it ("x al quadrato [è due x]" on the tablet). A word read twice is taken out below.
    cut = Math.max(0, Math.round(((settled[settled.length - 1].t1 - start) / 1000 - 0.25) * RATE));
  } else if (!final && !got.length && dur >= MAX_WIN * 1000) {
    // Nothing came back for a long window (only noise, the engine busy with another transcription, an error): the
    // older part is let go, never more than that (before, ten seconds that had not been read at all were lost).
    cut = Math.round((dur - SETTLE * 1000) / 1000 * RATE);
  }
  if (state.segs.length && settled.length) settled[0] = unrepeat(state.segs[state.segs.length - 1], settled[0]);
  settled = settled.filter((x) => x.text.trim() && !already(x));
  // Two passes: the quick words are shown at once, then each settled sentence is read again with the precise
  // model (Small) and its text replaces the quick one, a moment later.
  if (!final && settled.length && cut) precise.push({ items: settled, pcm: all.slice(0, Math.min(all.length, cut + Math.round(0.2 * RATE))), start });
  if (cut) drop(cut);
  const last = [...state.segs, ...settled].pop();
  if (last && open.length) open[0] = unrepeat(last, open[0]);
  state = { ...state, working: false, segs: [...state.segs, ...settled], tail: final ? [] : open.filter((x) => x.text.trim()) };
  tell();
  // The precise reading costs as much as two or three quick ones on a tablet, and the quick text waits for it: it is
  // done in the pauses (little sound left to read), or always when the device reads both models in less than half
  // the time of the sound (measured on the first sentence). On a slow tablet the words come first; sentences that
  // waited too long keep the quick text (the transcription at the end reads everything again with the precise model).
  while (precise.length && now() - precise[0].start > 45000) precise.shift();
  if (final || !precise.length) return;
  const sp = await liveSpeeds();
  if (g !== gen || state.working) return;
  if (!sp.hasPrecise) { precise.length = 0; return; }
  const room = sp.precise == null ? bufLen < 4 * RATE : sp.quick != null && sp.quick + sp.precise < 0.5;
  if (bufLen < 2.5 * RATE || room) await refine(g);
}
/** A sentence cut where `at` falls, by the length of its words (Whisper gives times for whole sentences only), after a
 *  comma or a full stop when there is one before `at` (a window starting in the middle of a phrase was read badly). */
function splitAt(x: Segment, at: number): [Segment | null, Segment | null] {
  const w = x.text.trim().split(/\s+/);
  if (w.length < 3 || at <= x.t0) return [null, x];
  const len = w.reduce((a, s) => a + s.length + 1, 0), per = (x.t1 - x.t0) / len;
  let n = 0, t = x.t0, pn = 0, pt = 0;
  while (n < w.length - 1 && t + (w[n].length + 1) * per <= at) { t += (w[n].length + 1) * per; n++; if (/[,.;:?!]$/.test(w[n - 1])) { pn = n; pt = t; } }
  if (pn) { n = pn; t = pt; }
  if (!n) return [null, x];
  return [{ t0: x.t0, t1: Math.round(t), text: w.slice(0, n).join(' ') }, { t0: Math.round(t), t1: x.t1, text: w.slice(n).join(' ') }];
}
/** The words at the start of `next` that only repeat the end of `prev` (the quarter of a second read twice). */
function unrepeat(prev: Segment, next: Segment): Segment {
  const w = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const a = w(recent(prev)), b = next.text.trim().split(/\s+/), bw = w(next.text);
  // Up to twelve words (a long sentence settled in two parts whose cut fell a little early: "il vertice della parabola
  // si trova nell'origine" came out four times on a slow tablet); four when punctuation alone counts as a word.
  const max = Math.min(b.length === bw.length ? 12 : 4, a.length, bw.length);
  for (let k = max; k > 0; k--) {
    if (a.slice(-k).join(' ') === bw.slice(0, k).join(' ')) return { ...next, text: b.slice(k).join(' ') };
  }
  // Read again with a word or two heard differently ("meno 4" / "meno quattro"): four words or more of which at least
  // three quarters are the same, in the same order.
  if (b.length === bw.length) for (let k = max; k >= 4; k--) {
    if (common(a.slice(-k), bw.slice(0, k)) * 4 >= k * 3) return { ...next, text: b.slice(k).join(' ') };
  }
  return next;
}
/** A piece of five words or more that is, for four fifths of its words, the same as what was just written: Whisper
 *  stuck on a phrase across two readings ("una lunga discussione su chi fosse arrivato per primo" twice in a row). */
function already(x: Segment) {
  const w = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const b = w(x.text);
  if (b.length < 5) return false;
  const a = w(state.segs.slice(-4).map((y) => y.text).join(' ')).slice(-(b.length + 5));
  return common(a, b) * 5 >= b.length * 4;
}
/** How many words two short lists have in common, in the same order. */
function common(x: string[], y: string[]) {
  const d = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = x[i - 1] === y[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]);
  return d[x.length][y.length];
}
/** The text written just before a segment (the segment and the two before it, when they are in the list). */
function recent(prev: Segment) {
  const i = state.segs.indexOf(prev);
  return i < 0 ? prev.text : state.segs.slice(Math.max(0, i - 2), i + 1).map((x) => x.text).join(' ');
}
/** Settled sentences waiting to be read again with the precise model (oldest first). */
const precise: { items: Segment[]; pcm: Float32Array; start: number }[] = [];
async function refine(g: number) {
  if (state.working) return;
  const job = precise.shift();
  if (!job) return;
  state = { ...state, working: true };
  const p = transcribeWav(wav16k(job.pcm), 'precise').catch(() => [] as Segment[]);
  liveWork.pending = p;
  let got = (await p).map((x) => ({ ...x, t0: x.t0 + job.start, t1: x.t1 + job.start })).filter((x) => x.text.trim());
  if (liveWork.pending === p) liveWork.pending = null;
  if (g !== gen) return;
  const i = state.segs.indexOf(job.items[0]);
  const segs = [...state.segs];
  const words = (l: Segment[]) => l.reduce((a, x) => a + x.text.trim().split(/\s+/).filter(Boolean).length, 0);
  // Nothing better came back (no precise model, an error), or clearly less than the quick reading heard (a part
  // skipped as silence, or cut): the quick text stays.
  if (got.length && i >= 0 && words(got) * 10 >= words(job.items) * 7) {
    if (i > 0) got[0] = unrepeat(segs[i - 1], got[0]);
    got = got.filter((x) => x.text.trim());
    segs.splice(i, job.items.length, ...got);
  }
  state = { ...state, working: false, segs };
  tell();
}
/** Forget the first n samples of the window (their text is settled). */
function drop(n: number) {
  const all = new Float32Array(bufLen);
  let o = 0; for (const b of buf) { all.set(b, o); o += b.length; }
  const rest = all.subarray(Math.min(all.length, Math.max(0, n)));
  bufStart += ((all.length - rest.length) / RATE) * 1000;
  buf = rest.length ? [new Float32Array(rest)] : []; bufLen = rest.length;
}

/** Stops listening; what was said last is still read. Returns the live text of the whole recording. */
export async function stopLive(): Promise<Segment[]> {
  clearInterval(timer);
  try { node?.disconnect(); src?.disconnect(); await ctx?.close(); } catch { /* ignore */ }
  node = null; src = null; ctx = null;
  // What is still open is read once more and settled, but the recording is never kept waiting long for it
  // (it is saved after this): at most about 6 s, then the text is taken as it is (the window is short, so on the
  // tablet its last reading takes one or two seconds).
  for (let i = 0; i < 25 && state.working; i++) await new Promise((r) => setTimeout(r, 100));
  if (state.on && bufLen && !state.working) await Promise.race([step(true), new Promise((r) => setTimeout(r, 3500))]);
  const segs = [...state.segs, ...state.tail];
  gen++;
  precise.length = 0;
  releaseLive();
  buf = []; bufLen = 0;
  state = { segs: [], tail: [], working: false, on: false };
  tell();
  return segs;
}
