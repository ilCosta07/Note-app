// Misura (1.9.08), solo Linux. PORT=4199 FILES=20 V=nome node tests/perf/backup-memoria.cjs
// Memoria (RSS di tutti i processi di Chromium) durante Esporta/Importa, profilo su disco
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path');
const kids = (pid) => { const m = {}; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) try { const s = fs.readFileSync(`/proc/${d}/stat`, 'utf8'); const pp = +s.slice(s.lastIndexOf(')') + 2).split(' ')[1]; (m[pp] = m[pp] || []).push(+d); } catch {} const out = [], q = [pid]; while (q.length) { const p = q.pop(); out.push(p); q.push(...(m[p] || [])); } return out; };
const rss = (dir) => { let t = 0, r = 0; for (const p of kids(process.pid)) try { if (p === process.pid) continue; const cl = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8'); if (!/chrom|headless/i.test(cl)) continue; const v = +(/RssAnon:\s+(\d+)/.exec(fs.readFileSync(`/proc/${p}/status`, 'utf8'))?.[1] || 0) / 1024; t += v; if (cl.includes('--type=renderer')) r = Math.max(r, v); } catch {} return [t, r]; };
(async () => {
  const PORT = process.env.PORT, N = +(process.env.FILES || 20), MB = 20;
  const dir = fs.mkdtempSync('/tmp/prof-'); const ctx = await chromium.launchPersistentContext(dir, { acceptDownloads: true, viewport: { width: 1280, height: 900 } }); const page = ctx.pages()[0];
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.07', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v); });
  await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(2000);
  await page.evaluate(async ([N, MB]) => {
    const db = await new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => r(q.result); });
    const H = (i) => (i + 16).toString(16).repeat(32);
    const put = (s, v) => new Promise((r, j) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).put(v); t.oncomplete = r; t.onerror = () => j(t.error); });
    for (let i = 0; i < N; i++) { const u = new Uint8Array(MB << 20); for (let k = 0; k < u.length; k += 65536) crypto.getRandomValues(u.subarray(k, k + 65536)); await put('files', { hash: H(i), blob: new Blob([u], { type: 'audio/webm' }), type: 'audio/webm', size: u.length, uploaded: 0 }); }
    const st = () => ({ tool: 'pen', color: 'ink', size: 1.5, pts: Array.from({ length: 120 }, () => +(Math.random() * 700).toFixed(2)) });
    for (let i = 0; i < 200; i++) await put('notes', { id: 'n' + i, title: 'Nota ' + i, blocks: [{ id: 'b' + i, type: 'ink', paper: { kind: 'blank' }, format: 'A4', pages: [{ id: 'p' + i, strokes: Array.from({ length: 150 }, st) }], ...(i < N ? { audio: [{ id: 'r' + i, file: H(i), mime: 'audio/webm', start: 1, dur: 1000 }] } : {}) }], tags: [], color: 'none', pinned: false, createdAt: 1, updatedAt: 1000 + i, deletedAt: null, dirty: 0 });
    db.close();
  }, [N, MB]);
  await page.reload(); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /Impostazioni/ }).first().click(); await page.waitForTimeout(800);
  await page.locator('.set-row, button', { hasText: 'I tuoi dati' }).first().click(); await page.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(500);
  const watch = async (f) => { const b0 = rss(); let pk = [...b0]; const iv = setInterval(() => { const x = rss(); pk = [Math.max(pk[0], x[0]), Math.max(pk[1], x[1])]; }, 50); const t = Date.now(); const out = await f(); clearInterval(iv); return { out, ms: Date.now() - t, tutto_MB: Math.round(pk[0] - b0[0]), pagina_MB: Math.round(pk[1] - b0[1]) }; };
  const file = path.join(dir, 'b.zip');
  const e = await watch(async () => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.locator('button', { hasText: /^Esporta$/ }).first().click()]); await d.saveAs(file); return fs.statSync(file).size; });
  console.log(process.env.V, 'esporta', JSON.stringify({ zip_MB: Math.round(e.out / 1e6), ms: e.ms, tutto_MB: e.tutto_MB, pagina_MB: e.pagina_MB }));
  const { execSync } = require('child_process'); console.log(process.env.V, execSync(`unzip -tq ${file} || true`).toString().trim());
  // importazione in un archivio svuotato
  await page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('note-app'); q.onsuccess = () => r(q.result); }); await new Promise((r) => { const t = db.transaction(['files', 'notes'], 'readwrite'); t.objectStore('files').clear(); t.objectStore('notes').clear(); t.oncomplete = r; }); db.close(); });
  await cdp.send('HeapProfiler.collectGarbage');
  const i = await watch(async () => { await page.locator('input[type=file][accept*=zip]').setInputFiles(file); const m = page.locator('.set-msg', { hasText: /Importate|non valido/ }); await m.waitFor({ timeout: 90000 }); return m.innerText(); });
  console.log(process.env.V, 'importa', JSON.stringify(i), 'errori', errs.length);
  await ctx.close(); fs.rmSync(dir, { recursive: true });
})().catch((e) => { console.log(process.env.V, 'ERR', e.message.slice(0, 600)); process.exit(1); });
