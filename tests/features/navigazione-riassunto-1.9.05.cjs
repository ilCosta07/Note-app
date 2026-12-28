// 1.9.05: freccia indietro e tasto Home nelle note, riassunto formattato e che non si perde, importazione con cartelle ed etichette.
// Uso: build di prova servita su :4199, poi `node tests/features/navigazione-riassunto-1.9.05.cjs [tablet|telefono|pc]`.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const VIEW = { tablet: { width: 1200, height: 800, touch: true }, telefono: { width: 412, height: 880, touch: true }, pc: { width: 1366, height: 768, touch: false } }[process.argv[2] || 'tablet'];
const MD = '## Punti principali\n\n* **Impero romano**: nasce nel *27 a.C.* con Augusto.\n* Le **province** sono governate da proconsoli.\n  * sotto-punto\n1. primo\n2. secondo\n\n**In sintesi:** Roma diventa un impero.';
const orgs = JSON.stringify({ folders: [{ id: 'f1', name: 'Scuola', parent: null, color: '#4f7fb8', icon: 'folder', order: 0 }, { id: 'f2', name: 'Storia', parent: 'f1', color: '#3f8f73', icon: 'folder', order: 0 }, { id: 'f3', name: 'Fisica', parent: 'f1', color: '#c47a4c', icon: 'folder', order: 1 }], tags: {} });

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, hasTouch: VIEW.touch, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  await page.addInitScript(([o]) => {
    if (!sessionStorage.getItem('init')) {
      sessionStorage.setItem('init', '1');
      const s = { newsOn: '0', newsSeen: '1.9.04', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', wordCheck: '0', orgs: o, lastScreen: 'null' };
      for (const k in s) localStorage.setItem(k, s[k]);
    }
    globalThis.__gemmaCalls = 0;
    globalThis.__gemmaMock = async (q) => { globalThis.__gemmaCalls++; await new Promise((r) => setTimeout(r, globalThis.__gemmaWait || 300)); return globalThis.__gemmaAnswer || 'ok'; };
  }, [orgs]);
  await page.goto('http://localhost:' + (process.env.PORT || 4199) + '/'); await page.waitForTimeout(1500);
  const now = Date.now();
  const text = 'L’impero romano nasce nel 27 a.C. con Augusto, primo imperatore. Le province sono governate da proconsoli e propretori. Il senato perde potere. '.repeat(3);
  await page.evaluate(([text, now]) => new Promise((res) => {
    const q = indexedDB.open('note-app');
    q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); const st = tx.objectStore('notes');
      const mk = (id, title, folder, t) => st.put({ id, title, folder, blocks: [{ id: id + 'b', type: 'text', text: t }], tags: id === 'A' ? ['storia'] : [], color: 'none', pinned: false, createdAt: now, updatedAt: now - (id === 'A' ? 0 : 1000), deletedAt: null, dirty: 0 });
      mk('A', 'Roma antica', 'f2', text); mk('B', 'Grecia', undefined, 'Atene e Sparta. '.repeat(10)); mk('C', 'Vettori', 'f3', 'Somma di vettori. '.repeat(10));
      tx.oncomplete = () => { q.result.close(); res(); }; };
  }), [text, now]);
  await page.reload(); await page.waitForTimeout(1500);
  const where = () => page.evaluate(() => ({ editor: !!document.querySelector('.screen.editor'), note: document.querySelector('.screen.editor')?.getAttribute('data-note') ?? null, head: document.querySelector('.crumbs')?.textContent?.trim().slice(0, 60) ?? 'principale', depth: history.length }));
  const openFolder = async (name) => { await page.locator('.folder-card', { hasText: name }).first().click(); await page.waitForTimeout(500); };
  const openNote = async (title) => { await page.getByText(title, { exact: true }).first().click(); await page.waitForTimeout(900); };

  // ---- 1. Indietro e Home ----
  await openFolder('Scuola'); await openFolder('Storia'); await openNote('Roma antica');
  let w = await where();
  ok(w.editor && w.note === 'A', 'nota aperta da Scuola › Storia');
  ok(await page.locator('.note-home').count() === 1, 'tasto Home nella nota');
  ok(await page.getByRole('button', { name: 'Indietro', exact: true }).count() === 0, 'nessuna freccia indietro accanto alla casetta (1.9.07)');
  // A note opened from a link inside A.
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-link', { detail: { note: 'B' } })));
  await page.waitForTimeout(1200);
  w = await where();
  const sideBySide = await page.locator('.pane.side').count();
  if (!sideBySide) {
    ok(w.note === 'B', 'link: si apre la nota B');
    await page.goBack(); await page.waitForTimeout(900);
    w = await where();
    ok(!w.editor && /Storia/.test(w.head), 'indietro da B (aperta da A) torna alla cartella Storia, non ad A: ' + w.head);
    await openNote('Roma antica');
  } else ok(true, 'link: B affiancata (schermo largo)');
  // Hardware back (Android) from a note opened by a link: also to the folder.
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-link', { detail: { note: 'C' } })));
  await page.waitForTimeout(1200);
  if (!(await page.locator('.pane.side').count())) {
    await page.goBack(); await page.waitForTimeout(1200);
    w = await where();
    ok(!w.editor && /Storia/.test(w.head), 'indietro del sistema da C (aperta da A) torna a Storia: ' + w.head);
    await page.goBack(); await page.waitForTimeout(900);
    w = await where();
    ok(!w.editor && /Scuola$/.test(w.head), 'indietro del sistema ancora: cartella Scuola: ' + w.head);
    await openFolder('Storia'); await openNote('Roma antica');
  }
  await page.locator('.note-home').click(); await page.waitForTimeout(1000);
  w = await where();
  ok(!w.editor && /Storia/.test(w.head), 'Home da una nota aperta in Storia: torna alla cartella Storia: ' + w.head);
  // From the root, the house goes to the main screen.
  for (let i = 0; i < 4 && (await where()).head !== 'principale'; i++) { await page.goBack(); await page.waitForTimeout(700); }
  await openNote('Grecia');
  await page.locator('.note-home').click(); await page.waitForTimeout(1000);
  w = await where();
  const atRoot = await page.locator('.folder-card', { hasText: 'Scuola' }).count();
  ok(!w.editor && atRoot > 0, 'Home da una nota della schermata principale: schermata principale con le cartelle');
  // Simple path: list → note → back
  await openNote('Grecia');
  await page.goBack(); await page.waitForTimeout(800);
  ok(!(await where()).editor, 'elenco → nota → indietro: elenco');
  // Settings: Home can be turned off.
  await page.evaluate(() => localStorage.setItem('noteHome', '0'));
  await openNote('Grecia');
  ok(await page.locator('.note-home').count() === 0, 'Home spento in Impostazioni: non c’è');
  ok(await page.getByRole('button', { name: 'Indietro', exact: true }).count() === 1, 'senza casetta torna la freccia indietro');
  await page.evaluate(() => localStorage.removeItem('noteHome'));
  await page.getByRole('button', { name: 'Indietro', exact: true }).first().click(); await page.waitForTimeout(800);

  // ---- 2. Riassunto ----
  await page.evaluate((md) => { globalThis.__gemmaAnswer = md; globalThis.__gemmaWait = 1500; }, MD);
  await openFolder('Scuola'); await openFolder('Storia'); await openNote('Roma antica');
  const summary = async () => { await page.getByRole('button', { name: 'Altre azioni' }).first().click(); await page.waitForTimeout(300); await page.getByRole('button', { name: 'Riassunto della nota' }).click(); await page.waitForTimeout(400); };
  await summary();
  ok(await page.locator('.sheet.assist').count() === 1, 'pannello del riassunto aperto');
  // Tap outside while it is writing.
  await page.mouse.click(10, 70); await page.waitForTimeout(300);
  ok(await page.locator('.sheet.assist').count() === 1, 'tocco fuori mentre scrive: resta aperto');
  await page.waitForTimeout(1800);
  const out = page.locator('.assist-out');
  const txt = await out.innerText();
  ok(!/\*|#/.test(txt), 'niente asterischi né cancelletti: ' + JSON.stringify(txt.slice(0, 80)));
  ok(await out.locator('b').count() >= 2 && await out.locator('ul li').count() >= 2 && await out.locator('ol li').count() === 2 && await out.locator('h4').count() >= 1 && await out.locator('i').count() === 1, 'grassetto, elenchi, titoli, corsivo');
  await page.screenshot({ path: `/tmp/shots/riassunto-${process.argv[2] || 'tablet'}.png` });
  await page.mouse.click(10, 70); await page.waitForTimeout(300);
  ok(await page.locator('.sheet.assist').count() === 1, 'tocco fuori a riassunto finito: resta aperto');
  const calls = await page.evaluate(() => globalThis.__gemmaCalls);
  await page.locator('.sheet.assist').getByRole('button', { name: 'Chiudi' }).click(); await page.waitForTimeout(300);
  ok(await page.locator('.sheet.assist').count() === 0, 'X lo chiude');
  await summary();
  ok(await page.locator('.assist-out li').count() >= 2 && (await page.evaluate(() => globalThis.__gemmaCalls)) === calls, 'richiesto di nuovo: ricompare subito, senza rifarlo');
  await page.getByRole('button', { name: 'Rifai' }).click(); await page.waitForTimeout(2200);
  ok((await page.evaluate(() => globalThis.__gemmaCalls)) === calls + 1 && await page.locator('.assist-out li').count() >= 2, 'Rifai: lo scrive di nuovo');
  await page.getByRole('button', { name: 'Aggiungi alla nota' }).click(); await page.waitForTimeout(1500);
  const added = await page.evaluate(() => new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const g = q.result.transaction('notes').objectStore('notes').get('A'); g.onsuccess = () => { r(g.result.blocks[g.result.blocks.length - 1]); q.result.close(); }; }; }));
  ok(added && !/\*/.test(added.text) && /• /.test(added.text) && /<b>/.test(added.html || '') && /<li>/.test(added.html || ''), 'aggiunto alla nota formattato, senza asterischi');
  // Esc closes it (PC).
  await summary(); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(await page.locator('.sheet.assist').count() === 0, 'Esc lo chiude');
  // Closed while writing (X), asked again: it answers (nothing left waiting).
  await page.evaluate(() => { globalThis.__gemmaAnswer = '* nuovo'; });
  await page.evaluate(() => dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'riassunto', text: 'Testo diverso. '.repeat(10), note: 'A' } })));
  await page.waitForTimeout(300);
  await page.locator('.sheet.assist').getByRole('button', { name: 'Chiudi' }).click(); await page.waitForTimeout(200);
  await page.evaluate(() => dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'riassunto', text: 'Testo diverso. '.repeat(10), note: 'A' } })));
  await page.waitForTimeout(2500);
  ok(/nuovo/.test(await page.locator('.assist-out').innerText().catch(() => '')), 'chiuso mentre scriveva e richiesto: risponde');
  await page.locator('.sheet.assist').getByRole('button', { name: 'Chiudi' }).click();
  await page.locator('.note-home').click(); await page.waitForTimeout(800);

  // ---- 3. Importazione ----
  const notes = () => page.evaluate(() => new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const g = q.result.transaction('notes').objectStore('notes').getAll(); g.onsuccess = () => { r(g.result.map((n) => ({ t: n.title, f: n.folder, tags: n.tags, fav: n.fav }))); q.result.close(); }; }; }));
  const fi = page.locator('input[type=file]').first();
  await fi.setInputFiles({ name: 'lezione.txt', mimeType: 'text/plain', buffer: Buffer.from('Appunti di storia') });
  await page.waitForTimeout(1200);
  ok(await page.locator('.import-sheet').count() === 1, 'scheda «File importato»');
  ok(await page.locator('.import-folders .chip', { hasText: 'Scuola' }).count() === 1, 'cartelle principali come pulsanti');
  await page.mouse.click(5, 5); await page.waitForTimeout(300);
  ok(await page.locator('.import-sheet').count() === 1, 'tocco fuori: la scheda resta');
  await page.getByRole('button', { name: 'Tutte le cartelle…' }).click();
  await page.locator('.import-tree .more-item', { hasText: 'Storia' }).click();
  ok(/Scuola › Storia/.test(await page.locator('.import-path').innerText()), 'Storia scelta dall’elenco, con il percorso');
  await page.locator('.import-tag-in').fill('esame,');
  ok(await page.locator('.import-tags .chip.on', { hasText: '#esame' }).count() === 1, 'etichetta aggiunta con la virgola');
  await page.locator('.import-tags.sugg .chip', { hasText: '#storia' }).click();
  await page.locator('.import-tag-in').fill('ripasso');
  await page.locator('.import-tags .chip.add').click();
  ok(await page.locator('.import-tags .chip.on').count() === 3, 'etichetta già usata toccata e «Aggiungi»');
  await page.screenshot({ path: `/tmp/shots/import-${process.argv[2] || 'tablet'}.png` });
  await page.locator('.import-ok').click(); await page.waitForTimeout(1500);
  let n = (await notes()).find((x) => x.t === 'lezione');
  ok(n && n.f === 'f2' && ['esame', 'storia', 'ripasso'].every((t) => n.tags.includes(t)), 'salvata in Storia con 3 etichette: ' + JSON.stringify(n));
  await page.locator('.note-home').click().catch(() => {}); await page.waitForTimeout(800);
  // Next import: Storia among the last used; three files with the same choices.
  await page.locator('input[type=file]').first().setInputFiles([
    { name: 'uno.txt', mimeType: 'text/plain', buffer: Buffer.from('uno') },
    { name: 'due.txt', mimeType: 'text/plain', buffer: Buffer.from('due due') },
    { name: 'tre.txt', mimeType: 'text/plain', buffer: Buffer.from('tre tre tre') }]);
  await page.waitForTimeout(2500);
  ok(await page.locator('.import-folders .chip[data-folder="f2"]').count() === 1, 'Storia tra le ultime cartelle usate');
  await page.locator('.import-folders .chip[data-folder="f2"]').click();
  await page.locator('.import-tags.sugg .chip', { hasText: '#esame' }).click();
  const same = page.locator('.import-same input');
  if (await same.count()) {
    await same.check();
    await page.locator('.import-ok').click(); await page.waitForTimeout(2500);
    const l = await notes();
    const three = ['uno', 'due', 'tre'].map((t) => l.find((x) => x.t === t));
    ok(three.every((x) => x && x.f === 'f2' && x.tags.includes('esame')), 'tre file: stesse scelte per tutti: ' + JSON.stringify(three));
    ok(await page.locator('.import-sheet').count() === 0, 'nessuna altra domanda');
  } else ok(false, 'opzione «stesse scelte» non mostrata');
  // Nuova cartella
  await page.locator('.note-home').click().catch(() => {}); await page.waitForTimeout(800);
  await fi.setInputFiles({ name: 'quattro.txt', mimeType: 'text/plain', buffer: Buffer.from('quattro') });
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Nuova', exact: true }).click(); await page.waitForTimeout(300);
  await page.locator('.dlg-backdrop input').fill('Latino'); await page.locator('.dlg-backdrop input').press('Enter'); await page.waitForTimeout(300);
  ok(await page.locator('.import-folders .chip.on', { hasText: 'Latino' }).count() === 1, 'nuova cartella creata e scelta');
  await page.locator('.import-ok').click(); await page.waitForTimeout(1200);
  const fid = await page.evaluate(() => JSON.parse(localStorage.getItem('orgs')).folders.find((f) => f.name === 'Latino')?.id);
  n = (await notes()).find((x) => x.t === 'quattro');
  ok(fid && n.f === fid, 'nota nella nuova cartella');
  console.log(errors.join('\n') || 'nessun errore');
  await browser.close();
})();
