// 1.9.08: «Solo se la lettura è sicura» nell'app. Si scrive 8 − 3 = e il riconoscitore finto legge «8+3=» (il meno
// letto come più, come sul tablet): acceso (di base) il risultato non viene scritto da solo e compare il suggerimento;
// spento, il risultato viene scritto come prima. Servono: build `--mode test` servita (PORT, di base 4199).
// Avvio: node tests/features/calcoli-sicuri-app-1.9.08.cjs
const b = require('./base.cjs');
const strokes = (page) => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { q.result.close(); const n = r.result.sort((a, c) => c.updatedAt - a.updatedAt)[0]; res(JSON.stringify(n?.blocks ?? '').split('"pts"').length - 1); }; }; }));

async function run(sure) {
  const { browser, page, errors } = await b.open({ ls: { lastScreen: null, calcSure: sure ? null : '0', mathSpot: '1', liveCalc: '1' } });
  await page.evaluate(() => { globalThis.__hwMock = () => '8+3='; });
  await page.getByRole('button', { name: 'Nuova nota' }).click(); await page.waitForTimeout(300);
  await page.locator('.fab-menu button', { hasText: 'Nota rapida' }).first().click(); await page.waitForTimeout(1400);
  const c = await page.locator('canvas').first().boundingBox();
  const X = c.x + 200, Y = c.y + 200;
  // 8 (un tratto), meno a metà altezza, 3, uguale
  const eightPts = []; for (let i = 0; i <= 40; i++) { const t = (i / 40) * Math.PI * 2; eightPts.push([X + 12 + 9 * Math.sin(2 * t), Y + 20 - 18 * Math.cos(t)]); }
  await b.draw(page, eightPts);
  await b.draw(page, [[X + 34, Y + 20], [X + 40, Y + 20], [X + 46, Y + 20], [X + 52, Y + 20]]);
  await b.draw(page, [[X + 60, Y + 4], [X + 72, Y + 4], [X + 76, Y + 10], [X + 66, Y + 19], [X + 77, Y + 28], [X + 72, Y + 37], [X + 60, Y + 37]]);
  await b.draw(page, [[X + 86, Y + 16], [X + 92, Y + 16], [X + 98, Y + 16], [X + 104, Y + 16]]);
  await b.draw(page, [[X + 86, Y + 25], [X + 92, Y + 25], [X + 98, Y + 25], [X + 104, Y + 25]]);
  await page.waitForTimeout(1200);
  const before = await strokes(page);
  await page.waitForTimeout(2500);
  const after = await strokes(page);
  const spot = await page.getByRole('button', { name: /Risultato/ }).count();
  await browser.close();
  return { written: after > 5, before, after, spot, errors };
}

(async () => {
  const on = await run(true);
  b.ok(!on.written, `acceso: il risultato non viene scritto da solo (tratti ${on.before} → ${on.after})`);
  b.ok(on.spot > 0, 'acceso: compare il suggerimento con «Risultato»');
  const off = await run(false);
  b.ok(off.written, `spento: il risultato viene scritto come prima (tratti ${off.before} → ${off.after})`);
  b.ok(!on.errors.length && !off.errors.length, 'nessun errore ' + [...on.errors, ...off.errors].join(' | '));
})();
