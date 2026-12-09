// Gemma 4 E2B on the device (Android app): reads handwritten exercises and explains steps.
// The model is downloaded once on request (about 2.6 GB); after that it works without internet.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { $t } from './i18n';

export interface GemmaStatus {
  supported: boolean; ramMb: number;
  state: 'none' | 'downloading' | 'verifying' | 'ready' | 'broken';
  bytes: number; total: number; loaded: boolean; backend: string; paused?: boolean; error?: string;
  /** Android: processor only (chosen, or after the GPU got stuck); the last error of the engine. */ cpu?: boolean; lastError?: string;
}
interface GemmaNative {
  status(): Promise<GemmaStatus>;
  download(o: { wifiOnly: boolean; description: string }): Promise<void>;
  remove(): Promise<void>;
  load(o?: { cpu?: boolean }): Promise<{ backend: string }>;
  unload(): Promise<void>;
  generate(o: { id: string; system: string; prompt: string; image?: string; temperature?: number; maxTokens?: number }): Promise<{ text: string; backend: string }>;
  cancel(): Promise<void>;
  addListener(ev: 'token', f: (e: { id: string; text: string }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'stage', f: (e: { id: string; stage: 'loading' | 'reading'; backend: string }) => void): Promise<PluginListenerHandle>;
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
/** Android: use only the processor (slower, works everywhere) or the GPU again. */
export const gemmaUseCpu = (cpu: boolean) => android.load({ cpu });
/** Stops the answer being written. The waiting request is let go here at once with what was written so far:
 *  if the engine never reported the end of a stopped answer, every later request waited behind it for ever
 *  (the AI looked broken until the app was closed). */
export const gemmaCancel = () => { const c = current; current = null; c?.stop(); return Gemma.cancel().catch(() => {}); };
let current: { stop: () => void } | null = null;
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
/** What the AI is doing now, for the panels ("gemma-stage" event): loading the model, reading, or writing. */
export type GemmaStage = { stage: 'loading' | 'reading' | 'writing' | 'cpu' | ''; since: number; backend?: string };
const setStage = (stage: GemmaStage['stage'], backend?: string) => dispatchEvent(new CustomEvent<GemmaStage>('gemma-stage', { detail: { stage, since: Date.now(), backend } }));
/** No word at all after this long while reading on the GPU: it is taken as stuck and the processor is used. */
const GPU_STUCK_MS = 120_000;
/** No new word for this long after the answer began: it is over. */
const QUIET_MS = 30_000;

async function generateOne(o: { system: string; prompt: string; image?: string; temperature?: number; maxTokens?: number; onText?: (t: string) => void }, retried = false): Promise<string> {
  const id = `g${Date.now()}-${++seq}`;
  let acc = '';
  let stuck = 0, onGpu = false, stuckHit: () => void = () => {};
  const isStuck = new Promise<'stuck'>((res) => { stuckHit = () => res('stuck'); });
  // Safety net: once words have come, a long silence means the engine finished without saying so; the
  // answer is taken as it is (the plugin stops the engine and hands back the text so far).
  let quiet = 0;
  // 1.9.05: «current» is set before anything is awaited: a panel closed while the listeners were being added
  // (or the model loaded) stopped nothing, and the next request waited behind an answer nobody would read.
  let stop = () => {};
  let halted = false;
  const stopped = new Promise<string>((res) => { stop = () => { halted = true; res(acc); }; });
  const me = { stop: () => stop() };
  current = me;
  const h = await Gemma.addListener('token', (e) => {
    if (e.id !== id) return;
    if (!acc) { clearTimeout(stuck); setStage('writing'); }
    acc += e.text; o.onText?.(acc);
    clearTimeout(quiet); quiet = window.setTimeout(() => { stop(); void Gemma.cancel().catch(() => {}); }, QUIET_MS);
  });
  // Android tells when the model is being loaded and when it starts reading the request.
  const hs = android && !desk ? await android.addListener('stage', (e) => {
    if (e.id !== id) return;
    setStage(e.stage, e.backend);
    onGpu = e.backend === 'gpu';
    if (e.stage === 'reading' && onGpu && !retried) { clearTimeout(stuck); stuck = window.setTimeout(stuckHit, GPU_STUCK_MS); }
  }).catch(() => null) : null;
  try {
    if (halted) return acc;
    const gen = Gemma.generate({ id, system: o.system, prompt: o.prompt, image: o.image, temperature: o.temperature ?? 0.2, maxTokens: o.maxTokens ?? 1024 })
      .then((r) => r.text || acc, (e: unknown) => { throw friendly(e); });
    gen.catch(() => {});
    const r = await Promise.race([gen, stopped, isStuck]);
    if (r !== 'stuck') return r;
    // The GPU of this device did not answer: stopped, the model is loaded again on the processor (remembered), and
    // the same request is asked once more.
    await Gemma.cancel().catch(() => {});
    setStage('cpu');
    await android.load({ cpu: true });
    return await generateOne(o, true);
  } finally {
    clearTimeout(stuck); clearTimeout(quiet);
    if (current === me) current = null;
    setStage('');
    void h.remove(); void hs?.remove();
  }
}
/** The engine's errors in words: the commonest is notes too long for what Gemma can read at once. */
export const tooLong = (e: unknown) => /context|exceed|too (long|many)|max.?num.?tokens|input.*token|token.*limit/i.test(e instanceof Error ? e.message : String(e));
function friendly(e: unknown): Error {
  const m = e instanceof Error ? e.message : String(e);
  if (/model missing/i.test(m)) return new Error($t("il modello non è pronto: riscaricalo in Impostazioni → Funzioni → Intelligenza artificiale"));
  return e instanceof Error ? e : new Error(m);
}

/** What the AI is doing, in words, with the seconds waited (for the panels while no answer is written yet). */
export function stageLabel(st: GemmaStage | null, now = Date.now()): string {
  if (!st || !st.stage || st.stage === 'writing') return '';
  const sec = Math.max(0, Math.round((now - st.since) / 1000));
  if (st.stage === 'loading') return $t("Carico l’IA nella memoria… {0} s (dopo l’apertura dell’app può volerci fino a un minuto)", [sec]);
  if (st.stage === 'cpu') return $t("La scheda grafica non risponde: passo al processore, che è più lento ma sicuro…");
  return $t("Leggo gli appunti… {0} s ({1})", [sec, st.backend === 'cpu' ? $t("con il processore: più è lungo il materiale, più ci vuole") : $t("scheda grafica")]);
}
