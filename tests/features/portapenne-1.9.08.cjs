// 1.9.08 (Ia): portapenne con al massimo 15 strumenti, che scorre quando non entra nello schermo
// e i cui strumenti si mettono nell'ordine voluto (tieni premuto e trascina, oppure le frecce nelle opzioni).
// Build di prova servita su localhost:4199 (vite preview --outDir <build --mode test>).
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');

const rid = () => Math.random().toString(36).slice(2, 10);
const KINDS = ['pen', 'pencil', 'fountain', 'marker', 'brush', 'calligraphy', 'highlighter'];
const COLORS = ['ink', '#2a4a7f', '#9b3b33', '#43a047', '#e53935', '#1e88e5', '#f9a825', '#8e24aa'];
const cases = (n) => {
  const tools = Array.from({ length: n }, (_, i) => ({ id: 't' + i, kind: KINDS[i % KINDS.length], color: COLORS[i % COLORS.length], mm: 0.4 + (i % 3) * 0.2, pressure: true }));
  const shared = [{ id: 'er', kind: 'eraser', color: '', mm: 5, pressure: false, eraseMode: 'area' }, { id: 'la', kind: 'lasso', color: '', mm: 1, pressure: false }, { id: 'sh', kind: 'shapes', color: 'ink', mm: 0.4, pressure: false, shape: 'rect' }];
  return JSON.stringify({ cases: [{ id: 'c1', name: 'Appunti', spen: 'eraser', tools }], caseId: 'c1', toolId: 't0', prevToolId: null, recentColors: [], fingerDraws: true, shared, extra: null });
};
const ids = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('penCases')).cases[0].tools.map((t) => t.id));
const strip = (page) => page.evaluate(() => { const s = document.querySelector('.pencase .pc-tools'); return s && { sl: s.scrollLeft, st: s.scrollTop, sw: s.scrollWidth, cw: s.clientWidth, sh: s.scrollHeight, ch: s.clientHeight, cls: s.className, n: s.querySelectorAll('[data-tid]').length }; });
const openNote = async (page) => {
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 3, pts: 20 });
  await page.reload(); await page.waitForTimeout(1500);
  if (!(await page.locator('.ink-sheet').count())) await page.locator('article.card').first().click();
  await page.waitForTimeout(2000);
};

