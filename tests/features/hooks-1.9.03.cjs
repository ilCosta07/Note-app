// Prove dei collegamenti delle funzioni 1.9.03: Impostazioni → Funzioni, menu +, statistiche nella home,
// leggi ad alta voce dal menu della nota, esporta nel calendario, novità. Build `--mode test` con `vite preview --port 4299`.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const shot = process.env.SHOTS || '/tmp/claude-0/t4';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v);
      const day = (d) => { const t = new Date(); t.setDate(t.getDate() - d); return t.toLocaleDateString('sv-SE'); };
      localStorage.setItem('studyLog', JSON.stringify({ [day(0)]: { cards: 12, right: 9, min: 25 }, [day(1)]: { cards: 5, right: 5, min: 0 } }));
    }
    window.__said = [];
    const fake = { speak(u) { window.__said.push(u.text); setTimeout(() => u.onend && u.onend(), 20); }, cancel() {}, pause() {}, resume() {}, getVoices() { return []; } };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  });
  await p.goto('http://localhost:4299/'); await p.waitForTimeout(2200);
  // seed: a text note
  await p.evaluate(() => new Promise((res) => {
    const now = Date.now();
    const n = { id: 'tx1', title: 'Rivoluzione francese', blocks: [{ id: 't', type: 'text', text: 'Nel 1789 cade la Bastiglia. Poi arriva la Costituzione.' }], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now, deletedAt: null, dirty: 0 };
    const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(n); tx.oncomplete = () => res(); };
  }));
  await p.reload(); await p.waitForTimeout(1800);

  // 1. statistics on the home page
  const box = p.locator('.stats-box');
  ok(await box.count() === 1, 'statistiche nella pagina iniziale');
  const txt = (await box.innerText()).replace(/\n/g, ' ');
  ok(/2\s*giorni di fila/.test(txt) && /17\s*carte in 7 giorni · 82% giuste/.test(txt) && /25\s*minuti/.test(txt), 'numeri: ' + txt);
  await p.screenshot({ path: shot + '/home.png' });

  // 2. + menu → Scansiona fogli
  await p.getByRole('button', { name: 'Nuova nota' }).click(); await p.waitForTimeout(300);
  ok(await p.getByRole('button', { name: /Scansiona fogli/ }).count() === 1, 'menu +: Scansiona fogli');
  await p.screenshot({ path: shot + '/plus.png' });
  await p.getByRole('button', { name: /Scansiona fogli/ }).click(); await p.waitForTimeout(800);
  ok(await p.locator('.scan[role=dialog]').count() === 1, 'si apre la scansione');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  const close = p.locator('.scan').getByRole('button', { name: /Chiudi/ }).first();
  if (await close.count()) await close.click(); await p.waitForTimeout(300);
  ok(await p.locator('.scan').count() === 0, 'la scansione si chiude');

  // 3. note menu → Leggi ad alta voce
  await p.getByText('Rivoluzione francese').first().click(); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Altre azioni' }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'Leggi ad alta voce' }).click(); await p.waitForTimeout(800);
  const said = await p.evaluate(() => window.__said);
  ok(said.join(' ').includes('Rivoluzione francese') && said.join(' ').includes('Bastiglia'), 'nota letta: ' + JSON.stringify(said));
  ok(await p.locator('.speak-bar').count() === 1, 'barra della lettura');
  await p.screenshot({ path: shot + '/speak.png' });
  await p.locator('.speak-bar').getByRole('button', { name: /Chiudi|Ferma/ }).first().click().catch(() => {});
  await p.waitForTimeout(300);
  await p.goBack(); await p.waitForTimeout(800);

  // 4. settings → Funzioni: the four cards, and search
  await p.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'funzioni' }))); await p.waitForTimeout(900);
  for (const id of ['avvisi', 'statistiche', 'voce', 'scansione']) ok(await p.locator('#set-' + id).count() === 1, 'scheda ' + id);
  await p.locator('#set-avvisi').scrollIntoViewIfNeeded();
  await p.screenshot({ path: shot + '/settings.png', fullPage: false });
  // speed choice
  await p.locator('#set-voce').getByRole('button', { name: '1,25×' }).click();
  ok((await p.evaluate(() => JSON.parse(localStorage.getItem('speakPrefs')).rate)) === 1.25, 'velocità salvata');
  // scan off → gone from the + menu
  await p.locator('#set-scansione input[type=checkbox]').uncheck();
  ok(await p.evaluate(() => localStorage.getItem('scanOn')) === '0', 'scansione spenta');
  // statistics reset
  await p.locator('#set-statistiche').getByRole('button', { name: 'Azzera' }).click();
  ok(await p.evaluate(() => localStorage.getItem('studyLog')) === null, 'statistiche azzerate');
  // notices on (permission granted in the test)
  await ctx.grantPermissions(['notifications']);
  await p.locator('#set-avvisi input[type=checkbox]').first().click(); await p.waitForTimeout(800);
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('notifyPrefs') || '{}').on) === true, 'avvisi accesi');
  ok(await p.locator('#set-avvisi input[type=checkbox]').count() === 5, 'sotto-opzioni degli avvisi');
  await p.locator('#set-avvisi').screenshot({ path: shot + '/avvisi.png' });
  // search
  await p.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: '' }))); await p.waitForTimeout(600);
  const search = p.locator('input[type=search], .set-search input').first();
  if (await search.count()) {
    await search.fill('notifiche'); await p.waitForTimeout(300);
    ok(await p.getByText('Promemoria e avvisi').count() > 0, 'ricerca «notifiche» trova Promemoria e avvisi');
    await search.fill('scanner'); await p.waitForTimeout(300);
    ok(await p.getByText('Scansione di fogli').count() > 0, 'ricerca «scanner»');
  } else ok(false, 'campo di ricerca non trovato');

  // 5. timetable → export
  await p.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'orario' }))); await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Esporta nel calendario' }).click(); await p.waitForTimeout(500);
  ok(await p.getByText(/Non c’è nulla da esportare/).count() === 1, 'niente da esportare senza lezioni');
  await p.evaluate(() => { localStorage.setItem('timetable', JSON.stringify([{ id: 'l1', day: 1, start: '09:00', end: '11:00', subject: 'Analisi', room: 'Aula 3', folder: '' }])); dispatchEvent(new Event('timetable')); });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.getByRole('button', { name: 'Esporta nel calendario' }).click()]);
  ok(!!dl, 'file .ics scaricato');
  if (dl) { const fs = require('fs'); const f = await dl.path(); const s = fs.readFileSync(f, 'utf8'); ok(/BEGIN:VCALENDAR/.test(s) && /SUMMARY:Analisi/.test(s) && /RRULE:FREQ=WEEKLY/.test(s) && /TRIGGER:-PT10M/.test(s), 'contenuto .ics'); }
  await p.locator('.ttw-export').screenshot({ path: shot + '/export.png' });

  // 6. + menu without scan, home without statistics (reset)
  await p.goto('http://localhost:4299/'); await p.waitForTimeout(1500);
  ok(await p.locator('.stats-box').count() === 0, 'dopo l’azzeramento niente riquadro vuoto');
  await p.getByRole('button', { name: 'Nuova nota' }).click(); await p.waitForTimeout(300);
  ok(await p.getByRole('button', { name: /Scansiona fogli/ }).count() === 0, 'scansione spenta: non è nel menu +');
  await p.keyboard.press('Escape');

  // 7. what's new after updating from 1.9.02
  await p.evaluate(() => { localStorage.setItem('newsSeen', '1.9.02'); localStorage.setItem('newsOn', '1'); }); await p.reload(); await p.waitForTimeout(2000);
  if (await p.locator('.news-all').count()) { await p.locator('.news-all').click(); await p.waitForTimeout(300); }
  const news = await p.locator('body').innerText();
  ok(/Promemoria con notifica/.test(news) && /Scansiona fogli/.test(news) && /Piano verso l’esame/.test(news), 'novità 1.9.03 con le funzioni nuove');
  await p.screenshot({ path: shot + '/news.png' });

  ok(!errs.length, 'nessun errore: ' + errs.join(' | '));
  await b.close();
})();
