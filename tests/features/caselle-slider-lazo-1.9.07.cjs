// Build di prova servita su localhost:4199 (vite preview). Uso: NEWS=1.9.06 node caselle-slider-lazo-1.9.07.cjs
// 1. Caselle di testo: la tastiera di Android (composizione della parola) e la scrittura veloce non perdono lettere,
//    anche con il processore rallentato e quando l'app riscrive la casella in ritardo; svuotare dopo Invio funziona.
// 2. Slider: scala lineare, il cursore resta sotto il dito, trascinamento lento allontanando il dito, − e +.
// 3. Lazo: slider di dimensione e di spessore, «Ripassa con una penna del portapenne».
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 1800 } }); // the whole sheet on screen: the lasso reaches every stroke
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 6, pts: 30 });
  await page.reload(); await page.waitForTimeout(1500);
  const cdp = await page.context().newCDPSession(page);
  const btn = (n) => page.getByRole('button', { name: n, exact: true }).first();
  const db = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { res(r.result[0]); q.result.close(); }; }; }));
  /** Like Gboard: each letter updates the composition of the word, the word is committed at the space. */
  const ime = async (text) => { for (const w of text.split(/(?<= )/)) { let c = ''; for (const ch of w.trimEnd()) { c += ch; await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length }); } await cdp.send('Input.insertText', { text: w }); } };

  // ---------------- 1. Caselle di testo ----------------
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'dati' }))); await page.waitForTimeout(1500);
  const mail = page.locator('input[type=email]');
  await mail.click(); await ime('mario.rossi@gmail.com');
  ok(await mail.inputValue() === 'mario.rossi@gmail.com', 'email scritta con la tastiera che compone le parole, CPU 6x (' + await mail.inputValue() + ')');
  await mail.fill(''); await mail.pressSequentially('anna.bianchi@libero.it', { delay: 0 });
  ok(await mail.inputValue() === 'anna.bianchi@libero.it', 'email scritta velocissima, CPU 6x');
  const pw = page.locator('.login input[type=password]');
  await pw.click(); await ime('segreta123');
  ok(await pw.inputValue() === 'segreta123', 'password con la tastiera che compone');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.goBack(); await page.waitForTimeout(800);

  await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const title = page.locator('input.title');
  await title.click(); await title.press('Control+a'); await ime('Lezione di fisica sulle forze');
  ok(await title.inputValue() === 'Lezione di fisica sulle forze', 'titolo della nota scritto con la tastiera che compone, CPU 6x');
  await page.waitForTimeout(2500);
  // Un'altra parte dell'app rilegge la nota mentre si sta ancora scrivendo: prima la rilettura (in ritardo)
  // rimetteva il titolo vecchio e le lettere appena scritte sparivano.
  await page.evaluate(() => {
    const el = document.querySelector('input.title');
    const setV = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    dispatchEvent(new CustomEvent('note-updated', { detail: document.querySelector('[data-note]')?.getAttribute('data-note') }));
    for (const w of [' e', ' e l', ' e le', ' e le leve']) { setV.call(el, el.value.replace(/( e.*)?$/, w)); el.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  await page.waitForTimeout(1500);
  ok(await title.inputValue() === 'Lezione di fisica sulle forze e le leve', 'titolo intatto se la nota viene riletta mentre si scrive (' + await title.inputValue() + ')');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.waitForTimeout(3000);
  ok((await db()).title === 'Lezione di fisica sulle forze e le leve', 'titolo salvato per intero');
  // Una casella che l'app svuota da sola (etichetta aggiunta con Invio) si svuota davvero.
  await btn('Altre azioni').click(); await page.waitForTimeout(300); await btn('Etichette').click(); await page.waitForTimeout(400);
  const tag = page.getByPlaceholder('Nuova etichetta');
  await tag.click(); await ime('fisica'); await tag.press('Enter'); await page.waitForTimeout(400);
  ok(await tag.inputValue() === '' && await page.locator('.panel.tags .chip').filter({ hasText: 'fisica' }).count() === 1, 'etichetta aggiunta con Invio e casella svuotata');
  await tag.click(); await ime('meccanica'); await tag.press('Enter'); await page.waitForTimeout(400);
  ok(await tag.inputValue() === '' && await page.locator('.panel.tags .chip').count() === 2, 'seconda etichetta aggiunta, casella di nuovo vuota');
  await page.keyboard.press('Escape'); await page.mouse.click(640, 120); await page.waitForTimeout(300);

  // ---------------- 2. Slider ----------------
  await btn('Penna a sfera').click(); await page.waitForTimeout(600);
  const sl = page.locator('[role=slider][aria-label="Spessore"]');
  const r = await sl.boundingBox(); const cy = r.y + r.height / 2, x0 = r.x + 11, w = r.width - 22;
  const val = async () => +(await sl.getAttribute('aria-valuenow'));
  const thumbX = () => page.locator('[role=slider][aria-label="Spessore"] .sl-thumb').evaluate((e) => { const b = e.getBoundingClientRect(); return b.x + b.width / 2; });
  // Linearità: posizioni equidistanti danno valori equidistanti (0,1–20 mm).
  const vals = [];
  for (let i = 0; i <= 10; i++) { await page.mouse.click(x0 + w * i / 10, cy); await page.waitForTimeout(80); vals.push(await val()); }
  const diffs = vals.slice(1).map((v, i) => v - vals[i]);
  ok(Math.max(...diffs) - Math.min(...diffs) <= 0.051, 'scala lineare: ogni decimo del binario vale lo stesso (' + vals.join(' ') + ')');
  // Il cursore segue il dito senza salti.
  await page.mouse.move(x0 + w * 0.1, cy); await page.mouse.down();
  let worst = 0, back = 0, prev = -1;
  for (let i = 1; i <= 60; i++) { const x = x0 + w * (0.1 + 0.8 * i / 60); await page.mouse.move(x, cy); const tx = await thumbX(); worst = Math.max(worst, Math.abs(tx - x)); const v = await val(); if (v < prev) back++; prev = v; }
  await page.mouse.up(); await page.waitForTimeout(200);
  ok(worst < 1.5, 'il cursore resta sotto il dito (scarto massimo ' + worst.toFixed(2) + ' px)');
  ok(back === 0, 'il valore non torna mai indietro andando avanti');
  const tool = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('penCases')); return s.cases.flatMap((c) => c.tools).concat(s.shared || []).find((t) => t.id === s.toolId); });
  ok(Math.abs((await tool()).mm - prev) < 0.001, 'lo spessore della penna è quello mostrato (' + (await tool()).mm + ' mm)');
  // Trascinamento lento: col dito lontano dal binario lo stesso movimento cambia molto meno.
  const dragBy = async (dy) => { await page.mouse.click(x0 + w * 0.5, cy); await page.waitForTimeout(80); const a = await val(); await page.mouse.move(x0 + w * 0.5, cy); await page.mouse.down(); await page.mouse.move(x0 + w * 0.5, cy + dy, { steps: 4 }); await page.mouse.move(x0 + w * 0.5 + 100, cy + dy, { steps: 10 }); const fine = await page.locator('.sl-fine').count(); await page.mouse.up(); await page.waitForTimeout(100); return { d: (await val()) - a, fine }; };
  const n0 = await dragBy(0), n1 = await dragBy(60), n2 = await dragBy(-130);
  ok(n1.d > 0 && Math.abs(n1.d - n0.d / 4) <= 0.1 && n1.fine === 1, 'dito a 60 px dal binario: 4 volte più lento, con l’avviso «Preciso» (' + n0.d.toFixed(2) + ' → ' + n1.d.toFixed(2) + ')');
  ok(n2.d > 0 && Math.abs(n2.d - n0.d / 10) <= 0.06, 'dito a 130 px: 10 volte più lento (' + n2.d.toFixed(2) + ')');
  // − e +
  const v0 = await val();
  await page.locator('.slider-row:has([aria-label="Spessore"]) .sl-step[aria-label="Più"]').click(); await page.waitForTimeout(100);
  const v1 = await val();
  await page.locator('.slider-row:has([aria-label="Spessore"]) .sl-step[aria-label="Meno"]').click(); await page.waitForTimeout(100);
  ok(Math.abs(v1 - v0 - 0.05) < 1e-6 && Math.abs((await val()) - v0) < 1e-6, '+ e − cambiano di un passo (0,05 mm)');
  const pl = page.locator('.slider-row:has([aria-label="Spessore"]) .sl-step[aria-label="Più"]');
  const pb = await pl.boundingBox(); await page.mouse.move(pb.x + 16, pb.y + 16); await page.mouse.down(); await page.waitForTimeout(1000); await page.mouse.up();
  ok((await val()) - v0 > 0.3, '+ tenuto premuto continua a salire (' + v0 + ' → ' + await val() + ')');
  // Tastiera
  await sl.focus(); const k0 = await val(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  ok(Math.abs((await val()) - k0 - 0.1) < 1e-6, 'le frecce della tastiera spostano di un passo');
  await btn('Chiudi').click().catch(() => page.keyboard.press('Escape')); await page.waitForTimeout(400);
  // Un aggiornamento per fotogramma al massimo (prima la pagina rifaceva tutto a ogni movimento).
  await btn('Penna a sfera').click(); await page.waitForTimeout(600);
  const calls = await page.evaluate(async () => {
    let n = 0; const orig = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (k, v) => { if (k === 'penCases') n++; orig(k, v); };
    const el = document.querySelector('[role=slider][aria-label="Spessore"]'); const b = el.getBoundingClientRect();
    const ev = (t, x) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 7, clientX: x, clientY: b.y + b.height / 2, button: 0, buttons: t === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', b.x + 20);
    for (let i = 0; i < 40; i++) ev('pointermove', b.x + 20 + i * 5);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const during = n; ev('pointerup', b.x + 220); localStorage.setItem = orig; return during;
  });
  ok(calls <= 3, '40 movimenti in un fotogramma = ' + calls + ' aggiornamenti della penna');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);

  // ---------------- 3. Lazo ----------------
  const sheet = await page.locator('.ink-sheet').first().boundingBox();
  await btn('Lazo (seleziona)').click(); await page.waitForTimeout(300);
  await page.mouse.move(sheet.x + 5, sheet.y + 5); await page.mouse.down();
  for (const [fx, fy] of [[0.99, 0.005], [0.99, 0.99], [0.005, 0.99], [0.005, 0.005]]) await page.mouse.move(sheet.x + sheet.width * fx, sheet.y + sheet.height * fy, { steps: 12 });
  await page.mouse.up(); await page.waitForTimeout(600);
  ok(await page.locator('.sel-box').count() === 1, 'lazo: scrittura selezionata');
  const before = await db(); const strokes0 = before.blocks[0].pages[0].strokes;
  const bb = (ss) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const s of ss) for (let i = 0; i < s.pts.length; i += 3) { a = Math.min(a, s.pts[i]); b = Math.min(b, s.pts[i + 1]); c = Math.max(c, s.pts[i]); d = Math.max(d, s.pts[i + 1]); } return { w: c - a, h: d - b }; };
  await btn('Dimensione e ordine').click(); await page.waitForTimeout(300);
  const ss = page.locator('[role=slider][aria-label="Dimensione della selezione"]');
  await page.screenshot({ path: require('os').tmpdir() + '/lazo-dimensione-1.9.07.png' });
  ok(await ss.count() === 1 && +(await ss.getAttribute('aria-valuenow')) === 100, 'lazo: slider della dimensione, parte da 100%');
  const sb = await ss.boundingBox(); const sw = sb.width - 22, sx = (p) => sb.x + 11 + sw * (p - 10) / 490;
  await page.mouse.move(sx(100), sb.y + sb.height / 2); await page.mouse.down();
  await page.mouse.move(sx(150), sb.y + sb.height / 2, { steps: 15 });
  await page.waitForTimeout(100);
  const live = await page.locator('.sel-box').boundingBox();
  await page.mouse.move(sx(150), sb.y + sb.height / 2 + 120, { steps: 4 });
  await page.mouse.move(sx(150) + 49, sb.y + sb.height / 2 + 120, { steps: 10 });
  const pct = +(await ss.getAttribute('aria-valuenow'));
  await page.mouse.up(); await page.waitForTimeout(1500);
  const full = 49 * 490 / sw, slow = full / 10;
  ok(Math.abs(pct - 150 - slow) <= 1.5, 'lazo: con il dito lontano 49 px valgono ' + (pct - 150) + ' punti invece di ' + Math.round(full) + ' (' + pct + '%)');
  const after = await db(); const k = bb(after.blocks[0].pages[0].strokes).w / bb(strokes0).w;
  ok(Math.abs(k - pct / 100) < 0.02, 'lazo: la scrittura diventa grande ' + pct + '% (' + (k * 100).toFixed(1) + '%)');
  ok(live && live.width > 10, 'lazo: anteprima mentre si trascina');
  await btn('Annulla').click().catch(() => {}); await page.waitForTimeout(800);

  ok(Math.abs(bb((await db()).blocks[0].pages[0].strokes).w / bb(strokes0).w - 1) < 0.01, 'lazo: Annulla riporta la dimensione di prima');
  // Spessore e penne del portapenne
  if (!(await page.locator('.sel-box').count())) {
    if (await btn('Lazo (seleziona)').isVisible().catch(() => false)) { await btn('Lazo (seleziona)').click(); await page.waitForTimeout(300); }
    await page.mouse.move(sheet.x + 5, sheet.y + 5); await page.mouse.down();
    for (const [fx, fy] of [[0.99, 0.005], [0.99, 0.99], [0.005, 0.99], [0.005, 0.005]]) await page.mouse.move(sheet.x + sheet.width * fx, sheet.y + sheet.height * fy, { steps: 12 });
    await page.mouse.up(); await page.waitForTimeout(600);
  }
  await btn('Colore, penna e spessore').click(); await page.waitForTimeout(300);
  const pens = page.locator('.sel-case-pens button');
  const caseTools = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('penCases')); return (s.cases.find((c) => c.id === s.caseId) || s.cases[0]).tools; });
  ok(await pens.count() === caseTools.filter((t) => ['pen', 'fountain', 'pencil', 'marker', 'calligraphy', 'brush', 'highlighter'].includes(t.kind)).length, 'lazo: le penne del portapenne in uso (' + await pens.count() + ')');
  const pick = caseTools.findIndex((t) => t.color === '#9b3b33');
  await pens.nth(pick).click(); await page.waitForTimeout(800);
  let st = (await db()).blocks[0].pages[0].strokes;
  // The save comes after a pause: under load it can take a few seconds.
  for (let i = 0; i < 12 && !st.every((s) => s.color === '#9b3b33'); i++) { await page.waitForTimeout(500); st = (await db()).blocks[0].pages[0].strokes; }
  ok(st.every((s) => s.tool === caseTools[pick].kind && s.color === '#9b3b33'), 'lazo: ripassata con la penna scelta (tipo e colore)');
  const size1 = st[0].size;
  ok(st.every((s) => Math.abs(s.size - size1) < 1e-6), 'lazo: anche lo spessore è quello della penna (' + size1 + ')');
  ok(await pens.nth(pick).evaluate((e) => e.classList.contains('on')), 'lazo: la penna usata è evidenziata');
  const ws = page.locator('[role=slider][aria-label="Spessore della selezione"]'); const wb = await ws.boundingBox();
  const wx = (p) => wb.x + 11 + (wb.width - 22) * (p - 10) / 490;
  await page.mouse.move(wx(100), wb.y + wb.height / 2); await page.mouse.down(); await page.mouse.move(wx(200), wb.y + wb.height / 2, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(800);
  const wp = +(await ws.getAttribute('aria-valuenow'));
  st = (await db()).blocks[0].pages[0].strokes;
  for (let i = 0; i < 12 && !st.every((s) => Math.abs(s.size - size1 * wp / 100) < 0.011); i++) { await page.waitForTimeout(500); st = (await db()).blocks[0].pages[0].strokes; }
  ok(Math.abs(wp - 200) <= 1 && st.every((s) => Math.abs(s.size - size1 * wp / 100) < 0.011) && st.every((s) => s.color === '#9b3b33'), 'lazo: slider dello spessore ' + wp + '% (colore della penna rimasto)');
  await page.screenshot({ path: require('os').tmpdir() + '/lazo-penne-1.9.07.png' });

  ok(errors.length === 0, 'nessun errore nella pagina' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})();
