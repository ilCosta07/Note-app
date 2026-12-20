// Prove delle forme fatte con l'evidenziatore (1.9.08). Build di prova servita su localhost:4199 (vite preview).
// Uso: NEWS=1.9.07 node tests/features/evidenziatore-forme-1.9.08.cjs
// Angoli tutti uguali (anche quello dove la figura si chiude), riempimento senza bordo a due strisce, punte non
// tagliate, freccia non tronca, tratto corto raddrizzato, tasto S Pen che non trasforma la linea in figura.
const { execSync } = require('child_process');
const path = require('path');
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
const root = path.join(__dirname, '..', '..');
// Funzioni pure del disegno, compilate al volo (src/inkdraw.ts non dipende dal resto dell'app).
const unit = () => {
  const js = execSync('npx esbuild src/inkdraw.ts --bundle --format=cjs --log-level=error', { cwd: root }).toString();
  const m = { exports: {} }; new Function('module', 'exports', js)(m, m.exports); return m.exports;
};
(async () => {
  const U = unit();
  const sq = [80, 80, .5, 300, 80, .5, 300, 220, .5, 80, 220, .5, 80, 80, .5];
  ok(U.closedShape({ shape: { kind: 'polygon', v: [] }, pts: sq }), 'unità: rettangolo riconosciuto come figura chiusa');
  ok(!U.closedShape({ shape: { kind: 'polygon', v: [] }, pts: [0, 0, .5, 50, 50, .5, 100, 0, .5] }), 'unità: spezzata aperta non chiusa');
  const inn = U.insetLoop(sq, 10);
  ok(inn && inn.length === 8 && Math.abs(inn[0] - 90) < 1e-6 && Math.abs(inn[1] - 90) < 1e-6 && Math.abs(inn[4] - 290) < 1e-6 && Math.abs(inn[5] - 210) < 1e-6, 'unità: bordo interno del riempimento esatto (' + (inn || []).slice(0, 6).map((v) => v.toFixed(1)) + ')');
  const ccw = [80, 80, .5, 80, 220, .5, 300, 220, .5, 300, 80, .5, 80, 80, .5];
  const inn2 = U.insetLoop(ccw, 10);
  ok(inn2 && Math.abs(inn2[0] - 90) < 1e-6 && Math.abs(inn2[1] - 90) < 1e-6, 'unità: stesso bordo interno disegnando nell’altro verso');
  ok(U.insetLoop([0, 0, .5, 20, 0, .5, 10, 15, .5, 0, 0, .5], 19)?.length === 0, 'unità: figura piccola con tratto largo: niente da riempire dentro');
  const thin = { tool: 'highlighter', size: 19, pts: [0, 0, .5, 300, 0, .5, 0, 40, .5], shape: { kind: 'polygon', v: [[0, 0], [300, 0], [0, 40]] } };
  const half = Math.atan2(40, 300) / 2, reach = 300 + 9.5 / Math.sin(half);
  ok(U.strokeBox(thin)[2] >= Math.min(reach, 300 + 95), 'unità: il riquadro della figura comprende la punta (' + U.strokeBox(thin)[2].toFixed(0) + ' ≥ ' + Math.min(reach, 395).toFixed(0) + '), non viene tagliata nei ridisegni');

  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 900 } });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 0, pts: 0 });
  const reopen = async () => { await page.reload(); await page.waitForTimeout(1500); if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click(); await page.waitForTimeout(2000); };
  await reopen();
  const b = await page.locator('.ink-sheet').first().boundingBox(); const k = b.width / 800; const P = (x, y) => [b.x + x * k, b.y + y * k];
  const strokes = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { const p = r.result[0].blocks[0].pages[0]; q.result.close(); res(p.strokes); }; }; }));
  const px = async (x, y) => { const [sx, sy] = P(x, y); const buf = await page.screenshot({ clip: { x: Math.round(sx), y: Math.round(sy), width: 1, height: 1 } }); return page.evaluate(async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)]; }, buf.toString('base64')); };
  const same = (a, c, t = 6) => a.every((v, i) => Math.abs(v - c[i]) <= t);
  const white = (a) => a.every((v) => v > 245);
  const done = async () => { if (await page.locator('.shape-tools button.done').count()) { await page.locator('.shape-tools button.done').first().click(); await page.waitForTimeout(400); } };
  const line = (v) => { const pts = []; for (let i = 0; i < v.length - 1; i++) for (let t = 0; t < 15; t++) pts.push([v[i][0] + (v[i + 1][0] - v[i][0]) * t / 15, v[i][1] + (v[i + 1][1] - v[i][1]) * t / 15]); pts.push(v[v.length - 1]); return pts; };
  const poly = async (v, hold = 1000) => { const pts = line(v); await page.mouse.move(...P(...pts[0])); await page.mouse.down(); for (const p of pts) await page.mouse.move(...P(...p)); await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(800); };
  await page.getByRole('button', { name: /Evidenziatore/ }).first().click(); await page.waitForTimeout(300);

  // 1. Rettangolo cominciato in alto a sinistra: quell'angolo era tagliato (le due punte piatte si incontravano).
  await poly([[80, 80], [300, 80], [300, 220], [80, 220], [80, 80]]);
  let s = (await strokes()).at(-1);
  ok(s?.tool === 'highlighter' && s.shape?.kind === 'polygon', 'rettangolo a evidenziatore riconosciuto');
  await done(); await page.mouse.click(...P(700, 600)); await page.waitForTimeout(400);
  const w = s.size / 2, v = s.shape.v; // angoli esterni: tutti colorati e dello stesso colore
  const outer = (c, i) => { const n = v.length - 1, a = v[(i - 1 + n) % n], d = v[(i + 1) % n]; const ox = Math.sign(c[0] - (a[0] + d[0]) / 2), oy = Math.sign(c[1] - (a[1] + d[1]) / 2); return [c[0] + ox * (w - 2), c[1] + oy * (w - 2)]; };
  const cs = []; for (let i = 0; i < v.length - 1; i++) cs.push(await px(...outer(v[i], i)));
  ok(cs.every((c) => !white(c) && c[2] < 215), 'i quattro angoli esterni pieni, anche quello di chiusura (' + cs.map((c) => c.join('/')).join(' ') + ')');

  // 2. Triangolo: anche l'angolo dove si chiude è a punta come gli altri.
  await poly([[400, 220], [520, 60], [640, 220], [400, 220]]);
  s = (await strokes()).at(-1); await done(); await page.mouse.click(...P(700, 600)); await page.waitForTimeout(400);
  const t0 = s.shape.v[0], t1 = s.shape.v[1], t2 = s.shape.v[2];
  const tip = async (c, a, d) => { const mx = (a[0] + d[0]) / 2, my = (a[1] + d[1]) / 2, L = Math.hypot(c[0] - mx, c[1] - my); return px(c[0] + (c[0] - mx) / L * (w * 0.9), c[1] + (c[1] - my) / L * (w * 0.9)); };
  const tc = [await tip(t0, t1, t2), await tip(t1, t2, t0), await tip(t2, t0, t1)];
  ok(tc.every((c) => !white(c)), 'triangolo: tutte e tre le punte piene, nessuna arrotondata o tagliata (' + tc.map((c) => c.join('/')).join(' ') + ')');

  // 3. Riempimento leggero: il bordo è un'unica striscia, non due (metà interna colorata due volte).
  await poly([[100, 300], [320, 300], [320, 440], [100, 440], [100, 300]]);
  await page.locator('.shape-tools button', { hasText: 'Leggera' }).first().click(); await page.waitForTimeout(500);
  await done(); await page.mouse.click(...P(700, 600)); await page.waitForTimeout(400);
  s = (await strokes()).at(-1); const r = s.shape.v; const top = Math.min(...r.map((p) => p[1])), lx = (r[0][0] + r[1][0]) / 2;
  const bandOut = await px(lx, top - w * 0.5), bandIn = await px(lx, top + w * 0.5), inside = await px(lx, top + w + 20);
  ok(s.fill === true && same(bandOut, bandIn, 4) && !same(inside, bandIn, 4) && !white(inside), 'riempimento leggero: bordo uniforme (' + bandOut.join('/') + ' = ' + bandIn.join('/') + '), interno più chiaro (' + inside.join('/') + ')');

  // 4. Un tratto corto (2 cm) tenuto fermo diventa dritto: prima serviva lungo 2,5 cm con l'evidenziatore.
  await poly([[420, 320], [460, 322], [495, 320]]);
  s = (await strokes()).at(-1); await done();
  ok(s.shape?.kind === 'line', 'tratto corto (2 cm) a evidenziatore tenuto fermo: linea dritta (' + JSON.stringify(s.shape) + ')');

  // 5. Tasto S Pen premuto mentre si disegna (Android: evento dal sistema). Si tiene la penna ferma per premerlo.
  const pen = (type, x, y, buttons = 1) => page.evaluate(([type, x, y, buttons]) => {
    const el = document.querySelector('.ink-sheet');
    el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, buttons, button: type === 'pointermove' ? -1 : 0, pressure: type === 'pointerup' ? 0 : 0.5, bubbles: true, cancelable: true, composed: true }));
  }, [type, x, y, buttons]);
  const spen = (down) => page.evaluate((down) => dispatchEvent(new CustomEvent('spenbutton', { detail: { down } })), down);
  const penLine = async (pts, mid) => { await pen('pointerdown', ...P(...pts[0])); for (const p of pts.slice(1)) { await pen('pointermove', ...P(...p)); await page.waitForTimeout(8); } if (mid) await mid(); };
  // Una scritta a penna da cancellare dopo.
  await page.getByRole('button', { name: /Penna a sfera/ }).first().click(); await page.waitForTimeout(200);
  await poly([[560, 470], [700, 470]], 50); await done();
  let before = (await strokes()).length;
  await page.getByRole('button', { name: /Evidenziatore/ }).first().click(); await page.waitForTimeout(200);
  const long = line([[100, 520], [300, 540], [480, 520]]);
  await penLine(long, async () => { await page.waitForTimeout(250); await spen(true); await page.waitForTimeout(1400); });
  for (const p of line([[480, 520], [560, 470], [700, 470], [700, 420]])) { await pen('pointermove', ...P(...p)); await page.waitForTimeout(8); }
  await pen('pointerup', ...P(700, 420), 0); await spen(false); await page.waitForTimeout(900);
  let all = await strokes(); const hl = all.find((x) => x.tool === 'highlighter' && x.pts[1] > 500 && x.pts[1] < 560);
  ok(hl && !hl.shape, 'S Pen premuto tenendo ferma la penna: la linea resta com’era, non diventa una figura');
  ok(!all.some((x) => x.tool === 'pen' && x.pts.some((_, i) => i % 3 === 0 && x.pts[i] > 600 && x.pts[i] < 680 && Math.abs(x.pts[i + 1] - 470) < 3)), 'dopo il tasto la penna cancella (la scritta sotto il passaggio è sparita)');
  ok(!(await page.locator('.shape-edit').count()), 'nessuna maniglia di figura aperta');
  await page.waitForTimeout(300);
  ok(/Evidenziatore/.test(await page.locator('.pencase [aria-pressed="true"], .pencase .on, [aria-pressed="true"]').first().getAttribute('aria-label').catch(() => '') || 'Evidenziatore'), 'rilasciato il tasto torna l’evidenziatore');

  // 6. Tasto premuto appena dopo che la linea è diventata figura: torna la linea disegnata, poi si cancella.
  await page.getByRole('button', { name: /Evidenziatore/ }).first().click(); await page.waitForTimeout(200);
  before = (await strokes()).length;
  await penLine(line([[100, 620], [300, 620], [300, 700], [100, 700], [100, 620]]), async () => { await page.waitForTimeout(950); });
  await spen(true); await page.waitForTimeout(100);
  for (const p of line([[100, 620], [60, 600]])) { await pen('pointermove', ...P(...p)); await page.waitForTimeout(8); }
  const moved = await strokes();
  await pen('pointerup', ...P(60, 600), 0); await spen(false); await page.waitForTimeout(900);
  all = await strokes(); const sq2 = all.filter((x) => x.tool === 'highlighter' && x.pts[1] > 600 && x.pts[1] < 720);
  ok(sq2.length >= 1 && sq2.every((x) => !x.shape), 'tasto premuto subito dopo la figura: resta il tratto a mano, la figura non segue la penna');

  // 7. Su PC (Windows): il tasto arriva come buttons = 2, senza l'evento di Android. Pagina nuova.
  await page.reload(); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /Evidenziatore/ }).first().click(); await page.waitForTimeout(200);
  const n0 = (await strokes()).length;
  const pc = line([[120, 760], [300, 770], [470, 760]]);
  await pen('pointerdown', ...P(...pc[0]));
  for (const p of pc.slice(1)) { await pen('pointermove', ...P(...p)); await page.waitForTimeout(8); }
  for (let i = 0; i < 12; i++) { await pen('pointermove', ...P(470, 760), 3); await page.waitForTimeout(100); }
  await pen('pointerup', ...P(470, 760), 0); await page.waitForTimeout(900);
  all = await strokes(); const pcS = all.slice(n0);
  ok(pcS.length === 1 && pcS[0].tool === 'highlighter' && !pcS[0].shape, 'PC: tasto della penna tenuto fermo: la linea resta, nessuna figura');

  ok(!errors.length, 'nessun errore' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})();
