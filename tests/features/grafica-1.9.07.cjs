// Giro grafico 1.9.07: misura su tutte le schermate principali, in più temi, quello che il giro sul tablet ha trovato
// (grandezze di testo, raggi, testi poco leggibili, Chiudi piccoli, filtri stretti) e salva le schermate.
// Uso: build di prova servita su $PORT (4199), poi `node tests/features/grafica-1.9.07.cjs [cartella-schermate]`.
// Con AUDIT=1 stampa solo le misure (per confrontare prima e dopo) senza contare come errori.
const { chromium } = require('playwright');
const { seed } = require('./seed.cjs');
const PORT = process.env.PORT || 4199, OUT = process.argv[2] || '', AUDIT = !!process.env.AUDIT;
const ok = (c, m) => { console.log((c ? 'OK  ' : (AUDIT ? 'MIS ' : 'FAIL')) + ' ' + m); if (!c && !AUDIT) process.exitCode = 1; };
const STEPS_FS = [12, 13, 15, 17, 20, 24];

async function open(theme, view) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: view, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((theme) => {
    if (sessionStorage.getItem('_i')) return; sessionStorage.setItem('_i', '1');
    const s = { newsOn: '0', newsSeen: '1.9.07', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', theme };
    for (const k in s) localStorage.setItem(k, s[k]);
  }, theme);
  await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(1200);
  return { browser, page, errors };
}

// Runs in the page: what the eye sees on the current screen.
const audit = () => {
  const L = (c) => { const v = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const parse = (s) => { const m = s.match(/[\d.]+/g); if (!m) return null; const a = m.map(Number); const k = s.startsWith('color(') ? 255 : 1; return [a[0] * k, a[1] * k, a[2] * k, a.length > 3 ? a[3] : 1]; };
  const over = (top, bot) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1);
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); const c = parse(s.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } if (s.backgroundImage !== 'none' && e !== el) return null; } let b = [255, 255, 255, 1]; for (const c of stack.reverse()) b = over(c, b); return b; };
  const opac = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden'; };
  const sizes = new Set(), radii = new Set(), low = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('svg, canvas, .ink-page, .inkpage, .page-canvas, .ns-thumb, .paper')) continue;
    const s = getComputedStyle(el);
    const r = parseFloat(s.borderTopLeftRadius); if (r && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth))) radii.add(Math.round(r));
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    sizes.add(Math.round(parseFloat(s.fontSize) * 100) / 100);
    if (el.closest('[disabled], .disabled, .ttw-grid .now')) continue;
    const fg = parse(s.color), bg = bgOf(el); if (!fg || !bg) continue;
    const f = over([fg[0], fg[1], fg[2], fg[3] * opac(el)], bg);
    const a = L(f), b = L(bg), cr = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (cr < 4.5) low.push(el.textContent.trim().slice(0, 30) + ' ' + cr.toFixed(1));
  }
  const closes = [...document.querySelectorAll('.panel-head > button.icon, .sheet-head > button.icon')].filter(vis).map((b) => Math.round(b.getBoundingClientRect().width));
  return { sizes: [...sizes].sort((a, b) => a - b), radii: [...radii].sort((a, b) => a - b), low, closes };
};

