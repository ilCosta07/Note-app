// Prove sul tablet (app di prova "Note prova", it.ilcosta.note.prova): si collega alla pagina dell'app con il
// protocollo di Chrome (WebView in debug) tramite adb, prova le funzioni una per una e scrive un rapporto.
// Uso (Windows, dalla cartella Note-prove):  node\node.exe prove.mjs [nomi delle prove...] [--no-adb] [--port 9222]
// Senza nomi fa tutte le prove. Rapporto: prove-out\rapporto.json + schermate prove-out\*.png + logcat.
// Non tocca mai l'app vera (it.ilcosta.note).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const NO_ADB = args.includes('--no-adb');
const PORT = +(args[args.indexOf('--port') + 1] || 0) || 9222;
const only = args.filter((a) => !a.startsWith('--') && !/^\d+$/.test(a));
const PKG = 'it.ilcosta.note.prova';
const OUT = 'prove-out';
mkdirSync(OUT, { recursive: true });
const ADB = [join('platform-tools', 'adb.exe'), join('platform-tools', 'adb'), 'adb'].find((p) => p === 'adb' || existsSync(p));
const adb = (...a) => { try { return execFileSync(ADB, a, { encoding: 'utf8', timeout: 60000 }).trim(); } catch (e) { return 'ERR ' + (e.stderr || e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------- adb: app, socket del WebView, crash ----------
const pid = () => (NO_ADB ? '1' : adb('shell', 'pidof', PKG).replace(/^ERR.*/s, ''));
async function launch() {
  if (NO_ADB) return;
  adb('shell', 'am', 'start', '-n', `${PKG}/it.ilcosta.note.MainActivity`);
  for (let i = 0; i < 40 && !pid(); i++) await sleep(500);
  await sleep(2500);
}
async function forward() {
  if (NO_ADB) return;
  for (let i = 0; i < 30; i++) {
    const p = pid();
    const unix = adb('shell', 'cat', '/proc/net/unix');
    // Only the socket of the test app's own process: never another app's page (the real Note keeps the notes).
    const m = p ? unix.match(new RegExp(`@(webview_devtools_remote_${p})\\b`)) : null;
    if (p && m) { adb('forward', `tcp:${PORT}`, `localabstract:${m[1]}`); return; }
    await sleep(1000);
  }
  throw new Error('socket del WebView non trovato (l’APK è in debug?)');
}
let logcat;
function startLogcat() {
  if (NO_ADB) return;
  adb('logcat', '-c');
  const f = join(OUT, 'logcat.txt');
  logcat = spawn(ADB, ['logcat', '-v', 'time', '*:W'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const chunks = [];
  logcat.stdout.on('data', (d) => { chunks.push(d); if (chunks.length > 50) writeFileSync(f, Buffer.concat(chunks.splice(0)), { flag: 'a' }); });
  logcat.on('exit', () => writeFileSync(f, Buffer.concat(chunks), { flag: 'a' }));
}
const crashLog = () => (NO_ADB ? '' : adb('logcat', '-d', '-b', 'crash'));
const memInfo = () => { if (NO_ADB) return null; const m = adb('shell', 'dumpsys', 'meminfo', PKG).match(/TOTAL PSS:\s+(\d+)|TOTAL\s+(\d+)/); return m ? Math.round(+(m[1] || m[2]) / 1024) : null; };

// ---------- CDP ----------
let ws, seq = 0;
const pending = new Map();
const events = [];
async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const t = list.find((x) => x.type === 'page' && !/devtools/.test(x.url));
  if (!t) throw new Error('nessuna pagina');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    else if (d.method === 'Runtime.exceptionThrown') events.push('ECCEZIONE ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
    else if (d.method === 'Runtime.consoleAPICalled' && String(d.params.args?.[0]?.value ?? '').startsWith('[math')) mathLog.push(d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, String(d.params.args?.[0]?.value ?? '').startsWith('[math] riquadri') ? 6000 : 1200));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') events.push('console.error ' + d.params.args.map((a) => a.value ?? (a.preview?.properties ? JSON.stringify(Object.fromEntries(a.preview.properties.map((p) => [p.name, p.value]))) : a.description) ?? '').join(' ').slice(0, 400));
  };
  ws.onclose = () => { for (const p of pending.values()) p.rej(new Error('collegamento chiuso (crash?)')); pending.clear(); };
  await send('Runtime.enable'); await send('Page.enable');
  if (NO_ADB) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // Local dry run (a --mode test build in a browser): a fake handwriting reader, so «cerca» can run end to end.
  if (NO_ADB && process.env.HWMOCK) await send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__hwMock = () => ${JSON.stringify(process.env.HWMOCK)};` });
}
const mathLog = [];
/** The last reading of the calculation, why it was set aside or kept, and the boxes of its strokes (to write the same
 *  strokes again on the PC): x0,y0,x1,y1,points of each stroke. */
const ultime = () => { const last = (k) => [...mathLog].reverse().find((l) => l.startsWith('[math] ' + k)) || null; return { lettoUltimo: last('letto'), perche: last('perché'), riquadri: last('riquadri') }; };
function send(method, params = {}, timeout = 120000) {
  return new Promise((res, rej) => {
    if (!ws || ws.readyState !== 1) return rej(new Error('collegamento chiuso (crash?)'));
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('nessuna risposta in ' + timeout / 1000 + ' s: ' + method)); } }, timeout);
  });
}
async function js(expr, timeout) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }, timeout);
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
  return r.result.value;
}
async function shot(name) { try { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }, 8000); writeFileSync(join(OUT, name + '.jpg'), Buffer.from(r.data, 'base64')); } catch (e) { log('schermata non riuscita', name, e.message); } }

// Helpers in the page: find an element by label/title/text and give its centre.
const HELP = `
window.__vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
window.__find = (q, sel = 'button, [role=button], a, [role=tab], [role=switch], input, label, summary, .chip, article.card') => {
  const els = [...document.querySelectorAll(sel)].filter(__vis);
  const t = (e) => (e.getAttribute('aria-label') || e.title || e.getAttribute('placeholder') || e.textContent || '').trim();
  const re = q instanceof RegExp ? q : null;
  return els.find((e) => (re ? re.test(t(e)) : t(e) === q)) || els.find((e) => !re && t(e).startsWith(q)) || null;
};
window.__at = async (e) => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); await new Promise((q) => setTimeout(q, 120)); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
window.__lt = 0; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lt += e.duration))).observe({ type: 'longtask' }); } catch {}
`;
const q = (s) => (s instanceof RegExp ? s.toString() : JSON.stringify(s));
async function where(text, sel) { await js(HELP.includes('__find') ? `if (!window.__find) { ${HELP} }` : ''); return js(`return __at(__find(${q(text)}${sel ? ', ' + JSON.stringify(sel) : ''}));`); }
async function tap(x, y) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(250);
}
async function press(text, sel, must = true) {
  const p = await where(text, sel);
  if (!p) { if (must) throw new Error('non trovato: ' + text); return false; }
  await tap(p.x, p.y); return true;
}
/** A line drawn with the pen (CDP mouse events with pointerType "pen": the page sees a stylus, as with the S Pen). */
async function line(pts, button = 'left', hold = 0) {
  const pen = { pointerType: 'pen', force: 0.5 };
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1], ...pen });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button, buttons: 1, clickCount: 1, ...pen });
  // The moves are sent one after the other without waiting for each answer: waiting made a stroke slow on a busy
  // tablet, and a pause of 0.6 s inside a stroke is "pen held still", which turns the stroke into a neat shape.
  await Promise.all(pts.slice(1).map(([x, y]) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons: 1, ...pen })));
  const [x, y] = pts[pts.length - 1];
  if (hold) { await sleep(hold); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons: 1, ...pen }); }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1, ...pen });
}
/** Strokes saved on the first ink page of the most recently changed note (what the page really kept). */
const SAVED = `return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').getAll(); t.onsuccess = () => { const n = t.result.filter((x) => !x.deletedAt && (x.blocks || []).some((b) => b.type === 'ink')).sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = (n?.blocks || []).find((x) => x.type === 'ink'); const pg = ink?.pages?.[0]; res({ titolo: n?.title, blocchi: (n?.blocks || []).map((x) => x.type), n: pg?.packed ? pg.packed.lens.length : (pg?.strokes?.length ?? 0) }); }; }; q.onerror = () => res({ errore: String(q.error) }); });`;
const PEHOOK = `window.__pe = []; for (const k of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(k, (e) => { if (window.__pe.length < 60) window.__pe.push([k, e.pointerType, e.button, e.buttons, (e.target.className && String(e.target.className.baseVal ?? e.target.className)).slice(0, 40), e.target.tagName].join(' ')); }, true); return 1;`;
async function pinch(cx, cy, from, to, steps = 12) {
  const pt = (d) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
  for (let i = 1; i <= steps; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(from + ((to - from) * i) / steps) }); await sleep(16); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function swipe(x, y0, y1, steps = 10) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= steps; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / steps }] }); await sleep(16); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function type(text) { for (const ch of text) await send('Input.dispatchKeyEvent', ch === '\n' ? { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' } : { type: 'char', text: ch }); }
const stats = () => js(`return { nodes: document.getElementsByTagName('*').length, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, lt: Math.round(window.__lt || 0) };`);
/** Before drawing: the pen of the current pen case is the selected tool (an earlier test may have left the eraser
 *  or the lasso selected, and the app remembers it). Returns the tool that was selected before. */
const PENFIRST = `try { const s = JSON.parse(localStorage.getItem('penCases') || 'null'); if (!s) return 'predefinito'; const all = [...s.cases.flatMap((c) => c.tools), ...(s.shared || [])]; const before = all.find((x) => x.id === s.toolId)?.kind || '?'; const c = s.cases.find((c) => c.id === s.caseId) || s.cases[0]; const pen = c.tools.find((x) => x.kind === 'pen') || c.tools[0]; s.toolId = pen.id; localStorage.setItem('penCases', JSON.stringify(s)); return before; } catch (e) { return 'errore ' + e.message; }`;
async function reload(ls, pen = true) {
  if (pen) lastTool = await js(PENFIRST).catch((e) => 'errore ' + e.message);
  if (ls) await js(`const s = ${JSON.stringify(ls)}; for (const k in s) s[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k, s[k]);`);
  await send('Page.reload'); await sleep(3500); await js(HELP);
}
let lastTool = null;
// newsOn '0': the «Novità» sheet never covers the page, whatever version the test app is.
const SKIP = { newsOn: '0', newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' };
async function home() { for (let i = 0; i < 4; i++) { if (await where('Nuova nota')) return; if (!(await press('Schermata principale', undefined, false)) && !(await press('Indietro', undefined, false))) await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500); } }
const seedJS = (cfg) => `
  const cfg = ${JSON.stringify(cfg)};
  const rnd = (a, b) => a + Math.random() * (b - a);
  const words = 'cellula mitocondrio energia derivata integrale funzione storia impero romano verbo inglese teorema pitagora acido base reazione legge newton forza massa'.split(' ');
  const txt = (n) => Array.from({ length: n }, () => words[(Math.random() * words.length) | 0]).join(' ');
  const stroke = (pts) => { const a = []; let x = rnd(40, 500), y = rnd(40, 800); for (let i = 0; i < pts; i++) { x += rnd(-3, 4); y += rnd(-3, 3); a.push(+x.toFixed(2), +y.toFixed(2), 0.5); } return { tool: 'pen', color: 'ink', size: 1.5, pressure: true, pts: a }; };
  const ink = (pages, spp, pts) => ({ id: crypto.randomUUID(), type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: Array.from({ length: pages }, () => ({ id: crypto.randomUUID(), strokes: Array.from({ length: spp }, () => stroke(pts)) })) });
  const now = Date.now(); const notes = [];
  for (let i = 0; i < (cfg.text || 0); i++) notes.push({ id: crypto.randomUUID(), title: 'Prova testo ' + i + ' ' + txt(2), blocks: [{ id: crypto.randomUUID(), type: 'text', text: txt(cfg.words || 200) }], tags: i % 7 ? [] : ['tag' + (i % 5)], color: 'none', pinned: false, createdAt: now - i * 6e4, updatedAt: now - i * 6e4, deletedAt: null, dirty: 0 });
  for (let i = 0; i < (cfg.ink || 0); i++) notes.push({ id: crypto.randomUUID(), title: (cfg.title || 'Prova mano ') + i, blocks: [ink(cfg.pages || 1, cfg.spp || 100, cfg.pts || 40)], tags: [], color: 'none', pinned: false, createdAt: now + 1e6, updatedAt: now + 1e6 + i, deletedAt: null, dirty: 0 });
  await new Promise((res, rej) => { const q = indexedDB.open('note-app'); q.onerror = () => rej(q.error); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); const st = tx.objectStore('notes'); for (const n of notes) st.put(n); tx.oncomplete = () => { q.result.close(); res(); }; tx.onerror = () => rej(tx.error); }; });
  return notes.length;`;
/** 1.9.03: block types are behind «+ Aggiungi» under the note. */
const addMore = async () => { await js(`const b = [...document.querySelectorAll('.add-more')].filter(__vis).pop(); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } return !!b;`); await sleep(300); };
/** System screens opened by the app (share sheet, camera, settings): what is in front, then Back. */
const topActivity = () => (NO_ADB ? '' : (adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity[^\n]*|mResumedActivity[^\n]*/) || [''])[0]);
const back = async () => { if (!NO_ADB && !topActivity().includes(PKG)) { adb('shell', 'input', 'keyevent', 'BACK'); await sleep(1200); } };
/** A file handed to a hidden <input type=file> as if picked from the gallery (the WebView picker cannot be driven). */
const feedFile = (sel, make) => js(`const f = await (${make})(); const dt = new DataTransfer(); dt.items.add(f); const i = [...document.querySelectorAll(${JSON.stringify(sel)})].pop(); if (!i) return false; i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return f.size;`, 120000);
const newNote = async (kind = 'Testo') => { await home(); await press('Nuova nota'); await sleep(600); await press(new RegExp('^' + kind), '.fab-menu button'); await sleep(1800); };
const openFirst = async (title) => { await home(); await sleep(400); if (title) { const p = await where(new RegExp(title), 'article.card'); if (!p) throw new Error('nota non trovata: ' + title); await tap(p.x, p.y); } else await press(/./, 'article.card'); await sleep(2500); };
const pageBox = () => js(`const c = [...document.querySelectorAll('.ink-page, .inkpage, .ink-block canvas, canvas')].filter(__vis).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: Math.max(r.top, 0), w: r.width, h: Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) };`);

// ---------- the tests ----------
const T = [];
const test = (name, what, fn) => T.push({ name, what, fn });

test('avvio', 'Primo avvio: presentazione (senza lingua), ultimo passo «Apri la guida», guida aperta', async (r) => {
  // Like a new install: no notes, no settings.
  await js(`localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('note-app'); q.onsuccess = q.onerror = q.onblocked = () => r(); });`);
  await send('Page.reload'); await sleep(4000); await js(HELP);
  await shot('avvio-presentazione');
  r.presentazione = !!(await where(/Next|Avanti/));
  await press('Italiano', undefined, false); await sleep(400);
  r.passi = [];
  for (let i = 0; i < 14; i++) {
    const opt = await where(/./, '.ob-choices button, .ob-papers button');
    if (opt) await tap(opt.x, opt.y);
    const b = await where(/^(Next|Avanti|Inizia|Fine|Ho capito|Iniziamo|Comincia|Apri la guida)/);
    const h = await js(`return document.querySelector('h1,h2,h3')?.textContent || ''`);
    if (!b || r.passi.filter((x) => x === h).length >= 2) break; r.passi.push(h); await tap(b.x, b.y); await sleep(700);
  }
  await sleep(1500); await shot('avvio-dopo');
  r.benvenutoSubito = !!(await where(/benvenut/i, 'article.card, h1, .title, input'));
  r.guidaAperta = !!(await where(/Guida di Note/));
  await reload(SKIP);
  r.benvenuto = !!(await where(/benvenut/i, 'article.card'));
  await shot('avvio-home');
});
test('impostazioni', 'Ogni sezione delle impostazioni, ogni interruttore acceso/spento e rimesso com’era', async (r) => {
  await reload(SKIP); await home();
  await press('Impostazioni'); await sleep(800);
  r.sezioni = {};
  for (const sec of ['Aspetto', 'Scrivere a mano', 'Strumenti e forme', 'Funzioni', 'I tuoi dati', 'Aiuto']) {
    if (!(await press(new RegExp('^' + sec), undefined, false))) { r.sezioni[sec] = 'non trovata'; continue; }
    await sleep(700);
    const n = await js(`const sw = [...document.querySelectorAll('[role=switch], .switch input, input[type=checkbox]')].filter(__vis); let k = 0; for (const s of sw) { if (s.closest('[aria-disabled=true]')) continue; s.click(); await new Promise((r) => setTimeout(r, 60)); s.click(); await new Promise((r) => setTimeout(r, 60)); k++; } return k;`, 180000);
    r.sezioni[sec] = n + ' interruttori';
    await shot('imp-' + sec.replace(/\W+/g, '_'));
    await press('Indietro', undefined, false); await sleep(500);
  }
});
test('blocchi', 'Nota con testo, checklist, tabella, mappa, link', async (r) => {
  await reload(SKIP); await home(); await newNote('Testo');
  await press(/./, '.text-block, [contenteditable=true]', false); await sleep(400);
  await type('Prova di testo con parole ');
  for (const b of ['Checklist', 'Tabella', 'Codice', 'Mappa']) { await addMore(); r[b] = await press(b, undefined, false); await sleep(600); }
  await type('ciao');
  r.stats = await stats();
  await shot('blocchi');
});
test('codice', 'Il crash con molti blocchi di codice: 40 blocchi da 150 righe, poi si scrive nel primo', async (r) => {
  await reload(SKIP); await newNote('Testo');
  const code = Array.from({ length: 150 }, (_, i) => `    x${i} = compute(${i}) + [k*k for k in range(${i})]  # riga ${i}`).join('\n');
  r.passi = [];
  for (let i = 0; i < 40; i++) {
    const t = Date.now();
    const before = await js(`return document.querySelectorAll('.code-block').length;`);
    await addMore();
    if (!(await press('Codice', undefined, false))) throw new Error('bottone Codice non trovato');
    await sleep(300);
    if ((await js(`return document.querySelectorAll('.code-block').length;`)) === before) { r.tocchiPersi = (r.tocchiPersi || 0) + 1; await js(`__find('Codice').click();`); await sleep(300); }
    await js(`const ta = [...document.querySelectorAll('.code-block textarea')].pop(); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(ta, ${JSON.stringify(code)}); ta.dispatchEvent(new Event('input', { bubbles: true }));`);
    await sleep(200);
    if (i % 5 === 4) { const s = await stats(); r.passi.push({ blocchi: i + 1, ms: Date.now() - t, ...s, memMB: memInfo(), vivo: !!pid() }); log('codice', JSON.stringify(r.passi.at(-1))); }
  }
  const p = await js(`const ta = document.querySelector('.code-block textarea'); ta.scrollIntoView({ block: 'center' }); return __at(ta);`);
  await tap(p.x, p.y); const t0 = Date.now(); await type('ciao mondo'); r.scrittura10tasti = Date.now() - t0;
  await swipe(450, 1300, 200, 20); await swipe(450, 1300, 200, 20);
  r.fine = await stats(); r.memMB = memInfo();
  await shot('codice');
});
test('mano', 'Scrivere a mano: 150 tratti, annulla/ripeti, lazo, gomma, zoom con due dita', async (r) => {
  // The bar as it comes with the app (an earlier test may have changed it).
  await reload({ ...SKIP, toolbarItems: null }); await newNote('Nota rapida');
  const b = await pageBox(); if (!b) throw new Error('pagina a mano non trovata');
  const t = Date.now();
  for (let i = 0; i < 150; i++) { const x = b.x + 40 + (i % 15) * (b.w - 80) / 15, y = b.y + 60 + Math.floor(i / 15) * 50; await line(Array.from({ length: 12 }, (_, k) => [x + k * 3, y + Math.sin(k) * 8])); }
  r.tratti150ms = Date.now() - t;
  await sleep(1500); r.salvati = await js(SAVED);
  r.annulla = await press('Annulla', undefined, false); r.ripeti = await press('Ripeti', undefined, false);
  if (!r.annulla) r.barra = await js(`return [...document.querySelectorAll('button')].filter(__vis).map((b) => b.getAttribute('aria-label') || b.textContent.trim()).filter(Boolean).slice(0, 40);`);
  r.gomma = await press(/Gomma/, undefined, false);
  if (r.gomma) { await line(Array.from({ length: 40 }, (_, k) => [b.x + 40 + k * 10, b.y + 80 + (k % 6) * 20])); }
  r.lazo = await press(/Lazo/, undefined, false);
  if (r.lazo) { await line([[b.x + 20, b.y + 40], [b.x + 300, b.y + 40], [b.x + 300, b.y + 200], [b.x + 20, b.y + 200], [b.x + 20, b.y + 40]]); await sleep(600); await shot('mano-lazo'); }
  await pinch(b.x + b.w / 2, b.y + b.h / 2, 150, 400); await sleep(800); await shot('mano-zoom');
  await pinch(b.x + b.w / 2, b.y + b.h / 2, 400, 150); await sleep(800);
  r.stats = await stats();
  await shot('mano');
});
test('pesante', 'Nota a mano pesante: 20 pagine da 1500 tratti, scorrere, gomma, zoom', async (r) => {
  await js(seedJS({ ink: 1, pages: 20, spp: 1500, pts: 40, title: 'Pesante ' }), 300000);
  await reload(SKIP);
  const t = Date.now(); await openFirst('Pesante'); r.aperturaMs = Date.now() - t;
  r.memApertaMB = memInfo();
  const b = await pageBox();
  const t1 = Date.now(); for (let i = 0; i < 12; i++) { await swipe(b.x + b.w - 40, 1300, 250, 8); await sleep(150); } r.scorri12ms = Date.now() - t1;
  await shot('pesante-scorri');
  if (await press(/Gomma/, undefined, false)) { const b2 = await pageBox(); const t2 = Date.now(); await line(Array.from({ length: 60 }, (_, k) => [b2.x + 60 + k * 8, b2.y + 100 + (k % 10) * 10])); r.gomma60ms = Date.now() - t2; }
  await pinch(450, 700, 120, 350, 20); await sleep(1500); await shot('pesante-zoom'); await pinch(450, 700, 350, 120, 20); await sleep(1000);
  r.stats = await stats(); r.memMB = memInfo();
});
test('libero', '1.9.06: scorrimento libero col dito vero (adb) dopo pause di 0, 5, 20 e 60 s, dopo la penna e dopo un dito "perso"', async (r) => {
  await js(seedJS({ ink: 1, pages: 12, spp: 60, pts: 30, title: 'Libero ' }), 120000);
  await js(`const s = JSON.parse(localStorage.getItem('penCases') || 'null'); if (s) { s.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(s)); } return 1;`);
  await reload({ ...SKIP, gestures: JSON.stringify({ freeScroll: true }) });
  await openFirst('Libero'); await sleep(1500);
  // What the page saw: touches still listed at each touchstart, blocked moves, touchends lost on removed elements.
  await js(`window.__tl = { starts: [], blocked: 0, lost: 0 }; addEventListener('touchstart', (e) => { const t = e.target; window.__tl.starts.push(e.touches.length + ':' + String(t.className?.baseVal ?? t.className ?? t.tagName).slice(0, 30) + (t.closest?.('.ink-pages') ? '' : ' FUORI')); }, true);
    window.__tl.scrolls = 0; addEventListener('scroll', () => window.__tl.scrolls++, true);
    addEventListener('touchmove', (e) => { if (e.defaultPrevented) window.__tl.blocked++; }, false); addEventListener('touchend', (e) => { if (!e.target.isConnected) window.__tl.lost++; }, true); return 1;`);
  const pos = () => js(`const p = document.querySelector('.ink-pages'); return { x: Math.round(p?.scrollLeft ?? 0), y: Math.round(scrollY + (p?.scrollTop ?? 0)), dpr: devicePixelRatio, w: innerWidth, h: innerHeight, max: p ? p.scrollWidth - p.clientWidth : -1, ox: p ? getComputedStyle(p).overflowX : '', pad: p ? getComputedStyle(p.firstElementChild).paddingLeft : '', free: !!document.querySelector('.free-scroll') };`);
  // A real finger: adb's touchscreen swipe (physical pixels), the system's own touch, not the debug protocol's.
  const finger = async (dx, dy) => { const a = await pos(); const k = a.dpr; const x = a.w / 2, y = a.h / 2;
    if (NO_ADB) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 12; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] }); await sleep(16); } await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else adb('shell', 'input', 'touchscreen', 'swipe', String(Math.round(x * k)), String(Math.round(y * k)), String(Math.round((x + dx) * k)), String(Math.round((y + dy) * k)), '400');
    await sleep(1200); const b = await pos(); return { dx: b.x - a.x, dy: b.y - a.y }; };
  const round = async (label) => { const h = await finger(-200, 0), v = await finger(0, -250), h2 = await finger(200, 0); r[label] = { lato: h.dx, giu: v.dy, ritorno: h2.dx, ok: h.dx > 50 && v.dy > 50 && h2.dx < -50 }; };
  r.inizio = await pos(); r.ua = await js(`return navigator.userAgent`);
  for (const w of [0, 5000, 20000, 60000]) { await sleep(w); await round('dopo' + w / 1000 + 's'); }
  const b = await pageBox();
  await line(Array.from({ length: 20 }, (_, k) => [b.x + 100 + k * 6, b.y + 200 + (k % 4) * 5])); await sleep(1500);
  await round('dopoPenna'); await sleep(20000); await round('dopoPenna20s');
  // A finger whose touchend never reached the app (its element was rebuilt while it moved): before 1.9.06 it
  // became a "resting hand" for good and every later one-finger scroll was stopped.
  await js(`const el = document.querySelector('.ink-sheet'); const t = new Touch({ identifier: 9999, target: el, clientX: 300, clientY: 300 }); el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t], targetTouches: [t], changedTouches: [t] })); return 1;`);
  await sleep(2000); await round('ditoPerso');
  r.tocchi = await js(`return { ...window.__tl, starts: window.__tl.starts.slice(-30) };`);
  r.ok = Object.values(r).filter((v) => v && typeof v.ok === 'boolean').every((v) => v.ok);
  await shot('libero');
});
test('molte-note', '2000 note: lista, scorrere, cerca', async (r) => {
  await js(seedJS({ text: 2000, words: 120 }), 300000);
  const t = Date.now(); await reload(SKIP); await home(); r.avvioMs = Date.now() - t;
  for (let i = 0; i < 10; i++) await swipe(450, 1300, 250, 6);
  if (await press(/Cerca/, undefined, false)) { await sleep(500); const t1 = Date.now(); await type('mitocondrio'); await sleep(1500); r.cercaMs = Date.now() - t1; r.risultati = await js(`return document.querySelectorAll('article.card').length;`); }
  r.stats = await stats(); r.memMB = memInfo(); await shot('molte-note');
});
test('calcoli', 'Calcolo scritto a mano (riconoscitore Google): 3·3= e 3/6=', async (r) => {
  await reload(SKIP); await newNote('Nota rapida');
  const b = await pageBox(); const x = b.x + 100, y = b.y + 200, s = 60;
  const three = (ox) => [[ox, y], [ox + s * 0.6, y], [ox + s * 0.2, y + s * 0.45], [ox + s * 0.6, y + s * 0.7], [ox, y + s]];
  await line(three(x)); await line([[x + s, y + s * 0.5], [x + s + 3, y + s * 0.5 + 2]]); await line(three(x + s * 1.4));
  await line([[x + s * 2.4, y + s * 0.4], [x + s * 3, y + s * 0.4]]); await line([[x + s * 2.4, y + s * 0.7], [x + s * 3, y + s * 0.7]]);
  await sleep(8000); await shot('calcoli');
  // "12+3=" with the same letter shapes the recogniser reads well by itself, three times bigger, with the
  // live-calculation log on: it says what the page sent to the recogniser and what came back.
  await reload({ ...SKIP, mathDebug: '1' }); await newNote('Nota rapida');
  const b2 = await pageBox(); mathLog.length = 0;
  const G = { '1': [[[0, 10], [10, 0], [10, 40]]], '2': [[[0, 8], [10, 0], [22, 4], [22, 14], [0, 40], [24, 40]]], '+': [[[0, 20], [24, 20]], [[12, 8], [12, 32]]], '3': [[[0, 2], [20, 2], [8, 18], [22, 26], [18, 38], [0, 38]]], '=': [[[0, 14], [24, 14]], [[0, 26], [24, 26]]] };
  let gx = b2.x + 100;
  for (const ch of '12+3=') { for (const l of G[ch]) { const pts = []; for (let k = 0; k < l.length - 1; k++) for (let u = 0; u <= 4; u++) { const t = u / 4; pts.push([gx + (l[k][0] + (l[k + 1][0] - l[k][0]) * t) * 1.5, b2.y + 200 + (l[k][1] + (l[k + 1][1] - l[k][1]) * t) * 1.5]); } await line(pts); await sleep(120); } gx += 34 * 1.5; }
  await sleep(9000); await shot('calcoli-12+3');
  r.calcolo12piu3 = await js(`return [...document.querySelectorAll('button, .res-chip, [class*=spot], [class*=result]')].filter(__vis).map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter((t) => /Risultato|Passo|=|\\d/.test(t)).slice(0, 12);`);
  r.calcoloLog = mathLog.slice(0, 20);
  r.strokeSulFoglio = await js(`return document.querySelectorAll('.page-wrap').length;`);
  r.scritto = await js(`return [...document.querySelectorAll('button, .res-chip, [class*=spot]')].filter(__vis).map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter((t) => /Risultato|Passo|=|\\d/.test(t)).slice(0, 12);`);
  // The recogniser by itself: "12+3" drawn as lines, the first time (it may download its model) and again.
  const glyphs = { '1': [[[0, 10], [10, 0], [10, 40]]], '2': [[[0, 8], [10, 0], [22, 4], [22, 14], [0, 40], [24, 40]]], '+': [[[0, 20], [24, 20]], [[12, 8], [12, 32]]], '3': [[[0, 2], [20, 2], [8, 18], [22, 26], [18, 38], [0, 38]]] };
  const strokes = []; let ox = 0, tt = 0;
  for (const ch of '12+3') { for (const l of glyphs[ch]) { const a = []; for (const [gx, gy] of l) { a.push(ox + gx, gy, tt); tt += 30; } strokes.push(a); tt += 150; } ox += 34; }
  for (const k of ['prima', 'seconda']) r['riconoscitore-' + k] = await js(`const t = performance.now(); try { const x = await Capacitor.Plugins.Handwriting.recognize({ strokes: ${JSON.stringify(strokes)}, lang: 'it', w: 140, h: 64 }); return { ms: Math.round(performance.now() - t), testo: x.text, altri: (x.candidates || []).slice(0, 4) }; } catch (e) { return { ms: Math.round(performance.now() - t), errore: String(e.message || e) }; }`, 180000).catch((e) => ({ errore: e.message }));
});
test('calcdiag', 'Calcolo a mano, diagnosi: cosa arriva al calcolo vivo e dove finiscono i tratti', async (r) => {
  await reload({ ...SKIP, mathDebug: '1' }); r.strumentoPrima = lastTool; await newNote('Nota rapida'); await sleep(1500);
  await js(PEHOOK);
  await js(`window.__ml = []; const o = console.log; console.log = (...a) => { if (String(a[0]).startsWith('[math')) window.__ml.push(a.map(String).join(' ')); o.apply(console, a); }; return 1;`);
  const b2 = await pageBox(); r.pagina = b2;
  const G = { '1': [[[0, 10], [10, 0], [10, 40]]], '2': [[[0, 8], [10, 0], [22, 4], [22, 14], [0, 40], [24, 40]]], '+': [[[0, 20], [24, 20]], [[12, 8], [12, 32]]], '3': [[[0, 2], [20, 2], [8, 18], [22, 26], [18, 38], [0, 38]]], '=': [[[0, 14], [24, 14]], [[0, 26], [24, 26]]] };
  let gx = b2.x + 100;
  for (const ch of '12+3=') { for (const l of G[ch]) { const pts = []; for (let k = 0; k < l.length - 1; k++) for (let u = 0; u <= 4; u++) { const t = u / 4; pts.push([gx + (l[k][0] + (l[k + 1][0] - l[k][0]) * t) * 1.5, b2.y + 200 + (l[k][1] + (l[k + 1][1] - l[k][1]) * t) * 1.5]); } await line(pts); await sleep(150); } gx += 51; }
  await sleep(10000);
  r.eventi = await js(`return window.__pe;`);
  r.salvati = await js(SAVED);
  r.disegnoAttivo = await js(`return { canvas: document.querySelectorAll('.ink-page canvas, .page-wrap canvas').length, pagine: document.querySelectorAll('.page-wrap').length };`);
  r.log = await js(`return window.__ml;`);
  r.impostazioni = await js(`return { mathSpot: localStorage.getItem('mathSpot'), liveCalc: localStorage.getItem('liveCalc'), hwEngine: localStorage.getItem('hwEngine'), fingerDraws: localStorage.getItem('fingerDraws'), fingerChosen: localStorage.getItem('fingerChosen') };`);
  r.tratti = await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').getAll(); t.onsuccess = () => { const n = t.result.sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = n?.blocks?.find((x) => x.type === 'ink'); const pg = ink?.pages?.[0]; res({ titolo: n?.title, n: pg?.strokes?.length ?? 0, box: (pg?.strokes ?? []).slice(0, 10).map((s) => { const xs = s.pts.filter((_, i) => i % 3 === 0), ys = s.pts.filter((_, i) => i % 3 === 1); return [Math.round(Math.min(...xs)), Math.round(Math.min(...ys)), Math.round(Math.max(...xs)), Math.round(Math.max(...ys)), s.tool]; }) }); }; }; });`);
  r.vicino = await js(`return [...document.querySelectorAll('.math-spot, [class*=spot] button, .ink-page button')].filter(__vis).map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).slice(0, 10);`);
});
// Calcoli più difficili scritti a mano, con la grafia pronta dell'app (cifre e segni) più alcune lettere: il riconoscitore
// vero di Google li legge, poi il calcolo vivo scrive il risultato oppure si preme «Risultato» (motore matematico).
const GL = {"0":{"w":0.82,"s":[[0.48,-1.37,0.39,-1.29,0.3,-1.18,0.23,-1.04,0.17,-0.87,0.14,-0.69,0.13,-0.52,0.14,-0.35,0.18,-0.21,0.24,-0.1,0.31,-0.03,0.4,0,0.5,-0.02,0.59,-0.08,0.68,-0.18,0.76,-0.32,0.82,-0.48,0.86,-0.66,0.87,-0.84,0.86,-1.01,0.83,-1.16,0.78,-1.28,0.71,-1.36,0.63,-1.4,0.53,-1.39,0.44,-1.34,0.35,-1.25]]},"1":{"w":0.48,"s":[[0.2,-1.08,0.21,-1.09,0.23,-1.1,0.26,-1.12,0.28,-1.14,0.31,-1.16,0.33,-1.18,0.36,-1.2,0.38,-1.23,0.41,-1.26,0.44,-1.29,0.47,-1.32,0.5,-1.35,0.53,-1.38,0.54,-1.4,0.53,-1.34,0.52,-1.25,0.51,-1.15,0.49,-1.04,0.47,-0.92,0.46,-0.81,0.44,-0.7,0.43,-0.59,0.41,-0.48,0.39,-0.36,0.38,-0.25,0.36,-0.15,0.35,-0.06,0.34,0]]},"2":{"w":0.84,"s":[[0.24,-1.08,0.25,-1.1,0.27,-1.13,0.28,-1.16,0.3,-1.2,0.32,-1.24,0.34,-1.27,0.37,-1.3,0.4,-1.32,0.43,-1.34,0.46,-1.36,0.5,-1.38,0.54,-1.4,0.57,-1.41,0.6,-1.41,0.64,-1.41,0.67,-1.4,0.7,-1.39,0.74,-1.38,0.76,-1.36,0.79,-1.34,0.81,-1.32,0.83,-1.3,0.84,-1.27,0.85,-1.24,0.86,-1.2,0.87,-1.17,0.87,-1.14,0.86,-1.1,0.86,-1.06,0.84,-1.03,0.83,-0.99,0.81,-0.95,0.78,-0.91,0.76,-0.86,0.73,-0.82,0.69,-0.78,0.65,-0.73,0.61,-0.69,0.57,-0.64,0.52,-0.59,0.47,-0.54,0.42,-0.48,0.37,-0.41,0.31,-0.34,0.25,-0.26,0.19,-0.18,0.14,-0.11,0.09,-0.04,0.06,0,0.09,0,0.13,-0.01,0.18,-0.01,0.23,-0.01,0.29,-0.02,0.35,-0.02,0.4,-0.02,0.46,-0.02,0.52,-0.01,0.59,-0.01,0.65,0,0.71,0,0.76,0.01,0.8,0.01]]},"3":{"w":0.8,"s":[[0.26,-1.26,0.28,-1.27,0.31,-1.29,0.35,-1.32,0.39,-1.34,0.43,-1.37,0.47,-1.39,0.5,-1.4,0.54,-1.41,0.58,-1.41,0.62,-1.41,0.66,-1.4,0.7,-1.4,0.73,-1.38,0.76,-1.37,0.78,-1.35,0.8,-1.33,0.82,-1.3,0.84,-1.27,0.85,-1.24,0.85,-1.2,0.85,-1.17,0.85,-1.14,0.84,-1.1,0.82,-1.06,0.8,-1.02,0.78,-0.98,0.75,-0.95,0.72,-0.92,0.69,-0.89,0.64,-0.87,0.6,-0.85,0.55,-0.83,0.51,-0.81,0.47,-0.8,0.44,-0.79,0.47,-0.78,0.51,-0.78,0.55,-0.77,0.59,-0.76,0.64,-0.74,0.68,-0.72,0.71,-0.7,0.74,-0.67,0.76,-0.63,0.78,-0.59,0.79,-0.55,0.8,-0.51,0.8,-0.46,0.81,-0.42,0.8,-0.38,0.79,-0.34,0.77,-0.29,0.75,-0.25,0.73,-0.21,0.71,-0.17,0.68,-0.14,0.65,-0.11,0.61,-0.08,0.58,-0.06,0.54,-0.04,0.5,-0.02,0.46,-0.01,0.42,0,0.38,0.01,0.35,0.01,0.31,0.01,0.27,0.01,0.24,0,0.21,-0.01,0.18,-0.02,0.16,-0.04,0.14,-0.05,0.12,-0.08,0.1,-0.1,0.09,-0.13,0.08,-0.15,0.07,-0.16]]},"4":{"w":0.84,"s":[[0.74,-1.4,0.71,-1.36,0.67,-1.3,0.63,-1.23,0.57,-1.15,0.52,-1.07,0.47,-0.99,0.42,-0.92,0.37,-0.84,0.32,-0.76,0.27,-0.68,0.22,-0.6,0.17,-0.53,0.13,-0.46,0.11,-0.42,0.14,-0.42,0.18,-0.42,0.24,-0.42,0.3,-0.42,0.36,-0.43,0.42,-0.43,0.48,-0.43,0.53,-0.43,0.6,-0.44,0.66,-0.44,0.72,-0.44,0.78,-0.44,0.82,-0.45,0.86,-0.45],[0.73,-0.98,0.72,-0.94,0.71,-0.88,0.7,-0.81,0.68,-0.73,0.67,-0.65,0.66,-0.57,0.65,-0.5,0.63,-0.42,0.62,-0.34,0.61,-0.26,0.6,-0.18,0.59,-0.11,0.58,-0.04,0.57,0]]},"5":{"w":0.8,"s":[[0.35,-1.38,0.34,-1.35,0.34,-1.32,0.33,-1.27,0.31,-1.23,0.3,-1.18,0.29,-1.13,0.28,-1.08,0.27,-1.03,0.26,-0.98,0.25,-0.93,0.24,-0.88,0.22,-0.83,0.22,-0.79,0.21,-0.76,0.23,-0.77,0.27,-0.79,0.31,-0.8,0.35,-0.82,0.39,-0.84,0.43,-0.85,0.47,-0.86,0.51,-0.86,0.54,-0.86,0.58,-0.86,0.62,-0.85,0.65,-0.84,0.68,-0.82,0.7,-0.8,0.73,-0.77,0.75,-0.74,0.77,-0.71,0.79,-0.67,0.8,-0.63,0.81,-0.58,0.81,-0.54,0.81,-0.49,0.81,-0.44,0.8,-0.39,0.78,-0.34,0.77,-0.29,0.75,-0.24,0.73,-0.2,0.7,-0.16,0.67,-0.13,0.63,-0.1,0.6,-0.07,0.56,-0.04,0.52,-0.02,0.48,-0.01,0.44,0,0.41,0.01,0.37,0.01,0.33,0,0.29,0,0.25,-0.01,0.22,-0.02,0.19,-0.03,0.17,-0.05,0.14,-0.08,0.12,-0.1,0.1,-0.13,0.08,-0.15,0.07,-0.16],[0.35,-1.39,0.38,-1.39,0.41,-1.39,0.45,-1.4,0.5,-1.4,0.55,-1.4,0.59,-1.41,0.63,-1.41,0.68,-1.41,0.72,-1.41,0.77,-1.42,0.81,-1.42,0.85,-1.42,0.88,-1.42,0.91,-1.42]]},"6":{"w":0.8,"s":[[0.83,-1.32,0.81,-1.33,0.79,-1.35,0.76,-1.36,0.72,-1.38,0.69,-1.4,0.66,-1.41,0.62,-1.41,0.59,-1.4,0.56,-1.39,0.53,-1.38,0.5,-1.36,0.47,-1.34,0.44,-1.31,0.41,-1.28,0.38,-1.24,0.35,-1.2,0.33,-1.15,0.3,-1.1,0.28,-1.05,0.25,-1,0.23,-0.94,0.21,-0.88,0.19,-0.81,0.18,-0.75,0.16,-0.68,0.15,-0.61,0.14,-0.54,0.13,-0.48,0.13,-0.42,0.13,-0.36,0.14,-0.31,0.14,-0.25,0.15,-0.2,0.17,-0.16,0.19,-0.12,0.21,-0.09,0.24,-0.06,0.27,-0.04,0.3,-0.02,0.33,-0.01,0.37,0,0.4,0,0.43,0,0.47,-0.01,0.5,-0.02,0.54,-0.03,0.57,-0.05,0.61,-0.07,0.63,-0.1,0.66,-0.13,0.69,-0.17,0.71,-0.21,0.73,-0.25,0.75,-0.29,0.76,-0.34,0.77,-0.38,0.77,-0.42,0.77,-0.46,0.76,-0.51,0.75,-0.55,0.74,-0.59,0.72,-0.63,0.71,-0.66,0.68,-0.69,0.66,-0.71,0.63,-0.73,0.6,-0.75,0.56,-0.76,0.53,-0.77,0.5,-0.77,0.47,-0.77,0.43,-0.76,0.4,-0.75,0.36,-0.73,0.33,-0.71,0.3,-0.69,0.27,-0.67,0.24,-0.64,0.22,-0.61,0.2,-0.58,0.18,-0.54,0.16,-0.51,0.15,-0.48,0.14,-0.46]]},"7":{"w":0.78,"s":[[0.24,-1.37,0.27,-1.37,0.31,-1.37,0.36,-1.38,0.42,-1.38,0.47,-1.38,0.53,-1.39,0.58,-1.39,0.63,-1.39,0.69,-1.4,0.75,-1.4,0.8,-1.4,0.85,-1.41,0.89,-1.41,0.92,-1.41,0.9,-1.37,0.86,-1.31,0.82,-1.25,0.77,-1.17,0.73,-1.1,0.68,-1.02,0.64,-0.95,0.61,-0.88,0.58,-0.81,0.55,-0.74,0.52,-0.67,0.49,-0.6,0.47,-0.53,0.44,-0.46,0.42,-0.39,0.39,-0.31,0.37,-0.24,0.35,-0.16,0.33,-0.1,0.31,-0.04,0.3,0]]},"8":{"w":0.8,"s":[[0.82,-1.22,0.8,-1.24,0.78,-1.26,0.76,-1.3,0.73,-1.33,0.7,-1.36,0.67,-1.38,0.64,-1.4,0.61,-1.41,0.57,-1.41,0.53,-1.41,0.48,-1.4,0.44,-1.39,0.41,-1.38,0.38,-1.36,0.35,-1.34,0.33,-1.31,0.31,-1.27,0.29,-1.23,0.28,-1.19,0.28,-1.16,0.28,-1.12,0.28,-1.09,0.29,-1.05,0.31,-1.02,0.33,-0.98,0.36,-0.95,0.39,-0.91,0.41,-0.88,0.45,-0.85,0.48,-0.82,0.52,-0.79,0.56,-0.76,0.6,-0.73,0.64,-0.69,0.67,-0.66,0.69,-0.62,0.71,-0.58,0.73,-0.54,0.75,-0.49,0.76,-0.45,0.77,-0.4,0.77,-0.36,0.76,-0.31,0.74,-0.27,0.72,-0.22,0.7,-0.17,0.67,-0.13,0.64,-0.09,0.61,-0.06,0.58,-0.04,0.54,-0.02,0.51,-0.01,0.47,0,0.43,0,0.4,0,0.36,0,0.33,0,0.29,-0.01,0.25,-0.02,0.21,-0.04,0.18,-0.05,0.15,-0.07,0.13,-0.1,0.12,-0.13,0.11,-0.17,0.1,-0.21,0.1,-0.25,0.11,-0.29,0.12,-0.34,0.13,-0.38,0.15,-0.42,0.17,-0.46,0.2,-0.5,0.24,-0.55,0.27,-0.59,0.31,-0.62,0.35,-0.66,0.38,-0.69,0.43,-0.72,0.47,-0.75,0.51,-0.78,0.56,-0.8,0.6,-0.83,0.63,-0.86,0.67,-0.89,0.7,-0.93,0.73,-0.96,0.76,-1,0.79,-1.03,0.81,-1.07,0.82,-1.1,0.83,-1.13,0.83,-1.17,0.83,-1.2,0.83,-1.24,0.82,-1.27,0.81,-1.3,0.79,-1.32,0.77,-1.34,0.75,-1.36,0.72,-1.37,0.69,-1.38,0.66,-1.39,0.64,-1.4,0.62,-1.41]]},"9":{"w":0.8,"s":[[0.83,-1.12,0.81,-1.09,0.79,-1.05,0.76,-1.01,0.73,-0.96,0.69,-0.91,0.66,-0.87,0.63,-0.84,0.6,-0.82,0.56,-0.8,0.53,-0.78,0.5,-0.77,0.46,-0.77,0.43,-0.77,0.4,-0.77,0.37,-0.78,0.34,-0.79,0.32,-0.8,0.29,-0.82,0.27,-0.85,0.25,-0.87,0.24,-0.9,0.23,-0.93,0.22,-0.97,0.22,-1.01,0.22,-1.06,0.23,-1.1,0.24,-1.14,0.25,-1.18,0.27,-1.22,0.3,-1.25,0.33,-1.29,0.36,-1.32,0.39,-1.35,0.43,-1.37,0.46,-1.39,0.49,-1.4,0.53,-1.41,0.57,-1.41,0.6,-1.41,0.64,-1.41,0.67,-1.4,0.7,-1.39,0.73,-1.37,0.75,-1.34,0.77,-1.31,0.79,-1.28,0.81,-1.25,0.83,-1.22,0.84,-1.2,0.83,-1.15,0.82,-1.09,0.81,-1.02,0.8,-0.94,0.78,-0.85,0.77,-0.77,0.75,-0.7,0.73,-0.63,0.72,-0.56,0.7,-0.5,0.68,-0.43,0.65,-0.37,0.63,-0.31,0.61,-0.26,0.59,-0.21,0.57,-0.16,0.55,-0.12,0.53,-0.08,0.51,-0.05,0.49,-0.02,0.48,0]]},"=":{"w":0.72,"s":[[0.14,-0.64,0.17,-0.64,0.21,-0.64,0.25,-0.64,0.3,-0.64,0.35,-0.65,0.4,-0.65,0.44,-0.65,0.49,-0.65,0.54,-0.66,0.59,-0.66,0.64,-0.66,0.68,-0.66,0.72,-0.67,0.75,-0.67],[0.1,-0.32,0.13,-0.32,0.17,-0.32,0.21,-0.32,0.26,-0.32,0.31,-0.33,0.36,-0.33,0.4,-0.33,0.45,-0.33,0.5,-0.34,0.55,-0.34,0.6,-0.34,0.64,-0.34,0.68,-0.35,0.71,-0.35]]},"\u2248":{"w":0.74,"s":[[0.12,-0.6,0.13,-0.61,0.15,-0.63,0.18,-0.66,0.2,-0.68,0.23,-0.7,0.26,-0.72,0.29,-0.72,0.33,-0.71,0.37,-0.69,0.41,-0.66,0.45,-0.62,0.5,-0.59,0.54,-0.57,0.57,-0.56,0.61,-0.56,0.64,-0.58,0.67,-0.6,0.7,-0.62,0.73,-0.65,0.75,-0.67,0.77,-0.68],[0.08,-0.3,0.09,-0.31,0.11,-0.33,0.14,-0.36,0.16,-0.38,0.19,-0.4,0.22,-0.42,0.26,-0.42,0.29,-0.41,0.33,-0.39,0.37,-0.36,0.42,-0.32,0.46,-0.29,0.5,-0.27,0.53,-0.26,0.57,-0.26,0.6,-0.28,0.63,-0.3,0.66,-0.32,0.69,-0.35,0.71,-0.37,0.73,-0.38]]},"+":{"w":0.72,"s":[[0.13,-0.5,0.15,-0.5,0.19,-0.5,0.23,-0.5,0.28,-0.5,0.33,-0.51,0.38,-0.51,0.43,-0.51,0.47,-0.51,0.52,-0.52,0.57,-0.52,0.62,-0.52,0.66,-0.52,0.7,-0.53,0.73,-0.53],[0.48,-0.83,0.47,-0.8,0.47,-0.76,0.46,-0.71,0.45,-0.66,0.44,-0.6,0.43,-0.55,0.43,-0.5,0.42,-0.45,0.41,-0.4,0.4,-0.34,0.39,-0.29,0.38,-0.24,0.38,-0.2,0.37,-0.17]]},"-":{"w":0.6,"s":[[0.13,-0.5,0.15,-0.5,0.18,-0.5,0.21,-0.5,0.25,-0.5,0.29,-0.51,0.33,-0.51,0.37,-0.51,0.4,-0.51,0.44,-0.52,0.48,-0.52,0.52,-0.52,0.56,-0.52,0.59,-0.53,0.61,-0.53]]},"\u2212":{"w":0.6,"s":[[0.13,-0.5,0.15,-0.5,0.18,-0.5,0.21,-0.5,0.25,-0.5,0.29,-0.51,0.33,-0.51,0.37,-0.51,0.4,-0.51,0.44,-0.52,0.48,-0.52,0.52,-0.52,0.56,-0.52,0.59,-0.53,0.61,-0.53]]},"\u00b7":{"w":0.3,"s":[[0.21,-0.52,0.23,-0.5]]},"\u00d7":{"w":0.64,"s":[[0.18,-0.8,0.59,-0.2],[0.66,-0.8,0.11,-0.2]]},",":{"w":0.28,"s":[[0.17,-0.08,0.17,-0.07,0.16,-0.05,0.16,-0.02,0.15,0,0.15,0.03,0.14,0.06,0.13,0.08,0.12,0.11,0.1,0.14,0.08,0.17,0.07,0.19,0.05,0.22,0.04,0.24,0.03,0.26]]},".":{"w":0.26,"s":[[0.13,-0.04,0.14,-0.02]]},":":{"w":0.28,"s":[[0.22,-0.74,0.23,-0.72],[0.13,-0.06,0.14,-0.04]]},"/":{"w":0.6,"s":[[0.02,0.12,0.75,-1.42]]},"(":{"w":0.42,"s":[[0.56,-1.52,0.53,-1.48,0.5,-1.43,0.46,-1.38,0.42,-1.31,0.37,-1.24,0.34,-1.17,0.3,-1.1,0.28,-1.03,0.25,-0.95,0.23,-0.88,0.21,-0.8,0.2,-0.72,0.18,-0.64,0.17,-0.56,0.16,-0.48,0.16,-0.4,0.15,-0.32,0.15,-0.24,0.15,-0.16,0.15,-0.09,0.16,-0.02,0.18,0.04,0.2,0.11,0.23,0.17,0.25,0.22,0.28,0.27,0.3,0.31,0.32,0.34]]},")":{"w":0.42,"s":[[0.26,-1.52,0.27,-1.48,0.29,-1.43,0.32,-1.38,0.34,-1.31,0.37,-1.24,0.39,-1.17,0.4,-1.1,0.41,-1.03,0.42,-0.95,0.42,-0.88,0.41,-0.8,0.41,-0.72,0.4,-0.64,0.39,-0.56,0.38,-0.48,0.37,-0.4,0.35,-0.32,0.33,-0.24,0.31,-0.16,0.29,-0.09,0.26,-0.02,0.23,0.04,0.19,0.11,0.15,0.17,0.11,0.22,0.07,0.27,0.04,0.31,0.02,0.34]]},"x":{"w":0.7,"s":[[0.19,-0.98,0.21,-0.94,0.23,-0.88,0.27,-0.81,0.3,-0.73,0.34,-0.65,0.37,-0.57,0.41,-0.5,0.44,-0.42,0.48,-0.34,0.52,-0.26,0.56,-0.18,0.59,-0.11,0.62,-0.04,0.64,0],[0.77,-0.98,0.73,-0.94,0.69,-0.88,0.64,-0.81,0.58,-0.73,0.52,-0.65,0.46,-0.57,0.41,-0.5,0.35,-0.42,0.3,-0.34,0.24,-0.26,0.18,-0.18,0.13,-0.11,0.09,-0.04,0.06,0]]},"y":{"w":0.7,"s":[[0.19,-0.98,0.2,-0.95,0.21,-0.92,0.22,-0.88,0.24,-0.83,0.26,-0.79,0.27,-0.74,0.29,-0.7,0.31,-0.66,0.33,-0.61,0.35,-0.56,0.37,-0.52,0.39,-0.48,0.4,-0.44,0.42,-0.42],[0.79,-0.98,0.76,-0.93,0.72,-0.86,0.67,-0.78,0.62,-0.69,0.57,-0.59,0.52,-0.5,0.48,-0.42,0.44,-0.34,0.4,-0.26,0.36,-0.18,0.33,-0.11,0.29,-0.04,0.26,0.04,0.23,0.1,0.2,0.16,0.16,0.22,0.13,0.28,0.11,0.33,0.08,0.38,0.06,0.42,0.04,0.45]]},"\u221a":{"w":1.1,"s":[[0.07,-0.56,0.23,-0.66,0.23,-0.63,0.24,-0.58,0.25,-0.53,0.25,-0.47,0.26,-0.41,0.27,-0.35,0.28,-0.3,0.29,-0.25,0.29,-0.19,0.3,-0.13,0.31,-0.08,0.32,-0.03,0.32,0.01,0.33,0.04,0.35,-0.03,0.37,-0.13,0.4,-0.24,0.44,-0.37,0.48,-0.5,0.51,-0.63,0.55,-0.75,0.58,-0.87,0.62,-0.99,0.66,-1.11,0.69,-1.23,0.73,-1.34,0.75,-1.43,0.78,-1.5,0.8,-1.5,0.82,-1.5,0.85,-1.5,0.89,-1.5,0.92,-1.51,0.96,-1.51,1,-1.51,1.03,-1.51,1.08,-1.51,1.12,-1.51,1.16,-1.52,1.2,-1.52,1.23,-1.52,1.26,-1.52]]},"\u03c0":{"w":0.86,"s":[[0.15,-0.86,0.17,-0.87,0.2,-0.88,0.24,-0.89,0.28,-0.91,0.32,-0.92,0.37,-0.93,0.42,-0.94,0.49,-0.95,0.56,-0.95,0.65,-0.95,0.73,-0.96,0.81,-0.96,0.88,-0.96,0.93,-0.96],[0.4,-0.93,0.39,-0.89,0.39,-0.83,0.37,-0.76,0.36,-0.68,0.35,-0.6,0.33,-0.52,0.32,-0.45,0.3,-0.38,0.28,-0.31,0.26,-0.23,0.23,-0.16,0.21,-0.09,0.19,-0.04,0.18,0],[0.7,-0.94,0.69,-0.89,0.68,-0.82,0.67,-0.74,0.65,-0.65,0.63,-0.56,0.62,-0.47,0.61,-0.4,0.61,-0.34,0.6,-0.28,0.6,-0.23,0.6,-0.18,0.6,-0.13,0.6,-0.09,0.61,-0.06,0.62,-0.04,0.64,-0.02,0.66,-0.01,0.69,-0.01,0.71,0,0.73,0,0.74,0]]},"\u00b2":{"w":0.5,"s":[[0.24,-1.44,0.25,-1.45,0.26,-1.47,0.27,-1.49,0.28,-1.51,0.29,-1.53,0.3,-1.55,0.31,-1.56,0.33,-1.58,0.35,-1.59,0.37,-1.6,0.39,-1.61,0.41,-1.62,0.42,-1.62,0.44,-1.63,0.46,-1.62,0.48,-1.62,0.5,-1.62,0.52,-1.61,0.53,-1.6,0.55,-1.59,0.56,-1.58,0.57,-1.56,0.57,-1.55,0.58,-1.53,0.59,-1.51,0.59,-1.49,0.59,-1.47,0.59,-1.45,0.58,-1.43,0.57,-1.41,0.56,-1.39,0.55,-1.37,0.54,-1.35,0.53,-1.32,0.51,-1.3,0.49,-1.28,0.47,-1.25,0.45,-1.23,0.42,-1.2,0.4,-1.17,0.37,-1.14,0.34,-1.11,0.31,-1.08,0.28,-1.04,0.25,-0.99,0.22,-0.95,0.19,-0.91,0.16,-0.87,0.14,-0.85,0.16,-0.85,0.18,-0.85,0.21,-0.85,0.24,-0.86,0.27,-0.86,0.3,-0.86,0.33,-0.86,0.36,-0.86,0.4,-0.86,0.44,-0.85,0.47,-0.85,0.5,-0.85,0.53,-0.85,0.55,-0.84]]},"\u00b3":{"w":0.48,"s":[[0.26,-1.54,0.27,-1.55,0.28,-1.56,0.3,-1.58,0.32,-1.59,0.35,-1.6,0.37,-1.61,0.39,-1.62,0.41,-1.62,0.43,-1.62,0.45,-1.62,0.47,-1.62,0.49,-1.62,0.51,-1.61,0.53,-1.6,0.54,-1.59,0.55,-1.58,0.56,-1.56,0.57,-1.55,0.58,-1.53,0.58,-1.51,0.58,-1.49,0.58,-1.47,0.57,-1.45,0.56,-1.43,0.55,-1.41,0.54,-1.39,0.52,-1.37,0.51,-1.36,0.49,-1.34,0.46,-1.33,0.44,-1.32,0.41,-1.31,0.39,-1.3,0.37,-1.29,0.35,-1.28,0.37,-1.28,0.39,-1.28,0.41,-1.27,0.44,-1.27,0.46,-1.26,0.48,-1.25,0.5,-1.24,0.52,-1.22,0.53,-1.2,0.54,-1.18,0.54,-1.15,0.55,-1.13,0.55,-1.1,0.55,-1.08,0.55,-1.06,0.54,-1.03,0.54,-1.01,0.53,-0.99,0.51,-0.96,0.5,-0.94,0.48,-0.93,0.47,-0.91,0.45,-0.9,0.43,-0.88,0.41,-0.87,0.38,-0.86,0.36,-0.86,0.34,-0.85,0.32,-0.85,0.3,-0.84,0.28,-0.84,0.26,-0.85,0.24,-0.85,0.23,-0.85,0.21,-0.86,0.2,-0.87,0.19,-0.88,0.18,-0.89,0.17,-0.91,0.16,-0.92,0.15,-0.93,0.15,-0.94]]},"%":{"w":0.86,"s":[[0.33,-1.35,0.28,-1.31,0.23,-1.23,0.21,-1.14,0.21,-1.05,0.23,-0.98,0.27,-0.93,0.33,-0.92,0.39,-0.95,0.44,-1,0.48,-1.09,0.49,-1.18,0.48,-1.26,0.45,-1.32,0.4,-1.36,0.34,-1.35,0.28,-1.31],[0.94,-1.4,0.9,-1.34,0.85,-1.25,0.79,-1.15,0.72,-1.04,0.65,-0.92,0.57,-0.81,0.51,-0.7,0.45,-0.59,0.38,-0.48,0.31,-0.36,0.25,-0.25,0.19,-0.15,0.14,-0.06,0.1,0],[0.66,-0.45,0.6,-0.41,0.56,-0.33,0.53,-0.24,0.53,-0.15,0.55,-0.08,0.6,-0.03,0.65,-0.02,0.71,-0.05,0.76,-0.1,0.8,-0.19,0.81,-0.28,0.8,-0.36,0.77,-0.42,0.72,-0.46,0.66,-0.45,0.61,-0.41]]},"C":{"w":0.84,"s":[[0.91,-1.18,0.9,-1.2,0.88,-1.23,0.86,-1.26,0.83,-1.3,0.8,-1.33,0.77,-1.36,0.74,-1.38,0.71,-1.39,0.67,-1.4,0.63,-1.4,0.59,-1.4,0.55,-1.39,0.51,-1.38,0.48,-1.36,0.44,-1.34,0.41,-1.31,0.38,-1.27,0.35,-1.24,0.32,-1.19,0.29,-1.15,0.26,-1.1,0.24,-1.05,0.22,-0.99,0.2,-0.92,0.19,-0.86,0.17,-0.79,0.16,-0.72,0.16,-0.66,0.15,-0.59,0.15,-0.53,0.15,-0.46,0.16,-0.39,0.16,-0.33,0.17,-0.27,0.19,-0.22,0.21,-0.18,0.23,-0.14,0.26,-0.11,0.29,-0.08,0.32,-0.05,0.35,-0.04,0.38,-0.02,0.41,-0.01,0.45,-0.01,0.48,-0.01,0.51,-0.01,0.54,-0.02,0.57,-0.03,0.61,-0.04,0.64,-0.06,0.67,-0.08,0.7,-0.11,0.72,-0.13,0.75,-0.16,0.77,-0.18,0.79,-0.2]]},"e":{"w":0.66,"s":[[0.14,-0.48,0.17,-0.48,0.2,-0.48,0.25,-0.48,0.29,-0.49,0.34,-0.49,0.38,-0.49,0.43,-0.5,0.47,-0.5,0.51,-0.51,0.55,-0.51,0.59,-0.51,0.62,-0.52,0.65,-0.54,0.67,-0.56,0.69,-0.59,0.69,-0.63,0.69,-0.68,0.69,-0.73,0.68,-0.78,0.67,-0.82,0.65,-0.86,0.63,-0.89,0.61,-0.91,0.58,-0.94,0.55,-0.96,0.51,-0.97,0.48,-0.98,0.45,-0.98,0.42,-0.98,0.38,-0.97,0.35,-0.95,0.32,-0.93,0.28,-0.9,0.26,-0.87,0.23,-0.84,0.21,-0.8,0.19,-0.75,0.17,-0.69,0.15,-0.63,0.14,-0.57,0.13,-0.51,0.12,-0.46,0.12,-0.4,0.12,-0.35,0.12,-0.29,0.13,-0.23,0.14,-0.18,0.16,-0.14,0.17,-0.1,0.19,-0.07,0.22,-0.05,0.25,-0.03,0.28,-0.01,0.31,0,0.35,0,0.38,0,0.41,-0.01,0.45,-0.02,0.49,-0.04,0.53,-0.06,0.56,-0.09,0.59,-0.11,0.62,-0.12]]},"<":{"w":0.64,"s":[[0.7,-0.92,0.13,-0.5,0.59,-0.08]]},">":{"w":0.64,"s":[[0.18,-0.92,0.65,-0.5,0.07,-0.08]]}};
const LETTERS = (() => {
  const ov = (cx, cy, rx, ry, n = 20) => [Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 - 0.3 - (i / n) * Math.PI * 2.1; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }).flat()];
  return {
    // A handwritten l: a loop at the top and a small tail at the bottom (a plain stick reads as 1 or I).
    l: { w: 0.42, s: [[0.04, -0.3, 0.2, -0.75, 0.32, -1.2, 0.28, -1.45, 0.18, -1.38, 0.12, -1.0, 0.1, -0.5, 0.12, -0.12, 0.22, 0, 0.36, -0.06]] },
    i: { w: 0.28, s: [[0.14, -0.95, 0.13, -0.5, 0.12, 0], [0.15, -1.3, 0.16, -1.29]] },
    n: { w: 0.66, s: [[0.08, -1, 0.07, -0.5, 0.06, 0], [0.08, -0.72, 0.22, -0.95, 0.42, -1, 0.56, -0.85, 0.58, -0.4, 0.58, 0]] },
    o: { w: 0.66, s: ov(0.33, -0.5, 0.28, 0.5) },
    g: { w: 0.66, s: [[...ov(0.32, -0.55, 0.26, 0.42)[0]], [0.58, -0.98, 0.58, -0.3, 0.56, 0.25, 0.4, 0.48, 0.15, 0.42]] },
    s: { w: 0.56, s: [[0.5, -0.88, 0.32, -1, 0.12, -0.9, 0.12, -0.68, 0.3, -0.52, 0.48, -0.36, 0.48, -0.12, 0.3, 0, 0.06, -0.1]] },
    c: { w: 0.58, s: [[0.52, -0.86, 0.32, -1, 0.12, -0.86, 0.06, -0.5, 0.12, -0.14, 0.32, 0, 0.52, -0.12]] },
    y: { w: 0.62, s: [[0.06, -1, 0.2, -0.6, 0.32, -0.3], [0.58, -1, 0.44, -0.4, 0.3, 0.1, 0.2, 0.42, 0.06, 0.45]] },
    f: { w: 0.5, s: [[0.46, -1.35, 0.3, -1.45, 0.2, -1.2, 0.2, -0.4, 0.18, 0.3], [0.02, -0.9, 0.42, -0.9]] },
    d: { w: 0.66, s: [[...ov(0.3, -0.5, 0.26, 0.5)[0]], [0.58, -1.45, 0.58, -0.7, 0.58, 0]] },
    m: { w: 0.95, s: [[0.06, -1, 0.06, 0], [0.06, -0.75, 0.2, -0.98, 0.38, -0.95, 0.46, -0.6, 0.46, 0], [0.46, -0.7, 0.6, -0.98, 0.8, -0.95, 0.88, -0.6, 0.88, 0]] },
    '∫': { w: 0.6, s: [[0.56, -1.6, 0.46, -1.7, 0.36, -1.6, 0.32, -1.0, 0.28, -0.1, 0.24, 0.35, 0.14, 0.45, 0.04, 0.35]] },
    '→': { w: 1.0, s: [[0.04, -0.5, 0.5, -0.5, 0.94, -0.5], [0.72, -0.72, 0.94, -0.5, 0.72, -0.28]] },
    '÷': { w: 0.66, s: [[0.06, -0.5, 0.36, -0.51, 0.62, -0.52], [0.33, -0.84, 0.34, -0.83], [0.33, -0.18, 0.34, -0.17]] },
  };
})();
/** Writes a calculation on the page: '^' makes the next characters small and raised (until a space), '|a/b|' is a
 *  fraction with the bar. x, y: start and baseline in screen px; xh: x-height in px. */
