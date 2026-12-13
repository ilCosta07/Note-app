// Live transcription while recording: the microphone's sound is also taken as plain 16 kHz samples, and every
// second the newest piece is turned into text by the fastest speech model on the device (Base); each sentence, once
// over, is read again with the precise one (Small) and corrected on screen. The text shows
// under the recording bar right away; when the recording ends, the precise transcription (if on) replaces it.
import { useEffect, useState } from 'react';
import { engine, holdForLive, liveWork, releaseLive, transcribeWav, wav16k, type Segment } from './transcribe';

const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const getLive = () => get('liveStt', '1') === '1';
export const setLive = (on: boolean) => { try { localStorage.setItem('liveStt', on ? '1' : '0'); } catch { /* ignore */ } };
/** Where it can work: the Android and PC apps (and test builds). */
export const liveAvailable = () => !!engine || (import.meta.env.MODE === 'test' && !!(globalThis as { __liveMock?: unknown }).__liveMock);

const RATE = 16000;
/** Read again every this many seconds of new sound: the text follows the voice almost word by word. */
const STEP = 1;
/** The window read each time: from the last settled sentence to now (when longer, the older sentences settle). */
const SETTLE = 5, MAX_WIN = 10;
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
  // The models are loaded and run once now, on a second of faint noise, while the teacher is still starting, so the first words do not wait for a model to load (a few seconds on the tablet). A long transcription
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
  if (peak < 0.01) { if (dur > 3000 || final) { drop(all.length); state = { ...state, tail: [] }; tell(); } return; }
  state = { ...state, working: true }; tell();
  const p = transcribeWav(wav16k(all)).catch(() => [] as Segment[]);
  liveWork.pending = p;
  const got = (await p).map((x) => ({ ...x, t0: x.t0 + start, t1: x.t1 + start }));
  if (liveWork.pending === p) liveWork.pending = null;
  if (g !== gen) return;
  // Sentences that ended a while ago (the window is long) are settled; the last ones stay open to corrections.
  let settled: Segment[] = [];
  if (final) settled = got;
  else if (dur >= SETTLE * 1000) {
    const limit = start + dur - 2500;
    settled = got.filter((x) => x.t1 <= limit);
    if (!settled.length && dur >= MAX_WIN * 1000) settled = got.slice(0, Math.max(1, got.length - 1));
  }
  if (settled.length) {
    // A quarter of a second is kept: the end time Whisper gives can be a little late, and the first word of the next
    // sentence was lost with it ("x al quadrato [è due x]" on the tablet). A word read twice is taken out below.
    const end = Math.max(0, Math.round(((settled[settled.length - 1].t1 - start) / 1000 - 0.25) * RATE));
    // Two passes: the quick words are shown at once, then each settled sentence is read again with the precise
    // model (Small) and its text replaces the quick one, a moment later.
    if (!final) precise.push({ items: settled, pcm: all.slice(0, Math.min(all.length, end + Math.round(0.2 * RATE))), start });
    drop(end);
  }
  // Nothing came back for a long window (no model ready, the engine busy with another transcription, an error):
  // the window must not grow for the whole lesson (memory, and a slower copy every step), the older part is let go.
  if (!final && bufLen > MAX_WIN * 1.5 * RATE) drop(bufLen - SETTLE * RATE);
  if (state.segs.length && settled.length) settled[0] = unrepeat(state.segs[state.segs.length - 1], settled[0]);
  const open = got.slice(settled.length);
  if (!settled.length && state.segs.length && open.length) open[0] = unrepeat(state.segs[state.segs.length - 1], open[0]);
  state = { ...state, working: false, segs: [...state.segs, ...settled], tail: final ? [] : open };
  tell();
  // Right after the quick reading (the next one needs a second of new sound anyway): one sentence read again.
  if (!final && precise.length) await refine(g);
}
/** The words at the start of `next` that only repeat the end of `prev` (the quarter of a second read twice). */
function unrepeat(prev: Segment, next: Segment): Segment {
  const w = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const a = w(prev.text), b = next.text.trim().split(/\s+/), bw = w(next.text);
  for (let k = Math.min(3, a.length, bw.length); k > 0; k--) {
    if (a.slice(-k).join(' ') === bw.slice(0, k).join(' ')) return { ...next, text: b.slice(k).join(' ') };
  }
  return next;
}
/** Settled sentences waiting to be read again with the precise model (oldest first). */
const precise: { items: Segment[]; pcm: Float32Array; start: number }[] = [];
async function refine(g: number) {
  const job = precise.shift();
  if (!job || state.working) return;
  state = { ...state, working: true };
  const p = transcribeWav(wav16k(job.pcm), 'precise').catch(() => [] as Segment[]);
  liveWork.pending = p;
  const got = (await p).map((x) => ({ ...x, t0: x.t0 + job.start, t1: x.t1 + job.start }));
  if (liveWork.pending === p) liveWork.pending = null;
  if (g !== gen) return;
  const i = state.segs.indexOf(job.items[0]);
  const segs = [...state.segs];
  // Nothing better came back (no precise model, an error): the quick text stays.
  if (got.length && i >= 0) { if (i > 0) got[0] = unrepeat(segs[i - 1], got[0]); segs.splice(i, job.items.length, ...got); }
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
  // (it is saved after this): at most about 4 s, then the text is taken as it is.
  for (let i = 0; i < 15 && state.working; i++) await new Promise((r) => setTimeout(r, 100));
  if (state.on && bufLen && !state.working) await Promise.race([step(true), new Promise((r) => setTimeout(r, 2500))]);
  const segs = [...state.segs, ...state.tail];
  gen++;
  precise.length = 0;
  releaseLive();
  buf = []; bufLen = 0;
  state = { segs: [], tail: [], working: false, on: false };
  tell();
  return segs;
}
