// Gemma 4 E2B on the device (Android app): reads handwritten exercises and explains steps.
// The model is downloaded once on request (about 2.6 GB); after that it works without internet.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface GemmaStatus {
  supported: boolean; ramMb: number;
  state: 'none' | 'downloading' | 'verifying' | 'ready' | 'broken';
  bytes: number; total: number; loaded: boolean; backend: string; paused?: boolean; error?: string;
}
interface GemmaNative {
  status(): Promise<GemmaStatus>;
  download(o: { wifiOnly: boolean; description: string }): Promise<void>;
  remove(): Promise<void>;
  load(): Promise<{ backend: string }>;
  unload(): Promise<void>;
  generate(o: { id: string; system: string; prompt: string; image?: string; temperature?: number; maxTokens?: number }): Promise<{ text: string; backend: string }>;
  cancel(): Promise<void>;
  addListener(ev: 'token', f: (e: { id: string; text: string }) => void): Promise<PluginListenerHandle>;
}

// The same Gemma on Android (LiteRT-LM, native plugin) and on the PC (llama.cpp, see desktop/gemma.cjs).
interface DesktopGemma {
  status(): Promise<GemmaStatus>; download(): Promise<void>; remove(): Promise<void>; unload(): Promise<void>; cancel(): Promise<void>;
  generate(o: { id: string; system: string; prompt: string; image?: string; temperature?: number; maxTokens?: number }): Promise<{ text: string; backend: string }>;
  onEvent(cb: (d: { type: string; id?: string; text?: string }) => void): () => void;
}
const desk = (globalThis as { desktop?: { gemma?: DesktopGemma } }).desktop?.gemma;
const android = registerPlugin<GemmaNative>('Gemma');
/** Gemma can run here: the Android app, or the PC app. */
export const gemmaOnDevice = Capacitor.getPlatform() === 'android' || !!desk;
export const gemmaOnPc = !!desk;
const Gemma = {
  status: () => (desk ? desk.status() : android.status()),
  download: (o: { wifiOnly: boolean; description: string }) => (desk ? desk.download() : android.download(o)),
  remove: () => (desk ? desk.remove() : android.remove()),
  cancel: () => (desk ? desk.cancel() : android.cancel()),
  generate: (o: Parameters<DesktopGemma['generate']>[0]) => (desk ? desk.generate(o) : android.generate(o)),
  addListener: async (_ev: 'token', f: (e: { id: string; text: string }) => void): Promise<{ remove: () => void | Promise<void> }> => {
    if (desk) { const off = desk.onEvent((d) => { if (d.type === 'token' && d.id) f({ id: d.id, text: d.text ?? '' }); }); return { remove: off }; }
    return android.addListener('token', f);
  },
};

// Test builds: a stand-in answers instead of the real model (globalThis.__gemmaMock).
type Mock = (o: { system: string; prompt: string; image?: string }) => string | Promise<string>;
const mock = (): Mock | undefined => (import.meta.env.MODE === 'test' ? (globalThis as { __gemmaMock?: Mock }).__gemmaMock : undefined);

/** Gemma can run here (Android or PC app; test builds with the stand-in). */
export const gemmaAvailable = () => gemmaOnDevice || !!mock();
export async function gemmaStatus(): Promise<GemmaStatus | null> {
  if (mock()) return { state: 'ready' } as GemmaStatus;
  if (!gemmaOnDevice) return null;
  try { return await Gemma.status(); } catch { return null; }
}
export const gemmaDownload = (wifiOnly: boolean, description: string) => {
  // When it is ready (downloaded and checked) a notice inside the app says so.
  void import('./modelwatch').then((m) => m.watchModel('gemma', 'gemma'));
  return Gemma.download({ wifiOnly, description });
};
export const gemmaRemove = () => Gemma.remove();
export const gemmaCancel = () => Gemma.cancel().catch(() => {});
export const gemmaReady = async () => (await gemmaStatus())?.state === 'ready';
/**
 * Loads the model in the background when an AI panel opens (1.9.03): it takes several seconds on the tablet, and
 * this way it happens while the question is being written instead of after "Chiedi" is pressed. Only on Android
 * (the PC app loads it itself), only when it is downloaded, once.
 */
let warming: Promise<unknown> | null = null;
export function warmGemma() {
  if (warming || mock() || desk || Capacitor.getPlatform() !== 'android') return;
  // Free again when done: the model is let go after a while without questions, and the next panel loads it again.
  warming = gemmaStatus().then((st) => (st?.state === 'ready' && !st.loaded ? android.load() : null)).catch(() => {}).finally(() => { warming = null; });
}

let seq = 0;
// One answer at a time: the engine on the device holds a single conversation, a second request
// started while the first is still writing would fail or take its place (e.g. closing a panel and opening another).
let queue: Promise<unknown> = Promise.resolve();
/**
 * One answer from Gemma. onText receives the text so far, while it is being written.
 * image: a PNG/JPEG as base64 (no "data:" prefix).
 */
export async function askGemma(o: { system: string; prompt: string; image?: string; temperature?: number; maxTokens?: number; onText?: (t: string) => void }): Promise<string> {
  const m = mock();
  if (m) { const t = await m(o); o.onText?.(t); return t; }
  const run = queue.then(() => generateOne(o), () => generateOne(o));
  queue = run.catch(() => {});
  return run;
}
async function generateOne(o: { system: string; prompt: string; image?: string; temperature?: number; maxTokens?: number; onText?: (t: string) => void }): Promise<string> {
  const id = `g${Date.now()}-${++seq}`;
  let acc = '';
  const h = await Gemma.addListener('token', (e) => { if (e.id === id) { acc += e.text; o.onText?.(acc); } });
  try {
    const r = await Gemma.generate({ id, system: o.system, prompt: o.prompt, image: o.image, temperature: o.temperature ?? 0.2, maxTokens: o.maxTokens ?? 1024 });
    return r.text || acc;
  } finally {
    void h.remove();
  }
}
