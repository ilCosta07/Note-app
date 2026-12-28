// 1.9.08: giro completo di tutta l'app (debug del 21 dic 2026). Per ogni schermata raggiungibile (Home, menu,
// Impostazioni e ogni sua sezione, nota a mano, nota di testo, cestino, telefono e tablet) preme ogni pulsante
// visibile, uno alla volta partendo ogni volta da capo, e dentro ogni menu o finestra che si apre preme anche
// ogni voce. Dopo ogni tocco controlla: nessun errore nella pagina, niente che esce di lato dallo schermo,
// nessuna finestra più alta dello schermo che non si può scorrere, e che il tasto Indietro (Android) chiuda
// ciò che si è aperto senza uscire dall'app.
// Uso: build di prova servita su 4199, poi node tests/features/giro-completo-1.9.08.cjs [solo-uno-stato]
// Scrive l'elenco in /tmp/giro-completo.json (stato, pulsante, esito).
const b = require('./base.cjs');
const { seed } = require('./seed.cjs');
const fs = require('fs');

const SKIP = /Elimina definitivamente|Svuota il cestino|Cancella tutti i dati|Esci|Disconnetti|Elimina tutto|Ripristina tutto|Scarica|Stampa|Condividi|Chiudi l’app/i;
const VIEW = { tablet: { width: 1280, height: 800 }, telefono: { width: 390, height: 800 } };

const labels = (page) => page.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert],[aria-hidden=true]'); };
  const out = [], seen = {};
  for (const e of document.querySelectorAll('button,[role=button],[role=menuitem],[role=tab],input[type=checkbox],select,summary')) {
    if (!vis(e) || e.disabled) continue;
    const l = (e.getAttribute('aria-label') || e.title || e.textContent || e.getAttribute('name') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);
    const k = l; seen[k] = (seen[k] || 0) + 1; out.push({ l, n: seen[k] - 1 });
  }
  return out;
});
const clickLabel = (page, it) => page.evaluate(({ l, n }) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert],[aria-hidden=true]'); };
  let i = 0;
  for (const e of document.querySelectorAll('button,[role=button],[role=menuitem],[role=tab],input[type=checkbox],select,summary')) {
    if (!vis(e) || e.disabled) continue;
    const x = (e.getAttribute('aria-label') || e.title || e.textContent || e.getAttribute('name') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);
    if (x !== l) continue;
    if (i++ !== n) continue;
    if (e.tagName === 'SELECT') { const s = e; if (s.options.length > 1) { s.selectedIndex = (s.selectedIndex + 1) % s.options.length; s.dispatchEvent(new Event('change', { bubbles: true })); } return true; }
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return false;
}, it);
const checks = (page) => page.evaluate(() => {
  const bad = [];
  const sw = document.scrollingElement.scrollWidth;
  if (sw > innerWidth + 2) bad.push('la pagina esce di lato (' + sw + ' > ' + innerWidth + ')');
  for (const e of document.querySelectorAll('[role=dialog],.sheet,.modal,.dialog,.menu,.popover')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    const scroll = e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(cs.overflowY);
    const inner = [...e.querySelectorAll('*')].some((c) => /auto|scroll/.test(getComputedStyle(c).overflowY) && c.scrollHeight > c.clientHeight + 2);
    if ((r.bottom > innerHeight + 2 || r.top < -2) && !scroll && !inner) bad.push('finestra fuori dallo schermo: ' + (e.className || e.getAttribute('role')) + ' ' + Math.round(r.top) + '..' + Math.round(r.bottom));
    if ((r.right > innerWidth + 2 || r.left < -2)) bad.push('finestra tagliata di lato: ' + (e.className || e.getAttribute('role')) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
  }
  return bad;
});
// schermata (classe + titolo) | quante finestre o menu sono aperti sopra
const OVER = '.sheet-backdrop,.fab-backdrop,.note-menu-backdrop,.dlg-backdrop,.fab-menu,.sheet,.dlg,[role=dialog],[role=menu],.popover,.menu,.pop,.panel,.ttw-sheet-back,.quote-back';
const sig = (page) => page.evaluate((OVER) => {
  const scr = [...document.querySelectorAll('.screen')].map((e) => e.className + ':' + ([...e.querySelectorAll('h1,h2,.set-title,.title-input')].find((x) => !x.closest('[contenteditable]'))?.textContent || e.querySelector('[aria-label=Titolo]')?.value || '')).join(',');
  const n = [...document.querySelectorAll(OVER)].filter((e) => e.getBoundingClientRect().width > 0).length;
  return scr + '|' + n;
}, OVER);

const STATES = {
  'home': async () => {},
  'home-telefono': async () => {},
  'impostazioni': async (p) => { await p.locator('button[aria-label="Impostazioni"]').first().click(); await p.waitForTimeout(700); },
  'cestino': async (p) => { await p.getByRole('button', { name: 'Cestino' }).first().click(); await p.waitForTimeout(700); },
  'nota-a-mano': async (p) => { await p.locator('.card', { hasText: 'Mano 0' }).first().click(); await p.waitForTimeout(1500); },
  'nota-a-mano-telefono': async (p) => { await p.locator('.card', { hasText: 'Mano 0' }).first().click(); await p.waitForTimeout(1500); },
  'nota-di-testo-scrivendo': async (p) => { await p.locator('.card', { hasText: 'Testo 0' }).first().click(); await p.waitForTimeout(1500); await p.locator('[contenteditable=true]').first().click(); await p.waitForTimeout(500); },
  'nota-di-testo': async (p) => { await p.locator('.card', { hasText: 'Testo 0' }).first().click(); await p.waitForTimeout(1500); },
};

// Una sola finestra per tipo di schermo: prima di ogni prova si rimettono le impostazioni di partenza e si ricarica.
const cache = {};
async function fresh(state) {
  const tel = state.endsWith('telefono');
  const key = tel ? 'tel' : 'tab';
  let o = cache[key];
  if (!o) {
    o = await b.open({ viewport: tel ? VIEW.telefono : VIEW.tablet, touch: tel, ls: { lastScreen: null } });
    o.page.on('dialog', (d) => d.dismiss().catch(() => {}));
    o.page.on('filechooser', () => {});
    await seed(o.page, { text: 3, textWords: 40, ink: 2, pages: 2, spp: 3, pts: 20 });
    await o.page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put({ id: 'del1', title: 'Nel cestino', blocks: [{ id: 'b', type: 'text', text: 'via' }], tags: [], color: 'none', pinned: false, createdAt: 1, updatedAt: 1, deletedAt: Date.now(), dirty: 0 }); tx.oncomplete = () => { q.result.close(); res(); }; }; }));
    o.snap = await o.page.evaluate(() => JSON.stringify(localStorage));
    o.dump = await o.page.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const db = q.result, names = [...db.objectStoreNames], out = {}; const tx = db.transaction(names); for (const n of names) { const r = tx.objectStore(n).getAll(); r.onsuccess = () => { out[n] = r.result; }; } tx.oncomplete = () => { db.close(); res(out); }; }; }));
    o.browser.close = () => Promise.resolve(); // la finestra resta per la prova dopo
    cache[key] = o;
  }
  // impostazioni e note come all'inizio
  await o.page.evaluate(([snap, dump]) => new Promise((res) => {
    localStorage.clear(); sessionStorage.clear(); const s = JSON.parse(snap); for (const k in s) localStorage.setItem(k, s[k]);
    const q = indexedDB.open('note-app'); q.onsuccess = () => { const db = q.result, names = [...db.objectStoreNames]; const tx = db.transaction(names, 'readwrite'); for (const n of names) { const st = tx.objectStore(n); st.clear(); for (const v of dump[n] || []) try { st.keyPath ? st.put(v) : null; } catch { /* chiave esterna */ } } tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => res(); };
    setTimeout(res, 3000);
  }), [o.snap, o.dump]).catch(() => {});
  await o.page.goto('http://localhost:' + (process.env.PORT || 4199) + '/'); await o.page.waitForTimeout(1300);
  try { await STATES[state](o.page); } catch (e) { await o.page.screenshot({ path: '/tmp/giro-bloccato-' + state.replace(/\W/g, '_') + '.png' }); console.log('BLOCCATO', state, 'dopo', last); throw e; }
  o.errors.length = 0;
  return o;
}

