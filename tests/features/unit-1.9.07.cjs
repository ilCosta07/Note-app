// 1.9.07: prove delle funzioni (moduli nel browser). Servono: `npx vite --port 5199`. Avvio: node tests/features/unit-1.9.07.cjs
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { for (const [k, v] of Object.entries({ newsOn: '0', newsSeen: '1.9.06', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v); });
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(4000);
  const r = await p.evaluate(async () => {
    const { plainMath } = await import('/src/plainmath.ts');
    const { parseItems } = await import('/src/aigen.ts');
    const { colorName } = await import('/src/components/colors.ts');
    const { hasSpeech } = await import('/src/livestt.ts');
    const { cleanText } = await import('/src/transcribe.ts');
    const { findSettings } = await import('/src/components/SettingsView.tsx');
    const rate = 16000, quiet = new Float32Array(rate * 4).map(() => (Math.random() - 0.5) * 0.04);
    const voice = quiet.map((v, i) => v + (Math.floor(i / 3200) % 2 ? Math.sin(i / 8) * 0.3 : 0));
    const tf = parseItems('[{"tipo":"tf","d":"Vero o falso? Vero o Falso: una funzione derivabile è continua","r":"Vero: la derivabilità implica la continuità","vero":false},{"tipo":"tf","d":"x","r":"false","vero":"false"}]', 0);
    return {
      lim: plainMath('$\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1$'), sq: plainMath('La funzione $x^2$ è pari'), money: plainMath('Costa 5$ e 3$'),
      int: plainMath('$$\\int_0^1 x^2 \\, dx = \\frac{1}{3}$$'), tf: tf.map((x) => [x.q, x.a, x.correct]),
      colors: [colorName('#e53935'), colorName('#1e88e5'), colorName('#fff59d'), colorName('ink')],
      quiet: hasSpeech(quiet), voice: hasSpeech(voice),
      inv: [cleanText('Il video è stato scoperto per la sua vita.'), cleanText('Alla prossima!'), cleanText('La derivata di x al quadrato è 2x')],
      ia: findSettings('IA').map((x) => x.label), pp: findSettings('portapenne').length, ce: findSettings('cestino').length, tema: findSettings('tema').map((x) => x.label),
    };
  });
  ok(r.lim === 'lim(x→0) (sin x)/x = 1', 'limite notevole senza LaTeX: ' + r.lim);
  ok(r.sq === 'La funzione x² è pari', 'x² in chiaro: ' + r.sq);
  ok(r.money === 'Costa 5$ e 3$', 'i prezzi restano');
  ok(r.int === '∫₀¹ x² dx = 1/3', 'integrale in chiaro: ' + r.int);
  ok(r.tf[0][0] === 'una funzione derivabile è continua', 'niente «Vero o falso?» ripetuto: ' + r.tf[0][0]);
  ok(r.tf[0][1].startsWith('Vero') && r.tf[0][2] === 0, 'la spiegazione che dice «Vero» vince: ' + r.tf[0][1]);
  ok(r.tf[1][1] === 'Falso', 'niente «false» in inglese: ' + r.tf[1][1]);
  ok(r.colors.join('|') === 'Rosso|Blu|Giallo chiaro|Automatico (nero o bianco)', 'nomi dei colori: ' + r.colors.join(', '));
  ok(!r.quiet, 'rumore costante di una stanza silenziosa: niente da trascrivere');
  ok(r.voice, 'voce più forte del rumore: si trascrive');
  ok(r.inv[0] === null && r.inv[1] === null && r.inv[2] !== null, 'frasi inventate sul silenzio tolte, frase vera resta');
  ok(/intelligenza/i.test(r.ia[0] || '') && !r.ia.some((x) => /inclinazione|Alfabeti/.test(x)), '«IA» nelle impostazioni: ' + r.ia.slice(0, 3).join(', '));
  ok(r.pp > 0 && r.ce > 0, '«portapenne» e «cestino» trovati');
  ok(!r.tema.some((x) => /calcoli/.test(x)), '«tema»: ' + r.tema.join(', '));
  ok(!errs.length, 'nessun errore: ' + errs.join(' | '));
  await b.close();
})();