/**
 * A calculation written as by someone taking notes in a lesson: small (x-height about 9–12 px), slanted, letters
 * of uneven size that climb and drop, irregular spacing, exponents and fractions placed by eye, written fast.
 * Same markup as the tidy writer (^2, |a/b|); WRITE=bella goes back to the tidy hand.
 */
let messySeed = 1;
async function writeCalc(text, x, y, xh = 26) {
  if (process.env.WRITE !== 'bella') {
    const k = text.replace(/\^\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, '^{$1}').replace(/\^(-?[0-9]+|[a-z])/g, '^{$1}').replace(/\|([^|/]+)\/([^|]+)\|/g, '[[$1//$2]]');
    // As in class notes on the tablet: x-height 11–14 px (about 2,2–2,9 mm on the screen, digits 3–4 mm), untidy
    // (1.4: letters tilted, of different sizes, a line that climbs), a shaky or a fast hand. (7–10 px was 1,4–2 mm:
    // smaller than anyone writes, and the shaking was a fifth of a letter.) XH=… and MESS=… change it.
    const small = Number(process.env.XH || 11) + (messySeed % 4);
    for (const st of messyWrite(k, { x, y, xh: small, mess: Number(process.env.MESS || 1.4), seed: 500 + messySeed, ...(messySeed++ % 2 ? { fast: 1 } : { tremor: Number(process.env.TREMOR || 0.4) }) })) {
      const pts = []; for (let i = 0; i < st.pts.length; i += 3) pts.push([st.pts[i], st.pts[i + 1]]);
      await line(pts); await sleep(15);
    }
    return;
  }
  const F = { ...GL, ...LETTERS };
  const put = async (ch, cx, by, k) => { const g = F[ch]; if (!g) throw new Error('segno mancante ' + ch); for (const st of g.s) { const pts = []; for (let i = 0; i < st.length; i += 2) pts.push([cx + st[i] * xh * k, by + st[i + 1] * xh * k]); if (pts.length === 1) pts.push([pts[0][0] + 1, pts[0][1]]); await line(pts); await sleep(90); } return (g.w + 0.18) * xh * k; };
  let cx = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') { cx += 0.5 * xh; continue; }
    if (ch === '^') { let j = i + 1; while (j < text.length && /[0-9]/.test(text[j])) { cx += await put(text[j], cx, y - 0.85 * xh, 0.6); j++; } i = j - 1; continue; }
    if (ch === '|') { const end = text.indexOf('|', i + 1); const [a, b] = text.slice(i + 1, end).split('/'); const wa = [...a].reduce((t, c) => t + (F[c].w + 0.18) * xh, 0), wb = [...b].reduce((t, c) => t + (F[c].w + 0.18) * xh, 0), w = Math.max(wa, wb);
      let ax = cx + (w - wa) / 2; for (const c of a) ax += await put(c, ax, y - 0.9 * xh, 1);
      await line([[cx - 4, y - 0.55 * xh], [cx + w * 0.5, y - 0.56 * xh], [cx + w + 4, y - 0.57 * xh]]); await sleep(90);
      let bx = cx + (w - wb) / 2; for (const c of b) bx += await put(c, bx, y + 1.3 * xh, 1);
      cx += w + 0.4 * xh; i = end; continue; }
    cx += await put(ch, cx, y, 1);
  }
}
test('calcoli2', 'Calcoli più difficili a mano: · × : ÷ /, frazioni, potenze, radici, parentesi, logaritmi, funzioni', async (r) => {
  const casi = [
    ['7·8=', '56'], ['7×8=', '56'], ['56:7=', '8'], ['56÷7=', '8'], ['10:4=', '5/2'], ['1,5×4=', '6'],
    ['|3/4|=', '3/4'], ['1/3+1/6=', '1/2'], ['2^3 =', '8'], ['2^10 =', '1024'], ['√16=', '4'], ['2·(3+4)=', '14'],
    ['(2+3)×(4−1)=', '15'], ['log(100)=', null], ['ln(1)=', '0'], ['e^2 =', null], ['sin(0)=', '0'], ['cos(0)=', '1'], ['x^2 =', null],
  ];
  r.casi = [];
  for (const [testo, atteso] of casi) {
    await reload({ ...SKIP, mathDebug: '1' }); await newNote('Nota rapida'); await sleep(1200);
    const b = await pageBox(); mathLog.length = 0;
    const t0 = Date.now();
    try { await writeCalc(testo, b.x + 80, b.y + 220); } catch (e) { r.casi.push({ testo, errore: e.message }); continue; }
    const tFine = Date.now();
    let premuto = false, risultato = null;
    for (let k = 0; k < 90 && !risultato; k++) {
      await sleep(500);
      const rl = mathLog.find((l) => l.startsWith('[math] risultato'));
      if (rl) { risultato = rl; break; }
      if (!premuto && k > 4) { premuto = await press(/^Il risultato scritto subito/, '.math-spot.two button', false); }
    }
    r.casi.push({ testo, atteso, letto: mathLog.find((l) => l.startsWith('[math] letto')) || null, calcolo: mathLog.find((l) => l.startsWith('[math] calcolo')) || null,
      risultato, premutoRisultato: premuto, msDopoFine: risultato ? Date.now() - tFine : null, msTotale: Date.now() - t0,
      chip: await js(`return [...document.querySelectorAll('.res-chip button')].map((e) => e.getAttribute('aria-label') || e.textContent.trim());`).catch(() => null) });
    log(testo, '→', risultato || '(niente)');
  }
});
// Harder ones, as in real exercises: long expressions with fractions, powers, brackets, decimals and functions.
// Each one is filmed (adb screenrecord, 30 fps) on the same note from the first stroke to 3 s after the result:
// dark frames between "=" and the result would be the app's, not the test's (the page is reloaded only before).
const CASI3 = [
  ['(3+5)·(12−7):4=', '10'], ['|3/4|+|2/5|=', '23/20'], ['|3/4|·|8/9|=', '2/3'], ['2^5−3^3=', '5'], ['1,25×0,8+3=', '4'],
  ['144:12:3=', '4'], ['(2^3+1)×|1/3|=', '3'], ['log10(1000)+ln(1)=', '3'], ['e^2+ln(1)=', '7,3891'], ['3·sin(0)+cos(0)=', '1'], ['|1/2|+|1/3|+|1/6|=', '1'],
  ['7×(8−3)^2=', '175'], ['(15−3·4)^3=', '27'], ['0,5^2+0,75=', '1'], ['|12/18|=', '2/3'], ['2^10:2^8=', '4'], ['(1−|1/4|)·(1+|1/3|)=', '1'],
];
function record(name) {
  if (NO_ADB) return { stop: async () => null };
  const dev = `/sdcard/Download/${name}.mp4`;
  const p = spawn(ADB, ['shell', 'screenrecord', '--time-limit', '120', '--bit-rate', '6000000', dev], { stdio: 'ignore' });
  return { stop: async () => { adb('shell', 'pkill', '-INT', 'screenrecord'); await new Promise((r) => { p.on('exit', r); setTimeout(r, 4000); }); await sleep(1500); const out = join(OUT, name + '.mp4'); adb('pull', dev, out); adb('shell', 'rm', dev); return existsSync(out) ? out : null; } };
}
/** The result written by the app (the «[math] risultato» line) is the expected one: the whole number or expression,
 *  not a piece of it (\b1\b found the 1 of «1,25»). Signs, spaces, decimal commas and superscripts are put the same. */
