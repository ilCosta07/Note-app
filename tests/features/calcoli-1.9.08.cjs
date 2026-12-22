// 1.9.08: dalle prove sul tablet del 21 dicembre. Un «+» scritto in fretta letto «t» non dà più «nessun risultato»,
// e una virgola lunga che scende sotto la riga conta come virgola (1,25 × 0,8 + 3 letto «125*0.8+3» scriveva 103).
// Servono: `npx vite --mode test --port 5199`. Avvio: node tests/features/calcoli-1.9.08.cjs
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(3000);
  const r = await p.evaluate(async () => {
    const m = await import('/src/textrec.ts');
    // Cifre alte 14, larghe 7, sulla riga y = 100; segni corti; la virgola dopo la cifra indicata.
    const pts = (a) => a.flatMap(([x, y]) => [x, y, 0.5]);
    const digit = (x) => ({ tool: 'pen', color: 'ink', size: 0.5, pressure: true, pts: pts([[x + 5, 86], [x + 6, 93], [x + 6, 100]]) });
    const comma = (x, len) => ({ tool: 'pen', color: 'ink', size: 0.5, pressure: true, pts: pts([[x + 1.5, 99], [x + 1, 99 + len / 2], [x, 99 + len]]) });
    // «:» con puntini grandi (mezza cifra), il basso che scende un poco sotto la riga: 144:12:3
    const dot = (x, y, d) => ({ tool: 'pen', color: 'ink', size: 0.5, pressure: true, pts: pts([[x, y], [x + d * 0.5, y + d], [x + d * 0.2, y + d]]) });
    const colon = (x, d) => [dot(x, 90 - d, d), dot(x, 102 - d, d)];
    const div = (d) => [digit(0), digit(9), digit(18), ...colon(27, d), digit(34), digit(43), ...colon(52, d), digit(59)];
    const row = (len) => [digit(0), comma(9, len), digit(13), digit(22), digit(31), digit(40), comma(49, len), digit(53)];
    return {
      piu: m.mathText('1/2t1/3='), piuFraz: m.mathText('(3/4)t(2/5)='), variabile: m.mathText('s=2t^2'), lettera: m.mathText('v t+s'),
      // con due virgole scritte, una lettura con una sola virgola non segue la forma
      duepunti: m.fitsShape('144:12:3', div(5.5), null, ''), duepuntiPiccoli: m.fitsShape('144:12:3', div(2.5), null, ''),
      corta: m.fitsShape('125*0.8', row(3), null, ''), lunga: m.fitsShape('125*0.8', row(6.5), null, ''), giusta: m.fitsShape('1.25*0.8', row(6.5), null, ''),
    };
  });
  ok(r.piu === '1/2+1/3', '«1/2t1/3» → «1/2+1/3»: ' + r.piu);
  ok(r.piuFraz === '(3/4)+(2/5)', '«(3/4)t(2/5)» → più: ' + r.piuFraz);
  ok(/t\^2/.test(r.variabile), 't come variabile resta t: ' + r.variabile);
  ok(/t/.test(r.lettera), 'con altre lettere la t resta: ' + r.lettera);
  ok(r.duepunti === true, '«:» con puntini grandi non è una virgola: 144:12:3 dà risultato (sul tablet era scartato)');
  ok(r.duepuntiPiccoli === true, '«:» con puntini piccoli: 144:12:3 dà risultato');
  ok(r.corta === false, 'virgole corte: lettura senza una virgola scartata');
  ok(r.lunga === false, 'virgole lunghe sotto la riga: lettura senza una virgola scartata (prima passava e scriveva 103)');
  ok(r.giusta === true, 'virgole lunghe: la lettura con entrambe le virgole va bene');
  await b.close();
})();
