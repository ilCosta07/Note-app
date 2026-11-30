/// <reference lib="webworker" />
// The math engine runs here, away from the screen: Python (Pyodide) + SymPy, all on the device.
import solverSrc from './solver.py?raw';

type Py = { runPython: (code: string) => string; FS: { writeFile: (p: string, d: string) => void }; unpackArchive: (b: Uint8Array, fmt: string, o?: object) => void };
let py: Py | null = null;
let ready: Promise<void> | null = null;

async function init(base: string) {
  const root = new URL('cas/', base).href;
  const { loadPyodide } = await import(/* @vite-ignore */ root + 'py/pyodide.mjs');
  py = await loadPyodide({ indexURL: root + 'py/' }) as Py;
  const zip = new Uint8Array(await (await fetch(root + 'sympy-pyc.zip')).arrayBuffer());
  py.unpackArchive(zip, 'zip', { extractDir: '/home/pyodide' });
  py.FS.writeFile('/home/pyodide/solver.py', solverSrc);
  py.runPython('import solver');
}

self.onmessage = async (e: MessageEvent) => {
  const { id, type, base, req } = e.data as { id: number; type: 'init' | 'run'; base: string; req?: unknown };
  try {
    if (!ready) ready = init(base);
    await ready;
    if (type === 'init') { postMessage({ id, ok: true }); return; }
    const out = py!.runPython(`solver.run(${JSON.stringify(JSON.stringify(req))})`);
    postMessage({ id, res: JSON.parse(out) });
  } catch (err) {
    ready = null;
    postMessage({ id, res: { ok: false, error: 'engine', detail: String(err instanceof Error ? err.message : err).slice(-400) } });
  }
};
