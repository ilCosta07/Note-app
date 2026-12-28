// Build di prova servita su localhost:4199 (vite preview). Uso: node scorciatoie-1.9.08.cjs
// Scorciatoie da tastiera: P E G L, Canc su lazo e forma aperta (con Annulla), Ctrl+N da elenco, cartella, nota e
// impostazioni, F1 e il foglio delle scorciatoie, guida, interruttori, e niente tasti rubati ai campi di testo.
const { open, ok } = require('./base.cjs');
(async () => {
  const { browser, page, errors } = await open();
  const id = await page.evaluate(() => new Promise((res) => {
    const u = () => crypto.randomUUID(), now = Date.now();
    const line = (y) => { const a = []; for (let i = 0; i <= 30; i++) a.push(150 + i * 6, y + Math.sin(i / 3) * 6, 0.5); return { tool: 'pen', color: '#e53935', size: 2, pressure: false, pts: a }; };
    const v = [[150, 350], [330, 350], [330, 450], [150, 450], [150, 350]];
    const rect = { tool: 'pen', color: '#1e88e5', size: 2, pressure: false, pts: v.flatMap(([x, y]) => [x, y, 0.5]), shape: { kind: 'polygon', v } };
    const n = { id: u(), title: 'Tasti', folder: 'cart1', blocks: [{ id: u(), type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: [{ id: 'p1', strokes: [line(150), line(200), rect] }] }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    const t = { id: u(), title: 'Solo testo', blocks: [{ id: u(), type: 'text', text: 'ciao' }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now - 5, deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app');
    q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(n); tx.objectStore('notes').put(t); tx.oncomplete = () => { q.result.close(); res(n.id); }; };
  }));
  const notes = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { res(r.result.map((n) => ({ id: n.id, title: n.title, folder: n.folder, ink: n.blocks[0]?.type === 'ink', n: n.blocks[0]?.pages?.[0]?.strokes?.length ?? -1 }))); q.result.close(); }; }; }));
  const strokes = async () => (await notes()).find((n) => n.id === id).n;
  const kind = () => page.evaluate(() => { const s = JSON.parse(localStorage.penCases); const c = s.cases.find((x) => x.id === s.caseId) ?? s.cases[0]; return [...c.tools, ...(s.shared ?? []), ...(s.extra ? [s.extra] : [])].find((x) => x.id === s.toolId)?.kind; });
  const press = async (k, ms = 250) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
  const sheet = page.locator('.keys-sheet');
  const loop = async (x0, y0, x1, y1) => {
    const b = await page.locator('.ink-sheet[data-page="p1"]').boundingBox(), k = b.width / 800;
    const at = (i) => { const t = (i / 40) * Math.PI * 2; return [b.x + ((x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(t)) * k, b.y + ((y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(t)) * k]; };
    await page.mouse.move(...at(0)); await page.mouse.down(); for (let i = 1; i <= 40; i++) await page.mouse.move(...at(i)); await page.mouse.up(); await page.waitForTimeout(500);
  };
  const openNote = async (t) => { await page.reload(); await page.waitForTimeout(1500); if (!(await page.locator('.editor').count())) await page.getByText(t).first().click(); await page.waitForTimeout(2000); };
  const toList = async () => { for (let i = 0; i < 4 && !(await page.locator('.fab').count()); i++) { await page.goBack(); await page.waitForTimeout(700); } };

  await openNote('Tasti');
  // ---- Strumenti
  for (const [k, want] of [['g', 'eraser'], ['l', 'lasso'], ['e', 'highlighter'], ['p', 'pen'], ['G', 'eraser']]) { await press(k); ok(await kind() === want, `${k}: ${want} (${await kind()})`); }
  await press('p'); await press('Control+l'); ok(await kind() === 'pen', 'Ctrl+L non cambia strumento');
  const title = page.locator('.editor input, .editor textarea').first();
  await title.click(); await page.keyboard.type('gel'); await page.waitForTimeout(300);
  ok(await kind() === 'pen' && /gel/.test(await title.inputValue()), 'nel titolo le lettere si scrivono e lo strumento non cambia');
  await press('Delete'); await page.evaluate(() => document.activeElement.blur());

  // ---- Canc
  await press('l'); await press('Delete', 1800); ok(await strokes() === 3, 'Canc senza selezione non toglie nulla');
  await loop(100, 100, 380, 250);
  ok(await page.locator('.sel-box').count() === 1, 'lazo: due righe selezionate');
  await press('Delete', 2200); ok(await strokes() === 1 && !(await page.locator('.sel-box').count()), `Canc elimina la selezione (${await strokes()})`);
  await press('Control+z', 2200); ok(await strokes() === 3, 'un solo Ctrl+Z la riporta');
  await loop(100, 100, 380, 250); await press('Backspace', 2200); ok(await strokes() === 1, 'anche il tasto Cancella all’indietro');
  await press('Control+z', 2200);
  await loop(100, 100, 380, 250); await press('F1'); await press('Delete', 500);
  ok(await sheet.count() === 1 && await page.locator('.sel-box').count() === 1, 'con una finestra aperta sopra, Canc non elimina');
  await press('Escape'); ok(!(await sheet.count()), 'Esc chiude l’elenco');
  await press('p'); ok(await kind() === 'pen', 'P con una selezione aperta passa alla penna');
  // Forma aperta con le maniglie: tenendo premuto o col tocco del lazo
  await press('l');
  const b = await page.locator('.ink-sheet[data-page="p1"]').boundingBox();
  await page.mouse.click(b.x + 240 * b.width / 800, b.y + 350 * b.width / 800); await page.waitForTimeout(700);
  const opened = await page.evaluate(() => !!document.querySelector('.shape-edit, .shape-tools, .sel-box'));
  ok(opened, 'tocco sulla forma: si apre');
  if (opened) { await press('Delete', 2200); ok(await strokes() === 2, `Canc elimina la forma (${await strokes()})`); await press('Control+z', 2200); ok(await strokes() === 3, 'Ctrl+Z riporta la forma'); }

  // ---- F1
  await press('F1'); ok(await sheet.locator('kbd').count() > 12, 'F1: elenco completo');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/scorciatoie.png' });
  const g0 = await kind(); await press('g'); ok(await kind() === g0, 'con l’elenco aperto le lettere non cambiano strumento');
  await press('Escape');

  // ---- Ctrl+N
  let before = await notes();
  const fresh = async () => { const now = await notes(); const f = now.filter((n) => !before.some((o) => o.id === n.id)); before = now; return f; };
  await press('Control+n', 2000); let f = await fresh();
  ok(f.length === 1 && f[0].ink && f[0].folder === 'cart1' && await page.locator('.editor .ink-sheet').count() > 0, 'Ctrl+N in una nota: nota rapida aperta, nella stessa cartella');
  await toList();
  before = await notes(); await press('Control+n', 2000); f = await fresh();
  ok(f.length === 1 && f[0].ink && !f[0].folder && await page.locator('.editor').count() === 1, 'Ctrl+N dall’elenco');
  await toList();
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'funzioni' }))); await page.waitForTimeout(1200);
  before = await notes();

  // ---- Impostazioni
  const card = page.locator('#set-tasti'); await card.scrollIntoViewIfNeeded();
  if (process.env.SHOTS) await card.screenshot({ path: process.env.SHOTS + '/impostazione.png' });
  await card.getByRole('button', { name: 'Mostra' }).click(); await page.waitForTimeout(400); ok(await sheet.count() === 1, 'Impostazioni: Mostra apre l’elenco');
  await press('Escape');
  await card.locator('.switch').nth(1).click();
  await openNote('Tasti'); await toList(); await page.getByText(/Tasti/).first().click(); await page.waitForTimeout(1800);
  await press('g'); ok(await kind() !== 'eraser', 'lettere spente: G non fa nulla');
  await press('F1'); ok(await sheet.count() === 1 && !(await sheet.getByText('Evidenziatore').count()), 'l’elenco non mostra le lettere spente'); await press('Escape');
  await page.evaluate(() => localStorage.setItem('keysOn', '0'));
  before = await notes(); await press('Control+n', 1200); ok(!(await fresh()).length, 'tutto spento: Ctrl+N non crea note');
  await press('F1'); ok(!(await sheet.count()), 'tutto spento: F1 non apre nulla');
  await page.locator('button.tb[aria-label^="Lazo"]').first().click(); await loop(100, 100, 380, 250);
  await press('Delete', 2000); ok(await strokes() === 3, 'tutto spento: Canc non elimina');
  await page.evaluate(() => { localStorage.removeItem('keysOn'); localStorage.removeItem('keyLetters'); });

  // ---- Nota di sola tastiera e guida
  await toList(); await page.getByText('Solo testo').first().click(); await page.waitForTimeout(1500);
  const k0 = await kind(); await page.evaluate(() => document.activeElement.blur()); await press(k0 === 'eraser' ? 'p' : 'g'); ok(await kind() === k0, 'in una nota di solo testo le lettere non cambiano strumento');
  await toList();
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'aiuto' }))); await page.waitForTimeout(1200);
  await page.locator('.guide-search').fill('scorciatoie'); await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Mostra le scorciatoie' }).click(); await page.waitForTimeout(400);
  ok(await sheet.count() === 1, 'Guida: «Mostra le scorciatoie» apre l’elenco');
  ok(!errors.length, 'nessun errore ' + errors.slice(0, 3).join(' | '));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
