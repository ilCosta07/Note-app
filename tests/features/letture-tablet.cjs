// Letture vere del tablet (13 dicembre 2026, build 09a360f e 1088b91): ognuna deve dare il risultato giusto oppure
// nessun risultato, mai uno sbagliato. Servono: `npx vite --mode test --port 5199`. Avvio: node tests/features/letture-tablet.cjs
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };

// lettura del tablet → testo atteso dopo la correzione, oppure null = da scartare (nessun risultato)
const CASI = [
  ['1092/32,=', 'log_2(32)'],
  ['10910/0.0011=', 'log_10(0.001)'],
  ['10821041+108318111.5=', null],
  ['11441e0=', null],
  ['d/dx /1^3=', null],
  ['∫ x^2da=', '∫ x^2dx'],
  ['d/da x^2sin(x)', 'd/dx x^2sin(x)'],
  ["y'Ex^2+5x", "y'=x^2+5x"],
  ['lim x-0(2x+1)/(x+3)', null],
  ['2.3+(4-1)+1111=', null],
  // calcoli3, build 1088b91
  // (scritto |3/4|+|2/5|: dal 1.9.08 la «t» tra due numeri è il più, e il risultato è quello giusto)
  ['(3/4)t(2/5)=', '(3/4)+(2/5)'],
  ['log_10(1000) +11 111=', null],
  // disordinati, build 1088b91
  ['sqrt(16)+3^2r', null],
  // universita, build 66abce4
  ['2^(x^2)+3x-2=0', null],
  ["y'=x2x5x", null],
  ['(d/(ax))ln(x^2+1)', 'd/dx ln(x^2+1)'],
  ['e^(x^2)', 'e^(x^2)'],
];

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(2500);
  const out = await p.evaluate(async (casi) => {
    const tr = await import('/src/textrec.ts');
    return casi.map(([raw]) => { const t = tr.mathText(raw); return { raw, t, ok: tr.validMath(t) && tr.handPlausible(t) }; });
  }, CASI);
  out.forEach((r, i) => {
    const want = CASI[i][1];
    if (want === null) ok(!r.ok, `scartata: «${r.raw}» (letto «${r.t}»)`);
    else ok(r.ok && r.t === want, `«${r.raw}» → «${r.t}» (atteso «${want}»)`);
  });
  // Il calcolo esatto: 0.001 è un decimale, non mille con il punto delle migliaia.
  const ec = await p.evaluate(async () => {
    const m = await import('/src/exactcalc.ts');
    const v = (s) => { const r = m.exactCalc(s); return r ? `${r.value.n}/${r.value.d}` : 'null'; };
    return { a: v('log_10(0.001)'), b: v('log_2(32)'), c: v('0.001*1000'), d: v('1.000+1') };
  });
  ok(ec.a === '-3/1', `log10(0,001) = −3 (${ec.a})`);
  ok(ec.b === '5/1', `log2(32) = 5 (${ec.b})`);
  ok(ec.c === '1/1', `0,001 · 1000 = 1 (${ec.c})`);
  ok(ec.d === '1001/1', `1.000 + 1 = 1001 con il punto delle migliaia (${ec.d})`);
  // Letture piatte di calcoli3 (13 dic): quello che i tratti mostrano (frazioni, esponenti, virgole) deve esserci.
  const { write } = require('./handgen.cjs');
  const FORME = [
    ['0,5^{2}+0,75=', '0.5+0.75', false], ['0,5^{2}+0,75=', '0.5^2+0.75', true],
    ['1,25×0,8+3=', '125*98+3', false], ['1,25×0,8+3=', '1.25*0.8+3', true],
    ['[[3//4]]·[[8//9]]=', '(3/4)*8', false], ['[[3//4]]·[[8//9]]=', '(3/4)*(8/9)', true],
    ['2^{5}-3^{3}=', '2^5-335', false], ['2^{5}-3^{3}=', '2^5-3^3', true],
  ];
  const p2 = await b.newPage();
  await p2.addInitScript(() => { window.__hwMock = async (n, line) => line.map((s) => s.ch).join(''); });
  await p2.goto('http://localhost:5199/'); await p2.waitForTimeout(2000);
  for (const seed of [3, 7, 11]) for (const [txt, t, want] of FORME) {
    const st = write(txt, { x: 60, y: 200, xh: 12, mess: 1.15, seed, tremor: 1, slant: 0.2 }).map((s) => ({ tool: 'pen', size: 1.2, pts: s.pts, ch: s.ch }));
    const got = await p2.evaluate(async ([st, t]) => { const tr = await import('/src/textrec.ts'); const row = tr.mathRows(tr.level(st))[0]; const lay = tr.mathLayout(row); return tr.fitsShape(t, row, lay, lay ? await tr.composeLayout(lay, 'it') : ''); }, [st, t]);
    ok(got === want, `${txt} letto «${t}»: ${want ? 'accettato' : 'scartato'} (seme ${seed})`);
  }
  await b.close();
})();