(async () => {
  const only = process.argv[2];
  const results = [];
  // le sezioni delle impostazioni si aprono dal loro nome
  {
    const { browser, page } = await fresh('impostazioni');
    const rows = await page.evaluate(() => [...document.querySelectorAll('.set-row')].map((e) => e.querySelector('b')?.textContent?.trim()).filter(Boolean));
    await browser.close();
    for (const r of rows) STATES['impostazioni:' + r] = async (p) => { await STATES['impostazioni'](p); await p.locator('.set-row', { hasText: r }).first().click(); await p.waitForTimeout(700); };
    // le pagine dentro Funzioni (registrazioni, orario…)
    await fresh('impostazioni:Funzioni');
    const sub = await page.evaluate(() => [...document.querySelectorAll('.set-row')].map((e) => e.querySelector('b')?.textContent?.trim()).filter(Boolean));
    for (const r of sub) STATES['impostazioni:Funzioni>' + r] = async (p) => { await STATES['impostazioni:Funzioni'](p); await p.locator('.set-row', { hasText: r }).first().click(); await p.waitForTimeout(700); };
  }
  const names = Object.keys(STATES).filter((s) => !only || s.startsWith(only));
  for (const state of names) {
    let o = await fresh2(state);
    const base = await labels(o.page);
    const baseSig = await sig(o.page);
    await o.browser.close();
    console.log(`\n## ${state}: ${base.length} pulsanti`);
    for (const it of base) {
      if (SKIP.test(it.l)) { results.push({ state, l: it.l, esito: 'saltato' }); continue; }
      o = await fresh2(state);
      const r = await tap(o.page, it);
      if (!r) { results.push({ state, l: it.l, esito: 'non trovato' }); await o.browser.close(); continue; }
      const after = await labels(o.page);
      const bad = [...(await checks(o.page)), ...o.errors.splice(0)];
      const known = new Set(base.map((x) => x.l + '#' + x.n));
      const fresh = after.filter((x) => !known.has(x.l + '#' + x.n) && !SKIP.test(x.l));
      const nowSig = await sig(o.page);
      const sameScreen = nowSig.split('|')[0] === baseSig.split('|')[0];
      const opened = sameScreen && +nowSig.split('|')[1] > +baseSig.split('|')[1]; // si è aperto qualcosa sopra la stessa schermata
      let backOk = null;
      // dentro un menu/finestra appena aperto: ogni voce nuova
      const sub = [];
      if (opened && fresh.length && fresh.length <= 45 && !process.env.SENZA_DENTRO) {
        for (const f of fresh) {
          const o2 = await fresh2(state);
          await tap(o2.page, it);
          const r2 = await tap(o2.page, f);
          const bad2 = r2 ? [...(await checks(o2.page)), ...o2.errors.splice(0)] : ['non trovato'];
          if (r2 && !LEAVES.test(f.l)) bad2.push(...(await backCheck(o2.page, baseSig)));
          if (bad2.length) sub.push(f.l + ': ' + bad2.join(' ; '));
        }
        // si torna alla finestra della prova principale
        await o.browser.close(); o = await fresh2(state); await tap(o.page, it);
      }
      if (opened) {
        const res = await o.page.evaluate(() => (window.__androidBack ? window.__androidBack() : 'missing'));
        await o.page.waitForTimeout(500);
        const s2 = await sig(o.page);
        backOk = res !== false && +s2.split('|')[1] < +nowSig.split('|')[1] && s2.split('|')[0] === nowSig.split('|')[0];
        if (!backOk) bad.push('Indietro non chiude ciò che si è aperto' + (res === false ? ' (e l’app andrebbe in secondo piano)' : ''));
        bad.push(...o.errors.splice(0));
      } else if (!sameScreen && !LEAVES.test(it.l) && !/^(Home|Chiudi)/.test(it.l)) {
        const res = await o.page.evaluate(() => (window.__androidBack ? window.__androidBack() : 'missing'));
        await o.page.waitForTimeout(600);
        const home = await o.page.evaluate(() => !!document.querySelector('.fab[aria-label="Nuova nota"]') && !document.querySelector('.screen.editor'));
        backOk = res === false && home && !baseSig.includes('editor') ? null : res !== false && (await sig(o.page)).split('|')[0] === baseSig.split('|')[0];
        if (backOk === false) bad.push('Indietro non torna alla schermata di prima');
        bad.push(...o.errors.splice(0));
      }
      const e = { state, l: it.l, aperto: opened ? fresh.length : sameScreen ? 0 : 'altra schermata', indietro: backOk, problemi: bad, dentro: sub };
      results.push(e);
      if (bad.length || sub.length || backOk === false) console.log('PROBLEMA', state, '→', it.l, JSON.stringify({ bad, sub, backOk }));
      await o.browser.close();
    }
  }
  for (const k in cache) await cache[k].page.context().browser().close().catch(() => {});
  for (const k in cache) delete cache[k];
  fs.writeFileSync(process.env.OUT || '/tmp/giro-completo.json', JSON.stringify(results, null, 1));
  const prob = results.filter((r) => (r.problemi && r.problemi.length) || (r.dentro && r.dentro.length) || r.indietro === false);
  b.ok(prob.length === 0, `giro completo: ${results.length} pulsanti provati, ${prob.length} con problemi`);
  process.exit(process.exitCode || 0);
})();

