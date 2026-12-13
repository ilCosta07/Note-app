// Recording a lesson inside a note, with the writing synced to the audio.
// While recording, every stroke written gets the moment it started (ms from the start of the recording):
// tapping the writing later jumps the audio there, and while the audio plays the writing can appear
// moment by moment (what was not written yet stays faded).
import { useEffect, useState } from 'react';
import { askNotify, keepAlive, onNotifyAction } from './keepalive';
import { $t } from './i18n';

export interface Recording {
  id: string;
  /** Audio file in the note's files (hash). */
  file: string;
  mime: string;
  /** When it was recorded (epoch ms) and how long it is (ms). */
  start: number;
  dur: number;
  title?: string;
  /** What was said, sentence by sentence, with its moment in the audio (speech to text on the device). */
  transcript?: import('./transcribe').Segment[];
  /** The transcript is the quick one made live while recording (the precise one replaces it). */
  liveText?: boolean;
  /** Summary of the lesson (Markdown), made with Gemma on the device. */
  summary?: string;
  /** Bookmarks set while recording ("Segna"): moment in the audio (ms) and an optional name. */
  marks?: { t: number; label?: string }[];
  /** "Voce più chiara": the cleaned copy (file hash) and whether it is the one played; the original stays in `file`. */
  clean?: string;
  useClean?: boolean;
}

type Listener = () => void;
const subs = new Set<Listener>();
const tell = () => subs.forEach((f) => f());
/** Called when recording starts, pauses or stops. */
export const onRecorder = (f: Listener) => { subs.add(f); return () => { subs.delete(f); }; };
export function useRecorder() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return rec;
}

// ---- recording ----
export const rec = {
  id: '' as string,
  state: 'idle' as 'idle' | 'recording' | 'paused',
  startedAt: 0,
  pausedAt: 0,
  pausedTotal: 0,
  /** Note the recording belongs to. */
  noteId: '' as string,
  /** Bookmarks of the recording in progress (ms). */
  marks: [] as number[],
};
/** "Segna": a bookmark at this moment of the recording (from the bar, the page or the notification). */
export function addMark() {
  if (rec.state === 'idle') return null;
  const t = Math.round(recElapsed());
  rec.marks.push(t);
  tell();
  return t;
}
let media: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let filtered: import('./voicefilter').LiveMic | null = null;
let chunks: Blob[] = [];
let mime = '';

/** Where we are in the recording now (ms), or null when not recording (paused counts as not recording). */
export function recNow(): { rec: string; t: number } | null {
  if (rec.state !== 'recording') return null;
  return { rec: rec.id, t: Math.round(performance.now() - rec.startedAt - rec.pausedTotal) };
}
/** How loud the microphone is now (0–1, after the voice is lifted), for the meter on the recording bar. */
export const micLevel = () => (rec.state === 'recording' ? filtered?.level() ?? 0 : 0);
export const recElapsed = () => rec.state === 'idle' ? 0 : (rec.state === 'paused' ? rec.pausedAt : performance.now()) - rec.startedAt - rec.pausedTotal;

const pickMime = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';

