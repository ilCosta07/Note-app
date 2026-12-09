// «Impara la mia scrittura» (Impostazioni → Funzioni → Calcoli): spenta all'inizio, spiega dove restano i campioni,
// chiede ogni segno tre volte, si cancella. Poi un calcolo scritto con la stessa mano viene letto con i campioni.
// Servono: `npx vite --mode test --port 5199`.
const { chromium } = require('playwright');
const { write } = require('./handgen.cjs');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const shot = process.env.SHOTS || '/tmp/hg/shots';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1100, height: 850 } }); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.04', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v); window.desktop = { gemma: {} }; window.__hwMock = () => 'zzz'; });
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(2500);
  await p.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'funzioni' }))); await p.waitForTimeout(900);
  const opt = p.locator('label.opt', { hasText: 'Impara la mia scrittura' });
  ok(await opt.count() === 1, 'c\'è l\'opzione nelle impostazioni dei calcoli');
  ok(!(await opt.locator('input').isChecked()), 'spenta all\'inizio');
  const hint = await opt.innerText();
  ok(/solo su questo dispositivo/.test(hint) && /cancellarli/.test(hint), 'spiega dove restano i campioni e come si cancellano');
  await opt.scrollIntoViewIfNeeded();
  await opt.locator('input').check(); await p.waitForTimeout(300);
  ok(await p.locator('.myhand-canvas').count() === 1, 'accesa: chiede il primo segno');
  ok(/Scrivi\s*0/.test(await p.locator('.myhand-ask').innerText()), 'primo segno: 0');
  // Write each sign three times with the mouse (the same shapes as the test hand, scaled to the pad).
  const cv = p.locator('.myhand-canvas');
  const SIGNS = await p.evaluate(async () => (await import('/src/myhand.ts')).MY_SIGNS);
  let n = 0;
  for (const ch of SIGNS) for (let k = 0; k < 3; k++) {
    await p.locator('.myhand-pad').evaluate((e) => e.scrollIntoView({ block: 'center' })); const bb = await cv.boundingBox();
    const st = write(ch, { x: 0, y: 0, xh: 9, mess: 1, seed: 40 + k * 7 + n, tremor: 1, slant: 0.2 });
    const xs = st.flatMap((s) => s.pts.filter((_, i) => i % 3 === 0)), ys = st.flatMap((s) => s.pts.filter((_, i) => i % 3 === 1));
    const x0 = Math.min(...xs), y0 = Math.min(...ys), sz = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 1), k2 = (bb.width * 0.5) / sz;
    for (const s of st) {
      const pt = (i) => [bb.x + bb.width * 0.25 + (s.pts[i] - x0) * k2, bb.y + bb.height * 0.2 + (s.pts[i + 1] - y0) * k2];
      await p.mouse.move(...pt(0)); await p.mouse.down();
      for (let i = 3; i < s.pts.length; i += 3) await p.mouse.move(...pt(i));
      await p.mouse.up();
    }
    if (n === 0) await p.screenshot({ path: shot + '/mia-scrittura-1.png' });
    await p.getByRole('button', { name: 'Avanti' }).click();
    n++;
  }
  await p.waitForTimeout(300);
  ok(/Tutti i segni sono imparati/.test(await p.locator('.myhand-body').innerText()), 'tutti i segni imparati (' + n + ' campioni)');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('myhand') || '[]').length);
  ok(saved === SIGNS.length * 3, 'campioni salvati sul dispositivo: ' + saved);
  await p.screenshot({ path: shot + '/mia-scrittura-2.png' });
  // A calculation in the same hand is read with the samples (the mock reader would read it wrong on purpose).
  const read = await p.evaluate(async (raw) => {
    const tr = await import('/src/textrec.ts');
    const strokes = raw.map((s) => ({ tool: 'pen', color: '#000', size: 1.2, pressure: false, pts: s.pts }));
    return (await tr.recognizeMathInfo(strokes)).text;
  }, write('23+45=', { x: 60, y: 200, xh: 9, mess: 1, seed: 999, tremor: 1, slant: 0.2 }));
  ok(read.replace(/\s/g, '') === '23+45', 'calcolo letto con la propria scrittura: «' + read + '»');
  // Delete: confirm, everything removed, switch off.
  await p.getByRole('button', { name: /Cancella la mia scrittura/ }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /^Cancella$/ }).click(); await p.waitForTimeout(300);
  const after = await p.evaluate(() => [localStorage.getItem('myhand'), localStorage.getItem('myhandOn')]);
  ok(after[0] === null && after[1] === '0', 'cancellata: campioni tolti e funzione spenta');
  ok(!(await opt.locator('input').isChecked()), 'interruttore spento');
  ok(!errs.length, 'nessun errore della pagina ' + errs.join(' | '));
  await b.close();
})();
