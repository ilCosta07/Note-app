// Build di prova servita su localhost:4199 (vite preview).
// Prove delle immagini: inserimento, tocco per selezionare, spostamento, annulla/ripeti, scrittura e gomma sopra,
// colore dal lazo e ritorno, ridimensiona, elimina, salvataggio e riapertura. Uso: node img.cjs [pc|tablet]
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
const MODE = process.argv[2] || 'pc';
(async () => {
  const touch = MODE === 'tablet';
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 800 }, touch, ls: { newsOn: '0' } });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 3, pts: 20 });
  if (touch) await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('penCases')); s.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(1500);
  await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
  const cdp = await page.context().newCDPSession(page);
  let px = 0, py = 0, pb = 0;
  const pen = { move: async (x, y, o = {}) => { const n = o.steps || 1; const x0 = px, y0 = py; for (let i = 1; i <= n; i++) { px = x0 + (x - x0) * i / n; py = y0 + (y - y0) * i / n; await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py, pointerType: 'pen', button: pb ? 'left' : 'none', buttons: pb, force: 0.5 }); } },
    down: async () => { pb = 1; await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, pointerType: 'pen', button: 'left', buttons: 1, clickCount: 1, force: 0.5 }); },
    up: async () => { pb = 0; await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, pointerType: 'pen', button: 'left', buttons: 0, clickCount: 1 }); },
    click: async (x, y) => { await pen.move(x, y); await pen.down(); await page.waitForTimeout(30); await pen.up(); } };
  const M = touch ? pen : page.mouse;
  const db = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { const p = r.result[0].blocks[0].pages[0]; res({ strokes: p.strokes, items: p.items ?? [] }); q.result.close(); }; }; }));
  const save = () => page.waitForTimeout(1600);
  const img = () => page.locator('.page-items img.item').first();
  const box = () => img().boundingBox();
  const tap = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await M.click(x, y); await page.waitForTimeout(500); };
  const drag = async (x, y, dx, dy) => { await M.move(x, y); await M.down(); for (let i = 1; i <= 15; i++) { await M.move(x + dx * i / 15, y + dy * i / 15); await page.waitForTimeout(16); } await M.up(); await page.waitForTimeout(600); };
  const closeSel = async () => { if (await page.locator('.sel-bar').count()) { await page.locator('.sel-bar button[aria-label="Fine selezione"]').click(); await page.waitForTimeout(400); } };
  const btn = (n) => page.getByRole('button', { name: n, exact: true }).first();

  await btn('Inserisci').click(); await page.waitForTimeout(400);
  await page.locator('input[type=file]').first().setInputFiles(require('path').join(__dirname, 'immagine-prova.png')); await page.waitForTimeout(1500);
  await save();
  let d = await db();
  ok(d.items.length === 1 && d.items[0].type === 'image', 'immagine inserita e salvata');
  ok(await page.locator('.sel-box').count() === 1, 'appena inserita è selezionata');
  await closeSel();
  let b0 = await box(); const cx = b0.x + b0.width / 2, cy = b0.y + b0.height / 2;

  // Tocco col lazo
  await btn('Lazo (seleziona)').click(); await page.waitForTimeout(300);
  await M.click(cx, cy); await page.waitForTimeout(500);
  ok(await page.locator('.sel-box').count() === 1, 'un tocco col lazo seleziona l’immagine');
  await drag(cx, cy, -150, 60); await save();
  let b1 = await box(); d = await db();
  ok(Math.abs(b1.x - (b0.x - 150)) < 3 && Math.abs(b1.y - (b0.y + 60)) < 3, 'trascinata si sposta (' + Math.round(b1.x - b0.x) + ',' + Math.round(b1.y - b0.y) + ')');
  ok(Math.abs(d.items[0].x - 0) > 1 || Math.abs(d.items[0].y) > 1, 'nuova posizione salvata');
  await closeSel();
  await btn('Annulla').click(); await page.waitForTimeout(600);
  let b2 = await box();
  ok(Math.abs(b2.x - b0.x) < 3 && Math.abs(b2.y - b0.y) < 3, 'Annulla la riporta al suo posto');
  await btn('Ripeti').click(); await page.waitForTimeout(600);
  b2 = await box();
  ok(Math.abs(b2.x - b1.x) < 3, 'Ripeti la rimette spostata');

  // Tocco col dito (tablet) o col lazo di nuovo
  b0 = await box(); const c2 = [b0.x + b0.width / 2, b0.y + b0.height / 2];
  if (touch) {
    await btn('Penna a sfera').click(); await page.waitForTimeout(300);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.touchscreen.tap(...c2); await page.waitForTimeout(600);
    ok(await page.locator('.sel-box').count() === 1, 'un tocco col dito seleziona l’immagine');
    await closeSel();
  }

  // Scrivere sopra con l'evidenziatore e poi toglierlo con la gomma
  await btn('Evidenziatore').click(); await page.waitForTimeout(300);
  const before = (await db()).strokes.length;
  await M.move(b0.x + 20, c2[1]); await M.down(); for (let x = b0.x + 20; x < b0.x + b0.width - 20; x += 8) await M.move(x, c2[1]); await M.up(); await save();
  ok((await db()).strokes.length === before + 1, 'colore (evidenziatore) sopra l’immagine salvato');
  await btn('Gomma').click(); await page.waitForTimeout(300);
  for (let x = b0.x + 20; x < b0.x + b0.width - 20; x += 12) { await M.move(x, c2[1] - 14); await M.down(); await M.move(x, c2[1] + 14, { steps: 4 }); await M.up(); }
  await save();
  const hl = (await db()).strokes.filter((s) => s.tool === 'highlighter').length;
  ok(hl === 0, 'la gomma toglie il colore sopra l’immagine (rimasti ' + hl + ')');
  await btn('Annulla').click(); await page.waitForTimeout(400);

  // Penna sopra, poi lazo intorno e cambio colore; poi Annulla
  await btn('Penna a sfera').click(); await page.waitForTimeout(300);
  await M.move(b0.x + 40, b0.y + 40); await M.down(); for (let i = 0; i < 20; i++) await M.move(b0.x + 40 + i * 8, b0.y + 40 + (i % 2) * 10); await M.up(); await save();
  await btn('Lazo (seleziona)').click(); await page.waitForTimeout(300);
  const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.3; pts.push([c2[0] + (b0.width / 2 + 40) * Math.cos(a), c2[1] + (b0.height / 2 + 40) * Math.sin(a)]); }
  await M.move(...pts[0]); await M.down(); for (const p of pts) await M.move(...p, { steps: 2 }); await M.up(); await page.waitForTimeout(600);
  ok(await page.locator('.sel-box').count() === 1, 'lazo intorno a immagine e scritte');
    const colorsBefore = (await db()).strokes.map((s) => s.color).join(',');
  await page.locator('.sel-bar button[aria-label="Colore, penna e spessore"]').click(); await page.waitForTimeout(300);
  const sw = page.locator('.sel-pen button, .sel-pen .swatch').nth(2); await sw.click(); await page.waitForTimeout(300); await save();
  const colorsAfter = (await db()).strokes.map((s) => s.color).join(',');
  ok(colorsAfter !== colorsBefore, 'colore cambiato dal lazo');
  ok((await db()).items.length === 1, 'l’immagine resta dopo il cambio colore');
  await closeSel();
  await btn('Annulla').click(); await page.waitForTimeout(600); await save();
  ok((await db()).strokes.map((s) => s.color).join(',') === colorsBefore, 'Annulla toglie il colore cambiato');

  // Ridimensiona e elimina
  await M.click(c2[0], c2[1]); await page.waitForTimeout(500);
  const hnd = await page.locator('.sel-handle.scale').boundingBox();
  const w0 = (await box()).width;
  await drag(hnd.x + hnd.width / 2, hnd.y + hnd.height / 2, 80, 50); await save();
  ok((await box()).width > w0 + 20, 'si ingrandisce dalla maniglia');
  await page.locator('.sel-bar button[aria-label="Elimina"]').click(); await page.waitForTimeout(500); await save();
  ok((await db()).items.length === 0, 'eliminata');
  await btn('Annulla').click(); await page.waitForTimeout(600); await save();
  ok((await db()).items.length === 1, 'Annulla la fa tornare');

  // Riapertura
  const pos = (await db()).items[0];
  await page.reload(); await page.waitForTimeout(1500);
  if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
  ok(await page.locator('.page-items img.item').count() === 1, 'dopo la riapertura l’immagine c’è');
  const p2 = (await db()).items[0];
  ok(p2.x === pos.x && p2.y === pos.y && p2.w === pos.w, 'stessa posizione e misura');
  const loaded = await img().evaluate((e) => e.complete && e.naturalWidth > 0);
  ok(loaded, 'immagine caricata (non vuota)');
    ok(!errors.length, 'nessun errore' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})();
