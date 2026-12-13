// Build di prova servita su localhost:4199 (vite preview).
// Prove 1.9.06 delle forme: riempimento (Piena, Leggera, Vuota, Senza contorno) che si toglie, maniglie, rotazione,
// spostamento, Quadrato/Libero, Specchia, lati, Annulla/Ripeti, riapertura. Uso: node forme-1.9.06.cjs
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 900 }, ls: { newsOn: '0' } });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 0, pts: 20 });
  const reopen = async () => { await page.reload(); await page.waitForTimeout(1500); if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click(); await page.waitForTimeout(2000); };
  await reopen();
  const b = await page.locator('.ink-sheet').first().boundingBox(); const k = b.width / 800; const P = (x, y) => [b.x + x * k, b.y + y * k];
  const last = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { const p = r.result[0].blocks[0].pages[0]; q.result.close(); res(p.strokes[p.strokes.length - 1] ?? null); }; }; }));
  const px = async (x, y) => { const buf = await page.screenshot({ clip: { x: P(x, y)[0], y: P(x, y)[1], width: 1, height: 1 } }); return page.evaluate(async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, 1, 1).data[0]; }, buf.toString('base64')); };
  const wait = () => page.waitForTimeout(1300);
  const btn = (t) => page.locator('.shape-tools button', { hasText: t }).first();
  const drag = async (from, to, n = 12) => { await page.mouse.move(...from); await page.mouse.down(); for (let i = 1; i <= n; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / n, from[1] + (to[1] - from[1]) * i / n); await page.mouse.up(); await wait(); };
  // Un rettangolo a mano, tenuto fermo: diventa una forma con le maniglie.
  const sq = [[200, 200], [400, 200], [400, 350], [200, 350], [200, 200]]; const pts = []; for (let i = 0; i < 4; i++) for (let t = 0; t < 15; t++) pts.push([sq[i][0] + (sq[i + 1][0] - sq[i][0]) * t / 15, sq[i][1] + (sq[i + 1][1] - sq[i][1]) * t / 15]); pts.push(sq[4]);
  await page.mouse.move(...P(...pts[0])); await page.mouse.down(); for (const p of pts) await page.mouse.move(...P(...p)); await page.waitForTimeout(1000); await page.mouse.up(); await wait();
  let s = await last();
  ok(s?.shape?.kind === 'polygon' && (await page.locator('.shape-edit').count()) === 1, 'rettangolo riconosciuto, maniglie aperte');
  const white = await px(300, 275);
  await btn('Piena').click(); await wait(); s = await last();
  ok(s.fill === 'solid' && (await px(300, 275)) < 100, 'Piena: riempita (salvata e disegnata)');
  await btn('Vuota').click(); await wait(); s = await last();
  ok(!('fill' in s) && (await px(300, 275)) === white, 'Vuota: il riempimento si toglie (era il problema)');
  await btn('Leggera').click(); await wait(); s = await last();
  ok(s.fill === true && (await px(300, 275)) < white, 'Leggera: riempimento chiaro');
  await btn('Senza contorno').click(); await wait(); s = await last();
  ok(s.outline === false, 'Senza contorno');
  await btn('Vuota').click(); await wait(); s = await last();
  ok(!('fill' in s) && !('outline' in s) && (await px(300, 275)) === white, 'Vuota dopo Senza contorno: tornano contorno e nessun riempimento');
  // Annulla e Ripeti del riempimento
  await btn('Piena').click(); await wait();
  await page.getByRole('button', { name: 'Annulla', exact: true }).first().click(); await wait(); s = await last();
  ok(!('fill' in s) && (await px(300, 275)) === white, 'Annulla toglie il riempimento');
  await page.getByRole('button', { name: 'Ripeti', exact: true }).first().click(); await wait(); s = await last();
  ok(s.fill === 'solid', 'Ripeti lo rimette');
  await page.getByRole('button', { name: 'Annulla', exact: true }).first().click(); await wait();
  // Riapri col lazo e prova le maniglie
  if (!(await page.locator('.shape-edit').count())) { await page.getByRole('button', { name: 'Lazo (seleziona)' }).click(); await page.mouse.click(...P(200, 275)); await wait(); await page.getByRole('button', { name: 'Penna a sfera' }).first().click(); }
  ok((await page.locator('.shape-edit').count()) === 1, 'maniglie di nuovo aperte');
  s = await last(); const v0 = JSON.stringify(s.shape.v);
  const hs = await page.locator('.shape-edit .shape-handle:not(.rotate)').all();
  const h0 = await hs[2].boundingBox();
  await drag([h0.x + h0.width / 2, h0.y + h0.height / 2], [h0.x + h0.width / 2 + 60, h0.y + h0.height / 2 + 40]); s = await last();
  ok(JSON.stringify(s.shape.v) !== v0, 'maniglia trascinata: la forma cambia');
  const hr = await page.locator('.shape-edit .shape-handle.rotate').boundingBox();
  const rot0 = s.shape.rot ?? 0; const before = JSON.stringify(s.shape.v);
  await drag([hr.x + hr.width / 2, hr.y + hr.height / 2], [hr.x + 120, hr.y + 60]); s = await last();
  ok(JSON.stringify(s.shape.v) !== before || (s.shape.rot ?? 0) !== rot0, 'ruotata dalla maniglia');
  const c = s.shape.v.reduce((a, p) => [a[0] + p[0] / s.shape.v.length, a[1] + p[1] / s.shape.v.length], [0, 0]);
  await drag(P(...c), P(c[0] + 100, c[1] + 80), 15); const s2 = await last();
  const c2 = s2.shape.v.reduce((a, p) => [a[0] + p[0] / s2.shape.v.length, a[1] + p[1] / s2.shape.v.length], [0, 0]);
  ok(Math.abs(c2[0] - c[0] - 100) < 4 && Math.abs(c2[1] - c[1] - 80) < 4, 'spostata trascinandola dall’interno (' + Math.round(c2[0] - c[0]) + ',' + Math.round(c2[1] - c[1]) + ')');
  if (await btn('Quadrato').count()) { await btn('Quadrato').click(); await wait(); s = await last(); ok(s.shape.lock === 'square', 'Quadrato'); await btn('Libero').click(); await wait(); }
  s = await last(); const sp = JSON.stringify(s.shape.v);
  await page.locator('.shape-tools button[title="Specchia da sinistra a destra"], .shape-tools button[aria-label="Specchia da sinistra a destra"]').first().click(); await wait(); s = await last();
  ok(JSON.stringify(s.shape.v) !== sp, 'Specchia');
  await btn('Piena').click(); await wait();
  await page.locator('.shape-tools button.done').first().click(); await wait();
  ok((await page.locator('.shape-edit').count()) === 0, 'Fine chiude le maniglie');
  const saved = await last();
  await reopen();
  const s3 = await last();
  ok(s3.fill === 'solid' && JSON.stringify(s3.shape.v) === JSON.stringify(saved.shape.v), 'dopo la riapertura: stessa forma e riempimento');
  ok(!errors.length, 'nessun errore' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})();
