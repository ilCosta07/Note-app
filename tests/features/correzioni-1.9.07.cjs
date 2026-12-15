// 1.9.07: prove delle correzioni dai giri sul tablet (utente novizio ed esperto, 14 dic 2026).
// Uso: build di prova servita su 4199 (npx vite build --mode test --outDir X; npx vite preview --outDir X --port 4199), poi node tests/features/correzioni-1.9.07.cjs
const b = require('./base.cjs');
const { seed } = require('./seed.cjs');

const ALL = ['finger', 'undo', 'redo', 'eraser', 'lasso', 'shapes', 'pick', 'pages', 'grid', 'paper', 'layers', 'extend', 'insert', 'record', 'link', 'plane', 'signature', 'calc', 'ruler', 'square', 'magnifier', 'timer', 'highlights', '|', 'zoom', 'search'];
const BAR = { bar12: '1', bar13: '1', bar17: '1', bar1902: '1', bar1904: '1', bar1904b: '1', bar1904c: '1' };
const openFirst = async (page, sel = '.card') => { await page.locator(sel).first().click(); await page.waitForTimeout(1200); };
const inEditor = (page) => page.evaluate(() => !!document.querySelector('.screen.editor'));
const back = (page) => page.evaluate(() => window.__androidBack ? window.__androidBack() : 'missing');

