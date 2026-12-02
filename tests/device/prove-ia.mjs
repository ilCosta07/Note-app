// Prove dell'IA sul tablet (app di prova "Note prova"): Gemma (scaricamento, caricamento, prima risposta,
// risposte successive, testo lungo, immagine) e Whisper (trascrizione di un WAV), con i tempi.
// Uso (Windows, cartella Note-prove):  node\node.exe prove-ia.mjs [gemma] [whisper] [--wav voce.wav] [--scarica]
// --scarica: scarica i modelli che mancano (Gemma circa 2,6 GB, Whisper small circa 0,5 GB) nell'app di prova.
// --offline: spegne Wi-Fi e dati del tablet, prova Gemma, Whisper e il riconoscimento della scrittura senza rete,
//   poi riaccende Wi-Fi e dati (anche se la prova si ferma a metà). I modelli devono essere già scaricati.
// Si collega solo alla pagina dell'app di prova (it.ilcosta.note.prova), mai all'app vera.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const PORT = 9222, PKG = 'it.ilcosta.note.prova', OUT = 'prove-out';
const DOWNLOAD = args.includes('--scarica');
const OFFLINE = args.includes('--offline');
const WAV = args.includes('--wav') ? args[args.indexOf('--wav') + 1] : null;
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--wav');
mkdirSync(OUT, { recursive: true });
const ADB = [join('platform-tools', 'adb.exe'), join('platform-tools', 'adb'), 'adb'].find((p) => p === 'adb' || existsSync(p));
const adb = (...a) => { try { return execFileSync(ADB, a, { encoding: 'utf8', timeout: 60000 }).trim(); } catch (e) { return 'ERR ' + (e.stderr || e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const pid = () => adb('shell', 'pidof', PKG).replace(/^ERR.*/s, '').split(/\s+/)[0];
const mem = () => { const m = adb('shell', 'dumpsys', 'meminfo', PKG).match(/TOTAL PSS:\s+(\d+)|TOTAL\s+(\d+)/); return m ? Math.round(+(m[1] || m[2]) / 1024) : null; };

let ws, seq = 0; const pending = new Map();
async function connect() {
  if (!pid()) { adb('shell', 'am', 'start', '-n', `${PKG}/it.ilcosta.note.MainActivity`); await sleep(6000); }
  const p = pid();
  const m = p ? adb('shell', 'cat', '/proc/net/unix').match(new RegExp(`@(webview_devtools_remote_${p})\\b`)) : null;
  if (!m) throw new Error('socket dell’app di prova non trovato');
  adb('forward', `tcp:${PORT}`, `localabstract:${m[1]}`);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const t = list.find((x) => x.type === 'page');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const d = JSON.parse(e.data); const q = pending.get(d.id); if (q) { pending.delete(d.id); d.error ? q.rej(new Error(d.error.message)) : q.res(d.result); } };
  ws.onclose = () => { for (const q of pending.values()) q.rej(new Error('collegamento chiuso (crash?)')); pending.clear(); };
}
const send = (method, params = {}, timeout = 900000) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('nessuna risposta: ' + method)); } }, timeout);
});
async function js(expr, timeout) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }, timeout);
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 400));
  return r.result.value;
}

const LEZIONE = `La fotosintesi clorofilliana è il processo con cui le piante, le alghe e alcuni batteri trasformano l'energia della luce in energia chimica. Avviene nei cloroplasti, organuli che contengono la clorofilla, un pigmento verde che assorbe soprattutto la luce rossa e blu. La reazione complessiva si scrive 6 CO2 + 6 H2O + luce → C6H12O6 + 6 O2: dall'anidride carbonica e dall'acqua si ottengono glucosio e ossigeno.
Il processo ha due fasi. Nella fase luminosa, che avviene nelle membrane dei tilacoidi, la luce eccita gli elettroni della clorofilla; l'acqua viene scissa (fotolisi) e libera ossigeno, mentre si producono ATP e NADPH. Nella fase oscura, o ciclo di Calvin, che avviene nello stroma, l'enzima RuBisCO fissa l'anidride carbonica sul ribulosio bifosfato; con l'energia di ATP e NADPH si forma la gliceraldeide-3-fosfato, da cui la pianta costruisce glucosio, amido e cellulosa.
Fattori che influenzano la fotosintesi: intensità della luce, concentrazione di CO2, temperatura e disponibilità di acqua. Oltre un certo valore di luce la velocità non aumenta più (punto di saturazione). Le piante C4, come il mais, e le piante CAM, come i cactus, hanno adattamenti che riducono la fotorespirazione e la perdita d'acqua nei climi caldi e secchi.
La fotosintesi è importante perché produce quasi tutto l'ossigeno dell'atmosfera, è alla base delle catene alimentari e ha formato, nel corso di milioni di anni, i combustibili fossili. La respirazione cellulare è il processo inverso: le cellule consumano glucosio e ossigeno per ottenere energia (ATP), liberando anidride carbonica e acqua.`;

