// Makes the pictures of the start guide (src/welcome.ts) from the real app: one per chapter, on a tablet and on a phone.
// 1. npx vite build --mode test --outDir /tmp/guida-build
// 2. npx vite preview --outDir /tmp/guida-build --port 4199
// 3. node scripts/guida-shots.cjs [tablet|phone] [chapter ids…]
// Writes src/assets/guida/<device>/<id>.jpg and src/assets/guida/shots.json (size of each picture, the part to circle, the
// numbered pins of the two map pages). Run it again after a change of look, then rebuild: the guide picks them up by itself.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.GUIDA_URL || 'http://localhost:4199/';
const OUT = path.join(__dirname, '..', 'src', 'assets', 'guida');
const DPR = 1.5;
const NEWS = (fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'WhatsNew.tsx'), 'utf8').match(/FEATURES_VERSION = '([^']+)'/) || [])[1];
const DEVICES = {
  tablet: { viewport: { width: 1280, height: 800 }, touch: false },
  phone: { viewport: { width: 390, height: 844 }, touch: true },
};

const wait = (p, ms = 500) => p.waitForTimeout(ms);
const rectOf = (p, sel) => p.locator(sel).first().boundingBox().catch(() => null);
const union = (rs) => { rs = rs.filter(Boolean); if (!rs.length) return null; const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y)); return { x, y, width: Math.max(...rs.map((r) => r.x + r.width)) - x, height: Math.max(...rs.map((r) => r.y + r.height)) - y }; };

