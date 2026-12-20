// 1.9.08: «Cerca nella nota» non chiude più la tastiera (il campo tiene il fuoco mentre si scrive) e promemoria più pratici
// (aggiunta rapida dall'elenco, orari pronti, icone al posto dei pallini, trascinamento a un passo per fotogramma).
// Build: npx vite build --mode test --outDir /tmp/b && npx vite preview --outDir /tmp/b --port 4199
const { open, ok } = require('./base.cjs'); const { seed } = require('./seed.cjs');
const putNote = (page, n) => page.evaluate((n) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(n); tx.oncomplete = () => res(); }; }), n);
(async () => {
  // 1) Cerca: il fuoco resta nel campo a ogni lettera
  { const { browser, page, errors } = await open({ viewport: { width: 390, height: 844 }, touch: true });
    await putNote(page, { id: 'n1', title: 'Prova', blocks: [{ id: 'b1', type: 'text', text: 'cellula mitocondrio energia\nabc cellula ancora' }], tags: [], color: 'none', pinned: false, createdAt: 1, updatedAt: Date.now(), deletedAt: null, dirty: 0 });
    await page.reload(); await page.waitForTimeout(1200);
    await page.locator('article.card').first().click(); await page.waitForTimeout(1200);
    await page.keyboard.press('Control+f'); await page.waitForTimeout(400);
    let kept = true;
    for (const c of 'cell') { await page.keyboard.type(c); await page.waitForTimeout(450); kept = kept && await page.evaluate(() => document.activeElement?.classList.contains('find-input')); }
    ok(kept, 'Cerca: il campo tiene il fuoco (tastiera aperta) mentre si scrive');
    ok((await page.locator('.find-count').innerText()).trim() === '1 / 2', 'Cerca: 2 risultati per «cell»');
    await page.locator('.find-bar [aria-label="Successivo"]').click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.activeElement?.classList.contains('find-input')), 'Cerca: anche toccando la freccia il campo tiene il fuoco');
    ok((await page.locator('.find-count').innerText()).trim() === '2 / 2', 'Cerca: la freccia va al secondo');
    ok(!errors.length, 'Cerca: nessun errore ' + errors.join('|')); await browser.close(); }
  // 2) Promemoria
  { const { browser, page, errors } = await open({ viewport: { width: 1000, height: 800 } });
    await seed(page, { text: 0, ink: 1, pages: 3, spp: 40, pts: 40 });
    await page.reload(); await page.waitForTimeout(1200);
    await page.locator('article.card').first().click(); await page.waitForTimeout(2000);
    await page.locator('.bar button[aria-label], .ink-topbar button').first().waitFor();
    await page.evaluate(() => dispatchEvent(new Event('open-insert'))); await page.waitForTimeout(300);
    ok(!(await page.locator('.ins-marks i').count()), 'Promemoria: niente pallini colorati, solo icone');
    ok((await page.locator('.ins-marks svg').count()) >= 4, 'Promemoria: icone per i 4 tipi');
    ok(!(await page.locator('.stickers .sticker').count()), 'Inserisci: niente adesivi tipo emoji accanto ai promemoria');
    await page.locator('.ins-marks button').first().click(); await page.waitForTimeout(500);
    ok(await page.locator('.mark-pop').isVisible(), 'Promemoria: un nuovo promemoria apre il riquadro');
    ok((await page.locator('.mark-when .chip').count()) >= 3, 'Promemoria: orari pronti sempre visibili');
    await page.locator('.mark-pop textarea').fill('manca la slide 13');
    await page.locator('.mark-when .chip', { hasText: 'Domani alle 9' }).click(); await page.waitForTimeout(300);
    ok(/Domani/.test(await page.locator('.mark-when .mw-line b').innerText()), 'Promemoria: orario scelto mostrato in parole');
    // trascinamento
    const m = page.locator('[data-mark]').first(); await page.locator('.mark-pop .btn[aria-label="Chiudi"]').click(); await page.waitForTimeout(300);
    await m.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); const b = await m.boundingBox(); const cx = b.x + 15, cy = b.y + 15;
    await page.mouse.move(cx, cy); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(cx + i * 10, cy + i * 5); await page.mouse.up(); await page.waitForTimeout(900);
    const b2 = await m.boundingBox(); ok(Math.abs(b2.x - b.x - 100) < 3 && Math.abs(b2.y - b.y - 50) < 3, 'Promemoria: trascinato di 100,50 → ' + (b2.x - b.x) + ',' + (b2.y - b.y));
    ok(await page.locator('.mark-item .mark-bell').count() === 1, 'Promemoria: il segno con un orario ha il campanello');
    // elenco: aggiunta rapida
    await page.locator('[aria-label="Altre azioni"]').click(); await page.waitForTimeout(300);
    await page.locator('.note-menu button', { hasText: 'Promemoria' }).click(); await page.waitForTimeout(400);
    if (await page.locator('.marks-list').count()) {
      await page.locator('.ml-new input').fill('chiamare il prof'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
      ok(await page.locator('.ml-row').count() === 2, 'Elenco: aggiunta rapida col testo → 2 promemoria');
      ok(/Domani/.test(await page.locator('.ml-row').first().innerText()), 'Elenco: quello con l’orario in vista');
    } else ok(false, 'Elenco promemoria non aperto');
    ok(!errors.length, 'Promemoria: nessun errore ' + errors.join('|')); await page.screenshot({ path: '/tmp/t/marks.png' }); await browser.close(); }
})();
