// Build di prova su localhost:4199. Uso: NEWS=1.9.07 node lazo-incolla-dito-1.9.08.cjs
// Telefono con il dito: Incolla → tocco col dito sul punto incolla lì; un dito che scorre la pagina non incolla.
const { open, ok } = require('./base.cjs');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 412, height: 860 }, touch: true });
  const id = await page.evaluate(() => new Promise((res) => {
    const line = (x, y, w) => { const a = []; for (let i = 0; i <= 30; i++) a.push(x + (w * i) / 30, y + Math.sin(i / 3) * 6, 0.5); return { tool: 'pen', color: '#1e88e5', size: 2, pressure: false, pts: a }; };
    const now = Date.now();
    const n = { id: crypto.randomUUID(), title: 'Telefono', blocks: [{ id: crypto.randomUUID(), type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: [{ id: 'q1', strokes: [line(100, 150, 250)] }, { id: 'q2', strokes: [] }] }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(n); tx.oncomplete = () => { q.result.close(); res(n.id); }; };
  }));
  await page.reload(); await page.waitForTimeout(1500);
  const strokesOf = () => page.evaluate((id) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').get(id); r.onsuccess = () => { res(r.result.blocks[0].pages.map((p) => p.strokes.length)); q.result.close(); }; }; }), id);
  await page.getByText('Telefono').first().tap(); await page.waitForTimeout(2500);
  // Copia dal codice (il lazo col dito dipende dalle impostazioni della penna): come dopo «Copia».
  // The app has no global for the clipboard: copy through the lasso of the first page with the mouse-like pen.
  const b = await page.locator('.ink-sheet[data-page="q1"]').boundingBox();
  await page.locator('button.tb[aria-label^="Lazo"]').first().tap().catch(() => {}); await page.waitForTimeout(200);
  const k = b.width / 800, c = [];
  for (let i = 0; i <= 30; i++) { const t = (i / 30) * Math.PI * 2; c.push([b.x + (225 + 170 * Math.cos(t)) * k, b.y + (150 + 60 * Math.sin(t)) * k]); }
  await page.mouse.move(c[0][0], c[0][1]); await page.mouse.down(); for (const p of c.slice(1)) await page.mouse.move(p[0], p[1], { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(500);
  ok(await page.locator('.sel-box').count() === 1, 'selezione sul telefono');
  await page.getByRole('button', { name: 'Copia', exact: true }).first().tap(); await page.waitForTimeout(300);
  await page.touchscreen.tap(5, 300); await page.waitForTimeout(300);
  const pb = await page.locator('.paste-bar').boundingBox();
  ok(!!pb && pb.y + pb.height < 860 && pb.x >= 0 && pb.x + pb.width <= 412, 'tasto Incolla intero sullo schermo del telefono');
  await page.screenshot({ path: '/tmp/telefono-incolla.png' });
  await page.locator('.paste-bar .paste-go').tap(); await page.waitForTimeout(200);
  // Un dito che scorre: nessuna copia.
  const cdp = await page.context().newCDPSession(page);
  const x = b.x + b.width / 2, y = 500;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 15 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(800);
  ok((await strokesOf()).join() === '1,0' && await page.locator('.paste-bar.armed').count() === 1, 'scorrere col dito non incolla e Incolla resta pronto');
  // Dopo lo scorrimento la pagina può essere salita (1.9.08: ora lo scorrimento riesce sempre): il tocco va dentro la pagina, non a un'altezza fissa.
  const ty = await page.evaluate(() => { const r = document.querySelector('.ink-sheet[data-page]').getBoundingClientRect(); return Math.round(Math.min(r.bottom - 40, Math.max(r.top + 40, 450))); });
  await page.touchscreen.tap(x, ty); await page.waitForTimeout(1500);
  const s = await strokesOf();
  ok(s[0] + s[1] === 2, 'un tocco col dito incolla (' + s.join(',') + ')');
  ok(await page.locator('.paste-bar').count() === 0, 'poi il tasto sparisce');
  ok(!errors.length, 'nessun errore' + (errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''));
  await browser.close();
})();