(async () => {
  // ---- 1. Tasto Indietro di Android ----
  {
    const { browser, page, errors } = await b.open();
    await seed(page, { text: 0, ink: 2, pages: 2, spp: 3, pts: 20 });
    await page.reload(); await page.waitForTimeout(1500);
    b.ok((await back(page)) === false, 'Indietro nella schermata principale: l’app va solo in secondo piano (false)');
    await openFirst(page);
    b.ok(await inEditor(page), 'nota aperta');
    await page.locator('.ink-topbar button[aria-label="Altro"]').click(); await page.waitForTimeout(300);
    b.ok(await page.locator('.sheet-backdrop').count() === 1, 'menu Altro aperto');
    b.ok((await back(page)) === true, 'Indietro con il menu aperto: gestito');
    await page.waitForTimeout(300);
    b.ok(await page.locator('.sheet-backdrop').count() === 0 && await inEditor(page), 'Indietro chiude il menu e resta nella nota');
    const tabs = await page.locator('.tab').count();
    b.ok((await back(page)) === true, 'Indietro nella nota: gestito');
    await page.waitForTimeout(600);
    b.ok(!(await inEditor(page)), 'Indietro dalla nota torna all’elenco');
    await openFirst(page);
    b.ok(await page.locator('.tab').count() >= tabs, 'le schede aperte restano');
    b.ok(errors.length === 0, 'nessun errore: ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 2. Flashcard: «Crea da una nota» con tutte le note, ricerca e scorrimento ----
  {
    const { browser, page, errors } = await b.open({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => { globalThis.__gemmaMock = async () => '[]'; });
    await seed(page, { text: 30, textWords: 60, ink: 0 });
    await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put({ id: 'deck1', title: 'Mazzo', blocks: [{ id: 'c1', type: 'cards', cards: [] }], tags: [], color: 'none', pinned: true, createdAt: Date.now(), updatedAt: Date.now() + 1e7, deletedAt: null, dirty: 0 }); tx.oncomplete = () => { q.result.close(); res(); }; }; }));
    await page.reload(); await page.waitForTimeout(1500);
    await page.locator('.card', { hasText: 'Mazzo' }).first().click(); await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Crea da una nota' }).click(); await page.waitForTimeout(500);
    const n = await page.locator('.dlg-choice').count();
    b.ok(n === 30, `tutte le note nell’elenco (${n} di 30, prima 12)`);
    const fit = await page.evaluate(() => { const d = document.querySelector('.dlg').getBoundingClientRect(); const c = document.querySelector('.dlg-choices'); return { top: d.top, bottom: d.bottom, h: innerHeight, scroll: c.scrollHeight > c.clientHeight }; });
    b.ok(fit.top >= 0 && fit.bottom <= fit.h, `la finestra sta nello schermo (${Math.round(fit.top)}–${Math.round(fit.bottom)} su ${fit.h})`);
    b.ok(fit.scroll, 'l’elenco scorre dentro la finestra');
    await page.locator('.dlg input[type=search]').fill('Testo 27');
    await page.waitForTimeout(200);
    b.ok(await page.locator('.dlg-choice').count() === 1, 'la ricerca trova la nota vecchia «Testo 27»');
    b.ok(errors.length === 0, 'nessun errore: ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 3. Barra a sinistra con 22 strumenti: scorre e lo dice ----
  {
    const { browser, page, errors } = await b.open({ ls: { toolbarItems: JSON.stringify(ALL), toolbarPos: 'left', ...BAR } });
    await seed(page, { text: 0, ink: 1, pages: 2, spp: 3, pts: 20 });
    await page.reload(); await page.waitForTimeout(1500);
    await openFirst(page);
    const r = await page.evaluate(() => { const sc = document.querySelector('.ink-topbar .tb-scroll'); const more = document.querySelector('.tb-more-y'); return { over: sc.scrollHeight > sc.clientHeight, cls: sc.classList.contains('over-y'), more: !!more && !more.hidden }; });
    b.ok(r.over && r.cls && r.more, 'barra troppo lunga: sfuma in fondo e mostra la freccia «Altri strumenti più in basso»');
    await page.locator('.tb-more-y').click(); await page.waitForTimeout(700);
    const last = await page.evaluate(() => { const sc = document.querySelector('.ink-topbar .tb-scroll'); const btn = sc.querySelector('button[aria-label="Evidenziature"]'); const a = btn.getBoundingClientRect(), s = sc.getBoundingClientRect(); return sc.scrollTop > 0 && a.top >= s.top - 1; });
    b.ok(last, 'la freccia fa scorrere la barra verso gli ultimi strumenti');
    b.ok(errors.length === 0, 'nessun errore: ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 4. Barra delle pagine: gli strumenti restano fermi ----
  {
    const { browser, page } = await b.open({ ls: { ...BAR } });
    await seed(page, { text: 0, ink: 1, pages: 3, spp: 3, pts: 20 });
    await page.reload(); await page.waitForTimeout(1500);
    await openFirst(page);
    const pos = () => page.evaluate(() => [...document.querySelectorAll('.ink-topbar button')].slice(0, 4).map((x) => Math.round(x.getBoundingClientRect().left)).join(','));
    const before = await pos();
    await page.locator('.ink-topbar button[aria-label="Altro"]').click(); await page.waitForTimeout(300);
    await page.locator('.tile', { hasText: 'Pagine' }).first().click();
    await page.waitForTimeout(600);
    const open = await page.locator('.page-sidebar').count();
    b.ok(open === 1, 'barra delle pagine aperta');
    b.ok((await pos()) === before, `strumenti fermi (${before} → ${await pos()})`);
    const ov = await page.evaluate(() => { const s = document.querySelector('.page-sidebar').getBoundingClientRect(), t = document.querySelector('.ink-topbar').getBoundingClientRect(); return s.top >= t.bottom - 1; });
    b.ok(ov, 'la barra delle pagine sta sotto la barra degli strumenti');
    await browser.close();
  }

  // ---- 5. Griglia delle pagine: veloce, tocco = apri, Elimina lontano dal ⋮ ----
  {
    const { browser, page, errors } = await b.open({ ls: { ...BAR } });
    await seed(page, { text: 0, ink: 1, pages: 300, spp: 2, pts: 15 });
    await page.reload(); await page.waitForTimeout(1500);
    await openFirst(page); await page.waitForTimeout(800);
    const t0 = Date.now();
    await page.evaluate(() => dispatchEvent(new Event('page-grid')));
    await page.waitForSelector('.grid-page');
    await page.waitForTimeout(50);
    const ms = Date.now() - t0;
    const drawn = await page.locator('.page-grid canvas').count();
    b.ok(drawn < 120, `griglia di 300 pagine: disegnate solo quelle vicine (${drawn} tele), aperta in ${ms} ms`);
    await page.locator('.grid-page').nth(4).click(); await page.waitForTimeout(500);
    b.ok(await page.locator('.page-grid').count() === 0, 'un tocco su una pagina la apre');
    await page.evaluate(() => dispatchEvent(new Event('page-grid'))); await page.waitForSelector('.grid-page');
    const g = page.locator('.grid-page').nth(2); const bx = await g.boundingBox();
    await page.mouse.move(bx.x + 40, bx.y + 40); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); await page.waitForTimeout(200);
    b.ok(await page.locator('.grid-page.on').count() === 1, 'tenendo premuto la pagina si seleziona');
    const del = await page.locator('.grid-actions .pick-act.danger').boundingBox();
    b.ok(!!del && del.y > 400, `«Elimina» è nella barra in basso (y=${del && Math.round(del.y)}), non nell’angolo del ⋮`);
    b.ok(await page.locator('.page-grid header button[aria-label="Elimina"]').count() === 0, 'nessun Elimina in alto');
    b.ok(errors.length === 0, 'nessun errore: ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 6. Selezione multipla nell’elenco, ordine naturale, PDF/nota importata nella cartella ----
  {
    const { browser, page, errors } = await b.open();
    await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); const st = tx.objectStore('notes'); const now = Date.now(); for (const i of [1, 2, 3, 10, 11, 20]) st.put({ id: 'c' + i, title: 'Cinematica ' + i, blocks: [{ id: 'b' + i, type: 'text', text: 'testo ' + i }], tags: [], color: 'none', pinned: false, createdAt: now - i, updatedAt: now - i * 1000, deletedAt: null, dirty: 0 }); tx.oncomplete = () => { q.result.close(); res(); }; }; }));
    await page.reload(); await page.waitForTimeout(1500);
    await page.locator('select[aria-label="Ordina"]').selectOption('title').catch(() => {});
    await page.waitForTimeout(400);
    const order = await page.locator('.card h2').allTextContents();
    b.ok(order.slice(0, 6).join('|') === 'Cinematica 1|Cinematica 2|Cinematica 3|Cinematica 10|Cinematica 11|Cinematica 20', 'ordine per titolo naturale: ' + order.slice(0, 6).join(', '));
    const c = page.locator('.card').first(); const bx = await c.boundingBox();
    await page.mouse.move(bx.x + 30, bx.y + 30); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up(); await page.waitForTimeout(300);
    b.ok(!(await inEditor(page)) && await page.locator('.pick-bar').count() === 1, 'tenere premuta una nota apre la selezione (e non la nota)');
    await page.locator('.card').nth(1).click(); await page.locator('.card').nth(2).click(); await page.waitForTimeout(200);
    b.ok(await page.locator('.card.picked').count() === 3, '3 note selezionate col tocco');
    await page.locator('.pick-act', { hasText: 'Etichetta' }).click(); await page.waitForTimeout(300);
    if (await page.locator('.dlg-choice', { hasText: 'Nuova etichetta' }).count()) { await page.locator('.dlg-choice', { hasText: 'Nuova etichetta' }).click(); await page.waitForTimeout(200); }
    await page.locator('.dlg-input').fill('esame'); await page.locator('.dlg .btn.primary').click(); await page.waitForTimeout(600);
    const tagged = await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => res(r.result.filter((n) => (n.tags || []).includes('esame')).length); }; }));
    b.ok(tagged === 3, `etichetta messa a 3 note insieme (${tagged})`);
    b.ok(await page.locator('.pick-bar').count() === 0, 'la selezione si chiude dopo l’azione');
    await page.locator('.list-tools .chip', { hasText: 'Seleziona' }).click(); await page.locator('.pick-bar .chip', { hasText: 'Tutte' }).click(); await page.waitForTimeout(200);
    await page.locator('.pick-act', { hasText: 'Cestino' }).click(); await page.waitForTimeout(200);
    await page.locator('.dlg .btn.primary').click(); await page.waitForTimeout(700);
    b.ok(await page.locator('.card').count() === 0, 'tutte nel cestino in un colpo');
    b.ok(errors.length === 0, 'nessun errore: ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 7. Ricerca nelle impostazioni ----
  {
    const { browser, page } = await b.open();
    await page.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: undefined })));
    await page.waitForTimeout(800);
    const find = async (q) => { await page.locator('input[aria-label="Cerca un’impostazione"]').fill(q); await page.waitForTimeout(250); return page.locator('.set-menu .set-row b').allTextContents(); };
    const ia = await find('IA');
    // (On a browser the AI card is not offered: the order is checked in unit-1.9.07.cjs.)
    b.ok(!ia.some((x) => /inclinazione|Alfabeti|Grandezza/i.test(x)), '«IA» non trova più «inclinazione», «Alfabeti», «Grandezza»: ' + ia.slice(0, 3).join(', '));
    b.ok((await find('portapenne')).length > 0, '«portapenne» trova qualcosa');
    b.ok((await find('cestino')).length > 0, '«cestino» trova qualcosa');
    b.ok(!(await find('tema')).some((x) => /calcoli/i.test(x)), '«tema» non trova «Proponi di risolvere i calcoli»');
    await browser.close();
  }


  // ---- 8. Giro grafico: barra del lazo con nomi ed Elimina separata; menu della scheda ----
  {
    const { browser, page, errors } = await b.open();
    await seed(page, { text: 0, ink: 2, pages: 2, spp: 6, pts: 30 });
    await page.reload(); await page.waitForTimeout(1500);
    await openFirst(page);
    await page.locator('.ink-topbar button[aria-label^="Lazo"]').click(); await page.waitForTimeout(200);
    await b.draw(page, [[150, 220], [900, 220], [900, 700], [150, 700], [150, 220]]); await page.waitForTimeout(800);
    const names = await page.locator('.sel-bar > button .sel-l').evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent));
    b.ok(names.includes('Copia') && names.includes('Elimina'), 'barra del lazo con i nomi sotto le icone: ' + names.join(', '));
    const red = await page.locator('.sel-bar .sel-del').evaluate((e) => getComputedStyle(e).color);
    b.ok(red !== await page.locator('.sel-bar > button').first().evaluate((e) => getComputedStyle(e).color), 'Elimina di un altro colore (' + red + ')');
    b.ok((await back(page)) === true && await page.locator('.sel-bar').count() === 0, 'Indietro chiude la selezione del lazo');
    await page.evaluate(() => history.back()); await page.waitForTimeout(800);
    await page.locator('.card').nth(1).click(); await page.waitForTimeout(1200);
    b.ok(await page.locator('.tab-x[aria-label="Apri affiancata"]').count() === 0, 'nella scheda resta solo il pulsante Chiudi');
    await page.locator('.tab:not(.on) .tab-title').first().click({ button: 'right' }); await page.waitForTimeout(300);
    b.ok((await page.locator('.dlg-choice').allTextContents()).includes('Apri affiancata'), '«Apri affiancata» nel menu della scheda');
    b.ok(errors.length === 0, 'nessun errore: ' + errors.join(' | '));
    await browser.close();
  }
})();
