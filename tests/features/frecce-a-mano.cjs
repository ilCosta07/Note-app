// Frecce disegnate a mano (punto 10): in un tratto solo, linea + punta a V, linea + due stanghette, con la linea
// dritta o curva, piccole e grandi, con la punta storta, staccata o che sborda. Ogni freccia passa per lo stesso
// controllo che fa la pagina quando si alza la penna (handArrow in shapes.ts) e alla fine deve esserci una freccia
// precisa con la punta nel punto giusto. Poi segni che NON sono frecce (v, <, segno di spunta, lettere vicino a una
// riga), che devono restare come sono.
// Servono: `npx vite --mode test --port 5199`. Avvio: node tests/features/frecce-a-mano.cjs [--vedi]
const { chromium } = require('playwright');
const { rng } = require('./handgen.cjs');

const VEDI = process.argv.includes('--vedi');
/** Points along a polyline, every ~2 units, with a little tremor. */
function trace(v, r, noise) {
  const out = [];
  for (let i = 0; i < v.length - 1; i++) {
    const [ax, ay] = v[i], [bx, by] = v[i + 1];
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let k = 0; k < n; k++) { const t = k / n; out.push(ax + (bx - ax) * t + (r() * 2 - 1) * noise, ay + (by - ay) * t + (r() * 2 - 1) * noise, 0.5); }
  }
  const l = v[v.length - 1]; out.push(l[0], l[1], 0.5);
  return out.map((x) => Math.round(x * 100) / 100);
}
/** One arrow: style, length L, direction ang, curved shaft (bend: sideways bulge as a fraction of L). */
function arrow(style, { x = 300, y = 300, L = 80, ang = 0, bend = 0, mess = 1, seed = 1 }) {
  const r = rng(seed), J = (k) => (r() * 2 - 1) * k * mess;
  const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  const tail = [x, y], tip = [x + ux * L, y + uy * L];
  // The shaft: straight or an arc, with a slight wobble.
  const shaft = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12, b = Math.sin(Math.PI * t) * bend * L + J(0.01) * L; shaft.push([x + ux * L * t + nx * b, y + uy * L * t + ny * b]); }
  // Direction at the tip (the end of the arc).
  const pe = shaft[shaft.length - 2], dx = tip[0] - pe[0], dy = tip[1] - pe[1], dl = Math.hypot(dx, dy), ex = dx / dl, ey = dy / dl;
  const H = Math.max(5, L * (0.18 + J(0.08))), a1 = 0.5 + J(0.2), a2 = 0.5 + J(0.2);
  const k1 = H * (1 + J(0.25)), k2 = H * (1 + J(0.25));
  const rot = (a, s) => [Math.cos(a) * -ex - Math.sin(a) * s * -ey, Math.sin(a) * s * -ex + Math.cos(a) * -ey];
  // The two barbs go back from the tip, one on each side.
  const d1 = (() => { const c = Math.cos(a1), s = Math.sin(a1); return [-ex * c - (-ey) * s, -ex * s + -ey * c]; })();
  const d2 = (() => { const c = Math.cos(-a2), s = Math.sin(-a2); return [-ex * c - (-ey) * s, -ex * s + -ey * c]; })();
  void rot;
  // The head is drawn a little off the end of the line (not touching, or crossing it).
  const off = [ex * J(0.05) * L + ex * J(1.5), ey * J(0.05) * L + ey * J(1.5)];
  const T = [tip[0] + off[0], tip[1] + off[1]];
  const b1 = [T[0] + d1[0] * k1, T[1] + d1[1] * k1], b2 = [T[0] + d2[0] * k2, T[1] + d2[1] * k2];
  const noise = 0.25 * mess + L * 0.002;
  const S = (v) => trace(v, r, noise);
  switch (style) {
    case 'uno': return [S([...shaft, b1, T, b2])];
    case 'uno-ritorno': return [S([...shaft, b1, T, b2, T])];
    case 'linea+V': return [S(shaft), S([b1, T, b2])];
    case 'linea+V-rovescia': return [S(shaft), S([b2, T, b1])];
    case 'mezza+stanghetta': return [S([...shaft, b1]), S([T, b2])];
    case 'linea+2stanghette': return [S(shaft), S([T, b1]), S([b2, T])];
  }
  throw new Error(style);
}
const STILI = ['uno', 'uno-ritorno', 'linea+V', 'linea+V-rovescia', 'mezza+stanghetta', 'linea+2stanghette'];

