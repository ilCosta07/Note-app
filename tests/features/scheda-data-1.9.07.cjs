// Punto 8: nelle schede della Home data e ora restano su una riga e tutte le schede hanno la stessa altezza.
// Uso: build di prova servita su $PORT (4199), poi `node tests/features/scheda-data-1.9.07.cjs`.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 4199;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (const [nome, view, lista] of [['tablet', { width: 820, height: 1180 }], ['telefono', { width: 390, height: 800 }], ['telefono-stretto', { width: 320, height: 700 }], ['pc', { width: 1280, height: 800 }], ['tablet-elenco', { width: 820, height: 1180 }, true], ['telefono-elenco', { width: 360, height: 800 }, true]]) {
    const browser = await chromium.launch();
    const page = await (await browser.newContext({ viewport: view, hasTouch: true })).newPage();
    await page.addInitScript((LISTA) => { if (sessionStorage.getItem('_i')) return; sessionStorage.setItem('_i', '1');
      const s = { ...(LISTA ? { listView: 'list' } : {}), newsOn: '0', newsSeen: '1.9.07', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' }; for (const k in s) localStorage.setItem(k, s[k]); }, !!lista);
    await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(1500);
    await page.evaluate(() => new Promise((res) => {
      const now = Date.now(), mk = (i, extra) => Object.assign({ id: crypto.randomUUID(), title: 'Nota ' + i, blocks: [{ id: crypto.randomUUID(), type: 'text', text: 'ciao' }], tags: [], color: 'none', pinned: false, createdAt: now - i, updatedAt: now - i * 864e5 * 3, deletedAt: null, dirty: 0 }, extra);
      const ck = { id: crypto.randomUUID(), type: 'checklist', items: [{ id: 'a', text: 'x', done: true }, { id: 'b', text: 'y', done: false }] };
      const notes = [mk(0), mk(1, { blocks: [ck], tags: ['presentazioni'] }), mk(2, { blocks: [ck], tags: ['presentazioni', 'esercitazioni', 'analisi'] }), mk(3, { tags: ['unaetichettamoltomoltolunga'] }), mk(4, { updatedAt: now })];
      const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); tx.oncomplete = () => { q.result.close(); res(); }; };
    }));
    await page.reload(); await page.waitForTimeout(2000);
    const m = await page.evaluate(() => [...document.querySelectorAll('.grid .card')].filter((c) => /^Nota/.test(c.querySelector('h2')?.textContent || '')).map((c) => {
      const d = c.querySelector('.card-date').getBoundingClientRect(); const lh = parseFloat(getComputedStyle(c.querySelector('.card-date')).lineHeight) || 16;
      return { h: Math.round(c.getBoundingClientRect().height), dh: d.height, lh };
    }));
    ok(m.length === 5, `${nome}: 5 schede trovate (${m.length})`);
    ok(m.every((x) => x.dh < x.lh * 1.6), `${nome}: data e ora su una riga (altezze ${m.map((x) => Math.round(x.dh)).join(',')})`);
    if (!lista) ok(new Set(m.map((x) => x.h)).size === 1, `${nome}: schede alte uguali (${m.map((x) => x.h).join(',')})`);
    await page.screenshot({ path: `/tmp/scheda-${nome}.png` });
    await browser.close();
  }
})();