let starting = false;
export async function startRecording(noteId: string) {
  if (rec.state !== 'idle' || starting) return;
  starting = true;
  try { await begin(noteId); }
  catch (e) {
    // Something failed after the microphone was opened: switch it off again, nothing is left running.
    clearInterval(draftTimer); clearInterval(noticeTimer);
    try { if (media && media.state !== 'inactive') media.stop(); } catch { /* ignore */ }
    stream?.getTracks().forEach((t) => t.stop());
    filtered?.close();
    media = null; stream = null; filtered = null; chunks = [];
    if (rec.state !== 'idle') { rec.state = 'idle'; rec.id = ''; rec.noteId = ''; keepAlive('rec', null); tell(); }
    throw e;
  } finally { starting = false; }
}
async function begin(noteId: string) {
  // Microphone sensitivity and voice filter (Settings → Registrazioni): what is saved is the lifted, clearer sound.
  // The recording works on its own: no model or AI is needed (those only turn it into text later).
  const { micConstraints, liveMic } = await import('./voicefilter');
  stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
  mime = pickMime();
  filtered = await liveMic(stream);
  const sound = filtered?.stream ?? stream;
  media = new MediaRecorder(sound, mime ? { mimeType: mime, audioBitsPerSecond: 48000 } : undefined);
  chunks = []; draftSaved = 0;
  media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  // A piece every few seconds: if the app is closed in the middle, what was recorded is not lost (see saveDraft).
  media.start(4000);
  rec.id = Math.random().toString(36).slice(2, 10);
  rec.noteId = noteId;
  rec.state = 'recording';
  rec.startedAt = performance.now();
  rec.pausedTotal = 0;
  rec.marks = [];
  draftTimer = window.setInterval(() => void saveDraft(), 20000);
  // Live transcription (Settings → Trascrizione): text while the lesson goes on, from the same lifted sound.
  const st = sound;
  void import('./livestt').then((m) => m.startLive(st, recElapsed, () => rec.state !== 'recording'));
  await askNotify();
  showNotice();
  noticeTimer = window.setInterval(showNotice, 15000);
  tell();
}
// The notification (Android) that keeps the recording going with the screen off.
let noticeTimer = 0;
const showNotice = () => keepAlive('rec', rec.state === 'idle' ? null : $t("{0} registrati", [fmtTime(recElapsed())]), rec.state === 'paused');
export function pauseRecording() {
  if (rec.state !== 'recording' || !media) return;
  media.pause(); rec.state = 'paused'; rec.pausedAt = performance.now(); showNotice(); tell();
}
export function resumeRecording() {
  if (rec.state !== 'paused' || !media) return;
  media.resume(); rec.pausedTotal += performance.now() - rec.pausedAt; rec.state = 'recording'; showNotice(); tell();
}
/** Stops and stores the audio; returns the recording to attach to the note. */
export async function stopRecording(): Promise<Recording | null> {
  if (rec.state === 'idle' || !media) return null;
  const dur = recElapsed();
  const m = media;
  try {
    const done = new Promise<void>((res) => { m.onstop = () => res(); });
    m.stop();
    await done;
  } catch { /* already stopped */ }
  const live = await import('./livestt').then((x) => x.stopLive()).catch(() => []);
  stream?.getTracks().forEach((t) => t.stop());
  filtered?.close(); filtered = null;
  clearInterval(draftTimer);
  const blob = new Blob(chunks, { type: mime || chunks[0]?.type || 'audio/webm' });
  const markList = rec.marks;
  const recId = rec.id;
  try {
    const { addFile } = await import('./files');
    const file = await addFile(blob, blob.type);
    const r: Recording = { id: recId, file, mime: blob.type, start: Date.now() - dur, dur: Math.round(dur), ...(markList.length ? { marks: markList.map((t) => ({ t })) } : {}), ...(live.length ? { transcript: live, liveText: true } : {}) };
    // The safety copy is not needed any more (unless it is the very same audio).
    await dropDraftFile(file);
    clearDraft();
    return r;
  } finally {
    // Whatever happens (e.g. the storage is full), the recorder goes back to idle and the notification goes away:
    // if saving failed the last safety copy stays, and is offered back to the note next time.
    rec.marks = [];
    media = null; stream = null; chunks = [];
    rec.state = 'idle'; rec.id = ''; rec.noteId = '';
    clearInterval(noticeTimer);
    keepAlive('rec', null);
    tell();
  }
}

/**
 * Stops and puts the recording in its note: the open note takes it ('rec-saved', handled = true),
 * otherwise it is saved straight into the note (e.g. stopped from the notification).
 */
export async function stopAndSave(): Promise<Recording | null> {
  const noteId = rec.noteId;
  const r = await stopRecording();
  if (!r) return null;
  try {
  const detail = { noteId, r, handled: false };
  dispatchEvent(new CustomEvent('rec-saved', { detail }));
  if (!detail.handled) {
    const { db, openNote, saveNote } = await import('./db');
    const n = await db.notes.get(noteId);
    if (n) {
      const o = await openNote(n);
      const first = o.blocks.find((b) => b.type === 'ink');
      if (first && first.type === 'ink') { first.audio = [...(first.audio ?? []), r]; await saveNote(o); dispatchEvent(new CustomEvent('note-updated', { detail: o.id })); }
    }
  }
  } catch {
    // The note could not take it (e.g. a locked folder): keep it as a safety copy, added back when the note is opened.
    try { localStorage.setItem(DRAFT, JSON.stringify({ ...r, note: noteId })); } catch { /* ignore */ }
  }
  return r;
}
onNotifyAction((a) => { if (a === 'pause') pauseRecording(); else if (a === 'resume') resumeRecording(); else if (a === 'mark') addMark(); else void stopAndSave(); });

