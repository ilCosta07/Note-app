// Gomma per zone (1.9.08): il risultato deve essere identico a quello del controllo di tutti i tratti (il vecchio modo).
// Serve `npx vite --port 5199`. Avvio: node tests/features/gomma-1.9.08.cjs
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${process.env.PORT || 5199}/`); await p.waitForTimeout(3000);
  const r = await p.evaluate(async () => {
    const { Eraser } = await import('/src/eraser.ts');
    const { eraseArea, strokeHit, strokeLayer, strokeBox } = await import('/src/ink.ts');
    let n = 11; const rnd = (a, z) => { n = (n * 16807) % 2147483647; return a + (n / 2147483647) * (z - a); };
    const make = (count) => Array.from({ length: count }, (_, i) => {
      const pts = []; let x = rnd(-60, 860), y = rnd(-60, 1200); const long = i % 40 === 0, k = i % 25 === 0 ? 1 : 12;
      for (let j = 0; j < k; j++) { pts.push(+x.toFixed(1), +y.toFixed(1), 0.5); x += rnd(-4, 5) * (long ? 30 : 1); y += rnd(-4, 4) * (long ? 30 : 1); }
      return { tool: i % 17 ? 'pen' : 'highlighter', color: 'ink', size: i % 17 ? 1.5 : 14, pts, ...(i % 9 === 0 ? { layer: 'l2' } : {}), ...(i % 11 === 0 ? { group: 'g' + (i % 7) } : {}) };
    });
    // Il vecchio modo, passo per passo.
    const old = (strokes, whole, r, mine, path) => {
      let list = strokes; const split = new Map();
      for (const [x, y] of path) {
        const g = new Set(list.filter((s) => s.group && mine(s) && strokeHit(s, x, y, r)).map((s) => s.group));
        if (whole) { const l = list.filter((s) => !mine(s) || (!strokeHit(s, x, y, r) && !(s.group && g.has(s.group)))); if (l.length !== list.length) list = l; continue; }
        const left = []; let ch = false;
        for (const s of list) { if (s.group && g.has(s.group)) { ch = true; continue; } const q = mine(s) ? eraseArea(s, x, y, r) : null; if (q) { ch = true; left.push(...q); split.set(s, q); } else left.push(s); }
        if (ch) list = left;
      }
      return { list, split };
    };
    let same = 0, all = 0, kept = 0, boxOk = 0; const bad = [];
    for (let t = 0; t < 60; t++) {
      const strokes = make(600), whole = t % 2 === 1, r = [4, 10, 28][t % 3], lay = t % 5 ? 'base' : 'l2', mine = (s) => strokeLayer(s) === lay;
      const path = []; let x = rnd(0, 800), y = rnd(0, 1100); for (let i = 0; i < 60; i++) { path.push([x, y]); x += rnd(-20, 25); y += rnd(-20, 22); }
      const a = old(strokes, whole, r, mine, path), e = new Eraser(strokes, whole, r, mine);
      let shown = strokes, inside = true;
      path.forEach(([px, py], i) => {
        e.at(px, py);
        if (i % 7 && i < path.length - 1) return; // un ridisegno ogni tanto, come a schermo
        const box = e.takeBox(), now = e.now(), k = new Set(now);
        // I tratti spariti senza essere tagliati stanno nella zona da ridisegnare.
        for (const s of shown) if (!k.has(s) && !e.split.has(s)) { const q = strokeBox(s); if (!box || q[0] < box[0] || q[1] < box[1] || q[2] > box[2] || q[3] > box[3]) inside = false; }
        shown = now;
      });
      all++; if (inside) boxOk++;
      if (JSON.stringify(a.list) === JSON.stringify(e.now()) && a.split.size === e.split.size) same++; else bad.push(t);
      if (a.list.length !== strokes.length) kept++;
    }
    const s0 = make(50), e0 = new Eraser(s0, false, 5, () => true); e0.at(5000, 5000);
    return { same, all, kept, boxOk, bad, untouched: e0.now() === s0 && !e0.takeBox() };
  });
  ok(r.same === r.all, `stesso risultato del vecchio modo in ${r.same} pagine su ${r.all} ${r.bad.join(',')}`);
  ok(r.kept > r.all / 2, `la gomma ha davvero cancellato qualcosa in ${r.kept} pagine`);
  ok(r.boxOk === r.all, 'la zona ridisegnata comprende tutto quello che è sparito');
  ok(r.untouched, 'se non tocca niente la pagina resta la stessa (nessun passo di Annulla in più)');
  ok(!errs.length, 'nessun errore ' + errs.join(' | '));
  await b.close();
})();
