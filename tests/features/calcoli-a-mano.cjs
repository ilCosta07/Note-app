// Calcoli scritti a mano piccoli e disordinati (punti 2 e 16): integrali, primitive, derivate con l'apice,
// Taylor e MacLaurin, frazioni, potenze. Ogni esercizio è scritto in molte varianti (3 grandezze × 3 livelli di
// disordine × 2 mani), letto con un riconoscitore finto che sbaglia come quello vero (∫ letto S, f o J; l'apice
// letto 1 o /; il punto del per letto come punto…) e risolto come fa l'app; il risultato si confronta con l'atteso.
// Servono: `npx vite --mode test --port 5199` (e `node scripts/copy-cas.mjs` per il motore matematico).
// Avvio: node tests/features/calcoli-a-mano.cjs [--solo testo] [--vedi]
const { chromium } = require('playwright');
const { write } = require('./handgen.cjs');

const CASI = [
  // Aritmetica, scritta piccola e storta
  { r: ['7·8='], want: '56' }, { r: ['56:7='], want: '8' }, { r: ['[[3//4]]+[[1//6]]='], want: '11/12' },
  { r: ['2^{10}-24='], want: '1000' }, { r: ['(3+4)·2^{3}='], want: '56' }, { r: ['1,5×4='], want: '6' },
  { r: ['√16+3^{2}='], want: '13' }, { r: ['[[12//18]]='], want: '2/3' }, { r: ['(2-5)^{2}='], want: '9' },
  { r: ['[[2//3]]·[[9//4]]='], want: '3/2', alt: ['3/2 = 1,5'] },
  // Il + attaccato alla linea di frazione (sul tablet veniva letto «t»)
  { r: ['[[1//2]]+3='], want: '7/2', alt: ['7/2 = 3,5'] }, { r: ['2+[[1//3]]='], want: '7/3', alt: ['7/3 = 2,333…', '7/3 = 2,33'] },
  { r: ['[[5//6]]+[[1//3]]+1='], want: '13/6', alt: ['13/6 = 2,1666…', '13/6 = 2,17'] }, { r: ['[[2//5]]+[[1//5]]='], want: '3/5', alt: ['3/5 = 0,6'] },
  // Parentesi quadre e graffe
  { r: ['[2+(3-1)]·4='], want: '16' }, { r: ['{[2+3]·2}-1='], want: '9' },
  { r: ['2·{3+[4-(1+1)]}='], want: '10' }, { r: ['[[1//2]]·[3-(1+1)]='], want: '1/2', alt: ['1/2 = 0,5'] },
  { r: ['[(2+1)^{2}-1]:4='], want: '2' },
  // Integrali e primitive
  { r: ['∫x^{2}dx'], want: 'x³/3+C' }, { r: ['∫x^{2}dx='], want: 'x³/3+C' },
  { r: ['∫_{0}^{1}x^{2}dx='], want: '1/3' }, { r: ['∫_{1}^{2}3x^{2}dx='], want: '7' },
  { r: ['∫(2x+1)dx='], want: 'x²+x+C' }, { r: ['∫sin(x)dx='], want: '−cos(x)+C' },
  { r: ['∫_{0}^{2}(x+1)dx='], want: '4' }, { r: ['∫e^{x}dx='], want: 'eˣ+C', alt: ['e^x+C'] },
  { r: ['∫[[1//x]]dx='], want: 'ln|x|+C', alt: ['ln(|x|)+C'] },
  { r: ['f(x)=2x', 'F(x)='], want: 'x²+C' },
  { r: ['primitiva di 3x^{2}'], want: 'x³+C' },
  // Derivate con l'apice
  { r: ['f(x)=x^{3}+2x', "f'(x)="], want: '3x²+2' }, { r: ["(x^{3}-x)'="], want: '3x²−1' },
  { r: ['y=x^{2}+5x', "y'="], want: '2x+5' }, { r: ['f(x)=x^{4}', "f''(x)="], want: '12x²' },
  { r: ['[[d//dx]]x^{3}='], want: '3x²' },
  // f′(x) seguito dalla funzione, su una riga sola
  { r: ["f'(x) x^{3}+2x"], want: '3x²+2' }, { r: ["f'(x)=x^{2}sin(x)"], want: 'x²cos(x)+2xsin(x)', alt: ['2xsin(x)+x²cos(x)', 'x(xcos(x)+2sin(x))'] },
  { r: ["f''(x) x^{4}"], want: '12x²' }, { r: ["y'=x^{2}+5x"], want: '2x+5' },
  // Limiti
  { r: ['lim x→0 sin(x)/x'], want: '1' }, { r: ['lim x→0 (1-cos(x))/x^{2}'], want: '1/2' },
  { r: ['lim x→0 (e^{x}-1)/x'], want: '1' }, { r: ['lim x→∞ (2x+1)/(x+3)'], want: '2' },
  { r: ['lim x→2 (x^{2}-4)/(x-2)'], want: '4' },
  // Taylor e MacLaurin
  { r: ['MacLaurin e^{x}'], want: '1+x+x²/2+x³/6+x⁴/24+o(x⁴)' },
  { r: ['Taylor sin(x)'], want: 'x−x³/6+o(x⁴)', alt: ['x−x³/6+o(x⁴)'] },
  { r: ['MacLaurin cos(x) ordine 2'], want: '1−x²/2+o(x²)' },
  { r: ['Taylor e^{x} in x=1 ordine 2'], want: 'e+e(x−1)+e(x−1)²/2+o((x−1)²)', alt: ['e+e(x−1)+(e(x−1)²)/2+o((x−1)²)'] },
];

