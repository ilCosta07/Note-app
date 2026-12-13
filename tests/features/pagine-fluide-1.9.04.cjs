// Prova 1.9.04 (pagine fluide): le pagine disegnate dal disegnatore in sottofondo (inkworker.ts) devono essere identiche
// a quelle disegnate come prima, anche scrivendo subito dopo zoom e scorrimento, con la gomma e con Annulla.
// Serve: build `--mode test` servita con `vite preview --port 4199` (oppure PORT=...).
const { chromium } = require('playwright');
const open = async (opts = {}) => {
  const browser = await chromium.launch(opts.args ? { args: opts.args } : {});
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, hasTouch: !!opts.touch, deviceScaleFactor: 1, ...(opts.perm ? { permissions: opts.perm } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.text().startsWith('[math')) console.log(m.text()); if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  await page.addInitScript(([extra, news]) => {
    const s = Object.assign({ newsOn: '0', newsSeen: news, tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', wordCheck: '0' }, extra || {});
    for (const k in s) if (s[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, s[k]);
    globalThis.__hwMock = (n) => { const p = globalThis.__plan || {}; const v = p[n]; return Array.isArray(v) ? (v.length > 1 ? v.shift() : v[0]) : v ?? 'abc'; };
  }, [opts.ls, process.env.NEWS || '1.9.04']);
  await page.goto('http://localhost:' + (process.env.PORT || 4199) + '/');
  await page.waitForTimeout(2000);
  return { browser, page, errors };
};
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const draw = async (page, pts) => { await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(40); };
// A page "full of notes": lines of handwriting, words made of short pressure strokes.
const seedFull = (page, cfg) => page.evaluate((cfg) => new Promise((res, rej) => {
  let seedN = 7; const rnd = (a, b) => { seedN = (seedN * 16807) % 2147483647; return a + (seedN / 2147483647) * (b - a); };
  const pageStrokes = () => {
    const out = [];
    for (let line = 0; line < cfg.lines; line++) {
      const y0 = 60 + line * (1060 / cfg.lines);
      let x = 40;
      while (x < 740) {
        const wlen = rnd(3, 8) | 0; // letters
        for (let l = 0; l < wlen; l++) {
          const per = rnd(1, 3) | 0;
          for (let k = 0; k < per; k++) {
            const a = []; let px = x + rnd(0, 6), py = y0 + rnd(-6, 6);
            const n = cfg.pts | 0; const ph = rnd(0, 6), amp = rnd(0.1, 0.3);
            for (let i = 0; i < n; i++) { px += rnd(-1.2, 1.8); py += Math.sin(i / 2) * rnd(0.5, 2); a.push(+px.toFixed(1), +py.toFixed(1), +(0.55 + amp * Math.sin(ph + i / 4)).toFixed(3)); }
            out.push({ tool: cfg.tool || 'pen', color: 'ink', size: 1.5, pressure: true, pts: a });
          }
          x += rnd(7, 11);
        }
        x += rnd(10, 18);
      }
    }
    return out;
  };
  const now = Date.now();
  const blk = { id: crypto.randomUUID(), type: 'ink', paper: { kind: 'lines', spacing: 8, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: Array.from({ length: cfg.pages }, () => ({ id: crypto.randomUUID(), strokes: pageStrokes() })) };
  const note = { id: cfg.id, title: cfg.title, blocks: [blk], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now + 1e7, deletedAt: null, dirty: 0 };
  const q = indexedDB.open('note-app');
  q.onerror = () => rej(q.error);
  q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(note); tx.oncomplete = () => { q.result.close(); res(blk.pages.map((p) => p.strokes.length)); }; tx.onerror = () => rej(tx.error); };
}), cfg);
// Same actions with the drawing worker on and off: the screen must end up the same.
const fs = require('fs');
async function run(worker) {
  const { browser, page, errors } = await open({ viewport: { width: 1100, height: 800 }, touch: true, ls: { inkWorker: worker ? '1' : '0' } });
  await seedFull(page, { id: 'perf-note', title: 'Perf piena', pages: 5, lines: 24, pts: 16 });
  await page.reload(); await page.waitForTimeout(1500);
  await page.getByText('Perf piena').first().click(); await page.waitForTimeout(3000);
  const cdp = await page.context().newCDPSession(page);
  const tp = (pts) => pts.map(([x, y], i) => ({ x, y, id: i }));
  const shots = {};
  const snap = async (k) => { await page.waitForTimeout(1500); shots[k] = (await page.screenshot()).toString('base64'); };
  const line = async (x0, y0, dx, dy, n = 25) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= n; i++) await page.mouse.move(x0 + dx * i / n, y0 + dy * i / n + Math.sin(i) * 6); await page.mouse.up(); };
  await snap('1-apertura');
  // pinch in, then write at once
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[450, 400], [650, 400]]) });
  for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp([[450 - i * 8, 400], [650 + i * 8, 400]]) }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(30);
  await line(300, 300, 400, 120);
  await snap('2-zoom-e-scrivi');
  // scroll fast, write at once
  await page.mouse.move(550, 450);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(10); }
  await line(250, 500, 300, -150);
  await snap('3-scorri-e-scrivi');
  // eraser
  const g = await page.getByRole('button', { name: /Gomma/ }).all();
  await g[0].click(); await page.waitForTimeout(300);
  if (await page.locator('.sheet, .tool-editor').count()) await page.keyboard.press('Escape');
  await line(200, 300, 500, 80, 40);
  await snap('4-gomma');
  await page.keyboard.press('Control+z');
  await snap('5-annulla');
  // pinch out a lot, back, and scroll up
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[300, 400], [800, 400]]) });
  for (let i = 1; i <= 15; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp([[300 + i * 15, 400], [800 - i * 15, 400]]) }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await snap('6-rimpicciolito');
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(10); }
  await snap('7-scorri-su');
  await browser.close();
  return { shots, errors };
}
(async () => {
  const on = await run(true), off = await run(false);
  const { chromium } = require('playwright');
  const b = await chromium.launch(); const p = await b.newPage();
  for (const k of Object.keys(on.shots)) {
    const d = await p.evaluate(async ([a, c]) => {
      const img = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height; const x = cv.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
      const A = await img(a), C = await img(c), W = 1100, H = A.length / 4 / W;
      // The page may end one pixel apart after a pinch (the zoom's own rounding, also with the worker off twice): for a shifted comparison only the pages are compared (bars stay still).
      let best = Infinity;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { let n = 0; for (let y = dy ? 110 : 1; y < (dy ? H - 130 : H - 1); y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4, j = ((y + dy) * W + x + dx) * 4; if (Math.abs(A[i] - C[j]) + Math.abs(A[i + 1] - C[j + 1]) + Math.abs(A[i + 2] - C[j + 2]) > 60) n++; } best = Math.min(best, n); }
      return [best, A.length / 4];
    }, [on.shots[k], off.shots[k]]);
        ok(d[0] < d[1] * 0.002, `${k}: pixel diversi ${d[0]} su ${d[1]}`);
  }
  ok(!on.errors.length && !off.errors.length, 'nessun errore ' + on.errors.concat(off.errors).slice(0, 3).join(' | '));
  await b.close();
})();
