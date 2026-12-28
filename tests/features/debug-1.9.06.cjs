// Debug 1.9.06: correzioni trovate girando tutta l'app su telefono, tablet e PC.
// Uso: build di prova servita su :4199, poi `node tests/features/debug-1.9.06.cjs [telefono|tablet|pc]`.
const { chromium } = require('playwright');
const { seed } = require('./seed.cjs');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const KIND = process.argv[2] || 'telefono';
const VIEW = { tablet: { width: 1280, height: 800, touch: true }, telefono: { width: 390, height: 844, touch: true }, pc: { width: 1366, height: 768, touch: false } }[KIND];

async function open(extra = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, hasTouch: VIEW.touch, isMobile: KIND === 'telefono', deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  await page.addInitScript((extra) => {
    if (sessionStorage.getItem('_init')) return; sessionStorage.setItem('_init', '1');
    const s = Object.assign({ newsOn: '0', newsSeen: '1.9.05', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' }, extra);
    for (const k in s) localStorage.setItem(k, s[k]);
  }, extra);
  await page.goto('http://localhost:' + (process.env.PORT || 4199) + '/');
  await page.waitForTimeout(1500);
  return { browser, page, errors };
}
const click = async (page, name, o = {}) => { await page.getByRole('button', { name, ...o }).last().click({ timeout: 4000 }); await page.waitForTimeout(350); };
const notes = (page) => page.evaluate(() => new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const g = q.result.transaction('notes').objectStore('notes').getAll(); g.onsuccess = () => r(g.result); }; }));

