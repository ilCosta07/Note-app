// Prove sul tablet (app di prova "Note prova", it.ilcosta.note.prova): si collega alla pagina dell'app con il
// protocollo di Chrome (WebView in debug) tramite adb, prova le funzioni una per una e scrive un rapporto.
// Uso (Windows, dalla cartella Note-prove):  node\node.exe prove.mjs [nomi delle prove...] [--no-adb] [--port 9222]
// Senza nomi fa tutte le prove. Rapporto: prove-out\rapporto.json + schermate prove-out\*.png + logcat.
// Non tocca mai l'app vera (it.ilcosta.note).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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
    else if (d.method === 'Runtime.consoleAPICalled' && String(d.params.args?.[0]?.value ?? '').startsWith('[math')) mathLog.push(d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') events.push('console.error ' + d.params.args.map((a) => a.value ?? (a.preview?.properties ? JSON.stringify(Object.fromEntries(a.preview.properties.map((p) => [p.name, p.value]))) : a.description) ?? '').join(' ').slice(0, 400));
  };
  ws.onclose = () => { for (const p of pending.values()) p.rej(new Error('collegamento chiuso (crash?)')); pending.clear(); };
  await send('Runtime.enable'); await send('Page.enable');
  if (NO_ADB) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}
const mathLog = [];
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
async function line(pts, button = 'left') {
  const pen = { pointerType: 'pen', force: 0.5 };
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1], ...pen });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button, buttons: 1, clickCount: 1, ...pen });
  for (const [x, y] of pts.slice(1)) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons: 1, ...pen });
  const [x, y] = pts[pts.length - 1];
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
const SKIP = { newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' };
async function home() { for (let i = 0; i < 4; i++) { if (await where('Nuova nota')) return; if (!(await press('Indietro', undefined, false))) await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500); } }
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

test('avvio', 'Primo avvio: presentazione, nota di benvenuto', async (r) => {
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
    const b = await where(/^(Next|Avanti|Inizia|Fine|Ho capito|Iniziamo|Comincia)/);
    const h = await js(`return document.querySelector('h1,h2,h3')?.textContent || ''`);
    if (!b || r.passi.filter((x) => x === h).length >= 2) break; r.passi.push(h); await tap(b.x, b.y); await sleep(700);
  }
  await sleep(1500); await shot('avvio-dopo');
  r.benvenutoSubito = !!(await where(/benvenut/i, 'article.card, h1, .title, input'));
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
test('backup', 'Tutte le note in un file: esporta (.zip in Documenti), poi reimporta lo stesso file', async (r) => {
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
  if (!NO_ADB) r.fileSulTablet = adb('shell', 'ls', '-l', '/sdcard/Documents/Note/Backup/').split('\n').slice(-3);
  const before = await js(`return await new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const t = q.result.transaction('notes').objectStore('notes').count(); t.onsuccess = () => res(t.result); }; });`);
  r.noteprima = before;
  // If Back also left the settings page, go back to «I tuoi dati».
  if (!(await js(`return !!document.querySelector('#set-file input[type=file]');`))) { r.riapertoDati = true; await home(); await press('Impostazioni'); await sleep(600); await press(/^I tuoi dati/); await sleep(800); }
  r.reimporta = await feedFile('#set-file input[type=file]', `async () => { const ls = await Capacitor.Plugins.Filesystem.readdir({ path: 'Note/Backup', directory: 'DOCUMENTS' }); const f = ls.files.filter((x) => /\\.zip$/.test(x.name)).sort((a, b) => (b.mtime || 0) - (a.mtime || 0))[0]; if (!f) throw new Error('nessuno zip in Note/Backup'); const uri = f.uri; const b = await (await fetch(Capacitor.convertFileSrc(uri))).blob(); if (!b.size) throw new Error('file vuoto ' + uri); return new File([b], f.name, { type: 'application/zip' }); }`).catch((e) => 'errore ' + e.message);
  for (let i = 0; i < 60; i++) { await sleep(1000); const m = await js(`return document.getElementById('set-file')?.innerText || '';`); if (/Importat|non valido/.test(m)) { r.importato = m.match(/(Importat|File non valido)[^\n]*/)?.[0]; break; } }
  if (!/Backup salvato/.test(r.messaggio || '') || !/Importat/.test(r.importato || '')) throw new Error('backup o reimportazione non riusciti');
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

// ---------- run ----------
const report = { inizio: new Date().toISOString(), device: NO_ADB ? 'locale' : adb('shell', 'getprop', 'ro.product.model'), prove: [] };
const save = () => writeFileSync(join(OUT, 'rapporto.json'), JSON.stringify(report, null, 2));
(async () => {
  if (!NO_ADB) { adb('shell', 'svc', 'power', 'stayon', 'true'); adb('shell', 'input', 'keyevent', 'WAKEUP'); startLogcat(); if (!pid()) await launch(); }
  await forward(); await connect(); await js(HELP);
  for (const t of T.filter((t) => !only.length || only.includes(t.name))) {
    const r = { prova: t.name, cosa: t.what }; const t0 = Date.now();
    log('▶', t.name, '—', t.what);
    events.length = 0;
    try { await t.fn(r); r.esito = 'ok'; } catch (e) { r.esito = 'errore'; r.errore = String(e.message || e); await shot(t.name + '-errore'); r.bottoniVisibili = await js(`return [...document.querySelectorAll('button')].filter(__vis).map((b) => b.getAttribute('aria-label') || b.textContent.trim()).filter(Boolean).slice(0, 60);`).catch(() => null); }
    r.secondi = Math.round((Date.now() - t0) / 1000);
    r.errori = [...events];
    const c = crashLog(); if (c && !c.startsWith('ERR') && c.length > 20) { r.crash = c.slice(-4000); adb('logcat', '-c', '-b', 'crash'); }
    if (!NO_ADB && !pid()) { r.esito = 'CRASH (app chiusa)'; log('app chiusa: riavvio'); await launch(); }
    if (r.esito !== 'ok' || !ws || ws.readyState !== 1) { try { await forward(); await connect(); await js(HELP); } catch (e) { r.riconnessione = String(e.message); } }
    log(r.esito === 'ok' ? '✓' : '✗', t.name, r.errore || '', r.errori.length ? r.errori.length + ' errori' : '');
    report.prove.push(r); save();
  }
  report.fine = new Date().toISOString(); save();
  logcat?.kill();
  if (!NO_ADB) adb('shell', 'svc', 'power', 'stayon', 'false');
  log('Rapporto in', join(OUT, 'rapporto.json'));
  process.exit(0);
})().catch((e) => { console.error('FERMO:', e); report.fermo = String(e); save(); logcat?.kill(); process.exit(1); });
