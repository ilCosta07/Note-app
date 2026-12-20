// Build di prova servita su localhost:4199 (vite preview). 1.9.08: «Parallelogramma» e «Rombo» nei tipi di figura,
// «Rettangolo» e «Regolare» che non inclinano la figura. Uso: NEWS=1.9.07 node tests/features/parallelogramma-ui-1.9.08.cjs
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 900 }, ls: { newsOn: '0' } });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 0, pts: 20 });
  await page.reload(); await page.waitForTimeout(1500); if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
  const b = await page.locator('.ink-sheet').first().boundingBox(); const k = b.width / 800; const P = (x, y) => [b.x + x * k, b.y + y * k];
  const last = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { const p = r.result[0].blocks[0].pages[0]; q.result.close(); res(p.strokes[p.strokes.length - 1] ?? null); }; }; }));
  const wait = () => page.waitForTimeout(1300);
  const btn = (t) => page.locator('.shape-tools button', { hasText: t }).first();
  const deg = (a) => (a * 180) / Math.PI;
  const minOff = (v) => Math.min(...v.slice(0, -1).map((q, i) => { const a = deg(Math.atan2(v[i + 1][1] - q[1], v[i + 1][0] - q[0])); const r = ((a % 90) + 90) % 90; return Math.min(r, 90 - r); }));
  // Un quadrilatero storto a mano (il primo lato sale di 5°), tenuto fermo alla fine.
  const sq = [[200, 200], [400, 183], [410, 360], [195, 350], [200, 200]]; const pts = [];
  for (let i = 0; i < 4; i++) for (let t = 0; t < 15; t++) pts.push([sq[i][0] + (sq[i + 1][0] - sq[i][0]) * t / 15, sq[i][1] + (sq[i + 1][1] - sq[i][1]) * t / 15]); pts.push(sq[4]);
  await page.mouse.move(...P(...pts[0])); await page.mouse.down(); for (const p of pts) await page.mouse.move(...P(...p)); await page.waitForTimeout(1000); await page.mouse.up(); await wait();
  let s = await last();
  ok(s?.shape?.kind === 'polygon' && (await page.locator('.shape-edit').count()) === 1, 'quadrilatero riconosciuto, maniglie aperte');
  ok(await btn('Parallelogramma').count() && await btn('Rombo').count(), '«Parallelogramma» e «Rombo» tra i tipi di figura');
  await btn('Rettangolo').click(); await wait(); s = await last();
  ok(s.shape.lock === 'rect' && minOff(s.shape.v) < 0.05, 'Rettangolo: dritto, non inclinato (' + minOff(s.shape.v).toFixed(2) + '°)');
  await btn('Parallelogramma').click(); await wait(); s = await last();
  const v = s.shape.v; const para = Math.hypot(v[0][0] + v[2][0] - v[1][0] - v[3][0], v[0][1] + v[2][1] - v[1][1] - v[3][1]) < 0.01;
  ok(s.shape.lock === 'para' && para, 'Parallelogramma scelto e salvato');
  // Trascina uno spigolo: resta un parallelogramma.
  const hs = await page.locator('.shape-edit .shape-handle:not(.rotate)').all(); const h = await hs[2].boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(h.x + h.width / 2 + 6 * i, h.y + h.height / 2 + 3 * i);
  await page.mouse.up(); await wait(); s = await last();
  const w = s.shape.v; ok(s.shape.lock === 'para' && Math.hypot(w[0][0] + w[2][0] - w[1][0] - w[3][0], w[0][1] + w[2][1] - w[1][1] - w[3][1]) < 0.05 && JSON.stringify(w) !== JSON.stringify(v), 'spigolo trascinato: sempre parallelogramma');
  await btn('Rombo').click(); await wait(); s = await last();
  const L = (a, c) => Math.hypot(c[0] - a[0], c[1] - a[1]); const sd = [0, 1, 2, 3].map((i) => L(s.shape.v[i], s.shape.v[i + 1]));
  ok(s.shape.lock === 'rhombus' && Math.max(...sd) - Math.min(...sd) < 0.05, 'Rombo: lati uguali');
  await btn('Libero').click(); await wait();
  await btn('Regolare').click(); await wait(); s = await last();
  ok(s.shape.v.length === 5 && minOff(s.shape.v) < 0.05, 'Regolare: quadrato dritto (' + minOff(s.shape.v).toFixed(2) + '°)');
  await page.locator('.shape-tools button[aria-label="Un lato in più"]').click(); await wait(); s = await last();
  const ys = s.shape.v.slice(0, 5).map((p) => p[1]).sort((a, c) => c - a);
  ok(s.shape.v.length === 6 && Math.abs(ys[0] - ys[1]) < 0.5, 'un lato in più: pentagono che poggia su un lato');
  await page.getByRole('button', { name: 'Annulla', exact: true }).first().click(); await wait(); s = await last();
  ok(s.shape.v.length === 5, 'Annulla riporta il quadrato');
  await page.screenshot({ path: '/tmp/para-ui.png' });
  ok(!errors.length, 'nessun errore ' + errors.join(' | '));
  await browser.close();
})();
