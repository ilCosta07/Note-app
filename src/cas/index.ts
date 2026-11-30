// Talks to the math engine (a worker). The engine starts on first use; a calculation that takes too long
// is stopped (the worker is replaced) so the app never hangs.
export interface CasRequest {
  input: string;
  op: 'auto' | 'preview' | 'solve' | 'simplify' | 'factor' | 'expand' | 'value' | 'diff' | 'integrate' | 'limit' | 'series' | 'study' | 'matrix' | 'balance' | 'plot';
  var?: string; vars?: string[]; order?: number; a?: string; b?: string; point?: string; dir?: '+' | '-' | '+-'; what?: string; complex?: boolean;
  x0?: number; x1?: number; n?: number;
}
export interface CasCurve { tex: string; expr: string; segs: [number, number][][] }
export interface CasResult {
  ok: boolean; error?: string; detail?: string; op?: string;
  /** How the input was understood (LaTeX), one per equation / expression. */
  tex?: string[];
  /** Result lines: LaTeX, or "@key|LaTeX" for a labelled line, or "@key" for a sentence. */
  lines?: string[]; nums?: (string | null)[];
  steps?: [string, string][];
  curves?: CasCurve[]; yRange?: [number, number];
}

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, (r: CasResult) => void>();
let state: 'off' | 'starting' | 'ready' = 'off';
const listeners = new Set<(s: typeof state) => void>();
const setState = (s: typeof state) => { state = s; listeners.forEach((f) => f(s)); };
export const casState = () => state;
export const onCasState = (f: (s: typeof state) => void) => { listeners.add(f); return () => void listeners.delete(f); };

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const { id, res } = e.data; const f = waiting.get(id); waiting.delete(id); f?.(res ?? { ok: true }); };
  worker.onerror = () => { stop(); };
  setState('starting');
  const id = ++seq;
  waiting.set(id, (r) => setState(r.ok === false ? 'off' : 'ready'));
  worker.postMessage({ id, type: 'init', base: document.baseURI });
  return worker;
}
function stop() {
  worker?.terminate();
  worker = null;
  setState('off');
  for (const [, f] of waiting) f({ ok: false, error: 'timeout' });
  waiting.clear();
}

/** Start the engine in the background (when the panel opens), so the first answer is quick. */
export const warmCas = () => void start();

/** Run one request. The first one waits for the engine to start (a few seconds); later ones are fast. */
export function cas(req: CasRequest, timeoutMs = 30000): Promise<CasResult> {
  const w = start();
  const id = ++seq;
  return new Promise((resolve) => {
    const t = setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); stop(); resolve({ ok: false, error: 'timeout' }); } }, state === 'ready' ? timeoutMs : timeoutMs + 60000);
    waiting.set(id, (r) => { clearTimeout(t); resolve(r); });
    w.postMessage({ id, type: 'run', base: document.baseURI, req });
  });
}
