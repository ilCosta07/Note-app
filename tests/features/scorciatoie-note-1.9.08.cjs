// Build di prova servita su localhost:4199 (vite preview). Uso: node scorciatoie-note-1.9.08.cjs
// Ctrl+N dentro una cartella, nel cestino e nella cartella sicura (la nota resta privata); Canc su un grafico aperto.
const { open, ok } = require('./base.cjs');
(async () => {
  const { browser, page, errors } = await open();
  const notes = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { res(r.result.map((n) => ({ id: n.id, folder: n.folder, secure: !!n.secure, encrypt: !!n.encrypt, readable: !!n.blocks?.length, n: n.blocks?.[0]?.pages?.[0]?.strokes?.length ?? -1 }))); q.result.close(); }; }; }));
  page.setDefaultTimeout(6000);
  let before = await notes();
  const ctrlN = async () => { before = await notes(); await page.keyboard.press('Control+n'); await page.waitForTimeout(1800); const b = before; return (await notes()).filter((n) => !b.some((o) => o.id === n.id)); };
  const back = async () => { await page.goBack(); await page.waitForTimeout(900); };

  // ---- Cartella
  await page.locator('.bar button[aria-label="Altro"]').first().click(); await page.waitForTimeout(400);
  await page.locator('.fab-menu').getByText('Nuova cartella').click(); await page.waitForTimeout(400);
  await page.locator('.dlg-input').fill('Fisica'); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
  await page.getByText('Fisica').first().click(); await page.waitForTimeout(900);
  let f = await ctrlN(); ok(f.length === 1 && !!f[0].folder, 'Ctrl+N dentro una cartella: la nota è in quella cartella');
  await back(); await back();

  // ---- Cestino
  await page.locator('.bar button[aria-label="Altro"]').first().click(); await page.waitForTimeout(400);
  await page.locator('.fab-menu').getByText('Cestino').click(); await page.waitForTimeout(900);
  f = await ctrlN(); ok(f.length === 1 && !f[0].folder && await page.locator('.editor').count() === 1, 'Ctrl+N dal cestino: una nota normale');

  // ---- Canc su un grafico (gruppo di tratti con «graph»)
  const gid = f[0].id;
  await page.evaluate((gid) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'), st = tx.objectStore('notes'), r = st.get(gid);
    r.onsuccess = () => { const n = r.result, L = (x0, y0, x1, y1, more) => ({ tool: 'pen', color: '#1e88e5', size: 2, pressure: false, group: 'g1', pts: [x0, y0, 0.5, (x0 + x1) / 2, (y0 + y1) / 2, 0.5, x1, y1, 0.5], ...more });
      const graph = { id: 'axes', c: [300, 300], w: 200, h: 200, size: 2, quad: 4, ticks: true }; n.title = 'Con grafico'; n.blocks[0].pages[0].strokes = [L(200, 300, 400, 300, { graph }), L(300, 200, 300, 400, { graph }), { ...L(100, 100, 200, 100), group: undefined }]; st.put(n); };
    tx.oncomplete = () => { q.result.close(); res(); }; }; }), gid);
  await back(); await back();
  await page.reload(); await page.waitForTimeout(1500);
  await page.getByText('Con grafico').first().click(); await page.waitForTimeout(2000);
  const count = async () => (await notes()).find((n) => n.id === gid).n;
  await page.keyboard.press('l'); await page.waitForTimeout(200);
  const b = await page.locator('.ink-sheet').first().boundingBox();
  await page.mouse.click(b.x + 350 * b.width / 800, b.y + 300 * b.width / 800); await page.waitForTimeout(700);
  ok(await page.locator('.graph-box').count() === 1, 'tocco sul grafico: si apre');
  await page.keyboard.press('Delete'); await page.waitForTimeout(2200);
  ok(await count() === 1 && !(await page.locator('.graph-box').count()), `Canc elimina il grafico intero e solo quello (${await count()})`);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(2200); ok(await count() === 3, 'un solo Ctrl+Z lo riporta');
  await back();

  // ---- Cartella sicura
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'dati' }))); await page.waitForTimeout(1200);
  await page.locator('#set-cartella button').first().click(); await page.waitForTimeout(900);
  f = await ctrlN(); ok(f.length === 0, 'cartella sicura ancora chiusa: Ctrl+N non crea nulla');
  for (let k = 0; k < 2; k++) { for (const d of '2468') await page.locator('.keypad').getByRole('button', { name: d, exact: true }).click(); await page.locator('.kp-ok').click(); await page.waitForTimeout(1500); }
  ok(await page.locator('.fab').count() === 1, 'cartella sicura creata e aperta');
  f = await ctrlN(); ok(f.length === 1 && f[0].secure && f[0].encrypt && !f[0].readable, 'Ctrl+N nella cartella sicura: nota sicura e cifrata');
  f = await ctrlN(); ok(f.length === 1 && f[0].secure && f[0].encrypt && !f[0].readable, 'Ctrl+N con una nota sicura aperta: anche la nuova è sicura e cifrata');
  ok(await page.locator('.editor .ink-sheet').count() > 0, 'la nota sicura nuova si apre');
  ok(!errors.length, 'nessun errore ' + errors.slice(0, 3).join(' | '));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