const norm = (s) => (s ?? '').replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/[·⋅]/g, '*');
const args = process.argv.slice(2);
const VECCHIE = args.includes('--vecchie');
// --mia: «Impara la mia scrittura» accesa, con 5 campioni di ogni segno scritti dalla stessa mano (altri semi).
// Ogni mano è una persona: pende sempre allo stesso modo (anche con --scrittore, senza i campioni).
// --perfetto: il lettore legge sempre giusto ogni segno (restano solo gli errori di disposizione: righe, frazioni, esponenti).
const PERFETTO = args.includes('--perfetto');
// Disordine tarato sulla scrittura vera di Ia a lezione (8 dicembre, foto della nota): stampatello pulito, riga che
// scende, esponenti netti. Le prove sono «un po' peggio» di quella: 1 / 1,15 / 1,3. Con --duro i livelli di prima (1 / 1,6 / 2).
const DURO = args.includes('--duro');
const MIA = args.includes('--mia'), SCRITTORE = !args.includes('--casuale');
const SLANT = { 1: 0.2, 2: 0.05, 3: 0.3 };
const HANDS = { 1: { tremor: 1 }, 2: { fast: 1 }, 3: { crooked: 1, tremor: 0.4 } };
const solo = args.includes('--solo') ? args[args.indexOf('--solo') + 1] : null;

