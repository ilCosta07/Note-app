// Prova: la barra delle opzioni delle figure resta dentro la pagina visibile.
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
const VIEWS = [['desktop', { width: 1280, height: 800 }, false], ['telefono', { width: 390, height: 780 }, true]];
(async () => {
  for (const [name, vp, touch] of VIEWS) {
    console.log('== ' + name);
    const { browser, page, errors } = await open({ viewport: vp, touch });
    await seed(page, { text: 0, ink: 1, pages: 1, spp: 0, pts: 10, inkTitle: 'Prova ' }); await page.reload(); await page.waitForTimeout(1200);
    await page.getByText('Prova 0').first().click(); await page.waitForTimeout(2000);
    const sheet = () => page.locator('.ink-sheet').first();
    const bring = (fy, sy) => page.evaluate(([fy, sy]) => { const r = document.querySelector('.ink-sheet').getBoundingClientRect(); window.scrollBy(0, r.top + r.height * fy - innerHeight * sy); }, [fy, sy]);
    const cases = [['centro', 0.5, 0.5, 0.5], ['fondo-schermo', 0.5, 0.8, 0.5], ['inizio-pagina', 0.5, 0.5, 0.03], ['destra', 0.9, 0.5, 0.5], ['sinistra', 0.1, 0.5, 0.4]];
    for (const [nm, fx, sy, fy0] of cases) {
      await bring(fy0, sy); await page.waitForTimeout(200);
      const b = await sheet().boundingBox();
      const cl = (v, n) => Math.min(1 - n, Math.max(n, v));
      const cx = b.x + b.width * cl(fx, 60 / b.width), cy = b.y + b.height * cl(fy0, 40 / b.height);
      const pb = page.locator('.pencase .pen-btn.art').first(); if (!/\bon\b/.test((await pb.getAttribute('class')) || '')) await pb.click({ force: true });
      // a rectangle drawn with the pen, held still at the end so it becomes a shape
      const pts = [[-50, -30], [50, -30], [50, 30], [-50, 30], [-50, -28]];
      await page.mouse.move(cx + pts[0][0], cy + pts[0][1]); await page.mouse.down();
      for (const p of pts.slice(1)) await page.mouse.move(cx + p[0], cy + p[1], { steps: 6 });
      await page.waitForTimeout(900); await page.mouse.up(); await page.waitForTimeout(900);
      if (!(await page.locator('.shape-tools').count())) { ok(false, `${nm}: nessuna barra delle figure`); await page.keyboard.press('Control+z'); continue; }
      const r = await page.evaluate(() => { const e = document.querySelector('.shape-tools').getBoundingClientRect(), s = document.querySelector('.ink-sheet').getBoundingClientRect(); return { e: [e.left, e.top, e.right, e.bottom].map(Math.round), s: [s.left, s.top, s.right, s.bottom].map(Math.round), vw: innerWidth, vh: innerHeight }; });
      const good = r.e[0] >= Math.max(0, r.s[0]) - 1 && r.e[2] <= Math.min(r.vw, r.s[2]) + 1 && r.e[1] >= Math.max(0, r.s[1]) - 1 && r.e[3] <= Math.min(r.vh, r.s[3]) + 1;
      ok(good, `${nm}: barra delle figure dentro ${JSON.stringify(r.e)} pagina ${JSON.stringify(r.s)} finestra ${r.vw}x${r.vh}`);
      await page.locator('.shape-tools button.done').click(); await page.waitForTimeout(200);
      await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    }
    ok(!errors.length, 'nessun errore ' + errors.slice(0, 3).join(' | '));
    await browser.close();
  }
})();
