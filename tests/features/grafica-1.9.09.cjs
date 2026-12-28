// 1.9.09 (analisi completa): la grafica nei casi difficili, su una libreria realistica. Testo 150% con pulsanti 130%, telefono
// piccolo (320), telefono in orizzontale, titolo lunghissimo: niente testi fuori dal loro posto, tagliati o sovrapposti.
// Uso: build di prova servita su 4199 (o PORT), poi node tests/features/grafica-1.9.09.cjs [parte del nome]
process.env.TZ = 'Europe/Rome';
const lib = require('./libreria.cjs');
lib.VIEW.mini = { viewport: { width: 320, height: 640 }, touch: true, isMobile: true };
lib.VIEW.telo = { viewport: { width: 800, height: 360 }, touch: true, isMobile: true };
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const LONG = 'Relazione di laboratorio sulla misura della viscosità dei liquidi non newtoniani con il viscosimetro di Ostwald, gruppo 7';
const check = (p) => p.evaluate(() => {
  const out = [], vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && s.visibility !== 'hidden' && +s.opacity > 0.05; };
  if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push('pagina più larga dello schermo');
  for (const e of document.querySelectorAll('button,span,b,small,p,h1,h2,h3,label,summary')) {
    if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), t = e.textContent.trim().slice(0, 30), clamp = /\d/.test(s.webkitLineClamp);
    if (s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && !/auto|scroll/.test(s.overflowX + s.overflowY) && !clamp && !e.closest('.np') && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 4)) out.push('tagliato: ' + t);
    let a = e.parentElement, sc = false; while (a) { if (/auto|scroll|hidden/.test(getComputedStyle(a).overflowX)) { sc = true; break; } a = a.parentElement; }
    if (!sc && (r.right > innerWidth + 1 || r.left < -1)) out.push('fuori dallo schermo: ' + t);
    const b = e.closest('button');
    if (b && s.overflow === 'visible' && getComputedStyle(b).overflow === 'visible' && !b.querySelector('small')) { const q = b.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const x = g.getBoundingClientRect(); if (x.right > q.right + 3 || x.left < q.left - 3 || x.bottom > q.bottom + 5) out.push('esce dal pulsante: ' + t); }
  }
  // Voci di un menu una sull'altra
  for (const m of document.querySelectorAll('.fab-menu,.note-menu')) { const k = [...m.children].filter(vis).map((x) => { const z = x.querySelector('.mi') ?? x; return z.getBoundingClientRect(); }); k.forEach((r, i) => { if (i && r.top < k[i - 1].bottom - 1 && Math.abs(r.left - k[i - 1].left) < 4) out.push('voci del menu sovrapposte'); }); }
  const pc = document.querySelector('.pencase'); if (pc) { const r = pc.getBoundingClientRect(); if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`portapenne fuori dallo schermo ${Math.round(r.left)}..${Math.round(r.right)}`); }
  return [...new Set(out)].slice(0, 8);
});
const set = (n) => async (s) => { await s.page.locator('button[aria-label="Impostazioni"], .bnav button:has-text("Impostazioni")').filter({ visible: true }).first().click(); await s.page.waitForTimeout(350); await s.page.locator('.set-row', { hasText: n }).first().click(); };
const S = {
  home: async () => {}, 'nota a mano': (s) => s.note('n-ink'), 'nota di testo': (s) => s.note('n-text'), flashcard: (s) => s.note('n-deck'),
  'menu della nota': async (s) => { await s.note('n-ink'); await s.page.locator('button[aria-label="Altre azioni"]').click(); },
  'altri strumenti': async (s) => { await s.note('n-ink'); await s.page.locator('.ink-topbar button[aria-label="Altro"]').first().click(); },
  zoom: async (s) => { await s.note('n-ink'); await s.page.locator('.ink-topbar button', { hasText: '%' }).first().click(); },
  'nuova nota': async (s) => { await s.page.locator('.fab').first().click(); },
  'opzioni della penna': async (s) => { await s.note('n-ink'); const b = s.page.locator('button[aria-label="Penna a sfera"]').first(); await b.click(); await s.page.waitForTimeout(250); if (!(await s.page.locator('.sheet').count())) await b.click(); },
  calcolatrice: async (s) => { await s.note('n-text'); await s.page.locator('button[aria-label="Altre azioni"]').click(); await s.page.getByText('Calcolatrice', { exact: true }).click(); },
  Aspetto: set('Aspetto'), 'Scrivere a mano': set('Scrivere a mano'), 'Strumenti e forme': set('Strumenti e forme'), Funzioni: set('Funzioni'), 'I tuoi dati': set('I tuoi dati'),
};
const big = { access: JSON.stringify({ text: 150, ui: 130 }) };
const RUNS = [['tab', 'tablet ingrandito', big], ['tel', 'telefono ingrandito', big], ['mini', 'telefono piccolo', {}], ['telo', 'telefono in orizzontale', {}], ['tab', 'tablet', {}], ['tel', 'telefono', {}]].filter((r) => !process.argv[2] || r[1].includes(process.argv[2]));
const run = async ([v, name, ls]) => {
  const s = await lib.open(v, ls), bad = [];
  await s.page.evaluate((t) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'), st = tx.objectStore('notes'); st.get('n-text').onsuccess = (e) => st.put({ ...e.target.result, title: t, tags: ['laboratorio-di-fisica-sperimentale', 'esame'] }); tx.oncomplete = () => { q.result.close(); res(); }; }; }), LONG);
  let n = 0;
  for (const k in S) {
    try { await s.home(); await S[k](s); await s.page.waitForTimeout(450); n++; const c = await check(s.page); if (c.length) bad.push(k + ': ' + c.join('; ')); } catch (e) { bad.push(k + ': non si apre, ' + e.message.split('\n')[0]); }
    if (process.env.SHOTS) await s.shot(name.replace(/ /g, '-') + '-' + k.replace(/ /g, '-'));
    if (k === 'opzioni della penna') { // the round corners of the panel show what is behind, never a hole
      const png = await s.page.screenshot({ type: 'png' }); const hole = await s.page.evaluate(async (b64) => { const b = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, b.width, b.height).data; let h = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) h++; return h; }, png.toString('base64')).catch(() => 0);
      if (hole) bad.push('opzioni della penna: buchi agli angoli (' + hole + ' punti)');
    }
  }
  ok(!bad.length, `${name}: ${n} schermate senza testi fuori posto ${bad.join(' | ')}`); ok(!s.errors.length, name + ': nessun errore ' + s.errors.join(' | '));
  await s.browser.close();
};
(async () => { const q = [...RUNS]; await Promise.all([0, 1, 2].map(async () => { while (q.length) await run(q.shift()); })); })();