(async () => {
  // 1. Le finestre con un campo di testo tengono tutto ciò che si scrive (prima restava solo l'ultima lettera).
  let { browser, page, errors } = await open();
  await click(page, 'Altro'); await click(page, /^Nuova cartella/);
  await page.keyboard.type('Storia moderna'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('orgs')).folders[0]?.name)) === 'Storia moderna', 'il nome della cartella resta intero ("Storia moderna")');

  // 2. Sposta: si crea una cartella da lì e la nota ci va dentro.
  await click(page, 'Nuova nota'); await click(page, /^Testo Scritto/); await page.waitForTimeout(500);
  await page.keyboard.type('Prima riga del testo'); await page.waitForTimeout(900);
  await click(page, 'Altre azioni'); await click(page, 'Sposta', { exact: true });
  ok(!(await page.getByText('creane una dal pulsante +').count()), 'Sposta non rimanda più al pulsante +');
  await click(page, 'Nuova cartella'); await page.keyboard.type('Fisica'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  const orgs = await page.evaluate(() => JSON.parse(localStorage.getItem('orgs')).folders);
  const fis = orgs.find((f) => f.name === 'Fisica');
  const n = (await notes(page)).find((x) => x.blocks[0]?.text === 'Prima riga del testo');
  ok(!!fis && n?.folder === fis.id, 'Sposta → Nuova cartella: cartella creata e nota spostata');

  // 3. Una nota senza titolo si chiama con la sua prima riga (schede, recenti, scheda nella lista).
  // (dalla 1.9.09 le schede ci sono solo con almeno due note aperte)
  await page.evaluate(() => history.back()); await page.waitForTimeout(800);
  await click(page, 'Nuova nota'); await click(page, /^Testo Scritto/); await page.keyboard.type('Seconda nota'); await page.waitForTimeout(900);
  const tabs = await page.locator('.tabs .tab-title').allTextContents();
  ok(tabs.some((t) => t.startsWith('Prima riga del testo')), 'la scheda della nota senza titolo mostra la prima riga: ' + JSON.stringify(tabs));
  await page.evaluate(() => history.back()); await page.waitForTimeout(800);
  await browser.close();

  // 4. Pulsanti di Impostazioni → Funzioni con lo stile dell'app (prima erano pulsanti grigi del browser).
  ({ browser, page, errors } = await open());
  await page.evaluate(() => dispatchEvent(new CustomEvent('open-settings', { detail: 'funzioni' }))); await page.waitForTimeout(900);
  const raw = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width && getComputedStyle(b).borderTopStyle === 'outset').map((b) => b.textContent.trim()));
  ok(raw.length === 0, 'nessun pulsante senza stile in Funzioni ' + JSON.stringify(raw));
  await page.evaluate(() => history.back()); await page.waitForTimeout(500);

  // 5. Ricerca: il titolo delle schede non finisce sotto la data quando compare «nel testo».
  await seed(page, { text: 4, ink: 0, pages: 1, spp: 1, pts: 4, textWords: 60 }); await page.reload(); await page.waitForTimeout(1200);
  await page.getByPlaceholder('Cerca').first().fill('derivata'); await page.waitForTimeout(900);
  const squeezed = await page.evaluate(() => [...document.querySelectorAll('.grid:not(.as-list) .card')].filter((c) => c.querySelector('.hit-row')).map((c) => { const h = c.querySelector('h2').getBoundingClientRect(), f = c.querySelector('footer').getBoundingClientRect(); return h.height < 14 || h.bottom > f.top + 1; }));
  ok(squeezed.length > 0 && !squeezed.some(Boolean), 'con «nel testo» il titolo della scheda è intero e sopra la data');
  await page.getByPlaceholder('Cerca').first().fill(''); await page.waitForTimeout(400);

  // 6. Calendario: il numero di note del giorno sta sotto il numero del giorno, non sopra.
  if (KIND !== 'telefono') {
    await page.getByRole('button', { name: 'Calendario' }).click(); await page.waitForTimeout(700);
    const over = await page.evaluate(() => { const d = [...document.querySelectorAll('.nbd-day')].find((x) => x.querySelector('i')); if (!d) return null; const a = d.querySelector('span').getBoundingClientRect(), b = d.querySelector('i').getBoundingClientRect(); return a.bottom > b.top + 1; });
    ok(over === false, 'calendario: il conto delle note non copre il numero del giorno');
    await page.getByRole('button', { name: 'Vista a griglia' }).click(); await page.waitForTimeout(400);
  }
  ok(errors.length === 0, 'nessun errore ' + errors.join(' | '));
  await browser.close();

  if (KIND === 'telefono') {
    // 7. Barra della nota a mano: Annulla e Ripeti restano in vista anche dopo aver scelto uno strumento.
    ({ browser, page, errors } = await open());
    await click(page, 'Nuova nota'); await page.getByRole('button', { name: /^Nota rapida/ }).first().click(); await page.waitForTimeout(900);
    const fit = await page.evaluate(() => { const s = document.querySelector('.ink-topbar .tb-scroll'); return s.scrollWidth <= s.clientWidth + 1; });
    ok(fit, 'la barra della nota entra tutta nello schermo del telefono');
    await click(page, 'Gomma'); await page.waitForTimeout(300);
    const undo = await page.getByRole('button', { name: 'Annulla' }).first().boundingBox();
    ok(undo && undo.x >= 0, 'Annulla resta in vista dopo aver scelto la gomma');
    await browser.close();

    // 8. Testo e interfaccia grandi: la barra in basso non esce dallo schermo e i nomi non si accavallano.
    ({ browser, page, errors } = await open({ access: JSON.stringify({ text: 160, ui: 150 }) }));
    const nav = await page.evaluate(() => [...document.querySelectorAll('.bnav button')].map((b) => { const r = b.getBoundingClientRect(); const s = b.querySelector('span'); return [r.left, r.right, innerWidth]; }));
    ok(nav.length === 4 && nav.every(([l, r, w]) => l >= 0 && r <= w + 1) && nav.every((x, i) => i === 0 || x[0] >= nav[i - 1][1] - 1), 'barra in basso dentro lo schermo con il testo al 160%');
    const fab = await page.locator('.fab').boundingBox(), navTop = await page.evaluate(() => document.querySelector('.bnav').getBoundingClientRect().top);
    ok(fab && fab.y + fab.height <= navTop + 1, 'il + non copre la barra in basso');
    await browser.close();
  }
})();
