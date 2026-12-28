// 1.9.05, Ia dopo la 1.9.04: pagina dello zoom decentrata e poco chiara, portapenne che si muove in modo strano
// (soprattutto in alto), «Cerca nella pagina» non trovato da Cerca strumento, riquadro della parola trovata.
// Build: npx vite build --mode test --outDir /tmp/b && npx vite preview --outDir /tmp/b --port 4199
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
process.env.NEWS = process.env.NEWS || '1.9.04';

async function openInk(W, H) {
  const o = await open({ viewport: { width: W, height: H }, touch: true });
  await seed(o.page, { text: 0, ink: 1, pages: 2, spp: 5, pts: 30 });
  await o.page.reload(); await o.page.waitForTimeout(1200);
  await o.page.locator('article.card').first().click(); await o.page.waitForTimeout(1500);
  return o;
}
const rect = (page, s) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height, cls: e.className }; }, s);

async function zoom() {
  for (const [name, W, H] of [['tablet', 1280, 800], ['telefono', 390, 844]]) {
    const { browser, page, errors } = await openInk(W, H);
    await page.locator('.ink-topbar .tb.zoom').click(); await page.waitForTimeout(500);
    const p = await rect(page, '.zoom-panel'), m = await rect(page, '.zoom-main'), num = await rect(page, '.zoom-num');
    const minus = await rect(page, '.zoom-main [aria-label="Riduci zoom"]'), plus = await rect(page, '.zoom-main [aria-label="Aumenta zoom"]');
    const mid = (p.l + p.r) / 2;
    ok(Math.abs((num.l + num.r) / 2 - mid) < 3, name + ': la percentuale è al centro del pannello');
    ok(Math.abs((mid - minus.r) - (plus.l - mid)) < 3, name + ': − e + alla stessa distanza dal centro');
    ok(Math.abs(m.l - p.l) < 1 && Math.abs(m.r - p.r) < 1, name + ': il riquadro di − e + è largo come il pannello');
    const fit = await page.locator('.zoom-fit button').allInnerTexts();
    ok(fit.join('|') === '100%|Larghezza|Pagina intera', name + ': 100%, Larghezza, Pagina intera in una riga ' + fit.join('|'));
    const fitH = await page.evaluate(() => [...document.querySelectorAll('.zoom-fit button')].map((b) => b.getBoundingClientRect().height));
    ok(Math.max(...fitH) < 50, name + ': nessuna scritta va a capo nella riga ' + fitH);
    const favs = await page.evaluate(() => [...document.querySelectorAll('.zoom-favs .chip')].map((b) => Math.round(b.getBoundingClientRect().top)));
    ok(new Set(favs).size === (name === 'telefono' ? 2 : 1), name + ': i preferiti stanno in una riga (sul telefono 3 + 3)');
    ok(!(await page.locator('.how-to[open]').count()), name + ': «Come si usa» chiuso');
    await page.locator('.zoom-num input').fill('1600'); await page.waitForTimeout(300);
    ok(await plus_disabled(page), name + ': + spento al 1600%');
    await page.locator('.zoom-favs .chip', { hasText: '100%' }).click(); await page.waitForTimeout(300);
    ok((await page.locator('.zoom-num input').inputValue()) === '100', name + ': preferito 100% applicato');
    await page.locator('.zoom-head .text-btn').click();
    await page.locator('.zoom-add input').fill('300'); await page.locator('.zoom-add .chip').click(); await page.waitForTimeout(200);
    const after = await page.locator('.zoom-favs .chip').allInnerTexts();
    ok(after[after.length - 1].trim() === '300%', name + ': preferito aggiunto in ordine ' + after.join(','));
    await page.screenshot({ path: `/tmp/zoom-${name}.png` });
    ok(!errors.length, name + ': nessun errore ' + errors.join('|'));
    await browser.close();
  }
}
const plus_disabled = (page) => page.locator('.zoom-main [aria-label="Aumenta zoom"]').isDisabled();