function sameResult(risultato, atteso) {
  if (!risultato || !atteso) return false;
  let testo = '';
  try { testo = JSON.parse(risultato.replace(/^\[math\] risultato\s*/, '')).testo ?? ''; } catch { return false; }
  const norm = (x) => String(x).replace(/^\s*=\s*/, '').replace(/[−–—]/g, '-').replace(/[×·⋅]/g, '*').replace(/\s+/g, '')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/⁴/g, '^4').replace(/ˣ/g, '^x').replace(/(\d),(\d)/g, '$1.$2').replace(/\.$/, '');
  const a = norm(testo), b = norm(atteso);
  if (a === b) return true;
  const na = Number(a), nb = Number(b);
  return Number.isFinite(na) && Number.isFinite(nb) && Math.abs(na - nb) <= 1e-3 * Math.max(1, Math.abs(nb));
}
test('calcoli3', 'Calcoli lunghi a mano (frazioni, potenze, parentesi, decimali, funzioni), filmati per cercare lo schermo nero', async (r) => {
  r.casi = [];
  for (const [i, [testo, atteso]] of CASI3.entries()) {
    await reload({ ...SKIP, mathDebug: '1' }); await newNote('Nota rapida'); await sleep(1500);
    const b = await pageBox(); mathLog.length = 0;
    const rec = record('calc3-' + String(i + 1).padStart(2, '0')); await sleep(1200);
    const t0 = Date.now();
    try { await writeCalc(testo, b.x + 50, b.y + 220, 24); } catch (e) { await rec.stop(); r.casi.push({ testo, errore: e.message }); continue; }
    const tFine = Date.now();
    let premuto = false, risultato = null;
    for (let k = 0; k < 120 && !risultato; k++) {
      await sleep(500);
      const rl = mathLog.find((l) => l.startsWith('[math] risultato'));
      if (rl) { risultato = rl; break; }
      if (!premuto && k > 4) { premuto = await press(/^Il risultato scritto subito/, '.math-spot.two button', false); if (premuto) r.premutoAMs = Date.now() - tFine; }
    }
    const msDopoFine = risultato ? Date.now() - tFine : null;
    await sleep(3000); await shot('calc3-' + (i + 1));
    const video = await rec.stop();
    const giusto = sameResult(risultato, atteso);
    r.casi.push({ testo, atteso, giusto, letto: mathLog.find((l) => l.startsWith('[math] letto')) || null, ...ultime(), calcolo: mathLog.find((l) => l.startsWith('[math] calcolo')) || null,
      risultato, premutoRisultato: premuto, msDopoFine, msTotale: Date.now() - t0, video });
    log(testo, '→', risultato || '(niente)', giusto ? 'GIUSTO' : '');
    save();
  }
  r.giusti = r.casi.filter((c) => c.giusto).length + '/' + CASI3.length;
});
// Graphs from handwriting: "y = …" written on the page, "Passo per passo" opens the calculator on the graph,
// "Metti il grafico nella nota" puts it on the page. Checked: what was read, the curve's points, the item saved.
const GRAFICI = [
  ['y=x^2', [[0, 0], [1, 1], [2, 4], [-2, 4]]], ['y=2x+1', [[0, 1], [1, 3], [2, 5]]], ['y=|1/x|', [[1, 1], [2, 0.5], [-1, -1]]],
  ['y=√x', [[0, 0], [1, 1], [4, 2]]], ['y=sin(x)', [[0, 0], [1.5708, 1]]], ['y=x^3−3x', [[0, 0], [1, -2], [2, 2]]],
];
test('grafici', 'Grafici di funzioni scritte a mano: lettura, punti della curva, grafico messo nella nota', async (r) => {
  r.casi = [];
  for (const [testo, punti] of GRAFICI) {
    await reload({ ...SKIP, mathDebug: '1' }); await newNote('Nota rapida'); await sleep(1500);
    const b = await pageBox(); mathLog.length = 0;
    const c = { testo };
    try { await writeCalc(testo, b.x + 60, b.y + 240, 26); } catch (e) { c.errore = e.message; r.casi.push(c); continue; }
    const t0 = Date.now();
    let opened = false;
    for (let k = 0; k < 30 && !opened; k++) { await sleep(500); opened = await press(/^Un passaggio alla volta/, '.math-spot.two button', false); }
    c.letto = mathLog.find((l) => l.startsWith('[math] letto')) || null; Object.assign(c, ultime());
    if (!opened) { c.errore = 'nessun pulsante Passo per passo'; await shot('graf-' + r.casi.length); r.casi.push(c); continue; }
    let img = false;
    for (let k = 0; k < 120 && !img; k++) { await sleep(500); img = await js(`return !!document.querySelector('img.mp-plot');`); }
    c.graficoMs = img ? Date.now() - t0 : null;
    c.calcolatrice = await js(`return { testo: document.querySelector('.mp-input')?.value || '', op: document.querySelector('select')?.value || '', errore: document.querySelector('.mp-err, .error')?.textContent || '' };`).catch(() => null);
    await shot('graf-' + (r.casi.length + 1) + '-calcolatrice');
    if (!img) { c.errore = 'grafico non mostrato'; await press('Chiudi', undefined, false); r.casi.push(c); continue; }
    c.messo = await press(/^Metti il grafico nella nota/, undefined, false); await sleep(2500);
    // The curve saved with the note: y at the sample points, from its segments.
    c.curva = await js(`const notes = await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').getAll(); t.onsuccess = () => res(t.result); }; });
      const n = notes.filter((x) => !x.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = n.blocks.find((x) => x.type === 'ink');
      const it = ink.pages.flatMap((p) => p.items || []).find((i) => i.type === 'plane'); if (!it) return null;
      const f = it.plane.fns?.[0]; if (!f) return { fns: 0 };
      const at = (x) => { let best = null; for (const sg of f.segs) for (const [px, py] of sg) if (best === null || Math.abs(px - x) < Math.abs(best[0] - x)) best = [px, py]; return best && Math.abs(best[0] - x) < 0.15 ? Math.round(best[1] * 100) / 100 : null; };
      return { expr: f.expr, fns: it.plane.fns.length, xMax: it.plane.xMax, yMax: it.plane.yMax, punti: ${JSON.stringify(punti.map((p) => p[0]))}.map((x) => [x, at(x)]) };`).catch((e) => ({ errore: e.message }));
    c.giusto = !!c.curva?.punti && c.curva.punti.every(([x, y], i) => y !== null && Math.abs(y - punti[i][1]) <= 0.15 * Math.max(1, Math.abs(punti[i][1])));
    await shot('graf-' + (r.casi.length + 1) + '-nota');
    log(testo, c.letto, c.curva?.expr, c.giusto ? 'GIUSTO' : 'sbagliato');
    r.casi.push(c); save();
  }
  r.giusti = r.casi.filter((c) => c.giusto).length + '/' + GRAFICI.length;
});
// University level, written by hand: derivatives, integrals, limits, equations, logarithms in any base, nested
// fractions. The result is asked with «Risultato» when it does not come by itself; atteso is a pattern of the result.
const CASI_UNI = [
  ['|d/dx|x^3', /3\s*x/], ['|d/dx|sin(x)', /cos/], ['∫x^2 dx', /x\s*\^?\s*3|x³/], ['∫e^x dx', /e/],
  ['lim x→0 sin(x)/x', /^\D*1\b/], ['x^2−5x+6=0', /2.*3|3.*2/], ['log2(32)=', /^5$/], ['log10(0,001)=', /^−?-?3$/],
  ['√144+e^0=', /^13$/], ['|1/2|+|1/3|·|3/4|=', /^3\/4$|^0,75$/], ['(1+|1/2|)^2=', /^9\/4$|^2,25$/], ['|2/3|:|4/9|−|1/2|=', /^1$/],
  // Harder, as in a first-year exam: product and chain rules, integrals by parts and with bounds, limits that need
  // a known limit, quadratics with fractions, logarithms in other bases, powers with negative exponents.
  ['|d/dx|x^2 sin(x)', /2\s*x.*sin.*x\s*\^?\s*2.*cos|x\s*\^?\s*2.*cos.*2\s*x.*sin|x\s*\(\s*x\s*cos/], ['|d/dx|ln(x^2+1)', /2\s*x\s*\/\s*\(?\s*x\s*\^?\s*2?²?\s*\+\s*1/],
  ['|d/dx|e^(2x)cos(x)', /e.*2\s*x.*cos|e.*sin/], ['∫_{0}^{1}x e^{x} dx=', /^1$/], ['∫|1/1+x^2| dx', /atan|arctan/],
  ['∫_{0}^{π}sin(x) dx=', /^2$/], ['lim x→0 (1−cos(x))/x^2', /1\s*\/\s*2|0[,.]5/], ['lim x→0 (e^x−1)/x', /^\D*1\b/],
  ['2x^2+3x−2=0', /1\s*\/\s*2.*-?−?2|-?−?2.*1\s*\/\s*2/], ['(log2(64)+log3(81))·|1/5|=', /^2$/], ['(|2/3|)^(-2)+√|9/16|=', /^3$/],
  ['e^(ln(5))+ln(e^3)=', /^8$/], ["f'(x) x^3+2x", /3\s*x\s*\^?²?2?\s*\+\s*2/], ["f'(x)=x^2 sin(x)", /cos/], ["f''(x) x^4", /12\s*x/], ["y'=x^2+5x", /2\s*x\s*\+\s*5/], ['lim x→∞ (2x+1)/(x+3)', /^2$/], ['lim x→2 (x^2−4)/(x−2)', /^4$/], ['[2+(3−1)]·4=', /^16$/], ['2·{3+[4−(1+1)]}=', /^10$/], ['|3/4|−|2/3|·|9/8|=', /^0$/], ['Taylor ln(1+x) ordine 3', /x.*x\s*\^?²?2?\s*\/\s*2.*x\s*\^?³?3?\s*\/\s*3/],
];
test('universita', 'Calcoli di livello universitario scritti a mano: derivate, integrali, limiti, equazioni, logaritmi, frazioni annidate', async (r) => {
  r.casi = [];
  for (const [testo, atteso] of CASI_UNI) {
    await reload({ ...SKIP, mathDebug: '1' }); await newNote('Nota rapida'); await sleep(1500);
    const b = await pageBox(); mathLog.length = 0;
    const t0 = Date.now(); const c = { testo };
    try { await writeCalc(testo, b.x + 50, b.y + 260, 24); } catch (e) { c.errore = e.message; r.casi.push(c); continue; }
    const tFine = Date.now();
    let premuto = false, risultato = null;
    for (let k = 0; k < 160 && !risultato; k++) {
      await sleep(500);
      const rl = mathLog.find((l) => l.startsWith('[math] risultato'));
      if (rl) { risultato = rl; break; }
      if (!premuto && k > 4) premuto = await press(/^Il risultato scritto subito/, '.math-spot.two button', false);
    }
    const testoRis = risultato ? (JSON.parse(risultato.replace('[math] risultato ', '')).testo || '') : '';
    Object.assign(c, ultime(), { letto: mathLog.find((l) => l.startsWith('[math] letto')) || null, risultato: testoRis, giusto: !!testoRis && atteso.test(testoRis.replace(/^=\s*/, '')),
      premutoRisultato: premuto, msDopoFine: risultato ? Date.now() - tFine : null, msTotale: Date.now() - t0,
      forme: await js(`const n = (${idbNotes}).filter((x) => !x.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0]; return (n?.blocks.find((x) => x.type === 'ink')?.pages[0]?.strokes || []).filter((s) => s.shape).map((s) => s.shape.kind + (s.shape.arrow ? '+freccia' : ''));`).catch(() => null) });
    // Nothing on the page and no answer: the calculator (if it opened) is closed for the next one.
    await press('Chiudi', undefined, false);
    await shot('uni-' + (r.casi.length + 1));
    log(testo, '→', testoRis || '(niente)', c.giusto ? 'GIUSTO' : '');
    r.casi.push(c); save();
  }
  r.giusti = r.casi.filter((c) => c.giusto).length + '/' + CASI_UNI.length;
});
// ---------- 1.9.04: calcoli scritti PICCOLI e DISORDINATI (punto 16), integrali, derivate con l'apice, Taylor ----------
// Stessa calligrafia finta delle prove nel browser (tests/features/handgen.cjs): lettere storte, di misura diversa, che
// salgono e scendono, spazi irregolari, esponenti e frazioni messi a occhio. x-height 7–11 px sullo schermo.
const mov = (cx, cy, rx, ry, n = 18, from = 0.3, turn = 1.05) => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 - from - (i / n) * Math.PI * 2 * turn; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }).flat();
const MG = {
  ...GL, ...LETTERS,
  l: { w: 0.3, s: [[0.18, -1.45, 0.14, -0.7, 0.12, 0]] },
  i: { w: 0.28, s: [[0.14, -0.95, 0.13, -0.5, 0.12, 0], [0.15, -1.3, 0.16, -1.29]] },
  n: { w: 0.66, s: [[0.08, -1, 0.07, -0.5, 0.06, 0], [0.08, -0.72, 0.22, -0.95, 0.42, -1, 0.56, -0.85, 0.58, -0.4, 0.58, 0]] },
  o: { w: 0.66, s: [mov(0.33, -0.5, 0.28, 0.5)] },
  g: { w: 0.66, s: [mov(0.32, -0.55, 0.26, 0.42), [0.58, -0.98, 0.58, -0.3, 0.56, 0.25, 0.4, 0.48, 0.15, 0.42]] },
  s: { w: 0.56, s: [[0.5, -0.88, 0.32, -1, 0.12, -0.9, 0.12, -0.68, 0.3, -0.52, 0.48, -0.36, 0.48, -0.12, 0.3, 0, 0.06, -0.1]] },
  c: { w: 0.58, s: [[0.52, -0.86, 0.32, -1, 0.12, -0.86, 0.06, -0.5, 0.12, -0.14, 0.32, 0, 0.52, -0.12]] },
  a: { w: 0.66, s: [mov(0.3, -0.5, 0.26, 0.48), [0.58, -1, 0.57, -0.4, 0.6, 0]] },
  d: { w: 0.7, s: [mov(0.3, -0.5, 0.26, 0.48), [0.6, -1.45, 0.58, -0.6, 0.6, 0]] },
  f: { w: 0.55, s: [[0.6, -1.32, 0.45, -1.45, 0.3, -1.3, 0.26, -0.6, 0.22, 0.35], [0.05, -0.9, 0.3, -0.91, 0.52, -0.92]] },
  F: { w: 0.75, s: [[0.15, -1.4, 0.13, -0.7, 0.12, 0], [0.15, -1.4, 0.45, -1.41, 0.72, -1.42], [0.14, -0.75, 0.36, -0.76, 0.56, -0.76]] },
  t: { w: 0.5, s: [[0.26, -1.3, 0.24, -0.5, 0.3, -0.05, 0.45, 0], [0.04, -0.95, 0.25, -0.96, 0.46, -0.97]] },
  r: { w: 0.55, s: [[0.1, -1, 0.09, -0.5, 0.08, 0], [0.1, -0.7, 0.28, -0.95, 0.52, -0.96]] },
  y: GL.y, e: GL.e, x: GL.x,
  "'": { w: 0.25, s: [[0.2, -1.55, 0.16, -1.35, 0.1, -1.1]] },
  '∫': { w: 0.85, s: [[0.9, -2.0, 0.8, -2.15, 0.62, -2.08, 0.52, -1.7, 0.46, -1.0, 0.4, -0.2, 0.32, 0.45, 0.18, 0.72, 0.04, 0.62]] },
  '[': { w: 0.42, s: [[0.5, -1.52, 0.22, -1.52, 0.2, -0.6, 0.2, 0.32, 0.48, 0.32]] },
  ']': { w: 0.42, s: [[0.06, -1.52, 0.34, -1.52, 0.35, -0.6, 0.36, 0.32, 0.08, 0.32]] },
  '{': { w: 0.48, s: [[0.56, -1.55, 0.4, -1.48, 0.36, -1.1, 0.34, -0.75, 0.16, -0.6, 0.34, -0.45, 0.36, -0.1, 0.4, 0.25, 0.56, 0.34]] },
  '}': { w: 0.48, s: [[0.06, -1.55, 0.22, -1.48, 0.26, -1.1, 0.28, -0.75, 0.46, -0.6, 0.28, -0.45, 0.26, -0.1, 0.22, 0.25, 0.06, 0.34]] },
  '→': { w: 1.1, s: [[0.05, -0.5, 0.5, -0.51, 0.98, -0.52], [0.78, -0.72, 0.99, -0.52, 0.8, -0.3]] },
};
// Una lettera senza forma propria: un ovale (minuscola) o un'asta con ovale (maiuscola); per i tratti conta la misura.
const fallback = (ch) => (/[A-Z]/.test(ch) ? { w: 0.8, s: [[0.15, -1.4, 0.14, 0], mov(0.45, -0.9, 0.28, 0.45)] } : { w: 0.62, s: [mov(0.31, -0.5, 0.26, 0.48)] });

