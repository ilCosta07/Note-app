// Lo scarabocchio a zig-zag che cancella (gesto della penna, InkPage): deve funzionare sugli scarabocchi veri, piccoli
// e grandi, anche tremolanti, e non deve mai scattare su cifre e lettere scritte. Sul tablet (prove del 14 dicembre)
// un 8, un 6 o un 3 scritti tremolanti erano presi per uno scarabocchio e cancellavano il puntino o la barra di
// frazione sotto di loro. Servono: `npx vite --mode test --port 5199`. Avvio: node tests/features/scarabocchi.cjs
const { chromium } = require('playwright');
const { write, rng, G } = require('./handgen.cjs');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };

/** A zig-zag over a box: n strokes back and forth, a little shaky, every ~1 unit. */
function zigzag({ x, y, w, h, n, seed, shake = 0.3, slope = 0 }) {
  const r = rng(seed), pts = [];
  const v = [];
  for (let i = 0; i <= n; i++) v.push([x + (i % 2 ? w : 0) + (r() * 2 - 1) * w * 0.08, y + (i / n) * h + (i % 2 ? slope : 0) + (r() * 2 - 1) * h * 0.04]);
  for (let i = 0; i < v.length - 1; i++) {
    const [ax, ay] = v[i], [bx, by] = v[i + 1], k = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let j = 0; j < k; j++) { const t = j / k; pts.push(ax + (bx - ax) * t + (r() * 2 - 1) * shake, ay + (by - ay) * t + (r() * 2 - 1) * shake, 0.5); }
  }
  const l = v[v.length - 1]; pts.push(l[0], l[1], 0.5);
  return pts.map((q) => Math.round(q * 100) / 100);
}

(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(2500);
  await p.evaluate(async () => { window.__sh = await import('/src/shapes.ts'); });
  const isScr = (list) => p.evaluate((l) => l.map((pts) => window.__sh.isScribble({ tool: 'pen', color: '#000', size: 1.2, pts })), list);

  // Real scribbles: over a word (wide and flat), over a letter (small), tall, shaky, quick (few zigs).
  const veri = [], vName = [];
  for (const [w, h] of [[60, 14], [25, 12], [12, 10], [8, 8], [40, 30], [120, 20]]) for (const n of [5, 7, 10]) for (const seed of [1, 2, 3]) for (const shake of [0.2, 0.6]) {
    veri.push(zigzag({ x: 100, y: 200, w, h, n, seed: seed * 31 + n + w, shake: Math.min(shake, w * 0.05) })); // (the shake at most 1/20 of the width) vName.push(`${w}×${h} ${n} zig tremolio ${shake}`);
  }
  const rv = await isScr(veri);
  ok(rv.every(Boolean), `scarabocchi veri riconosciuti: ${rv.filter(Boolean).length}/${rv.length}${rv.every(Boolean) ? "" : " — mancati: " + vName.filter((_, i) => !rv[i]).join(", ")}`);

  // Writing: every letter, digit and sign of the test hand, small and large, tidy and untidy, shaky, fast, crooked.
  const chars = Object.keys(G).join('');
  let tot = 0; const bad = [];
  for (const xh of [6, 8, 10, 12, 14, 20]) for (const mess of [0.6, 1, 1.4]) for (const hand of [{}, { tremor: 1 }, { fast: 1 }, { crooked: 1, tremor: 0.4 }]) for (const sd of [1, 2]) {
    const st = write(chars, { x: 40, y: 300, xh, mess, seed: xh * 7 + mess * 10 + sd * 101 + Object.keys(hand).length, ...hand });
    const r = await isScr(st.map((s) => s.pts));
    tot += st.length;
    r.forEach((v, i) => { if (v) bad.push(`${st[i].ch} (x ${xh}, ${Object.keys(hand).join('+') || 'ordinata'})`); });
  }
  ok(!bad.length, `segni scritti che non sono scarabocchi: ${tot - bad.length}/${tot}${bad.length ? ' — presi per scarabocchi: ' + bad.slice(0, 30).join(', ') : ''}`);
  ok(!errs.length, 'nessun errore della pagina' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})();
