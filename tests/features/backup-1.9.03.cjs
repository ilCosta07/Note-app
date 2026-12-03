// Prova del backup in streaming (1.9.03): dev server `npx vite --port 5199`; serve una copia della versione precedente in src/backup_old.ts (git show origin/dev~:src/backup.ts).
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] }); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { for (const [k, v] of Object.entries({ newsSeen: '1.9.02', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v); });
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(4000);
  const r = await p.evaluate(async () => {
    const { db } = await import('/src/db.ts');
    const H = (i) => (i.toString(16).padStart(2, '0')).repeat(32);
    // 400 handwritten notes (3 pages x 150 strokes x 40 points), 2 files of 40 MB and 1 small one, a folder
    const stroke = () => ({ tool: 'pen', color: 'ink', size: 1.5, pts: Array.from({ length: 120 }, (_, k) => +(Math.random() * 700).toFixed(2)) });
    const notes = Array.from({ length: 400 }, (_, i) => ({ id: 'n' + i, title: 'Nota ' + i, blocks: [{ id: 'b' + i, type: 'ink', paper: { kind: 'blank' }, format: 'A4', pages: Array.from({ length: 3 }, (_, j) => ({ id: `p${i}-${j}`, strokes: Array.from({ length: 150 }, stroke), ...(i < 3 && j === 0 ? { bg: { file: H(i), page: 1 } } : {}) })) }], tags: [], color: 'none', pinned: false, createdAt: 1, updatedAt: 1000 + i, deletedAt: null, dirty: 0, folder: 'f1' }));
    notes.push({ id: 'sec', title: 'Segreta', blocks: [], tags: [], color: 'none', pinned: false, createdAt: 1, updatedAt: 1, deletedAt: null, dirty: 0, secure: true });
    await db.notes.bulkPut(notes);
    const big = (n, seed) => { const u = new Uint8Array(n); for (let k = 0; k < n; k += 4096) u[k] = (k / 4096 + seed) & 255; return new Blob([u], { type: 'audio/webm' }); };
    await db.files.bulkPut([{ hash: H(0), blob: big(40e6, 1), type: 'audio/webm', size: 40e6, uploaded: 0 }, { hash: H(1), blob: big(40e6, 2), type: 'application/pdf', size: 40e6, uploaded: 0 }, { hash: H(2), blob: new Blob(['ciao']), type: 'image/png', size: 4, uploaded: 0 }]);
    (await import('/src/orgs.ts')).setOrgs({ folders: [{ id: 'f1', name: 'Fisica', parent: null, color: '#000', icon: 'x' }], tags: { a: { color: 'red' } } });
    const mem = () => performance.memory.usedJSHeapSize / 1e6;
    const peakOf = async (f) => { gc(); const base = mem(); let peak = base; const iv = setInterval(() => { peak = Math.max(peak, mem()); }, 5); const t0 = performance.now(); const out = await f(); clearInterval(iv); peak = Math.max(peak, mem()); return { out, extra: Math.round(peak - base), ms: Math.round(performance.now() - t0) }; };
    const oldM = await import('/src/backup_old.ts'), newM = await import('/src/backup.ts');
    const o = await peakOf(() => oldM.exportBackupFile(true));
    const oSize = o.out.blob.size; o.out = null; gc();
    const n = await peakOf(() => newM.exportBackupFile(true));
    const json = await peakOf(() => newM.exportBackupFile(false));
    // round trip: empty the database, import the new zip
    const zipBlob = n.out.blob, jsonBlob = json.out.blob;
    await db.notes.clear(); await db.files.clear();
    const imp = await peakOf(() => newM.importBackupFile(new File([zipBlob], 'b.zip')));
    const back = await db.notes.get('n123'); const f0 = await db.files.get(H(0));
    const same = JSON.stringify(back.blocks) === JSON.stringify(notes[123].blocks);
    const f0ok = f0 && f0.blob.size === 40e6 && f0.type === 'audio/webm' && new Uint8Array(await f0.blob.slice(4096 * 5, 4096 * 5 + 1).arrayBuffer())[0] === 6;
    const count = await db.notes.count();
    // old-format zip and json imported by the new code
    await db.notes.clear(); await db.files.clear();
    const oldZip = await oldM.exportBackupFile(true); // made from an empty db: tiny, so make one with notes
    await db.notes.bulkPut(notes.slice(0, 20)); await db.files.put({ hash: H(2), blob: new Blob(['ciao']), type: 'image/png', size: 4, uploaded: 0 });
    const oz = await oldM.exportBackupFile(true), oj = await oldM.exportBackupFile(false);
    await db.notes.clear(); await db.files.clear();
    const ri = await newM.importBackupFile(new File([oz.blob], 'o.zip'));
    const c1 = await db.notes.count();
    await db.notes.clear();
    const rj = await newM.importBackupFile(new File([oj.blob], 'o.json'));
    const rnj = await newM.importBackupFile(new File([jsonBlob], 'n.json'));
    // a newer copy here is kept
    await db.notes.update('n5', { updatedAt: 9e12, title: 'Cambiata' });
    await newM.importBackupFile(new File([oj.blob], 'o.json'));
    const kept = (await db.notes.get('n5')).title;
    // old app reading the new json: plain JSON.parse
    const parsed = JSON.parse(await jsonBlob.text());
    // automatic backup on the PC: written in pieces
    const writes = []; window.desktop = { saveBackup: async (nm, t) => { writes.push(['save', t.length]); return 'C:/Note/Backup/' + nm; }, appendBackup: async (nm, t) => { writes.push(['add', t.length]); }, listBackups: async () => [], removeBackup: async () => true };
    await db.notes.bulkPut(notes);
    const auto = await peakOf(() => newM.backupNow());
    delete window.desktop;
    return { dbgPN: parsed.notes.length, dbgFolders: parsed.orgs.folders.length, old: { extra: o.extra, ms: o.ms, size: oSize }, neu: { extra: n.extra, ms: n.ms, size: zipBlob.size }, imp: { ...imp.out, extra: imp.extra, ms: imp.ms }, same, f0ok, count, c1, ri, rj, rnj, kept, parsedNotes: parsed.notes.length, secure: parsed.notes.some((x) => x.secure), folders: parsed.orgs.folders.length, autoWrites: writes.length, autoMax: Math.max(...writes.map((w) => w[1])), autoExtra: auto.extra, orgsAfter: JSON.parse(localStorage.getItem('orgs')).folders.length };
  });
  console.log(JSON.stringify(r, null, 1));
  ok(r.neu.extra < r.old.extra / 2, `memoria in più durante l’esportazione: prima ${r.old.extra} MB, ora ${r.neu.extra} MB`);
  ok(Math.abs(r.neu.size - r.old.size) / r.old.size < 0.1, `dimensione simile (${r.old.size} → ${r.neu.size} byte)`);
  ok(r.count === 400 && r.same && r.f0ok, 'reimportazione: 400 note identiche e file da 40 MB intatto');
  ok(r.imp.files === 3 && r.imp.notes === 400, 'importati 400 note e 3 file');
  ok(r.c1 === 20 && r.ri.files === 1, 'zip della versione precedente letto');
  ok(r.rj.notes === 20 && r.rnj.notes === 380, 'json vecchio e nuovo letti');
  ok(r.kept === 'Cambiata', 'la copia più recente sul dispositivo resta');
  ok(r.parsedNotes === 400 && !r.secure && r.folders === 1, 'il nuovo json è JSON normale, senza la nota segreta, con le cartelle');
  ok(r.autoWrites > 3 && r.autoMax < 2.2e6, `backup automatico sul PC a pezzi (${r.autoWrites} scritture, la più grande ${r.autoMax} caratteri)`);
  ok(!errs.length, 'nessun errore ' + errs.join(' | '));
  await b.close();
})();
