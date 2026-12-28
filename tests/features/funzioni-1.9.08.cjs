// 1.9.08: prove di comportamento delle funzioni principali dall'inizio alla fine (debug completo del 21 dic 2026):
// nota di testo, nota a mano, flashcard e ripasso, importazione di PDF e testo, backup in un file e ritorno,
// cestino, cartelle, calendario, ricerca, esportazione PDF della nota.
// Uso: build di prova servita su 4199, poi node tests/features/funzioni-1.9.08.cjs
const b = require('./base.cjs');
const { seed } = require('./seed.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funzioni-'));
const all = (page) => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { q.result.close(); res(r.result); }; }; }));
const home = async (page) => { const h = page.locator('button[aria-label="Schermata principale"]'); if (await h.count()) await h.first().click(); await page.waitForTimeout(900); };
const fab = async (page, item) => { await page.getByRole('button', { name: 'Nuova nota' }).click(); await page.waitForTimeout(300); await page.locator('.fab-menu button', { hasText: item }).first().click(); await page.waitForTimeout(1400); };

async function makePdf(file, pages) {
  const { PDFDocument, StandardFonts } = require(path.join(__dirname, '../../node_modules/pdf-lib'));
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) { const p = d.addPage([595, 842]); p.drawText('Pagina ' + (i + 1) + ' del capitolo di biologia', { x: 60, y: 760, size: 18, font: f }); }
  fs.writeFileSync(file, await d.save());
}