// ---- safety copy while recording (the app may be closed, the battery may run out) ----
let draftTimer = 0;
let draftSaved = 0;
let draftBusy = false;
const DRAFT = 'recDraft';
type Draft = { id: string; note: string; pieces?: string[]; file?: string; mime: string; start: number; dur: number };
const readDraft = (): Draft | null => { try { return JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch { return null; } };
const draftFiles = (d: Draft | null) => (d ? [...(d.pieces ?? []), ...(d.file ? [d.file] : [])] : []);
// Only what was recorded since the last copy is saved (1.9.03): before, the whole recording was written again
// every 20 seconds (tens of MB after an hour of lesson, slow and heavy on the tablet).
async function saveDraft() {
  if (rec.state === 'idle' || draftBusy || chunks.length <= draftSaved) return;
  draftBusy = true;
  try {
    const { addFile } = await import('./files');
    const upto = chunks.length;
    const blob = new Blob(chunks.slice(draftSaved), { type: mime || 'audio/webm' });
    const file = await addFile(blob, blob.type);
    if ((rec.state as string) === 'idle') { const { db } = await import('./db'); await db.files.delete(file); return; }
    const prev = readDraft();
    const pieces = prev && prev.id === rec.id ? [...(prev.pieces ?? []), file] : [file];
    if (prev && prev.id !== rec.id) { const old = draftFiles(prev).filter((f) => f !== file); if (old.length) { const { db } = await import('./db'); await db.files.bulkDelete(old); } }
    localStorage.setItem(DRAFT, JSON.stringify({ id: rec.id, note: rec.noteId, pieces, mime: blob.type, start: Date.now() - recElapsed(), dur: Math.round(recElapsed()) }));
    draftSaved = upto;
  } catch { /* best effort */ } finally { draftBusy = false; }
}
/** Deletes the audio of the safety copy (not `keep`, the file that is used now). */
async function dropDraftFile(keep?: string) {
  const fs = draftFiles(readDraft()).filter((f) => f !== keep);
  if (!fs.length) return;
  try { const { db } = await import('./db'); await db.files.bulkDelete(fs); } catch { /* ignore */ }
}
function clearDraft() { draftSaved = 0; try { localStorage.removeItem(DRAFT); } catch { /* ignore */ } }
/** A recording interrupted by the app closing, to be added back to its note (its pieces joined in one file). */
export async function takeDraft(): Promise<(Recording & { note: string }) | null> {
  const d = readDraft();
  if (!d || rec.state !== 'idle') return null;
  clearDraft();
  try {
    if (d.pieces?.length) {
      const { addFile, getFile } = await import('./files');
      const parts = (await Promise.all(d.pieces.map((f) => getFile(f)))).filter(Boolean) as Blob[];
      if (!parts.length) return null;
      const file = parts.length === 1 ? d.pieces[0] : await addFile(new Blob(parts, { type: d.mime }), d.mime);
      if (parts.length > 1) { const { db } = await import('./db'); await db.files.bulkDelete(d.pieces); }
      return { id: d.id, note: d.note, file, mime: d.mime, start: d.start, dur: d.dur };
    }
    return d.file ? { id: d.id, note: d.note, file: d.file, mime: d.mime, start: d.start, dur: d.dur } : null;
  } catch { localStorage.setItem(DRAFT, JSON.stringify(d)); return null; }
}

// ---- playback: the clock the pages follow ----
export const play = {
  rec: '' as string,
  t: 0,
  playing: false,
  /** Fade what was not written yet at this moment. */
  replay: false,
  /** Scroll to what was being written. */
  follow: true,
};
const clockSubs = new Set<Listener>();
export const onClock = (f: Listener) => { clockSubs.add(f); return () => { clockSubs.delete(f); }; };
export function setClock(p: Partial<typeof play>) { Object.assign(play, p); clockSubs.forEach((f) => f()); }
/** Ask the player to jump to a moment of a recording (from the writing). */
export const seekTo = (recId: string, t: number) => dispatchEvent(new CustomEvent('rec-seek', { detail: { rec: recId, t } }));

export const fmtTime = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`; };
