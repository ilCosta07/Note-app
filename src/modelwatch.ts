// 1.9.03: when a model downloaded in the background (Gemma, or a transcription model) has finished and has been
// checked, a small notice inside the app says it is ready, with a short tour of what it does.
// Settings → Funzioni → Intelligenza artificiale: "Avvisami quando un modello è pronto" (on by default).

export type ModelKind = 'gemma' | 'whisper';
export interface Pending { kind: ModelKind; id: string; at: number }

export const getReadyNotice = () => { try { return localStorage.getItem('modelReadyNotice') !== '0'; } catch { return true; } };
export const setReadyNotice = (on: boolean) => { try { localStorage.setItem('modelReadyNotice', on ? '1' : '0'); } catch { /* ignore */ } };

const KEY = 'pendingModels';
const load = (): Pending[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const save = (p: Pending[]) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ } };

let timer = 0;
/** A download was started: keep an eye on it until it is ready (or given up after two days). */
export function watchModel(kind: ModelKind, id: string) {
  save([...load().filter((p) => !(p.kind === kind && p.id === id)), { kind, id, at: Date.now() }]);
  startWatch();
}

async function state(p: Pending): Promise<'ready' | 'busy' | 'gone'> {
  if (p.kind === 'gemma') {
    const { gemmaStatus } = await import('./gemma');
    const s = await gemmaStatus();
    if (!s) return 'gone';
    return s.state === 'ready' ? 'ready' : s.state === 'downloading' || s.state === 'verifying' ? 'busy' : 'gone';
  }
  const { listModels } = await import('./transcribe');
  const m = (await listModels())?.models.find((x) => x.id === p.id);
  if (!m) return 'gone';
  return m.state === 'ready' ? 'ready' : m.state === 'downloading' ? 'busy' : 'gone';
}

async function check() {
  const list = load();
  if (!list.length) { clearInterval(timer); timer = 0; return; }
  const keep: Pending[] = [];
  for (const p of list) {
    let s: 'ready' | 'busy' | 'gone' = 'busy';
    try { s = await state(p); } catch { /* try again later */ }
    if (s === 'ready') {
      if (getReadyNotice()) dispatchEvent(new CustomEvent('model-ready', { detail: p }));
      if (p.kind === 'gemma') void import('./textrec').then((m) => m.setGemmaOk(true));
    // Right after the tap the download may not have started yet: it counts as under way for a minute.
    } else if ((s === 'busy' || Date.now() - p.at < 60000) && Date.now() - p.at < 2 * 86400000) keep.push(p);
  }
  // Another check may have changed the list meanwhile: only what was looked at here is replaced.
  const now = load().filter((p) => !list.some((q) => q.kind === p.kind && q.id === p.id));
  save([...keep, ...now]);
  if (!keep.length && !now.length) { clearInterval(timer); timer = 0; }
}

/** Checks every few seconds while something is being downloaded (also after the app is opened again). */
export function startWatch() {
  if (timer || !load().length) return;
  timer = window.setInterval(() => void check(), 8000);
  void check();
}
