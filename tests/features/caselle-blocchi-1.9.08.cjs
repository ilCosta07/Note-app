// Build di prova servita su localhost:4199 (vite preview). Uso: NEWS=1.9.08 node caselle-blocchi-1.9.08.cjs [pc|tablet|telefono] [nota|pdf]
// 1. Casella di testo: Inserisci > Casella di testo, tocco sul punto, si scrive lì; carattere, colore, sfondo,
//    larghezza, spostamento; un solo Annulla; lazo (spostare, ingrandire, riaprire con un tocco); «Cerca nella nota».
// 2. Blocchi tra le pagine (testo, checklist, tabella, codice): dopo la pagina sullo schermo, su e giù, sotto le pagine,
//    elimina con Annulla, pagina eliminata, ricarica, due colonne, zoom.
// 3. Esportazione in PDF (ordine delle pagine, testo vero delle caselle), Markdown, pagina web. Le stesse cose su un PDF importato.
const fs = require('fs');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { open, ok } = require('./base.cjs');
const MODE = process.argv[2] || 'pc';
const VP = { pc: { width: 1366, height: 900 }, tablet: { width: 1280, height: 800 }, telefono: { width: 412, height: 915 } }[MODE];
const PARTE = process.argv[3] || 'tutto';
const TOUCH = MODE !== 'pc', SHOTS = process.env.SHOTS;
let failShot = async () => {};
(async () => {
  const { browser, page, errors } = await open({ viewport: VP, touch: TOUCH });
  page.setDefaultTimeout(6000);
  failShot = () => (SHOTS ? page.screenshot({ path: `${SHOTS}/${MODE}-errore.png` }) : null);
  const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${MODE}-${n}.png` }) : null);
  const id = await page.evaluate(() => new Promise((res) => {
    const u = () => crypto.randomUUID();
    const line = (x, y, w) => { const a = []; for (let i = 0; i <= 30; i++) a.push(x + (w * i) / 30, y + Math.sin(i / 3) * 6, 0.5); return { tool: 'pen', color: '#e53935', size: 2, pressure: false, pts: a }; };
    const now = Date.now();
    const n = { id: u(), title: 'Nota prova', blocks: [{ id: 'ink1', type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: ['p1', 'p2', 'p3'].map((id, i) => ({ id, strokes: [line(100, 60 + i * 20, 200)] })) }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app');
    q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(n); tx.oncomplete = () => { q.result.close(); res(n.id); }; };
  }));
  await page.reload(); await page.waitForTimeout(1500);
  const note = (nid = id) => page.evaluate((id) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').get(id); r.onsuccess = () => { res(r.result); q.result.close(); }; }; }), nid);
  const saved = async (nid) => { await page.waitForTimeout(1300); return note(nid); };
  const ink = (n) => n.blocks.find((b) => b.type === 'ink');
  const sheet = (i) => page.locator('.page-wrap').nth(i).locator('.ink-sheet');
  const tap = async (x, y) => (TOUCH ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const tb = async (name) => {
    const b = page.locator(`button.tb[aria-label^="${name}"]`).first();
    await b.click(); await page.waitForTimeout(300);
  };
  const insert = async (label) => { await tb('Inserisci'); await page.getByRole('button', { name: label, exact: true }).first().click(); await page.waitForTimeout(500); };
  /** Order on screen: page wraps and blocks. */
  const order = () => page.evaluate(() => Array.from(document.querySelectorAll('.page-wrap, .between')).map((e) => (e.dataset.pageId ? 'P' + (+e.dataset.page + 1) : (e.querySelector('table') ? 'tab' : e.querySelector('.code-block') ? 'cod' : e.querySelector('.checklist') ? 'chk' : 'txt') + (e.classList.contains('under') ? '-sotto' : ''))).join(' '));
  const toPage = async (i) => { await page.evaluate((i) => document.querySelectorAll('.page-wrap')[i].scrollIntoView({ block: 'start' }), i); await page.waitForTimeout(400); await page.mouse.move(5, 5); };

  const add = async (i, label) => { await toPage(i); await page.waitForTimeout(500); await insert(label); await page.waitForTimeout(700); };
  const exportAs = async (label) => {
    await page.getByRole('button', { name: 'Altre azioni' }).first().click(); await page.waitForTimeout(200);
    await page.locator('.note-menu').getByText('Condividi').click(); await page.waitForTimeout(200);
    const more = page.locator('.export-more summary');
    const btn = page.locator('.panel').getByRole('button', { name: label }).first();
    if (!(await btn.isVisible())) await more.click();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), btn.click()]);
    const p = await dl.path(); const data = fs.readFileSync(p);
    await page.getByRole('button', { name: 'Altre azioni' }).first().click(); await page.waitForTimeout(200);
    await page.locator('.note-menu-backdrop').click({ position: { x: 5, y: VP.height - 5 } }); await page.waitForTimeout(200);
    return data;
  };
  let b;
  if (PARTE !== 'pdf') {
  await page.getByText('Nota prova').first().click(); await page.waitForTimeout(2000);
  if (TOUCH) await page.evaluate(() => scrollTo(0, 0));

  // ---------------- 1. Casella di testo ----------------
  await insert('Casella di testo');
  ok(await page.getByText('Tocca il punto dove scrivere').count() === 1, 'chiede dove scrivere');
  b = await sheet(0).boundingBox(); const k = b.width / 800;
  await tap(b.x + 150 * k, b.y + 300 * k); await page.waitForTimeout(400);
  ok(await page.locator('.tbox-edit textarea').count() === 1 && await page.evaluate(() => document.activeElement.tagName === 'TEXTAREA'), 'il tocco apre la casella con il cursore dentro');
  const strokes0 = ink(await note()).pages[0].strokes.length;
  await page.keyboard.type('Energia cinetica: metà della massa per la velocità al quadrato, scritta su più righe', { delay: 8 });
  await page.locator('.tbox-bar').getByRole('button', { name: 'Grassetto' }).click();
  await page.locator('.tbox-bar').getByRole('button', { name: 'Sfondo giallo' }).or(page.locator('.tbox-bar .fmt-colors').nth(1).locator('button').nth(2)).first().click();
  await page.locator('.tbox-bar select').selectOption('serif');
  await page.waitForTimeout(500); await shot('casella');
  const vis = await page.locator('.tbox-bar').boundingBox();
  ok(vis.x >= 0 && vis.x + vis.width <= VP.width + 1 && vis.y >= 0 && vis.y + vis.height <= VP.height, 'la barra della casella sta tutta nello schermo');
  const w0 = (await page.locator('.tbox-edit').boundingBox()).width;
  let h = await page.locator('.tbox-width').boundingBox();
  await page.mouse.move(h.x + 7, h.y + 14); await page.mouse.down(); await page.mouse.move(h.x + 7 + 60, h.y + 14, { steps: 5 }); await page.mouse.up();
  ok(Math.abs((await page.locator('.tbox-edit').boundingBox()).width - w0 - 60) < 3, 'la maniglia cambia la larghezza');
  let n = await saved(); let it = ink(n).pages[0].items?.[0];
  ok(it?.plain && it.text.startsWith('Energia') && it.fw === 700 && it.font === 'serif' && !!it.fill, 'la casella è salvata mentre si scrive');
  b = await sheet(0).boundingBox();
  await tap(b.x + 500 * k, b.y + 700 * k > VP.height - 90 ? VP.height - 120 : b.y + 700 * k); await page.waitForTimeout(500);
  ok(await page.locator('.tbox-edit').count() === 0 && await page.locator('.item.sticky').count() === 1, 'toccando fuori si chiude e resta sulla pagina');
  n = await saved();
  ok(ink(n).pages[0].strokes.length === strokes0, 'il tocco non lascia segni sulla pagina');
  const lay = await page.evaluate(() => { const e = document.querySelector('.item.sticky'); return { sh: e.scrollHeight, h: e.offsetHeight }; });
  ok(Math.abs(lay.sh - lay.h) <= 3, `l'altezza segue il testo (${lay.sh}/${lay.h})`);
  await tb('Annulla'); n = await saved();
  ok(!ink(n).pages[0].items?.length, 'un solo Annulla toglie la casella');
  await tb('Ripeti'); n = await saved();
  ok(ink(n).pages[0].items?.length === 1, 'Ripeti la rimette');
  // Lazo: tocco = selezionata, secondo tocco = si riscrive.
  await tb('Lazo');
  const mid = async () => { const r = await page.locator('.item.sticky').first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  let [mx, my] = await mid();
  await page.mouse.click(mx, my); await page.waitForTimeout(400);
  ok(await page.locator('.sel-box').count() === 1, 'il lazo la seleziona con un tocco');
  await page.mouse.move(mx, my); await page.mouse.down(); await page.mouse.move(mx + 20, my + 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400);
  const y0 = ink(n).pages[0].items[0].y; n = await saved();
  ok(Math.abs(ink(n).pages[0].items[0].y - y0 - 40 / k) < 4, 'si sposta con il lazo');
  const f0 = ink(n).pages[0].items[0].fs;
  await page.locator('.sel-bar').getByRole('button', { name: 'Dimensione e ordine' }).click();
  await page.locator('.sel-bar').getByRole('button', { name: 'Ingrandisci', exact: true }).click(); n = await saved();
  ok(Math.abs(ink(n).pages[0].items[0].fs / f0 - 1.2) < 0.02, 'ingrandendo cresce anche il testo');
  await page.locator('.sel-bar').getByRole('button', { name: 'Dimensione e ordine' }).click();
  [mx, my] = await mid(); await page.mouse.click(mx, my); await page.waitForTimeout(500);
  ok(await page.locator('.tbox-edit').count() === 1, 'un tocco sulla casella selezionata la riapre');
  await page.keyboard.press('End'); await page.keyboard.type(' fine'); await page.keyboard.press('Escape'); n = await saved();
  ok(/ fine/.test(ink(n).pages[0].items[0].text), 'il testo cambiato è salvato');
  await tb('Annulla'); n = await saved();
  ok(!/ fine/.test(ink(n).pages[0].items[0].text), 'Annulla riporta il testo di prima');
  // Vuota: non resta niente.
  await insert('Casella di testo'); b = await sheet(0).boundingBox();
  await tap(b.x + 100 * k, b.y + 160 * k); await page.waitForTimeout(300); await page.keyboard.press('Escape'); n = await saved();
  ok(ink(n).pages[0].items.length === 1, 'una casella lasciata vuota non resta');

  // ---------------- 2. Blocchi tra le pagine ----------------
  await add(0, 'Testo'); await page.keyboard.type('Paragrafo tra le pagine');
  ok(await order() === 'P1 txt P2 P3', 'testo dopo la pagina 1: ' + await order());
  await shot('testo');
  await add(1, 'Tabella'); await page.keyboard.type('Anno');
  await add(1, 'Codice'); await page.keyboard.type('print(42)');
  await add(2, 'Checklist'); await page.keyboard.type('Ripassare');
  ok(await order() === 'P1 txt P2 tab cod P3 chk', 'tabella, codice e checklist al loro posto: ' + await order());
  await toPage(1); await page.evaluate(() => document.querySelector('.between table').scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
  await page.locator('.between table textarea, .between table td').first().click(); await page.waitForTimeout(300); await shot('blocchi');
  const bar = (n) => page.locator('.between:focus-within .between-bar').getByRole('button', { name: n });
  await bar('Sposta più su tra le pagine').click(); await page.waitForTimeout(500);
  ok(await order() === 'P1 txt tab P2 cod P3 chk', 'su: ' + await order());
  await bar('Sposta più su tra le pagine').click(); await page.waitForTimeout(500);
  await bar('Sposta più su tra le pagine').click(); await page.waitForTimeout(500);
  ok(await order() === 'tab P1 txt P2 cod P3 chk', 'fino a prima della pagina 1: ' + await order());
  await bar('Sposta più giù tra le pagine').click(); await page.waitForTimeout(500);
  ok(await order() === 'P1 tab txt P2 cod P3 chk', 'giù: ' + await order());
  await bar('Metti sotto tutte le pagine').click(); await page.waitForTimeout(500);
  ok(await order() === 'P1 txt P2 cod P3 chk tab-sotto', 'sotto tutte le pagine: ' + await order());
  await bar('Sposta più su tra le pagine').click(); await page.waitForTimeout(500);
  ok(await order() === 'P1 txt P2 cod tab P3 chk', 'da sotto torna tra le pagine: ' + await order());
  await page.locator('.between .rich-text').first().click(); await page.waitForTimeout(300);
  await bar('Elimina il blocco').click(); await page.waitForTimeout(400);
  const gone = await order();
  await page.getByRole('button', { name: 'Annulla', exact: true }).last().click(); await page.waitForTimeout(500);
  ok(gone === 'P1 P2 cod tab P3 chk' && await order() === 'P1 txt P2 cod tab P3 chk', 'elimina e Annulla');
  n = await saved();
  ok(n.blocks.find((x) => x.type === 'text')?.text === 'Paragrafo tra le pagine' && n.blocks.find((x) => x.type === 'table').rows[0][0] === 'Anno' && n.blocks.find((x) => x.type === 'code').code.includes('print(42)'), 'contenuto salvato');
  // Cerca nella nota: nei blocchi e nelle caselle.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+f'); await page.waitForTimeout(400);
  for (const [q, l] of [['paragrafo', 'blocco'], ['cinetica', 'casella']]) {
    await page.locator('.find-bar input').first().fill(q); await page.waitForTimeout(900);
    const t = await page.locator('.find-bar').innerText();
    ok(/1\s*(\/|di)\s*1/.test(t), `«Cerca nella nota» trova il testo nella ${l} (${t.replace(/\s+/g, ' ').slice(0, 40)})`);
  }
  await page.locator('.find-bar button').last().click(); await page.waitForTimeout(300);
  // Ricarica.
  await page.reload(); await page.waitForTimeout(1800);
  if (!(await page.locator('.page-wrap').count())) { await page.getByText('Nota prova').first().click(); await page.waitForTimeout(1500); }
  ok(await order() === 'P1 txt P2 cod tab P3 chk', 'dopo la ricarica: ' + await order());
  const fitW = await page.evaluate(() => { const g = document.querySelector('.between-gap').getBoundingClientRect(); return g.left >= -1 && g.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; });
  ok(fitW, 'i blocchi stanno nella larghezza dello schermo');

  // Due pagine alla volta e zoom: i blocchi restano larghi quanto la colonna e sempre in vista.
  if (MODE !== 'telefono') {
    await page.evaluate(() => { localStorage.setItem('pageView', '2'); dispatchEvent(new Event('page-view')); }); await page.waitForTimeout(700); await toPage(1); await shot('due-pagine');
    ok(await page.evaluate(() => { const g = document.querySelector('.between-gap').getBoundingClientRect(); return g.width > innerWidth * 0.6 && g.left >= 0 && g.right <= innerWidth; }), 'due pagine alla volta: blocco a tutta larghezza');
    await page.evaluate(() => { localStorage.setItem('pageView', '1'); dispatchEvent(new Event('page-view')); }); await page.waitForTimeout(700);
  }
  await page.locator('button.tb.zoom, button.tb[aria-label^="Zoom"]').first().click(); await page.waitForTimeout(300);
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Aumenta zoom' }).first().click();
  await page.keyboard.press('Escape'); await page.mouse.click(5, VP.height / 2); await page.waitForTimeout(900);
  const z = await page.evaluate(() => { const p = document.querySelector('.ink-pages'), l = []; for (const x of [0, 1e6]) { p.scrollLeft = x; const g = document.querySelector('.between-gap').getBoundingClientRect(); l.push(g.left >= -1 && g.right <= innerWidth + 1); } return { l, wide: p.scrollWidth > p.clientWidth + 50 }; });
  ok(z.wide && z.l.every(Boolean), 'con la pagina ingrandita il blocco resta in vista scorrendo di lato ' + JSON.stringify(z)); await shot('zoom');

  // ---------------- 3. Esportazione ----------------
  const pdf = await exportAs('PDF di tutta la nota');
  if (SHOTS) fs.writeFileSync(`${SHOTS}/${MODE}-nota.pdf`, pdf);
  const pn = (await PDFDocument.load(pdf)).getPageCount();
  ok(pn === 6, `PDF: 3 pagine a mano e 3 di blocchi, in ordine (${pn})`);
  const md = (await exportAs('Markdown (.md)')).toString();
  ok(md.indexOf('Energia cinetica') > 0 && md.indexOf('Energia cinetica') < md.indexOf('Paragrafo tra') && md.indexOf('Paragrafo tra') < md.indexOf('print(42)') && md.indexOf('print(42)') < md.indexOf('Ripassare'), 'Markdown nell’ordine della nota, con le caselle');

  // Pagina 2 eliminata: codice e tabella passano dopo la 1.
  await page.evaluate(() => dispatchEvent(new Event('page-grid'))); await page.waitForTimeout(800);
  const cell = await page.locator('.grid-pages > *').nth(1).boundingBox();
  await page.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(300); await shot('griglia');
  const del = page.locator('.page-grid').getByRole('button', { name: /Elimina/ }).first();
  if (await del.count()) {
    await del.click(); await page.waitForTimeout(400);
    const conf = page.locator('.dialog, [role=dialog], [role=alertdialog]').getByRole('button', { name: /Elimina|OK|Sì/ }).last(); if (await conf.count()) await conf.click().catch(() => {});
    await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const o = await order(); ok(o === 'P1 txt cod tab P2 chk', 'pagina eliminata, i suoi blocchi restano: ' + o);
  } else ok(false, 'pulsante Elimina della griglia non trovato');

  }
  if (PARTE === 'nota') { ok(!errors.length, 'nessun errore in console ' + errors.slice(0, 3).join(' | ')); await browser.close(); return; }
  // ---------------- PDF importato ----------------
  await page.goto('http://localhost:4199/'); await page.waitForTimeout(1500);
  const home = page.getByRole('button', { name: 'Schermata principale' }); if (await home.count()) { await home.first().click(); await page.waitForTimeout(800); }
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 3; i++) d.addPage([595, 842]).drawText('Pagina originale ' + i, { x: 60, y: 760, size: 20, font: f });
  await page.locator('input[type=file][accept*="application/pdf"]').first().setInputFiles({ name: 'dispensa.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) });
  await page.waitForTimeout(2500);
  const skip = page.getByRole('button', { name: 'Salta' }); if (await skip.count()) { await skip.first().click(); await page.waitForTimeout(1500); }
  ok(await page.locator('.page-wrap').count() === 3, 'PDF importato aperto');
  await add(0, 'Testo'); await page.keyboard.type('Appunto sulla dispensa');
  ok(await order() === 'P1 txt P2 P3', 'blocco tra le pagine del PDF: ' + await order());
  await toPage(1); await insert('Casella di testo'); b = await sheet(1).boundingBox();
  await tap(b.x + b.width * 0.2, Math.min(VP.height - 200, Math.max(200, b.y + b.width * 0.3))); await page.waitForTimeout(400);
  await page.keyboard.type('Nota sul PDF: α e β'); await page.waitForTimeout(500); await shot('pdf');
  const over = await page.evaluate(() => { const r = document.querySelector('.tbox-bar').getBoundingClientRect(); return [[r.left + 20, r.top + 8], [r.left + 20, r.bottom - 8]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('.tbox-bar')); });
  ok(over, 'la barra della casella non finisce sotto le barre in alto'); await page.keyboard.press('Escape'); await page.waitForTimeout(1300);
  ok(await page.locator('.page-wrap').nth(1).locator('.item.sticky').count() === 1, 'casella di testo sul PDF');
  const pdf2 = await exportAs('PDF di tutta la nota');
  if (SHOTS) fs.writeFileSync(`${SHOTS}/${MODE}-dispensa.pdf`, pdf2);
  ok((await PDFDocument.load(pdf2)).getPageCount() === 4, 'PDF esportato: 3 pagine originali e il blocco in mezzo');
  ok(!errors.length, 'nessun errore in console ' + errors.slice(0, 3).join(' | '));
  await browser.close();
})().catch(async (e) => { await failShot(); console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