const R = { inizio: new Date().toISOString(), gemma: {}, whisper: {} };
const save = () => writeFileSync(join(OUT, 'rapporto-ia.json'), JSON.stringify(R, null, 2));

/** One Gemma answer with times: first word, whole answer, characters per second. */
async function ask(name, o) {
  const r = await js(`
    const G = Capacitor.Plugins.Gemma; const id = 'p' + Date.now(); let first = 0, acc = '';
    const t0 = performance.now();
    const h = await G.addListener('token', (e) => { if (e.id === id) { if (!first) first = performance.now(); acc += e.text; } });
    let out, err;
    try { out = await G.generate({ id, ...${JSON.stringify(o)} }); } catch (e) { err = String(e.message || e); }
    h.remove();
    const t1 = performance.now(); const text = out?.text || acc;
    return { primaParolaMs: first ? Math.round(first - t0) : null, totaleMs: Math.round(t1 - t0), caratteri: text.length, carAlSecondo: first && t1 > first ? Math.round(text.length / ((t1 - first) / 1000)) : null, backend: out?.backend, errore: err, testo: text.slice(0, 600) };`, 900000);
  r.memMB = mem();
  log('Gemma', name, JSON.stringify({ ...r, testo: r.testo.slice(0, 80) }));
  R.gemma[name] = r; save();
  return r;
}

// ---------- senza rete ----------
let netOff = false;
function network(on) {
  adb('shell', 'svc', 'wifi', on ? 'enable' : 'disable');
  adb('shell', 'svc', 'data', on ? 'enable' : 'disable');
  netOff = !on;
}
const online = () => !/ERR|100% packet loss|unreachable/i.test(adb('shell', 'ping', '-c', '1', '-W', '3', '8.8.8.8'));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { if (netOff) network(true); process.exit(1); });
process.on('exit', () => { if (netOff) network(true); });

async function handwriting(name) {
  const glyphs = { '1': [[[0, 10], [10, 0], [10, 40]]], '2': [[[0, 8], [10, 0], [22, 4], [22, 14], [0, 40], [24, 40]]], '+': [[[0, 20], [24, 20]], [[12, 8], [12, 32]]], '3': [[[0, 2], [20, 2], [8, 18], [22, 26], [18, 38], [0, 38]]] };
  const strokes = []; let ox = 0, tt = 0;
  for (const ch of '12+3') { for (const l of glyphs[ch]) { const a = []; for (const [gx, gy] of l) { a.push(ox + gx, gy, tt); tt += 30; } strokes.push(a); tt += 150; } ox += 34; }
  const r = await js(`const t = performance.now(); try { const x = await Capacitor.Plugins.Handwriting.recognize({ strokes: ${JSON.stringify(strokes)}, lang: 'it', w: 140, h: 64 }); return { ms: Math.round(performance.now() - t), testo: x.text }; } catch (e) { return { ms: Math.round(performance.now() - t), errore: String(e.message || e) }; }`, 180000).catch((e) => ({ errore: e.message }));
  log('Scrittura', name, JSON.stringify(r));
  return r;
}

