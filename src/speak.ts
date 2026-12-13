// Reading aloud (Impostazioni → Funzioni → Leggi ad alta voce): notes, recognised text, AI answers and cards
// read by the device's own voice, offline. Android: the phone's speech engine (TtsPlugin.java); Windows and the
// browser: the system voices (speechSynthesis). The text is read one sentence at a time, so it can be paused,
// moved forward or back and its speed changed; a small bar at the bottom shows where it is.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

interface TtsNative { speak(o: { text: string; lang: string; rate: number }): Promise<void>; stop(): Promise<void>; hasVoice(o: { lang: string }): Promise<{ value: boolean }> }
const Tts = registerPlugin<TtsNative>('Tts');
const android = () => Capacitor.getPlatform() === 'android';

export interface SpeakPrefs { on: boolean; rate: number; lang: string }
const DEF: SpeakPrefs = { on: true, rate: 1, lang: 'auto' };
export const getSpeakPrefs = (): SpeakPrefs => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('speakPrefs') || '{}') }; } catch { return DEF; } };
export function setSpeakPrefs(p: Partial<SpeakPrefs>) {
  try { localStorage.setItem('speakPrefs', JSON.stringify({ ...getSpeakPrefs(), ...p })); } catch { /* ignore */ }
  emit();
}
/** Whether reading aloud can be offered here (turned on, and a voice engine exists). */
export const canSpeak = () => getSpeakPrefs().on && (android() || typeof speechSynthesis !== 'undefined');

/** Split into sentences (long ones cut at commas or spaces), so each piece is short. */
export function sentences(text: string, max = 280): string[] {
  const clean = text.replace(/\*\*/g, '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  const parts = clean.match(/[^.!?;:\n]+[.!?;:]*["»”)]*\s*|\n/g) ?? [clean];
  const out: string[] = [];
  for (let p of parts.map((x) => x.trim()).filter(Boolean)) {
    while (p.length > max) {
      const cut = Math.max(p.lastIndexOf(', ', max), p.lastIndexOf(' ', max));
      const at = cut > max / 3 ? cut + 1 : max;
      out.push(p.slice(0, at).trim()); p = p.slice(at).trim();
    }
    if (p) out.push(p);
  }
  return out;
}

export interface SpeakState { pieces: string[]; i: number; playing: boolean; title: string; error?: string }
let state: SpeakState = { pieces: [], i: 0, playing: false, title: '' };
let langOf = '';
let run = 0; // bumps on every start / stop, so an old loop stops by itself
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const speakState = () => state;
export function onSpeak(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
const set = (s: Partial<SpeakState>) => { state = { ...state, ...s }; emit(); };

// The app is in Italian only (1.9.04): the voice is always Italian (the choice of language is in the branch archivio/lingue).
const voiceLang = (lang?: string) => lang || 'it-IT';

function sayOne(text: string, lang: string, rate: number): Promise<void> {
  if (android()) return Tts.speak({ text, lang, rate });
  return new Promise((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang; u.rate = rate;
    const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang.toLowerCase()));
    if (v) u.voice = v;
    u.onend = () => resolve();
    u.onerror = (e) => (e.error === 'interrupted' || e.error === 'canceled' ? resolve() : reject(new Error(e.error)));
    speechSynthesis.speak(u);
  });
}
function hush() { if (android()) void Tts.stop().catch(() => {}); else if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); }

async function loop(from: number) {
  const me = ++run;
  hush();
  set({ i: from, playing: true, error: undefined });
  for (let i = from; i < state.pieces.length; i++) {
    if (me !== run) return;
    set({ i });
    try { await sayOne(state.pieces[i], langOf, getSpeakPrefs().rate); }
    catch (e) { if (me === run) set({ playing: false, error: String((e as Error).message || e) === 'no-voice' ? 'no-voice' : 'error' }); return; }
  }
  if (me === run) set({ playing: false, i: Math.max(0, state.pieces.length - 1) });
}

/** Read a text aloud from the start. `title` is shown in the bar. Resolves when it is all read (or stopped). */
export function speak(text: string, o: { title?: string; lang?: string } = {}): Promise<void> {
  const pieces = sentences(text);
  if (!pieces.length) return Promise.resolve();
  mountBar();
  langOf = voiceLang(o.lang);
  state = { pieces, i: 0, playing: true, title: o.title ?? '' };
  return loop(0);
}
export function pauseSpeak() { run++; hush(); set({ playing: false }); }
export function resumeSpeak() { if (state.pieces.length) void loop(state.i); }
export function skipSpeak(d: number) { if (state.pieces.length) void loop(Math.max(0, Math.min(state.pieces.length - 1, state.i + d))); }
export function stopSpeak() { run++; hush(); state = { pieces: [], i: 0, playing: false, title: '' }; emit(); }
/** Read and wait, without the bar (cards during a review). */
export async function sayNow(text: string, lang?: string) {
  const me = ++run; hush();
  for (const p of sentences(text)) { if (me !== run) return; await sayOne(p, voiceLang(lang), getSpeakPrefs().rate).catch(() => {}); }
}

// The bar is mounted once, on its own, the first time something is read (not part of any screen).
let root: Root | null = null;
function mountBar() {
  if (root || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.id = 'speak-root';
  document.body.appendChild(el);
  root = createRoot(el);
  void import('./components/SpeakBar').then((m) => root!.render(createElement(m.default)));
}
