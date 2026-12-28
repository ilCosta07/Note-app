// Build di prova servita su localhost:4199 (vite preview). Uso: NEWS=1.9.07 node lazo-pagine-incolla-1.9.08.cjs
// 1. Lazo da una pagina all'altra della stessa nota: la scrittura e il post-it passano sulla pagina dove si lascia la
//    penna (non finiscono più sotto la pagina nuova), restano selezionati, un solo Annulla li riporta indietro.
// 2. Lasciati fuori da ogni pagina tornano dentro la loro pagina.
// 3. Copia → «Incolla» in basso → tocco sul punto: la copia va lì (anche su un'altra pagina). Il tasto poi sparisce.
// 4. Lazo: tocco su un punto vuoto dopo Copia → «Incolla qui». Ctrl+C / Ctrl+V sotto il mouse.
// 5. Schermo diviso: dalla nota principale a quella affiancata con il lazo, e Incolla nella nota affiancata.
// 6. Impostazione «Tasto Incolla dopo Copia» spenta: niente tasto, Inserisci > Incolla funziona ancora.
const { open, ok } = require('./base.cjs');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 2300 } });
  const ids = await page.evaluate(() => new Promise((res) => {
    const u = () => crypto.randomUUID();
    const line = (x, y, w) => { const a = []; for (let i = 0; i <= 30; i++) a.push(x + (w * i) / 30, y + Math.sin(i / 3) * 6, 0.5); return { tool: 'pen', color: '#e53935', size: 2, pressure: false, pts: a }; };
    const ink = (pages) => ({ id: u(), type: 'ink', paper: { kind: 'grid', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages });
    const now = Date.now();
    const a = { id: u(), title: 'Nota A', blocks: [ink([{ id: 'pA1', strokes: [line(100, 200, 200), line(100, 240, 180)], items: [{ id: 'st1', type: 'sticky', color: '#fff3a3', text: 'Testo del post-it', x: 120, y: 280, w: 160, h: 90 }] }, { id: 'pA2', strokes: [] }])], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now + 10, deletedAt: null, dirty: 0 };
    const b = { id: u(), title: 'Nota B', blocks: [ink([{ id: 'pB1', strokes: [] }])], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app');
    q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(a); tx.objectStore('notes').put(b); tx.oncomplete = () => { q.result.close(); res([a.id, b.id]); }; };
  }));
  await page.reload(); await page.waitForTimeout(1500);
  const note = (id) => page.evaluate((id) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').get(id); r.onsuccess = () => { res(r.result); q.result.close(); }; }; }), id);
  const pages = async (id) => Object.fromEntries((await note(id)).blocks[0].pages.map((p) => [p.id, p]));
  const sheet = (id) => page.locator(`.ink-sheet[data-page="${id}"]`);
  const box = async (id) => (await sheet(id).boundingBox());
  const lassoAround = async (sh, x0, y0, x1, y1) => {
    const b = await box(sh); const c = [];
    for (let i = 0; i <= 40; i++) { const t = (i / 40) * Math.PI * 2; c.push([b.x + ((x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(t)) * b.width / 800, b.y + ((y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(t)) * b.width / 800]); }
    await page.mouse.move(c[0][0], c[0][1]); await page.mouse.down(); for (const p of c.slice(1)) await page.mouse.move(p[0], p[1], { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(500);
  };
  const dragSel = async (tx, ty, mid) => {
    const s = await page.locator('.sel-box').first().boundingBox();
    const sx = s.x + s.width / 2, sy = s.y + s.height / 2;
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move(tx, ty, { steps: 25 });
    if (mid) await mid();
    await page.mouse.up(); await page.waitForTimeout(900);
    return { sx, sy };
  };
  const units = (b, x, y) => [(x - b.x) * 800 / b.width, (y - b.y) * 800 / b.width];
  const inPage = (p, W = 800, H = 1131) => p.strokes.every((s) => { for (let i = 0; i < s.pts.length; i += 3) if (s.pts[i] < -1 || s.pts[i] > W + 1 || s.pts[i + 1] < -1 || s.pts[i + 1] > H + 1) return false; return true; }) && (p.items || []).every((i) => i.y >= 0 && i.y + i.h <= H + 1);
  const btn = (n) => page.getByRole('button', { name: n, exact: true }).first();

  await page.getByText('Nota A').first().click(); await page.waitForTimeout(2500);
  ok(await sheet('pA1').count() === 1 && await sheet('pA2').count() === 1, 'le due pagine della nota sono sullo schermo');
  await page.locator('button.tb[aria-label^="Lazo"]').first().click(); await page.waitForTimeout(200);

  // ---------------- 1. Da una pagina all'altra ----------------
  await lassoAround('pA1', 60, 150, 340, 400);
  ok(await page.locator('.sel-box').count() === 1, 'selezione con la scrittura e il post-it');
  const b2 = await box('pA2');
  let ghostSeen = false, dropSeen = false;
  await dragSel(b2.x + b2.width * 0.4, b2.y + 300, async () => { ghostSeen = await page.locator('.sel-ghost canvas').count() === 1 && await page.locator('.sel-ghost .sticky').count() === 1; dropSeen = await page.locator('.ink-sheet.sel-drop[data-page="pA2"]').count() === 1; if (process.env.SHOTS) await page.screenshot({ path: '/tmp/lazo-trascina.png', clip: { x: 0, y: 900, width: 1280, height: 1200 } }); });
  ok(ghostSeen, 'fuori dalla pagina la selezione si vede sopra tutto (scrittura e post-it)');
  ok(dropSeen, 'la pagina di arrivo si illumina');
  ok(await page.locator('.sel-ghost').count() === 0, 'la copia che segue la penna sparisce lasciando la penna');
  await page.waitForTimeout(1800);
  let P = await pages((await note(ids[0])).id);
  ok(P.pA1.strokes.length === 0 && !(P.pA1.items || []).length, 'la pagina 1 non ha più la scrittura né il post-it');
  ok(P.pA2.strokes.length === 2 && (P.pA2.items || []).length === 1 && P.pA2.items[0].text === 'Testo del post-it', 'la pagina 2 ha le due righe e il post-it');
  const [ux, uy] = units(b2, b2.x + b2.width * 0.4, b2.y + 300);
  const st = P.pA2.items[0];
  ok(inPage(P.pA2), 'tutto dentro la pagina 2');
  ok(Math.abs(st.y - (uy - 25)) < 60 && st.x > ux - 200 && st.x < ux + 100, `messi dove si è lasciata la penna (post-it a ${st.x.toFixed(0)},${st.y.toFixed(0)}, penna a ${ux.toFixed(0)},${uy.toFixed(0)})`);
  ok(await sheet('pA2').locator('.sel-box').count() === 1, 'restano selezionati sulla pagina 2');
  ok(await sheet('pA2').locator('.item.sticky').count() === 1 && await sheet('pA1').locator('.item.sticky').count() === 0, 'il post-it si vede sulla pagina 2, non sotto di essa');
  await page.mouse.click(10, 10); await page.waitForTimeout(200);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  ok(P.pA1.strokes.length === 2 && (P.pA1.items || []).length === 1 && P.pA2.strokes.length === 0 && !(P.pA2.items || []).length, 'un solo Annulla riporta tutto sulla pagina 1');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  ok(P.pA1.strokes.length === 0 && P.pA2.strokes.length === 2, 'Ripeti lo rimette sulla pagina 2');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(1500);

  // ---------------- 2. Fuori da ogni pagina ----------------
  await lassoAround('pA1', 60, 150, 340, 400);
  const b1 = await box('pA1');
  await dragSel(Math.min(1270, b1.x + b1.width + 200), b1.y + 300);
  await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  ok(P.pA1.strokes.length === 2 && inPage(P.pA1), 'lasciata fuori dalle pagine, la selezione torna dentro la sua pagina' + (b1.x + b1.width + 200 > 1270 ? ' (bordo destro)' : ''));
  await page.mouse.click(10, 10); await page.waitForTimeout(300);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(1500);
  ok(JSON.stringify((await pages(ids[0])).pA1.items[0].x) === '120', 'Annulla lo rimette dov\'era');

  // ---------------- 3. Copia e Incolla ----------------
  await lassoAround('pA1', 60, 150, 340, 400);
  await btn('Copia').click(); await page.waitForTimeout(400);
  ok(await page.locator('.paste-bar').count() === 1, 'dopo Copia compare «Incolla» in basso');
  const pb = await page.locator('.paste-bar').boundingBox();
  ok(pb && pb.y + pb.height <= 2300 - 10 && Math.abs(pb.x + pb.width / 2 - 640) < 2, 'il tasto è in basso al centro');
  await page.screenshot({ path: '/tmp/incolla-tasto.png', clip: { x: 0, y: 1500, width: 1280, height: 800 } });
  await page.mouse.click(10, 10); await page.waitForTimeout(200);
  await page.locator('.paste-bar .paste-go').click(); await page.waitForTimeout(200);
  ok(await page.locator('.paste-bar.armed').count() === 1, 'toccato Incolla: chiede il punto');
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/incolla-armato.png', clip: { x: 0, y: 1500, width: 1280, height: 800 } });
  const b2b = await box('pA2'); Object.assign(b2, b2b);
  if (process.env.DBG) console.log('pagina 2', JSON.stringify(b2b));
  const tx = b2.x + b2.width * 0.6, ty = b2.y + 350;
  if (process.env.DBG) console.log(await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); window.__ev = []; for (const t of ['pointerdown', 'pointerup']) addEventListener(t, (ev) => window.__ev.push(t + ':' + ev.target.className), true); return e.className + ' / ' + e.closest('.ink-sheet')?.dataset.page; }, [tx, ty]));
  await page.mouse.click(tx, ty); await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  if (process.env.DBG) console.log(JSON.stringify(Object.values(P).map((p) => [p.id, p.strokes.length, (p.items || []).length])), await page.locator('.paste-bar').count(), errors);
  ok(P.pA2.strokes.length === 2 && (P.pA2.items || []).length === 1 && P.pA1.strokes.length === 2, 'incollato sulla pagina 2, l\'originale resta sulla pagina 1');
  const [px, py] = units(b2, tx, ty);
  const pst = P.pA2.items[0];
  ok(Math.abs(pst.x + pst.w / 2 - px) < 150 && Math.abs(pst.y - py) < 150, `la copia è dove si è toccato (${(pst.x + pst.w / 2).toFixed(0)},${pst.y.toFixed(0)} ~ ${px.toFixed(0)},${py.toFixed(0)})`);
  ok(P.pA2.items[0].id !== 'st1', 'il post-it copiato è un oggetto nuovo');
  ok(await page.locator('.paste-bar').count() === 0, 'dopo aver incollato il tasto sparisce');
  ok(P.pA2.strokes.every((s) => s.pts.length === 93), 'nessun tratto scritto toccando la pagina per incollare');

  // ---------------- 4. Incolla qui con il lazo, Ctrl+C / Ctrl+V ----------------
  await page.mouse.click(10, 10); await page.waitForTimeout(200);
  await page.mouse.click(b2.x + 200, b2.y + 150); await page.waitForTimeout(400);
  ok(await sheet('pA2').locator('.paste-here').count() === 1, 'lazo: tocco su un punto vuoto → «Incolla qui»');
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/incolla-qui.png', clip: { x: b2.x, y: b2.y, width: 500, height: 300 } });
  await sheet('pA2').locator('.paste-here').click(); await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  ok(P.pA2.strokes.length === 4 && P.pA2.items.length === 2, 'Incolla qui: seconda copia sulla pagina 2');
  await page.mouse.click(10, 10); await page.waitForTimeout(200);
  await lassoAround('pA1', 60, 150, 340, 400);
  await page.keyboard.press('Control+c'); await page.waitForTimeout(300);
  await page.mouse.click(10, 10); await page.waitForTimeout(200);
  await page.mouse.move(b2.x + 300, b2.y + 500); await page.waitForTimeout(100);
  await page.keyboard.press('Control+v'); await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  ok(P.pA2.strokes.length === 6 && P.pA2.items.length === 3, 'Ctrl+C e Ctrl+V sotto il mouse');
  // Inserisci > Incolla (senza punto): la copia è nel mezzo di ciò che si vede, dentro la pagina.
  ok(inPage(P.pA2), 'ogni copia è dentro la pagina');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(1500);
  P = await pages(ids[0]);
  ok(P.pA2.strokes.length === 0 && P.pA1.strokes.length === 2, 'Annulla toglie le copie una alla volta');

  // ---------------- 5. Schermo diviso ----------------
  await page.evaluate((id) => dispatchEvent(new CustomEvent('open-link', { detail: { note: id } })), ids[1]); await page.waitForTimeout(2500);
  ok(await sheet('pB1').count() === 1, 'la nota B è aperta accanto');
  await sheet('pA1').scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  if (process.env.DBG) await page.screenshot({ path: '/tmp/split.png' });
  // In split screen the pages are smaller: the selection again.
  await lassoAround('pA1', 60, 150, 340, 400);
  ok(await page.locator('.sel-box').count() === 1, 'selezione nella nota A');
  const bb = await box('pB1');
  await dragSel(bb.x + bb.width * 0.5, bb.y + Math.min(bb.height * 0.3, 400));
  await page.waitForTimeout(2500);
  const A = await pages(ids[0]), B = await pages(ids[1]);
  ok(A.pA1.strokes.length === 0 && !(A.pA1.items || []).length, 'nella nota A non c\'è più');
  ok(B.pB1.strokes.length === 2 && (B.pB1.items || []).length === 1 && inPage(B.pB1), 'spostato nella nota B affiancata, dentro la pagina');
  ok(await sheet('pB1').locator('.sel-box').count() === 1, 'resta selezionato nella nota B');
  // Copia dalla nota B, incolla nella A.
  await btn('Copia').click(); await page.waitForTimeout(300);
  await page.mouse.click(5, 5); await page.waitForTimeout(200);
  await page.locator('.paste-bar .paste-go').click(); await page.waitForTimeout(200);
  const ba = await box('pA1');
  await page.mouse.click(ba.x + ba.width * 0.5, ba.y + 200); await page.waitForTimeout(2500);
  ok((await pages(ids[0])).pA1.strokes.length === 2, 'copiato dalla nota B e incollato nella nota A');

  // ---------------- 6. Impostazione spenta ----------------
  await page.evaluate(() => localStorage.setItem('pasteBar', '0'));
  await lassoAround('pA1', 20, 20, 780, 1000);
  await btn('Copia').click(); await page.waitForTimeout(300);
  ok(await page.locator('.paste-bar').count() === 0, 'impostazione spenta: nessun tasto Incolla');
  await page.mouse.click(5, 5); await page.waitForTimeout(200);

  ok(!errors.length, 'nessun errore nella pagina' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await page.screenshot({ path: '/tmp/lazo-fine.png' });
  await browser.close();
})();
