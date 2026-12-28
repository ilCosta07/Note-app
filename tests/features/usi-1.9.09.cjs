// 1.9.09 (analisi completa): usi veri su una libreria realistica, controllando i DATI salvati e non solo che si apra qualcosa.
// Uso: build di prova servita su 4199 (o PORT), poi node tests/features/usi-1.9.09.cjs [parte del nome della prova]
process.env.TZ = 'Europe/Rome';
const lib = require('./libreria.cjs');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const notes = (p) => p.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('notes').objectStore('notes').getAll(); r.onsuccess = () => { q.result.close(); res(r.result); }; }; }));
const one = async (p, id) => (await notes(p)).find((n) => n.id === id);
const block = async (p, id, type) => (await one(p, id)).blocks.find((b) => b.type === type);
const vis = (p, sel, o) => p.locator(sel, o).filter({ visible: true });
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact }).filter({ visible: true }).first();
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const download = async (p, f) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 9000 }), f()]); const fs = require('fs'); return { name: d.suggestedFilename(), body: fs.readFileSync(await d.path()) }; };
const menu = async (s, id) => { await s.note(id); await btn(s.page, 'Altre azioni').click(); await wait(s.page, 300); };
const setting = async (s, group, row) => { const p = s.page; await vis(p, 'button[aria-label="Impostazioni"]').first().click(); await wait(p, 400); await p.locator('.set-row', { hasText: group }).first().click(); await wait(p, 400); if (row) { await p.locator('.set-row', { hasText: row }).first().click(); await wait(p, 400); } };

