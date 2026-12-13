// Prove delle funzioni 1.9.03 nell’app (piano esame, ripasso ad alta voce, promemoria con orario). Servono: build `--mode test` servita con `vite preview --port 4299`.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.addInitScript(() => {
    for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v);
    // fake voice: records what is read
    window.__said = [];
    const fake = { speak(u) { window.__said.push(u.text); setTimeout(() => u.onend && u.onend(), 20); }, cancel() {}, getVoices() { return []; } };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  });
  await p.goto('http://localhost:4299/'); await p.waitForTimeout(2000);
  // seed: a deck with 8 cards from 2 notes, and a handwritten note with a reminder mark
  await p.evaluate(() => new Promise((res) => {
    const now = Date.now(); const cards = Array.from({ length: 8 }, (_, i) => ({ id: 'c' + i, kind: 'basic', front: 'Domanda ' + i, back: 'Risposta ' + i, created: now, src: { note: 'src' + (i % 2), label: 'Lezione ' + (i % 2) } }));
    const deck = { id: 'deck1', title: 'Storia', blocks: [{ id: 'cb', type: 'cards', cards }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    const ink = { id: 'ink1', title: 'Chimica', blocks: [{ id: 'ib', type: 'ink', paper: { kind: 'blank', spacing: 5, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: [{ id: 'pg1', strokes: [], items: [{ id: 'mk', type: 'mark', mark: 'todo', text: 'manca slide 13', x: 200, y: 200, w: 28, h: 28 }] }] }], tags: [], color: 'none', pinned: false, createdAt: now - 1, updatedAt: now - 1, deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(deck); tx.objectStore('notes').put(ink); tx.oncomplete = () => res(); };
  }));
  await p.reload(); await p.waitForTimeout(1500);
  await p.getByText('Storia').first().click(); await p.waitForTimeout(1200);
  // exam date in 5 days
  const d = new Date(); d.setDate(d.getDate() + 5);
  await p.getByLabel('Data dell’esame').fill(d.toLocaleDateString('sv-SE')); await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Piano verso l’esame' }).click(); await p.waitForTimeout(400);
  const rows = await p.locator('.exam-days li').allInnerTexts();
  ok(rows.length === 5 && /Oggi/.test(rows[0]) && /Ripasso generale/.test(rows[4]), 'piano: ' + rows.map((r) => r.replace(/\n/g, ' ')).join(' / '));
  ok(rows.some((r) => /Rileggi:.*Lezione/.test(r)), 'note da rileggere nel piano');
  await p.screenshot({ path: '/tmp/claude-0/t4/plan.png' });
  // review aloud
  await p.getByRole('button', { name: /Ripassa \(/ }).click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Leggi le carte ad alta voce' }).click(); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Mostra la risposta' }).click(); await p.waitForTimeout(400);
  const said = await p.evaluate(() => window.__said);
  ok(said.includes('Domanda 0') && said.includes('Risposta 0'), 'domanda e risposta lette: ' + JSON.stringify(said));
  await p.screenshot({ path: '/tmp/claude-0/t4/review.png' });
  await p.getByRole('button', { name: /^Bene/ }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'Mostra la risposta' }).click(); await p.getByRole('button', { name: /^Di nuovo/ }).click(); await p.waitForTimeout(300);
  const log = await p.evaluate(() => JSON.parse(localStorage.getItem('studyLog') || '{}'));
  const today = Object.values(log)[0] || {};
  ok(today.cards === 2 && today.right === 1, 'registro di studio: ' + JSON.stringify(log));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.goBack(); await p.waitForTimeout(800);
  // reminder with time on a mark (notices on)
  await p.evaluate(() => localStorage.setItem('notifyPrefs', JSON.stringify({ on: true })));
  await p.getByText('Chimica').first().click(); await p.waitForTimeout(1500);
  const mk = p.locator('[class*="mark"]').filter({ hasNot: p.locator('.mark-pop') }).first();
  const pins = await p.locator('.page-mark, .ink-mark, [data-mark]').count();
  console.log('segni trovati', pins, await p.locator('[class*=mark]').evaluateAll((e) => e.map((x) => x.className).slice(0, 8)));
  await p.locator('.page-mark, .ink-mark, [data-mark], .mark-item').first().click({ timeout: 5000 }).catch((e) => console.log('click mark', e.message.split('\n')[0]));
  await p.waitForTimeout(500);
  const has = await p.getByRole('button', { name: 'Domani alle 9' }).count();
  ok(has === 1, 'nel promemoria compare la scelta dell’orario');
  if (has) {
    await p.getByRole('button', { name: 'Domani alle 9' }).click(); await p.waitForTimeout(3500);
    const at = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const g = q.result.transaction('notes').objectStore('notes').get('ink1'); g.onsuccess = () => r(g.result.blocks[0].pages[0].items[0].at); }; }));
    const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0);
    ok(at === t.getTime(), 'orario salvato nella nota: ' + new Date(at).toString());
    await p.screenshot({ path: '/tmp/claude-0/t4/mark.png' });
  }
  ok(!errs.length, 'nessun errore: ' + errs.join(' | '));
  await b.close();
})();