async function toolSearch() {
  const { browser, page, errors } = await openInk(1280, 800);
  for (const q of ['cerca', 'cerca nella pagina', 'trova parola', 'ctrl f']) {
    await page.locator('.tb-search input').fill(q); await page.waitForTimeout(250);
    const first = await page.locator('.tb-search-res .res-row').first().innerText().catch(() => '');
    ok(/Cerca nella nota/.test(first), `Cerca strumento «${q}»: primo risultato «Cerca nella nota»`);
  }
  await page.locator('.tb-search input').fill('gomma'); await page.waitForTimeout(250);
  ok(/Gomma/.test(await page.locator('.tb-search-res .res-row').first().innerText()), 'Cerca strumento «gomma»: la gomma');
  await page.locator('.tb-search input').fill('cerca nella pagina'); await page.waitForTimeout(250);
  await page.locator('.tb-search input').press('Enter'); await page.waitForTimeout(400);
  ok(await page.locator('.find-input').isVisible(), 'Invio apre «Cerca nella nota»');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // The tool search closes an open panel (before, the results opened over the zoom panel).
  await page.locator('.ink-topbar .tb.zoom').click(); await page.waitForTimeout(300);
  await page.locator('.tb-search input').focus(); await page.waitForTimeout(300);
  ok(!(await page.locator('.zoom-panel').count()), 'Cerca strumento chiude il pannello aperto');
  ok(!errors.length, 'nessun errore ' + errors.join('|'));
  await browser.close();
}

async function penCase() {
  const drag = async (page, path) => {
    const g = await page.locator('.pencase .grip').boundingBox();
    let x = g.x + g.width / 2, y = g.y + g.height / 2; const seen = [];
    await page.mouse.move(x, y); await page.mouse.down();
    for (const [tx, ty] of path) { for (let i = 1; i <= 15; i++) { await page.mouse.move(x + (tx - x) * i / 15, y + (ty - y) * i / 15); await page.waitForTimeout(16); seen.push(await rect(page, '.pencase')); } x = tx; y = ty; }
    await page.mouse.up(); await page.waitForTimeout(500);
    return seen;
  };
  {
    const { browser, page, errors } = await openInk(390, 844);
    const seen = await drag(page, [[200, 60], [120, 300]]);
    ok(seen.every((r) => !/vertical/.test(r.cls)), 'telefono: spostato in su e di lato resta sdraiato (prima si metteva in piedi subito)');
    const bar = await rect(page, '.ink-topbar');
    ok(seen.every((r) => r.t >= bar.b - 1 || /vertical/.test(r.cls)), 'telefono: mai sopra la barra');
    await drag(page, [[4, 400]]);
    ok(/vertical/.test((await rect(page, '.pencase')).cls), 'telefono: portato al bordo sinistro si mette in piedi');
    ok(!errors.length, 'telefono: nessun errore ' + errors.join('|'));
    await browser.close();
  }
  {
    const { browser, page, errors } = await openInk(1280, 800);
    // 1.9.06: the case stands up when it reaches the edge itself; along the bar it stays short of the right edge.
    const seen = await drag(page, [[640, 40], [200, 30], [700, 30]]);
    const bar = await rect(page, '.ink-topbar'), end = await rect(page, '.pencase');
    ok(seen.every((r) => Math.abs(r.t - (bar.b + 4)) < 2 || r.t > bar.b + 4), 'tablet: in alto scorre sotto la barra, senza salti');
    ok(/tips-up/.test(end.cls) && !/vertical/.test(end.cls), 'tablet: lasciato in alto resta com’è (non si capovolge) ' + end.cls);
    const ys = seen.slice(15).map((r) => Math.round(r.t));
    ok(Math.max(...ys) - Math.min(...ys) <= 1, 'tablet: lungo la barra resta alla stessa altezza ' + [...new Set(ys)]);
    await drag(page, [[1279, 400]]);
    ok(/vertical/.test((await rect(page, '.pencase')).cls), 'tablet: spinto al bordo destro si mette in piedi');
    await drag(page, [[640, 400]]);
    ok(!/vertical/.test((await rect(page, '.pencase')).cls), 'tablet: riportato al centro torna sdraiato');
    // A case left upside down by 1.9.04 is put right at the next drop.
    await page.evaluate(() => { const f = JSON.parse(localStorage.getItem('penCaseFloat') || '{}'); localStorage.setItem('penCaseFloat', JSON.stringify({ ...f, x: 400, y: 150, vertical: false, collapsed: false, tips: 'down' })); });
    await page.reload(); await page.waitForTimeout(1500);
    if (await page.locator('.pencase.tips-down').count()) { await drag(page, [[500, 200]]); ok(/tips-up/.test((await rect(page, '.pencase')).cls), 'tablet: un portapenne capovolto torna dritto'); }
    ok(!errors.length, 'tablet: nessun errore ' + errors.join('|'));
    await browser.close();
  }
}

