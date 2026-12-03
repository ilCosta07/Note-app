// Prove delle funzioni 1.9.03 (moduli nel browser). Servono: `npx vite --port 5199`. Avvio: node tests/features/unit-1.9.03.cjs
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { for (const [k, v] of Object.entries({ newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v); });
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(4000);
  // sentences
  const s = await p.evaluate(async () => { const m = await import('/src/speak.ts'); return [m.sentences('Ciao. Come stai? Bene!\n\nPoi **grassetto** qui'), m.sentences('a '.repeat(400)).map((x) => x.length)]; });
  ok(s[0].length === 4 && s[0][3] === 'Poi grassetto qui', 'frasi divise e grassetto tolto: ' + JSON.stringify(s[0]));
  ok(s[1].every((n) => n <= 280), 'frasi lunghe tagliate (max ' + Math.max(...s[1]) + ')');
  // examPlan
  const plan = await p.evaluate(async () => {
    const m = await import('/src/study.ts'); const D = 86400000; const t0 = new Date(); t0.setHours(0,0,0,0);
    const cards = Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, kind: 'basic', front: 'q' + i, back: 'a', created: 1, src: { note: 'n' + (i % 6), label: 'Nota ' + (i % 6) } }));
    cards[0].sched = { due: t0.getTime() + 2 * D + 1000, s: 3, d: 5, sd: 2, reps: 1, lapses: 0, steps: 0, state: 2 };
    return m.examPlan({ id: 'b', type: 'cards', cards, exam: t0.getTime() + 6 * D });
  });
  ok(plan.length === 6, 'piano di 6 giorni per esame tra 6: ' + plan.length);
  ok(plan.reduce((a, d) => a + d.fresh, 0) === 29, 'tutte le 29 carte nuove distribuite: ' + plan.map((d) => d.fresh));
  ok(plan[5].last && plan[5].fresh === 0, 'ultimo giorno ripasso generale');
  ok(plan[2].reviews === 1, 'ripasso già previsto al giorno 3');
  ok(new Set(plan.flatMap((d) => d.notes.map((n) => n.id))).size === 6, 'tutte le 6 note da rileggere distribuite');
  // studylog
  const st = await p.evaluate(async () => { const m = await import('/src/studylog.ts'); localStorage.removeItem('studyLog'); const D = 86400000, now = Date.now();
    m.logCard(true, 'f1', now - 2 * D); m.logCard(false, 'f1', now - D); m.logCard(true, undefined, now); m.logMinutes(25, now); return m.summary(m.getLog(), now); });
  ok(st.streak === 3 && st.week.cards === 3 && st.week.right === 2 && st.week.min === 25 && st.folders.f1 === 2, 'statistiche: ' + JSON.stringify(st));
  const st2 = await p.evaluate(async () => { const m = await import('/src/studylog.ts'); localStorage.removeItem('studyLog'); const D = 86400000, now = Date.now(); m.logCard(true, 'x', now - D); m.logCard(true, 'x', now - 3 * D); return m.summary(m.getLog(), now).streak; });
  ok(st2 === 1, 'serie interrotta: ieri sì, oggi ancora niente = 1 giorno (' + st2 + ')');
  // ics
  const ics = await p.evaluate(async () => { const m = await import('/src/ics.ts'); const ev = m.lessonEvents([{ id: 'l1', day: 3, start: '08:30', end: '10:15', subject: 'Fisica, laboratorio; prova', room: 'B2' }], new Date(2026, 11, 2), 10); return m.toIcs([...ev, { uid: 'e', title: 'Esame', start: new Date(2026, 11, 20), allDay: true }], new Date(Date.UTC(2026, 11, 2))); });
  ok(/DTSTART:20261202T083000/.test(ics) && /RRULE:FREQ=WEEKLY;BYDAY=WE/.test(ics) && /SUMMARY:Fisica\\, laboratorio\; prova/.test(ics) && /TRIGGER:-PT10M/.test(ics) && /DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221/.test(ics) && ics.split('\r\n').every((l) => l.length <= 75), 'file .ics corretto');
  // notify plan
  const nt = await p.evaluate(async () => {
    const db = (await import('/src/db.ts')); const { newNote, newInkBlock, saveNote } = db;
    const n = newNote('ink'); const blk = newInkBlock(); n.title = 'Chimica';
    blk.pages[0].items = [{ id: 'm1', type: 'mark', mark: 'todo', text: 'manca slide 13', x: 1, y: 1, w: 20, h: 20, at: Date.now() + 3600e3 }, { id: 'm2', type: 'mark', mark: 'todo', text: 'fatto', done: true, x: 1, y: 1, w: 20, h: 20, at: Date.now() + 3600e3 }];
    n.blocks = [blk]; await saveNote(n);
    const d = newNote('text'); d.title = 'Mazzo storia'; const t0 = new Date(); t0.setHours(0,0,0,0);
    d.blocks = [{ id: 'cb', type: 'cards', cards: [{ id: 'k', kind: 'basic', front: 'a', back: 'b', created: 1 }], exam: t0.getTime() + 7 * 86400000 }]; await saveNote(d);
    localStorage.setItem('timetable', JSON.stringify([{ id: 'L', day: ((new Date().getDay() + 6) % 7) + 1, start: '23:59', end: '23:59', subject: 'Latino' }]));
    const m = await import('/src/notify.ts');
    const off = await m.planNotices(Date.now(), { ...m.getNotifyPrefs(), on: false });
    const on = await m.planNotices(Date.now(), { ...m.getNotifyPrefs(), on: true, reviewHour: 23 });
    return { off: off.length, on: on.map((x) => x.title + ' | ' + x.body), ids: new Set(on.map((x) => x.id)).size === on.length };
  });
  ok(nt.off === 0, 'spento: nessun avviso');
  ok(nt.on.some((t) => t.startsWith('manca slide 13 | Chimica')) && !nt.on.some((t) => t.startsWith('fatto')), 'promemoria con orario (non quelli fatti)');
  ok(nt.on.some((t) => /Tra una settimana l’esame: Mazzo storia/.test(t)) || new Date().getHours() >= 23, 'avviso esame tra 7 giorni');
  ok(nt.on.some((t) => /^Da ripassare oggi: una carta/.test(t)) || new Date().getHours() >= 23, 'avviso ripasso');
  ok(nt.on.some((t) => /Tra 10 minuti: Latino/.test(t)) || new Date().getHours() * 60 + new Date().getMinutes() >= 23 * 60 + 49, 'avviso lezione');
  ok(nt.ids, 'id degli avvisi tutti diversi');
  console.log(nt.on.join('\n'));
  // scanner on a synthetic photo: a white sheet rotated on a dark table
  const sc = await p.evaluate(async () => {
    const m = await import('/src/scan.ts');
    const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d');
    g.fillStyle = '#3a2f28'; g.fillRect(0, 0, 1200, 900);
    const q = [[300, 120], [950, 200], [880, 820], [220, 740]];
    g.fillStyle = '#e8e4da'; g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    // a shadow and some writing
    const gr = g.createLinearGradient(220, 0, 950, 0); gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fill();
    g.fillStyle = '#123'; g.font = '40px sans-serif'; g.fillText('Appunti', 450, 450);
    const found = m.findCorners(c);
    const err = Math.max(...found.map((p, i) => Math.hypot(p[0] - q[i][0], p[1] - q[i][1])));
    const flat = m.straighten(c, found);
    const doc = m.clean(flat, 'documento'), bn = m.clean(flat, 'bn');
    const px = (cv, x, y) => Array.from(cv.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3));
    const t0 = performance.now(); const pdf = await m.pagesToPdf([doc, bn]); const ms = performance.now() - t0;
    return { err, w: flat.width, h: flat.height, corner: px(doc, 10, 10), pdf: pdf.size, ms };
  });
  ok(sc.err < 12, 'angoli trovati (errore max ' + sc.err.toFixed(1) + ' px)');
  ok(sc.corner.every((v) => v >= 240), 'documento: carta bianca anche nell’ombra ' + sc.corner);
  ok(sc.pdf > 1000, 'PDF di 2 pagine creato (' + sc.pdf + ' byte, ' + Math.round(sc.ms) + ' ms), pagina ' + sc.w + '×' + sc.h);
  // Quiz: the answer written by the model wins over an index copied from the format («giusta»: 0).
  const qz = await p.evaluate(async () => { const m = await import('/src/aigen.ts'); return m.parseItems(JSON.stringify([
    { tipo: 'mc', d: 'Dove avviene il ciclo di Calvin?', r: 'Nello stroma', opzioni: ['Nei tilacoidi', 'Nello stroma', 'Nel nucleo', 'Nei mitocondri'], giusta: 0 },
    { tipo: 'mc', d: 'Equazione?', r: 'B) 6 CO2 + 6 H2O + luce → C6H12O6 + 6 O2', opzioni: ['C6H12O6 → 6 CO2', '6 CO2 + 6 H2O + luce → C6H12O6 + 6 O2', 'H2O → H2 + O', 'O2 → O3'], giusta: 0 },
    { tipo: 'mc', d: 'Senza risposta scritta', opzioni: ['a', 'b', 'c'], giusta: 2 },
  ]), 0).map((x) => x.correct); });
  ok(JSON.stringify(qz) === '[1,1,2]', 'quiz: vale la risposta scritta, poi l’indice ' + JSON.stringify(qz));
  ok(!errs.length, 'nessun errore nella pagina ' + errs.join(' | '));
  await b.close();
})();
