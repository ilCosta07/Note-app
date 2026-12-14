// Build di prova su localhost:4199. Nella cartella serve foto.jpg (una foto grande, per esempio 4000x3000).
// SKIP=20 salta i primi movimenti (l'aggancio all'Orizzonte tiene ferma la rotazione nei primi 3 gradi).
// Misure di ingrandimento, spostamento e rotazione per ogni tipo di forma, su una pagina piena di scrittura.
// Uso: node misure.cjs [cpu=1|4] [tratti=600]
const { open } = require('./base.cjs'); const { seed } = require('./seed.cjs');
const CPU = +(process.argv[2] || 1), SPP = +(process.argv[3] || 600);
const setTool = (page, kind, extra = {}) => page.evaluate(([kind, extra]) => { const s = JSON.parse(localStorage.getItem('penCases')); const t = kind === 'pen' ? s.cases[0].tools[0] : s.shared.find((x) => x.kind === kind); Object.assign(t, extra); s.toolId = t.id; localStorage.setItem('penCases', JSON.stringify(s)); }, [kind, extra]);
const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r0 = (x) => (Number.isFinite(x) ? Math.round(x) : '—');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 800 }, ls: { newsOn: '0' } });
  await page.addInitScript(() => {
    const W = (globalThis.__lag = { on: false, moves: [], paints: [], frames: [] });
    const mark = () => { if (W.on) W.paints.push(performance.now()); };
    const di = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { const c = this.canvas; if (c.classList && c.classList.contains('ink-canvas')) mark(); return di.apply(this, a); };
    const st = CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke = function (...a) { if (this.canvas.classList && this.canvas.classList.contains('live')) mark(); return st.apply(this, a); };
    const fl = CanvasRenderingContext2D.prototype.fill;
    CanvasRenderingContext2D.prototype.fill = function (...a) { if (this.canvas.classList && this.canvas.classList.contains('live')) mark(); return fl.apply(this, a); };
    addEventListener('DOMContentLoaded', () => new MutationObserver(mark).observe(document.body, { attributes: true, attributeFilter: ['style', 'd', 'points', 'transform'], subtree: true }));
    addEventListener('pointermove', () => { if (W.on) W.moves.push(performance.now()); }, true);
    let last = 0; const tick = (t) => { if (W.on && last) W.frames.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  });
  await seed(page, { text: 0, ink: 1, pages: 1, spp: SPP, pts: 40 });
  const cdp = await page.context().newCDPSession(page);
  const cpu = (r) => cdp.send('Emulation.setCPUThrottlingRate', { rate: r });
  const reopen = async () => { await cpu(1); await page.reload(); await page.waitForTimeout(1500); if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click(); await page.waitForTimeout(2500); b = await page.locator('.ink-sheet').first().boundingBox(); };
  let b; await reopen();
  const P = (x, y) => [b.x + x * b.width / 800, b.y + y * b.width / 800];
  const start = () => page.evaluate(() => { const W = globalThis.__lag; W.moves = []; W.paints = []; W.frames = []; W.on = true; });
  const stop = () => page.evaluate(() => { const W = globalThis.__lag; W.on = false; return { moves: W.moves, paints: W.paints, frames: W.frames }; });
  const results = [];
  // Una scena: penna giù su `from`, 60 movimenti a ~120 Hz fino a `to`, su. Misura il ritardo tra ogni movimento e il
  // disegno successivo, i fotogrammi lunghi, quanto dopo l'alzata la pagina è a posto e se la figura «salta» alla fine.
  const scene = async (name, from, to, boxSel) => {
    if (!from) { results.push({ scena: name, esito: 'NON TROVATA' }); return; }
    await page.mouse.move(...from); await page.mouse.down();
    await cpu(CPU); await start();
    for (let i = 1; i <= 60; i++) { await page.mouse.move(from[0] + (to[0] - from[0]) * i / 60, from[1] + (to[1] - from[1]) * i / 60); await page.waitForTimeout(8); }
    const bx0 = boxSel ? await page.locator(boxSel).first().boundingBox().catch(() => null) : null;
    const up = await page.evaluate(() => performance.now());
    await page.mouse.up(); await page.waitForTimeout(1500);
    const d = await stop(); await cpu(1);
    const bx1 = boxSel ? await page.locator(boxSel).first().boundingBox().catch(() => null) : null;
    const lat = d.moves.slice(process.env.SKIP ? +process.env.SKIP : 0).map((m) => { const p = d.paints.find((t) => t >= m); return p === undefined ? NaN : p - m; }).filter(Number.isFinite);
    const settled = d.paints.filter((t) => t > up); const last = settled.length ? settled[settled.length - 1] - up : 0;
    const jump = bx0 && bx1 ? Math.round(Math.hypot(bx1.x - bx0.x, bx1.y - bx0.y) + Math.abs(bx1.width - bx0.width) + Math.abs(bx1.height - bx0.height)) : '—';
    const out = { scena: name, 'ritardo medio ms': r0(lat.reduce((a, x) => a + x, 0) / lat.length), 'ritardo p95 ms': r0(pct(lat, 0.95)), 'mosse senza disegno': d.moves.length - lat.length, 'fotogrammi >50ms': d.frames.filter((f) => f > 50).length, 'fotogramma max ms': r0(Math.max(...d.frames)), 'a posto dopo ms': r0(last), 'salto alla fine px': jump };
    results.push(out); console.log(JSON.stringify(out));
  };
  const c = async (sel) => { const r = await page.locator(sel).first().boundingBox().catch(() => null); return r && [r.x + r.width / 2, r.y + r.height / 2]; };
  const done = async () => { for (const s of ['.shape-tools button.done', '.graph-edit button.done']) if (await page.locator(s).count()) await page.locator(s).first().click(); await page.waitForTimeout(400); if (await page.locator('.sel-bar').count()) { await page.locator('.sel-bar button[aria-label="Fine selezione"]').click(); await page.waitForTimeout(300); } };
  const hand = async (pts) => { await setTool(page, 'pen'); await reopen(); await page.mouse.move(...P(...pts[0])); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(...P(...p)); await page.waitForTimeout(1000); await page.mouse.up(); await page.waitForTimeout(1500); return page.locator('.shape-edit').count(); };
  const shapeScenes = async (name) => {
    const hs = await page.locator('.shape-edit .shape-handle:not(.rotate):not(.bend)').all();
    const h = hs.length ? await hs[hs.length > 2 ? 2 : hs.length - 1].boundingBox() : null;
    await scene(name + ': ingrandita dalla maniglia', h && [h.x + h.width / 2, h.y + h.height / 2], h && [h.x + 140, h.y + 90], '.shape-edit .shape-body path');
    const body = await page.locator('.shape-edit .shape-body path').first().boundingBox().catch(() => null);
    const bp = body && [body.x + body.width / 2, body.y + 2];
    await scene(name + ': spostata', bp, bp && [bp[0] - 120, bp[1] + 70], '.shape-edit .shape-body path');
    const r = await c('.shape-edit .shape-handle.rotate');
    await scene(name + ': ruotata', r, r && [r[0] + 120, r[1] + 90], '.shape-edit .shape-body path');
    await done();
  };
  if (process.env.ONLY === 'items') globalThis.shapesOff = true;
  // Forme disegnate a mano e tenute ferme.
  const ring = (cx, cy, rx, ry) => { const a = []; for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; a.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } return a; };
  const rect = (x0, y0, x1, y1) => { const sq = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], a = []; for (let i = 0; i < 4; i++) for (let t = 0; t < 15; t++) a.push([sq[i][0] + (sq[i + 1][0] - sq[i][0]) * t / 15, sq[i][1] + (sq[i + 1][1] - sq[i][1]) * t / 15]); a.push(sq[4]); return a; };
  const shapes = [
    ['Rettangolo', rect(250, 250, 450, 380)], ['Ovale', ring(380, 320, 130, 70)], ['Cerchio', ring(380, 320, 90, 90)],
    ['Linea', Array.from({ length: 30 }, (_, i) => [250 + i * 8, 300 + i * 3])],
    ['Linea curva', Array.from({ length: 40 }, (_, i) => [250 + i * 7, 320 - 80 * Math.sin((i / 39) * Math.PI)])],
  ];
  for (const [name, pts] of (globalThis.shapesOff ? [] : shapes)) { const okE = await hand(pts); if (!okE) { results.push({ scena: name, esito: 'maniglie non aperte' }); continue; } await shapeScenes(name); }
  // Forma piena (riempimento)
  if (!globalThis.shapesOff && await hand(ring(380, 320, 130, 70))) { await page.locator('.shape-tools button', { hasText: 'Piena' }).first().click(); await page.waitForTimeout(800); await shapeScenes('Ovale pieno'); }
  // Grafico
  if (!globalThis.shapesOff) {
  await setTool(page, 'shapes', { shape: 'fn', fn: 'sin x', fnRange: 'pi2' }); await reopen();
  { const pts = [[150, 200], [330, 280], [500, 360]].map((p) => P(...p)); await page.mouse.move(...pts[0]); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(...p); await page.waitForTimeout(100); await page.mouse.up(); await page.waitForTimeout(1500);
    const g = await c('.graph-size'); await scene('Grafico: ingrandito', g, g && [g[0] + 120, g[1] + 60], '.graph-box');
    const gb = await page.locator('.graph-box').first().boundingBox().catch(() => null); const gp = gb && [gb.x + gb.width / 2, gb.y + 10];
    await scene('Grafico: spostato', gp, gp && [gp[0] - 120, gp[1] + 60], '.graph-box'); await done(); } }
  // Selezione col lazo, adesivo, immagine: maniglie del riquadro.
  const selScenes = async (name) => {
    const s = await c('.sel-handle.scale');
    const m = await c('.sel-box'); await scene(name + ': spostato', m, m && [m[0] - 140, m[1] + 60], '.sel-box');
    const r = await c('.sel-handle.rotate'); await scene(name + ': ruotato', r, r && [r[0] + 120, r[1] + 80], '.sel-box');
    await done();
  };
  await setTool(page, 'lasso'); await reopen();
  { const loop = ring(400, 280, 150, 100).map((p) => P(...p)); await page.mouse.move(...loop[0]); await page.mouse.down(); for (const p of loop.slice(1)) await page.mouse.move(...p); await page.mouse.up(); await page.waitForTimeout(1200); await selScenes('Lazo (scrittura)'); }
  for (const [name, act] of [['Adesivo', async () => page.locator('.stickers button').first().click()], ['Immagine', async () => page.locator('input[type=file]').first().setInputFiles('foto.jpg')]]) {
    await setTool(page, 'pen'); await reopen();
    await page.getByRole('button', { name: 'Inserisci', exact: true }).first().click(); await page.waitForTimeout(400); await act(); await page.waitForTimeout(2500);
    await selScenes(name);
  }
  console.log('RISULTATI cpu=' + CPU + ' ' + JSON.stringify(results));
  if (errors.length) console.log('ERRORI', errors.slice(0, 5));
  await browser.close();
})();
