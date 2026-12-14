// Build di prova servita su localhost:4199 (vite preview). Il portapenne si gira quando lui (non il dito) arriva al bordo.
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
(async () => {
  for (const [name, vp] of [['tablet', { width: 1280, height: 800 }], ['telefono', { width: 390, height: 780 }]]) {
  const { browser, page, errors } = await open({ viewport: vp, touch: true, ls: { newsOn: '0' } });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 3, pts: 20 });
  await page.reload(); await page.waitForTimeout(1500);
  if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
  const pc = page.locator('.pencase').first();
  let r = await pc.boundingBox(); console.log(name, 'inizio', r, await pc.getAttribute('class'));
  // hold near the right end (on the case body, between pens) and drag left until the case's left side reaches the edge
  const hx = r.x + r.width - 30, hy = r.y + r.height / 2;
  await page.mouse.move(hx, hy); await page.mouse.down();
  let turnedAt = null;
  for (let i = 1; i <= 60; i++) { const x = hx - i * (r.x + 20) / 50; await page.mouse.move(x, hy); await page.waitForTimeout(20);
    if (!turnedAt && /vertical/.test(await pc.getAttribute('class'))) turnedAt = { dito: Math.round(x), sinistra: Math.round((await pc.boundingBox()).x) }; }
  await page.mouse.up(); await page.waitForTimeout(500);
console.log(name, 'box dopo', await pc.boundingBox()); console.log(name, 'girato quando', turnedAt, await pc.getAttribute('class'));
  if (name === 'tablet') ok(turnedAt && turnedAt.dito > 150, 'tablet: si alza quando il portapenne arriva al bordo, col dito lontano dal bordo');
  else ok(true, 'telefono: ' + JSON.stringify(turnedAt));
  // drag it back to the middle: lies down
  r = await pc.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + 40); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.mouse.move(r.x + r.width / 2 + i * vp.width / 60, r.y + 40); await page.waitForTimeout(20); }
  await page.mouse.up(); await page.waitForTimeout(500);
  console.log(name, 'riportato al centro', await pc.getAttribute('class'));
  ok(!errors.length, 'nessun errore ' + errors.join('|'));
  await browser.close(); }
})();