const report = async (page, name, all) => {
  const a = await page.evaluate(audit);
  all.sizes.push(...a.sizes); all.radii.push(...a.radii);
  ok(a.low.length === 0, `${name}: testi sotto 4,5:1 ${a.low.length ? JSON.stringify(a.low.slice(0, 8)) : ''}`);
  ok(a.closes.every((w) => w >= 44), `${name}: Chiudi da 44 ${JSON.stringify(a.closes)}`);
  ok(a.sizes.every((s) => s >= 12), `${name}: nessun testo sotto 12 px ${JSON.stringify(a.sizes.filter((s) => s < 12))}`);
  if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` });
};
// 1.9.07, Ia: portapenne fuori posto. Ogni penna al centro del suo pulsante, cerchio dello spessore centrato e staccato
// dalla penna, tutto dentro il pulsante; cerchi delle opzioni tutti uguali.
async function penCheck(page, label) {
  const r = await page.evaluate(() => [...document.querySelectorAll('.pencase .pen-btn.art')].filter((b) => b.querySelector('.pen-art')).map((b) => {
    const v = b.closest('.pencase').classList.contains('vertical');
    const a = b.getBoundingClientRect(), p = b.querySelector('.pen-art').getBoundingClientRect(), d = b.querySelector('.size-dot')?.getBoundingClientRect();
    const mid = (x) => v ? x.top + x.height / 2 : x.left + x.width / 2;
    const gap = !d ? 99 : v ? Math.max(d.left - p.right, p.left - d.right) : Math.max(d.top - p.bottom, p.top - d.bottom);
    return { pen: Math.abs(mid(p) - mid(a)), dot: d ? Math.abs(mid(d) - mid(a)) : 0, gap, inside: p.left >= a.left - 0.5 && p.right <= a.right + 0.5 && p.top >= a.top - 0.5 && p.bottom <= a.bottom + 0.5 && (!d || (d.left >= a.left && d.right <= a.right && d.top >= a.top && d.bottom <= a.bottom)) };
  }));
  ok(r.length >= 3 && r.every((x) => x.pen <= 1 && x.dot <= 1), `${label}: penne e cerchi centrati nei pulsanti ${JSON.stringify(r.map((x) => [Math.round(x.pen), Math.round(x.dot)]))}`);
  ok(r.every((x) => x.gap >= 1), `${label}: il cerchio dello spessore non tocca la penna ${JSON.stringify(r.map((x) => Math.round(x.gap)))}`);
  ok(r.every((x) => x.inside), `${label}: penne e cerchi interi dentro i pulsanti`);
}
const btn = async (page, name) => { await page.getByRole('button', { name }).first().click({ timeout: 4000 }); await page.waitForTimeout(450); };
const settings = async (page, sec) => { await page.evaluate((s) => dispatchEvent(new CustomEvent('open-settings', { detail: s })), sec); await page.waitForTimeout(800); };

(async () => {
  if (OUT) require('fs').mkdirSync(OUT, { recursive: true });
  const all = { sizes: [], radii: [] };
  for (const theme of ['salvia', 'salviadark', 'mare', 'light', 'dark']) {
    const { browser, page, errors } = await open(theme, { width: 1280, height: 800 });
    await seed(page, { text: 6, ink: 3, pages: 1, spp: 3, pts: 10, textWords: 30 }); await page.reload(); await page.waitForTimeout(1200);
    await report(page, `${theme}-home`, all);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('.chips-row .chip')].map((b) => Math.round(b.getBoundingClientRect().width)));
    ok(tabs.every((w) => w >= 44), `${theme}: filtri della home larghi almeno 44 ${JSON.stringify(tabs)}`);
    await settings(page, ''); await report(page, `${theme}-impostazioni`, all);
    await settings(page, 'funzioni'); await report(page, `${theme}-funzioni`, all);
    await settings(page, 'aspetto'); await report(page, `${theme}-aspetto`, all);
    await settings(page, 'orario'); await report(page, `${theme}-orario`, all);
    await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(1000);
    await btn(page, 'Nuova nota'); await page.getByRole('button', { name: /^Nota rapida/ }).first().click(); await page.waitForTimeout(1200);
    await report(page, `${theme}-nota`, all);
    if (theme === 'salvia') {
      await penCheck(page, 'portapenne sdraiato');
      await page.click('.pencase .pen-btn.art.on'); await page.waitForTimeout(600);
      const q = await page.evaluate(() => [...document.querySelectorAll('.size-quick button')].map((b) => { const x = b.getBoundingClientRect(); return [Math.round(x.width), Math.round(x.height)]; }));
      ok(q.length >= 3 && q.every((x) => x[0] === 44 && x[1] === 44), `opzioni della penna: cerchi dello spessore tutti da 44 ${JSON.stringify(q)}`);
      await page.keyboard.press('Escape'); const x = await page.$('.sheet-head button[aria-label=Chiudi]'); if (x) await x.click(); await page.waitForTimeout(500);
      const g = await page.locator('.pencase .grip').boundingBox();
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
      for (let i = 1; i <= 20; i++) { await page.mouse.move(g.x + (1270 - g.x) * i / 20, g.y - 200 * i / 20); await page.waitForTimeout(16); }
      await page.mouse.up(); await page.waitForTimeout(800);
      await penCheck(page, 'portapenne in piedi');
    }
    await btn(page, 'Altro'); await report(page, `${theme}-altro`, all);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(errors.length === 0, `${theme}: nessun errore ${errors.join(' | ')}`);
    await browser.close();
  }
  // Primo avvio: «Avanti» sempre nello stesso punto.
  {
    const browser = await chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await page.addInitScript(() => { if (!sessionStorage.getItem('_i')) { sessionStorage.setItem('_i', '1'); localStorage.setItem('lang', 'it'); localStorage.setItem('newsOn', '0'); } });
    await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(1500);
    const ys = [];
    for (let i = 0; i < 4; i++) { const b = await page.locator('.ob-next').first().boundingBox(); if (!b) break; ys.push(Math.round(b.y)); if (OUT) await page.screenshot({ path: `${OUT}/avvio-${i + 1}.png` }); await page.locator('.ob-next').first().click(); await page.waitForTimeout(500); }
    ok(ys.length >= 3 && Math.max(...ys) - Math.min(...ys) <= 2, `primo avvio: Avanti fermo ${JSON.stringify(ys)}`);
    await browser.close();
  }
  const S = [...new Set(all.sizes)].sort((a, b) => a - b), R = [...new Set(all.radii)].sort((a, b) => a - b);
  console.log('grandezze di testo:', S.length, JSON.stringify(S));
  console.log('raggi:', R.length, JSON.stringify(R));
  ok(S.filter((s) => s < 28).every((s) => STEPS_FS.some((t) => Math.abs(t - s) < 0.6)), 'tutti i testi (sotto 28) sulla scala 12·13·15·17·20·24');
})();
