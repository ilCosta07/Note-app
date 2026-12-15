// Misura (1.9.07): scorrimento veloce di una nota lunga, CPU rallentata (CPU=4). PORT=4199 node tests/perf/scorrimento-nota.cjs  [PROF=1]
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

(async () => {
  const PAGES = +(process.env.PAGES || 43);
  const { browser, page } = await open({ viewport: { width: 1280, height: 800 }, touch: true, ls: { newsSeen: '1.9.06' } });
  await seedFull(page, { id: 'perf', title: 'Perf', pages: PAGES, lines: 24, pts: 16 });
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('penCases')); t.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(t)); }); await page.reload(); await page.waitForTimeout(1500);
  await page.click('.card'); await page.waitForTimeout(3000);
  await page.evaluate(() => { window.__cur = []; Error.stackTraceLimit = 80; for (const P of [IDBObjectStore.prototype, IDBIndex.prototype]) { const o = P.openCursor; P.openCursor = function (...a) { window.__cur.push((this.name || '') + ' ' + new Error().stack.split('\n').slice(2, 80).filter((l) => !/boot-[^:]+:(9|10|11|12)\d{3}:/.test(l)).map((l) => l.trim().replace(/http:\/\/localhost:\d+\/assets\//, '')).join(' | ')); return o.apply(this, a); }; } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.CPU || 4) });
  if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
  await page.evaluate(() => { window.__f = []; let l = performance.now(); const f = (t) => { window.__f.push(t - l); l = t; if (!window.__stop) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const t0 = Date.now();
  await cdp.send('Input.synthesizeScrollGesture', { x: 640, y: 500, yDistance: -(+(process.env.DIST || 12000)), speed: +(process.env.SPEED || 6000), gestureSourceType: 'touch', repeatCount: 1 });
  const dur = Date.now() - t0;
  const f = await page.evaluate(() => { window.__stop = true; return window.__f; });
  console.log((await page.evaluate(() => window.__cur)).slice(0, 6).join('\n\n'));
  let prof;
  if (process.env.PROF) prof = (await cdp.send('Profiler.stop')).profile;
  const fr = f.slice(2); const avg = fr.reduce((a, b) => a + b, 0) / fr.length;
  console.log(JSON.stringify({ dur, frames: fr.length, fps: Math.round(1000 / avg), worst: Math.round(Math.max(...fr)), over32: fr.filter((x) => x > 32).length }));
  if (prof) {
    const self = new Map(); const byId = new Map(prof.nodes.map((n) => [n.id, n]));
    const dt = prof.timeDeltas; prof.samples.forEach((id, i) => { const n = byId.get(id); const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
    const parent = new Map(); prof.nodes.forEach((n) => (n.children || []).forEach((c) => parent.set(c, n.id)));
    for (const want of ['L10675']) { const n = prof.nodes.filter((x) => x.callFrame.lineNumber === 10675).sort((a, b) => b.hitCount - a.hitCount)[0]; if (!n) continue; const ch = []; let id = n.id; for (let i = 0; i < 14 && id; i++) { const m = byId.get(id); ch.push(`${m.callFrame.functionName || '(anon)'}:${m.callFrame.url.split('/').pop()}:${m.callFrame.lineNumber}`); id = parent.get(id); } console.log(want, '<-', ch.join(' <- ')); }
    console.log([...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`).join('\n'));
  }
  await browser.close();
})();
