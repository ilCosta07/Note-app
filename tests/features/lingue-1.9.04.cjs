// Prove della 1.9.04 «solo italiano»: niente passo della lingua al primo avvio, niente scheda Lingua, una vecchia scelta di lingua non cambia nulla. Serve la build `--mode test` servita con `vite preview --port 4299`.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  // 1) Prima apertura: niente passo della lingua, si parte da "come scrivi".
  let ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); let p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('quoteOn', '0'); } });
  await p.goto('http://localhost:4299/'); await p.waitForTimeout(2500);
  const ob = await p.locator('.onboard').innerText().catch(() => '');
  ok(/Con la penna/.test(ob), 'primo avvio: il primo passo è "come scrivi"');
  ok(!/Scegli la lingua/.test(ob), 'primo avvio: nessuna scelta della lingua');
  ok(await p.locator('.ob-dots span').count() === 4, 'primo avvio: 4 passi');
  await p.screenshot({ path: '/tmp/lt/primo-avvio.png' });
  await ctx.close();
  // 2) Chi aveva scelto l'inglese: l'app resta in italiano.
  ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' }); p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  const reqs = []; p.on('request', (r) => reqs.push(r.url())); globalThis.__reqs = reqs;
  await p.addInitScript(() => { for (const [k, v] of Object.entries({ newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'en' })) if (!sessionStorage.getItem('y')) localStorage.setItem(k, v); sessionStorage.setItem('y', '1'); });
  await p.goto('http://localhost:4299/'); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => document.documentElement.lang) === 'it', 'html lang = it anche con lingua inglese scelta prima');
  ok(await p.evaluate(() => localStorage.getItem('lang')) === null, 'la vecchia scelta della lingua è dimenticata');
  { const bad = reqs.filter((u) => /lang-keys|\/lang\//.test(u)); ok(!bad.length, 'nessun file di lingua caricato ' + bad.join(' ')); }
  const body = await p.locator('body').innerText();
  ok(/Impostazioni|Note|Cerca/.test(body), 'testi in italiano');
  // Impostazioni → Aspetto: nessuna scheda Lingua.
  await p.evaluate(() => { location.hash = '#settings'; });
  const set = p.getByRole('button', { name: /Impostazioni/ }).first();
  if (await set.count()) await set.click().catch(() => {});
  await p.waitForTimeout(1000);
  const asp = p.getByText('Aspetto', { exact: true }).first();
  if (await asp.count()) await asp.click().catch(() => {});
  await p.waitForTimeout(800);
  const t = await p.locator('body').innerText();
  ok(/Tema/.test(t), 'impostazioni Aspetto aperte');
  ok(!/Lingua dell’app/.test(t) && !(await p.locator('#lingua').count()), 'nessuna scheda "Lingua dell’app"');
  await p.screenshot({ path: '/tmp/lt/aspetto.png' });
  // La ricerca nelle impostazioni non trova "lingua dell'app".
  ok(errs.length === 0, 'nessun errore: ' + errs.join(' | '));
  await b.close();
})();
