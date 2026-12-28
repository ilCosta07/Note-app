// Una libreria di note realistica (cartelle, note a mano, testo, flashcard, mappa, orario, statistiche) per vedere l'app
// come la vede chi la usa davvero. Uso: const s = await require('./libreria.cjs').open('tab' | 'tabv' | 'tel' | 'pc', { localStorage… }).
const fs = require('fs'), nodePath = require('path'), Module = require('module');
const ov = (cx, cy, rx, ry, n = 18, from = 0.3, turn = 1.05) => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 - from - (i / n) * Math.PI * 2 * turn; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }).flat();
// handgen with more letters (compiled in memory, the file stays as it is)
const src = fs.readFileSync(nodePath.join(__dirname, 'handgen.cjs'), 'utf8').replace("'→': {", `
  b: { w: 0.66, s: [[0.1,-1.45,0.09,-0.7,0.08,0], ov(0.34,-0.45,0.26,0.45)] },
  h: { w: 0.66, s: [[0.1,-1.45,0.09,-0.7,0.08,0],[0.08,-0.7,0.25,-0.95,0.45,-0.95,0.56,-0.7,0.57,0]] },
  m: { w: 0.95, s: [[0.08,-1,0.07,0],[0.08,-0.7,0.25,-1,0.42,-0.9,0.45,-0.5,0.45,0],[0.46,-0.7,0.62,-1,0.8,-0.9,0.84,-0.5,0.84,0]] },
  p: { w: 0.66, s: [[0.1,-1,0.09,0,0.08,0.5], ov(0.34,-0.5,0.26,0.46)] },
  q: { w: 0.66, s: [ov(0.3,-0.5,0.26,0.46),[0.58,-1,0.57,0,0.6,0.5]] },
  u: { w: 0.66, s: [[0.08,-1,0.08,-0.3,0.2,0,0.42,-0.05,0.56,-0.4,0.57,-1],[0.57,-1,0.58,-0.4,0.62,0]] },
  v: { w: 0.6, s: [[0.04,-1,0.28,0,0.55,-1]] },
  z: { w: 0.6, s: [[0.06,-0.96,0.52,-0.98,0.08,0,0.56,-0.02]] },
  E: { w: 0.7, s: [[0.62,-1.4,0.14,-1.4,0.12,-0.7,0.12,0,0.62,0],[0.13,-0.72,0.5,-0.74]] },
  T: { w: 0.8, s: [[0.02,-1.4,0.78,-1.42],[0.4,-1.4,0.38,0]] },
  L: { w: 0.65, s: [[0.14,-1.4,0.12,0,0.6,-0.02]] },
  '→': {`);
