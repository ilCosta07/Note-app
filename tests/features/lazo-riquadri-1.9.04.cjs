// Prova: tutti i riquadri del lazo restano dentro la pagina visibile (barra, menu, maniglie, barra delle figure).
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
const VIEWS = [['desktop', { width: 1280, height: 800 }, false], ['tablet', { width: 1024, height: 768 }, true], ['telefono', { width: 390, height: 780 }, true]];
const only = process.argv[2];
(async () => {
  for (const [name, vp, touch] of VIEWS) {
    if (only && only !== name) continue;
    console.log('== ' + name);
    const { browser, page, errors } = await open({ viewport: vp, touch });
    await seed(page, { text: 0, ink: 1, pages: 1, spp: 0, pts: 10, inkTitle: 'Prova ' }); await page.reload(); await page.waitForTimeout(1200);
    await page.getByText('Prova 0').first().click(); await page.waitForTimeout(2000);
    const sheet = () => page.locator('.ink-sheet').first();
    // scroll so that page-y (as fraction of its height) is at screen-y fraction
    const bring = (fy, sy) => page.evaluate(([fy, sy]) => {
      const sh = document.querySelector('.ink-sheet'); const r = sh.getBoundingClientRect();
      window.scrollBy(0, r.top + r.height * fy - innerHeight * sy);
    }, [fy, sy]);
    const P = async (fx, fy) => { const b = await sheet().boundingBox(); const cl = (v, n) => Math.min(1 - n, Math.max(n, v)); return [b.x + b.width * cl(fx, 52 / b.width), b.y + b.height * cl(fy, 24 / b.height)]; };
    const drawScribble = async (fx, fy) => {
      const pb = page.locator('.pencase .pen-btn.art').first(); if (await pb.count()) { if (!/\bon\b/.test((await pb.getAttribute('class')) || '')) await pb.click({ force: true }); await page.waitForTimeout(100); }
      const [x, y] = await P(fx, fy);
      await page.mouse.move(x - 30, y - 15); await page.mouse.down();
      for (let i = 0; i < 8; i++) await page.mouse.move(x - 30 + i * 8, y - 15 + (i % 2) * 30, { steps: 2 });
      await page.mouse.up(); await page.waitForTimeout(80);
    };
    const lasso = async (x0, y0, x1, y1) => {
      const lb = page.locator('button.tb[aria-label^="Lazo"]').first(); if (!/\bon\b/.test((await lb.getAttribute('class')) || '')) { await lb.click(); await page.waitForTimeout(150); }
      // 1.9.06: the loop starts on its left side, on the page (starting at the right, near the right edge of a phone it
      // began in the grey margin outside the page, where no lasso starts).
      const c = []; for (let i = 0; i <= 36; i++) { const a = Math.PI + (i / 36) * Math.PI * 2 * 0.97; c.push([(x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(a), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(a)]); }
      await page.mouse.move(c[0][0], c[0][1]); await page.mouse.down(); for (const p of c.slice(1)) await page.mouse.move(p[0], p[1], { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(500);
    };
    const inside = async (sel, label, what = 'schermo') => {
      const r = await page.evaluate(([sel]) => {
        const el = document.querySelector(sel); if (!el) return null;
        const b = el.getBoundingClientRect(), s = document.querySelector('.ink-sheet').getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        return { b: [b.left, b.top, b.right, b.bottom].map(Math.round), s: [s.left, s.top, s.right, s.bottom].map(Math.round), vw, vh };
      }, [sel]);
      if (!r) { ok(false, label + ': riquadro assente'); return; }
      const [l, t, rr, bt] = r.b, [sl, st, sr, sb] = r.s;
      const good = l >= Math.max(0, sl) - 1 && rr <= Math.min(r.vw, sr) + 1 && t >= Math.max(0, st) - 1 && bt <= Math.min(r.vh, sb) + 1;
      ok(good, `${label} dentro la pagina visibile ${JSON.stringify(r.b)} pagina ${JSON.stringify(r.s)} finestra ${r.vw}x${r.vh}`);
    };
    const GROUPS = ['Dimensione e ordine', 'Scrittura', 'Studia', 'Collega', 'Colore, penna e spessore'];
    const cases = [
      ['centro', 0.5, 0.4, 0.4], ['basso-schermo', 0.5, 0.5, 0.92], ['basso-destra', 0.9, 0.5, 0.9], ['alto-sinistra', 0.12, 0.5, 0.1], ['destra', 0.93, 0.5, 0.5], ['fondo-pagina', 0.5, 0.5, 0.975], ['inizio-pagina', 0.5, 0.5, 0.02], ['sinistra', 0.08, 0.5, 0.5],
    ];
    for (const [nm, fx, sy, fy] of cases) {
      if (process.env.CASE && process.env.CASE !== nm) continue;
      // scroll so that the point is at screen height `sy`-ish: for 'basso-schermo' the point is near the bottom of the screen
      await bring(fy, nm === 'basso-schermo' ? 0.8 : nm === 'alto-sinistra' ? 0.22 : 0.5);
      await page.waitForTimeout(200);
      await page.evaluate(() => { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
      await drawScribble(fx, fy);
      const [cx, cy] = await P(fx, fy);
      await lasso(cx - 44, cy - 30, cx + 44, cy + 30);
      if (!(await page.locator('.sel-bar').count())) { console.log('   sel-box:', await page.locator('.sel-box').count(), 'toast:', await page.locator('.toast').allInnerTexts()); ok(false, nm + ': nessuna selezione'); await page.screenshot({ path: `/tmp/lazo-test/fail-${name}-${nm}.png` }); continue; }
      await inside('.sel-bar', `${nm}: barra`);
      for (const g of GROUPS) {
        const btn = page.locator(`.sel-bar > button[aria-label="${g}"], .sel-bar > button[title^="${g}"]`).first();
        if (!(await btn.count())) { console.log('   (manca il gruppo ' + g + ')'); continue; }
        await btn.click(); await page.waitForTimeout(150);
        if (process.env.SHOT) await page.screenshot({ path: `/tmp/lazo-test/${name}-${nm}-${g.slice(0, 4)}.png` });
        await inside('.sel-bar > .sel-colors', `${nm}: menu «${g}»`);
        await inside('.sel-bar', `${nm}: barra con «${g}» aperto`);
        if (process.env.SHOT) await page.screenshot({ path: '/tmp/lazo-test/pre-' + g.slice(0, 4) + '.png' });
        if (process.env.SHOT) console.log('   prima chiusura', g, JSON.stringify(await btn.boundingBox()), await page.evaluate(() => scrollY));
        await page.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'click']) addEventListener(t, (e) => window.__ev.push(t + ':' + (e.target.className || e.target.tagName) + '@' + Math.round(e.clientX) + ',' + Math.round(e.clientY)), true); });
        await btn.click(); await page.waitForTimeout(80);
        if (process.env.SHOT) console.log('   eventi', JSON.stringify(await page.evaluate(() => window.__ev)));
        if (process.env.SHOT) console.log('   dopo chiusura', g, await page.locator('.sel-bar').count(), JSON.stringify(await page.locator('.sel-bar').boundingBox()));
      }
      await inside('.sel-handle.scale', `${nm}: maniglia ridimensiona`);
      await inside('.sel-handle.rotate', `${nm}: maniglia ruota`);
      await page.locator('.sel-bar button[aria-label="Fine selezione"]').click(); await page.waitForTimeout(120);
      // delete what was drawn: undo not needed, next case is on another spot
    }
    // moving: drag the selection a lot, the box follows and ends where the pen was lifted
    await bring(0.5, 0.5); await page.waitForTimeout(150);
    const [mx, my] = await P(0.5, 0.5);
    await drawScribble(0.5, 0.5); await lasso(mx - 55, my - 40, mx + 55, my + 40);
    const b0 = await page.locator('.sel-box').boundingBox();
    await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2); await page.mouse.down();
    for (let i = 1; i <= 60; i++) await page.mouse.move(b0.x + b0.width / 2 + i * 2, b0.y + b0.height / 2 - i, { steps: 1 });
    const bm = await page.locator('.sel-box').boundingBox();
    ok(Math.abs(bm.x - (b0.x + 120)) < 4 && Math.abs(bm.y - (b0.y - 60)) < 4, 'trascinando, il riquadro segue la penna ' + [bm.x - b0.x, bm.y - b0.y].map(Math.round));
    ok(!(await page.locator('.sel-bar').count()), 'durante il trascinamento la barra è nascosta');
    await page.mouse.up(); await page.waitForTimeout(500);
    const b1 = await page.locator('.sel-box').boundingBox();
    ok(Math.abs(b1.x - (b0.x + 120)) < 4 && Math.abs(b1.y - (b0.y - 60)) < 4, 'alla fine resta dove si è lasciato ' + [b1.x - b0.x, b1.y - b0.y].map(Math.round));
    await inside('.sel-bar', 'dopo il trascinamento: barra');
    ok(!errors.length, 'nessun errore ' + errors.slice(0, 3).join(' | '));
    await browser.close();
  }
})();