async function setup(dev) {
  const d = DEVICES[dev];
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: d.viewport, screen: d.viewport, deviceScaleFactor: DPR, hasTouch: d.touch, permissions: ['microphone'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('  pageerror', e.message));
  await p.addInitScript((news) => {
    // The on-device AI answers with a stand-in in the test build ("Chiedi alle tue note").
    globalThis.__gemmaMock = () => 'La mitosi divide una cellula in due cellule figlie uguali, con lo stesso numero di cromosomi [1]. La meiosi invece produce i gameti [1].';
    if (sessionStorage.getItem('guida')) return;
    sessionStorage.setItem('guida', '1');
    for (const [k, v] of Object.entries({ lang: 'it', newsSeen: news, newsOn: '0', quoteOn: '0', wordCheck: '0' })) localStorage.setItem(k, v);
  }, NEWS);
  await p.goto(URL); await wait(p, 2500);
  // The first-launch screens, then "Più tardi": the app makes the guide, and the test build exposes the demo note.
  for (let i = 0; i < 7; i++) {
    if (await p.locator('.ob-card .ob-later').count()) break;
    await p.locator('.ob-card .ob-next').click(); await wait(p, 600);
  }
  await p.locator('.ob-card .ob-later').click(); await wait(p, 2500);
  await p.evaluate(async () => {
    for (const [k, v] of Object.entries({ tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1' })) localStorage.setItem(k, v);
    const folders = [['Biologia', '#2b7a68'], ['Analisi 1', '#2a4a7f'], ['Storia', '#9b3b33'], ['Inglese', '#a86f12']].map(([name, color], i) => ({ id: 'f' + i, name, parent: null, color, icon: 'book', kind: 'notebook', band: true, showName: true, order: i }));
    localStorage.setItem('orgs', JSON.stringify({ folders, tags: { biologia: { color: '#2b7a68' } } }));
    const now = new Date(); const day = ((now.getDay() + 6) % 7) + 1; const hh = String(Math.min(22, now.getHours() + 1)).padStart(2, '0');
    localStorage.setItem('timetable', JSON.stringify([
      { id: 'l1', day, start: `${hh}:00`, end: `${hh}:45`, subject: 'Biologia', room: 'Aula 3', folder: 'f0', color: '#2b7a68' },
      { id: 'l2', day: (day % 7) + 1, start: '09:00', end: '11:00', subject: 'Analisi 1', room: 'Aula Magna', folder: 'f1', color: '#2a4a7f' },
      { id: 'l3', day: ((day + 1) % 7) + 1, start: '11:00', end: '13:00', subject: 'Storia', folder: 'f2', color: '#9b3b33' },
    ]));
    const g = globalThis.__guide; const demo = g.demoNote(); demo.folder = 'f0'; demo.id = 'demo'; await g.saveNote(demo);
    const text = (id, title, folder, body, tags = []) => g.saveNote({ id, title, folder, blocks: [{ id: id + 'b', type: 'text', text: body }], tags, color: 'none', pinned: false, createdAt: Date.now() - 9e5, updatedAt: Date.now() - 9e5, deletedAt: null, dirty: 1 });
    await text('t1', 'Mitosi e meiosi', 'f0', 'La mitosi divide una cellula in due cellule figlie uguali. La meiosi produce i gameti.', ['biologia']);
    await text('t2', 'Limiti notevoli', 'f1', 'sin(x)/x tende a 1 quando x tende a 0.');
    await text('t3', 'Rivoluzione francese', 'f2', 'Presa della Bastiglia, 14 luglio 1789.');
    await text('t4', 'Phrasal verbs', 'f3', 'give up, look after, run out of');
  });
  await p.reload(); await wait(p, 2500);
  return { browser, p, dev };
}

const info = (() => { try { return JSON.parse(fs.readFileSync(path.join(OUT, 'shots.json'), 'utf8')); } catch { return {}; } })();

/** Saves the part `clip` of the screen; `mark` (a rectangle on screen) is the part to circle, `pins` points to number. */
async function save(s, id, clip, mark, pins) {
  const vp = DEVICES[s.dev].viewport;
  const pad = 10;
  let c = clip ? { x: Math.max(0, clip.x - pad), y: Math.max(0, clip.y - pad), width: clip.width + pad * 2, height: clip.height + pad * 2 } : { x: 0, y: 0, ...vp };
  c.width = Math.min(c.width, vp.width - c.x); c.height = Math.min(c.height, vp.height - c.y);
  c = { x: Math.round(c.x), y: Math.round(c.y), width: Math.round(c.width), height: Math.round(c.height) };
  fs.mkdirSync(path.join(OUT, s.dev), { recursive: true });
  await s.p.screenshot({ path: path.join(OUT, s.dev, id + '.jpg'), clip: c, type: 'jpeg', quality: 72 });
  const rec = { w: c.width, h: c.height };
  if (mark && (mark.x < c.x - 2 || mark.y < c.y - 2 || mark.x + mark.width > c.x + c.width + 2 || mark.y + mark.height > c.y + c.height + 2)) mark = null;
  if (mark) rec.mark = [mark.x - c.x, mark.y - c.y, mark.width, mark.height].map(Math.round);
  if (pins) rec.pins = pins.map((r) => r && [Math.round(r.x + r.width / 2 - c.x), Math.round(r.y + r.height / 2 - c.y)]);
  (info[s.dev] ??= {})[id] = rec;
  console.log('  ' + s.dev + '/' + id, JSON.stringify(rec));
}

const home = async (s) => { await s.p.goto(URL); await wait(s.p, 2200); };
const openDemo = async (s) => {
  await home(s);
  await s.p.evaluate(() => dispatchEvent(new CustomEvent('open-link', { detail: { note: 'demo' } }))); await wait(s.p, 2500);
  await s.p.keyboard.press('Escape').catch(() => {});
};
/** Scrolls the open note so that the point y (page units) of the first page is in the middle of the screen. */
async function focusPage(s, y) {
  const vp = DEVICES[s.dev].viewport;
  for (let i = 0; i < 3; i++) { const a = await pagePoint(s, 0, y); const d = a.y - vp.height / 2; if (Math.abs(d) < 30) break; await s.p.mouse.move(vp.width / 2, vp.height / 2); await s.p.mouse.wheel(0, d); await wait(s.p, 700); }
}
const tile = (s, name) => s.p.locator(`.tile[title^="${name}"], .tile[aria-label^="${name}"], .tile:has-text("${name}")`).first();
const tb = (s, name) => s.p.locator(`button.tb[title^="${name}"], button.tb[aria-label^="${name}"]`).first();
/** A point of the first page of the open note, in page units → screen. */
async function pagePoint(s, x, y) {
  const r = await rectOf(s.p, '.page-wrap[data-page="0"] .ink-sheet');
  return { x: r.x + (x * r.width) / 800, y: r.y + (y * r.width) / 800, k: r.width / 800 };
}
async function pageRect(s, x, y, w, h) { const a = await pagePoint(s, x, y); return { x: a.x, y: a.y, width: w * a.k, height: h * a.k }; }
const settings = async (s, sec) => { await home(s); await s.p.evaluate((sec) => dispatchEvent(new CustomEvent('open-settings', { detail: sec })), sec); await wait(s.p, 1200); };
const POP = '.opts, .sheet, .popover, [role="menu"], [role="dialog"]';
const top = (r, h) => r && { ...r, height: Math.min(r.height, h) };

/** Pictures of a part of the page: the same on every device, so the phone uses the tablet's. */
const PAGE_ONLY = ['calcoli', 'grafici', 'tabelle', 'flashcard', 'lazo', 'studia'];
const SCENES = {
  async home(s) {
    await home(s);
    const phone = s.dev === 'phone';
    const pins = [
      phone ? await rectOf(s.p, 'text=Analisi 1 >> visible=true') : await rectOf(s.p, '.side-row >> text=Biologia'),
      await rectOf(s.p, 'input[placeholder^="Cerca"]'),
      await rectOf(s.p, '[aria-label="Nuova nota"]'),
      (await rectOf(s.p, '[aria-label="Impostazioni"]')) || (await rectOf(s.p, 'button:has-text("Impostazioni")')),
    ];
    await save(s, 'home', null, null, pins);
  },
  async quaderno(s) {
    await home(s); await s.p.locator('[aria-label="Nuova nota"]').first().click(); await wait(s.p, 700);
    const item = await rectOf(s.p, 'button:has-text("Nota rapida")');
    const menu = union([item, await rectOf(s.p, 'button:has-text("Altro foglio o modello")'), await rectOf(s.p, '[aria-label="Nuova nota"]')]);
    await save(s, 'quaderno', menu, item);
  },
  async importa(s) {
    await home(s); await s.p.locator('[aria-label="Nuova nota"]').first().click(); await wait(s.p, 700);
    const item = union([await rectOf(s.p, 'button:has-text("Scansiona fogli")'), await rectOf(s.p, 'button:has-text("Importa file")')]);
    const menu = union([await rectOf(s.p, 'button:has-text("Nota rapida")'), await rectOf(s.p, '[aria-label="Nuova nota"]'), item]);
    await save(s, 'importa', menu, item);
  },
  async nota(s) {
    await openDemo(s);
    const pins = [
      union([await rectOf(s.p, 'button.tb[title^="Annulla"]'), await rectOf(s.p, 'button.tb[title^="Ripeti"]')]),
      await rectOf(s.p, '.pencase .pen-btn'),
      await rectOf(s.p, 'button.tb[title^="Gomma"]'),
      await rectOf(s.p, 'button.tb[title^="Inserisci"]'),
      await rectOf(s.p, 'button.tb[title^="Registra"]'),
      await rectOf(s.p, '.ink-topbar .tb.zoom'),
      await rectOf(s.p, '.ink-topbar [aria-label="Altro"]'),
      await rectOf(s.p, '[aria-label="Altre azioni"]'),
    ];
    await save(s, 'nota', null, null, pins);
  },
  async portapenne(s) {
    await openDemo(s);
    const pen = s.p.locator('.pencase .pen-btn.art').nth(1);
    await pen.click(); await wait(s.p, 300); await pen.click(); await wait(s.p, 800);
    const pop = await rectOf(s.p, POP);
    const pc = await rectOf(s.p, '.pencase');
    await save(s, 'portapenne', union([pc, pop]), pc);
  },
  async gomma(s) {
    await openDemo(s);
    const b = tb(s, 'Gomma'); await b.click(); await wait(s.p, 300); await b.click(); await wait(s.p, 800);
    const pop = await rectOf(s.p, POP);
    const r = await b.boundingBox();
    await save(s, 'gomma', pop || r, null);
  },
  async lazo(s) {
    await openDemo(s);
    await tb(s, 'Lazo').click(); await wait(s.p, 300);
    const c = await pagePoint(s, 175, 105), rx = 150 * c.k, ry = 75 * c.k;
    await s.p.mouse.move(c.x + rx, c.y); await s.p.mouse.down();
    for (let i = 1; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; await s.p.mouse.move(c.x + rx * Math.cos(a), c.y + ry * Math.sin(a), { steps: 2 }); }
    await s.p.mouse.up(); await wait(s.p, 900);
    const menu = await rectOf(s.p, '.sel-menu, .selection-menu, .sel-bar');
    await save(s, 'lazo', union([menu, { x: c.x - rx, y: c.y - ry, width: rx * 2, height: ry * 2 }]), menu);
    s.lasso = { c, rx, ry };
  },
  async studia(s) {
    if (!s.lasso) await SCENES.lazo(s);
    const cap = s.p.locator('.sel-menu button[title^="Studia"], .sel-menu button[aria-label^="Studia"], button:has-text("Studia")').first();
    await cap.click().catch(() => {}); await wait(s.p, 700);
    const menu = await rectOf(s.p, '.sel-menu, .selection-menu, .sel-bar');
    const sub = await rectOf(s.p, '.sel-sub, .sel-group, .popover');
    await save(s, 'studia', union([menu, sub, { x: s.lasso.c.x - s.lasso.rx, y: s.lasso.c.y - s.lasso.ry, width: s.lasso.rx * 2, height: 10 }]), sub || menu);
    s.lasso = null; await s.p.keyboard.press('Escape').catch(() => {});
  },
  async forme(s) {
    await openDemo(s); const b = tb(s, 'Forme'); await b.click(); await wait(s.p, 300); await b.click(); await wait(s.p, 800);
    const pop = await rectOf(s.p, POP); const r = await b.boundingBox();
    await save(s, 'forme', pop || r, null);
  },
  async inserisci(s) {
    await openDemo(s); const b = tb(s, 'Inserisci'); await b.click(); await wait(s.p, 800);
    const pop = await rectOf(s.p, POP); const r = await b.boundingBox();
    await save(s, 'inserisci', pop || r, null);
  },
  async pagine(s) {
    await openDemo(s); await tb(s, 'Altro').click(); await wait(s.p, 600);
    await tile(s, 'Pagine (barra laterale)').click(); await wait(s.p, 1200);
    const side = await rectOf(s.p, '.page-nav, .pages-side, .thumbs');
    await save(s, 'pagine', side ? union([side, { ...side, width: side.width + 220 }]) : null, side);
  },
  async calcoli(s) { await openDemo(s); await focusPage(s, 290); await save(s, 'calcoli', await pageRect(s, 50, 200, 420, 180), await pageRect(s, 300, 215, 120, 60)); },
  async grafici(s) { await openDemo(s); await focusPage(s, 500); await save(s, 'grafici', await pageRect(s, 400, 370, 360, 270), await pageRect(s, 420, 380, 320, 240)); },
  async tabelle(s) { await openDemo(s); await focusPage(s, 600); await save(s, 'tabelle', await pageRect(s, 50, 500, 330, 190), await pageRect(s, 70, 520, 280, 150)); },
  async flashcard(s) { await openDemo(s); await focusPage(s, 440); await save(s, 'flashcard', await pageRect(s, 50, 395, 360, 100), await pageRect(s, 240, 410, 150, 70)); },
  async risolvi(s) {
    await openDemo(s); await tb(s, 'Altro').click(); await wait(s.p, 600);
    await tile(s, 'Calcolatrice').click(); await wait(s.p, 1500);
    const panel = await rectOf(s.p, '.math-panel, .mp, [role="dialog"]');
    const field = s.p.locator('.math-panel input, .math-panel textarea, .mp input').first();
    await field.fill('3/6 + 1/4').catch(() => {}); await s.p.locator('button:has-text("Calcola")').last().click().catch(() => {}); await wait(s.p, 2000);
    await save(s, 'risolvi', top(panel, s.dev === 'phone' ? 520 : 560), null);
  },
  async registra(s) {
    await openDemo(s); await tb(s, 'Registra').click(); await wait(s.p, 2500);
    const bar = await rectOf(s.p, '.rec-bar, .recbar, .rec-panel');
    const segna = await rectOf(s.p, 'button:has-text("Segna")');
    await save(s, 'registra', union([bar, segna, await rectOf(s.p, 'button.tb >> nth=0')]), segna || bar);
    await s.p.locator('button:has-text("Ferma"), [aria-label^="Ferma"]').first().click().catch(() => {}); await wait(s.p, 800);
  },
  // trascrizione: on the web the transcription models are not there, so the guide draws that page by hand.
  async orario(s) { await settings(s, 'orario'); await save(s, 'orario', null, null); },
  async dati(s) { await settings(s, 'dati'); await save(s, 'dati', null, null); },
  async funzioni(s) { await settings(s, 'funzioni'); await save(s, 'funzioni', null, await rectOf(s.p, 'input.switch')); },
  async chiedi(s) {
    await home(s); const q = s.p.locator('input[placeholder^="Cerca"]').first(); await q.click(); await q.fill('Che cos’è la mitosi?'); await wait(s.p, 1500);
    await s.p.locator('button.ask-ai').click(); await wait(s.p, 1200);
    await s.p.getByRole('button', { name: 'Chiedi', exact: true }).last().click().catch((e) => console.log('  ', e.message.split('\n')[0])); await wait(s.p, 5000);
    const panel = await rectOf(s.p, '.assist, .assist-panel, [role="dialog"]');
    await save(s, 'chiedi', panel, await s.p.getByText('[1] Mitosi e meiosi').first().boundingBox().catch(() => null));
  },
  async ricerca(s) {
    await home(s); const q = s.p.locator('input[placeholder^="Cerca"]').first(); await q.click(); await q.fill('cellula'); await wait(s.p, 1800);
    await save(s, 'ricerca', top(union([await q.boundingBox(), await rectOf(s.p, '.note-list, .notes, main')]), 440), await q.boundingBox());
  },
  async quiz(s) {
    await home(s); await s.p.locator('[aria-label="Nuova nota"]').first().click(); await wait(s.p, 600);
    await s.p.locator('button:has-text("Flashcard")').first().click(); await wait(s.p, 2000);
    const quiz = await rectOf(s.p, 'button:has-text("Quiz")');
    await save(s, 'quiz', top(await rectOf(s.p, 'main, .editor, .note-view'), 520), quiz);
  },
  async mappa(s) {
    await openDemo(s); await s.p.locator('.mind-node').first().scrollIntoViewIfNeeded(); await wait(s.p, 800);
    await save(s, 'mappa', await rectOf(s.p, '.mind, .mind-map, .block:has(.mind-node)'), await rectOf(s.p, '.mind-node'));
  },
  async schede(s) {
    if (s.dev === 'phone') return;
    await openDemo(s); await s.p.evaluate(() => dispatchEvent(new CustomEvent('open-link', { detail: { note: 't1' } }))); await wait(s.p, 1500);
    const tabs = await rectOf(s.p, '.tab-title >> nth=1');
    await save(s, 'schede', { x: 0, y: 0, width: 1280, height: 330 }, union([await rectOf(s.p, '.tab-title >> nth=0'), tabs]));
  },
};

(async () => {
  const devs = process.argv[2] && DEVICES[process.argv[2]] ? [process.argv[2]] : Object.keys(DEVICES);
  const only = process.argv.slice(devs.length === 1 && process.argv[2] ? 3 : 2);
  for (const dev of devs) {
    const s = await setup(dev);
    for (const [id, fn] of Object.entries(SCENES)) {
      if (only.length && !only.includes(id)) continue;
      if (dev === 'phone' && PAGE_ONLY.includes(id)) { fs.rmSync(path.join(OUT, dev, id + '.jpg'), { force: true }); if (info.phone) delete info.phone[id]; continue; }
      try { await fn(s); } catch (e) { console.log('  FAIL ' + dev + '/' + id + ': ' + e.message.split('\n')[0]); }
      await s.p.keyboard.press('Escape').catch(() => {});
    }
    await s.browser.close();
  }
  fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(info, null, 1));
})();
