// Prova completa del testo dal vivo nell'app vera (build di prova): il microfono finto suona una lezione (WAV),
// la trascrizione passa da un finto motore "desktop" che usa whisper.cpp 1.7.6 come su Android (srv, modelli tenuti
// caricati, VAD, audio_ctx) o come sul PC (whisper-cli lanciato a ogni pezzo).
// Uso: node live.cjs <wav> <tablet|pc> <porta> [rallentamento]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const { server, wer, norm, REF } = require('./lib.cjs');
const [wav, mode, port, slowArg] = process.argv.slice(2);
const SLOW = +(slowArg || (mode === 'tablet' ? 3 : 1));
const times = JSON.parse(fs.readFileSync(wav.replace(/-(pulita|rumore|rumore-forte)\.wav$/, '-tempi.json'), 'utf8'));
const dur = times[times.length - 1].t1 + 2;
const srv = server();
const CLI = '/home/user/ggml-org/whisper.cpp/build/bin/whisper-cli';
const MODEL = { base: '/tmp/w/base.bin', small: '/tmp/w/small.bin' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = [];
async function transcribe(o) {
  const b = Buffer.from(o.wav, 'base64');
  const t0 = Date.now();
  let segs;
  if (mode === 'pc') { // come desktop/whisper.cjs
    const f = path.join(os.tmpdir(), 'lw' + Date.now() + '.wav');
    const pad = Buffer.concat([b, Buffer.alloc(9600)]); pad.writeUInt32LE(pad.length - 8, 4); pad.writeUInt32LE(pad.length - 44, 40); fs.writeFileSync(f, pad);
    const args = ['-m', MODEL[o.model], '-f', f, '-l', 'it', '-t', '4', '-pp', '-ml', '0', '--vad', '-vm', __dirname + '/silero.bin'];
    if (o.prompt) args.push('--prompt', o.prompt);
    if (o.live && b.length < 16000 * 2 * 28) args.push('-ac', String(Math.min(1500, Math.floor((b.length - 44) / 640) + 64)), '-nf');
    if (o.extra) args.push(...o.extra);
    const out = await new Promise((res) => { const p = spawn(CLI, args); let s = ''; p.stdout.on('data', (c) => (s += c)); p.on('close', () => res(s)); });
    fs.rmSync(f, { force: true });
    segs = out.split('\n').map((l) => /^\[(\d+):(\d+):([\d.]+) --> (\d+):(\d+):([\d.]+)\]\s*(.*)$/.exec(l)).filter(Boolean).map((r) => ({ t0: Math.round((+r[1] * 3600 + +r[2] * 60 + +r[3]) * 1000), t1: Math.round((+r[4] * 3600 + +r[5] * 60 + +r[6]) * 1000), text: r[7] }));
  } else { // come WhisperPlugin.java + whisper_jni.cpp
    const i16 = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length));
    const pcm = new Float32Array(i16.length); let ss = 0; for (let i = 0; i < i16.length; i++) { pcm[i] = i16[i] / 32768; ss += pcm[i] * pcm[i]; }
    const rms = Math.sqrt(ss / Math.max(1, pcm.length));
    const actx = o.live && pcm.length < 16000 * 28 ? Math.min(1500, Math.floor(pcm.length / 320) + 64) : 0;
    const r = rms <= 0.0001 ? { segs: [], ms: 0 } : await srv.run(pcm, { model: process.env.SWAP ? 'small' : o.model, prompt: o.prompt, threads: 4, vad: !o.warm, actx, opts: o.opts || {} });
    segs = r.segs;
    const spent = Date.now() - t0; await sleep(spent * (SLOW - 1)); // tablet più lento
  }
  calls.push({ at: Date.now(), ms: Date.now() - t0, audio: Math.round((b.length - 44) / 32), model: o.model, live: !!o.live, n: segs.length });
  return segs;
}
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + path.resolve(wav) + '%noloop', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__wsp', (o) => transcribe(o));
  await page.addInitScript(([ls]) => {
    const s = Object.assign({ newsOn: '0', newsSeen: '1.9.05', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', whisperModel: 'small', liveStt: '1', whisperAuto: '0' }, ls);
    for (const k in s) localStorage.setItem(k, s[k]);
    const subs = new Set();
    const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    globalThis.desktop = { whisper: {
      models: async () => ({ available: true, cores: 8, models: [{ id: 'base', size: 1, state: 'ready', bytes: 1 }, { id: 'small', size: 1, state: 'ready', bytes: 1 }, { id: 'turbo', size: 1, state: 'none', bytes: 0 }] }),
      download: async () => {}, remove: async () => {}, cancel: async () => {},
      transcribe: async (o) => { const segs = await globalThis.__wsp({ ...o, wav: b64(o.wav) }); if (segs.length) subs.forEach((f) => f({ type: 'segments', id: o.id, segs })); return {}; },
      onEvent: (cb) => { subs.add(cb); return () => subs.delete(cb); },
    } };
  }, [JSON.parse(process.env.LS || '{}')]);
  await page.goto('http://localhost:' + port + '/');
  await page.waitForTimeout(1500);
  // nuova nota a mano e registra
  await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const now = Date.now(); const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put({ id: 'n1', title: 'Lezione', blocks: [{ id: 'b1', type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: [{ id: 'p1', strokes: [] }] }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 }); tx.oncomplete = () => res(); }; }));
  await page.reload(); await page.waitForTimeout(1200);
  await page.locator('article.card').first().click(); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Registra audio' }).first().click();
  const tStart = Date.now();
  const samples = [];
  while (Date.now() - tStart < dur * 1000) {
    await sleep(250);
    const t = await page.evaluate(() => { const st = globalThis.__liveState?.(); return st ? [...st.segs, ...st.tail].map((x) => x.text).join(' ') : document.querySelector('.rec-live')?.innerText ?? ''; }).catch(() => '');
    samples.push({ s: (Date.now() - tStart) / 1000, t });
  }
  await page.getByRole('button', { name: 'Ferma e salva' }).click();
  const tStop = Date.now();
  for (let i = 0; i < 100; i++) { await page.waitForTimeout(200); const ok = await page.evaluate(async () => { const q = indexedDB.open('note-app'); const db = await new Promise((r) => { q.onsuccess = () => r(q.result); }); const n = await new Promise((r) => { const g = db.transaction('notes').objectStore('notes').get('n1'); g.onsuccess = () => r(g.result); }); return !!n?.blocks?.[0]?.audio?.length; }).catch(() => false); if (ok) break; }
  const stopMs = Date.now() - tStop;
  const saved = await page.evaluate(async () => { const q = indexedDB.open('note-app'); const db = await new Promise((r) => { q.onsuccess = () => r(q.result); }); const n = await new Promise((r) => { const g = db.transaction('notes').objectStore('notes').get('n1'); g.onsuccess = () => r(g.result); }); const a = n.blocks[0].audio?.[0]; return a ? (a.transcript || []).map((x) => x.text).join(' ') : null; });
  if (process.env.REC) { const b64 = await page.evaluate(async () => { const q = indexedDB.open('note-app'); const db = await new Promise((r) => { q.onsuccess = () => r(q.result); }); const n = await new Promise((r) => { const g = db.transaction('notes').objectStore('notes').get('n1'); g.onsuccess = () => r(g.result); }); const id = n.blocks[0].audio[0].file; const f = await new Promise((r) => { const g = db.transaction('files').objectStore('files').get(id); g.onsuccess = () => r(g.result); }); const u = new Uint8Array(await (f.blob || f.data).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }); fs.writeFileSync(process.env.REC, Buffer.from(b64, 'base64')); }
  await browser.close(); srv.close();
  // --- misure ---
  // ritardo per frase: quando compaiono (in qualsiasi forma) almeno il 60% delle parole della frase, rispetto alla sua fine
  const lag = [], firstWord = [];
  for (const f of times) {
    const ws = [...new Set(norm(f.text).filter((w) => w.length > 3))];
    const seen = (txt) => { const h = new Set(norm(txt)); return ws.filter((w) => h.has(w)).length / Math.max(1, ws.length); };
    const hit = samples.find((x) => x.s > f.t0 && seen(x.t) >= 0.6);
    lag.push(hit ? +(hit.s - f.t1).toFixed(1) : null);
    const fw = samples.find((x) => x.s > f.t0 && seen(x.t) > 0);
    firstWord.push(fw ? +(fw.s - f.t0).toFixed(1) : null);
  }
  // pause del testo: secondi di parlato in cui il testo non cambia per più di 4 s
  let stuck = 0, last = '', since = 0;
  for (const x of samples) { if (x.t !== last) { last = x.t; since = x.s; } else if (x.s - since > 4 && times.some((f) => x.s > f.t0 && x.s < f.t1 + 1)) stuck += 0.25; }
  const ok = lag.filter((x) => x != null).sort((a, b) => a - b);
  const med = (a) => a.length ? a[Math.floor(a.length / 2)] : null;
  const liveCalls = calls.filter((c) => c.live);
  const res = { wav: path.basename(wav), mode, slow: SLOW, salvaDopoMs: stopMs, primoTesto: samples.find((x) => x.t.trim())?.s ?? null,
    frasiMai: lag.filter((x) => x == null).length + '/' + times.length, ritardoMediano: med(ok), ritardo90: ok.length ? ok[Math.floor(ok.length * 0.9)] : null,
    primaParolaMediana: med(firstWord.filter((x) => x != null).sort((a, b) => a - b)),
    secondiFermo: stuck, dalVivo: wer(REF, samples[samples.length - 1].t), salvato: saved && wer(REF, saved),
    letture: liveCalls.length, letturaMs: Math.round(liveCalls.reduce((a, c) => a + c.ms, 0) / Math.max(1, liveCalls.length)), vuote: liveCalls.filter((c) => !c.n && c.audio > 1500).length, errori: errors.slice(0, 3) };
  console.log(JSON.stringify(res));
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ res, samples, calls, saved, lag }, null, 1));
})();
