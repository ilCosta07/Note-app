// Misura (1.9.08): passata di gomma su una pagina molto piena. PORT=4199 SPP=5000 CPU=4 [MODE=stroke] [PROF=1] V=nome node tests/perf/gomma.cjs
const { chromium } = require('playwright'); const { seed } = require('../features/seed.cjs');
(async () => {
  const PORT = process.env.PORT, SPP = +process.env.SPP, MODE = process.env.MODE || 'area', CPU = +(process.env.CPU || 1);
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.07', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', wordCheck: '0' })) localStorage.setItem(k, v); globalThis.__hwMock = () => 'abc'; });
  await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(1500);
  await seed(page, { text: 0, ink: 1, pages: 1, spp: SPP, pts: 40, inkFirst: true });
  if (MODE === 'stroke') await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('penCases') || 'null'); const s = JSON.stringify(t).replaceAll('"eraseMode":"area"', '"eraseMode":"stroke"'); if (t) localStorage.setItem('penCases', s); });
  await page.reload(); await page.waitForTimeout(1200); await page.locator('article.card', { hasText: 'Mano 0' }).first().click(); await page.waitForTimeout(3500);
  await page.getByRole('button', { name: /Gomma/ }).first().click(); await page.waitForTimeout(300);
  if (await page.locator('.sheet, .tool-editor').count()) await page.keyboard.press('Escape');
  const mode = await page.evaluate(() => (localStorage.getItem('penCases') || '').match(/"eraseMode":"(\w+)"/)?.[1]);
  const cdp = await page.context().newCDPSession(page); if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const box = await page.locator('canvas').first().boundingBox();
  await page.evaluate(() => { window.__f = []; let l = performance.now(); const f = (t) => { __f.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); }
  const x0 = box.x + 100, y0 = Math.max(box.y, 0) + 200, t0 = Date.now();
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.evaluate(() => { __f.length = 0; });
  for (let i = 0; i < 60; i++) await page.mouse.move(x0 + i * 7, y0 + (i % 10) * 12);
  const mv = Date.now() - t0;
  const f = await page.evaluate(() => { const s = [...__f].sort((a, b) => a - b); return { frames: s.length, p50: Math.round(s[s.length >> 1]), p95: Math.round(s[Math.floor(s.length * .95)]), max: Math.round(s.at(-1)) }; });
  await page.evaluate(() => { __f.length = 0; }); await page.mouse.up(); await page.waitForTimeout(2500);
  const up = await page.evaluate(() => Math.round(Math.max(...__f)));
  if (process.env.PROF) { const { profile } = await cdp.send('Profiler.stop'); const self = {}, idx = {}; profile.nodes.forEach((n) => idx[n.id] = n); profile.samples.forEach((id, i) => { const c = idx[id].callFrame, k = c.functionName + ' ' + c.url.split('/').pop() + ':' + c.lineNumber + ':' + c.columnNumber; self[k] = (self[k] || 0) + profile.timeDeltas[i] / 1000; }); console.log(Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => '   ' + Math.round(v) + 'ms ' + k).join('\n')); }
  console.log(JSON.stringify({ v: process.env.V, SPP, mode, CPU, passata_ms: mv, ...f, alzando_max: up, errs: errs.length }));
  await b.close();
})();