(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(2500);
  await p.evaluate(async () => {
    const sh = await import('/src/shapes.ts');
    // What the page does when the pen is lifted (InkPage, "Frecce disegnate a mano" on).
    window.__pipe = (list) => {
      let page = [];
      for (const pts of list) {
        const s = { tool: 'pen', color: '#000', size: 1.5, pts };
        const r = sh.handArrow ? sh.handArrow(s, page) : (() => { const h = sh.arrowHead(s, page); return h ? { remove: [h.line], add: h.arrow } : null; })();
        if (r) { const gone = new Set(r.remove); page = [...page.filter((x) => !gone.has(x)), r.add]; } else page.push(s);
      }
      return page.map((s) => (s.shape ? { kind: s.shape.kind, arrow: s.shape.arrow ?? 0, v: s.shape.v } : { kind: 'ink' }));
    };
  });
  let tot = 0, good = 0;
  const byStyle = {}, bySize = {}, byBend = {};
  for (const st of STILI) for (const L of [22, 40, 80, 200]) for (const bend of [0, 0.15]) for (const mess of [0.6, 1.2]) for (const k of [0, 1, 2]) {
    const ang = [0, 2.3, -1.2, 0.6, 3.6, 1.57][(k + L) % 6] + (k * 0.37);
    const seed = L * 31 + k * 7 + Math.round(bend * 100) + Math.round(mess * 10) + st.length;
    const strokes = arrow(st, { L, ang, bend, mess, seed });
    const out = await p.evaluate((s) => window.__pipe(s), strokes);
    const tip = [300 + Math.cos(ang) * L, 300 + Math.sin(ang) * L];
    const arr = out.filter((o) => o.arrow);
    const ok = out.length === 1 && arr.length === 1 && Math.hypot(arr[0].v[arr[0].v.length - 1][0] - tip[0], arr[0].v[arr[0].v.length - 1][1] - tip[1]) < Math.max(6, L * 0.2)
      && Math.hypot(arr[0].v[0][0] - 300, arr[0].v[0][1] - 300) < Math.max(6, L * 0.2);
    tot++; if (ok) good++;
    for (const [m, key] of [[byStyle, st], [bySize, 'lunga ' + L], [byBend, bend ? 'curva' : 'dritta']]) { m[key] = m[key] ?? [0, 0]; m[key][1]++; if (ok) m[key][0]++; }
    if (!ok && VEDI) console.log(`  no: ${st} L ${L} curva ${bend} disordine ${mess} angolo ${ang.toFixed(2)} → ${JSON.stringify(out.map((o) => o.kind + (o.arrow ? '→' : '')))}`);
  }
  for (const [k, [g, n]] of [...Object.entries(byStyle), ...Object.entries(bySize), ...Object.entries(byBend)]) console.log(`${g === n ? 'OK  ' : 'FAIL'} ${k}: ${g}/${n}`);
  console.log(`Frecce riconosciute: ${good}/${tot} (${Math.round((good / tot) * 100)}%)`);

  // Not arrows: they must stay ink.
  const r = rng(9);
  const T = (v) => trace(v, r, 0.3);
  const NON = {
    'v dopo una riga': [T([[100, 300], [200, 300]]), T([[215, 290], [222, 304], [229, 290]])],
    'segno di spunta': [T([[300, 300], [306, 308], [322, 288]])],
    'x < 3 scritto': [T([[100, 300], [110, 312]]), T([[110, 300], [100, 312]]), T([[132, 298], [120, 306], [132, 314]]), T([[145, 298], [155, 300], [148, 306], [156, 310], [145, 315]])],
    'k in un tratto': [T([[100, 280], [100, 320], [100, 305], [115, 290], [104, 302], [116, 320]])],
    'sottolineatura e lettera': [T([[100, 320], [180, 321]]), T([[184, 300], [190, 316], [196, 300]])],
    'zigzag': [T([[100, 300], [120, 280], [140, 300], [160, 280], [180, 300]])],
    'L': [T([[100, 260], [100, 320], [140, 320]])],
    '4': [T([[130, 260], [100, 300], [140, 300]]), T([[125, 280], [125, 320]])],
  };
  let fp = 0;
  for (const [name, list] of Object.entries(NON)) {
    const out = await p.evaluate((s) => window.__pipe(s), list);
    const bad = out.some((o) => o.arrow);
    if (bad) fp++;
    console.log(`${bad ? 'FAIL' : 'OK  '} non è una freccia: ${name}`);
  }
  // Every letter, digit and sign of the test handwriting, small and large, untidy: none may become an arrow.
  const { write } = require('./handgen.cjs');
  const chars = Object.keys(require('./handgen.cjs').G).filter((c) => c !== '→');
  let lettere = 0, frecce = [];
  // (Also written fast, as on the tablet: a 9 whose tail hooks back was taken for an arrow drawn from the tail, 14 Dec.)
  for (const xh of [7, 12, 14, 20]) for (const mess of [0.6, 1.4]) for (const fast of [0, 1]) for (const sd of fast ? [0, 1, 2, 3] : [0]) {
    const st = write(chars.join(''), { x: 40, y: 300, xh, mess, seed: xh + mess * 10 + sd * 101, ...(fast ? { fast: 1 } : {}) });
    // Each sign written alone after the one before it (the page sees the strokes one by one).
    const out = await p.evaluate((list) => { const res = []; let page = []; for (const s of list) { const r = window.__pipe([...page.map((x) => x.pts), s.pts]); if (r.some((o) => o.arrow)) res.push(s.ch); page = [...page, s].slice(-3); } return res; }, st.map((s) => ({ pts: s.pts, ch: s.ch })));
    lettere += st.length; frecce.push(...out.map((c) => `${c} (x ${xh})`));
  }
  console.log(`${frecce.length ? 'FAIL' : 'OK  '} lettere e segni scritti che restano scrittura: ${lettere - frecce.length}/${lettere}${frecce.length ? ' — diventati frecce: ' + frecce.join(', ') : ''}`);
  // Whole formulas written by hand, as on the tablet: brackets, 5, log(...) must never turn into arrows.
  const FORM = ['(3+4)', '5', '5+5=', 'log(100)', '(5+2)·3', 'f(x)=5x', '(x-5)^{2}', 'ln(5)-(2)', '[[5//(3)]]', '55(5)'];
  let fFrecce = [], fTot = 0;
  for (const f of FORM) for (const xh of [6, 9, 14, 22]) for (const mess of [0.6, 1, 1.4]) for (const seed of [1, 2]) {
    const st = write(f, { x: 40, y: 300, xh, mess, seed: seed * 97 + xh + mess * 10 + f.length });
    const out = await p.evaluate((list) => window.__pipe(list), st.map((s) => s.pts));
    fTot++; if (out.some((o) => o.arrow)) fFrecce.push(`${f} (x ${xh}, disordine ${mess})`);
  }
  // Derivatives, integrals and words of analysis in the hands of the calculation tests (shaky, fast, crooked): the stem
  // of an f with its bar and the prime, the strokes of a y, ∫ with its bound were taken for a line and its head (14 Dec).
  const ANALISI = ["f'(x)=", "f''(x)=", "f(x)=x^{3}+2x", "y'=2x+5", 'Taylor sin(x)', 'MacLaurin e^{x}', '∫_{0}^{1}x^{2}dx=', '∫(2x+1)dx', 'lim x→0 sin(x)/x', 'primitiva di 3x^{2}'];
  for (const f of ANALISI) for (const xh of [6, 8, 10, 12]) for (const mess of [1, 1.3]) for (const hand of [{ tremor: 1 }, { fast: 1 }, { crooked: 1, tremor: 0.4 }]) for (const seed of [1, 2, 3]) {
    const st = write(f, { x: 40, y: 300, xh, mess, seed: seed * 53 + xh * 3 + mess * 10 + f.length, ...hand });
    const out = await p.evaluate((list) => window.__pipe(list), st.map((s) => s.pts));
    // (lim x→0: the arrow written in the limit may become a neat arrow, the rest must not.)
    const n = out.filter((o) => o.arrow).length;
    fTot++; if (n > (f.includes('→') ? 1 : 0)) fFrecce.push(`${f} (x ${xh}, disordine ${mess}, ${Object.keys(hand).join('+')})`);
  }
  console.log(`${fFrecce.length ? 'FAIL' : 'OK  '} formule a mano senza frecce: ${fTot - fFrecce.length}/${fTot}${fFrecce.length ? ' — ' + fFrecce.slice(0, 12).join(', ') : ''}`);
  fp += fFrecce.length;
  fp += frecce.length;
  if (errs.length) console.log('Errori della pagina:', errs.slice(0, 5));
  if (good < tot * 0.9 || fp) process.exitCode = 1;
  await b.close();
})();
