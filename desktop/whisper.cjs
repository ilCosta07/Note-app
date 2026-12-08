// Speech to text on the PC: whisper.cpp (the same version and models as Registratore Lezioni,
// github.com/basoxxx/registratore-ai, used with the author's permission), run as a separate program.
// The page decodes the audio to a 16 kHz WAV; here it is transcribed and the text is sent back
// a sentence at a time. Models are downloaded once, into the app's data folder.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const BASE = 'https://github.com/ilCosta07/Note-app/releases/download/models/';
const MODELS = [
  { id: 'base', file: 'ggml-base-q8_0.bin', size: 81768585 },
  { id: 'small', file: 'ggml-small-q8_0.bin', size: 264464607 },
  { id: 'turbo', file: 'ggml-large-v3-turbo-q8_0.bin', size: 874188075 },
];
const binDir = () => process.env.NOTE_WHISPER_DIR || path.join(process.resourcesPath || '', 'whisper');
const exe = () => path.join(binDir(), process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
const modelDir = () => { const d = path.join(app.getPath('userData'), 'whisper'); fs.mkdirSync(d, { recursive: true }); return d; };
const downloads = new Map(); // id -> { bytes, abort }
let job = null; // running transcription

const send = (e, ch, data) => { try { e.sender.send(ch, data); } catch { /* window closed */ } };

ipcMain.handle('whisper-models', () => ({
  available: fs.existsSync(exe()),
  cores: os.cpus().length,
  models: MODELS.map((m) => {
    const f = path.join(modelDir(), m.file);
    const d = downloads.get(m.id);
    const have = fs.existsSync(f) ? fs.statSync(f).size : 0;
    return { id: m.id, size: m.size, state: d ? 'downloading' : have === m.size ? 'ready' : have ? 'broken' : 'none', bytes: d ? d.bytes : have };
  }),
}));

ipcMain.handle('whisper-download', async (e, id) => {
  const m = MODELS.find((x) => x.id === id);
  if (!m || downloads.has(id)) return;
  const f = path.join(modelDir(), m.file), part = f + '.part';
  const ac = new AbortController();
  const d = { bytes: 0, abort: () => ac.abort() };
  downloads.set(id, d);
  try {
    const res = await fetch(BASE + m.file, { signal: ac.signal });
    if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
    const out = fs.createWriteStream(part);
    // A write error (disk full…) ends the download with an error instead of crashing the app.
    let failed = null;
    out.on('error', (err) => { failed = err; out.emit('drain'); });
    const reader = res.body.getReader();
    let last = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      d.bytes += value.length;
      if (failed) { reader.cancel().catch(() => {}); throw failed; }
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      if (failed) { reader.cancel().catch(() => {}); throw failed; }
      if (Date.now() - last > 500) { last = Date.now(); send(e, 'whisper-event', { type: 'download', id, bytes: d.bytes, size: m.size }); }
    }
    await new Promise((r, j) => { if (failed) return j(failed); out.once('error', j); out.end(r); });
    if (fs.statSync(part).size !== m.size) throw new Error('size');
    fs.renameSync(part, f);
    send(e, 'whisper-event', { type: 'download', id, bytes: m.size, size: m.size, done: true });
  } catch (err) {
    fs.rmSync(part, { force: true });
    send(e, 'whisper-event', { type: 'download', id, error: String(err && err.message || err) });
  } finally {
    downloads.delete(id);
  }
});

ipcMain.handle('whisper-remove', (_e, id) => {
  const m = MODELS.find((x) => x.id === id);
  if (!m) return;
  downloads.get(id)?.abort();
  fs.rmSync(path.join(modelDir(), m.file), { force: true });
});

ipcMain.handle('whisper-cancel', () => { if (job) { job.cancelled = true; job.proc.kill(); } });

const hms = (s) => { const [h, m, x] = s.split(':'); return Math.round((Number(h) * 3600 + Number(m) * 60 + Number(x)) * 1000); };

/** 0.3 s of silence after the sound (16 kHz, 16 bit): whisper.cpp 1.7.6's VAD writes one sample past its buffer when
 *  speech reaches the very end of the file (live pieces always do). */
function padWav(b) {
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF') return b;
  const out = Buffer.concat([b, Buffer.alloc(9600)]);
  out.writeUInt32LE(out.length - 8, 4); out.writeUInt32LE(out.length - 44, 40);
  return out;
}

/** { id, wav (bytes), model, lang, prompt } → { dur } */
ipcMain.handle('whisper-transcribe', (e, o) => new Promise((resolve, reject) => {
  const m = MODELS.find((x) => x.id === o.model);
  const mf = m && path.join(modelDir(), m.file);
  if (!mf || !fs.existsSync(mf)) return reject(new Error('model missing'));
  if (!fs.existsSync(exe())) return reject(new Error('whisper missing'));
  const wav = path.join(os.tmpdir(), `note-whisper-${process.pid}-${Date.now()}.wav`);
  fs.writeFileSync(wav, padWav(Buffer.from(o.wav)));
  const threads = Math.max(2, Math.min(8, os.cpus().length - 1));
  const args = ['-m', mf, '-f', wav, '-l', o.lang || 'it', '-t', String(threads), '-pp', '-ml', '0'];
  if (o.model === 'turbo') args.push('-bs', '5');
  const vad = path.join(binDir(), 'ggml-silero-v5.1.2.bin');
  if (fs.existsSync(vad)) args.push('--vad', '-vm', vad);
  if (o.prompt) args.push('--prompt', o.prompt);
  // Live text while recording: the encoder sized to the short piece (two to three times faster).
  if (o.live && o.wav.length < 16000 * 2 * 28) args.push('-ac', String(Math.min(1500, Math.floor((o.wav.length - 44) / 640) + 64)), '-nf');
  const proc = spawn(exe(), args, { windowsHide: true });
  job = { proc, cancelled: false };
  const me = job;
  let buf = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    const segs = [];
    for (const l of lines) {
      const r = /^\[(\d+:\d+:[\d.]+) --> (\d+:\d+:[\d.]+)\]\s*(.*)$/.exec(l);
      if (r) segs.push({ t0: hms(r[1]), t1: hms(r[2]), text: r[3] });
    }
    if (segs.length) send(e, 'whisper-event', { type: 'segments', id: o.id, segs });
  });
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (chunk) => {
    const r = /progress =\s*(\d+)%/g; let x, last = null;
    while ((x = r.exec(chunk))) last = Number(x[1]);
    if (last != null) send(e, 'whisper-event', { type: 'progress', id: o.id, phase: 'text', p: last / 100 });
  });
  proc.on('close', (code) => {
    fs.rmSync(wav, { force: true });
    if (job === me) job = null;
    if (me.cancelled) reject(new Error('cancelled'));
    else if (code === 0) resolve({});
    else reject(new Error('whisper exit ' + code));
  });
  proc.on('error', (err) => { fs.rmSync(wav, { force: true }); reject(err); });
}));