function mrng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Markup: ^{..} esponente, _{..} pedice (dopo ∫: estremo in basso), [[a//b]] frazione, ' apice, ∫ integrale. */
function mparse(s) {
  const out = []; let i = 0;
  const group = () => { let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}') { d--; if (!d) break; } } const g = s.slice(i + 1, j); i = j + 1; return mparse(g); };
  while (i < s.length) {
    const c = s[i];
    if (c === '^' && s[i + 1] === '{') { i++; out.push({ k: 'sup', v: group() }); continue; }
    if (c === '_' && s[i + 1] === '{') { i++; out.push({ k: 'sub', v: group() }); continue; }
    if (s.startsWith('[[', i)) { const e = s.indexOf(']]', i); const [a, b] = s.slice(i + 2, e).split('//'); out.push({ k: 'frac', a: mparse(a), b: mparse(b) }); i = e + 2; continue; }
    out.push({ k: 'ch', v: c }); i++;
  }
  return out;
}

/**
 * The strokes of a written line. x, y: start and baseline (page units); xh: x-height; mess: 0 = tidy, 1 = a hurried
 * hand, 1.5 = very untidy. Returns [{ pts: [x, y, p, …], ch, g }].
 */
// tremor: a shaky hand; fast: written quickly (corners rounded, ends trailing off, letters bouncing off the line).
function messyWrite(text, { x = 100, y = 200, xh = 8, mess = 1, seed = 1, tremor = 0, fast = 0 } = {}) {
  const r = mrng(seed), J = (k) => (r() * 2 - 1) * k * mess;
  const strokes = []; let gid = 0;
  const lineTilt = J(0.06); // the whole line climbs or drops a little
  const slant = 0.12 + J(0.18);
  const drift = J(0.18);
  const ox = x;
  const put = (ch, cx, by, k) => {
    const g = MG[ch] ?? fallback(ch);
    // The writing grows or shrinks along the line (up to about a quarter over ten letters), and each letter varies too.
    const grow = 1 + Math.max(-0.3, Math.min(0.3, drift * (cx - ox) / (xh * 10)));
    const sc = k * grow * (1 + J(0.22)), sx = sc * (1 + J(0.15)), rot = J(0.14), dy = J(0.2) * xh * k;
    // A shaky, hurried hand: a slow wobble along each stroke plus a fast tremor, few points (a quick pen).
    // A slow wobble along the line (about one turn every 1–2 x-heights), a little stronger and quicker for a shaky hand.
    const wa = (0.02 + Math.abs(J(0.02))) * (1 + tremor), wf = (3.2 + r() * 2) * (1 + tremor), wp = r() * 6.28;
    const id = gid++;
    for (const st0 of g.s) {
      const pts = [];
      let st = st0;
      if (fast && st.length > 6) {
        // Quickly: corners cut (the path averaged with its neighbours), and the last part runs on or hooks back.
        let q = [];
        for (let i = 0; i < st.length; i += 2) q.push([st[i], st[i + 1]]);
        for (let pass = 0; pass < 2; pass++) q = q.map((p, i) => (i === 0 || i === q.length - 1 ? p : [(q[i - 1][0] + 2 * p[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * p[1] + q[i + 1][1]) / 4]));
        const a = q[q.length - 2], b = q[q.length - 1], dx = b[0] - a[0], dy2 = b[1] - a[1], L = Math.hypot(dx, dy2) || 1;
        const tail = (0.12 + Math.abs(J(0.12))) * fast, turn = J(1.2);
        q.push([b[0] + ((dx * Math.cos(turn) - dy2 * Math.sin(turn)) / L) * tail, b[1] + ((dx * Math.sin(turn) + dy2 * Math.cos(turn)) / L) * tail]);
        st = q.flat();
      }
      // A real hand shakes slowly and smoothly: the noise drifts from one point to the next (not a saw tooth).
      let nx = 0, ny = 0, arc = 0;
      // Densify: points every ~0.13 x-heights, with a small smooth tremor.
      for (let i = 0; i + 2 < st.length || i === 0; i += 2) {
        const ax = st[i], ay = st[i + 1], bx = st[i + 2] ?? ax, by2 = st[i + 3] ?? ay;
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by2 - ay) / 0.13));
        for (let u = 0; u < n; u++) {
          const t = u / n; let px = ax + (bx - ax) * t, py = ay + (by2 - ay) * t;
          const ph = (arc + Math.hypot(bx - ax, by2 - ay) * t) * wf + wp; nx = nx * 0.8 + J(0.01); ny = ny * 0.8 + J(0.01); px += nx + wa * Math.sin(ph); py += ny + wa * Math.cos(ph * 1.3);
          px -= py * slant;
          const qx = px * Math.cos(rot) - py * Math.sin(rot), qy = px * Math.sin(rot) + py * Math.cos(rot);
          const X = cx + qx * xh * sx, Y = by + dy + qy * xh * sc + (cx - ox) * lineTilt;
          pts.push(Math.round(X * 100) / 100, Math.round(Y * 100) / 100, 0.5);
        }
        arc += Math.hypot(bx - ax, by2 - ay);
        if (st.length <= 2) break;
      }
      const lx = st[st.length - 2], ly = st[st.length - 1];
      { let px = lx - ly * slant, py = ly; const qx = px * Math.cos(rot) - py * Math.sin(rot), qy = px * Math.sin(rot) + py * Math.cos(rot); pts.push(Math.round((cx + qx * xh * sx) * 100) / 100, Math.round((by + dy + qy * xh * sc + (cx - ox) * lineTilt) * 100) / 100, 0.5); }
      if (pts.length === 3) pts.push(pts[0] + 0.3, pts[1] + 0.2, 0.5);
      strokes.push({ pts, ch, g: id });
    }
    // Spacing: sometimes touching or overlapping, sometimes wide.
    return (g.w + 0.3 + J(0.14)) * xh * sx;
  };
  const width = (items, k) => items.reduce((w, it) => w + (it.k === 'ch' ? ((MG[it.v] ?? fallback(it.v)).w + 0.3) * xh * k : it.k === 'sup' || it.k === 'sub' ? width(it.v, k * 0.6) : it.k === 'frac' ? Math.max(width(it.a, k), width(it.b, k)) + 0.3 * xh : 0), 0);
  const run = (items, cx, by, k) => {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.k === 'ch' && it.v === ' ') { cx += (0.45 + J(0.2)) * xh * k; continue; }
      if (it.k === 'ch' && it.v === '∫') {
        const top = by - 2.15 * xh * k, bot = by + 0.72 * xh * k;
        const w0 = put('∫', cx, by, k * (1.05 + J(0.15)));
        let used = 0;
        for (const nx of [items[i + 1], items[i + 2]]) {
          if (!nx || (nx.k !== 'sup' && nx.k !== 'sub')) break;
          used++;
          const kk = k * (0.55 + J(0.1));
          if (nx.k === 'sup') run(nx.v, cx + (0.75 + J(0.15)) * xh * k, top + (0.75 + J(0.2)) * xh * k, kk);
          else run(nx.v, cx + (0.05 + J(0.25)) * xh * k, bot + (0.55 + J(0.2)) * xh * k, kk);
        }
        i += used;
        cx += w0 + (used ? 0.5 : 0.25) * xh * k;
        continue;
      }
      if (it.k === 'ch' && /[+\-−=·×:<>]/.test(it.v)) { cx += (0.3 + Math.abs(J(0.1))) * xh * k; cx += put(it.v, cx, by + (it.v === '·' ? 0 : 0.12 * xh * k), k * 1.3) + (0.3 + Math.abs(J(0.1))) * xh * k; continue; }
      if (it.k === 'ch') { cx += put(it.v, cx, by, k); continue; }
      if (it.k === 'sup') { cx = run(it.v, cx + (0.1 + J(0.08)) * xh, by - (0.8 + J(0.18)) * xh * k, k * (0.62 + J(0.12))); continue; }
      if (it.k === 'sub') { cx = run(it.v, cx, by + 0.35 * xh * k, k * 0.6); continue; }
      if (it.k === 'frac') {
        // The numerator and denominator are written first, then the bar under the whole of both (as by hand: the bar
        // is as long as what was really written, so nothing sticks out over the next sign).
        const wa = width(it.a, k), wb = width(it.b, k), w0 = Math.max(wa, wb);
        const mid = by - (0.5 + J(0.12)) * xh * k;
        const at = strokes.length;
        const ea = run(it.a, cx + (w0 - wa) / 2 + Math.abs(J(0.15)) * xh, mid - (0.28 + Math.abs(J(0.25))) * xh * k, k);
        const eb = run(it.b, cx + (w0 - wb) / 2 + Math.abs(J(0.15)) * xh, mid + (1.65 + Math.abs(J(0.3))) * xh * k, k);
        const xs = strokes.slice(at).flatMap((st) => st.pts.filter((_, i) => i % 3 === 0));
        const x0 = Math.min(cx, ...xs), x1 = Math.max(ea, eb, ...xs);
        const w = x1 - x0 + (0.15 + Math.abs(J(0.1))) * xh;
        const tilt = J(0.07) * w, pts = [];
        for (let u = 0; u <= 12; u++) { const t = u / 12; pts.push(Math.round((x0 - 0.04 * xh + t * w) * 100) / 100, Math.round((mid + tilt * (t - 0.5) + J(0.04) * xh) * 100) / 100, 0.5); }
        strokes.splice(at + strokes.slice(at).filter((st) => st.pts[1] < mid).length, 0, { pts, ch: '/', g: gid++, bar: true });
        cx = x0 - 0.04 * xh + w + (0.45 + Math.abs(J(0.12))) * xh;
        continue;
      }
    }
    return cx;
  };
  run(mparse(text), x, y, 1);
  return strokes;
}


