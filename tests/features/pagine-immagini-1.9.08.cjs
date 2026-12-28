// Prova 1.9.08 (lag tra le pagine): le pagine, il loro doppione sfocato e i PDF sono mostrati come immagini finite
// (tele "bitmaprenderer") invece che su tele di disegno, che il browser ricopiava a ogni fotogramma dello scorrimento.
// Controlla che lo schermo sia identico al vecchio modo (localStorage pageBitmaps='0') aprendo, scorrendo, scrivendo
// dopo lo scorrimento, con Annulla, con lo zoom e su un PDF, e che scorrendo nessuna tela venga più ricopiata.
// Serve: build `--mode test` servita con `vite preview --port 4199` (oppure PORT=...).
const { chromium } = require('playwright');
const open = async (opts = {}) => {
  const browser = await chromium.launch(opts.args ? { args: opts.args } : {});
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, hasTouch: !!opts.touch, deviceScaleFactor: 1, ...(opts.perm ? { permissions: opts.perm } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.text().startsWith('[math')) console.log(m.text()); if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  await page.addInitScript(([extra, news]) => {
    const s = Object.assign({ newsOn: '0', newsSeen: news, tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', wordCheck: '0' }, extra || {});
    for (const k in s) if (s[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, s[k]);
    globalThis.__hwMock = (n) => { const p = globalThis.__plan || {}; const v = p[n]; return Array.isArray(v) ? (v.length > 1 ? v.shift() : v[0]) : v ?? 'abc'; };
  }, [opts.ls, process.env.NEWS || '1.9.04']);
  await page.goto('http://localhost:' + (process.env.PORT || 4199) + '/');
  await page.waitForTimeout(2000);
  return { browser, page, errors };
};
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const draw = async (page, pts) => { await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(40); };
// A page "full of notes": lines of handwriting, words made of short pressure strokes.
const seedFull = (page, cfg) => page.evaluate((cfg) => new Promise((res, rej) => {
  let seedN = 7; const rnd = (a, b) => { seedN = (seedN * 16807) % 2147483647; return a + (seedN / 2147483647) * (b - a); };
  const pageStrokes = () => {
    const out = [];
    for (let line = 0; line < cfg.lines; line++) {
      const y0 = 60 + line * (1060 / cfg.lines);
      let x = 40;
      while (x < 740) {
        const wlen = rnd(3, 8) | 0; // letters
        for (let l = 0; l < wlen; l++) {
          const per = rnd(1, 3) | 0;
          for (let k = 0; k < per; k++) {
            const a = []; let px = x + rnd(0, 6), py = y0 + rnd(-6, 6);
            const n = cfg.pts | 0; const ph = rnd(0, 6), amp = rnd(0.1, 0.3);
            for (let i = 0; i < n; i++) { px += rnd(-1.2, 1.8); py += Math.sin(i / 2) * rnd(0.5, 2); a.push(+px.toFixed(1), +py.toFixed(1), +(0.55 + amp * Math.sin(ph + i / 4)).toFixed(3)); }
            out.push({ tool: cfg.tool || 'pen', color: 'ink', size: 1.5, pressure: true, pts: a });
          }
          x += rnd(7, 11);
        }
        x += rnd(10, 18);
      }
    }
    return out;
  };
  const now = Date.now();
  const blk = { id: crypto.randomUUID(), type: 'ink', paper: { kind: 'lines', spacing: 8, bg: '#ffffff', line: 'auto', margin: false }, format: 'A4', landscape: false, layers: [{ id: 'base', name: 'Livello 1', visible: true, opacity: 1 }], activeLayer: 'base', pages: Array.from({ length: cfg.pages }, () => ({ id: crypto.randomUUID(), strokes: pageStrokes() })) };
  const note = { id: cfg.id, title: cfg.title, blocks: [blk], tags: [], color: 'none', pinned: false, createdAt: now, updatedAt: now + 1e7, deletedAt: null, dirty: 0 };
  const q = indexedDB.open('note-app');
  q.onerror = () => rej(q.error);
  q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(note); tx.oncomplete = () => { q.result.close(); res(blk.pages.map((p) => p.strokes.length)); }; tx.onerror = () => rej(tx.error); };
}), cfg);


const fs = require('fs');
const pdfPath = '/tmp/prova-1.9.08.pdf';
const makePdf = async () => {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 4; i++) { const p = d.addPage([595, 842]); p.drawRectangle({ x: 40, y: 700, width: 200, height: 80, color: rgb(0.2, 0.4, 0.8) }); for (let l = 0; l < 30; l++) p.drawText(`Pagina ${i + 1} riga ${l}`, { x: 40, y: 660 - l * 19, size: 12, font: f }); }
  fs.writeFileSync(pdfPath, await d.save());
};
// Share of different pixels between two screenshots (compared in the page).
const diff = (page, a, b) => page.evaluate(async ([a, b]) => {
  const img = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height; const x = cv.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
  const A = await img(a), B = await img(b); let n = 0;
  for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++;
  return n / (A.length / 4);
}, [a.toString('base64'), b.toString('base64')]);
const clip = { x: 0, y: 110, width: 1260, height: 640 };
const settle = (page, ms = 1500) => page.waitForTimeout(ms);
const scrollBy = async (page, dy) => { await page.mouse.move(640, 450); for (let i = 0; i < Math.abs(dy) / 100; i++) { await page.mouse.wheel(0, Math.sign(dy) * 100); await page.waitForTimeout(16); } };
const top = (page) => page.evaluate(() => { const el = document.querySelector('.ink-pages'); let s = el; while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; return s ? s.scrollTop : scrollY; });
// How many times the browser copied a drawing canvas while the note scrolled.
const copiesWhileScrolling = async (page) => {
  const cdp = await page.context().newCDPSession(page);
  const ev = []; cdp.on('Tracing.dataCollected', (d) => ev.push(...d.value)); const done = new Promise((r) => cdp.on('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc'] } });
  await page.evaluate(() => { window.__stopRaf = false; const f = () => { if (!window.__stopRaf) requestAnimationFrame(f); }; f(); }); // a frame at every step, as with the scroll cursor
  await scrollBy(page, 1200);
  await page.evaluate(() => { window.__stopRaf = true; });
  await cdp.send('Tracing.end'); await done;
  return { copies: ev.filter((e) => e.name === 'Canvas2DResourceProvider::ProduceCanvasResource').length, commits: ev.filter((e) => e.name === 'Commit').length };
};

