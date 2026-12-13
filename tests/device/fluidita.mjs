// Prova sul tablet della 1.9.04 «pagine fluide» (punti 1, 9, 15): una nota di pagine piene di scrittura, scorrimento
// con il dito, zoom con due dita e ridisegno nitido, misurati con il disegnatore in sottofondo (inkworker) e senza.
// Stesso collegamento di prove.mjs (app di prova «Note prova», it.ilcosta.note.prova, WebView in debug via adb).
// Uso (Windows, dalla cartella Note-prove):  node\node.exe fluidita.mjs [--no-adb] [--port 9222] [--traccia]
// --traccia: registra cosa fa il tablet durante lo «zoom avanti» (con e senza disegnatore) e ne scrive il riassunto in
// prove-out\fluidita-traccia.json: i lavori più lunghi di ogni filo (app, grafica, disegnatore).
// Rapporto: prove-out\fluidita.json + schermate prove-out\fluidita-*.jpg. Non tocca mai l'app vera.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const NO_ADB = args.includes('--no-adb');
const TRACE = args.includes('--traccia');
const PORT = +(args[args.indexOf('--port') + 1] || 0) || 9222;
const PKG = 'it.ilcosta.note.prova';
const OUT = 'prove-out';
mkdirSync(OUT, { recursive: true });
const ADB = [join('platform-tools', 'adb.exe'), join('platform-tools', 'adb'), 'adb'].find((p) => p === 'adb' || existsSync(p));
const adb = (...a) => { try { return execFileSync(ADB, a, { encoding: 'utf8', timeout: 60000 }).trim(); } catch (e) { return 'ERR ' + (e.stderr || e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const pid = () => (NO_ADB ? '1' : adb('shell', 'pidof', PKG).replace(/^ERR.*/s, ''));
async function launch() {
  if (NO_ADB) return;
  if (!pid()) adb('shell', 'am', 'start', '-n', `${PKG}/it.ilcosta.note.MainActivity`);
  for (let i = 0; i < 40 && !pid(); i++) await sleep(500);
  await sleep(2500);
  for (let i = 0; i < 30; i++) {
    const p = pid(), m = p ? adb('shell', 'cat', '/proc/net/unix').match(new RegExp(`@(webview_devtools_remote_${p})\\b`)) : null;
    if (m) { adb('forward', `tcp:${PORT}`, `localabstract:${m[1]}`); return; }
    await sleep(1000);
  }
  throw new Error('socket del WebView non trovato (l’APK è in debug?)');
}
let ws, seq = 0;
let traceEv = [], traceDone = null;
async function traceStart() { traceEv = []; await send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,blink,cc,gpu,viz,v8', transferMode: 'ReportEvents' }); }
/** The longest work of each thread while tracing: what took the time (names and totals in ms). */
async function traceStop() {
  const done = new Promise((r) => (traceDone = r));
  await send('Tracing.end'); await Promise.race([done, sleep(20000)]);
  const names = {}; for (const e of traceEv) if (e.ph === 'M' && e.name === 'thread_name') names[e.pid + ':' + e.tid] = e.args.name;
  const by = {};
  for (const e of traceEv) {
    if (e.ph !== 'X' || !e.dur) continue;
    const th = names[e.pid + ':' + e.tid] || '?';
    const t = (by[th] ??= { tot: {}, long: [] });
    t.tot[e.name] = (t.tot[e.name] || 0) + e.dur / 1000;
    if (e.dur > 40000 && /RunTask|ThreadControllerImpl|HandlePostMessage|Commit|Paint|DrawFrame|FunctionCall|TimerFire|FireAnimationFrame/.test(e.name)) t.long.push([e.name, Math.round(e.dur / 1000), (e.args?.data?.functionName || '')]);
  }
  const out = {};
  for (const [th, t] of Object.entries(by)) {
    const top = Object.entries(t.tot).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, v]) => [n, Math.round(v)]);
    if (top[0]?.[1] > 20) out[th] = { top, lunghi: t.long.sort((a, b) => b[1] - a[1]).slice(0, 12) };
  }
  return out;
}
const pending = new Map(), errors = [];
async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const t = list.find((x) => x.type === 'page' && !/devtools/.test(x.url));
  if (!t) throw new Error('nessuna pagina');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === 'Tracing.dataCollected') { traceEv.push(...d.params.value); return; }
    if (d.method === 'Tracing.tracingComplete') { traceDone?.(); return; }
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    else if (d.method === 'Runtime.exceptionThrown') errors.push('ECCEZIONE ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
    else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || String(d.params.args?.[0]?.value ?? '').includes('ink worker'))) errors.push(d.params.type + ' ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  };
  await send('Runtime.enable'); await send('Page.enable');
  if (NO_ADB) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}