test('disordinati', 'Calcoli piccoli e disordinati: integrali, primitive, f′, Taylor, frazioni, potenze', async (r) => {
  const casi = [
    ['7·8=', '56'], ['[[3//4]]+[[1//6]]=', '11/12'], ['2^{10}-24=', '1000'], ['(2-5)^{2}=', '9'], ['√16+3^{2}=', '13'],
    ['∫x^{2}dx=', 'x³/3 + C'], ['∫_{0}^{1}x^{2}dx=', '1/3'], ['∫(2x+1)dx=', 'x² + x + C'], ['∫sin(x)dx=', '−cos(x) + C'],
    ['f(x)=x^{3}+2x / f\'(x)=', '3x² + 2'], ["(x^{3}-x)'=", '3x² − 1'], ['y=x^{2}+5x / y\'=', '2x + 5'],
    ['primitiva di 3x^{2}', 'x³ + C'], ['MacLaurin e^{x}', '1 + x + x²/2 + x³/6 + x⁴/24 + o(x⁴)'], ['Taylor sin(x)', 'x − x³/6 + o(x⁴)'],
  ];
  r.casi = [];
  let i = 0;
  for (const [testo, atteso] of casi) for (const [xh, mess] of [[8, 1], [11, 1.3]]) {
    await reload({ ...SKIP, mathDebug: '1' }); await newNote('Nota rapida'); await sleep(1200);
    const b = await pageBox(); mathLog.length = 0;
    const t0 = Date.now();
    const righe = testo.split(' / ');
    try {
      for (let li = 0; li < righe.length; li++) for (const st of messyWrite(righe[li], { x: b.x + 80, y: b.y + 220 + li * xh * 3.4, xh, mess, seed: 100 + i * 7 + li, ...(i % 2 ? { fast: 1 } : { tremor: 1 }) })) {
        const pts = []; for (let k = 0; k < st.pts.length; k += 3) pts.push([st.pts[k], st.pts[k + 1]]);
        await line(pts); await sleep(70);
      }
    } catch (e) { r.casi.push({ testo, errore: e.message }); continue; }
    i++;
    const tFine = Date.now();
    let premuto = false, risultato = null;
    for (let k = 0; k < 90 && !risultato; k++) {
      await sleep(500);
      const rl = mathLog.find((l) => l.startsWith('[math] risultato'));
      if (rl) { risultato = rl; break; }
      if (!premuto && k > 4) { premuto = await press(/^Il risultato scritto subito/, '.math-spot.two button', false); }
    }
    await shot('calcoli3-' + i);
    const giusto = sameResult(risultato, atteso);
    r.casi.push({ testo, xh, disordine: mess, atteso, giusto, letto: mathLog.find((l) => l.startsWith('[math] letto')) || null, ...ultime(), risultato, premutoRisultato: premuto, msDopoFine: risultato ? Date.now() - tFine : null, msTotale: Date.now() - t0 });
    log(testo, xh, '→', risultato || '(niente)', giusto ? 'GIUSTO' : '');
  }
  r.giusti = r.casi.filter((c) => c.giusto).length + '/' + r.casi.length;
  r.sbagliatiScritti = r.casi.filter((c) => c.risultato && !c.giusto).length;
});
test('frecce', 'Frecce disegnate a mano: in un tratto, linea + V, linea + due trattini, curve; e scritte che restano scritte', async (r) => {
  await reload({ ...SKIP }); await newNote('Nota rapida'); await sleep(1200);
  const b = await pageBox(); const X = b.x + 60, Y = b.y + 160;
  const seg = (a, c, n = 8) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((c[0] - a[0]) * i) / n + (i % 2 ? 0.6 : -0.4), a[1] + ((c[1] - a[1]) * i) / n + (i % 3 ? 0.5 : -0.5)]);
  const casi = [
    ['un tratto, dritta', true, [[...seg([X, Y], [X + 180, Y + 4]), ...seg([X + 180, Y + 4], [X + 164, Y - 9], 3).slice(1), ...seg([X + 164, Y - 9], [X + 180, Y + 4], 3).slice(1), ...seg([X + 180, Y + 4], [X + 163, Y + 16], 3).slice(1)]]],
    ['linea + V', true, [seg([X, Y + 70], [X + 160, Y + 60]), [...seg([X + 146, Y + 49], [X + 161, Y + 60], 3), ...seg([X + 161, Y + 60], [X + 147, Y + 74], 3).slice(1)]]],
    ['linea + due trattini', true, [seg([X, Y + 140], [X + 150, Y + 160]), seg([X + 136, Y + 143], [X + 151, Y + 160], 3), seg([X + 151, Y + 160], [X + 132, Y + 165], 3)]],
    ['curva in un tratto', true, [[...Array.from({ length: 16 }, (_, i) => [X + i * 12, Y + 230 - Math.sin((i / 15) * Math.PI) * 40]), ...seg([X + 180, Y + 230], [X + 168, Y + 214], 3).slice(1), ...seg([X + 168, Y + 214], [X + 180, Y + 230], 3).slice(1), ...seg([X + 180, Y + 230], [X + 162, Y + 236], 3).slice(1)]]],
    ['piccola (2 cm)', true, [[...seg([X + 260, Y], [X + 330, Y]), ...seg([X + 330, Y], [X + 322, Y - 7], 2).slice(1), ...seg([X + 322, Y - 7], [X + 330, Y], 2).slice(1), ...seg([X + 330, Y], [X + 322, Y + 7], 2).slice(1)]]],
    ['L (non freccia)', false, [[...seg([X + 260, Y + 60], [X + 260, Y + 130]), ...seg([X + 260, Y + 130], [X + 320, Y + 130]).slice(1)]]],
    ['sottolineatura (non freccia)', false, [seg([X + 260, Y + 180], [X + 400, Y + 182])]],
  ];
  const count = `const q = indexedDB.open('note-app'); const notes = await new Promise((res) => { q.onsuccess = () => { const g = q.result.transaction('notes').objectStore('notes').getAll(); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }); const n = notes.filter((x) => !x.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = n && n.blocks.find((x) => x.type === 'ink'); const all = ink ? ink.pages.flatMap((p) => p.strokes) : []; return { tratti: all.length, frecce: all.filter((s) => s.shape && s.shape.arrow).length };`;
  r.casi = [];
  for (const [nome, freccia, tratti] of casi) {
    const prima = await js(count).catch(() => null);
    for (const t of tratti) { await line(t); await sleep(250); }
    await sleep(2500);
    const dopo = await js(count).catch(() => null);
    const diventata = !!(prima && dopo && dopo.frecce > prima.frecce);
    r.casi.push({ nome, atteso: freccia ? 'freccia' : 'scrittura', esito: diventata === freccia ? 'OK' : 'SBAGLIATO', prima, dopo });
    log('freccia', nome, diventata === freccia ? 'OK' : 'SBAGLIATO');
  }
  await shot('frecce');
});
test('forme', '1.9.04: cerchio chiuso oltre l’inizio, ovale, arco e S con la penna ferma; la Z resta spezzata', async (r) => {
  await reload({ ...SKIP }); await newNote('Nota rapida'); await sleep(1200);
  const b = await pageBox(); const X = b.x + 140, Y = b.y + 200;
  const ring = (cx, cy, rx, ry, a0, a1, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx + Math.sin(i * 1.7) * 0.8, cy + Math.sin(a) * ry + Math.cos(i * 1.3) * 0.8]; });
  const casi = [
    ['cerchio oltre l’inizio', (sh) => sh?.kind === 'ellipse', ring(X, Y, 60, 60, 0, Math.PI * 2.15)],
    ['ovale', (sh) => sh?.kind === 'ellipse' && Math.abs((sh.v[1][0] - sh.v[0][0]) - (sh.v[1][1] - sh.v[0][1])) > 20, ring(X + 230, Y, 90, 45, 0, Math.PI * 2.05)],
    ['arco', (sh) => sh?.kind === 'line' && sh.v.length > 2, ring(X, Y + 220, 80, 50, Math.PI, Math.PI * 2, 30)],
    ['S', (sh) => sh?.kind === 'line' && sh.v.length > 2, Array.from({ length: 31 }, (_, i) => [X + 180 + Math.sin((i / 30) * Math.PI * 2) * 40, Y + 160 + i * 4])],
    ['Z (spigoli)', (sh) => !sh || sh.kind !== 'line' || sh.v.length <= 4, [[X + 320, Y + 160], [X + 400, Y + 160], [X + 320, Y + 260], [X + 400, Y + 260]].flatMap((p, i, a) => (i ? Array.from({ length: 8 }, (_, k) => [a[i - 1][0] + ((p[0] - a[i - 1][0]) * (k + 1)) / 8, a[i - 1][1] + ((p[1] - a[i - 1][1]) * (k + 1)) / 8]) : [p]))],
  ];
  // The last stroke of the most recent note, also when its page is stored packed (more than 8 strokes).
  const last = `const q = indexedDB.open('note-app'); const notes = await new Promise((res) => { q.onsuccess = () => { const g = q.result.transaction('notes').objectStore('notes').getAll(); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }); const n = notes.filter((x) => !x.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = n && n.blocks.find((x) => x.type === 'ink'); const pg = ink && ink.pages[0]; const all = pg ? (pg.packed ? JSON.parse(pg.packed.meta) : pg.strokes) : []; const s = all[all.length - 1]; return { n: all.length, shape: s ? s.shape || null : null };`;
  r.casi = [];
  for (const [nome, ok, pts] of casi) {
    await line(pts, 'left', 900); await sleep(2500);
    const d = await js(last).catch((e) => ({ errore: e.message }));
    const esito = ok(d.shape) ? 'OK' : 'SBAGLIATO';
    r.casi.push({ nome, esito, forma: d.shape && { kind: d.shape.kind, punti: d.shape.v?.length, lock: d.shape.lock } });
    log('forme', nome, esito);
  }
  await shot('forme');
});
test('registrazione', 'Registrare 60 s, fermare, ascoltare', async (r) => {
  await reload(SKIP); await newNote('Nota rapida');
  if (!(await press('Registra audio', undefined, false))) throw new Error('bottone Registra non trovato');
  await sleep(3000); await shot('reg-in-corso');
  await sleep(60000);
  r.bozza = await js(`return localStorage.getItem('recDraft');`);
  await press(/Registrazione in corso|Ferma/, undefined, false); await sleep(1500); await press(/^Ferma|Stop|Salva/, undefined, false); await sleep(3000);
  await shot('reg-fine');
  r.stats = await stats();
});
// 1.9.04: the microphone with a voice from a distance. A lesson sentence in Italian (tests/device/voce.wav: "Buongiorno
// ragazzi, oggi parliamo delle derivate…") is played while the tablet records, once per sensitivity: Normale (as
// before), Aula, Aula grande. By default the tablet plays it itself, quietly, from its own speaker (headphones on the
// PC are fine); with --voce-pc it comes from the PC's speakers instead. For each sensitivity: the bars on the
// recording bar second by second and, from the saved audio, how loud the voice is (dBFS), the background and how much
// is clipped. Aula should be clearly louder than Normale, with no clipping.
const VOICE = [fileURLToPath(new URL('./voce.wav', import.meta.url)), 'voce.wav'].find((f) => existsSync(f)) || 'voce.wav';
const VOICE_PC = args.includes('--voce-pc');
async function playVoice() {
  if (!existsSync(VOICE)) return null;
  if (VOICE_PC) {
    if (process.platform !== 'win32') return null;
    const p = spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${VOICE}').PlaySync()`], { stdio: 'ignore' });
    return { stop: () => { try { p.kill(); } catch { /* ignore */ } } };
  }
  const b64 = readFileSync(VOICE).toString('base64');
  await js(`window.__voce?.pause(); const a = new Audio('data:audio/wav;base64,${b64}'); a.volume = ${+((args.find((a) => a.startsWith('--volume=')) || '').split('=')[1] || 0) || 0.25}; window.__voce = a; await a.play(); return true;`, 30000);
  return { stop: () => js(`window.__voce?.pause(); return 1;`).catch(() => null) };
}
const LEVELS = `const r = indexedDB.open('note-app'); const db = await new Promise((res) => { r.onsuccess = () => res(r.result); });
  const notes = await new Promise((res) => { const q = db.transaction('notes').objectStore('notes').getAll(); q.onsuccess = () => res(q.result); });
  const a = notes.flatMap((n) => (n.blocks || []).flatMap((b) => b.audio || [])).sort((x, y) => x.start - y.start); const last = a[a.length - 1]; if (!last) return null;
  const f = await new Promise((res) => { const q = db.transaction('files').objectStore('files').get(last.file); q.onsuccess = () => res(q.result); });
  const blob = f.blob || f.data; const ac = new AudioContext(); const buf = await ac.decodeAudioData(await blob.arrayBuffer()); void ac.close();
  const x = buf.getChannelData(0), n = Math.round(buf.sampleRate * 0.02), db20 = []; let peak = 0, clip = 0;
  for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) { s += x[j] * x[j]; const v = Math.abs(x[j]); if (v > peak) peak = v; if (v > 0.99) clip++; } db20.push(10 * Math.log10(s / n + 1e-12)); }
  db20.sort((p, q) => p - q); const pc = (p) => Math.round(db20[Math.floor((db20.length - 1) * p)] * 10) / 10;
  return { secondi: Math.round(buf.duration), voce: pc(0.85), fondo: pc(0.1), picco: Math.round(20 * Math.log10(peak + 1e-9) * 10) / 10, clippingPerc: Math.round((clip / x.length) * 10000) / 100 };`;