const run = async (mode) => {
  const ls = { newsSeen: '1.9.07' };
  if (mode === 'old') ls.pageBitmaps = '0';
  const { browser, page, errors } = await open({ viewport: { width: 1280, height: 800 }, ls });
  await seedFull(page, { id: 'imm', title: 'Immagini', pages: 5, lines: 20, pts: 14 });
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem('penCases')); t.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(t)); }); await page.reload(); await settle(page);
  await page.click('.card'); await settle(page, 3000);
  const out = { errors };
  out.open = await page.screenshot({ clip });
  out.kinds = await page.evaluate(() => [...document.querySelectorAll('.ink-sheet canvas')].filter((c) => c.width > 1 && c.getBoundingClientRect().bottom > 0 && c.getBoundingClientRect().top < innerHeight).length);
  const t0 = await top(page);
  out.scroll = await copiesWhileScrolling(page);
  await settle(page);
  out.moved = (await top(page)) - t0;
  out.scrolled = await page.screenshot({ clip });
  // Write right after scrolling, on the page that came in.
  await draw(page, [[300, 420], [380, 380], [460, 460], [540, 400], [620, 440]]);
  await settle(page, 1200);
  out.written = await page.screenshot({ clip });
  await page.keyboard.press('Control+z'); await settle(page, 1200);
  out.undone = await page.screenshot({ clip });
  await page.keyboard.press('Control+y'); await settle(page, 1200);
  // Back up and down again: the page written on scrolls out and in.
  await scrollBy(page, -1600); await settle(page); await scrollBy(page, 1600); await settle(page, 2000);
  out.back = await page.screenshot({ clip });
  // Zoom in with Ctrl + wheel.
  await page.keyboard.down('Control'); await page.mouse.move(640, 450); for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(60); } await page.keyboard.up('Control');
  await settle(page, 2500);
  out.zoom = await page.screenshot({ clip });
  await browser.close();
  // A PDF.
  const o2 = await open({ viewport: { width: 1280, height: 800 }, ls });
  const p = o2.page;
  await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('penCases')); t.fingerDraws = false; localStorage.setItem('penCases', JSON.stringify(t)); }); await p.reload(); await settle(p);
  await p.setInputFiles('input[type=file][accept*="pdf"]', pdfPath); await p.waitForTimeout(5000);
  await p.getByRole('button', { name: 'Conferma' }).click().catch(() => {}); await p.waitForTimeout(2000);
  if (!(await p.$('.ink-sheet'))) { await p.click('.card', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(3000); }
  await settle(p, 2500);
  out.pdf = await p.screenshot({ clip });
  out.pdfScroll = await copiesWhileScrolling(p);
  await settle(p, 2500);
  out.pdfScrolled = await p.screenshot({ clip });
  out.errors.push(...o2.errors);
  out.page = p; out.browser = o2.browser;
  return out;
};

