// Live transcription while recording: the microphone's sound is also taken as plain 16 kHz samples, and every
// few seconds the newest piece is turned into text by the fastest speech model on the device. The text shows
// under the recording bar right away; when the recording ends, the precise transcription (if on) replaces it.
import { useEffect, useState } from 'react';
import { engine, liveWork, transcribeWav, wav16k, type Segment } from './transcribe';

const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const getLive = () => get('liveStt', '1') === '1';
export const setLive = (on: boolean) => { try { localStorage.setItem('liveStt', on ? '1' : '0'); } catch { /* ignore */ } };
/** Where it can work: the Android and PC apps (and test builds). */
export const liveAvailable = () => !!engine || (import.meta.env.MODE === 'test' && !!(globalThis as { __liveMock?: unknown }).__liveMock);

const RATE = 16000;
const PIECE = 10; // seconds of sound per piece
let ctx: AudioContext | null = null;
let node: ScriptProcessorNode | null = null;
let src: MediaStreamAudioSourceNode | null = null;
let buf: Float32Array[] = [], bufLen = 0, bufStart = 0; // samples waiting, and the recording time (ms) where they start
let timer = 0, isPaused: () => boolean = () => false, now: () => number = () => 0;
let state: { segs: Segment[]; working: boolean; on: boolean } = { segs: [], working: false, on: false };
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
      buf.push(out); bufLen += out.length;
    };
    src.connect(node); node.connect(ctx.destination);
  } catch { stopLive(); return; }
  now = elapsed; isPaused = paused;
  state = { segs: [], working: false, on: true };
  tell();
  timer = window.setInterval(() => void step(), 1500);
}

async function step(final = false) {
  if (state.working || (!final && bufLen < PIECE * RATE) || !bufLen) return;
  // Behind (a slow device): only the newest 30 s are read, the rest is left to the precise transcription.
  const all = new Float32Array(bufLen);
  let o = 0; for (const b of buf) { all.set(b, o); o += b.length; }
  const start = bufStart + Math.max(0, (all.length - 30 * RATE) / RATE) * 1000;
  const piece = all.length > 30 * RATE ? all.subarray(all.length - 30 * RATE) : all;
  buf = []; bufLen = 0;
  // Silence is not sent (it would only produce invented words).
  let peak = 0; for (let i = 0; i < piece.length; i += 16) peak = Math.max(peak, Math.abs(piece[i]));
  if (peak < 0.01) return;
  state = { ...state, working: true }; tell();
  const p = transcribeWav(wav16k(piece)).catch(() => [] as Segment[]);
  liveWork.pending = p;
  const segs = await p;
  if (liveWork.pending === p) liveWork.pending = null;
  state = { ...state, working: false, segs: [...state.segs, ...segs.map((s) => ({ ...s, t0: s.t0 + start, t1: s.t1 + start }))] };
  tell();
}

/** Stops listening; what was said last is still read. Returns the live text of the whole recording. */
export async function stopLive(): Promise<Segment[]> {
  clearInterval(timer);
  try { node?.disconnect(); src?.disconnect(); await ctx?.close(); } catch { /* ignore */ }
  node = null; src = null; ctx = null;
  if (state.on && bufLen) await step(true);
  const segs = state.segs;
  buf = []; bufLen = 0;
  state = { segs: [], working: false, on: false };
  tell();
  return segs;
}
