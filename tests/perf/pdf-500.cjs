// Misura (1.9.07): PDF di 500 pagine (crea /tmp/perf/big.pdf con pdf-lib): scorrimento, zoom con due dita, griglia. MODE=scroll|pinch|grid, PROF=1, TRACE=1, CV=1
const { chromium } = require('playwright');
(async () => {
  const PORT = process.env.PORT || 4499, CPU = +(process.env.CPU || 4), MODE = process.env.MODE || 'all';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, deviceScaleFactor: 1.5 }); const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.addInitScript(() => { if (sessionStorage.getItem('_i')) return; sessionStorage.setItem('_i', '1'); const s = { newsOn: '0', newsSeen: '1.9.06', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' }; for (const k in s) localStorage.setItem(k, s[k]); });
  await p.goto(`http://localhost:${PORT}/`); await p.waitForTimeout(1500); await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('penCases')); t.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(t)); }); await p.reload(); await p.waitForTimeout(1500);
  await p.setInputFiles('input[type=file][accept*="pdf"]', '/tmp/perf/big.pdf'); await p.waitForTimeout(8000);
  await p.getByRole('button', { name: 'Conferma' }).click().catch(() => {}); await p.waitForTimeout(2000); if (!(await p.$('.ink-topbar'))) { await p.click('.card', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(3000); }
  await p.waitForTimeout(2000);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await p.evaluate(() => { window.__cv = new Map(); const P = CanvasRenderingContext2D.prototype; for (const m of ['drawImage', 'clearRect', 'fillRect', 'putImageData', 'stroke', 'fill']) { const o = P[m]; P[m] = function (...a) { if (window.__cvOn) { const c = this.canvas; const k = (c.className || c.parentElement?.className || '?') + ' ' + c.width + 'x' + c.height + (c.isConnected ? '' : ' off'); const v = window.__cv.get(k) || {}; v[m] = (v[m] || 0) + 1; window.__cv.set(k, v); } return o.apply(this, a); }; }
    for (const pr of ['width', 'height']) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, pr); Object.defineProperty(HTMLCanvasElement.prototype, pr, { get: d.get, set(v) { if (window.__cvOn && this.isConnected) { const k = 'SET ' + pr + ' ' + (this.className || this.parentElement?.className); window.__cv.set(k, (window.__cv.get(k) || 0) + 1); } d.set.call(this, v); } }); } });
  const meter = async (label, fn) => {
    await p.evaluate(() => { window.__cvOn = true; window.__cv.clear(); });
    await p.evaluate(() => { window.__f = []; window.__stop = false; let l = performance.now(); const f = (t) => { window.__f.push(t - l); l = t; if (!window.__stop) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    if (process.env.TRACE) await b.startTracing(p, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'v8'] });
    if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    await fn();
    if (process.env.PROF) { const prof = (await cdp.send('Profiler.stop')).profile; const self = new Map(); const byId = new Map(prof.nodes.map((n) => [n.id, n])); const parent = new Map(); prof.nodes.forEach((n) => (n.children || []).forEach((c) => parent.set(c, n.id)));
      const tot = new Map();
      prof.samples.forEach((id, i) => { const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) || 0) + (prof.timeDeltas[i] || 0));
        const seen = new Set(); let x = id; while (x) { const m = byId.get(x); const kk = `${m.callFrame.functionName || '(anon)'} ${m.callFrame.url.split('/').pop()}:${m.callFrame.lineNumber}`; if (!seen.has(kk)) { seen.add(kk); tot.set(kk, (tot.get(kk) || 0) + (prof.timeDeltas[i] || 0)); } x = parent.get(x); } });
      console.log('SELF\n' + [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`).join('\n'));
      console.log('TOTAL\n' + [...tot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`).join('\n')); }
    if (process.env.TRACE) { const buf = await b.stopTracing(); const ev = JSON.parse(buf.toString()).traceEvents;
      const main = new Map(); for (const e of ev) if (e.name === 'thread_name' && e.args.name === 'CrRendererMain') main.set(e.pid + ':' + e.tid, 1);
      const agg = new Map(); for (const e of ev) { if (e.ph !== 'X' || !main.has(e.pid + ':' + e.tid)) continue; agg.set(e.name, (agg.get(e.name) || 0) + (e.dur || 0)); }
      console.log([...agg.entries()].sort((a, c) => c[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(6)} ms ${k}`).join('\n')); }
    const f = (await p.evaluate(() => { window.__stop = true; return window.__f; })).slice(2);
    if (process.env.CV) console.log(await p.evaluate(() => { window.__cvOn = false; return JSON.stringify([...window.__cv.entries()].slice(0, 30)); }));
    const avg = f.reduce((a, c) => a + c, 0) / f.length;
    console.log(label, JSON.stringify({ fps: Math.round(1000 / avg), worst: Math.round(Math.max(...f)), over32: f.filter((x) => x > 32).length, frames: f.length }));
  };
  if (MODE === 'all' || MODE === 'scroll') await meter('pdf scorrimento veloce', () => cdp.send('Input.synthesizeScrollGesture', { x: 640, y: 500, yDistance: -15000, speed: 6000, gestureSourceType: 'touch' }));
  if (MODE === 'all' || MODE === 'pinch') await meter('pdf zoom due dita', async () => { await cdp.send('Input.synthesizePinchGesture', { x: 640, y: 400, scaleFactor: 2, relativeSpeed: 400, gestureSourceType: 'touch' }); await cdp.send('Input.synthesizePinchGesture', { x: 640, y: 400, scaleFactor: 0.5, relativeSpeed: 400, gestureSourceType: 'touch' }); });
  if (MODE === 'all' || MODE === 'grid') {
    await p.evaluate(() => dispatchEvent(new Event('page-grid'))); await p.waitForTimeout(1500);
    const g = await p.$('.grid-pages'); const bb = await g.boundingBox();
    await meter('griglia scorrimento veloce', () => cdp.send('Input.synthesizeScrollGesture', { x: bb.x + bb.width / 2, y: bb.y + bb.height - 50, yDistance: -20000, speed: 8000, gestureSourceType: 'touch' }));
    await p.waitForTimeout(1500);
    const t0 = Date.now(); await p.click('.page-grid header button[aria-label=Chiudi]', { timeout: 5000 }).catch((e) => console.log('chiudi', e.message)); console.log('chiudi ms', Date.now() - t0, 'griglia aperta?', !!(await p.$('.page-grid')));
  }
  await b.close();
})();