async function findBox() {
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 800 }, touch: true });
  const meta = await page.evaluate(() => new Promise((res) => {
    const strokes = [], words = {};
    const line = (y, ws) => { let x = 60; for (const w of ws) { const x0 = x; for (const ch of w) { const a = []; const tall = 'dlbhtk'.includes(ch); for (let t = 0; t <= 8; t++) a.push(x + t, y + Math.sin(t) * 4 - (tall && t < 3 ? 8 : 0), 0.5); strokes.push({ tool: 'pen', color: 'ink', size: 1.2, pressure: true, pts: a }); x += 11; } (words[w] = words[w] || []).push([x0, x - 3, y]); x += 18; } };
    line(100, ['ciao', 'mondo', 'ciao']);
    // A drawing between the lines: read as nothing, so page.hw has one line less than the page.
    { const a = []; for (let t = 0; t <= 200; t += 4) a.push(60 + t, 200 + Math.sin(t / 10) * 20, 0.5); strokes.push({ tool: 'pen', color: 'ink', size: 1.2, pressure: true, pts: a }); }
    line(300, ['seconda', 'riga', 'mondo']);
    const note = { id: 'n1', title: 'Cerca', blocks: [{ id: 'b1', type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: [{ id: 'p1', strokes }] }], tags: [], color: 'none', pinned: false, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(note); tx.oncomplete = () => { q.result.close(); res(words); }; };
  }));
  await page.reload(); await page.waitForTimeout(1200);
  await page.evaluate(() => { globalThis.__plan = { 13: 'ciao mondo ciao', 1: '', 16: 'seconda riga mondo' }; });
  await page.getByText('Cerca').first().click(); await page.waitForTimeout(5000);
  const cur = () => page.evaluate(() => { const m = document.querySelector('.find-mark'); const s = document.querySelector('.ink-sheet'); if (!m) return null; const r = m.getBoundingClientRect(), sr = s.getBoundingClientRect(); const k = sr.width / 800; return { x0: Math.round((r.left - sr.left) / k), x1: Math.round((r.right - sr.left) / k), y0: Math.round((r.top - sr.top) / k), y1: Math.round((r.bottom - sr.top) / k), sheetTop: Math.round(sr.top), count: document.querySelector('.find-count').innerText }; });
  const near = (b, e) => b && Math.abs(b.x0 - e[0]) < 5 && Math.abs(b.x1 - e[1]) < 5 && b.y0 > e[2] - 14 && b.y1 < e[2] + 14;
  await page.keyboard.press('Control+f'); await page.waitForTimeout(300);
  await page.locator('.find-input').fill('mondo'); await page.waitForTimeout(1200);
  let b = await cur(); ok(near(b, meta.mondo[0]), 'mondo 1: riquadro sulla parola anche con un disegno tra le righe ' + JSON.stringify(b));
  await page.locator('.find-input').press('ArrowDown'); await page.waitForTimeout(400);
  const b2 = await cur(); ok(near(b2, meta.mondo[1]), 'tasto freccia giù: mondo 2');
  ok(b2.sheetTop === b.sheetTop, 'la pagina non salta se la parola è già in vista');
  await page.locator('.find-input').press('ArrowUp'); await page.waitForTimeout(400);
  ok(near(await cur(), meta.mondo[0]), 'tasto freccia su: di nuovo mondo 1');
  await page.getByRole('button', { name: 'Successivo' }).click(); await page.waitForTimeout(400);
  b = await cur(); ok(near(b, meta.mondo[1]) && b.count === '2 / 2', 'pulsante Successivo: mondo 2');
  await page.getByRole('button', { name: 'Successivo' }).click(); await page.waitForTimeout(400);
  b = await cur(); ok(near(b, meta.mondo[0]) && b.count === '1 / 2', 'dopo l’ultimo ricomincia dal primo');
  await page.locator('.find-input').fill('ciao'); await page.waitForTimeout(1200);
  ok(near(await cur(), meta.ciao[0]), 'ciao 1');
  await page.locator('.find-input').press('Enter'); await page.waitForTimeout(400);
  ok(near(await cur(), meta.ciao[1]), 'ciao 2, sulla stessa riga');
  await page.locator('.find-input').fill('rig'); await page.waitForTimeout(1200);
  b = await cur(); const r = meta.riga[0]; ok(b && b.x0 >= r[0] - 5 && b.x1 < r[1] - 3, 'parte di parola: solo «rig»');
  ok(!errors.length, 'nessun errore ' + errors.join(' | '));
  await browser.close();
}

(async () => { await zoom(); await toolSearch(); await penCase(); await findBox(); })();