async function offline() {
  R.offline = {};
  network(false); await sleep(5000);
  R.offline.reteSpenta = !online(); log('Rete spenta:', R.offline.reteSpenta); save();
  if (!R.offline.reteSpenta) { R.offline.nota = 'la rete risulta ancora attiva: prova non valida'; }
  R.offline.scrittura = await handwriting('senza rete'); save();
  const st = await js(`return await Capacitor.Plugins.Gemma.status();`);
  R.offline.gemmaStato = st.state;
  if (st.state === 'ready') {
    const SYS = 'Sei un aiuto per lo studio. Rispondi in italiano, in modo chiaro e breve.';
    R.offline.gemmaBreve = await ask('offline-breve', { system: SYS, prompt: 'In una frase: che cos’è la fotosintesi?', temperature: 0.2, maxTokens: 120 });
    R.offline.gemmaFlashcard = await ask('offline-flashcard', { system: SYS, prompt: 'Dagli appunti scrivi 6 flashcard (domanda e risposta breve) in JSON: [{"q":"","a":""}]. Solo il JSON.\n\n' + LEZIONE, temperature: 0.55, maxTokens: 230 * 6 + 150 });
    R.offline.gemmaQuiz = await ask('offline-quiz', { system: SYS, prompt: 'Dagli appunti scrivi 6 domande a scelta multipla (4 opzioni, indica la giusta) in JSON: [{"q":"","a":["","","",""],"ok":0}]. Solo il JSON.\n\n' + LEZIONE, temperature: 0.55, maxTokens: 230 * 6 + 150 });
    R.offline.gemmaRiassunto = await ask('offline-riassunto', { system: SYS, prompt: 'Riassumi questi appunti in 5 punti brevi.\n\n' + LEZIONE, temperature: 0.3, maxTokens: 900 });
  }
  if (WAV && existsSync(WAV)) {
    const ready = (await js(`return await Capacitor.Plugins.Whisper.models();`)).models.filter((x) => x.state === 'ready').map((x) => x.id);
    const model = ready.includes('base') ? 'base' : ready[0];
    if (model) {
      const wav = readFileSync(WAV);
      await js(`await Capacitor.Plugins.Whisper.upload({ name: 'prova.wav', data: ${JSON.stringify(wav.toString('base64'))}, append: false }); return 1;`, 300000);
      R.offline.whisper = await js(`
        const W = Capacitor.Plugins.Whisper; const id = 'w' + Date.now(); const segs = []; const t0 = performance.now();
        const h = await W.addListener('segments', (e) => { if (e.id === id) segs.push(...e.segs); });
        let err; try { await W.transcribe({ id, name: 'prova.wav', model: ${JSON.stringify(model)}, lang: 'it', prompt: '' }); } catch (e) { err = String(e.message || e); }
        h.remove();
        return { modello: ${JSON.stringify(model)}, totaleMs: Math.round(performance.now() - t0), errore: err, testo: segs.map((s) => s.text).join(' ').slice(0, 300) };`, 1800000);
      log('Whisper senza rete', JSON.stringify({ ...R.offline.whisper, testo: R.offline.whisper.testo.slice(0, 80) }));
    }
  }
  save();
  network(true); await sleep(8000);
  R.offline.reteRiaccesa = online(); log('Rete riaccesa:', R.offline.reteRiaccesa); save();
}

async function gemma() {
  let st = await js(`return await Capacitor.Plugins.Gemma.status();`);
  R.gemma.stato = st; log('Gemma stato', JSON.stringify(st));
  if (st.state !== 'ready') {
    if (!DOWNLOAD) { R.gemma.nota = 'modello non scaricato (usa --scarica)'; save(); return; }
    const t0 = Date.now();
    await js(`Capacitor.Plugins.Gemma.download({ wifiOnly: true, description: 'Prova' }).catch(() => {}); return 1;`);
    for (let i = 0; i < 720; i++) {
      await sleep(10000);
      st = await js(`return await Capacitor.Plugins.Gemma.status();`);
      if (i % 6 === 0) log('Gemma scarica', st.state, Math.round(st.bytes / 1e6) + '/' + Math.round(st.total / 1e6) + ' MB');
      if (st.state === 'ready' || st.state === 'broken' || st.error) break;
    }
    R.gemma.scaricamento = { secondi: Math.round((Date.now() - t0) / 1000), stato: st }; save();
    if (st.state !== 'ready') return;
  }
  const t = Date.now();
  try { R.gemma.caricamento = { ...(await js(`return await Capacitor.Plugins.Gemma.load();`, 900000)), ms: Date.now() - t, memMB: mem() }; } catch (e) { R.gemma.caricamento = { errore: String(e.message), ms: Date.now() - t }; }
  log('Gemma caricato', JSON.stringify(R.gemma.caricamento)); save();
  const SYS = 'Sei un aiuto per lo studio. Rispondi in italiano, in modo chiaro e breve.';
  await ask('breve-1', { system: SYS, prompt: 'In una frase: che cos’è la fotosintesi?', temperature: 0.2, maxTokens: 120 });
  await ask('breve-2', { system: SYS, prompt: 'In una frase: che cos’è la respirazione cellulare?', temperature: 0.2, maxTokens: 120 });
  await ask('breve-3', { system: SYS, prompt: 'In una frase: a cosa serve la clorofilla?', temperature: 0.2, maxTokens: 120 });
  await ask('riassunto', { system: SYS, prompt: 'Riassumi questi appunti in 5 punti brevi.\n\n' + LEZIONE, temperature: 0.3, maxTokens: 900 });
  await ask('quiz-6', { system: SYS, prompt: 'Dagli appunti scrivi 6 domande a scelta multipla (4 opzioni, indica la giusta) in JSON: [{"q":"","a":["","","",""],"ok":0}]. Solo il JSON.\n\n' + LEZIONE, temperature: 0.55, maxTokens: 230 * 6 + 150 });
  const lungo = Array.from({ length: 4 }, (_, i) => `Nota ${i + 1}:\n` + LEZIONE).join('\n\n');
  await ask('chiedi-note', { system: SYS + ' Usa solo le note date e indica la nota da cui prendi la risposta.', prompt: `Note:\n${lungo}\n\nDomanda: dove avviene il ciclo di Calvin e quale enzima fissa la CO2?`, temperature: 0.2, maxTokens: 450 });
  await ask('traduci', { system: SYS, prompt: 'Traduci in inglese:\n' + LEZIONE.split('\n')[0], temperature: 0.1, maxTokens: 900 });
  const img = await js(`const c = document.createElement('canvas'); c.width = 640; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 200); g.fillStyle = '#123'; g.font = 'italic 72px cursive'; g.fillText('3x + 2 = 11', 60, 125); return c.toDataURL('image/png').split(',')[1];`);
  await ask('immagine', { system: SYS, prompt: 'Leggi l’esercizio scritto a mano nell’immagine e risolvilo passo per passo.', image: img, temperature: 0.2, maxTokens: 600 });
  await ask('breve-dopo', { system: SYS, prompt: 'In una frase: che cos’è il glucosio?', temperature: 0.2, maxTokens: 120 });
}

