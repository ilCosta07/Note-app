// 1.9.05, Ia: «Scorrimento libero della pagina non funziona» (1.9.04 build28 e dev).
// Causa: i margini laterali scritti sull'elemento (.ink-pages-inner, InkBlock.tsx, dal 1° dicembre) annullavano
// i margini larghi dello scorrimento libero (styles.css): di lato la pagina non andava mai oltre i suoi bordi.
// Build: npx vite build --mode test --outDir /tmp/b && npx vite preview --outDir /tmp/b --port 4199
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
process.env.NEWS = process.env.NEWS || '1.9.05';

async function openInk(W, H, free, touch = true) {
  const o = await open({ viewport: { width: W, height: H }, touch, ls: { gestures: JSON.stringify({ freeScroll: free }) } });
  await seed(o.page, { text: 0, ink: 1, pages: 2, spp: 5, pts: 30 });
  // Il dito scorre (come dopo aver usato la penna).
  await o.page.evaluate(() => { const s = JSON.parse(localStorage.getItem('penCases')); s.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(s)); });
  await o.page.reload(); await o.page.waitForTimeout(1200);
  await o.page.locator('article.card').first().click(); await o.page.waitForTimeout(1500);
  return o;
}
async function setZoom(page, z) {
  await page.locator('.tb.zoom').first().click(); await page.waitForTimeout(400);
  await page.locator('.zoom-num input').fill(String(z)); await page.locator('.zoom-num input').press('Enter'); await page.waitForTimeout(600);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
}
const state = (page) => page.evaluate(() => {
  const p = document.querySelector('.ink-pages'), s = document.querySelector('.ink-sheet').getBoundingClientRect();
  return { sl: Math.round(p.scrollLeft), max: p.scrollWidth - p.clientWidth, y: Math.round(scrollY), sheetL: Math.round(s.left), sheetR: Math.round(s.right), sheetT: Math.round(s.top) };
});
// Un dito che trascina (eventi touch veri: il browser scorre da sé).
async function drag(page, x, y, dx, dy, steps = 20) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (i * dx) / steps, y: y + (i * dy) / steps }] }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
}

async function touchDevices() {
  for (const [name, W, H] of [['tablet', 1280, 800], ['tablet verticale', 800, 1280], ['telefono', 390, 844]]) {
    for (const z of [100, 200]) {
      const { browser, page, errors } = await openInk(W, H, true);
      if (z !== 100) await setZoom(page, z);
      const a = await state(page);
      ok(a.max > W * 0.5, `${name} ${z}%: con lo scorrimento libero la pagina ha spazio di lato (${a.max}px)`);
      // Fino in fondo a destra e poi a sinistra: la pagina va oltre i suoi bordi.
      for (let i = 0; i < 6; i++) await drag(page, W / 2, H / 2, -W * 0.4, 0);
      const r = await state(page);
      ok(r.sl > a.sl && r.sheetR < W - W * 0.2, `${name} ${z}%: col dito il bordo destro della pagina entra nello schermo (${r.sheetR}/${W})`);
      for (let i = 0; i < 12; i++) await drag(page, W / 2, H / 2, W * 0.4, 0);
      const l = await state(page);
      ok(l.sheetL > W * 0.2, `${name} ${z}%: col dito il bordo sinistro della pagina entra nello schermo (${l.sheetL})`);
      // Su e giù.
      await drag(page, W / 2, H * 0.7, 0, -H * 0.4);
      const d = await state(page);
      ok(d.y > l.y, `${name} ${z}%: col dito la pagina scorre in giù (${l.y} → ${d.y})`);
      await page.screenshot({ path: `/tmp/libero-${name.replace(' ', '-')}-${z}.png` });
      ok(!errors.length, `${name} ${z}%: nessun errore ` + errors.join('|'));
      await browser.close();
    }
  }
}

async function withoutFree() {
  for (const [name, W, H] of [['tablet', 1280, 800], ['telefono', 390, 844]]) {
    const { browser, page } = await openInk(W, H, false);
    const a = await state(page);
    ok(a.max <= 6, `${name} 100% senza scorrimento libero: la pagina non si sposta di lato (${a.max})`);
    await setZoom(page, 200);
    for (let i = 0; i < 6; i++) await drag(page, W / 2, H / 2, -W * 0.4, 0);
    const r = await state(page);
    ok(Math.abs(r.sheetR - W) <= 2 && r.sl === r.max, `${name} 200% senza scorrimento libero: il bordo destro si ferma al bordo dello schermo (${r.sheetR}/${W})`);
    // Acceso dal pannello dello zoom senza riaprire la nota: lo spazio di lato arriva subito.
    await page.locator('.tb.zoom').first().click(); await page.waitForTimeout(400);
    await page.locator('.zoom-panel input.switch').last().check(); await page.waitForTimeout(600);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const f = await state(page);
    ok(f.max > r.max + W * 0.5, `${name}: acceso dal pannello, la pagina ha subito spazio di lato (${r.max} → ${f.max})`);
    await browser.close();
  }
}

