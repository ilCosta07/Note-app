// Gemma 4 E2B on the PC, fully offline: llama.cpp's llama-server (MIT, built with the app) runs the model
// (GGUF, Apache 2.0) with its picture reader. The files come from this app's own "models" release: the model in
// two pieces (GitHub takes files up to 2 GB), joined here and checked against the SHA-256 of the whole file.
// The server listens only on this computer (127.0.0.1) and starts when first needed.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');

const BASE = 'https://github.com/ilCosta07/Note-app/releases/download/models/';
const MODEL = { file: 'gemma-4-E2B-it-Q4_0.gguf', size: 2841481184, sha: '8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52', parts: 2 };
const MMPROJ = { file: 'mmproj-gemma-4-E2B-it-Q8_0.gguf', size: 557368096, sha: '042cc2561806cd3b5cb5efb25cab76911e3100c43cc09d854904f921924b1429' };
const TOTAL = MODEL.size + MMPROJ.size;
const MIN_RAM_GB = 7.5;

const binDir = () => process.env.NOTE_LLAMA_DIR || path.join(process.resourcesPath || '', 'llama');
const exe = () => path.join(binDir(), process.platform === 'win32' ? 'llama-server.exe' : 'llama-server');
const dir = () => { const d = path.join(app.getPath('userData'), 'gemma'); fs.mkdirSync(d, { recursive: true }); return d; };
const file = (f) => path.join(dir(), f);
const okFlag = () => file('verified.json');

let dl = null; // { bytes, abort, error }
let verifying = false;
let server = null; // { proc, port, ready: Promise }
const jobs = new Map(); // id -> AbortController

const send = (e, data) => { try { e.sender.send('gemma-event', data); } catch { /* window closed */ } };
const verified = () => { try { const v = JSON.parse(fs.readFileSync(okFlag(), 'utf8')); return v.model === MODEL.sha && v.mmproj === MMPROJ.sha && fs.existsSync(file(MODEL.file)) && fs.existsSync(file(MMPROJ.file)); } catch { return false; } };
const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

ipcMain.handle('gemma-status', () => {
  const ramGb = os.totalmem() / 1024 ** 3;
  let state = 'none';
  let bytes = sizeOf(file(MODEL.file)) + sizeOf(file(MMPROJ.file));
  if (dl) { state = 'downloading'; bytes = dl.bytes; }
  else if (verifying) state = 'verifying';
  else if (verified()) state = 'ready';
  else if (bytes) state = 'broken';
  return { supported: fs.existsSync(exe()) && ramGb >= MIN_RAM_GB, ramMb: Math.round(ramGb * 1024), state, bytes, total: TOTAL, loaded: !!server, backend: 'cpu', error: dl?.error };
});

async function fetchTo(url, dest, onBytes, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
  const out = fs.createWriteStream(dest);
  // A write error (disk full…) ends the download with an error instead of crashing the app.
  let failed = null;
  out.on('error', (err) => { failed = err; out.emit('drain'); });
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onBytes(value.length);
    if (failed) { reader.cancel().catch(() => {}); throw failed; }
    if (!out.write(value)) await new Promise((r) => out.once('drain', r));
    if (failed) { reader.cancel().catch(() => {}); throw failed; }
  }
  await new Promise((r, j) => { if (failed) return j(failed); out.once('error', j); out.end(r); });
}
const sha256 = (f) => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });

ipcMain.handle('gemma-download', async (e) => {
  if (dl) return;
  const ac = new AbortController();
  dl = { bytes: 0, abort: () => ac.abort() };
  let last = 0;
  const tick = (n) => { dl.bytes += n; if (Date.now() - last > 500) { last = Date.now(); send(e, { type: 'download', bytes: dl.bytes, total: TOTAL }); } };
  try {
    fs.rmSync(okFlag(), { force: true });
    // The model, piece by piece, appended into one file.
    const tmp = file(MODEL.file + '.part');
    fs.rmSync(tmp, { force: true });
    for (let i = 1; i <= MODEL.parts; i++) {
      const piece = file(`${MODEL.file}.part${i}`);
      await fetchTo(`${BASE}${MODEL.file}.part${i}`, piece, tick, ac.signal);
      await new Promise((res, rej) => fs.createReadStream(piece).pipe(fs.createWriteStream(tmp, { flags: 'a' })).on('finish', res).on('error', rej));
      fs.rmSync(piece, { force: true });
    }
    if (sizeOf(tmp) !== MODEL.size) throw new Error('size');
    fs.renameSync(tmp, file(MODEL.file));
    await fetchTo(BASE + MMPROJ.file, file(MMPROJ.file + '.part'), tick, ac.signal);
    if (sizeOf(file(MMPROJ.file + '.part')) !== MMPROJ.size) throw new Error('size');
    fs.renameSync(file(MMPROJ.file + '.part'), file(MMPROJ.file));
    dl = null;
    verifying = true;
    send(e, { type: 'verifying' });
    const [a, b] = await Promise.all([sha256(file(MODEL.file)), sha256(file(MMPROJ.file))]);
    if (a !== MODEL.sha || b !== MMPROJ.sha) { fs.rmSync(file(MODEL.file), { force: true }); fs.rmSync(file(MMPROJ.file), { force: true }); throw new Error('checksum'); }
    fs.writeFileSync(okFlag(), JSON.stringify({ model: a, mmproj: b }));
    send(e, { type: 'ready' });
  } catch (err) {
    send(e, { type: 'download', error: String(err && err.message || err) });
  } finally {
    dl = null; verifying = false;
  }
});