(async () => {
  await makePdf();
  const old = await run('old'); await old.browser.close();
  const now = await run('new');
  const p = now.page;
  console.log('vecchio modo, scorrendo:', JSON.stringify(old.scroll), 'PDF:', JSON.stringify(old.pdfScroll));
  console.log('nuovo modo, scorrendo:', JSON.stringify(now.scroll), 'PDF:', JSON.stringify(now.pdfScroll));
  ok(now.moved > 600 && old.moved > 600, `la nota scorre (${now.moved} / ${old.moved} px)`);
  ok(old.scroll.copies > 20, `prima le tele venivano ricopiate scorrendo (${old.scroll.copies} copie in ${old.scroll.commits} fotogrammi)`);
  ok(now.scroll.copies <= 2, `ora scorrendo non si ricopia nessuna tela (${now.scroll.copies} copie in ${now.scroll.commits} fotogrammi)`);
  ok(now.pdfScroll.copies <= 2, `anche sul PDF (${now.pdfScroll.copies} copie in ${now.pdfScroll.commits} fotogrammi; prima ${old.pdfScroll.copies})`);
  for (const k of ['open', 'scrolled', 'written', 'undone', 'back', 'zoom', 'pdf', 'pdfScrolled']) {
    const d = await diff(p, old[k], now[k]);
    ok(d < 0.002, `${k}: uguale al vecchio modo (${(d * 100).toFixed(3)}% di pixel diversi)`);
    fs.mkdirSync('/tmp/prova-1.9.08', { recursive: true }); fs.writeFileSync(`/tmp/prova-1.9.08/${k}.png`, now[k]);
  }
  ok((await diff(p, now.scrolled, now.written)) > 0.0005, 'la riga scritta dopo lo scorrimento si vede');
  ok((await diff(p, now.scrolled, now.undone)) < 0.0005, 'Annulla la toglie');
  ok((await diff(p, now.open, now.scrolled)) > 0.01, 'scorrendo si vede un\'altra parte della nota');
  ok((await diff(p, now.scrolled, now.zoom)) > 0.01, 'lo zoom cambia la vista');
  const blue = await p.evaluate(async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height; const x = cv.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, i.width, i.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 2] > 150 && d[k] < 90) n++; return n; }, now.pdf.toString('base64'));
  ok(blue > 2000, `il PDF si vede (${blue} pixel blu del riquadro)`);
  ok(!now.errors.length && !old.errors.length, 'nessun errore ' + [...old.errors, ...now.errors].join(' | '));
  await now.browser.close();
})();