async function penStillWrites() {
  const { browser, page } = await openInk(1280, 800, true);
  await setZoom(page, 200);
  const a = await state(page);
  const undoOff = () => page.locator('.ink-topbar button[aria-label^="Annulla"]').first().isDisabled();
  ok(await undoOff(), 'penna: prima di scrivere non c\'è niente da annullare');
  const cdp = await page.context().newCDPSession(page);
  // La penna sulla pagina scrive e non sposta la pagina.
  const pts = Array.from({ length: 15 }, (_, i) => ({ x: 500 + i * 10, y: 400 + Math.sin(i) * 10 }));
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0].x, y: pts[0].y, button: 'left', clickCount: 1, pointerType: 'pen' });
  for (const p of pts) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'left', buttons: 1, pointerType: 'pen' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pts[14].x, y: pts[14].y, button: 'left', clickCount: 1, pointerType: 'pen' });
  await page.waitForTimeout(800);
  const b = await state(page);
  ok(a.sl === b.sl && a.y === b.y, `penna: scrivendo la pagina resta ferma (${a.sl},${a.y} → ${b.sl},${b.y})`);
  ok(!(await undoOff()), 'penna: il tratto è stato scritto (Annulla attivo)');
  await browser.close();
}

async function pc() {
  const { browser, page, errors } = await openInk(1280, 800, true, false);
  await setZoom(page, 200);
  const a = await state(page);
  await page.mouse.move(640, 400);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(400, 0); await page.waitForTimeout(60); }
  await page.waitForTimeout(400);
  const r = await state(page);
  ok(r.sheetR < 1280 - 200, `PC 200%: con la rotella di lato la pagina va oltre il bordo destro (${a.sheetR} → ${r.sheetR})`);
  await page.mouse.wheel(0, 500); await page.waitForTimeout(400);
  ok((await state(page)).y > r.y, 'PC 200%: la rotella scorre in giù');
  ok(!errors.length, 'PC: nessun errore ' + errors.join('|'));
  await browser.close();
}

// 1.9.06: un dito il cui «touchend» non arriva (l'elemento toccato è stato ricostruito mentre il dito si muoveva)
// restava per sempre tra i contatti come «mano appoggiata» e da lì ogni scorrimento con un dito era fermato.
async function lostTouch() {
  const W = 1280, H = 800;
  const { browser, page, errors } = await openInk(W, H, true);
  await page.evaluate(() => { const el = document.querySelector('.ink-sheet'); const t = new Touch({ identifier: 777, target: el, clientX: 600, clientY: 400 }); el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t], targetTouches: [t], changedTouches: [t] })); });
  await page.waitForTimeout(2000);
  const a = await state(page);
  await drag(page, W / 2, H * 0.7, 0, -300);
  const b = await state(page);
  ok(b.y > a.y + 100, `dito perso: dopo 2 s lo scorrimento col dito va ancora (${a.y} → ${b.y})`);
  await drag(page, W / 2, H / 2, -300, 0);
  const c = await state(page);
  ok(c.sl > b.sl + 100, `dito perso: anche di lato (${b.sl} → ${c.sl})`);
  // Due dita che toccano insieme restano un tocco a due dita (Annulla di base): il primo dito alzato non si perde.
  ok(!errors.length, 'dito perso: nessun errore ' + errors.join('|'));
  await browser.close();
}

// 1.9.06, Ia: «il foglio non si deve ricentrare, se lo muovo di lato deve restare lì». Riaprendo la nota il
// centraggio dello scorrimento libero (pensato per la prima apertura) riportava sempre il foglio in mezzo.
async function staysPut() {
  const W = 1280, H = 800;
  const { browser, page, errors } = await openInk(W, H, true);
  const a = await state(page);
  await drag(page, W / 2, H / 2, -350, 0);
  const b = await state(page);
  ok(b.sl > a.sl + 200, `resta lì: il foglio si sposta di lato (${a.sheetL} → ${b.sheetL})`);
  await page.waitForTimeout(3000);
  ok((await state(page)).sl === b.sl, 'resta lì: dopo 3 s il foglio non torna al centro');
  await page.goBack(); await page.waitForTimeout(1200);
  await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
  const c = await state(page);
  ok(Math.abs(c.sl - b.sl) <= 2, `resta lì: riaprendo la nota il foglio è dove l'avevo lasciato (${b.sheetL} → ${c.sheetL})`);
  // Spento e riacceso: allora sì, il foglio riparte dal centro.
  for (const on of [false, true]) {
    await page.locator('.tb.zoom').first().click(); await page.waitForTimeout(400);
    await page.locator('.zoom-panel input.switch').last().setChecked(on); await page.waitForTimeout(600);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  }
  const d = await state(page);
  ok(Math.abs(d.sl - d.max / 2) <= 2, `resta lì: riacceso l'interruttore, il foglio riparte dal centro (${d.sl}/${d.max})`);
  ok(!errors.length, 'resta lì: nessun errore ' + errors.join('|'));
  await browser.close();
}

(async () => { await staysPut(); await lostTouch(); if (process.env.SOLO) return; await touchDevices(); await withoutFree(); await penStillWrites(); await pc(); })();
