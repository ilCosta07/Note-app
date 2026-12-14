// Speech to text on the device: whisper.cpp, built on Registratore Lezioni
// (github.com/basoxxx/registratore-ai, used with the author's permission).
// Android: native plugin (android/.../WhisperPlugin.java). PC: a separate program (desktop/whisper.cjs).
// The text comes in sentences with their moment in the audio, so it follows the audio and the writing.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { $t } from './i18n';
import { keepAlive } from './keepalive';

export interface Segment { t0: number; t1: number; text: string }
export interface ModelInfo { id: string; size: number; state: 'none' | 'downloading' | 'ready' | 'broken'; bytes: number }

export const modelText = (id: string): { name: string; desc: string } => ({
  base: { name: 'Base', desc: $t("Leggero e veloce, va bene su qualsiasi telefono. Precisione discreta.") },
  small: { name: 'Small', desc: $t("Consigliato: buona precisione in italiano, velocità buona sui telefoni recenti.") },
  turbo: { name: 'Large v3 Turbo', desc: $t("Il più preciso. Pesante: consigliato sul PC o sui telefoni molto potenti.") },
} as Record<string, { name: string; desc: string }>)[id] ?? { name: id, desc: '' };

interface WhisperNative {
  models(): Promise<{ models: ModelInfo[]; cores: number }>;
  download(o: { id: string; wifiOnly?: boolean; title?: string }): Promise<void>;
  remove(o: { id: string }): Promise<void>;
  upload(o: { name: string; data: string; append: boolean }): Promise<void>;
  transcribe(o: { id: string; name: string; model: string; lang: string; prompt: string; live?: boolean; warm?: boolean }): Promise<{ dur: number }>;
  cancel(): Promise<void>;
  addListener(ev: 'segments', f: (e: { id: string; segs: Segment[] }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'progress', f: (e: { id: string; phase: string; p: number }) => void): Promise<PluginListenerHandle>;
}
interface DesktopWhisper {
  models(): Promise<{ available: boolean; models: ModelInfo[]; cores: number }>;
  download(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  transcribe(o: { id: string; wav: Uint8Array; model: string; lang: string; prompt: string; live?: boolean }): Promise<unknown>;
  cancel(): Promise<void>;
  onEvent(cb: (d: { type: string; id: string; segs?: Segment[]; p?: number; phase?: string; bytes?: number; size?: number; done?: boolean; error?: string }) => void): () => void;
}
const desk = (globalThis as { desktop?: { whisper?: DesktopWhisper } }).desktop?.whisper;
const Native = registerPlugin<WhisperNative>('Whisper');

/** Where speech to text works: the Android app and the PC app. */
export const engine: 'android' | 'desktop' | null = Capacitor.getPlatform() === 'android' ? 'android' : desk ? 'desktop' : null;

// ---- settings ----
const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
export const getModel = () => get('whisperModel', engine === 'desktop' ? 'turbo' : 'small');
export const setModel = (id: string) => set('whisperModel', id);
// The app is in Italian only (1.9.04): recordings are transcribed as Italian (the choice is in the branch archivio/lingue).
export const getLang = () => 'it';
/** Transcribe as soon as a recording ends (when the model is on the device). */
export const getAuto = () => get('whisperAuto', '1') === '1';
export const setAuto = (on: boolean) => set('whisperAuto', on ? '1' : '0');
/** Live text while recording: 'auto' (by the speed of the device), 'fast' (Base, corrected in the pauses) or 'precise' (Small). */
export type LiveMode = 'auto' | 'fast' | 'precise';
export const getLiveMode = (): LiveMode => { const v = get('liveMode', 'auto'); return v === 'fast' || v === 'precise' ? v : 'auto'; };
export const setLiveMode = (m: LiveMode) => set('liveMode', m);
/** Words the teacher uses (names, technical terms): Whisper writes them right. */
export const getWords = () => get('whisperWords', '');
export const setWords = (w: string) => set('whisperWords', w);

export async function listModels(): Promise<{ models: ModelInfo[]; available: boolean } | null> {
  try {
    if (engine === 'android') return { ...(await Native.models()), available: true };
    if (engine === 'desktop') return await desk!.models();
  } catch { /* not there */ }
  return null;
}
export async function downloadModel(id: string, wifiOnly = false) {
  void import('./modelwatch').then((m) => m.watchModel('whisper', id));
  if (engine === 'android') await Native.download({ id, wifiOnly, title: $t("Modello per la trascrizione") });
  else if (engine === 'desktop') void desk!.download(id);
}
export async function removeModel(id: string) {
  if (engine === 'android') await Native.remove({ id });
  else if (engine === 'desktop') await desk!.remove(id);
}
export const modelReady = async (id = getModel()) => (await listModels())?.models.find((m) => m.id === id)?.state === 'ready';

// ---- cleaning (from Registratore Lezioni's TextCleaner: Whisper's typical inventions on silence) ----
const HALLUCINATIONS: [RegExp, RegExp | null][] = [
  [/sottotitoli/i, /amara|qtss|a cura di|creati|realizzati|revisione/i],
  [/grazie (a tutti )?per (la|l'|aver) (visione|guardato|ascoltato)/i, null],
  [/iscriviti al canale|iscrivetevi al canale/i, null],
  [/thank(s| you) for watching|subtitles by|amara\.org/i, null],
];
const ALONE = [
  /^(e )?(alla prossima|ci vediamo( alla prossima)?|a presto|buona visione|buona serata|buonanotte|ciao( a tutti)?|grazie( (a tutti|mille|dell'attenzione|per l'attenzione))?)[\s.!…]*$/i,
  /^il video è stato\b/i, /^(questo|il) video\b.*\b(canale|iscriv|like)\b/i, /^musica\b[\s.!…]*$/i, /^(applausi|risate)[\s.!…]*$/i,
];
/** "di di di di" → "di"; "va bene va bene va bene" → "va bene" (Whisper getting stuck). */
export function collapseRepetitions(t: string) {
  let s = t;
  for (let n = 1; n <= 4; n++) {
    const w = "[\\p{L}\\p{N}']+";
    const g = Array.from({ length: n }, () => w).join('\\s+');
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}'])(${g})(?:[\\s,]+\\1(?![\\p{L}\\p{N}'])){2,}`, 'giu'), '$1');
  }
  // A whole phrase said again right after itself ("la derivata di x è 2x. La derivata di x è 2x."): Whisper stuck on a
  // piece, or repeating the text it was given as context. Five words or more twice in a row are kept once.
  const words = s.split(' '), key = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(20, Math.floor((words.length - i) / 2)); n >= 5; n--) {
      let same = true;
      for (let k = 0; k < n && same; k++) same = key(words[i + k]) === key(words[i + n + k]);
      if (same) { words.splice(i + n, n); n = Math.min(n + 1, Math.floor((words.length - i) / 2) + 1); }
    }
  }
  return words.join(' ');
}
export function cleanText(raw: string): string | null {
  const t = collapseRepetitions(raw.trim().replace(/\s+/g, ' '));
  if (!t) return null;
  if (/^[[(*♪].*[\])*♪]$/.test(t)) return null; // only "[Musica]", "(applausi)"
  if (!/[\p{L}\p{N}]/u.test(t)) return null;
  for (const [a, b] of HALLUCINATIONS) if (a.test(t) && (!b || b.test(t))) return null;
  // 1.9.07: phrases Whisper writes on a silent stretch when they are the whole piece (seen on the tablet).
  if (ALONE.some((r) => r.test(t))) return null;
  return t;
}
const clean = (segs: Segment[]) => segs.map((s) => ({ ...s, text: cleanText(s.text) ?? '' })).filter((s) => s.text);

// ---- audio for the PC: decoded by the browser engine, 16 kHz mono WAV ----
async function toWav16k(blob: Blob): Promise<Uint8Array> {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  const n = buf.length, ch = buf.numberOfChannels;
  const out = new Uint8Array(44 + n * 2);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    let s = 0; for (const c of chans) s += c[i];
    v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round((s / ch) * 32767))), true);
  }
  return out;
}

const b64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

// ---- jobs: one at a time, visible from anywhere (the note may be closed meanwhile) ----
export interface Job { recId: string; noteId: string; phase: 'upload' | 'decode' | 'text' | 'done' | 'error'; p: number; segs: Segment[]; error?: string; /** When the text part began (ms). */ t0?: number }
/** About how long is left, from how fast it went so far ("circa 3 min"); null at the start. */
export function jobEta(j: Job): string | null {
  if (j.phase !== 'text' || !j.t0 || j.p < 0.05) return null;
  const left = ((performance.now() - j.t0) * (1 - j.p)) / j.p / 1000;
  return left < 60 ? $t("meno di un minuto") : $t("circa {0} min", [Math.round(left / 60)]);
}
// Recordings waiting to be transcribed: kept on the device, so a transcription cut short (the app closed)
// starts again by itself the next time.
const PENDING = 'sttPending';
const pending = (): { recId: string; noteId: string; file: string; prompt: string }[] => { try { return JSON.parse(localStorage.getItem(PENDING) || '[]'); } catch { return []; } };
const setPending = (l: ReturnType<typeof pending>) => { try { localStorage.setItem(PENDING, JSON.stringify(l)); } catch { /* ignore */ } };
const dropPending = (recId: string) => setPending(pending().filter((x) => x.recId !== recId));
/** At start-up: what was left half-done is queued again. */
export async function resumeTranscriptions() {
  if (!engine) return;
  const { getFile } = await import('./files');
  for (const x of pending()) {
    const blob = await getFile(x.file).catch(() => null);
    if (blob) transcribeLater({ recId: x.recId, noteId: x.noteId, blob, prompt: x.prompt, file: x.file }); else dropPending(x.recId);
  }
}
let current: Job | null = null;
const queue: { recId: string; noteId: string; blob: Blob; prompt: string }[] = [];
let currentQ: (typeof queue)[number] | null = null;
/** While recording the live text comes first: a long transcription (e.g. one left half-done) is stopped and put back
 *  at the front of the queue, and starts again when the recording ends (before, the live text stayed empty until it
 *  was over). */
let held = false;
export async function holdForLive() {
  held = true;
  if (current && currentQ && current.phase !== 'done' && current.phase !== 'error') {
    if (engine === 'android') await Native.cancel().catch(() => {});
    else if (engine === 'desktop') await desk!.cancel().catch(() => {});
  }
}
export function releaseLive() {
  if (!held) return;
  held = false;
  if (!current && queue.length) void next();
}
const subs = new Set<() => void>();
let lastNotice = '';
const tell = () => {
  subs.forEach((f) => f());
  // Android: the notification keeps the transcription going with the screen off.
  const t = current && current.phase !== 'done' && current.phase !== 'error' ? $t("Trascrizione: {0}%", [Math.round(current.p * 100)]) + (queue.length ? ` (+${queue.length})` : '') : null;
  if (t !== lastNotice) { lastNotice = t ?? ''; keepAlive('stt', t); }
};
export function useTranscribeJob(recId?: string) {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  if (!recId) return current;
  if (current?.recId === recId) return current;
  return queue.some((q) => q.recId === recId) ? { recId, noteId: '', phase: 'upload' as const, p: 0, segs: [] } : null;
}

/**
 * The text so far (and when finished): the open note takes it ('transcript' event, handled = true);
 * if the note is not open, it is saved straight into the note.
 */
async function deliver(job: Job, done: boolean) {
  const detail = { noteId: job.noteId, recId: job.recId, segs: job.segs, done, handled: false };
  dispatchEvent(new CustomEvent('transcript', { detail }));
  if (detail.handled || !done) return;
  const { db, openNote, saveNote } = await import('./db');
  const n = await db.notes.get(job.noteId);
  if (!n) return;
  const o = await openNote(n);
  let found = false;
  for (const b of o.blocks) if (b.type === 'ink') b.audio = (b.audio ?? []).map((r) => (r.id === job.recId ? (found = true, { ...r, transcript: job.segs, liveText: false }) : r));
  if (found) { await saveNote(o); dispatchEvent(new CustomEvent('note-updated', { detail: o.id })); }
}

export function transcribeLater(o: { recId: string; noteId: string; blob: Blob; prompt?: string; file?: string }) {
  if (!engine) return;
  if (current?.recId === o.recId || queue.some((q) => q.recId === o.recId)) return;
  if (o.file && !pending().some((x) => x.recId === o.recId)) setPending([...pending(), { recId: o.recId, noteId: o.noteId, file: o.file, prompt: o.prompt ?? '' }]);
  queue.push({ ...o, prompt: o.prompt ?? '' });
  tell();
  if (!current) void next();
}
export async function cancelTranscription(recId?: string) {
  if (recId && current?.recId !== recId) { const i = queue.findIndex((q) => q.recId === recId); if (i >= 0) queue.splice(i, 1); tell(); return; }
  queue.length = 0;
  if (engine === 'android') await Native.cancel().catch(() => {});
  else if (engine === 'desktop') await desk!.cancel().catch(() => {});
}

/** A live (during recording) piece being transcribed: the long transcription waits for it to finish. */
export const liveWork = { pending: null as Promise<unknown> | null };

/**
 * A short piece of sound (16 kHz mono WAV) to text: used for the live transcription while recording. Times are in
 * ms from the start of the piece. The encoder is sized to the piece ("live"), two to three times faster.
 * 'quick': the words as they are said, with the fastest model (Base if it is there); 'precise': a sentence read again
 * once it is over, with the more precise model (Small; on the PC the chosen one). null when that model is the same as
 * the quick one (nothing to read again) or when none is ready.
 */
export async function liveModels(): Promise<{ quick: string | null; precise: string | null }> {
  const list = await listModels();
  const ready = (id: string) => !!list?.models.some((m) => m.id === id && m.state === 'ready');
  const quick = ready('base') ? 'base' : ready('small') ? 'small' : ready(getModel()) ? getModel() : null;
  const want = engine === 'desktop' ? getModel() : 'small';
  const precise = ready(want) ? want : ready('small') ? 'small' : null;
  // Settings → Trascrizione → Testo dal vivo. 'fast': the quick model writes, the precise one corrects in the pauses.
  // 'precise': the precise model writes at once (half the wrong words, two or three seconds later on a tablet).
  // 'auto': precise when this device reads with it in less than 55% of the time of the sound (measured on the first
  // sentences read again; on a slower one the text would fall behind), else fast. Once chosen it stays unless the
  // device clearly cannot keep up (a single slow reading, the device busy for a moment, does not switch back).
  const mode = getLiveMode();
  if (precise && mode === 'auto') autoPrecise = (speed[precise] ?? 1) < (autoPrecise ? 0.8 : 0.55);
  if (precise && (mode === 'precise' || (mode === 'auto' && autoPrecise))) return { quick: precise, precise: null };
  return { quick, precise: precise && precise !== quick ? precise : null };
}
/** How long each model takes for a second of sound, from the live readings of this session (a moving average). */
const speed: Record<string, number> = {};
let autoPrecise = false;
/** The same for the models the live text uses now (null: not measured yet, or no such model). */
export async function liveSpeeds() {
  const ms = await liveModels();
  return { quick: ms.quick ? speed[ms.quick] ?? null : null, precise: ms.precise ? speed[ms.precise] ?? null : null, hasPrecise: !!ms.precise };
}
export async function transcribeWav(wav: Uint8Array, kind: 'quick' | 'precise' = 'quick', warm = false): Promise<Segment[]> {
  const mock = import.meta.env.MODE === 'test' ? (globalThis as { __liveMock?: (n: number, kind?: string) => string }).__liveMock : undefined;
  if (mock) { const ms = Math.round((wav.length - 44) / 32), out: Segment[] = []; for (let t = 0; t < ms; t += 3000) out.push({ t0: t, t1: Math.min(ms, t + 3000), text: mock(t, kind) }); return out; }
  if (!engine || (current && !held)) { liveTimes.push({ ms: 0, busy: !!current }); return []; }
  const t0 = performance.now();
  const ms = await liveModels();
  const model = kind === 'precise' ? ms.precise : ms.quick;
  if (!model) return [];
  const id = `l${Date.now()}`;
  const out: Segment[] = [];
  const hs: (() => void)[] = [];
  try {
    if (engine === 'android') {
      hs.push(await Native.addListener('segments', (e) => { if (e.id === id) out.push(...e.segs); }).then((h) => () => void h.remove()));
      const name = `live.wav`;
      await Native.upload({ name, data: await b64(new Blob([wav], { type: 'audio/wav' })), append: false });
      await Native.transcribe({ id, name, model, lang: getLang(), prompt: getWords(), live: true, warm });
    } else {
      hs.push(desk!.onEvent((d) => { if (d.id === id && d.type === 'segments' && d.segs) out.push(...d.segs); }));
      await desk!.transcribe({ id, wav, model, lang: getLang(), prompt: getWords(), live: true });
    }
  } finally { hs.forEach((f) => f()); }
  const spent = performance.now() - t0, audio = (wav.length - 44) / 32;
  if (!warm && audio >= 3000) { const r = Math.min(1, spent / audio); speed[model] = speed[model] == null ? r : speed[model] * 0.7 + r * 0.3; }
  liveTimes.push({ ms: Math.round(spent), audioMs: Math.round(audio), model, kind: warm ? 'warm-' + kind : kind });
  return clean(out);
}
/** How long the last live readings took (for the tablet tests: what each piece costs). */
export const liveTimes: { ms: number; audioMs?: number; model?: string; kind?: string; busy?: boolean }[] = [];
(globalThis as { __liveTimes?: typeof liveTimes }).__liveTimes = liveTimes;
const _push = liveTimes.push.bind(liveTimes);
liveTimes.push = (...a) => { const n = _push(...a); if (liveTimes.length > 60) liveTimes.splice(0, liveTimes.length - 60); return n; };

/** 16 kHz mono samples (-1..1) as a WAV file. */
export function wav16k(pcm: Float32Array): Uint8Array {
  const n = pcm.length, out = new Uint8Array(44 + n * 2), v = new DataView(out.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), true);
  return out;
}

async function next() {
  if (liveWork.pending) await liveWork.pending.catch(() => {});
  if (held) { current = null; tell(); return; }
  const q = queue.shift();
  if (!q) { current = null; tell(); return; }
  currentQ = q;
  const job: Job = { recId: q.recId, noteId: q.noteId, phase: 'upload', p: 0, segs: [] };
  current = job;
  tell();
  const id = `t${Date.now()}`;
  const prompt = [q.prompt, getWords()].map((s) => s.trim()).filter(Boolean).join('. ');
  const add = (segs: Segment[]) => { job.segs = [...job.segs, ...clean(segs)]; tell(); void deliver(job, false); };
  const prog = (phase: string, p: number) => { job.phase = phase === 'decode' ? 'decode' : 'text'; if (job.phase === 'text' && !job.t0) job.t0 = performance.now(); job.p = p; tell(); };
  const hs: (() => void)[] = [];
  try {
    if (engine === 'android') {
      hs.push(await Native.addListener('segments', (e) => { if (e.id === id) add(e.segs); }).then((h) => () => void h.remove()));
      hs.push(await Native.addListener('progress', (e) => { if (e.id === id) prog(e.phase, e.p); }).then((h) => () => void h.remove()));
      const name = `${q.recId}.audio`;
      const CH = 3 * 256 * 1024; // multiple of 3: the pieces' base64 joins up
      for (let i = 0; i < q.blob.size || i === 0; i += CH) {
        await Native.upload({ name, data: await b64(q.blob.slice(i, i + CH)), append: i > 0 });
        job.p = Math.min(1, (i + CH) / q.blob.size); tell();
      }
      await Native.transcribe({ id, name, model: getModel(), lang: getLang(), prompt });
    } else if (engine === 'desktop') {
      hs.push(desk!.onEvent((d) => { if (d.id !== id) return; if (d.type === 'segments' && d.segs) add(d.segs); if (d.type === 'progress') prog('text', d.p ?? 0); }));
      job.phase = 'decode'; tell();
      const wav = await toWav16k(q.blob);
      await desk!.transcribe({ id, wav, model: getModel(), lang: getLang(), prompt });
    }
    job.phase = 'done'; job.p = 1;
    await deliver(job, true);
    dropPending(job.recId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === 'cancelled' && held) {
      // Stopped for a recording: back at the front, from the start, when the recording ends.
      queue.unshift(q); current = null; hs.forEach((f) => f()); hs.length = 0; tell(); return;
    }
    job.phase = 'error';
    if (msg === 'cancelled' || msg.includes('no audio')) dropPending(job.recId);
    job.error = msg === 'cancelled' ? $t("Trascrizione interrotta.") : msg.includes('model missing') ? $t("Scarica prima il modello in Impostazioni → Funzioni → Trascrizione.") : msg.includes('no audio') ? $t("Il file non contiene audio.") : $t("Trascrizione non riuscita: {0}", [msg]);
    if (job.segs.length) await deliver(job, true);
  } finally {
    hs.forEach((f) => f());
    tell();
    if (current === job) setTimeout(() => { if (current === job) void next(); }, job.phase === 'error' ? 4000 : 300);
  }
}

/** The sentence being said at moment t (ms), or -1. */
export function segAt(segs: Segment[], t: number) {
  let lo = 0, hi = segs.length - 1, best = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (segs[m].t0 <= t) { best = m; lo = m + 1; } else hi = m - 1; }
  return best;
}

/**
 * A short spoken answer (a few seconds) to text, right away: used when studying ("rispondi a voce").
 * Waits for nothing in the queue; if a long transcription is running it says so instead of mixing them.
 */
export async function transcribeClip(blob: Blob): Promise<string> {
  const mock = import.meta.env.MODE === 'test' ? (globalThis as { __sttMock?: () => string }).__sttMock : undefined;
  if (mock) return mock();
  if (!engine) throw new Error('no engine');
  if (current) throw new Error('busy');
  const id = `c${Date.now()}`;
  const out: Segment[] = [];
  const hs: (() => void)[] = [];
  try {
    if (engine === 'android') {
      hs.push(await Native.addListener('segments', (e) => { if (e.id === id) out.push(...e.segs); }).then((h) => () => void h.remove()));
      const name = `${id}.audio`;
      await Native.upload({ name, data: await b64(blob), append: false });
      await Native.transcribe({ id, name, model: getModel(), lang: getLang(), prompt: getWords() });
    } else {
      hs.push(desk!.onEvent((d) => { if (d.id === id && d.type === 'segments' && d.segs) out.push(...d.segs); }));
      await desk!.transcribe({ id, wav: await toWav16k(blob), model: getModel(), lang: getLang(), prompt: getWords() });
    }
  } finally { hs.forEach((f) => f()); }
  return clean(out).map((s) => s.text).join(' ').trim();
}
