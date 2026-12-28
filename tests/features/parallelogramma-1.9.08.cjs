// 1.9.08: parallelogramma e rombo tra i «Tipo di figura», figure esatte che non escono più inclinate.
// Servono: `npx vite --mode test --port 5199`. Avvio: node tests/features/parallelogramma-1.9.08.cjs
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.07', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v); });
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(3000);
  const r = await p.evaluate(async () => {
    const g = await import('/src/geometry.ts');
    const deg = (a) => (a * 180) / Math.PI;
    const sideAngles = (sh) => sh.v.slice(0, -1).map((q, i) => { const n = sh.v[i + 1]; return deg(Math.atan2(n[1] - q[1], n[0] - q[0])); });
    const minOff = (sh) => Math.min(...sideAngles(sh).map((a) => Math.abs(deg(g.offHorizon((a * Math.PI) / 180)))));
    const isPara = (v) => Math.hypot(v[0][0] + v[2][0] - v[1][0] - v[3][0], v[0][1] + v[2][1] - v[1][1] - v[3][1]) < 1e-6;
    const L = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const poly = (c) => ({ kind: 'polygon', v: [...c, c[0]] });
    const out = {};
    // Un quadrilatero storto qualunque -> parallelogramma esatto, poi una maniglia trascinata lo lascia parallelogramma.
    const q = poly([[100, 100], [310, 112], [345, 260], [95, 240]]);
    const pa = g.lockShape(q, 'para');
    out.para = isPara(pa.v.slice(0, 4)) && pa.lock === 'para';
    const pd = g.dragLocked(pa, 2, [400, 300]);
    out.paraDrag = isPara(pd.v.slice(0, 4)) && pd.v[2][0] === 400 && L(pd.v[0], pd.v[3]) > 0;
    out.paraKeep = JSON.stringify([pd.v[0], pd.v[1]]) === JSON.stringify([pa.v[0], pa.v[1]]);
    // Rombo: lati uguali anche dopo il trascinamento
    const rh = g.lockShape(q, 'rhombus');
    const sides = (v) => [0, 1, 2, 3].map((i) => L(v[i], v[i + 1]));
    const eq = (v) => { const s = sides(v); return Math.max(...s) - Math.min(...s) < 1e-6; };
    out.rh = eq(rh.v); const rd = g.dragLocked(rh, 0, [60, 80]); out.rhDrag = eq(rd.v);
    // Rettangolo da un quadrilatero disegnato appena storto (primo lato inclinato di 6°): esce dritto, non inclinato.
    const t = (6 * Math.PI) / 180, wob = poly([[100, 100], [100 + 200 * Math.cos(t), 100 + 200 * Math.sin(t)], [302, 248], [98, 252]]);
    const re = g.lockShape(wob, 'rect'); out.rectOff = minOff(re);
    const reFree = g.lockShape(wob, 'rect', false); out.rectFreeOff = minOff(reFree);
    const sq = g.lockShape(wob, 'square'); out.sqOff = minOff(sq);
    // Un rettangolo girato apposta di 30° resta girato di 30°.
    const a30 = Math.PI / 6, R = (x, y) => [200 + x * Math.cos(a30) - y * Math.sin(a30), 200 + x * Math.sin(a30) + y * Math.cos(a30)];
    const tilted = poly([R(-100, -50), R(100, -52), R(98, 50), R(-101, 49)]);
    out.rect30 = Math.abs(sideAngles(g.lockShape(tilted, 'rect'))[0] - 30);
    out.reg30 = sideAngles(g.regularize(tilted)).map((a) => ((a % 90) + 90) % 90).map((a) => Math.min(Math.abs(a - 30), Math.abs(a - 120)));
    // Regolare: quadrato a mano con il primo spigolo fuori posto -> quadrato dritto (prima veniva girato).
    const hs = poly([[100, 104], [300, 98], [304, 300], [96, 296]]);
    const rg = g.regularize(hs); out.regOff = minOff(rg); out.regN = rg.v.length - 1;
    // Triangolo con la base quasi orizzontale: equilatero con la base dritta, in basso.
    const tr = poly([[100, 300], [210, 110], [305, 293]]);
    const eqT = g.lockShape(tr, 'equi'); out.equiOff = minOff(eqT);
    const ys = eqT.v.slice(0, 3).map((p) => p[1]).sort((a, b) => a - b); out.equiBase = Math.abs(ys[1] - ys[2]) < 0.5 && ys[0] < ys[1];
    out.isoOff = minOff(g.lockShape(tr, 'iso'));
    // + e − dei lati: poggiano su un lato piatto in basso.
    const pent = g.regularize(hs, 5); const py = pent.v.slice(0, 5).map((p) => p[1]).sort((a, b) => b - a);
    out.pentFlat = Math.abs(py[0] - py[1]) < 0.5;
    const hex = g.regularize(hs, 6); out.hexOff = minOff(hex);
    const tri = g.regularize(hs, 3); const ty = tri.v.slice(0, 3).map((p) => p[1]).sort((a, b) => b - a); out.triFlat = Math.abs(ty[0] - ty[1]) < 0.5;
    // Parallelogramma disegnato a mano: riconosciuto e reso esatto.
    const P = [[150, 100], [400, 100], [350, 250], [100, 250], [150, 100]]; const raw = [];
    for (let i = 0; i < 4; i++) for (let k = 0; k < 25; k++) { const f = k / 25, w = Math.sin(k) * 1.5; raw.push(P[i][0] + (P[i + 1][0] - P[i][0]) * f + w, P[i][1] + (P[i + 1][1] - P[i][1]) * f + (k % 3 === 0 ? 1.2 : -0.8), 0.5); }
    raw.push(152, 101, 0.5);
    const rec = g.recognize(raw); out.recKind = rec?.kind; out.recN = rec ? rec.v.length - 1 : 0; out.recPara = rec && rec.v.length === 5 ? isPara(rec.v.slice(0, 4)) : false;
    // Libero torna com'era il blocco (la figura resta, si tolgono i vincoli).
    out.free = g.lockShape(pa, undefined).lock === undefined;
    return out;
  });
  ok(r.para, 'Parallelogramma: un quadrilatero storto diventa un parallelogramma esatto');
  ok(r.paraDrag && r.paraKeep, 'trascinando uno spigolo resta un parallelogramma (il lato opposto non si muove)');
  ok(r.rh && r.rhDrag, 'Rombo: quattro lati uguali, anche trascinando uno spigolo');
  ok(r.rectOff < 0.01, 'Rettangolo da un disegno storto di 6°: esce dritto (' + r.rectOff.toFixed(3) + '°)');
  ok(r.rectFreeOff > 1, 'con «Orizzonte» spento segue il disegno (' + r.rectFreeOff.toFixed(2) + '°)');
  ok(r.sqOff < 0.01, 'Quadrato dritto (' + r.sqOff.toFixed(3) + '°)');
  ok(r.rect30 < 1.5, 'un rettangolo girato apposta di 30° resta girato (' + r.rect30.toFixed(2) + '°)');
  ok(Math.max(...r.reg30) < 2, 'Regolare su un rettangolo girato di 30°: il quadrato resta girato come lui (' + r.reg30.map((x) => x.toFixed(1)).join(', ') + ')');
  ok(r.regOff < 0.01 && r.regN === 4, 'Regolare su un quadrato a mano: quadrato dritto, non a rombo (' + r.regOff.toFixed(3) + '°)');
  ok(r.equiOff < 0.01 && r.equiBase, 'Equilatero: base dritta e in basso');
  ok(r.isoOff < 0.01, 'Isoscele: base dritta');
  ok(r.pentFlat && r.triFlat && r.hexOff < 0.01, '− e + dei lati: la figura poggia su un lato piatto');
  ok(r.recKind === 'polygon' && r.recN === 4 && r.recPara, 'parallelogramma a mano riconosciuto ed esatto (' + r.recKind + ', ' + r.recN + ' spigoli)');
  ok(r.free, 'Libero toglie il vincolo');
  ok(!errs.length, 'nessun errore nella pagina ' + errs.join(' | '));
  await b.close();
})();