const T = {
  selezione: async (s, p) => {
    await btn(p, 'Seleziona').click();
    for (const t of ['Lista della spesa', 'Riunione del gruppo']) await p.locator('.card', { hasText: t }).click();
    ok(await p.getByText('2 selezionate').count() === 1, 'Selezione: conta «2 selezionate»');
    await p.locator('.pick-act', { hasText: 'Sposta' }).click(); await wait(p, 400);
    await vis(p, '.sheet button, .dlg button', { hasText: 'Fisica generale' }).first().click(); await wait(p, 700);
    let n = await notes(p);
    ok(n.filter((x) => x.folder === 'f-fis').length === 3, 'Selezione: 2 note spostate nella cartella (in tutto 3)');
    await p.locator('.side-row', { hasText: 'Tutte le note' }).click(); await wait(p, 400);
    await btn(p, 'Seleziona').click(); await p.locator('.card', { hasText: 'Mappa: rivoluzione' }).click();
    await p.locator('.pick-act', { hasText: 'Cestino' }).click(); await wait(p, 500);
    const conf = vis(p, '.dlg button', { hasText: /cestino|Sposta|OK|Sì/ }); if (await conf.count()) { await conf.last().click(); await wait(p, 500); }
    ok(!!(await one(p, 'n-map') ?? (await notes(p)).find((x) => x.title.startsWith('Mappa'))).deletedAt, 'Selezione: la nota è nel cestino');
    await btn(p, 'Annulla').click(); await wait(p, 600);
    n = (await notes(p)).find((x) => x.title.startsWith('Mappa'));
    ok(!n.deletedAt, 'Selezione: «Annulla» la riporta subito');
  },
  ordine: async (s, p) => {
    await p.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const st = q.result.transaction('notes', 'readwrite').objectStore('notes'); const g = st.getAll(); g.onsuccess = () => { const base = g.result.find((n) => n.id === 'n-check'); ['Lezione 10', 'Lezione 2', 'Lezione 1'].forEach((t, i) => st.put({ ...base, id: 'l' + i, title: t, pinned: false })); st.transaction.oncomplete = () => { q.result.close(); res(); }; }; }; }));
    await s.home();
    await p.locator('select[aria-label="Ordina"]').selectOption({ label: 'Titolo (A–Z)' }); await wait(p, 600);
    const t = await p.locator('.card').allInnerTexts(); const at = (x) => t.findIndex((y) => y.includes(x));
    const l = t.filter((x) => /Lezione \d/.test(x)).map((x) => x.match(/Lezione \d+/)[0]);
    ok(l.join() === 'Lezione 1,Lezione 2,Lezione 10', 'Ordine per titolo: 1, 2, 10 (' + l.join() + ')');
    ok(at('Le leggi della dinamica') < at('Derivate e integrali'), 'Ordine: la nota fissata resta prima');
  },
  anki: async (s, p) => {
    await s.note('n-deck'); await btn(p, 'Importa / esporta').click(); await wait(p, 300);
    const d = await download(p, () => btn(p, 'Esporta per Anki').click()); const txt = d.body.toString('utf8');
    ok(/R-OH/.test(txt) && txt.split('\n').filter((x) => /\t/.test(x)).length >= 5, 'Anki: il file ha tutte le 5 carte (' + d.name + ')');
    if (!(await p.locator('.deck-paste').count())) await btn(p, 'Importa / esporta').click();
    await p.locator('.deck-paste').fill('Simbolo del ferro\tFe\nSimbolo dell’oro\tAu\n\nriga senza risposta'); await btn(p, 'Importa il testo incollato').click(); await wait(p, 900);
    const b = await block(p, 'n-deck', 'cards');
    ok(b.cards.some((c) => c.front === 'Simbolo del ferro' && c.back === 'Fe') && b.cards.some((c) => c.back === 'Au'), 'Anki: carte incollate aggiunte (' + b.cards.length + ')');
    ok(new Set(b.cards.map((c) => c.id)).size === b.cards.length, 'Anki: ogni carta ha un id suo');
  },
  tabella: async (s, p) => {
    await s.note('n-text'); await p.locator('table textarea').last().click(); await wait(p, 300);
    await vis(p, '.table-block .text-btn, button.text-btn', { hasText: 'Riga' }).first().click(); await wait(p, 300); await vis(p, 'button.text-btn', { hasText: 'Colonna' }).first().click(); await wait(p, 300);
    await p.keyboard.type('ultima cella'); await wait(p, 900); // the cursor is already in the new cell
    const t = await block(p, 'n-text', 'table');
    ok(t.rows.length === 5 && t.rows.every((r) => r.length === 4), `Tabella: 5 righe e 4 colonne (${t.rows.length}×${t.rows[0].length})`);
    ok(t.rows[4][3] === 'ultima cella', 'Tabella: la cella nuova si scrive e si salva');
    ok(t.rows[1][0] === 'Forza' && t.rows[3][2] === 'm/s²', 'Tabella: le celle di prima sono intatte');
  },
  checklist: async (s, p) => {
    await s.note('n-check');
    await p.locator('.check-text').first().click(); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('Uova'); await wait(p, 900);
    let c = await block(p, 'n-check', 'checklist');
    ok(c.items.length === 5 && c.items.some((i) => i.text === 'Uova'), 'Checklist: Invio crea la voce dopo (' + c.items.map((i) => i.text).join(', ') + ')');
    const before = c.items.filter((i) => i.done).length;
    await p.locator('.check-row input[type=checkbox], .check input[type=checkbox], input[aria-label="Fatto"]').first().click(); await wait(p, 900);
    c = await block(p, 'n-check', 'checklist');
    ok(Math.abs(c.items.filter((i) => i.done).length - before) === 1, 'Checklist: la spunta cambia una voce sola');
  },
  mappa: async (s, p) => {
    const id = (await notes(p)).find((n) => n.title.startsWith('Mappa')).id, n0 = (await block(p, id, 'mind')).nodes.length;
    await s.note(id); await p.getByText('Cause', { exact: true }).first().click(); await wait(p, 300);
    await btn(p, 'Sotto-idea', false).click(); await wait(p, 300); await p.keyboard.type('Illuminismo'); await p.keyboard.press('Enter'); await wait(p, 1000);
    let m = await block(p, id, 'mind'); const x = m.nodes.find((q) => q.text === 'Illuminismo');
    ok(!!x && m.nodes.find((q) => q.id === x.parent).text === 'Cause', `Mappa: la sotto-idea nasce sotto «Cause» (${n0} → ${m.nodes.length})`);
    await p.keyboard.press('Enter'); await wait(p, 900); m = await block(p, id, 'mind');
    ok(m.nodes.length === n0 + 1 && m.nodes.every((q) => q.text.trim()), 'Mappa: Invio su un’idea vuota non lascia riquadri vuoti (' + m.nodes.length + ')');
    ok(m.nodes.every((q) => !q.parent || m.nodes.some((r) => r.id === q.parent)), 'Mappa: nessuna idea orfana');
  },
  cronologia: async (s, p) => {
    const vers = () => p.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('versions').objectStore('versions').getAll(); r.onsuccess = () => { q.result.close(); res(r.result.filter((v) => v.noteId === 'n-text')); }; }; }));
    await s.note('n-text');
    const ed = p.locator('[contenteditable=true]').first(); await ed.click(); await p.keyboard.press('Control+a'); await p.keyboard.type('Tutto riscritto'); await wait(p, 1200);
    ok((await vers()).some((v) => JSON.stringify(v.note.blocks).includes('Prima legge')), 'Cronologia: tiene la nota com’era prima della prima modifica (importata o da un backup)');
    await btn(p, 'Altre azioni').click(); await btn(p, 'Cronologia versioni').click(); await wait(p, 600);
    await vis(p, 'button', { hasText: 'Ripristina' }).last().click(); await wait(p, 500); await vis(p, '.dlg button').last().click(); await wait(p, 1500);
    const n = await one(p, 'n-text'); const v = await vers();
    ok(JSON.stringify(n.blocks).includes('Prima legge'), 'Cronologia: il testo di prima è tornato');
    ok(n.pinned && n.color === 'blue', 'Cronologia: colore e segno «fissata» restano quelli di adesso');
    ok(v.some((x) => JSON.stringify(x.note.blocks).includes('Tutto riscritto')), 'Cronologia: la versione che c’era resta nella cronologia (' + v.length + ')');
  },
  perSempre: async (s, p) => {
    const count = (st) => p.evaluate((st) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction(st).objectStore(st).getAll(); r.onsuccess = () => { q.result.close(); res(r.result.map((x) => ({ id: x.noteId, hash: x.hash }))); }; }; }), st);
    // Two notes use the same file, one of them uses another too: only what nobody uses any more goes away.
    const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64);
    await p.evaluate(([A, B, C]) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction(['notes', 'files'], 'readwrite'), st = tx.objectStore('notes'); for (const h of [A, B, C]) tx.objectStore('files').put({ hash: h, blob: new Blob(['x']), type: 'image/png', size: 1, uploaded: 0 });
      const img = (h) => ({ id: h.slice(0, 8), type: 'image', file: h, x: 10, y: 10, w: 50, h: 50 });
      st.get('n-ink').onsuccess = (e) => { const n = e.target.result; const cp = structuredClone(n); cp.id = 'n-via'; cp.title = 'Da buttare per sempre'; const bk = (x) => x.blocks.find((b) => b.type === 'ink'); bk(cp).pages[0].items = [img(A), img(B)]; bk(n).pages[2].items = [img(A)]; st.put(n); st.put(cp); }; tx.oncomplete = () => { q.result.close(); res(); }; }; }), [A, B, C]);
    await s.home(); await s.note('n-via'); await p.locator('.title').first().fill('Da buttare via'); await wait(p, 1000);
    ok((await count('versions')).some((v) => v.id === 'n-via'), 'Per sempre: la nota ha una cronologia');
    await btn(p, 'Altre azioni').click(); await btn(p, 'Sposta nel cestino').click(); await wait(p, 900);
    await p.locator('.side-row', { hasText: 'Cestino' }).click(); await wait(p, 400);
    await vis(p, 'button', { hasText: 'Svuota' }).first().click(); await wait(p, 400); await vis(p, '.dlg button', { hasText: 'Svuota' }).last().click(); await wait(p, 1200);
    const m = await one(p, 'n-via'); ok(m.purged && !m.title && !m.blocks.length, 'Per sempre: della nota resta solo il segno vuoto');
    ok(![...await count('versions'), ...await count('vstrokes')].some((v) => v.id === 'n-via'), 'Per sempre: spariscono anche le versioni e i loro tratti');
    const f = (await count('files')).map((x) => x.hash);
    ok(f.includes(A), 'Per sempre: il file usato anche da un’altra nota resta'); ok(!f.includes(B), 'Per sempre: il file usato solo da lei va via'); ok(f.includes(C), 'Per sempre: gli altri file non si toccano');
  },
  spazio: async (s, p) => {
    const read = (st) => p.evaluate((st) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction(st).objectStore(st).getAll(); r.onsuccess = () => { q.result.close(); res(r.result.map((x) => x.hash ?? x.noteId)); }; }; }), st);
    // Used by a note, by the trash, by the history, by the history of a note deleted for good, by a cover, by a recording being saved, by nobody.
    const H = Object.fromEntries(['nota', 'cestino', 'versione', 'vecchia', 'copertina', 'bozza', 'nessuno'].map((k, i) => [k, String(i + 1).repeat(64)]));
    const seed = (H, lock) => p.evaluate(([H, lock]) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => {
      const tx = q.result.transaction(['notes', 'files', 'versions'], 'readwrite'), st = tx.objectStore('notes'), vs = tx.objectStore('versions');
      for (const k in H) tx.objectStore('files').put({ hash: H[k], blob: new Blob(['x'.repeat(1000)]), type: 'image/png', size: 600000, uploaded: 0 });
      st.get('n-ink').onsuccess = (e) => { const n = e.target.result, mk = (id, h, x = {}) => { const c = structuredClone(n); c.id = id; c.blocks.find((b) => b.type === 'ink').pages[0].items = [{ id: id + 'i', type: 'image', file: h, x: 1, y: 1, w: 9, h: 9 }]; return { ...c, ...x }; };
        st.put(mk('sp-nota', H.nota)); st.put(mk('sp-cestino', H.cestino, { deletedAt: Date.now() }));
        vs.add({ noteId: 'sp-nota', at: 1, note: mk('sp-nota', H.versione) }); vs.add({ noteId: 'sp-via', at: 1, note: mk('sp-via', H.vecchia) });
        st.put({ ...n, id: 'sp-via', title: '', blocks: [], purged: true, deletedAt: 1 });
        if (lock) st.put({ ...n, id: 'sp-cifrata', title: '', blocks: [], secure: true, encrypt: true, enc: { iv: 'AAAA', data: 'AAAA' } }); else st.delete('sp-cifrata'); };
      tx.oncomplete = () => { q.result.close(); res(); }; }; }), [H, lock]);
    await p.evaluate(([c, b]) => { const o = JSON.parse(localStorage.getItem('orgs')); o.folders[0].kind = 'notebook'; o.folders[0].cover = 'file:' + c; localStorage.setItem('orgs', JSON.stringify(o)); localStorage.setItem('recDraft', JSON.stringify({ id: 'r', note: 'sp-assente', pieces: [b], mime: 'audio/webm', start: 1, dur: 1 })); }, [H.copertina, H.bozza]);
    const go = async () => { await s.home(); await p.evaluate((b) => localStorage.setItem('recDraft', JSON.stringify({ id: 'r', note: 'sp-assente', pieces: [b], mime: 'audio/webm', start: 1, dur: 1 })), H.bozza); await setting(s, 'I tuoi dati'); await vis(p, 'button', { hasText: 'Libera spazio' }).last().click(); await wait(p, 700); };
    await seed(H, true); await go();
    ok(await p.getByText('non è stato tolto niente').count() === 1 && (await read('files')).includes(H.nessuno), 'Libera spazio: con una nota cifrata chiusa non tocca niente');
    await seed(H, false); await go();
    const ask = await p.locator('.dlg').innerText(); ok(/2 file rimasti \(1,2 MB\)/.test(ask), 'Libera spazio: prima dice quanti file e quanto occupano (' + ask.split('\n').find((x) => /file/.test(x)) + ')');
    await vis(p, '.dlg button', { hasText: 'Annulla' }).last().click(); await wait(p, 400); ok((await read('files')).includes(H.nessuno), 'Libera spazio: con Annulla non toglie niente');
    await vis(p, 'button', { hasText: 'Libera spazio' }).last().click(); await wait(p, 600); await vis(p, '.dlg button', { hasText: 'Togli' }).last().click(); await wait(p, 900);
    const f = await read('files');
    for (const k of ['nota', 'cestino', 'versione', 'copertina', 'bozza']) ok(f.includes(H[k]), 'Libera spazio: resta il file di: ' + k);
    for (const k of ['nessuno', 'vecchia']) ok(!f.includes(H[k]), 'Libera spazio: va via il file di: ' + k);
    const v = await read('versions'); ok(!v.includes('sp-via') && v.includes('sp-nota'), 'Libera spazio: va via la cronologia della nota eliminata, non quella delle altre');
    await vis(p, 'button', { hasText: 'Libera spazio' }).last().click(); await wait(p, 600); ok(await p.getByText('Non c’è niente da togliere').count() === 1, 'Libera spazio: la seconda volta non c’è niente');
  },
  ripetizioni: async (s, p) => {
    await s.home(); const names = await p.locator('.folder-card .folder-info b').allInnerTexts();
    ok(names.length > 0 && names.every(Boolean) && await p.locator('.folder-card .nb-name, .folder-card .fold-name').count() === 0, `Cartelle: il nome una volta sola (${names.length})`);
    for (const k of [0, 1]) { await p.locator('.folder-card .folder-more').nth(k).click(); await wait(p, 400); await p.locator('.switch-row', { hasText: 'Nome anche sulla copertina' }).locator('input').check(); await p.locator('.sheet button[aria-label="Chiudi"]').first().click(); await wait(p, 400); }
    ok(await p.locator('.folder-card .nb-name').count() === 1 && await p.locator('.folder-card .fold-name').count() === 1, 'Cartelle: chi vuole ha il nome anche sulla copertina, di un quaderno e di una cartella');
    await s.note('n-ink'); ok(await p.locator('.tab').count() === 0, 'Schede: con una nota sola nessuna scheda');
    await s.note('n-text'); const side = p.locator('.tab'); const n = await side.count();
    ok(n >= 2, 'Schede: con due note ci sono (' + n + ')');
    await p.locator('.tab.on .tab-x').click(); await wait(p, 600); ok(await p.locator('.tab').count() === 0 && await p.locator('.screen.editor').count() === 1, 'Schede: chiudendone una resta la nota, senza scheda');
  },
  orario: async (s, p) => {
    await setting(s, 'Funzioni', 'Orario'); 
    const n0 = JSON.parse(await p.evaluate(() => localStorage.getItem('timetable'))).length;
    await btn(p, 'Aggiungi la lezione', false).click(); await wait(p, 400);
    const f = p.locator('.ttw-sheet'); await f.locator('input').first().fill('Storia dell’arte');
    const ti = f.locator('input[type=time]'); await ti.nth(0).fill('17:00'); await ti.nth(1).fill('16:00');
    ok(await f.locator('button', { hasText: 'Salva' }).isDisabled() && await f.getByText('La fine deve venire').count() === 1, 'Orario: con la fine prima dell’inizio lo dice e non fa salvare');
    ok(JSON.parse(await p.evaluate(() => localStorage.getItem('timetable'))).length === n0, 'Orario: una lezione che finisce prima di iniziare non si salva');
    await ti.nth(1).fill('18:30'); await f.locator('button', { hasText: /Salva/ }).last().click(); await wait(p, 600);
    const y = vis(p, 'button', { hasText: 'Salva lo stesso' }); if (await y.count()) { await y.click(); await wait(p, 400); }
    const l = JSON.parse(await p.evaluate(() => localStorage.getItem('timetable')));
    ok(l.length === n0 + 1 && l.some((x) => x.subject === 'Storia dell’arte' && x.start === '17:00' && x.end === '18:30'), 'Orario: lezione salvata con le ore giuste');
    const d = await download(p, () => btn(p, 'Esporta nel calendario', false).click()); const ics = d.body.toString();
    ok(/BEGIN:VCALENDAR/.test(ics) && (ics.match(/RRULE:FREQ=WEEKLY/g) || []).length === l.length, `Orario: il calendario ha ${l.length} lezioni settimanali`);
  },
  lezione: async (s, p) => {
    await btn(p, 'Appunti della lezione', false).click(); await wait(p, 1500);
    const n = (await notes(p)).sort((a, b) => b.createdAt - a.createdAt)[0];
    ok(n.folder === 'f-ana' && /Analisi 1/.test(n.title), 'Lezione: gli appunti nascono nella cartella della materia (' + n.title + ')');
  },
  timer: async (s, p) => {
    await vis(p, 'button[aria-label="Altro"]').first().click(); await btn(p, 'Timer di studio').click(); await wait(p, 400);
    await vis(p, '.sheet button, .dlg button').filter({ hasText: /25/ }).first().click(); await wait(p, 1500);
    const t = await p.locator('body').innerText(); ok(/2[45]:\d\d/.test(t), 'Timer: parte e si vede il tempo che scorre (' + (t.match(/2[45]:\d\d/) || [''])[0] + ')');
  },
  cartelle: async (s, p) => {
    await btn(p, 'Nuova cartella').click(); await wait(p, 400); await vis(p, '.sheet input[type=text], .sheet input:not([type]), .dlg input').first().fill('Inglese'); 
    await vis(p, '.sheet button, .dlg button', { hasText: /^(Crea|Salva|Fatto|OK)$/ }).last().click(); await wait(p, 500);
    const o = JSON.parse(await p.evaluate(() => localStorage.getItem('orgs'))); ok(o.folders.some((f) => f.name === 'Inglese'), 'Cartelle: «Inglese» creata');
    await p.locator('.side-row', { hasText: 'Analisi 1' }).first().click(); await wait(p, 500);
    ok(await p.locator('.card', { hasText: 'Limiti notevoli' }).count() === 1 && await p.locator('.card', { hasText: 'Lista della spesa' }).count() === 0, 'Cartelle: dentro ci sono solo le sue note');
  },
  sicura: async (s, p) => {
    await menu(s, 'n-text'); const fissa = p.locator('.note-menu button', { hasText: 'Fissa' }); await fissa.click(); await wait(p, 700);
    ok((await one(p, 'n-text')).pinned === false, 'Nota: «Fissa» toglie il segno a una nota già fissata');
    await btn(p, 'Aggiungi alle preferite').click(); await wait(p, 500); ok(!!(await one(p, 'n-text')).fav, 'Nota: la stella la mette tra le preferite');
    await s.home(); await p.locator('.side-row', { hasText: 'Preferite' }).click(); await wait(p, 400);
    ok(await p.locator('.card').count() === 2, 'Preferite: si vedono solo le due preferite');
  },
  backup: async (s, p) => {
    const n0 = await notes(p); await setting(s, 'I tuoi dati', 'Backup').catch(() => {});
    const d = await download(p, () => vis(p, 'button', { hasText: /Esporta|Salva un backup|Backup in un file|Crea il backup/ }).first().click());
    const path = require('path').join(require('os').tmpdir(), 'usi-' + process.pid + '.zip'); require('fs').writeFileSync(path, d.body);
    await p.evaluate(() => new Promise((res) => { localStorage.removeItem('orgs'); const q = indexedDB.open('note-app'); q.onsuccess = () => { const tx = q.result.transaction('notes', 'readwrite'); tx.objectStore('notes').clear(); tx.oncomplete = () => { q.result.close(); res(); }; }; }));
    await s.home(); await setting(s, 'I tuoi dati', 'Backup').catch(() => {});
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), vis(p, 'button, label', { hasText: /Importa|Ripristina|Riporta/ }).first().click()]); await fc.setFiles(path); await wait(p, 1500);
    const y = vis(p, '.dlg button', { hasText: /Importa|Sì|OK|Ripristina|Continua/ }); if (await y.count()) { await y.last().click(); await wait(p, 1500); }
    const n1 = await notes(p); const norm = (n) => JSON.stringify([n.title, n.tags, n.folder ?? null, n.color, n.pinned, !!n.fav, n.blocks]);
    const miss = n0.filter((a) => !n1.some((b) => b.id === a.id && norm(a) === norm(b)));
    ok(miss.length === 0, `Backup: ${n1.length} note su ${n0.length} tornano identiche (tratti, carte, tabelle, cartella) ` + miss.map((m) => m.title).join(', '));
    const o = JSON.parse(await p.evaluate(() => localStorage.getItem('orgs')) || '{}'); ok((o.folders || []).length === 4, 'Backup: tornano le 4 cartelle');
  },
  sicura2: async (s, p) => {
    const vers = () => p.evaluate(() => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('versions').objectStore('versions').getAll(); r.onsuccess = () => { q.result.close(); res(r.result.filter((v) => v.noteId === 'n-text').map((v) => v.note)); }; }; }));
    const pin = async (n) => { for (const c of n) await p.locator('.secret').getByRole('button', { name: c, exact: true }).click(); const okb = p.locator('.secret').getByRole('button', { name: /OK|Conferma|Fatto/ }); if (await okb.count()) await okb.first().click(); await wait(p, 900); };
    const openSafe = async () => { const h = p.locator('.app-title').first(); const b = await h.boundingBox(); await p.mouse.move(b.x + 20, b.y + 10); await p.mouse.down(); await wait(p, 2300); await p.mouse.up(); await wait(p, 600); };
    // A version in clear before the note goes into the safe folder.
    await s.note('n-text'); await p.locator('.title').first().fill('Segreto uno'); await wait(p, 1000); await s.home();
    ok((await vers()).length > 0, 'Sicura: prima c’è una cronologia leggibile');
    await setting(s, 'I tuoi dati'); await btn(p, 'Configura').click(); await wait(p, 600);
    await pin('1357'); await pin('1357');
    const set1 = await p.evaluate(() => Object.keys(localStorage).filter((k) => /secur/i.test(k)).length); ok(set1 > 0, 'Sicura: cartella creata col PIN');
    await p.evaluate(() => dispatchEvent(new CustomEvent('open-link', { detail: { note: 'n-text' } }))); await wait(p, 1300);
    await btn(p, 'Altre azioni').click(); await wait(p, 300); await vis(p, '.note-menu button', { hasText: 'Privacy' }).click(); await wait(p, 300);
    await btn(p, 'Sposta nella cartella sicura').click(); await wait(p, 1800);
    const n = await one(p, 'n-text'), v = await vers();
    ok(!!n.enc && !n.title && !n.blocks.length, 'Sicura: la nota è cifrata sul dispositivo');
    ok(v.length > 0 && v.every((x) => x.enc && !x.title && !(x.blocks || []).length), 'Sicura: anche tutta la cronologia è cifrata (' + v.length + ' versioni)');
    const raw = JSON.stringify([n, v]); ok(!raw.includes('Segreto') && !raw.includes('Prima legge'), 'Sicura: nessuna parola leggibile resta nel database');
    await s.home(); ok(await p.locator('.card', { hasText: 'Segreto' }).count() === 0, 'Sicura: la nota non si vede nella home');
    await vis(p, 'input.search').first().fill('Segreto'); await wait(p, 700); ok(await p.locator('.card', { hasText: 'Segreto' }).count() === 0, 'Sicura: né si trova con la ricerca'); await vis(p, 'input.search').first().fill('');
    await openSafe(); await pin('9999'); ok(await p.getByText('PIN errato').count() === 1, 'Sicura: col PIN sbagliato non si apre');
    await pin('1357'); await wait(p, 600); ok(await p.locator('.card', { hasText: 'Segreto uno' }).count() === 1, 'Sicura: col PIN giusto la nota c’è');
    await p.locator('.card', { hasText: 'Segreto uno' }).click(); await wait(p, 1200); await btn(p, 'Altre azioni').click(); await btn(p, 'Cronologia versioni').click(); await wait(p, 500);
    ok(await vis(p, 'button', { hasText: 'Ripristina' }).count() > 0, 'Sicura: la cronologia si può ancora usare');
    await vis(p, 'button', { hasText: 'Ripristina' }).last().click(); await wait(p, 400); await vis(p, '.dlg button').last().click(); await wait(p, 1500);
    const z = await one(p, 'n-text'); ok(z.secure && !!z.enc, 'Sicura: ripristinando una versione di prima la nota resta nella cartella sicura, cifrata');
    ok((await p.locator('.title').first().inputValue()) === 'Le leggi della dinamica', 'Sicura: ed è tornata com’era');
    // Changing the code: the note and its history are encrypted again with the new one.
    await btn(p, 'Schermata principale').click(); await wait(p, 900);
    if (!(await p.locator('.card', { hasText: 'Le leggi della dinamica' }).count())) { await openSafe(); if (await p.locator('.secret').count()) await pin('1357'); await wait(p, 500); }
    await vis(p, 'header button[aria-label="Impostazioni cartella"]').first().click(); await wait(p, 400);
    await vis(p, '.secure-settings button', { hasText: 'Nuovo PIN' }).click(); await wait(p, 300); await pin('2468'); await pin('2468'); await wait(p, 900);
    ok(await p.getByText('Codice cambiato').count() === 1, 'Sicura: codice cambiato');
    await s.home(); await openSafe(); await pin('1357'); ok(await p.getByText('PIN errato').count() === 1, 'Sicura: il PIN vecchio non vale più');
    await pin('2468'); await wait(p, 600); await p.locator('.card', { hasText: 'Le leggi della dinamica' }).click(); await wait(p, 1200);
    await btn(p, 'Altre azioni').click(); await btn(p, 'Cronologia versioni').click(); await wait(p, 500); await vis(p, 'button', { hasText: 'Ripristina' }).first().click(); await wait(p, 400); await vis(p, '.dlg button').last().click(); await wait(p, 1500);
    ok((await p.locator('.title').first().inputValue()) === 'Segreto uno', 'Sicura: dopo il cambio di codice la cronologia si apre ancora (' + await p.locator('.title').first().inputValue() + ')');
  },
  etichette: async (s, p) => {
    await btn(p, 'Seleziona').click(); await p.locator('.card', { hasText: 'Lista della spesa' }).click(); await p.locator('.pick-act', { hasText: 'Etichetta' }).click(); await wait(p, 400);
    await vis(p, '.dlg button, .sheet button', { hasText: 'esame' }).first().click(); await wait(p, 700);
    ok((await one(p, 'n-check')).tags.includes('esame'), 'Etichette: messa alla nota scelta');
    await btn(p, 'Fine selezione').click({ timeout: 800 }).catch(() => {});
    await vis(p, '.chip.ghost').first().click(); await wait(p, 400); await vis(p, '.more-item', { hasText: 'esame' }).click(); await wait(p, 300); await btn(p, 'Rinomina').click(); await wait(p, 300);
    await vis(p, '.dlg input').first().fill('esame di gennaio'); await vis(p, '.dlg button').last().click(); await wait(p, 1000);
    const n = await notes(p); ok(!n.some((x) => x.tags.includes('esame')) && n.filter((x) => x.tags.includes('esame di gennaio')).length >= 2, 'Etichette: rinominata in tutte le note');
    ok(JSON.parse(await p.evaluate(() => localStorage.getItem('orgs'))).tags['esame di gennaio']?.color === '#c2416b', 'Etichette: tiene il suo colore');
  },
  cartellaVia: async (s, p) => {
    await p.locator('.folder-card', { hasText: 'Analisi 1' }).locator('button[aria-label="Modifica cartella"]').click(); await wait(p, 400);
    await btn(p, 'Elimina cartella').click(); await wait(p, 400); await vis(p, '.dlg button').last().click(); await wait(p, 900);
    const n = await notes(p), o = JSON.parse(await p.evaluate(() => localStorage.getItem('orgs')));
    ok(!o.folders.some((f) => f.id === 'f-ana'), 'Cartelle: eliminata'); 
    const l = n.find((x) => x.title === 'Limiti notevoli'); ok(!!l && !l.deletedAt && (!l.folder || o.folders.some((f) => f.id === l.folder)), 'Cartelle: le sue note restano e si trovano');
    ok(o.folders.every((f) => !f.parent || o.folders.some((g) => g.id === f.parent)), 'Cartelle: nessuna sottocartella resta senza madre');
    const t = JSON.parse(await p.evaluate(() => localStorage.getItem('timetable'))); { ok(!t.some((x) => x.folder === 'f-ana'), 'Cartelle: l’orario non punta più alla cartella eliminata'); await btn(p, 'Appunti della lezione', false).click(); await wait(p, 1500); const nn = (await notes(p)).sort((a, b) => b.createdAt - a.createdAt)[0]; ok(!nn.folder || o.folders.some((f) => f.id === nn.folder), 'Cartelle: gli appunti della lezione non finiscono in una cartella che non c’è più'); }
  },
  completa: async (s, p) => {
    await s.note('n-deck'); await btn(p, 'Carta').click(); await wait(p, 300); await btn(p, 'Completa la frase').click(); await wait(p, 300);
    const t = vis(p, '.sheet textarea, .dlg textarea, .deck-edit textarea').first(); await t.fill('Il sodio reagisce con acqua'); await t.evaluate((e) => { e.focus(); e.setSelectionRange(3, 8); }); await vis(p, 'button', { hasText: 'Nascondi la parola' }).first().click(); await wait(p, 300);
    await btn(p, 'Salva la carta').click(); await wait(p, 800);
    const c = (await block(p, 'n-deck', 'cards')).cards.at(-1); ok(/sodio/.test(JSON.stringify(c)) && c.kind === 'cloze', 'Carta «Completa la frase»: salvata (' + c.front + ')');
  },
  quiz: async (s, p) => {
    await s.note('n-deck'); await btn(p, 'Quiz').click(); await wait(p, 500); await vis(p, '.dlg-choice', { hasText: 'Dalle carte' }).click(); await wait(p, 700); 
    for (let k = 0; k < 8 && await vis(p, '.quiz-opt').count(); k++) { await vis(p, '.quiz-opt').first().click(); await wait(p, 250); await vis(p, '.study-screen .btn.primary').last().click(); await wait(p, 300); }
    await wait(p, 1200); const q = (await block(p, 'n-deck', 'cards')).quizzes; ok(q?.length === 1 && q[0].score >= 0 && q[0].score <= 1, 'Quiz: arriva in fondo e il risultato è salvato (' + JSON.stringify(q?.[0]?.score) + ')');
  },
  registra: async (s, p) => {
    await s.note('n-ink'); await vis(p, '.ink-topbar button[aria-label="Registra audio"]').first().click(); await wait(p, 700);
    await vis(p, 'button', { hasText: /^OK$/ }).first().click({ timeout: 1500 }).catch(() => {}); await wait(p, 3200);
    ok(await vis(p, '.rec-bar').count() === 1, 'Registra: si vede che sta registrando');
    await vis(p, '.rec-bar button[aria-label*="erma"], .rec-bar button[title*="erma"]').first().click(); await wait(p, 2500);
    const a = (await block(p, 'n-ink', 'ink')).audio ?? [];
    ok(a.length === 1 && a[0].dur > 2000 && a[0].dur < 9000, 'Registra: la registrazione è nella nota (' + JSON.stringify(a.map((x) => x.dur)) + ' ms)');
    const f = await p.evaluate((h) => new Promise((res) => { const q = indexedDB.open('note-app'); q.onsuccess = () => { const r = q.result.transaction('files').objectStore('files').get(h); r.onsuccess = () => { q.result.close(); res(r.result?.size ?? 0); }; }; }), a[0]?.file);
    ok(f > 1000, 'Registra: il file audio è salvato (' + f + ' byte)');
  },
};
(async () => {
  const names = Object.keys(T).filter((n) => !process.argv[2] || new RegExp(process.argv[2]).test(n));
  const run = async (n) => { const s = await lib.open('tab', {}, n === 'registra' ? { browser: await require('playwright').chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }) } : {}); try { await T[n](s, s.page); } catch (e) { ok(false, n + ': ' + e.message.split('\n').slice(0, 3).join(' ')); await s.shot('usi-' + n); }
    ok(s.errors.length === 0, n + ': nessun errore ' + s.errors.join(' | ')); await s.browser.close(); };
  const q = [...names]; await Promise.all([0, 1, 2].map(async () => { while (q.length) await run(q.shift()); }));
})();