(async () => {
  // ---- Tablet: limite di 15 ----
  {
    const { browser, page, errors } = await open({ viewport: { width: 1280, height: 800 }, touch: true, ls: { penCases: cases(14), penCaseFloat: null } });
    await openNote(page);
    const pc = page.locator('.pencase').first();
    ok((await strip(page)).n === 14, 'tablet: 14 strumenti nel portapenne');
    await pc.locator('.pen-btn.add').click(); await page.waitForTimeout(400);
    await page.locator('.kind').first().click(); await page.waitForTimeout(500);
    ok((await ids(page)).length === 15, 'tablet: con «+» si arriva a 15');
    ok(await pc.locator('.pen-btn.add.full').count() === 1, 'tablet: «+» si spegne a 15');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await pc.locator('.pen-btn.add').click(); await page.waitForTimeout(500);
    const snack = await page.locator('.snack').textContent().catch(() => '');
    ok(/15 strumenti/.test(snack || ''), 'tablet: al 16° compare l’avviso: ' + snack);
    ok((await ids(page)).length === 15, 'tablet: niente 16° strumento');
    const r = await pc.boundingBox();
    ok(r.x >= 0 && r.x + r.width <= 1280, 'tablet: il portapenne con 15 strumenti sta nello schermo ' + JSON.stringify(r));
    // Le frecce nelle opzioni del portapenne cambiano l’ordine.
    const before = await ids(page);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await pc.locator('.pc-name').click(); await page.waitForTimeout(500);
    ok(/15 di 15/.test(await page.locator('.set-sub', { hasText: 'Strumenti' }).textContent()), 'opzioni: «Strumenti (15 di 15)»');
    await page.locator('.case-order-row').first().locator('button[aria-label="Sposta dopo"]').click(); await page.waitForTimeout(300);
    const after = await ids(page);
    ok(after[0] === before[1] && after[1] === before[0] && after.length === 15, 'opzioni: «Sposta dopo» scambia il primo e il secondo');
    ok(!errors.length, 'tablet: nessun errore ' + errors.join('|'));
    await browser.close();
  }
  // ---- Telefono: scorrimento e ordine trascinando ----
  {
    const { browser, page, errors } = await open({ viewport: { width: 390, height: 780 }, touch: true, ls: { penCases: cases(12), penCaseFloat: null } });
    await openNote(page);
    const pc = page.locator('.pencase').first();
    let s = await strip(page);
    ok(s.sw > s.cw + 1 && /scrolls/.test(await pc.getAttribute('class')), 'telefono: i 12 strumenti non entrano, la fila scorre ' + JSON.stringify(s));
    ok(/more-after/.test(s.cls) && !/more-before/.test(s.cls), 'telefono: sfumatura solo dal lato con altri strumenti');
    let box = await pc.boundingBox();
    const sr = await page.locator('.pencase .pc-tools').boundingBox();
    const y = sr.y + sr.height / 2;
    // Scorrere lungo il portapenne: si muovono gli strumenti, non il portapenne.
    await page.mouse.move(sr.x + sr.width - 20, y); await page.mouse.down();
    for (let i = 1; i <= 15; i++) { await page.mouse.move(sr.x + sr.width - 20 - i * 12, y + 1); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(300);
    s = await strip(page);
    const box2 = await pc.boundingBox();
    ok(s.sl > 100, 'telefono: la fila è scorsa di ' + s.sl + ' px');
    ok(Math.abs(box2.x - box.x) < 2 && Math.abs(box2.y - box.y) < 2, 'telefono: il portapenne è rimasto fermo');
    ok(/more-before/.test(s.cls), 'telefono: ora c’è la sfumatura anche all’inizio');
    ok((await page.evaluate(() => JSON.parse(localStorage.getItem('penCases')).toolId)) === 't0', 'telefono: lo scorrimento non ha scelto uno strumento');
    // La rotella scorre la fila.
    await page.mouse.move(sr.x + sr.width / 2, y); await page.mouse.wheel(0, -400); await page.waitForTimeout(200);
    ok((await strip(page)).sl === 0, 'telefono: la rotella riporta la fila all’inizio');
    // Trascinare di traverso sposta il portapenne.
    await page.mouse.move(sr.x + sr.width / 2, y); await page.mouse.down();
    for (let i = 1; i <= 15; i++) { await page.mouse.move(sr.x + sr.width / 2 + 1, y - i * 12); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(400);
    box = await pc.boundingBox();
    ok(box.y < box2.y - 100, 'telefono: trascinato in su il portapenne si sposta');
    // Tenere premuto e trascinare: lo strumento cambia posto.
    const order0 = await ids(page);
    const b0 = await page.locator('.pc-tools [data-tid="t0"]').boundingBox();
    const b3 = await page.locator('.pc-tools [data-tid="t3"]').boundingBox();
    await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2); await page.mouse.down();
    await page.waitForTimeout(650);
    ok(await page.locator('.pc-tools.sorting [data-tid="t0"].lifted').count() === 1, 'telefono: tenuto premuto lo strumento si solleva');
    for (let i = 1; i <= 20; i++) { await page.mouse.move(b0.x + b0.width / 2 + i * (b3.x + b3.width * 0.75 - b0.x - b0.width / 2) / 20, b0.y + b0.height / 2); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(400);
    const order1 = await ids(page);
    ok(order1.indexOf('t0') === 3 && order1.filter((x) => x !== 't0').join() === order0.filter((x) => x !== 't0').join(), 'telefono: t0 spostato al 4° posto: ' + order1.slice(0, 5).join(','));
    ok(await page.locator('.pc-tools [style*="translate"]').count() === 0 && await page.locator('.pc-tools.sorting').count() === 0, 'telefono: dopo il rilascio niente resta sollevato');
    ok((await page.evaluate(() => JSON.parse(localStorage.getItem('penCases')).toolId)) === 't0', 'telefono: il rilascio non ha cambiato lo strumento scelto');
    // Spostare fino in fondo: la fila scorre da sola vicino al bordo.
    const bt = await page.locator('.pc-tools [data-tid="t1"]').boundingBox();
    const srr = await page.locator('.pencase .pc-tools').boundingBox();
    await page.mouse.move(bt.x + bt.width / 2, bt.y + bt.height / 2); await page.mouse.down(); await page.waitForTimeout(650);
    for (let i = 1; i <= 10; i++) { await page.mouse.move(bt.x + bt.width / 2 + i * (srr.x + srr.width - 6 - bt.x - bt.width / 2) / 10, bt.y + bt.height / 2); await page.waitForTimeout(16); }
    await page.waitForTimeout(1500);
    await page.mouse.up(); await page.waitForTimeout(400);
    const order2 = await ids(page);
    ok(order2[order2.length - 1] === 't1', 'telefono: portato al bordo, scorre da solo e finisce in fondo: ' + order2.join(','));
    ok(!errors.length, 'telefono: nessun errore ' + errors.join('|'));
    await browser.close();
  }
  // ---- Tablet basso, portapenne in verticale con 15 strumenti: scorre in verticale ----
  {
    const { browser, page, errors } = await open({ viewport: { width: 1000, height: 560 }, touch: true, ls: { penCases: cases(15), penCaseFloat: JSON.stringify({ x: 8, y: 80, vertical: true, tips: 'right' }) } });
    await openNote(page);
    const pc = page.locator('.pencase').first();
    const r = await pc.boundingBox();
    ok(/vertical/.test(await pc.getAttribute('class')), 'verticale: il portapenne è in piedi');
    ok(r.y >= 0 && r.y + r.height <= 560, 'verticale: sta tutto nello schermo ' + JSON.stringify(r));
    let s = await strip(page);
    ok(s.sh > s.ch + 1, 'verticale: la colonna scorre ' + JSON.stringify(s));
    ok(await pc.locator('.pen-btn.add').isVisible(), 'verticale: «+» e «Riduci» restano visibili');
    const sr = await page.locator('.pencase .pc-tools').boundingBox();
    await page.mouse.move(sr.x + sr.width / 2, sr.y + sr.height - 20); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(sr.x + sr.width / 2 + 1, sr.y + sr.height - 20 - i * 12); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(300);
    s = await strip(page);
    const r2 = await pc.boundingBox();
    ok(s.st > 60 && Math.abs(r2.y - r.y) < 2, 'verticale: trascinando in su scorre la colonna (' + s.st + ' px), il portapenne resta');
    ok(!errors.length, 'verticale: nessun errore ' + errors.join('|'));
    await browser.close();
  }
})();
