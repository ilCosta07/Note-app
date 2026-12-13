const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
(async () => {
  const { browser, page } = await open({ viewport: { width: 1280, height: 800 } });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 400, pts: 40, inkTitle: 'Prova ' }); await page.reload(); await page.waitForTimeout(1500);
  await page.getByText('Prova 0').first().click(); await page.waitForTimeout(2500);
  await page.locator('button.tb[aria-label^="Lazo"]').first().click(); await page.waitForTimeout(200);
  const b = await page.locator('.ink-sheet').first().boundingBox();
  const x0 = b.x + 20, y0 = Math.max(130, b.y + 20), x1 = b.x + 700, y1 = Math.min(740, b.y + 1000);
  const c = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2 * 0.97; c.push([(x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(a), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(a)]); }
  await page.mouse.move(c[0][0], c[0][1]); await page.mouse.down(); for (const p of c.slice(1)) await page.mouse.move(p[0], p[1], { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(800);
  const sb = await page.locator('.sel-box').boundingBox(); if (!sb) { console.log('niente selezione'); await browser.close(); return; }
  await page.evaluate(() => { window.__lt = 0; window.__n = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__lt += e.duration; window.__n++; } }).observe({ entryTypes: ['longtask'] }); let f = 0; const t = () => { f++; window.__fr = f; requestAnimationFrame(t); }; t(); });
  const sx = sb.x + sb.width / 2, sy = sb.y + sb.height / 2;
  await page.mouse.move(sx, sy); await page.mouse.down();
  const r = await page.evaluate(async ([sx, sy]) => {
    const el = document.querySelector('.sel-box'); const t0 = performance.now();
    for (let i = 1; i <= 150; i++) el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: sx + i * 1.5, clientY: sy + i * 0.5, pointerId: 1, pointerType: 'mouse', buttons: 1 }));
    const sync = performance.now() - t0;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { sync: Math.round(sync), total: Math.round(performance.now() - t0) };
  }, [sx, sy]);
  await page.mouse.move(sx + 225, sy + 75); await page.mouse.up(); await page.waitForTimeout(600);
  const after = await page.locator('.sel-box').boundingBox();
  console.log('150 mosse in un colpo: ' + JSON.stringify(r) + ' ms; spostato di ' + Math.round(after.x - sb.x) + ',' + Math.round(after.y - sb.y));
  await browser.close();
})();