async function fresh2(state) { return fresh(state).catch(async () => fresh(state)); }
// Pulsanti che per scelta portano altrove (la guida è una nota, il tutorial parte dalla Home).
const LEAVES = /^(Rivedi il tutorial|Apri la guida|Indietro|Schermata principale|Chiudi scheda)/;
// Dopo un tocco dentro un menu: Indietro deve chiudere ciò che è aperto sopra la schermata, senza lasciarla
// e senza mandare l'app in secondo piano.
async function backCheck(page, baseSig) {
  const before = await sig(page);
  if (before.split('|')[0] !== baseSig.split('|')[0]) return []; // si è passati a un'altra schermata: va bene così
  if (+before.split('|')[1] <= +baseSig.split('|')[1]) return []; // niente di aperto sopra
  const res = await page.evaluate(() => (window.__androidBack ? window.__androidBack() : 'missing'));
  await page.waitForTimeout(500);
  const after = await sig(page);
  if (res === false) return ['Indietro manda l’app in secondo piano con una finestra aperta'];
  if (after.split('|')[0] !== before.split('|')[0]) return ['Indietro lascia la schermata invece di chiudere ciò che è aperto'];
  return [];
}
let last = '';
async function tap(page, it) {
  last = it.l;
  const r = await clickLabel(page, it);
  if (!r) return false;
  if (r !== true) await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(450);
  return true;
}