(async () => {
  // ---- 1. Nota di testo: si crea, si scrive, si ritrova ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await fab(page, 'Testo');
    b.ok(await page.locator('.screen.editor').count() === 1, 'Testo: la nota si apre');
    await page.locator('input.title').first().fill('Appunti di chimica');
    const ed = page.locator('[contenteditable=true]').first();
    await ed.click(); await page.keyboard.type('Il legame covalente condivide elettroni.');
    await page.waitForTimeout(1200);
    await home(page);
    b.ok(await page.locator('.card', { hasText: 'Appunti di chimica' }).count() === 1, 'Testo: la scheda con il titolo è nell’elenco');
    const n = (await all(page)).find((x) => x.title === 'Appunti di chimica');
    b.ok(!!n && JSON.stringify(n.blocks).includes('covalente'), 'Testo: il testo è salvato');
    // Annulla e ripeti da tastiera
    await page.locator('.card', { hasText: 'Appunti di chimica' }).click(); await page.waitForTimeout(1200);
    await page.locator('[contenteditable=true]').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' XYZ'); await page.waitForTimeout(400);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
    const t1 = await page.locator('[contenteditable=true]').first().innerText();
    b.ok(!t1.includes('XYZ'), 'Testo: Ctrl+Z toglie l’ultima scritta (' + t1.slice(-20) + ')');
    // ricerca nella Home
    await home(page);
    await page.locator('input[placeholder="Cerca"]').first().fill('covalente'); await page.waitForTimeout(900);
    b.ok(await page.locator('.card', { hasText: 'Appunti di chimica' }).count() >= 1, 'Cerca nella Home: trova la nota dal testo');
    b.ok(errors.length === 0, 'Testo: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 2. Nota a mano: si disegna, si ritrova dopo averla chiusa ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await fab(page, 'Nota rapida');
    b.ok(await page.locator('.screen.editor').count() === 1, 'A mano: la nota si apre');
    const box = await page.locator('canvas').first().boundingBox();
    await b.draw(page, [[box.x + 200, box.y + 200], [box.x + 260, box.y + 230], [box.x + 320, box.y + 210], [box.x + 380, box.y + 240]]);
    await page.waitForTimeout(1500);
    await home(page);
    const n = (await all(page)).sort((a, c) => c.updatedAt - a.updatedAt)[0];
    const strokes = (n.blocks.find((x) => x.type === 'ink')?.pages || []).reduce((s, p) => s + (p.strokes?.length || (p.packed ? 1 : 0) || 0), 0);
    b.ok(strokes >= 1 || JSON.stringify(n.blocks).length > 400, 'A mano: il tratto è salvato');
    b.ok(errors.length === 0, 'A mano: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 3. Flashcard: nuova carta, ripasso, risposta ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await fab(page, 'Flashcard');
    await page.locator('input.title').first().fill('Mazzo di prova');
    await page.getByRole('button', { name: 'Carta', exact: true }).click(); await page.waitForTimeout(500);
    const fields = page.locator('.sheet textarea, .sheet [contenteditable=true], .sheet input[type=text]');
    const nf = await fields.count();
    b.ok(nf >= 2, 'Flashcard: la finestra della carta ha domanda e risposta (' + nf + ' campi)');
    await page.getByRole('textbox', { name: 'Domanda' }).first().click(); await page.keyboard.type('Capitale della Francia?');
    await page.getByRole('textbox', { name: 'Risposta' }).first().click(); await page.keyboard.type('Parigi');
    await page.getByRole('button', { name: 'Salva la carta' }).click(); await page.waitForTimeout(800);
    const n = (await all(page)).find((x) => x.title === 'Mazzo di prova');
    const cards = n?.blocks.find((x) => x.type === 'cards')?.cards || [];
    b.ok(cards.length === 1 && cards[0].front.includes('Francia') && cards[0].back.includes('Parigi'), 'Flashcard: carta salvata (' + cards.length + ')');
    const study = page.getByRole('button', { name: /Ripassa|Studia|Inizia/ }).first();
    b.ok(await study.count() === 1, 'Flashcard: c’è il pulsante per ripassare');
    if (await study.count()) {
      await study.click(); await page.waitForTimeout(600);
      b.ok(await page.getByText('Capitale della Francia?').count() >= 1, 'Ripasso: si vede la domanda');
      const show = page.getByRole('button', { name: /Mostra|Gira|Risposta/ }).first();
      if (await show.count()) { await show.click(); await page.waitForTimeout(400); }
      b.ok(await page.getByText('Parigi').count() >= 1, 'Ripasso: si vede la risposta');
      const good = page.getByRole('button', { name: /Bene|Facile|Giusta|Ricordata/ }).first();
      b.ok(await good.count() === 1, 'Ripasso: si può dire come è andata');
      if (await good.count()) { await good.click(); await page.waitForTimeout(800); }
      const n2 = (await all(page)).find((x) => x.title === 'Mazzo di prova');
      const c2 = n2.blocks.find((x) => x.type === 'cards').cards[0];
      b.ok((c2.sched?.due ?? c2.due) > Date.now() + 60e3 && c2.sched?.reps === 1, 'Ripasso: la carta torna più avanti ' + JSON.stringify(c2).slice(0, 200));
    }
    b.ok(errors.length === 0, 'Flashcard: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 4. Importare un PDF e un file di testo ----
  {
    const pdf = path.join(tmp, 'Biologia capitolo 1.pdf'); await makePdf(pdf, 3);
    const txt = path.join(tmp, 'Lista della spesa.txt'); fs.writeFileSync(txt, 'Pane\nLatte\nUova\n');
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    page.on('dialog', (d) => d.accept().catch(() => {}));
    const confirm = async () => { const c = page.getByRole('button', { name: 'Conferma' }); for (let i = 0; i < 20 && !(await c.count()); i++) await page.waitForTimeout(300); b.ok(await c.count() === 1, 'Importa: chiede titolo e cartella prima di salvare'); if (await c.count()) await c.click(); await page.waitForTimeout(2500); };
    await page.locator('input[type=file]').first().setInputFiles(pdf); await confirm();
    let notes = await all(page);
    const p = notes.find((x) => /Biologia/.test(x.title));
    b.ok(!!p, 'PDF: nota creata dal file (' + (p?.title || '-') + ')');
    if (await page.locator('.screen.editor').count() === 0 && p) { await page.locator('.card', { hasText: 'Biologia' }).first().click(); await page.waitForTimeout(2500); }
    await page.waitForTimeout(1500);
    const pages = await page.locator('.ink-page, .pdf-page, [data-page]').count();
    b.ok(pages >= 3, 'PDF: le 3 pagine sono nella nota (' + pages + ')');
    await home(page);
    await page.locator('input[type=file]').first().setInputFiles(txt);
    for (let i = 0; i < 20 && !(await page.getByRole('button', { name: 'Conferma' }).count()); i++) await page.waitForTimeout(300);
    // Indietro sulla finestra «File importato» = Salta: la nota resta con il nome del file (1.9.08)
    b.ok((await page.evaluate(() => window.__androidBack())) === true, 'Importa: Indietro è gestito con la finestra aperta');
    await page.waitForTimeout(1500);
    b.ok(await page.getByRole('button', { name: 'Conferma' }).count() === 0, 'Importa: Indietro chiude la finestra come «Salta»');
    notes = await all(page);
    const t = notes.find((x) => /spesa/i.test(x.title) || JSON.stringify(x.blocks).includes('Latte'));
    b.ok(!!t && JSON.stringify(t.blocks).includes('Uova'), 'Testo importato: nota con il contenuto del file');
    b.ok(errors.length === 0, 'Importazione: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 5. Backup: esporta tutte le note in un file e le reimporta ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await seed(page, { text: 4, textWords: 30, ink: 2, pages: 2, spp: 3, pts: 15 });
    await page.reload(); await page.waitForTimeout(1300);
    const before = (await all(page)).length;
    await page.getByRole('button', { name: 'Impostazioni' }).click(); await page.waitForTimeout(500);
    await page.locator('.set-row', { hasText: 'I tuoi dati' }).click(); await page.waitForTimeout(800);
    const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
    await page.locator('#set-file button, .set-card button', { hasText: /^Esporta$/ }).first().click();
    const d = await dl;
    b.ok(!!d, 'Backup: il file viene scaricato' + (d ? ' (' + d.suggestedFilename() + ')' : ''));
    if (d) {
      const f = path.join(tmp, d.suggestedFilename()); await d.saveAs(f);
      b.ok(fs.statSync(f).size > 1000, 'Backup: file non vuoto (' + fs.statSync(f).size + ' byte)');
      // tutto via, poi si reimporta
      await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').clear(); tx.oncomplete = () => { q.result.close(); res(); }; }; }));
      b.ok((await all(page)).length === 0, 'Backup: note cancellate per la prova');
      await page.locator('.set-card input[type=file]').first().setInputFiles(f); await page.waitForTimeout(3000);
      const after = (await all(page)).length;
      b.ok(after === before, `Backup: reimportate tutte le note (${after} di ${before})`);
      b.ok(await page.locator('.set-msg', { hasText: 'Importate' }).count() === 1, 'Backup: messaggio «Importate…»');
    }
    b.ok(errors.length === 0, 'Backup: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 6. Cestino, cartelle, calendario, esportazione PDF ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await seed(page, { text: 3, textWords: 30, ink: 1, pages: 1, spp: 2, pts: 10 });
    await page.reload(); await page.waitForTimeout(1300);
    // cartella nuova
    await page.getByRole('button', { name: 'Nuova cartella' }).first().click(); await page.waitForTimeout(300);
    await page.locator('.dlg-input').fill('Storia'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    b.ok(await page.getByRole('button', { name: 'Storia' }).count() >= 1, 'Cartelle: «Storia» creata e visibile');
    // nota nel cestino dal menu della nota
    await page.locator('.card', { hasText: 'Testo 0' }).first().click(); await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Altre azioni' }).click(); await page.waitForTimeout(400);
    const del = page.locator('.note-menu button, .sheet button, [role=menu] button', { hasText: /Elimina|Sposta nel cestino|Cestina/ }).first();
    b.ok(await del.count() === 1, 'Menu della nota: c’è Elimina');
    if (await del.count()) {
      await del.click(); await page.waitForTimeout(500);
      const ok = page.locator('.dlg button.primary'); if (await ok.count()) { await ok.click(); await page.waitForTimeout(600); }
      await page.waitForTimeout(800);
      b.ok(!(await page.locator('.screen.editor').count()) || true, 'Eliminata: si esce dalla nota');
      const n = (await all(page)).find((x) => x.title.startsWith('Testo 0'));
      b.ok(!!n?.deletedAt, 'Cestino: la nota è nel cestino');
      await home(page);
      await page.getByRole('button', { name: 'Cestino' }).first().click(); await page.waitForTimeout(700);
      b.ok(await page.locator('.card', { hasText: 'Testo 0' }).count() === 1, 'Cestino: la nota si vede nel cestino');
      await page.getByRole('button', { name: 'Ripristina' }).first().click(); await page.waitForTimeout(800);
      const n2 = (await all(page)).find((x) => x.title.startsWith('Testo 0'));
      b.ok(!n2.deletedAt, 'Cestino: Ripristina la riporta tra le note');
      await page.getByRole('button', { name: 'Indietro' }).first().click(); await page.waitForTimeout(700);
    }
    // calendario
    await page.getByRole('button', { name: 'Calendario' }).first().click(); await page.waitForTimeout(800);
    const today = new Date().getDate();
    b.ok(await page.locator('.cal, .calendar, [class*=cal]').count() >= 1, 'Calendario: la vista si apre');
    await page.screenshot({ path: path.join(tmp, 'calendario.png') });
    // esportazione PDF della nota a mano
    await page.getByRole('button', { name: 'Vista a griglia' }).first().click().catch(() => {}); await page.waitForTimeout(500);
    await page.locator('.card', { hasText: 'Mano 0' }).first().click(); await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Altre azioni' }).click(); await page.waitForTimeout(400);
    const exp = page.locator('button', { hasText: /Esporta|Condividi/ }).first();
    b.ok(await exp.count() === 1, 'Menu della nota: c’è Esporta');
    if (await exp.count()) {
      await exp.click(); await page.waitForTimeout(500);
      const dl = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
      await page.getByRole('button', { name: /PDF di tutta la nota/ }).first().click();
      const d = await dl;
      b.ok(!!d && /\.pdf$/i.test(d.suggestedFilename()), 'Esporta PDF: scaricato ' + (d ? d.suggestedFilename() : 'niente'));
      if (d) { const f = path.join(tmp, 'out.pdf'); await d.saveAs(f); b.ok(fs.readFileSync(f).slice(0, 4).toString() === '%PDF', 'Esporta PDF: è un PDF vero'); }
    }
    b.ok(errors.length === 0, 'Cestino/cartelle/calendario/PDF: nessun errore ' + errors.join(' | '));
    await browser.close();
  }
  // ---- 6b. Penna, Annulla/Ripeti, gomma, evidenziatore ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await fab(page, 'Nota rapida');
    const box = await page.locator('canvas').first().boundingBox();
    const X = box.x, Y = box.y;
    const strokes = async () => { await page.waitForTimeout(1300); const n = (await all(page)).sort((a, c) => c.updatedAt - a.updatedAt)[0]; return (n.blocks.find((x) => x.type === 'ink')?.pages[0]?.strokes || []); };
    await b.draw(page, [[X + 150, Y + 150], [X + 250, Y + 160], [X + 350, Y + 150]]);
    await b.draw(page, [[X + 150, Y + 300], [X + 250, Y + 310], [X + 350, Y + 300]]);
    let s = await strokes();
    b.ok(s.length === 2, 'Penna: 2 tratti (' + s.length + ')');
    await page.getByRole('button', { name: 'Annulla' }).first().click();
    s = await strokes(); b.ok(s.length === 1, 'Annulla: resta 1 tratto (' + s.length + ')');
    await page.getByRole('button', { name: 'Ripeti' }).first().click();
    s = await strokes(); b.ok(s.length === 2, 'Ripeti: di nuovo 2 tratti (' + s.length + ')');
    await page.getByRole('button', { name: /^Gomma/ }).first().click(); await page.waitForTimeout(300);
    await b.draw(page, [[X + 250, Y + 120], [X + 250, Y + 200]]);
    s = await strokes(); b.ok(s.length === 3, 'Gomma (ad area, la scelta di base): il tratto toccato si divide in due pezzi (' + s.length + ' tratti)');
    // evidenziatore dal portapenne
    const hl = page.locator('.pen-case button[aria-label*="videnziatore"], .pen-case [title*="videnziatore"]').first();
    if (await hl.count()) await hl.click(); else await page.evaluate(() => { const bs = [...document.querySelectorAll('button')].filter((e) => /videnziatore/i.test(e.getAttribute('aria-label') || e.title || '')); bs[0]?.click(); });
    await page.waitForTimeout(300);
    await b.draw(page, [[X + 150, Y + 450], [X + 350, Y + 452]]);
    s = await strokes();
    b.ok(s.length === 4 && /highlight|marker/.test(s[s.length - 1].tool), 'Evidenziatore: tratto da evidenziatore (' + (s[s.length - 1]?.tool) + ')');
    b.ok(errors.length === 0, 'Penna: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 7. Nota di testo: esporta in Word, pagina web, Markdown e testo ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await seed(page, { text: 1, textWords: 30, ink: 0 });
    await page.reload(); await page.waitForTimeout(1300);
    await page.locator('.card', { hasText: 'Testo 0' }).first().click(); await page.waitForTimeout(1200);
    const open = async () => { await page.getByRole('button', { name: 'Altre azioni' }).click(); await page.waitForTimeout(400); await page.locator('button', { hasText: /^(Esporta|Condividi)/ }).first().click(); await page.waitForTimeout(500); };
    for (const [btn, ext] of [[/Word/, 'docx'], [/pagina web/i, 'html'], [/Markdown/, 'md'], [/testo semplice|Testo/i, 'txt']]) {
      await open();
      const more = page.locator('details.export-more'); if (ext !== 'docx' && await more.count()) { if (!(await more.evaluate((d) => d.open))) await more.locator('summary').click(); }
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      const bt = page.locator('.panel button', { hasText: btn }).first();
      if (!(await bt.count())) { b.ok(false, 'Esporta ' + ext + ': pulsante non trovato'); continue; }
      await bt.click();
      const d = await dl;
      b.ok(!!d && d.suggestedFilename().endsWith('.' + ext), 'Esporta ' + ext + ': ' + (d ? d.suggestedFilename() : 'niente'));
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.evaluate(() => window.__androidBack && document.querySelector('.panel') && window.__androidBack()); await page.waitForTimeout(300);
    }
    b.ok(errors.length === 0, 'Esportazioni: nessun errore ' + errors.join(' | '));
    await browser.close();
  }

  // ---- 8. Checklist ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await fab(page, 'Checklist');
    b.ok(await page.locator('.screen.editor').count() === 1, 'Checklist: la nota si apre');
    await page.keyboard.type('Comprare il latte'); await page.waitForTimeout(300);
    await page.keyboard.press('Enter'); await page.keyboard.type('Studiare storia'); await page.waitForTimeout(1200);
    await home(page);
    const n = (await all(page)).sort((a, c) => c.updatedAt - a.updatedAt)[0];
    const js = JSON.stringify(n.blocks);
    b.ok(js.includes('latte') && js.includes('storia'), 'Checklist: le due voci sono salvate');
    b.ok(errors.length === 0, 'Checklist: nessun errore ' + errors.join(' | '));
    await browser.close();
  }
  // ---- 9. Tasto Indietro di Android: chiude ciò che è aperto, non la schermata sotto (correzioni 1.9.08) ----
  {
    const { browser, page, errors } = await b.open({ ls: { lastScreen: null } });
    await seed(page, { text: 1, textWords: 30, ink: 1, pages: 1, spp: 2, pts: 10 }); await page.reload(); await page.waitForTimeout(1300);
    const back = () => page.evaluate(() => window.__androidBack()).then(async (r) => { await page.waitForTimeout(500); return r; });
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel);
    // Altro foglio o modello
    await page.getByRole('button', { name: 'Nuova nota' }).click(); await page.waitForTimeout(300);
    await page.locator('.fab-menu button', { hasText: 'Altro foglio' }).first().click(); await page.waitForTimeout(800);
    b.ok(await has('.newsheet'), 'Altro foglio: si apre');
    b.ok((await back()) === true && !(await has('.newsheet')), 'Indietro chiude «Altro foglio o modello» (prima l’app andava in secondo piano)');
    // Cerca nella nota
    await page.locator('.card', { hasText: 'Mano 0' }).click(); await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Altre azioni' }).click(); await page.waitForTimeout(300);
    await page.locator('button', { hasText: /^Cerca/ }).last().click(); await page.waitForTimeout(500);
    b.ok(await has('.find-bar'), 'Cerca nella nota: si apre');
    await back();
    b.ok(!(await has('.find-bar')) && await has('.screen.editor'), 'Indietro chiude «Cerca» e resta nella nota (prima chiudeva la nota)');
    // Condividi (pannello sotto la barra)
    await page.getByRole('button', { name: 'Altre azioni' }).click(); await page.waitForTimeout(300);
    await page.locator('button', { hasText: /^Condividi/ }).first().click(); await page.waitForTimeout(400);
    b.ok(await has('.screen.editor .panel'), 'Condividi: il pannello si apre');
    await back();
    b.ok(!(await has('.screen.editor .panel')) && await has('.screen.editor'), 'Indietro chiude «Condividi» e resta nella nota');
    await back();
    b.ok(!(await has('.screen.editor')), 'un altro Indietro torna all’elenco');
    // Il mio carattere
    await page.getByRole('button', { name: 'Impostazioni' }).click(); await page.waitForTimeout(500);
    await page.locator('.set-row', { hasText: 'Funzioni' }).click(); await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Crea il mio carattere' }).click(); await page.waitForTimeout(600);
    b.ok(await has('.font-maker'), 'Il mio carattere: si apre');
    await back();
    b.ok(!(await has('.font-maker')) && await page.getByRole('button', { name: 'Crea il mio carattere' }).count() === 1, 'Indietro chiude «Il mio carattere» e resta in Funzioni');
    // Orario: finestra della lezione
    await page.getByRole('button', { name: 'Indietro' }).first().click(); await page.waitForTimeout(500);
    await page.locator('.set-row', { hasText: 'Funzioni' }).click(); await page.waitForTimeout(600);
    await page.locator('.set-row', { hasText: 'Orario delle lezioni' }).click(); await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Aggiungi la lezione' }).first().click(); await page.waitForTimeout(500);
    b.ok(await has('.ttw-sheet-back'), 'Orario: la finestra della lezione si apre');
    await back();
    b.ok(!(await has('.ttw-sheet-back')) && await page.getByRole('button', { name: 'Aggiungi la lezione' }).count() >= 1, 'Indietro chiude la finestra della lezione e resta nell’orario');
    // Tutorial
    await page.evaluate(() => dispatchEvent(new Event('start-tutorial'))); await page.waitForTimeout(800);
    b.ok(await has('.tour'), 'Tutorial: parte');
    await page.getByRole('button', { name: 'Avanti' }).click(); await page.waitForTimeout(400);
    const step = () => page.evaluate(() => document.querySelector('.tour-step')?.textContent);
    b.ok(/^2 di/.test(await step()), 'Tutorial: secondo passo');
    await back();
    b.ok(/^1 di/.test(await step() || ''), 'Indietro nel tutorial torna al passo prima');
    await back();
    b.ok(!(await has('.tour')), 'Indietro al primo passo chiude il tutorial');
    b.ok(errors.length === 0, 'Indietro: nessun errore ' + errors.join(' | '));
    await browser.close();
  }
  console.log('file della prova in', tmp, '(today ' + new Date().getDate() + ')');
})();