function send(method, params = {}, timeout = 120000) {
  return new Promise((res, rej) => {
    if (!ws || ws.readyState !== 1) return rej(new Error('collegamento chiuso (crash?)'));
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('nessuna risposta: ' + method)); } }, timeout);
  });
}
async function js(expr, timeout) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }, timeout);
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
  return r.result.value;
}
async function shot(name) { try { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }, 8000); writeFileSync(join(OUT, 'fluidita-' + name + '.jpg'), Buffer.from(r.data, 'base64')); } catch { /* ignore */ } }
const SKIP = { newsSeen: '1.9.04', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' };

// A note of pages full of handwriting: ~30 lines of words, each letter one or two short strokes with smooth pressure.
const SEED = `
  let s = 7; const rnd = (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };
  const page = () => { const out = []; for (let line = 0; line < 30; line++) { const y0 = 60 + line * 35; let x = 40;
    while (x < 740) { const wl = rnd(3, 8) | 0; for (let l = 0; l < wl; l++) { const per = rnd(1, 3) | 0; for (let k = 0; k < per; k++) {
      const a = []; let px = x + rnd(0, 6), py = y0 + rnd(-6, 6); const ph = rnd(0, 6), amp = rnd(0.1, 0.3);
      for (let i = 0; i < 18; i++) { px += rnd(-1.2, 1.8); py += Math.sin(i / 2) * rnd(0.5, 2); a.push(+px.toFixed(1), +py.toFixed(1), +(0.55 + amp * Math.sin(ph + i / 4)).toFixed(3)); }
      out.push({ tool: 'pen', color: 'ink', size: 1.5, pressure: true, pts: a }); } x += rnd(7, 11); } x += rnd(10, 18); } } return out; };
  const now = Date.now();
  const blk = { id: crypto.randomUUID(), type: 'ink', paper: { kind: 'lines', spacing: 8, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: Array.from({ length: 8 }, () => ({ id: crypto.randomUUID(), strokes: page() })) };
  const note = { id: 'prova-fluidita', title: 'Prova pagine piene', blocks: [blk], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now + 1e7, deletedAt: null, dirty: 0 };
  await new Promise((res, rej) => { const q = indexedDB.open('note-app'); q.onerror = () => rej(q.error); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(note); tx.oncomplete = () => { q.result.close(); res(); }; tx.onerror = () => rej(tx.error); }; });
  return blk.pages[0].strokes.length;`;
const REC = `window.__fr = []; window.__lts = []; let last = performance.now(); const tick = (t) => { window.__fr.push(t - last); last = t; if (window.__fr.length < 5000) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lts.push(e.duration))).observe({ type: 'longtask' }); } catch {} return 1;`;
const STATS = `const f = window.__fr.slice(1), s = [...f].sort((a, b) => a - b); const r = { frame: +(f.reduce((a, b) => a + b, 0) / Math.max(1, f.length)).toFixed(1), p95: Math.round(s[Math.floor(s.length * 0.95)] || 0), max: Math.round(s[s.length - 1] || 0), scatti: f.filter((x) => x > 50).length, frames: f.length, blocchi: window.__lts.length, bloccoTot: Math.round(window.__lts.reduce((a, b) => a + b, 0)), bloccoMax: Math.round(Math.max(0, ...window.__lts)) }; window.__fr = []; window.__lts = []; return r;`;
const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts });
async function swipe(x, y0, y1, steps = 12) { await touch('touchStart', [{ x, y: y0 }]); for (let i = 1; i <= steps; i++) { await touch('touchMove', [{ x, y: y0 + ((y1 - y0) * i) / steps }]); await sleep(16); } await touch('touchEnd', []); }
async function pinch(cx, cy, from, to, steps = 16) { const pt = (d) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }]; await touch('touchStart', pt(from)); for (let i = 1; i <= steps; i++) { await touch('touchMove', pt(from + ((to - from) * i) / steps)); await sleep(16); } await touch('touchEnd', []); }