const CAMPIONI = {};
if (MIA) {
  const flat = (st) => { const o = []; for (let i = 0; i < st.pts.length; i += 3) o.push(st.pts[i], st.pts[i + 1]); return o; };
  const SEGNI = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '-', '×', ':', '/', '=', '(', ')', '[', ']', '{', '}', 'x', 'y', 'd', 'f', 'e', ',', '√', '∫'];
  for (const h of [1, 2, 3]) CAMPIONI[h] = JSON.stringify(SEGNI.flatMap((ch) => Array.from({ length: 5 }, (_, k) => ({ ch, s: write(ch === '/' ? '-' : ch, { x: 0, y: 0, xh: 9, mess: 1.6, seed: 50000 + h * 977 + k * 31 + ch.charCodeAt(0), ...HANDS[h], slant: SLANT[h] }).map(flat) }))));
}
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    for (const [k, v] of Object.entries({ newsSeen: '1.9.03', tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it' })) localStorage.setItem(k, v);
    // Il riconoscitore finto: legge i segni dei tratti da sinistra a destra e sbaglia come quello vero.
    let seed = 1;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const pick = (opts) => { let x = r(); for (const [v, w] of opts) { if ((x -= w) < 0) return v; } return opts[0][0]; };
    window.__mockSeed = (s) => { seed = s; };
    window.__vero = !location.search.includes('vecchie');
    window.__hwMock = (n, strokes) => {
      if (!strokes) return '';
      const gs = new Map();
      for (const s of strokes) {
        const xs = s.pts.filter((_, i) => i % 3 === 0), ys = s.pts.filter((_, i) => i % 3 === 1);
        const g = gs.get(s.g) ?? { x: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, ch: s.ch, bar: s.bar };
        g.x = Math.min(g.x, ...xs); g.x1 = Math.max(g.x1, ...xs); g.y0 = Math.min(g.y0, ...ys); g.y1 = Math.max(g.y1, ...ys); gs.set(s.g, g);
      }
      const chars = [...gs.values()].sort((a, b) => a.x - b.x);
      // A "+" over the end of a fraction bar read in the same piece: the reader sees a "t" (bar and upright together).
      const mh0 = Math.max(...chars.filter((c) => !c.bar).map((c) => c.y1 - c.y0), 1);
      for (const c of chars) if (c.ch === '+') {
        const bar = chars.find((o) => o.bar && o.x1 > c.x - mh0 * 0.15 && o.x < c.x1 + mh0 * 0.15 && Math.abs((o.y0 + o.y1) / 2 - (c.y0 + c.y1) / 2) < mh0 * 0.6);
        if (bar) { c.ch = 't'; bar.gone = true; }
      }
      for (let i = chars.length - 1; i >= 0; i--) if (chars[i].gone) chars.splice(i, 1);
      // A space where the gap between two signs is wide (the reader writes words apart).
      const hs = chars.map((c) => c.y1 - c.y0).sort((a, b) => a - b), mh = hs[hs.length >> 1] || 1;
      chars.forEach((c, i) => { c.sp = i > 0 && c.x - chars[i - 1].x1 > mh * 0.55 && /[a-z]/i.test(c.ch + chars[i - 1].ch); });
      // Come il lettore vero del tablet (letture dell'8 dicembre): «log» letto 109, parentesi lette 1 o l, «=» letto ñ o o,
      // f letta t, x letta r o y. Solo con la scrittura di prova nuova (window.__vero).
      const vero = window.__vero;
      const word = chars.map((c) => c.ch).join('');
      const logAt = new Set(); for (let i = word.indexOf('log'); i >= 0; i = word.indexOf('log', i + 1)) logAt.add(i);
      // Each sign is misread by its own draw (seed, place on the page, which reading): a change to how the strokes are put
      // in pieces does not move the mistakes of the other signs (the scores of two versions can be compared).
      const seed0 = seed;
      const read = (k) => { let lg = -1, lgv = ''; return chars.map((c, i) => (c.sp ? ' ' : '') + (() => {
        if (location.search.includes('perfetto')) return c.bar ? '-' : c.ch === '·' ? '·' : c.ch;
        seed = (seed0 + Math.round(c.x * 7) * 7919 + Math.round(c.y0 * 3) * 104729 + k * 15485863) % 2147483647 || 1; r(); r();
        if (vero && logAt.has(i)) { lg = i; lgv = pick([['log', 0.55], ['109', 0.25], ['1og', 0.1], ['lo9', 0.1]]); }
        if (vero && lg >= 0 && i - lg < 3 && c.ch === 'log'[i - lg]) return lgv[i - lg];
        if (vero && c.ch === '(') return pick([['(', 0.75], ['1', 0.1], ['l', 0.05], ['c', 0.05], ['s', 0.05]]);
        if (vero && c.ch === ')') return pick([[')', 0.8], ['1', 0.1], ['l', 0.1]]);
        if (vero && c.ch === '=') return pick([['=', 0.85], ['ñ', 0.05], ['-', 0.1]]);
        if (vero && c.ch === 'f') return pick([['f', 0.85], ['t', 0.15]]);
        if (vero && c.ch === 'x') return pick([['x', 0.78], ['X', 0.08], ['×', 0.04], ['r', 0.05], ['y', 0.05]]);
        if (c.bar) return '-';
        if (c.ch === '∫') return pick([['S', 0.4], ['f', 0.25], ['J', 0.15], ['∫', 0.2]]);
        if (c.ch === "'") return pick([["'", 0.5], ['1', 0.2], ['/', 0.1], [',', 0.1], ['l', 0.1]]);
        if (c.ch === '·') return pick([['.', 0.5], ['·', 0.5]]);
        if (c.ch === 'x') return pick([['x', 0.85], ['X', 0.1], ['×', 0.05]]);
        if (c.ch === '1') return pick([['1', 0.85], ['l', 0.1], ['|', 0.05]]);
        if (c.ch === '[') return pick([['[', 0.6], ['(', 0.2], ['L', 0.1], ['1', 0.1]]);
        if (c.ch === ']') return pick([[']', 0.6], [')', 0.2], ['J', 0.1], ['1', 0.1]]);
        if (c.ch === '{') return pick([['{', 0.6], ['(', 0.2], ['E', 0.1], ['[', 0.1]]);
        if (c.ch === '}') return pick([['}', 0.6], [')', 0.2], ['3', 0.1], [']', 0.1]]);
        if (c.ch === '0') return pick([['0', 0.85], ['o', 0.15]]);
        return c.ch;
      })()).join(''); };
      const out = [read(0), read(1), read(2)]; seed = seed0; (window.__reads ??= []).push(out[0]); return out.join('\u241e'); // (␞: a reading may hold a |)
    };
  });
  await p.goto('http://localhost:5199/' + (VECCHIE ? '?vecchie' : PERFETTO ? '?perfetto' : '')); await p.waitForTimeout(3000);
  await p.evaluate(async () => {
    const tr = await import('/src/textrec.ts'), ec = await import('/src/exactcalc.ts'), mi = await import('/src/mathintent.ts'),
      ms = await import('/src/mathspot.ts'), qc = await import('/src/quickcalc.ts'), cas = await import('/src/cas/index.ts');
    // Come il bottone «Risultato» accanto al calcolo (InkPage solveSpot): calcolo esatto, altrimenti il motore.
    const sh = await import('/src/shapes.ts');
    // Come la pagina quando si alza la penna (InkPage, gesti accesi di base): scarabocchio che cancella, freccia,
    // puntino pieno, fila di trattini. Sul tablet un 9 scritto veloce diventava una freccia (14 dicembre): un segno
    // del calcolo trasformato così non arriva più com'era al riconoscitore, e il calcolo conta come sbagliato.
    const penUp = (list) => {
      let page = []; const chain = { strokes: [], merged: null }; let now = 1000; const gesti = [];
      for (const st of list) {
        now += 150;
        if (sh.isScribble(st)) { const gone = new Set(sh.scribbled(st, page)); if (gone.size) { page = page.filter((x) => !gone.has(x)); gesti.push('scarabocchio ' + st.ch + ' su ' + [...gone].map((x) => x.ch).join('')); chain.strokes = []; continue; } }
        const ah = sh.handArrow(st, page);
        if (ah) { const gone = new Set(ah.remove); page = [...page.filter((x) => !gone.has(x)), ah.add]; gesti.push('freccia da ' + [...ah.remove, st].map((x) => x.ch).join('')); chain.strokes = []; continue; }
        const dot = sh.asDot(st, page);
        if (dot) { page.push(dot); gesti.push('puntino da ' + st.ch); chain.strokes = []; continue; }
        if (!(chain.merged ? page.includes(chain.merged) : chain.strokes.every((x) => page.includes(x)))) { chain.strokes = []; chain.merged = null; }
        const tidy = sh.extendDashes(chain, st, now);
        if (tidy) { const drop = new Set([...chain.strokes, ...(chain.merged ? [chain.merged] : [])]); chain.merged = tidy; page = [...page.filter((x) => !drop.has(x)), tidy]; gesti.push('trattini da ' + [...drop].map((x) => x.ch).join('')); continue; }
        page.push(st);
      }
      return { page, gesti };
    };
    window.__solve = async (raw, seed) => {
      window.__mockSeed(seed); window.__reads = [];
      const strokes = raw.map((s) => ({ tool: 'pen', color: '#000', size: 1.2, pressure: false, pts: s.pts, ch: s.ch, g: s.g, bar: s.bar }));
      const { gesti } = penUp(strokes);
      if (gesti.length) return { text: '', equals: false, out: null, how: 'gesto della penna: ' + gesti.join(', ') };
      const { text, equals, valid, sure } = await tr.recognizeMathInfo(strokes);
      if (!valid) return { text, equals, out: null, how: 'lettura non valida letture ' + JSON.stringify(window.__reads) };
      const input = text.replace(/=\s*$/, '');
      let out = null, how = '';
      const ex = ec.exactCalc(input);
      if (ex?.op || (ex && equals)) { out = ec.resultText(ex.value, /\//.test(input)); how = 'esatto'; }
      else {
        const it = mi.mathIntent(input);
        if (!it && !ms.looksLikeMath(text)) return { text, equals, out: null, how: 'non è matematica letture ' + JSON.stringify(window.__reads) };
        const r = await cas.cas(it ?? { input, op: 'auto' }, 60000);
        out = r.ok ? qc.resultPlain(r.lines, r.nums, !/[a-z]/i.test(input.replace(/sqrt|pi|sin|cos|tan|log|ln/g, ''))) : null;
        how = (it?.op ?? 'auto') + (r.ok ? '' : ' ' + r.error) + (out ? '' : ' ' + JSON.stringify(r.lines));
      }
      return { text, equals, out, sure, why: tr.mathWhy(), how: how + ' letture ' + JSON.stringify(window.__reads) };
    };
  });
  let tot = 0, okN = 0, unsureOk = 0, unsureBad = 0, badOut = 0; const bySize = {}, byMess = {}, byHand = {};
  const per = [];
  for (const c of CASI) {
    if (solo && !c.r.join(' ').includes(solo)) continue;
    let good = 0, n = 0; const bad = [];
    // Scrittura come sul tablet: piccola (x-height 6–10), disordinata (fino a 2), con una mano tremolante e una veloce.
    // Con --vecchie le misure di prima.
    for (const xh of VECCHIE ? [6, 8, 11] : [6, 8, 10]) for (const mess of VECCHIE ? [0.6, 1, 1.4] : DURO ? [1, 1.6, 2] : [1, 1.15, 1.3]) for (const hand of VECCHIE ? [1, 2] : [1, 2, 3]) {
      const seed = xh * 100 + Math.round(mess * 10) * 7 + hand * 13 + c.r[0].length;
      const strokes = c.r.flatMap((line, li) => write(line, { x: 60, y: 200 + li * xh * 3.4, xh, mess, seed: seed + li, ...(VECCHIE ? {} : HANDS[hand]), ...(SCRITTORE ? { slant: SLANT[hand] } : {}) }).map((s) => ({ ...s, g: s.g + li * 1000 })));
      if (MIA) await p.evaluate(([h, list]) => { localStorage.setItem('myhandOn', '1'); if (window.__hand !== h) { window.__hand = h; localStorage.setItem('myhand', list); } }, [hand, CAMPIONI[hand]]);
      const res = await p.evaluate(([s, sd]) => window.__solve(s, sd), [strokes, seed]);
      n++;
      const ok = [c.want, ...(c.alt ?? [])].some((w) => norm(res.out) === norm(w));
      const k1 = 'xh ' + xh, k2 = 'disordine ' + mess, k3 = VECCHIE ? 'mano ' + hand : hand === 1 ? 'tremolante' : hand === 2 ? 'veloce' : 'storta'; bySize[k1] = bySize[k1] ?? [0, 0]; byMess[k2] = byMess[k2] ?? [0, 0]; byHand[k3] = byHand[k3] ?? [0, 0]; bySize[k1][1]++; byMess[k2][1]++; byHand[k3][1]++; if (ok) { bySize[k1][0]++; byMess[k2][0]++; byHand[k3][0]++; }
      if (ok && res.sure === false) { unsureOk++; if (process.env.INCERTI) console.log("   incerto giusto: " + c.r.join(" / ") + " letto «" + res.text + "» " + (res.why.match(/incerta: [^|]*/) || [""])[0]); }
      if (!ok && res.out) { badOut++; if (res.sure === false) unsureBad++; }
      if (ok) good++; else bad.push(`xh ${xh} disordine ${mess} ${k3}: letto «${res.text}» → ${res.out ?? '(niente)'} [${res.how}]`);
    }
    tot += n; okN += good;
    per.push([c.r.join(' / '), good, n]);
    console.log(`${good === n ? 'OK  ' : 'FAIL'} ${String(good).padStart(2)}/${n}  ${c.r.join(' / ')}  → ${c.want}`);
    if (args.includes('--vedi') || good < n) bad.slice(0, args.includes('--vedi') ? 20 : 3).forEach((x) => console.log('        ' + x));
  }
  console.log(`\nTotale: ${okN}/${tot} (${Math.round((okN / tot) * 100)}%)`);
  // 1.9.08: «Solo se la lettura è sicura» (giusti che non verrebbero scritti da soli, sbagliati fermati)
  console.log(`  giusti ma incerti: ${unsureOk}; risultati sbagliati: ${badOut}, di cui incerti: ${unsureBad}`);
  for (const [k, [g, n]] of [...Object.entries(bySize), ...Object.entries(byMess), ...Object.entries(byHand)]) console.log(`  ${k}: ${g}/${n} (${Math.round((g / n) * 100)}%)`);
  if (errs.length) console.log('Errori della pagina:', errs.slice(0, 5));
  if (okN < tot) process.exitCode = 1;
  await b.close();
})();