ipcMain.handle('gemma-remove', () => {
  dl?.abort();
  stopServer();
  for (const f of fs.readdirSync(dir())) fs.rmSync(file(f), { force: true });
});

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

function stopServer() { clearTimeout(idleTimer); if (server) { try { server.proc.kill(); } catch { /* gone */ } server = null; } }
// The model takes about 3 GB of memory while the server runs: it is stopped after 10 minutes without questions
// and starts again by itself at the next one.
const IDLE_MS = 10 * 60_000;
let idleTimer;
function stopLater() { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (!jobs.size) stopServer(); else stopLater(); }, IDLE_MS); }
app.on('before-quit', stopServer);

async function ensureServer() {
  if (server) return server.ready;
  if (!verified()) throw new Error('model missing');
  if (!fs.existsSync(exe())) throw new Error('llama missing');
  const port = await freePort();
  const threads = Math.max(2, Math.min(8, os.cpus().length - 1));
  const proc = spawn(exe(), ['-m', file(MODEL.file), '--mmproj', file(MMPROJ.file), '--host', '127.0.0.1', '--port', String(port),
    '-c', '4096', '-t', String(threads), '--no-webui', '-np', '1'], { windowsHide: true, stdio: 'ignore' });
  // (stdio ignored: nobody reads the server's log, and a full pipe would stop the server mid-answer.)
  const me = { proc, port, ready: null };
  me.ready = (async () => {
    for (let i = 0; i < 240; i++) { // up to 2 minutes the first time (the model is read from disk)
      if (proc.exitCode != null) throw new Error('llama exit ' + proc.exitCode);
      try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return me; } catch { /* starting */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('llama timeout');
  })();
  proc.on('close', () => { if (server === me) server = null; });
  server = me;
  try { return await me.ready; } catch (err) { stopServer(); throw err; }
}

/** { id, system, prompt, image?, temperature?, maxTokens? } → { text }; pieces arrive as 'token' events. */
ipcMain.handle('gemma-generate', async (e, o) => {
  clearTimeout(idleTimer);
  const s = await ensureServer();
  const ac = new AbortController();
  jobs.set(o.id, ac);
  const content = o.image ? [{ type: 'image_url', image_url: { url: `data:image/png;base64,${o.image}` } }, { type: 'text', text: o.prompt }] : o.prompt;
  try {
    const res = await fetch(`http://127.0.0.1:${s.port}/v1/chat/completions`, {
      method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json' },
      // No "thinking aloud" first: the answer comes straight away (as on Android).
      body: JSON.stringify({ stream: true, temperature: o.temperature ?? 0.2, max_tokens: o.maxTokens ?? 1024, chat_template_kwargs: { enable_thinking: false }, messages: [...(o.system ? [{ role: 'system', content: o.system }] : []), { role: 'user', content }] }),
    });
    if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        const d = l.slice(5).trim();
        if (d === '[DONE]') continue;
        try { const piece = JSON.parse(d).choices?.[0]?.delta?.content; if (piece) { text += piece; send(e, { type: 'token', id: o.id, text: piece }); } } catch { /* partial */ }
      }
    }
    return { text, backend: 'cpu' };
  } catch (err) {
    if (ac.signal.aborted) throw new Error('cancelled');
    throw err;
  } finally { jobs.delete(o.id); stopLater(); }
});

ipcMain.handle('gemma-cancel', () => { for (const ac of jobs.values()) ac.abort(); jobs.clear(); });
ipcMain.handle('gemma-unload', () => stopServer());
