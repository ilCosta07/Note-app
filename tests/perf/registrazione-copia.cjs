// Misura (1.9.08). PORT=4199 V=nome node tests/perf/registrazione-copia.cjs
// Registrazione accelerata: 90 copie di sicurezza (30 minuti di lezione a 48 kbit/s), byte scritti nel database
const { chromium } = require('playwright'); const { seed } = require('../features/seed.cjs');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); const page = await (await b.newContext({ permissions: ['microphone'], viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.07', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v);
    window.__w = { n: 0, bytes: 0 }; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, ...a) { if (this.name === 'files' && v.blob) { __w.n++; __w.bytes += v.blob.size; } return put.call(this, v, ...a); };
    const add = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function (v, ...a) { if (this.name === 'files' && v.blob) { __w.n++; __w.bytes += v.blob.size; } return add.call(this, v, ...a); };
    const si = window.setInterval; window.setInterval = (f, ms, ...a) => si(f, ms === 20000 ? 200 : ms, ...a); window.__made = 0;
    window.MediaRecorder = class { static isTypeSupported() { return true; } constructor() { this.state = 'inactive'; } start() { this.state = 'recording'; this.i = si(() => { const u = new Uint8Array(24000); crypto.getRandomValues(u); window.__made += u.length; this.ondataavailable({ data: new Blob([u], { type: 'audio/webm' }) }); }, 40); } stop() { clearInterval(this.i); this.state = 'inactive'; setTimeout(() => this.onstop?.(), 0); } pause() {} resume() {} addEventListener() {} };
  });
  await page.goto(`http://localhost:${process.env.PORT}/`); await page.waitForTimeout(1500);
  await seed(page, { text: 0, ink: 1, pages: 1, spp: 10, pts: 20, inkFirst: true }); await page.reload(); await page.waitForTimeout(1200); await page.locator('article.card', { hasText: 'Mano 0' }).first().click(); await page.waitForTimeout(1500);
  const files = () => page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => r(q.result); }); const g = (s) => new Promise((r) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); }); const f = await g('files'), n = await g('notes'); db.close(); return { files: f.map((x) => x.blob.size), audio: n.flatMap((x) => (x.blocks || []).flatMap((k) => (k.audio || []).map((q) => f.find((z) => z.hash === q.file)?.blob.size ?? null))) }; });
  await page.getByRole('button', { name: 'Registra audio' }).first().click(); await page.waitForTimeout(18500);
  const w = await page.evaluate(() => ({ ...__w, made: __made, draft: JSON.parse(localStorage.getItem('recDraft') || '{}') }));
  console.log(process.env.V, JSON.stringify({ copie: w.n, registrati_MB: +(w.made / 1e6).toFixed(1), scritti_MB: +(w.bytes / 1e6).toFixed(1) }));
  // chiusura improvvisa e ripristino
  await page.reload(); await page.waitForTimeout(1500); if (await page.locator('article.card', { hasText: 'Mano 0' }).count()) await page.locator('article.card', { hasText: 'Mano 0' }).first().click(); await page.waitForTimeout(4000);
  console.log(process.env.V, 'dopo la chiusura improvvisa', JSON.stringify(await files()), 'errori', errs.length);
  await b.close();
})().catch((e) => { console.log(process.env.V, 'ERR', e.message.slice(0, 600)); process.exit(1); });