test('microfono', 'Frase in italiano mentre il tablet registra: Normale, Aula, Aula grande', async (r) => {
  if (!NO_ADB) adb('shell', 'pm', 'grant', PKG, 'android.permission.RECORD_AUDIO');
  r.voce = existsSync(VOICE) ? (VOICE_PC ? 'dagli altoparlanti del PC' : 'dall’altoparlante del tablet') : 'voce.wav non trovato: misura solo l’aula';
  for (const mode of ['normal', 'room', 'far']) {
    await reload({ ...SKIP, micMode: mode }); await newNote('Nota rapida');
    if (!(await press('Registra audio', undefined, false))) throw new Error('bottone Registra non trovato');
    await sleep(1500);
    const p = await playVoice().catch((e) => { r.erroreVoce = String(e.message || e); return null; });
    const barre = [];
    for (let i = 0; i < 26; i++) { await sleep(1000); barre.push(await js(`const m = document.querySelector('.rec-meter'); return m ? +(m.dataset.level || -99) : null;`).catch(() => null)); }
    if (mode === 'room') await shot('microfono-aula');
    await p?.stop();
    await press('Ferma e salva'); await sleep(3000);
    r[mode] = { barreDb: barre, audio: await js(LEVELS, 60000).catch((e) => ({ errore: e.message })) };
    log('microfono', mode, JSON.stringify(r[mode].audio));
  }
  const n = r.normal?.audio?.voce, a = r.room?.audio?.voce;
  if (n != null && a != null) r.aulaPiuForteDiDb = Math.round((a - n) * 10) / 10;
});
// Ia: the lessons are in Italian, and what matters most is what the app understands of them. The tablet plays the
// lesson sentence (voce.wav) quietly while it records in «Aula»: the live text under the recording bar, second by
// second and at the end, and the transcript saved with the recording. Then Whisper (when a model is on the tablet)
// on the same sentence as a file, for each model ready. The texts go in the report as they are, to be compared
// with the sentence.
// Reference text of voce.wav, to measure the words read correctly and how late the live text is.
const FRASE = 'Buongiorno ragazzi, oggi parliamo delle derivate. La derivata di una funzione ci dice quanto velocemente cambia la funzione in un punto. Scrivete sul quaderno: la derivata è il limite del rapporto incrementale quando h tende a zero. Per esempio, la derivata di x al quadrato è due x. La prossima settimana vedremo gli integrali, le primitive e lo sviluppo di Taylor e di Mac Laurin.';
const NUM = { '0': 'zero', '2': 'due', '2x': 'due x', mcloran: 'mac laurin', maclaurin: 'mac laurin' };
const parole = (t) => (t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).flatMap((w) => (NUM[w] || w).split(' '));
// Share of the reference words found in order (1 − word error rate, on the words of the reference).
function giuste(testo, ref = FRASE) {
  const a = parole(ref), b = parole(testo); const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return Math.max(0, Math.round((1 - d[a.length][b.length] / a.length) * 100));
}
// Delay of the live text: for each sample, the furthest reference word reached by its last 3 words, against when that word was said
// (word times spread evenly over the voice by letters: an estimate, the pauses are not counted).
function ritardi(campioni, durMs) {
  const a = parole(FRASE), pos = []; let c = 0; for (const w of a) { c += w.length + 1; pos.push(c); }
  const tw = (i) => (pos[i] / c) * durMs; let fin = -1; const out = [];
  for (const { ms, testo } of campioni) {
    const b = parole(testo); if (b.length < 2) continue; const coda = b.slice(-3);
    let best = -1, bs = 0;
    for (let i = Math.max(0, fin - 3); i < a.length; i++) { let s = 0; for (let k = 0; k < coda.length; k++) if (a[i - coda.length + 1 + k] === coda[k]) s++; if (s > bs || (s === bs && s > 0 && i < best)) { bs = s; best = i; } if (bs === coda.length) break; }
    if (bs < 2 || best <= fin) continue; fin = best; out.push(Math.round(ms - tw(best)));
  }
  return out.length ? { medioMs: Math.round(out.reduce((x, y) => x + y, 0) / out.length), misure: out.length } : null;
}
function durataWav(buf) { const rate = buf.readUInt32LE(24), bps = buf.readUInt32LE(28); let o = 12; while (o < buf.length - 8) { const id = buf.toString('ascii', o, o + 4), n = buf.readUInt32LE(o + 4); if (id === 'data') return Math.round((n / bps) * 1000); o += 8 + n; } return (buf.length / bps) * 1000 * (rate ? 1 : 0); }
function wav16k(buf) {
  // voce.wav (PCM 16 bit, mono, any rate) → 16 kHz mono, what the Whisper plugin wants.
  const rate = buf.readUInt32LE(24), ch = buf.readUInt16LE(22); let off = 12, data = null;
  while (off < buf.length - 8) { const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4); if (id === 'data') { data = buf.subarray(off + 8, off + 8 + len); break; } off += 8 + len; }
  const n = Math.floor(data.length / 2 / ch), src = new Float32Array(n); for (let i = 0; i < n; i++) src[i] = data.readInt16LE(i * 2 * ch) / 32768;
  const m = Math.floor((n * 16000) / rate), out = Buffer.alloc(44 + m * 2);
  for (let i = 0; i < m; i++) { const x = (i * rate) / 16000, j = Math.floor(x), f = x - j; const v = (src[j] ?? 0) * (1 - f) + (src[j + 1] ?? 0) * f; out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2); }
  out.write('RIFF', 0); out.writeUInt32LE(36 + m * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(16000, 24); out.writeUInt32LE(32000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(m * 2, 40);
  return out;
}
test('trascrizione', 'Lezione in italiano: testo dal vivo mentre registra (Aula), testo salvato con la registrazione, Whisper sul file', async (r) => {
  if (!existsSync(VOICE)) throw new Error('voce.wav mancante accanto a prove.mjs');
  if (!NO_ADB) adb('shell', 'pm', 'grant', PKG, 'android.permission.RECORD_AUDIO');
  r.inSospesoPrima = await js(`return JSON.parse(localStorage.getItem('sttPending') || '[]').length;`).catch(() => null);
  for (const mode of ['room', 'far']) {
    // No transcription left half-done by an earlier run: it would take Whisper away from the live text.
    await reload({ ...SKIP, micMode: mode, liveStt: '1', sttPending: '[]' }); await newNote('Nota rapida');
    await js(`(globalThis.__liveTimes || []).length = 0; return 1;`).catch(() => null);
    if (!(await press('Registra audio', undefined, false))) throw new Error('bottone Registra non trovato');
    await sleep(1500);
    const p = await playVoice().catch((e) => { r.erroreVoce = String(e.message || e); return null; });
    const t0 = Date.now(); let primo = null; const nelTempo = [], campioni = [];
    for (let i = 0; i < 40; i++) {
      await sleep(1000);
      const t = await js(`const e = document.querySelector('.rec-live'); return e ? e.innerText : null;`).catch(() => null);
      const vero = t && !/Ascolto|Il testo compare qui/.test(t);
      if (vero && primo == null) primo = Date.now() - t0;
      if (vero) campioni.push({ ms: Date.now() - t0, testo: t });
      if (i % 5 === 4) nelTempo.push(t);
    }
    await p?.stop(); await sleep(2500);
    const fine = await js(`const e = document.querySelector('.rec-live'); if (e && !e.classList.contains('open')) e.click(); await new Promise((res) => setTimeout(res, 600)); return document.querySelector('.rec-live')?.innerText ?? null;`).catch(() => null);
    await press('Ferma e salva'); await sleep(4000);
    const salvato = await js(`const q = indexedDB.open('note-app'); const db = await new Promise((res) => { q.onsuccess = () => res(q.result); }); const notes = await new Promise((res) => { const g = db.transaction('notes').objectStore('notes').getAll(); g.onsuccess = () => res(g.result); }); const a = notes.flatMap((n) => (n.blocks || []).flatMap((b) => b.audio || [])).sort((x, y) => x.start - y.start).pop(); return a ? { secondi: Math.round(a.dur / 1000), dalVivo: !!a.liveText, testo: (a.transcript || []).map((x) => x.text).join(' ') } : null;`, 60000).catch((e) => ({ errore: e.message }));
    const tempi = await js(`return globalThis.__liveTimes || null;`).catch(() => null);
    const letture = tempi?.filter((x) => !x.busy) || [];
    r[mode] = { letture: tempi && { n: letture.length, occupato: tempi.length - letture.length, mediaMs: letture.length ? Math.round(letture.reduce((a, x) => a + x.ms, 0) / letture.length) : null, audioMedioMs: letture.length ? Math.round(letture.reduce((a, x) => a + x.audioMs, 0) / letture.length) : null, modello: letture[0]?.model, perTipo: Object.fromEntries([...new Set(letture.map((x) => x.kind || 'quick'))].map((k) => { const l = letture.filter((x) => (x.kind || 'quick') === k); return [k, { n: l.length, mediaMs: Math.round(l.reduce((a, x) => a + x.ms, 0) / l.length), audioMedioMs: Math.round(l.reduce((a, x) => a + x.audioMs, 0) / l.length), modello: l[0].model }]; })), tutte: letture.map((x) => (x.kind || 'q')[0] + x.ms + '/' + x.audioMs).join(' ') }, primoTestoMs: primo, ritardo: ritardi(campioni, durataWav(readFileSync(VOICE))), giusteDalVivo: giuste(fine), giusteSalvato: giuste(salvato?.testo), nelTempo, testoFinale: fine, salvato };
    log('trascrizione', mode, JSON.stringify(r[mode]).slice(0, 400));
  }
  // Whisper on the sentence as a file (the precise transcription), for each model already on the tablet.
  const ms = await js(`return await Capacitor.Plugins.Whisper.models();`).catch((e) => ({ errore: e.message }));
  r.whisperModelli = ms.models?.map((x) => x.id + ':' + x.state) ?? ms;
  const ready = (ms.models || []).filter((x) => x.state === 'ready').map((x) => x.id);
  if (!ready.length) { r.whisper = 'nessun modello Whisper scaricato nella Note prova'; return; }
  const wav = wav16k(readFileSync(VOICE)); r.whisper = {};
  for (const model of ready) {
    await js(`await Capacitor.Plugins.Whisper.upload({ name: 'prova.wav', data: ${JSON.stringify(wav.toString('base64'))}, append: false }); return 1;`, 300000);
    r.whisper[model] = await js(`
      const W = Capacitor.Plugins.Whisper; const id = 'w' + Date.now(); const segs = []; let first = 0; const t0 = performance.now();
      const h = await W.addListener('segments', (e) => { if (e.id === id) { if (!first) first = performance.now(); segs.push(...e.segs); } });
      let err; try { await W.transcribe({ id, name: 'prova.wav', model: ${JSON.stringify(model)}, lang: 'it', prompt: '' }); } catch (e) { err = String(e.message || e); }
      h.remove();
      return { primoPezzoMs: first ? Math.round(first - t0) : null, totaleMs: Math.round(performance.now() - t0), errore: err, testo: segs.map((s) => s.text).join(' ') };`, 1800000).catch((e) => ({ errore: e.message }));
    r.whisper[model].giuste = giuste(r.whisper[model].testo);
    log('trascrizione whisper', model, JSON.stringify(r.whisper[model]).slice(0, 300));
  }
});
test('orario', 'Orario delle lezioni: apri, aggiungi una lezione', async (r) => {
  await reload(SKIP); await home(); await press('Impostazioni'); await sleep(600); await press(/^Funzioni/); await sleep(600);
  r.aperto = await press(/Orario/, undefined, false); await sleep(1200); await shot('orario');
  const cell = await js(`return __at(document.querySelector('.ttw-grid, .ttw-col, .ttw-day'));`);
  if (cell) { await tap(cell.x, cell.y + 100); await sleep(800); await shot('orario-nuova'); }
});
test('ia', 'Funzioni IA senza modello scaricato: messaggi chiari, niente blocchi', async (r) => {
  await reload(SKIP); await home(); await press('Impostazioni'); await sleep(600); await press(/^Funzioni/); await sleep(800);
  await shot('ia-funzioni');
  r.testo = await js(`return document.body.innerText.match(/Gemma[^\\n]{0,120}/g)?.slice(0, 4) || [];`);
});
test('sfondo', 'App in secondo piano e di nuovo davanti; memoria scarsa', async (r) => {
  if (NO_ADB) return;
  adb('shell', 'input', 'keyevent', 'HOME'); await sleep(3000);
  adb('shell', 'am', 'send-trim-memory', PKG, 'RUNNING_CRITICAL'); await sleep(1500);
  await launch(); r.vivo = !!pid(); await shot('sfondo');
});

// ---------- 1.9.03: functions added after the first rounds ----------
test('notifiche', 'Promemoria: permesso negato e concesso, notifica che arriva con l’app in secondo piano e con l’app chiusa dal sistema', async (r) => {
  await reload(SKIP); await home();
  // Denied: the switch says the notifications are blocked.
  // Revoking a permission makes Android close the app (as when the user does it in the settings): reconnect.
  if (!NO_ADB) { adb('shell', 'pm', 'revoke', PKG, 'android.permission.POST_NOTIFICATIONS'); await sleep(1500); if (!pid()) await launch(); await forward(); await connect(); await reload(SKIP); await home(); }
  await press('Impostazioni'); await sleep(600); await press(/^Funzioni/); await sleep(800);
  const sw = await js(`const c = document.getElementById('avvisi') || [...document.querySelectorAll('section, .card')].find((e) => /Promemoria e avvisi/.test(e.textContent)); if (!c) return null; c.scrollIntoView({ block: 'center' }); const s = c.querySelector('[role=switch], input[type=checkbox]'); return s ? { on: s.getAttribute('aria-checked') ?? String(s.checked) } : 'senza interruttore';`);
  r.interruttore = sw;
  r.permessoNegato = await js(`return await Capacitor.Plugins.LocalNotifications.checkPermissions().then((x) => x.display).catch((e) => 'errore ' + e.message);`);
  // Granted (the system dialog cannot be tapped from here: the permission is given with adb, as a tap on «Consenti» would).
  if (!NO_ADB) adb('shell', 'pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS');
  r.permesso = await js(`return await Capacitor.Plugins.LocalNotifications.checkPermissions().then((x) => x.display).catch((e) => 'errore ' + e.message);`);
  r.sveglieEsatte = await js(`return await Capacitor.Plugins.LocalNotifications.checkExactNotificationSetting().then((x) => x.exact_alarm).catch((e) => 'errore ' + e.message);`);
  r.canale = await js(`await Capacitor.Plugins.LocalNotifications.createChannel({ id: 'promemoria', name: 'Promemoria e avvisi', importance: 4, visibility: 1 }); return 'ok';`).catch((e) => 'errore ' + e.message);
  // Same native path the app uses (notify.ts): two notifications 50 and 110 s from now.
  const at = (s) => `new Date(Date.now() + ${s} * 1000)`;
  r.programmate = await js(`await Capacitor.Plugins.LocalNotifications.schedule({ notifications: [
    { id: 990001, title: 'Prova promemoria 1', body: 'App in secondo piano', schedule: { at: ${at(50)}, allowWhileIdle: true }, channelId: 'promemoria', smallIcon: 'ic_stat_note' },
    { id: 990002, title: 'Prova promemoria 2', body: 'App chiusa dal sistema', schedule: { at: ${at(110)}, allowWhileIdle: true }, channelId: 'promemoria', smallIcon: 'ic_stat_note' } ] });
    return (await Capacitor.Plugins.LocalNotifications.getPending()).notifications.map((n) => n.id);`);
  if (NO_ADB) return;
  adb('shell', 'input', 'keyevent', 'HOME');
  const until = async (re, s) => { for (let i = 0; i < s; i += 5) { if (re.test(adb('shell', 'dumpsys', 'notification', '--noredact'))) return i; await sleep(5000); } return false; };
  r.arrivata1 = await until(/Prova promemoria 1/, 100);
  adb('shell', 'am', 'kill', PKG); await sleep(1500); r.chiusa = !pid();
  r.arrivata2 = await until(/Prova promemoria 2/, 100);
  await launch(); await forward(); await connect(); await js(HELP);
  await js(`await Capacitor.Plugins.LocalNotifications.removeAllDeliveredNotifications().catch(() => {}); return 1;`);
  // The app's own planner with the switch on: no error, its notices are pending.
  await js(`localStorage.setItem('notifyPrefs', JSON.stringify({ on: true, marks: true, review: true, reviewHour: 18, exam: true, lessons: true, lessonMin: 10 })); return 1;`);
  await reload(SKIP); await sleep(9000);
  r.inAttesaDellApp = await js(`return (await Capacitor.Plugins.LocalNotifications.getPending()).notifications.length;`);
  if (r.arrivata1 === false || r.arrivata2 === false) throw new Error('notifica non arrivata: ' + JSON.stringify({ a1: r.arrivata1, a2: r.arrivata2 }));
});
test('voce', 'Leggi ad alta voce: voce del sistema, barra con pausa, frase dopo, stop', async (r) => {
  await reload({ ...SKIP, speakPrefs: JSON.stringify({ on: true, rate: 1, lang: 'auto' }) });
  r.voce = await js(`return await Capacitor.Plugins.Tts.hasVoice({ lang: 'it-IT' }).catch((e) => 'errore ' + e.message);`);
  const t = Date.now();
  r.frase = await js(`return await Capacitor.Plugins.Tts.speak({ text: 'Prova della voce.', lang: 'it-IT', rate: 1 }).then(() => 'ok').catch((e) => 'errore ' + e.message);`, 60000);
  r.fraseMs = Date.now() - t;
  await newNote('Testo'); await press(/./, '.text-block, [contenteditable=true]', false); await sleep(400);
  await type('Prima frase della prova. Seconda frase della prova. Terza frase, un po più lunga, della prova di lettura.');
  await sleep(1500);
  await press('Altre azioni'); await sleep(600);
  r.voceNelMenu = await press('Leggi ad alta voce', undefined, false); await sleep(2500);
  r.barra = !!(await where('Pausa')) || !!(await where('Continua'));
  r.pausa = await press('Pausa', undefined, false); await sleep(800);
  r.continua = await press('Continua', undefined, false); await sleep(800);
  r.fraseDopo = await press('Frase dopo', undefined, false); await sleep(800);
  r.stop = await press('Chiudi', '.speak-bar button', false); await sleep(800);
  r.barraChiusa = !(await js(`return [...document.querySelectorAll('.speak-bar')].some(__vis);`));
  if (!r.voceNelMenu || !r.barra || !r.barraChiusa) throw new Error('lettura non partita o barra non chiusa');
});
test('scansione', 'Scansione: la fotocamera si apre; foto dalla galleria raddrizzata e messa in una nota', async (r) => {
  await reload({ ...SKIP, scanOn: '1' }); await home();
  await press('Nuova nota'); await sleep(600);
  r.nelMenu = await press('Scansiona fogli', undefined, false); await sleep(1200);
  // The real camera: the app asks for it and the camera opens; then Back.
  // The click goes from inside the page without waiting: while the camera is in front the WebView is paused and would not answer.
  r.bottone = await js(`if (!window.__find) { ${HELP} } const b = __find('Scatta una foto'); if (!b) return false; setTimeout(() => b.click(), 50); return true;`);
  if (r.bottone && !NO_ADB) {
    for (let i = 0; i < 16; i++) { await sleep(500); r.fotocamera = topActivity(); if (!r.fotocamera.includes(PKG)) break; }
    r.fotocameraAperta = /camera/i.test(r.fotocamera) && !/photopicker|documentsui/i.test(r.fotocamera);
    await sleep(1500); adb('shell', 'input', 'keyevent', 'BACK');
    // After cancelling, the app must come back (no gallery or other picker opening on its own).
    for (let i = 0; i < 10; i++) { await sleep(500); r.dopoAnnulla = topActivity(); if (r.dopoAnnulla.includes(PKG)) break; }
    await sleep(3000); r.dopoAnnulla = topActivity(); r.tornaApp = r.dopoAnnulla.includes(PKG);
    if (!r.tornaApp) { adb('shell', 'input', 'keyevent', 'BACK'); await sleep(1500); }
    if (!ws || ws.readyState !== 1) await connect().catch(() => {});
    r.pannelloAncoraAperto = await js(`return [...document.querySelectorAll('.scan')].some(__vis);`).catch(() => null);
  }
  // A "photo": a white sheet with dark writing, tilted, on a dark desk.
  const made = await feedFile('.scan input[type=file]:not([capture])', `async () => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
    g.fillStyle = '#3a3229'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#f4f1ea'; g.beginPath(); g.moveTo(330, 140); g.lineTo(1290, 210); g.lineTo(1230, 1090); g.lineTo(260, 1010); g.closePath(); g.fill();
    g.fillStyle = '#222'; g.font = '48px sans-serif'; for (let i = 0; i < 9; i++) g.fillText('Riga di appunti numero ' + (i + 1), 400, 290 + i * 80);
    const b = await new Promise((q) => c.toBlob(q, 'image/jpeg', 0.9)); return new File([b], 'foglio.jpg', { type: 'image/jpeg' }); }`);
  r.fotoKB = Math.round(made / 1024); await sleep(4000);
  r.angoli = await js(`return document.querySelectorAll('.scan-dot').length;`);
  r.raddrizza = await press('Raddrizza', undefined, false); await sleep(4000);
  r.tieni = await press('Tieni la pagina', undefined, false); await sleep(1500);
  const t = Date.now(); r.fine = await press(/^Fine/, '.scan button', false); await sleep(6000); r.creaMs = Date.now() - t;
  r.nota = await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').getAll(); t.onsuccess = () => { const n = t.result.filter((x) => !x.deletedAt && /Scansione/.test(x.title || '')).sort((a, b) => b.updatedAt - a.updatedAt)[0]; res(n ? { titolo: n.title, blocchi: n.blocks.map((b) => b.type) } : null); }; }; });`);
  if (!r.nota) throw new Error('nota della scansione non creata');
  if (!NO_ADB && !r.fotocameraAperta) throw new Error('«Scatta una foto» non apre la fotocamera: ' + r.fotocamera);
  if (!NO_ADB && !r.tornaApp) throw new Error('dopo «annulla» nella fotocamera non si torna all\'app: ' + r.dopoAnnulla);
});
test('statistiche', 'Statistiche di studio nella pagina iniziale: compaiono, si nascondono con la X', async (r) => {
  const d = (k) => new Date(Date.now() - k * 864e5).toLocaleDateString('sv-SE');
  await reload({ ...SKIP, statsOn: null, studyLog: JSON.stringify({ [d(0)]: { cards: 12, right: 9, min: 25 }, [d(1)]: { cards: 8, right: 6, min: 15 }, [d(2)]: { cards: 5, right: 5, min: 10 } }) }); await home(); await sleep(1200);
  r.visibili = await js(`return [...document.querySelectorAll('.stats-box')].some(__vis);`);
  r.testo = await js(`return document.querySelector('.stats-box')?.innerText.slice(0, 200) || '';`);
  r.nascoste = await press('Nascondi le statistiche', undefined, false); await sleep(600);
  r.sparite = !(await js(`return [...document.querySelectorAll('.stats-box')].some(__vis);`));
  await js(`localStorage.removeItem('statsOn'); localStorage.removeItem('studyLog'); return 1;`);
  if (!r.visibili || !r.sparite) throw new Error('statistiche non visibili o non nascoste');
});
test('calendario', 'Orario ed esami nel calendario: file .ics consegnato al foglio di condivisione', async (r) => {
  await reload({ ...SKIP, timetable: JSON.stringify([{ id: 'prova1', day: 2, start: '10:00', end: '11:00', subject: 'Biologia', room: 'A2' }]) }); await home(); await press('Impostazioni'); await sleep(600); await press(/^Funzioni/); await sleep(600);
  await press(/Orario/, undefined, false); await sleep(1200);
  r.esporta = await press('Esporta (.ics)', undefined, false); await sleep(3500);
  r.davanti = topActivity(); r.condivisione = /Chooser|Resolver|sharesheet|IntentForwarder/i.test(r.davanti);
  await back();
  await js(`localStorage.removeItem('timetable'); return 1;`);
  if (!NO_ADB && !r.condivisione) throw new Error('foglio di condivisione non aperto: ' + r.davanti);
});
test('backup', 'Tutte le note in un file: esporta (.zip in Documenti/Note-prova), poi reimporta lo stesso file', async (r) => {
  await js(seedJS({ text: 40, words: 80, ink: 3, pages: 2, spp: 200 }), 120000);
  await reload(SKIP); await home(); await press('Impostazioni'); await sleep(600); await press(/^I tuoi dati/); await sleep(800);
  const t = Date.now(); await js(`const c = document.getElementById('set-file'); c?.scrollIntoView({ block: 'center' }); return 1;`);
  r.esporta = await press('Esporta', '#set-file button, button', false);
  // When the file is saved the share sheet opens over the app (the page is paused under it): close it with Back, then read the message.
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    if (!NO_ADB && !topActivity().includes(PKG)) { r.condivisione = true; r.esportaMs = Date.now() - t; adb('shell', 'input', 'keyevent', 'BACK'); await sleep(1500); continue; }
    const m = await js(`return document.getElementById('set-file')?.innerText || '';`, 15000).catch(() => '');
    if (/Backup salvato|Errore/.test(m)) { r.messaggio = m.match(/(Backup salvato|Errore)[^\n]*/)?.[0]; break; }
  }
  r.esportaMs ??= Date.now() - t; r.memMB = memInfo();
  await back(); await sleep(800);
  const name = (r.messaggio || '').split(': ').pop();
  // The test app saves in its own folder (Documenti/Note-prova/Backup): the real app's backups are never listed or read.
  if (!/Note-prova\/Backup|Android\/data/.test(r.messaggio || '')) throw new Error('il backup della app di prova non è in Note-prova/Backup: ' + r.messaggio);
  if (!NO_ADB) r.fileSulTablet = adb('shell', 'ls', '-l', '/sdcard/Documents/Note-prova/Backup/').split('\n').slice(-3);
  const before = await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').count(); t.onsuccess = () => res(t.result); }; });`);
  r.noteprima = before;
  // If Back also left the settings page, go back to «I tuoi dati».
  if (!(await js(`return !!document.querySelector('#set-file input[type=file]');`))) { r.riapertoDati = true; await home(); await press('Impostazioni'); await sleep(600); await press(/^I tuoi dati/); await sleep(800); }
  r.reimporta = await feedFile('#set-file input[type=file]', `async () => { const ls = await Capacitor.Plugins.Filesystem.readdir({ path: 'Note-prova/Backup', directory: 'DOCUMENTS' }); const f = ls.files.filter((x) => /\\.zip$/.test(x.name)).sort((a, b) => (b.mtime || 0) - (a.mtime || 0))[0]; if (!f) throw new Error('nessuno zip in Note-prova/Backup'); const uri = f.uri; const b = await (await fetch(Capacitor.convertFileSrc(uri))).blob(); if (!b.size) throw new Error('file vuoto ' + uri); return new File([b], f.name, { type: 'application/zip' }); }`).catch((e) => 'errore ' + e.message);
  for (let i = 0; i < 60; i++) { await sleep(1000); const m = await js(`return document.getElementById('set-file')?.innerText || '';`); if (/Importat|non valido/.test(m)) { r.importato = m.match(/(Importat|File non valido)[^\n]*/)?.[0]; break; } }
  if (!/Backup salvato/.test(r.messaggio || '') || !/Importat/.test(r.importato || '')) throw new Error('backup o reimportazione non riusciti');
});
// ---------- 500 pagine: PDF denso e note lunghe, riassunto, domande e quiz con l'IA vera ----------
// The PDF (manuale-500-pagine.pdf, next to this script) has 10 chapters of 50 pages and five facts planted on
// pages 3, 120, 250, 377 and 499: the questions check that the answers find them.
const PDF = 'manuale-500-pagine.pdf';
const FACTS = [['Quanto vale il coefficiente di Brentani?', /4[,.]73/], ['In che anno si combatté la battaglia di Ostravia?', /1412/], ['Di quanto il catalizzatore Verdelite riduce il tempo di reazione?', /\b9\b/], ['Chi scrisse la raccolta «Le ore di sale» e in che anno?', /1898/], ['Quanto vale la costante di chiusura?', /0[,.]0815/]];
// The same facts with other names and numbers, for the copy as typed notes (so the answers must come from the notes).
const SWAP = [['Brentani', 'Folcherini'], ['4,73', '6,12'], ['Ostravia', 'Valdrena'], ['1412', '1587'], ['Verdelite', 'Rossalite'], ['9 minuti', '13 minuti'], ['Elvio Marrasca', 'Ugo Benvenga'], ['Le ore di sale', 'I giorni di vetro'], ['1898', '1923'], ['0,0815', '0,0372']];
const FACTS2 = [['Quanto vale il coefficiente di Folcherini?', /6[,.]12/], ['In che anno si combatté la battaglia di Valdrena?', /1587/], ['Di quanto il catalizzatore Rossalite riduce il tempo di reazione?', /\b13\b/], ['Chi scrisse la raccolta «I giorni di vetro» e in che anno?', /1923/], ['Quanto vale la costante di chiusura?', /0[,.]0372/]];
const idbNotes = `await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').getAll(); t.onsuccess = () => { q.result.close(); res(t.result); }; }; })`;
/** Waits for the AI panel: first words, end (the buttons under the answer appear), the answer and its sources. */
async function waitAssist(maxMs, done = 'Copia') {
  const t = Date.now(); let first = null, last = '', fasi = new Set();
  while (Date.now() - t < maxMs) {
    await sleep(2000);
    const s = await js(`const o = document.querySelector('.assist-out'); const busy = !![...document.querySelectorAll('.assist-panel button, .panel button, button')].find((b) => __vis(b) && /^Ferma$/.test(b.textContent.trim())); return { out: o ? o.innerText : '', muted: !!o?.querySelector('.muted'), done: !![...document.querySelectorAll('button')].find((b) => __vis(b) && b.textContent.trim() === ${q(done)}), busy, src: [...document.querySelectorAll('.assist-src .chip')].map((c) => c.textContent.trim()).slice(0, 8), err: document.querySelector('.toast, .notice')?.innerText || '' };`).catch((e) => ({ err: e.message }));
    if (s.muted && s.out) fasi.add(s.out.replace(/\d+ s/, 'N s').slice(0, 90));
    if (!first && s.out && !s.muted) first = Date.now() - t;
    last = s.out || last;
    if (s.done && !s.busy) return { primaParolaMs: first, fineMs: Date.now() - t, risposta: last.slice(0, 1500), fonti: s.src, fasi: [...fasi], avviso: s.err };
  }
  return { primaParolaMs: first, fineMs: null, scaduto: maxMs, risposta: last.slice(0, 1500), fasi: [...fasi] };
}
async function askAll(r, facts, key) {
  r[key] = [];
  for (const [q, re] of facts) {
    await js(`dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'ask', q: ${JSON.stringify(q)} } }));`); await sleep(800);
    await press(/^Chiedi$/, '.assist-ask button'); 
    const a = await waitAssist(600000);
    r[key].push({ domanda: q, giusta: re.test(a.risposta || ''), ...a, memMB: memInfo(), vivo: !!pid() });
    log(key, q, re.test(a.risposta || '') ? 'GIUSTA' : 'sbagliata', a.fineMs, 'ms'); save();
    await shot(key + '-' + r[key].length);
    await press('Chiudi', undefined, false); await sleep(800);
  }
}
async function summaryAndQuiz(r, title, pre) {
  const t = Date.now(); await openFirst(title); r[pre + 'AperturaMs'] = Date.now() - t; r[pre + 'MemApertaMB'] = memInfo();
  const t1 = Date.now(); for (let i = 0; i < 10; i++) { await swipe(450, 1300, 250, 8); await sleep(150); } r[pre + 'Scorri10ms'] = Date.now() - t1;
  await shot(pre + '-nota');
  // The menu can miss the first tap while the PDF is still drawing: up to 3 tries; on failure, the menu's own labels.
  let ok = false;
  for (let i = 0; i < 3 && !ok; i++) {
    await press('Altre azioni'); await sleep(900 + i * 600);
    ok = await press('Riassunto della nota', undefined, false);
    if (!ok) { r[pre + 'Menu' + i] = await js(`return [...document.querySelectorAll('.note-menu button, .note-menu .note-menu-group')].map((b) => b.textContent.trim().slice(0, 30));`).catch((e) => 'errore ' + e.message); await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return 1;`).catch(() => null); await sleep(500); }
  }
  if (!ok) throw new Error('Riassunto della nota non trovato: voci del menu in ' + pre + 'Menu0..2');
  r[pre + 'Riassunto'] = { ...(await waitAssist(900000)), memMB: memInfo(), vivo: !!pid() }; save();
  await shot(pre + '-riassunto'); await press('Chiudi', undefined, false); await sleep(800);
  await press('Altre azioni'); await sleep(700);
  // «Quiz dalla nota» opens the choices first (how many, which kind, level): the questions start with «Prepara le domande».
  if (await press('Quiz dalla nota', undefined, false)) {
    await sleep(1500); await shot(pre + '-quiz-scelte');
    const t2 = Date.now();
    if (!(await press(/^Prepara le domande/, undefined, false))) throw new Error('«Prepara le domande» non trovato');
    const q = { fasi: [] }; let primaMs = null;
    while (Date.now() - t2 < 1200000) {
      await sleep(3000);
      const s = await js(`const b = [...document.querySelectorAll('button')].find((x) => __vis(x) && /^Tienile come flashcard/.test(x.textContent.trim())); const busy = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /^Preparo le domande/.test(x.textContent.trim()))?.textContent.trim() || ''; return { pronto: !!b && !busy, busy, n: document.querySelectorAll('.gen-list > li').length, domande: [...document.querySelectorAll('.gen-list .gen-q')].slice(0, 12).map((x) => x.innerText.slice(0, 220)), err: document.querySelector('.gen-list ~ .err, p.err.small')?.textContent || '' };`).catch((e) => ({ err: e.message }));
      if (s.busy && !q.fasi.includes(s.busy)) q.fasi.push(s.busy);
      if (s.n && primaMs === null) primaMs = Date.now() - t2;
      Object.assign(q, { domande: s.domande, n: s.n, errore: s.err });
      if (s.pronto || s.err) break;
    }
    r[pre + 'Quiz'] = { ...q, primaDomandaMs: primaMs, fineMs: Date.now() - t2, memMB: memInfo(), vivo: !!pid() }; save();
    log(pre, 'quiz', q.n, 'domande in', Date.now() - t2, 'ms');
    await shot(pre + '-quiz'); await press('Chiudi', undefined, false); await sleep(800);
  }
}
test('lungo', 'PDF denso di 500 pagine e note lunghe come 500 pagine: import, apertura, riassunto, domande e quiz con Gemma', async (r) => {
  const { readFileSync } = await import('node:fs');
  if (!existsSync(PDF)) throw new Error(PDF + ' mancante accanto a prove.mjs');
  const b64 = readFileSync(PDF).toString('base64'); r.pdfKB = Math.round(b64.length * 0.75 / 1024);
  // Without the "details of the imported file" sheet (1.9.04), and the PDF of an earlier run in the trash: otherwise
  // the app asks «already imported: open that note?» and nothing new is saved.
  await reload({ ...SKIP, importAsk: '0' }); await home(); r.memPrimaMB = memInfo();
  r.vecchiNelCestino = await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); const os = tx.objectStore('notes'); const g = os.getAll(); let k = 0; g.onsuccess = () => { for (const n of g.result) if (!n.deletedAt && (/manuale|Appunti lunghi/i.test(n.title || '') || /manuale/i.test(n.src?.name || ''))) { n.deletedAt = Date.now(); os.put(n); k++; } }; tx.oncomplete = () => { q.result.close(); res(k); }; }; });`);
  await reload({ ...SKIP, importAsk: '0' }); await home();
  // 1) The PDF, picked as if from the files.
  const t = Date.now();
  r.inviato = await feedFile('input[type=file][accept*=pdf]', `async () => { const s = atob(${JSON.stringify(b64)}); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new File([b], ${q(PDF)}, { type: 'application/pdf' }); }`);
  let st = null;
  for (let i = 0; i < 600; i++) { await sleep(1000); st = await js(`const n = (${idbNotes}).find((x) => /manuale/i.test(x.title || '')); if (!n) return null; const ink = n.blocks.find((b) => b.type === 'ink'); return { pagine: ink?.pages?.length || 0, conTesto: (ink?.pages || []).filter((p) => (p.text || '').length > 100).length };`).catch(() => null); if (st && st.conTesto >= 500) break; }
  r.importMs = Date.now() - t; r.import = st; r.memDopoImportMB = memInfo(); save();
  log('lungo import', JSON.stringify(st), r.importMs, 'ms');
  if (!st || st.pagine < 500) throw new Error('PDF non importato tutto: ' + JSON.stringify(st));
  await sleep(3000);
  await summaryAndQuiz(r, 'manuale', 'pdf');
  await askAll(r, FACTS, 'pdfDomande');
  // 2) The same text typed as notes: one long note of 500 text blocks (one per page) with other names and numbers.
  const n = await js(`const src = (${idbNotes}).find((x) => /manuale/i.test(x.title || '')); const pages = src.blocks.find((b) => b.type === 'ink').pages.map((p) => p.text || ''); const sw = ${JSON.stringify(SWAP)}; const fix = (t) => sw.reduce((a, [x, y]) => a.split(x).join(y), t); const now = Date.now();
    const note = { id: crypto.randomUUID(), title: 'Appunti lunghi 500 pagine', blocks: pages.map((p) => ({ id: crypto.randomUUID(), type: 'text', text: fix(p) })), tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    await new Promise((res, rej) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(note); tx.oncomplete = () => { q.result.close(); res(); }; tx.onerror = () => rej(tx.error); }; });
    return note.blocks.reduce((a, b) => a + b.text.length, 0);`, 120000);
  r.noteCaratteri = n;
  await reload(SKIP); await home();
  await summaryAndQuiz(r, 'Appunti lunghi', 'note');
  await askAll(r, FACTS2, 'noteDomande');
  r.giustePdf = r.pdfDomande.filter((x) => x.giusta).length; r.giusteNote = r.noteDomande.filter((x) => x.giusta).length;
  r.memFineMB = memInfo();
});
test('versioni', 'Cronologia versioni: tre modifiche a 11 minuti di distanza (orologio spostato), ripristino della più vecchia', async (r) => {
  await reload(SKIP); await newNote('Testo'); await press(/./, '.text-block, [contenteditable=true]', false); await sleep(400);
  // The app keeps a copy every 10 minutes of changes: Date.now is moved forward in the page between the edits.
  await js(`window.__off = 0; if (!window.__dn) { window.__dn = Date.now; Date.now = () => window.__dn() + window.__off; } return 1;`);
  for (const [i, w] of ['Versione uno.', ' Versione due.', ' Versione tre.'].entries()) { await type(w); await sleep(2500); await js(`window.__off += 11 * 60000; return 1;`); }
  await type(' Fine.'); await sleep(2500);
  await press('Altre azioni'); await sleep(600); await press('Cronologia versioni'); await sleep(1200);
  r.versioni = await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('versions').objectStore('versions').count(); t.onsuccess = () => res(t.result); }; });`);
  // The second oldest: the note with only «Versione uno.» (the oldest is the empty new note).
  const restore = await js(`const b = [...document.querySelectorAll('button')].filter(__vis).filter((b) => /^Ripristina$/.test(b.textContent.trim())); const x = b[b.length - 2] || b[0]; if (!x) return null; return __at(x);`);
  if (restore) { await tap(restore.x, restore.y); await sleep(800); await press('OK', 'button', false); await sleep(2000); }
  r.testoDopo = await js(`return document.querySelector('.text-block, [contenteditable=true]')?.innerText.slice(0, 80) || '';`);
  if (!restore || r.versioni < 3 || /Fine/.test(r.testoDopo)) throw new Error('versioni non salvate o non ripristinate');
});
test('pausa', 'Scrivere a mano dopo 25 s di pausa (fogli liberati): il tratto si vede e si salva subito', async (r) => {
  await reload(SKIP); await newNote('Nota rapida');
  const b = await pageBox(); if (!b) throw new Error('pagina a mano non trovata');
  await line(Array.from({ length: 12 }, (_, k) => [b.x + 80 + k * 8, b.y + 120 + Math.sin(k) * 10]));
  await sleep(26000);
  const t = Date.now(); await line(Array.from({ length: 12 }, (_, k) => [b.x + 80 + k * 8, b.y + 220 + Math.sin(k) * 10])); r.trattoMs = Date.now() - t;
  r.pixel = await js(`const c = [...document.querySelectorAll('canvas')].filter(__vis); let n = 0; for (const cv of c) { try { const d = cv.getContext('2d')?.getImageData(0, 0, cv.width, cv.height).data; if (d) for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; } catch {} } return n;`);
  await sleep(2000); r.salvati = await js(SAVED);
  if ((r.salvati?.n ?? 0) < 2) throw new Error('secondo tratto non salvato');
});
test('prima-nota', 'App chiusa e riaperta: apertura della prima nota (editor caricato in quel momento)', async (r) => {
  if (NO_ADB) return;
  adb('shell', 'am', 'force-stop', PKG); await sleep(1500);
  const t = Date.now(); await launch(); await forward(); await connect(); await js(HELP); r.avvioMs = Date.now() - t;
  await reload(SKIP, false); await home();
  const t1 = Date.now(); await press(/./, 'article.card'); for (let i = 0; i < 40; i++) { if (await js(`return !!document.querySelector('.editor, .note-editor, [contenteditable=true], .ink-page');`)) break; await sleep(100); } r.primaNotaMs = Date.now() - t1;
});

// ---------- 1.9.04: penna, polso appoggiato, portapenne, promemoria, righello, gomma ----------
const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts });
/** Finger-free setup: the finger scrolls (as with the S Pen), the pen of the case is selected. */
const FINGER_OFF = `const s = JSON.parse(localStorage.getItem('penCases') || 'null'); if (s) { s.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(s)); } return !!s;`;
const toolId = () => js(`return JSON.parse(localStorage.getItem('penCases') || '{}').toolId;`);
const rectOf = (sel) => js(`const e = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(__vis)[0]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };`);
/** Frame gaps while something is dragged: the longest gap and how many frames took over 50 ms. */
const FRAMES_ON = `window.__fg = []; let last = performance.now(); window.__fgOn = true; const f = (t) => { window.__fg.push(t - last); last = t; if (window.__fgOn) requestAnimationFrame(f); }; requestAnimationFrame(f); return 1;`;
const FRAMES_OFF = `window.__fgOn = false; const g = window.__fg.slice(1).sort((a, b) => a - b); return { fotogrammi: g.length, mediana: Math.round(g[g.length >> 1] || 0), peggiore: Math.round(g[g.length - 1] || 0), sopra50: g.filter((x) => x > 50).length };`;

test('polso', 'Polso appoggiato mentre si tiene la penna: tocco con due dita (annulla) e doppio tocco (strumento di prima) funzionano', async (r) => {
  await reload(SKIP); await js(FINGER_OFF); await reload(null, false);
  await newNote('Nota rapida');
  const b = await pageBox(); if (!b) throw new Error('pagina a mano non trovata');
  for (let k = 0; k < 2; k++) await line(Array.from({ length: 14 }, (_, i) => [b.x + 100 + i * 12, b.y + 150 + k * 80]));
  await sleep(1500); r.prima = (await js(SAVED)).n;
  const X = b.x + b.w * 0.5, Y = b.y + Math.min(b.h - 60, 700);
  const wrist = { x: X + 150, y: Y, radiusX: 40, radiusY: 40, id: 9 };
  // Wrist down, then two fingers tap and lift while the wrist stays.
  await touch('touchStart', [wrist]); await sleep(500);
  const f1 = { x: X - 120, y: Y - 250, radiusX: 6, radiusY: 6, id: 1 }, f2 = { x: X - 50, y: Y - 250, radiusX: 6, radiusY: 6, id: 2 };
  await touch('touchStart', [wrist, f1, f2]); await sleep(80);
  await touch('touchEnd', [f1, f2]); await sleep(500);
  await touch('touchEnd', [wrist]); await sleep(1500);
  r.dopoDueDita = (await js(SAVED)).n;
  // Double tap with one finger while the wrist rests: back to the tool used before (default setting).
  const t0 = await toolId();
  await press(/^Gomma/, '.pencase button', false) || await press(/./, '.pencase .pen-btn.art:not(.on)');
  await sleep(400); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300);
  const t1 = await toolId();
  await touch('touchStart', [wrist]); await sleep(500);
  const f = { x: X - 100, y: Y - 300, radiusX: 6, radiusY: 6, id: 1 };
  for (let k = 0; k < 2; k++) { await touch('touchStart', [wrist, f]); await sleep(60); await touch('touchEnd', [f]); await sleep(130); }
  await touch('touchEnd', [wrist]); await sleep(800);
  const t2 = await toolId();
  r.strumenti = { prima: t0, cambiato: t1, dopoDoppioTocco: t2 };
  await shot('polso');
  if (r.dopoDueDita !== r.prima - 1) throw new Error('il tocco con due dita col polso appoggiato non ha annullato');
  if (t1 === t0 || t2 !== t0) throw new Error('il doppio tocco col polso appoggiato non ha cambiato strumento');
});
test('portapenne', 'Portapenne: trascinato di lato preso dalle penne, verso l’alto (mai sopra la barra), al bordo sinistro (in piedi); fotogrammi durante il trascinamento', async (r) => {
  const keep = await js(`return localStorage.getItem('penCaseFloat');`);
  await reload(SKIP); await newNote('Nota rapida'); await sleep(800);
  const c0 = await rectOf('.pencase'); if (!c0) throw new Error('portapenne non trovato');
  r.inizio = c0;
  await js(FRAMES_ON);
  const sx = c0.x + c0.w / 2, sy = c0.y + c0.h / 2;
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }]);
  // Sideways, towards the free side (already on the left edge from an earlier run: to the right). The pen case can
  // stand up or lie down on the way, so what counts is that it stays under the finger.
  const dir = c0.x + c0.w / 2 < 300 ? 1 : -1, ex = sx + dir * 300, ey = sy - 100;
  for (let i = 1; i <= 25; i++) { await touch('touchMove', [{ x: sx + dir * i * 12, y: sy - i * 4, id: 1 }]); await sleep(16); }
  await touch('touchEnd', [{ x: ex, y: ey, id: 1 }]); await sleep(500);
  r.fotogrammi = await js(FRAMES_OFF);
  const c1 = await rectOf('.pencase'); r.diLato = { ...c1, dito: { x: ex, y: ey } };
  if (ex < c1.x - 40 || ex > c1.x + c1.w + 40 || ey < c1.y - 40 || ey > c1.y + c1.h + 40) throw new Error('non segue il dito di lato');
  // Up onto the bar, holding the grip.
  const g = await rectOf('.pencase .grip');
  await touch('touchStart', [{ x: g.x + g.w / 2, y: g.y + g.h / 2, id: 1 }]);
  let minY = 1e9;
  for (let i = 1; i <= 25; i++) { await touch('touchMove', [{ x: g.x + g.w / 2, y: g.y + g.h / 2 - i * 40, id: 1 }]); await sleep(16); if (i % 5 === 0) minY = Math.min(minY, (await rectOf('.pencase')).y); }
  await touch('touchEnd', [{ x: g.x, y: 0, id: 1 }]); await sleep(500);
  const bar = await rectOf('.ink-topbar'), head = await rectOf('.editor > header.bar');
  const c2 = await rectOf('.pencase'); r.inAlto = { case: c2, barra: bar, testata: head, piuAlto: minY };
  await shot('portapenne-alto');
  if (Math.min(minY, c2.y) < Math.max(bar?.b ?? 0, head?.b ?? 0) - 1) throw new Error('il portapenne è andato sopra la barra');
  // To the left edge: it stands up.
  const g2 = await rectOf('.pencase .grip');
  await touch('touchStart', [{ x: g2.x + g2.w / 2, y: g2.y + g2.h / 2, id: 1 }]);
  for (let i = 1; i <= 20; i++) { await touch('touchMove', [{ x: g2.x + g2.w / 2 + (10 - g2.x) * i / 20, y: g2.y + 400 * i / 20, id: 1 }]); await sleep(20); }
  await touch('touchEnd', [{ x: 10, y: g2.y + 400, id: 1 }]); await sleep(600);
  r.sinistra = await js(`return document.querySelector('.pencase').className;`);
  await shot('portapenne-sinistra');
  await js(`${keep ? `localStorage.setItem('penCaseFloat', ${JSON.stringify(keep)})` : `localStorage.removeItem('penCaseFloat')`}; return 1;`);
  if (!/vertical/.test(r.sinistra)) throw new Error('al bordo sinistro non si è girato');
});
test('promemoria', 'Promemoria trascinato con la penna: resta sotto la punta e resta dove lo si lascia', async (r) => {
  await reload(SKIP); await newNote('Nota rapida'); await sleep(800);
  // A reminder put on the page of this note (as from Inserisci → Promemoria).
  await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); const st = tx.objectStore('notes'); const g = st.getAll(); g.onsuccess = () => { const n = g.result.filter((x) => !x.deletedAt && (x.blocks || []).some((b) => b.type === 'ink')).sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = n.blocks.find((b) => b.type === 'ink'); ink.pages[0].items = [{ id: 'prova-m1', type: 'mark', mark: 'todo', x: 120, y: 140, w: 20, h: 20, text: 'prova' }]; st.put(n); }; tx.oncomplete = () => res(1); }; });`);
  await reload(SKIP); await openFirst(); await sleep(800);
  const m0 = await rectOf('.mark-item'); if (!m0) throw new Error('promemoria non visibile');
  const sx = m0.x + m0.w / 2, sy = m0.y + m0.h / 2, pen = { pointerType: 'pen', force: 0.5 };
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sx, y: sy, button: 'left', buttons: 1, clickCount: 1, ...pen });
  let lag = 0;
  for (let i = 1; i <= 20; i++) { const x = sx + i * 10, y = sy + i * 6; await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, ...pen }); if (i % 4 === 0) { await sleep(20); const m = await rectOf('.mark-item'); lag = Math.max(lag, Math.hypot(m.x + m.w / 2 - x, m.y + m.h / 2 - y)); } }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sx + 200, y: sy + 120, button: 'left', buttons: 0, clickCount: 1, ...pen });
  await sleep(1500);
  const m1 = await rectOf('.mark-item');
  r.ritardoMassimoPx = Math.round(lag); r.spostato = { dx: Math.round(m1.x - m0.x), dy: Math.round(m1.y - m0.y) };
  if (lag > 4) throw new Error('il promemoria resta indietro rispetto alla penna');
  if (Math.abs(m1.x - m0.x - 200) > 4 || Math.abs(m1.y - m0.y - 120) > 4) throw new Error('il promemoria non è rimasto dove è stato lasciato');
});
test('righello', 'Righello spostato con la penna dal primo tocco, e linea dritta trascinata subito presa in un punto qualsiasi', async (r) => {
  await reload(SKIP); await newNote('Nota rapida'); await sleep(800);
  await press('Altro', '.ink-topbar button'); await sleep(500);
  if (!(await press(/Righello/, '.sheet .tile', false))) throw new Error('Righello non trovato in Altro');
  await sleep(500);
  const r0 = await rectOf('.ruler'); if (!r0) throw new Error('righello non visibile');
  const sx = r0.x + 120, sy = r0.y + 28;
  await line([[sx, sy], ...Array.from({ length: 10 }, (_, i) => [sx + (i + 1) * 10, sy + (i + 1) * 8])]);
  await sleep(400);
  const r1 = await rectOf('.ruler'); r.righello = { dx: Math.round(r1.x - r0.x), dy: Math.round(r1.y - r0.y) };
  if (Math.abs(r1.x - r0.x - 100) > 6 || Math.abs(r1.y - r0.y - 80) > 6) throw new Error('il righello non si è spostato con la penna');
  await js(`const b = [...document.querySelectorAll('.r-close')].filter(__vis)[0]; b?.click(); return 1;`); await sleep(300);
  // Straight line made by holding the pen still, then dragged at once from a quarter of its length.
  const b = await pageBox(); const pen = { pointerType: 'pen', force: 0.5 };
  const x0 = b.x + 100, y0 = b.y + 300;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1, ...pen });
  for (let i = 1; i <= 30; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + i * 10, y: y0 + (i % 2), button: 'left', buttons: 1, ...pen });
  await sleep(1100);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + 300, y: y0, button: 'left', buttons: 0, clickCount: 1, ...pen });
  await sleep(1200);
  r.maniglie = !!(await rectOf('.shape-edit'));
  const before = await js(`return document.querySelectorAll('.shape-handle').length;`);
  await line([[x0 + 70, y0], ...Array.from({ length: 10 }, (_, i) => [x0 + 70, y0 + (i + 1) * 10])]);
  await sleep(1500);
  r.salvati = await js(SAVED);
  r.manigliePrimaDopo = [before, await js(`return document.querySelectorAll('.shape-handle').length;`)];
  await shot('righello-linea');
  if (!r.maniglie) throw new Error('la linea dritta non è pronta da modificare');
  if (r.salvati.n !== 1) throw new Error('trascinando la linea si è scritto un altro tratto');
});
test('gomma', 'Gomma: la riga cancellata sparisce dai dati, Annulla e Ripeti la riportano e la tolgono', async (r) => {
  await reload(SKIP); await newNote('Nota rapida');
  const b = await pageBox(); if (!b) throw new Error('pagina a mano non trovata');
  for (let k = 0; k < 3; k++) await line(Array.from({ length: 25 }, (_, i) => [b.x + 100 + i * 10, b.y + 150 + k * 80]));
  await sleep(1500); r.prima = (await js(SAVED)).n;
  if (!(await press(/^Gomma/, '.ink-topbar button', false))) await press(/^Gomma/, '.pencase button');
  await sleep(400); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300);
  await line(Array.from({ length: 70 }, (_, i) => [b.x + 95 + i * 4, b.y + 150 + Math.sin(i / 1.5) * 6]));
  await sleep(1500); r.dopoGomma = (await js(SAVED)).n;
  await press('Annulla', '.ink-topbar button'); await sleep(1500); r.dopoAnnulla = (await js(SAVED)).n;
  await press('Ripeti', '.ink-topbar button'); await sleep(1500); r.dopoRipeti = (await js(SAVED)).n;
  r.lavoroLungoMs = await js(`return Math.round(window.__lt || 0);`);
  await js(PENFIRST);
  if (r.prima !== 3 || r.dopoGomma !== 2 || r.dopoAnnulla !== 3 || r.dopoRipeti !== 2) throw new Error('gomma o annulla non corretti');
});
// 1.9.04: the tool bar with the names under the icons (zoom − % +, free scrolling) on the real screen, both ways round.
test('barra', 'Barra strumenti vera a tutta larghezza sotto le note aperte: strumenti a sinistra, zoom, «Altro» e ricerca a destra; percentuale dello zoom, «Altro» sempre visibile; pannello dello zoom con − + e scorrimento libero; in verticale e in orizzontale', async (r) => {
  const rot = (v) => { if (!NO_ADB) { adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0'); adb('shell', 'settings', 'put', 'system', 'user_rotation', String(v)); } };
  const before = NO_ADB ? null : { auto: adb('shell', 'settings', 'get', 'system', 'accelerometer_rotation'), rot: adb('shell', 'settings', 'get', 'system', 'user_rotation') };
  await reload({ ...SKIP, toolbarItems: null, toolbarLabels: null, toolbarMerge: null, bar1904: null, bar1904c: null, 'bar1904c-row': null });
  await js(seedJS({ ink: 1, pages: 2, spp: 20, pts: 30, title: 'Prova barra ' })); await reload(SKIP);
  r.versione = {};
  try {
    for (const [nome, v] of [['orizzontale', 1], ['verticale', 0]]) {
      rot(v); await sleep(2500); await js(HELP);
      await openFirst('Prova barra 0');
      const m = await js(`const bar = document.querySelector('.ink-topbar'); if (!bar) return null; const sc = bar.querySelector('.tb-scroll');
        const bs = [...bar.querySelectorAll('.tb')].filter(__vis); const R = (e) => e.getBoundingClientRect();
        const altro = bar.querySelector('[aria-label="Altro"]'), ar = altro && R(altro);
        return { schermo: [innerWidth, innerHeight], nomi: bar.classList.contains('labels'), zoom: !!bar.querySelector('.tb.zoom'), seps: bar.querySelectorAll('.tb-sep').length,
          pulsanti: bs.length, scorre: sc ? sc.scrollWidth > sc.clientWidth + 1 : null, larghezzaStrumenti: sc ? [sc.scrollWidth, sc.clientWidth] : null,
          altroInVista: !!ar && ar.left >= 0 && ar.right <= innerWidth && ar.width > 20,
          fuoriSchermo: bs.filter((b) => !b.closest('.tb-scroll') && (R(b).right > innerWidth + 1 || R(b).left < -1)).map((b) => b.getAttribute('aria-label')),
          nomiTagliati: [...bar.querySelectorAll('.tb-l')].filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent),
          aTuttaLarghezza: R(bar).width >= innerWidth - 170, sottoLeNote: !document.documentElement.classList.contains('bar-merge') && R(bar).top >= R(document.querySelector('.editor > .bar')).bottom - 1,
          zoomADestra: R(bar.querySelector('.tb.zoom')).left > innerWidth / 2, annullaASinistra: R(bar.querySelector('[aria-label="Annulla"]')).left < innerWidth / 3,
          ricerca: [...bar.querySelectorAll('.tb-search, .tb-search-ic')].some((e) => getComputedStyle(e).display !== 'none' && R(e).right <= innerWidth + 1),
          altezza: Math.round(R(bar).height), piccoli: bs.filter((b) => R(b).width < 30 || R(b).height < 30).map((b) => b.getAttribute('aria-label')) };`);
      r.versione[nome] = m;
      await shot('barra-' + nome);
      // The percentage in the bar opens the zoom panel: − and +, free scrolling.
      const z0 = await js(`return document.querySelector('.tb.zoom')?.textContent || ''`);
      await press(/^Zoom \d+%/); await sleep(800); await shot('zoom-pannello-' + nome);
      m.pannello = await js(`return !!document.querySelector('.zoom-main') && !!document.querySelector('.how-to');`);
      await press('Aumenta zoom'); await sleep(1500);
      const z1 = await js(`return document.querySelector('.tb.zoom')?.textContent || ''`);
      await press('Riduci zoom'); await sleep(1500);
      m.zoomPiu = [z0, z1, await js(`return document.querySelector('.tb.zoom')?.textContent || ''`)];
      const sw = () => js(`const l = [...document.querySelectorAll('.sheet label.opt')].find((x) => x.textContent.startsWith('Scorrimento libero')); const i = l?.querySelector('input'); if (!i) return null; i.click(); return i.checked;`);
      await sw(); await sleep(600); m.liberoAcceso = await js(`return !!document.querySelector('.editor.free-scroll')`);
      await sw(); await sleep(600); m.liberoSpento = !(await js(`return !!document.querySelector('.editor.free-scroll')`));
      await js(`document.querySelector('.sheet-backdrop')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return 1;`); await sleep(400);
    }
  } finally { if (before && !before.auto.startsWith('ERR')) { adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', before.auto); if (!before.rot.startsWith('ERR') && before.rot !== 'null') adb('shell', 'settings', 'put', 'system', 'user_rotation', before.rot); } }
  const bad = Object.entries(r.versione).filter(([, m]) => !m || !m.zoom || !m.aTuttaLarghezza || !m.sottoLeNote || !m.zoomADestra || !m.annullaASinistra || !m.ricerca || !m.altroInVista || m.fuoriSchermo.length || !m.liberoAcceso || !m.liberoSpento || m.zoomPiu[0] === m.zoomPiu[1] || !m.pannello);
  if (bad.length) throw new Error('barra: ' + bad.map(([k]) => k).join(', '));
});

// 1.9.04: «Cerca nella nota» on handwriting read by the real recogniser: the box sits on the word drawn, not on the
// whole line. Line 1 printed letters; line 2 the same words "in corsivo" (each word one stroke, letters joined).
test('cerca', 'Cerca nella nota sulla scrittura a mano letta da Google: riquadro sulla parola, stampato e corsivo, anche dopo lo zoom', async (r) => {
  await reload(SKIP); await newNote('Nota rapida'); await sleep(1200);
  const b = await pageBox(); const xh = 30;
  const S0 = await js(`const r = document.querySelector('.ink-sheet').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width };`);
  const fx = (x) => +((x - S0.l) / S0.w).toFixed(4), fy = (y) => +((y - S0.t) / S0.w).toFixed(4);
  const F = { ...GL, ...LETTERS };
  const words = ['sogno', 'ciglio', 'leggo'];
  const drawn = [];
  const glyphPts = (ch, cx, by) => F[ch].s.map((st) => { const pts = []; for (let i = 0; i < st.length; i += 2) pts.push([cx + st[i] * xh, by + st[i + 1] * xh]); return pts; });
  for (const [riga, joined] of [[0, false], [1, true]]) {
    let cx = b.x + 70; const by = b.y + 160 + riga * 110;
    for (const w of words) {
      const all = []; const x0 = cx;
      for (const ch of w) { const ss = glyphPts(ch, cx, by); if (joined) { const main = ss.reduce((a, s2) => (s2.length > a.length ? s2 : a)); all.push(main); ss.filter((s2) => s2 !== main).forEach((s2) => all.push({ extra: s2 })); } else ss.forEach((s2) => all.push(s2)); cx += (F[ch].w + 0.12) * xh; }
      if (joined) { await line(all.filter((x) => Array.isArray(x)).flat()); await sleep(90); for (const e of all.filter((x) => !Array.isArray(x))) { await line(e.extra.length > 1 ? e.extra : [e.extra[0], [e.extra[0][0] + 1, e.extra[0][1]]]); await sleep(90); } }
      else for (const pts of all) { await line(pts.length > 1 ? pts : [pts[0], [pts[0][0] + 1, pts[0][1]]]); await sleep(90); }
      const ys = all.flatMap((x) => (Array.isArray(x) ? x : x.extra)).map((p) => p[1]);
      // In fractions of the sheet's width (the page scrolls and zooms afterwards).
      drawn.push({ parola: w, riga, x0: fx(x0), x1: fx(cx - 0.12 * xh), y0: fy(Math.min(...ys)), y1: fy(Math.max(...ys)) });
      cx += 1.6 * xh;
    }
  }
  r.disegnate = drawn;
  // The open note is read by the editor; leaving it queues it too. Wait for page.hw.
  const hw = async () => js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').getAll(); t.onsuccess = () => { const n = t.result.filter((x) => !x.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0]; const ink = (n?.blocks || []).find((x) => x.type === 'ink'); res({ id: n?.id, titolo: n?.title, hw: ink?.pages?.[0]?.hw ?? null }); }; }; });`);
  let h = null;
  for (let i = 0; i < 30; i++) { h = await hw(); if (h.hw) break; await sleep(2000); }
  // Closed, the note is read in the background: wait there, then open it again.
  if (!h?.hw) { await home(); for (let i = 0; i < 30; i++) { await sleep(2000); h = await hw(); if (h.hw) break; } await press(/./, 'article.card'); await sleep(2500); }
  r.letto = h?.hw;
  if (!h?.hw) throw new Error('scrittura non letta dal riconoscitore');
  // Menu ⋮ → Cerca (as with the finger); Ctrl+F if the menu item is not found.
  await press('Altre azioni'); await sleep(600);
  if (!(await press('Cerca', undefined, false))) await js(`dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true })); return 1;`);
  await sleep(800);
  r.barraCerca = await js(`return !!document.querySelector('.find-input')`);
  if (!r.barraCerca) throw new Error('barra di ricerca non aperta');
  const lines = h.hw.split('\n').map((l) => l.trim().split(/\s+/));
  r.casi = [];
  for (const [ri, ws] of lines.entries()) for (const [wi, w] of ws.entries()) {
    if (!w || w.length < 3) continue;
    const d = drawn.find((x) => x.riga === ri && words.indexOf(x.parola) === wi);
    await js(`const i = document.querySelector('.find-input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(w)}); i.dispatchEvent(new Event('input', { bubbles: true })); return 1;`);
    await sleep(1500);
    // Every hit of the word, in fractions of the sheet width; the one on this line is compared with the word drawn.
    const n = +(await js(`return (document.querySelector('.find-count')?.textContent || '').split('/')[1] || 0`)) || 1;
    let m = null;
    for (let k = 0; k < n; k++) {
      const c = await js(`const e = document.querySelector('.find-mark'), s = document.querySelector('.ink-sheet'); if (!e) return null; const a = e.getBoundingClientRect(), p = s.getBoundingClientRect(); const f = (v) => +v.toFixed(4); return { x0: f((a.left - p.left) / p.width), x1: f((a.right - p.left) / p.width), y0: f((a.top - p.top) / p.width), y1: f((a.bottom - p.top) / p.width) };`);
      if (c && d && c.y1 > d.y0 && c.y0 < d.y1) { m = c; break; }
      if (!m) m = c;
      await press('Successivo', undefined, false); await sleep(700);
    }
    if (m && d) {
      const ov = Math.max(0, Math.min(m.x1, d.x1) - Math.max(m.x0, d.x0)) / (d.x1 - d.x0);
      m.copre = +ov.toFixed(2); m.larghezzaRapporto = +((m.x1 - m.x0) / (d.x1 - d.x0)).toFixed(2); m.altezzaRapporto = +((m.y1 - m.y0) / (d.y1 - d.y0)).toFixed(2);
      m.buono = ov >= 0.8 && m.larghezzaRapporto <= 1.4 && m.altezzaRapporto <= 1.5;
    }
    r.casi.push({ letta: w, riga: ri, disegnata: d, riquadro: m });
  }
  await shot('cerca-riquadro');
  // The box follows the zoom.
  const before = await js(`const e = document.querySelector('.find-mark'); const s = document.querySelector('.ink-sheet'); if (!e) return null; const a = e.getBoundingClientRect(), p = s.getBoundingClientRect(); return [(a.left - p.left) / p.width, (a.right - p.left) / p.width];`);
  await press(/^Zoom \d+%/, undefined, false); await sleep(800); await press('Aumenta zoom', undefined, false); await sleep(1500);
  await js(`document.querySelector('.sheet-backdrop')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return 1;`); await sleep(500);
  const after = await js(`const e = document.querySelector('.find-mark'); const s = document.querySelector('.ink-sheet'); if (!e) return null; const a = e.getBoundingClientRect(), p = s.getBoundingClientRect(); return [(a.left - p.left) / p.width, (a.right - p.left) / p.width];`);
  r.zoom = { prima: before, dopo: after };
  await shot('cerca-dopo-zoom');
});

// ---------- run ----------
const report = { inizio: new Date().toISOString(), device: NO_ADB ? 'locale' : adb('shell', 'getprop', 'ro.product.model'), prove: [] };
const save = () => writeFileSync(join(OUT, 'rapporto.json'), JSON.stringify(report, null, 2));
(async () => {
  if (!NO_ADB) { adb('shell', 'svc', 'power', 'stayon', 'true'); adb('shell', 'input', 'keyevent', 'WAKEUP'); startLogcat(); if (!pid()) await launch(); }
  await forward(); await connect(); await js(HELP);
  for (const t of T.filter((t) => !only.length || only.includes(t.name))) {
    const r = { prova: t.name, cosa: t.what }; const t0 = Date.now(); report.prove.push(r);
    log('▶', t.name, '—', t.what);
    events.length = 0;
    try { await t.fn(r); r.esito = 'ok'; } catch (e) { r.esito = 'errore'; r.errore = String(e.message || e); await shot(t.name + '-errore'); r.bottoniVisibili = await js(`return [...document.querySelectorAll('button')].filter(__vis).map((b) => b.getAttribute('aria-label') || b.textContent.trim()).filter(Boolean).slice(0, 60);`).catch(() => null); }
    r.secondi = Math.round((Date.now() - t0) / 1000);
    r.errori = [...events];
    const c = crashLog(); if (c && !c.startsWith('ERR') && c.length > 20) { r.crash = c.slice(-4000); adb('logcat', '-c', '-b', 'crash'); }
    if (!NO_ADB && !pid()) { r.esito = 'CRASH (app chiusa)'; log('app chiusa: riavvio'); await launch(); }
    if (r.esito !== 'ok' || !ws || ws.readyState !== 1) { try { await forward(); await connect(); await js(HELP); } catch (e) { r.riconnessione = String(e.message); } }
    log(r.esito === 'ok' ? '✓' : '✗', t.name, r.errore || '', r.errori.length ? r.errori.length + ' errori' : '');
    save();
  }
  report.fine = new Date().toISOString(); save();
  logcat?.kill();
  if (!NO_ADB) adb('shell', 'svc', 'power', 'stayon', 'false');
  log('Rapporto in', join(OUT, 'rapporto.json'));
  process.exit(0);
})().catch((e) => { console.error('FERMO:', e); report.fermo = String(e); save(); logcat?.kill(); process.exit(1); });