async function whisper() {
  const m = await js(`return await Capacitor.Plugins.Whisper.models();`);
  R.whisper.modelli = m; log('Whisper modelli', JSON.stringify(m.models.map((x) => x.id + ':' + x.state)), 'core', m.cores);
  const want = ['base', 'small'];
  for (const id of want) {
    const x = m.models.find((y) => y.id === id);
    if (x && x.state !== 'ready' && DOWNLOAD) {
      const t0 = Date.now();
      await js(`Capacitor.Plugins.Whisper.download({ id: ${JSON.stringify(id)}, wifiOnly: true, title: 'Prova' }).catch(() => {}); return 1;`);
      for (let i = 0; i < 360; i++) { await sleep(5000); const s = (await js(`return await Capacitor.Plugins.Whisper.models();`)).models.find((y) => y.id === id); if (s.state === 'ready' || s.error) break; }
      R.whisper['scarica-' + id] = { secondi: Math.round((Date.now() - t0) / 1000) };
    }
  }
  if (!WAV || !existsSync(WAV)) { R.whisper.nota = 'nessun file WAV (usa --wav voce.wav, 16 kHz mono)'; save(); return; }
  const wav = readFileSync(WAV); const secs = (wav.length - 44) / 32000;
  const models = (await js(`return await Capacitor.Plugins.Whisper.models();`)).models.filter((x) => x.state === 'ready').map((x) => x.id);
  for (const model of models) {
    // The plugin deletes the audio after each transcription (as the app does), so it is sent again for every model.
    await js(`await Capacitor.Plugins.Whisper.upload({ name: 'prova.wav', data: ${JSON.stringify(wav.toString('base64'))}, append: false }); return 1;`, 300000);
    const r = await js(`
      const W = Capacitor.Plugins.Whisper; const id = 'w' + Date.now(); const segs = []; let first = 0; const t0 = performance.now();
      const h = await W.addListener('segments', (e) => { if (e.id === id) { if (!first) first = performance.now(); segs.push(...e.segs); } });
      let err; try { await W.transcribe({ id, name: 'prova.wav', model: ${JSON.stringify(model)}, lang: 'it', prompt: '' }); } catch (e) { err = String(e.message || e); }
      h.remove();
      return { primoPezzoMs: first ? Math.round(first - t0) : null, totaleMs: Math.round(performance.now() - t0), errore: err, testo: segs.map((s) => s.text).join(' ').slice(0, 800) };`, 1800000);
    r.audioSecondi = Math.round(secs); r.velocita = r.totaleMs ? +(secs / (r.totaleMs / 1000)).toFixed(2) + '× tempo reale' : null; r.memMB = mem();
    log('Whisper', model, JSON.stringify({ ...r, testo: r.testo.slice(0, 100) }));
    R.whisper[model] = r; save();
  }
}

(async () => {
  await connect();
  R.device = adb('shell', 'getprop', 'ro.product.model');
  if (OFFLINE) { try { await offline(); } catch (e) { R.offline = { ...(R.offline || {}), fermo: String(e.message) }; log('Senza rete fermo', e.message); } finally { if (netOff) network(true); } R.fine = new Date().toISOString(); save(); process.exit(0); }
  if (!only.length || only.includes('gemma')) { try { await gemma(); } catch (e) { R.gemma.fermo = String(e.message); log('Gemma fermo', e.message); } }
  if (!pid()) { R.crash = adb('logcat', '-d', '-b', 'crash').slice(-4000); log('APP CHIUSA'); await connect(); }
  if (!only.length || only.includes('whisper')) { try { await whisper(); } catch (e) { R.whisper.fermo = String(e.message); log('Whisper fermo', e.message); } }
  if (!pid()) R.crash = (R.crash || '') + adb('logcat', '-d', '-b', 'crash').slice(-4000);
  R.fine = new Date().toISOString(); save();
  log('Rapporto in', join(OUT, 'rapporto-ia.json'));
  process.exit(0);
})().catch((e) => { console.error('FERMO:', e); R.fermo = String(e); save(); process.exit(1); });