const m2 = new Module(nodePath.join(__dirname, 'handgen.cjs')); m2.filename = m2.id; m2.paths = module.paths; m2._compile(src, m2.id);
const { write } = m2.exports;
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const uid = () => require('crypto').randomUUID();
const hand = (lines) => lines.flatMap(([t, x, y, xh = 13, color = 'ink', size = 1.9], i) => { const r = write(t, { x, y, xh, mess: 0.45, seed: i * 7 + 3 }); return (r.strokes ?? r).map((s) => ({ tool: 'pen', color, size, pressure: true, pts: s.pts })); });
const hl = (x1, x2, y, color = '#ffeb3b') => ({ tool: 'highlighter', color, size: 20, pressure: false, opacity: 0.4, pts: [x1, y, 0.5, (x1 + x2) / 2, y + 1, 0.5, x2, y, 0.5] });
const page = (strokes, o = {}) => ({ id: uid(), strokes, ...o });
const ink = (pages, o = {}) => ({ id: uid(), type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages, ...o });
exports.make = async () => {
  const D = 864e5, now = Date.now();
  const F = { ana: 'f-ana', fis: 'f-fis', chi: 'f-chi', eser: 'f-eser' };
  const orgs = { folders: [
    { id: F.ana, name: 'Analisi 1', parent: null, color: '#2b8a76', icon: 'folder', cover: 'dots', kind: 'notebook', order: 1 },
    { id: F.fis, name: 'Fisica generale', parent: null, color: '#4b52c4', icon: 'folder', cover: 'plain', order: 2 },
    { id: F.chi, name: 'Chimica organica con laboratorio', parent: null, color: '#d4573b', icon: 'folder', cover: 'plain', order: 3 },
    { id: F.eser, name: 'Esercizi svolti', parent: F.ana, color: '#c4862a', icon: 'folder', cover: 'plain', order: 4 } ], tags: { esame: { color: '#c2416b' }, formule: { color: '#fbc02d' } } };
  const p1 = page([...hand([['derivate e integrali', 70, 90, 20, '#2a4a7f', 2.4], ['la derivata misura la', 70, 160], ['pendenza della retta', 70, 205], ['tangente al grafico', 70, 250], ["f'(x)=2x+3", 90, 330, 16, '#9b3b33'], ['∫_{0}^{1}x^{2}=', 90, 430, 16], ['regola della catena:', 70, 540], ['y=3x^{2}+5x-1', 90, 600, 16]]), hl(68, 330, 322)]);
  const p2 = page(hand([['esercizi per casa', 70, 90, 20, '#2a4a7f', 2.4], ['12+7=19', 90, 170], ['5x-3=12', 90, 230], ['x=3', 90, 290, 16, '#9b3b33']]), { items: [{ id: uid(), type: 'sticky', x: 480, y: 150, w: 220, h: 170, text: 'Chiedere al prof se il teorema di Rolle è nel programma', color: '#fff59d' }, { id: uid(), type: 'mark', mark: 'todo', x: 420, y: 240, w: 30, h: 30, text: 'Ripassare la catena' }] });
  const c = (front, back, sched) => ({ id: uid(), kind: 'basic', front, back, created: now - 5 * D, ...(sched ? { sched } : {}) });
  const N = (title, blocks, o = {}, ago = 0) => ({ id: uid(), title, blocks, tags: [], color: 'none', pinned: false, createdAt: now - ago - D, updatedAt: now - ago, deletedAt: null, dirty: 0, ...o });
  const T = (text, html) => ({ id: uid(), type: 'text', text, ...(html ? { html } : {}) });
  const notes = [
    N('Derivate e integrali', [ink([p1, p2, page([])])], { tags: ['esame'], fav: true, id: 'n-ink' }, 36e5),
    N('Le leggi della dinamica', [T('Prima legge: un corpo resta in quiete o in moto rettilineo uniforme se la somma delle forze è nulla.\nSeconda legge: F = m·a.\nTerza legge: a ogni azione corrisponde una reazione uguale e contraria.', '<h2>Prima legge</h2><p>Un corpo resta in quiete o in moto rettilineo uniforme se la somma delle forze è nulla.</p><h2>Seconda legge</h2><p><b>F = m·a</b>: l’accelerazione è proporzionale alla forza.</p><ul><li>la massa è costante</li><li>la forza si misura in newton</li></ul><h2>Terza legge</h2><p>A ogni azione corrisponde una reazione uguale e contraria.</p>'),
      { id: uid(), type: 'checklist', items: [{ id: uid(), text: 'Rileggere gli appunti di lunedì', done: true }, { id: uid(), text: 'Esercizi 4, 7 e 12 a pagina 88', done: false }, { id: uid(), text: 'Chiedere il libro in biblioteca', done: false }] },
      { id: uid(), type: 'table', header: true, rows: [['Grandezza', 'Simbolo', 'Unità'], ['Forza', 'F', 'N'], ['Massa', 'm', 'kg'], ['Accelerazione', 'a', 'm/s²']] },
      { id: uid(), type: 'code', lang: 'python', code: 'm = 2.0\na = 9.81\nprint("F =", m * a)' }], { tags: ['formule'], color: 'blue', id: 'n-text', pinned: true }, 2 * 36e5),
    N('Mappa: rivoluzione francese', [{ id: uid(), type: 'mind', nodes: (() => { const r = uid(), a = uid(), b = uid(), e = uid(); return [{ id: r, text: 'Rivoluzione francese', parent: null }, { id: a, text: 'Cause', parent: r }, { id: b, text: 'Fasi', parent: r }, { id: e, text: 'Conseguenze', parent: r }, { id: uid(), text: 'Crisi economica', parent: a }, { id: uid(), text: 'Terzo stato', parent: a }, { id: uid(), text: 'Stati generali', parent: b }, { id: uid(), text: 'Il Terrore', parent: b }, { id: uid(), text: 'Napoleone', parent: e }]; })() }], { color: 'orange', id: 'n-mind' }, D),
    N('Chimica: gruppi funzionali', [{ id: uid(), type: 'cards', exam: now + 12 * D, cards: [c('Formula degli alcoli', 'R-OH'), c('Gruppo carbonile', 'C=O', { due: now - 1000, s: 3, d: 5, sd: 2, reps: 3, lapses: 0, steps: 0, state: 2, last: now - 3 * D }), c('Che cos’è un estere?', 'Un composto R-COO-R′, da acido e alcol'), c('Gruppo delle ammine', 'NH₂'), c('$\\int x^2 dx$', '$\\frac{x^3}{3} + C$')] }], { tags: ['esame'], id: 'n-deck' }, 1.2 * D),
    N('Lista della spesa', [{ id: uid(), type: 'checklist', items: ['Latte', 'Pane', 'Pile AAA', 'Quaderno a quadretti'].map((t, i) => ({ id: uid(), text: t, done: i < 2 })) }], { color: 'yellow', id: 'n-check' }, 2 * D),
    N('', [T('Appunto senza titolo preso al volo in treno, da sistemare stasera con calma e da unire a quello di ieri.')], {}, 3 * D),
    N('Riunione del gruppo di laboratorio: divisione dei compiti e scadenze di gennaio', [T('Marta: relazione. Luca: dati. Io: grafici e presentazione finale.')], { color: 'green' }, 5 * D),
    N('Limiti notevoli', [ink([page(hand([['limiti notevoli', 70, 90, 20], ['sin x / x = 1', 90, 180, 16], ['e^{x}-1=x', 90, 250, 16]]))], { paper: { kind: 'lines', spacing: 8, bg: '#fffbea', line: 'auto', margin: true } })], { folder: F.ana }, 4 * D),
    N('Integrali per parti', [ink([page(hand([['integrali per parti', 70, 90, 20], ["∫ x e^{x}", 90, 180, 16]]))], { paper: { kind: 'dots', spacing: 5, bg: '#ffffff', line: 'auto', margin: false } })], { folder: F.ana }, 6 * D),
    N('Moto dei proiettili', [T('Il moto si scompone in orizzontale e verticale.')], { folder: F.fis }, 7 * D),
    N('Vecchia bozza', [T('da buttare')], { deletedAt: now - D }, 20 * D),
  ];
  const dw = ((new Date().getDay() + 6) % 7) + 1, hh = (m) => { const d = new Date(now + m * 6e4); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const lessons = [{ id: 'l0', day: dw, start: hh(-30), end: hh(60), subject: 'Analisi 1', room: '3B', folder: F.ana }, ...[1, 2, 3, 4, 5].flatMap((d) => [{ id: 'a' + d, day: d, start: '09:00', end: '11:00', subject: ['Fisica', 'Analisi 1', 'Chimica organica', 'Fisica', 'Inglese'][d - 1], room: '1A' }, { id: 'b' + d, day: d, start: '11:00', end: '12:30', subject: ['Chimica organica', 'Inglese', 'Fisica', 'Analisi 1', 'Laboratorio'][d - 1] }]).filter((l) => l.day !== dw)];
  const log = {}; for (let i = 0; i < 9; i++) if (i !== 4) log[new Date(now - i * D).toLocaleDateString('sv-SE')] = { cards: 12 + i * 3, right: 9 + i * 2, min: 25 + i * 5, folders: { '-': 12 } };
  return { notes, ls: { orgs: JSON.stringify(orgs), timetable: JSON.stringify(lessons), studyLog: JSON.stringify(log) } };
};
exports.pdf = async (n = 4) => { const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.TimesRoman), fb = await d.embedFont(StandardFonts.HelveticaBold); for (let i = 1; i <= n; i++) { const p = d.addPage([595, 842]); p.drawText('Capitolo ' + i + ' - La cellula', { x: 60, y: 770, size: 22, font: fb }); for (let k = 0; k < 30; k++) p.drawText('La cellula e l\'unita fondamentale di tutti gli organismi viventi, riga ' + (k + 1) + '.', { x: 60, y: 730 - k * 21, size: 12.5, font: f, color: rgb(0.1, 0.1, 0.1) }); } return Buffer.from(await d.save()); };
exports.VIEW = { tab: { viewport: { width: 1280, height: 800 }, touch: true }, tabv: { viewport: { width: 800, height: 1280 }, touch: true }, tel: { viewport: { width: 390, height: 800 }, touch: true, isMobile: true }, pc: { viewport: { width: 1440, height: 860 } } };
const { chromium } = require('playwright');
exports.open = async (v = 'tab', extra = {}, o = {}) => {
  const V = exports.VIEW[v], data = await exports.make();
  const browser = o.browser ?? await chromium.launch();
  const ctx = await browser.newContext({ viewport: V.viewport, hasTouch: !!V.touch, isMobile: !!V.isMobile, deviceScaleFactor: 1, locale: 'it-IT', timezoneId: 'Europe/Rome', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const pg = await ctx.newPage(); pg.setDefaultTimeout(4000);
  const errors = [];
  pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  const ls = { newsOn: '0', newsSeen: '1.9.09', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', wordCheck: '0', ...data.ls, ...extra };
  const url = 'http://localhost:' + (process.env.PORT || 4199) + '/';
  await pg.route('**/seed-blank', (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await pg.goto(url); await pg.waitForTimeout(700);
  await pg.evaluate(([ls, notes]) => { for (const k in ls) ls[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k, ls[k]); return new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); tx.oncomplete = () => { q.result.close(); res(); }; }; }); }, [ls, data.notes]);
  await pg.goto(url); await pg.waitForTimeout(1200); errors.length = 0;
  let k = 0; const shot = async (n) => { await pg.waitForTimeout(250); await pg.screenshot({ path: nodePath.join(process.env.SHOTS || require('os').tmpdir(), `${v}-${n}.png`) }); };
  const note = async (id) => { await pg.evaluate((id) => dispatchEvent(new CustomEvent('open-link', { detail: { note: id } })), id); await pg.waitForTimeout(1300); };
  const home = async () => { await pg.goto(url); await pg.evaluate(() => localStorage.removeItem('lastScreen')); await pg.goto('about:blank'); await pg.goto(url); await pg.waitForTimeout(900); };
  return { browser, ctx, page: pg, errors, shot, note, home, url };
};