const traces = {};
async function round(worker) {
  await js(`const s = ${JSON.stringify({ ...SKIP, inkWorker: worker ? '1' : '0' })}; for (const k in s) localStorage.setItem(k, s[k]); return 1;`);
  await send('Page.reload'); await sleep(4000);
  const tratti = await js(SEED);
  await send('Page.reload'); await sleep(4000);
  await js(`const c = [...document.querySelectorAll('article.card')].find((e) => /Prova pagine piene/.test(e.textContent)); c?.click(); return !!c;`);
  // A note just created is read by the handwriting recognition 3 s after it opens, then saved (a one-off: pages
  // already read are skipped): the measures start after that, so they show scrolling and zooming, not that.
  await sleep(15000);
  const { w, h } = await js(`return { w: innerWidth, h: innerHeight };`);
  const cx = w / 2, cy = h / 2;
  const r = { disegnatore: worker ? 'in sottofondo' : 'sul filo principale', trattiPerPagina: tratti, attivo: await js(`return typeof globalThis.__inkPending === 'function' && localStorage.getItem('inkWorker') !== '0';`) };
  await js(REC); await sleep(300); await js(STATS);
  for (let i = 0; i < 6; i++) { await swipe(cx, h * 0.8, h * 0.2); await sleep(120); }
  await sleep(1200); r.scorriGiu = await js(STATS);
  for (let i = 0; i < 6; i++) { await swipe(cx, h * 0.2, h * 0.8); await sleep(120); }
  await sleep(1200); r.scorriSu = await js(STATS);
  if (TRACE) await traceStart();
  await pinch(cx, cy, w * 0.1, w * 0.3); await sleep(1500); r.zoomAvanti = await js(STATS);
  if (TRACE) traces[worker ? 'conDisegnatore' : 'senza'] = await traceStop();
  await shot((worker ? 'on' : 'off') + '-zoom');
  for (let i = 0; i < 4; i++) { await swipe(cx, h * 0.75, h * 0.25); await sleep(120); }
  await sleep(1200); r.scorriConZoom = await js(STATS);
  await pinch(cx, cy, w * 0.3, w * 0.06); await sleep(1500); r.zoomIndietro = await js(STATS);
  await pinch(cx, cy, w * 0.06, w * 0.15); await sleep(1500); r.zoomTorna = await js(STATS);
  r.ridisegno = await js(`const t0 = performance.now(); dispatchEvent(new Event('ink-relayout')); const ferma = performance.now() - t0; let n = 0; while ((globalThis.__inkPending?.() ?? 0) > 0 && n++ < 1000) await new Promise((q) => setTimeout(q, 5)); return { appFermaMs: Math.round(ferma), nitidaDopoMs: Math.round(performance.now() - t0) };`, 30000);
  await sleep(500); r.duranteRidisegno = await js(STATS);
  await shot((worker ? 'on' : 'off') + '-fine');
  return r;
}

(async () => {
  const rep = { quando: new Date().toISOString(), errori: errors };
  try {
    await launch(); await connect();
    rep.conDisegnatore = await round(true);
    log('con disegnatore', JSON.stringify(rep.conDisegnatore));
    rep.senza = await round(false);
    log('senza', JSON.stringify(rep.senza));
    // Back to normal, and the test note removed.
    await js(`localStorage.removeItem('inkWorker'); await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').delete('prova-fluidita'); tx.oncomplete = () => { q.result.close(); res(); }; }; q.onerror = () => res(); }); return 1;`);
    await send('Page.reload');
  } catch (e) { rep.errore = String(e.message || e); log('ERRORE', rep.errore); }
  writeFileSync(join(OUT, 'fluidita.json'), JSON.stringify(rep, null, 2));
  if (TRACE) writeFileSync(join(OUT, 'fluidita-traccia.json'), JSON.stringify(traces, null, 1));
  log('rapporto in', join(OUT, 'fluidita.json'));
  process.exit(0);
})();
