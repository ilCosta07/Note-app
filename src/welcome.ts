// 1.9.03: the very first time the app is opened a "Benvenuto" note is made by itself. Four handwritten pages with
// drawings and examples (a cover; shapes, calculations and the lasso before/after; studying: flashcards, tape,
// recording, timetable; a page to practise), then a guide written with the app's own blocks: the main functions
// step by step (what, how, where), all the others in short lists, tables and tip boxes. No emoji anywhere: titles
// are in the handwritten font and each area has its colour. It is an ordinary note: change it or throw it away.
import { db, saveNote, uid, type Block, type MindNode, type Note, type PageItem } from './db';
import type { Stroke } from './ink';
import { $t } from './i18n';

const C = { green: '#2f8f6a', blue: '#3d6fd1', orange: '#d0782f', purple: '#8a5cc9', red: '#c94f5a', teal: '#2c8c97', ink: '#24303f' };
const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

// ---------- handwriting for the cover (a few letters drawn by hand, smoothed) ----------
type P = [number, number];
const circle = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 18): P[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
/** Letters in a box 1 unit high (y down), as lines; w = how far the next letter starts. */
const GLYPHS: Record<string, { w: number; s: P[][] }> = {
  C: { w: 0.85, s: [circle(0.45, 0.5, 0.42, 0.5, -45, -315)] },
  i: { w: 0.3, s: [[[0.02, 0.5], [0.12, 0.42], [0.12, 0.95], [0.22, 1]], [[0.12, 0.2], [0.13, 0.22]]] },
  a: { w: 0.68, s: [[...circle(0.28, 0.73, 0.25, 0.27, -20, -380), [0.53, 0.45], [0.53, 0.95], [0.62, 1]]] },
  o: { w: 0.62, s: [circle(0.29, 0.73, 0.27, 0.27, -90, 280)] },
  '!': { w: 0.35, s: [[[0.14, 0], [0.12, 0.7]], [[0.12, 0.95], [0.13, 0.98]]] },
  '1': { w: 0.5, s: [[[0.05, 0.22], [0.3, 0], [0.3, 1]]] },
  '2': { w: 0.72, s: [[[0.05, 0.25], [0.18, 0.05], [0.38, 0], [0.58, 0.1], [0.6, 0.32], [0.42, 0.58], [0.05, 1], [0.66, 0.98]]] },
  '4': { w: 0.75, s: [[[0.5, 1], [0.5, 0], [0.02, 0.68], [0.7, 0.68]]] },
  '8': { w: 0.7, s: [[...circle(0.32, 0.25, 0.22, 0.24, 90, -270), ...circle(0.32, 0.74, 0.28, 0.26, -90, 270)]] },
  '×': { w: 0.7, s: [[[0.1, 0.35], [0.55, 0.85]], [[0.55, 0.35], [0.1, 0.85]]] },
  '=': { w: 0.75, s: [[[0.05, 0.45], [0.6, 0.45]], [[0.05, 0.72], [0.6, 0.72]]] },
  '3': { w: 0.7, s: [[[0.08, 0.12], [0.3, 0], [0.55, 0.1], [0.55, 0.3], [0.3, 0.47], [0.58, 0.62], [0.6, 0.85], [0.35, 1], [0.05, 0.9]]] },
  '5': { w: 0.7, s: [[[0.6, 0], [0.14, 0], [0.1, 0.45], [0.35, 0.4], [0.6, 0.55], [0.6, 0.82], [0.35, 1], [0.05, 0.92]]] },
  '6': { w: 0.7, s: [[[0.55, 0.05], [0.3, 0.1], [0.1, 0.45], [0.08, 0.8], [0.3, 1], [0.55, 0.85], [0.55, 0.62], [0.3, 0.52], [0.1, 0.66]]] },
  '0': { w: 0.66, s: [circle(0.3, 0.5, 0.26, 0.5, -90, 270)] },
  '/': { w: 0.55, s: [[[0.5, 0], [0.05, 1]]] },
  '+': { w: 0.7, s: [[[0.05, 0.6], [0.55, 0.6]], [[0.3, 0.35], [0.3, 0.85]]] },
  ' ': { w: 0.45, s: [] },
};
/** Catmull-Rom: a smooth line through the points. */
function smooth(p: P[]): P[] {
  if (p.length < 3) return p;
  const out: P[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < 6; k++) {
      const t = k / 6, t2 = t * t, t3 = t2 * t;
      out.push([0.5 * (2 * b[0] + (-a[0] + c[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (-a[0] + 3 * b[0] - 3 * c[0] + d[0]) * t3),
        0.5 * (2 * b[1] + (-a[1] + c[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * t3)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
/** A line of page points as a stroke, a little lighter at the ends like a real pen. */
function stroke(p: P[], color: string, size: number, tool: Stroke['tool'] = 'fountain', round = true): Stroke {
  const s = round ? smooth(p) : p;
  const pts: number[] = [];
  s.forEach(([x, y], i) => { const e = Math.min(i, s.length - 1 - i); pts.push(+x.toFixed(1), +y.toFixed(1), +(0.35 + Math.min(1, e / 6) * 0.3).toFixed(2)); });
  return { tool, color, size, pressure: tool !== 'highlighter' && tool !== 'tape', pts } as Stroke;
}
/** Handwritten text with the letters above: x, y = top left, h = height, slanted a little. */
function write(text: string, x: number, y: number, h: number, color: string, size: number): { strokes: Stroke[]; w: number } {
  const out: Stroke[] = [];
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    for (const line of g.s) out.push(stroke(line.map(([gx, gy]) => [cx + gx * h - (gy - 1) * h * 0.12, y + gy * h] as P), color, size));
    cx += g.w * h;
  }
  return { strokes: out, w: cx - x };
}
const wave = (x0: number, x1: number, y: number, amp: number, n = 6): P[] => Array.from({ length: n * 4 + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / (n * 4), y + Math.sin((i / 4) * Math.PI * 2) * amp]);
const arrow = (from: P, to: P, bend: number, color: string): Stroke[] => {
  const mid: P = [(from[0] + to[0]) / 2 + bend, (from[1] + to[1]) / 2 - Math.abs(bend) * 0.4];
  const a = Math.atan2(to[1] - mid[1], to[0] - mid[0]), L = 16;
  return [stroke([from, mid, to], color, 2.6, 'pen'),
    stroke(poly([[to[0] - L * Math.cos(a - 0.5), to[1] - L * Math.sin(a - 0.5)], to, [to[0] - L * Math.cos(a + 0.5), to[1] - L * Math.sin(a + 0.5)]], 3), color, 2.6, 'pen', false)];
};
const star = (cx: number, cy: number, r: number): P[] => Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; });
const heart = (cx: number, cy: number, s: number): P[] => Array.from({ length: 33 }, (_, i) => { const t = (i / 32) * Math.PI * 2; return [cx + s * Math.sin(t) ** 3, cy - (s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]; });

const item = (o: Omit<PageItem, 'id'>): PageItem => ({ id: uid(), ...o });
const sticky = (x: number, y: number, w: number, h: number, color: string, text: string, rot = 0) => item({ type: 'sticky', x, y, w, h, color, text, rot });

const PAPER = { kind: 'dots', spacing: 6, bg: '#fffdf7', line: 'auto', margin: false } as const;


/** A wobbly copy of a line, like one drawn quickly by hand (the same every time). */
const shaky = (p: P[], amp: number): P[] => p.map(([x, y], i) => [x + Math.sin(i * 2.3) * amp, y + Math.cos(i * 1.7) * amp] as P);
/** Straight lines through the corners, with points every few units so the corners stay sharp when drawn. */
const poly = (p: P[], step = 6): P[] => {
  const out: P[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1], [bx, by] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
};
const rect = (x: number, y: number, w: number, h: number): P[] => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]);
const dashed = (p: P[], color: string, size: number): Stroke[] => {
  // A lasso loop: short pieces with gaps.
  const out: Stroke[] = [];
  for (let i = 0; i + 2 < p.length; i += 3) out.push(stroke([p[i], p[i + 1], p[i + 2]], color, size, 'pen'));
  return out;
};
/** Little drawings made with the pen, in place of picture stickers (which look like emoji). x, y = top left, d = size. */
const doodle = {
  smile: (x: number, y: number, d: number, c = '#e0a100'): Stroke[] => { const r = d / 2, cx = x + r, cy = y + r; return [stroke(circle(cx, cy, r, r, 0, 360, 30), c, 2.6, 'pen'), stroke(circle(cx, cy + r * 0.05, r * 0.55, r * 0.5, 20, 160, 12), c, 2.6, 'pen'), stroke(circle(cx - r * 0.33, cy - r * 0.25, 2, 2, 0, 360, 6), c, 4, 'pen'), stroke(circle(cx + r * 0.33, cy - r * 0.25, 2, 2, 0, 360, 6), c, 4, 'pen')]; },
  bulb: (x: number, y: number, d: number, c = '#e0a100'): Stroke[] => { const r = d * 0.34, cx = x + d / 2, cy = y + r + 2; return [stroke([...circle(cx, cy, r, r, 125, 415, 26)], c, 2.6, 'pen'), stroke(poly([[cx - r * 0.5, cy + r * 0.85], [cx - r * 0.45, cy + r * 1.35], [cx + r * 0.45, cy + r * 1.35], [cx + r * 0.5, cy + r * 0.85]], 3), c, 2.6, 'pen', false), stroke(poly([[cx - r * 0.35, cy + r * 1.6], [cx + r * 0.35, cy + r * 1.6]], 3), c, 2.6, 'pen', false), ...[-1, 0, 1].map((k) => stroke(poly([[cx + k * r * 1.5, cy - r * (k ? 1.1 : 1.45)], [cx + k * r * 1.9, cy - r * (k ? 1.45 : 1.85)]], 3), c, 2.2, 'pen', false))]; },
  star: (x: number, y: number, d: number, c = '#e0a100'): Stroke[] => [stroke(poly(star(x + d / 2, y + d / 2, d / 2), 4), c, 2.8, 'pen', false)],
  book: (x: number, y: number, d: number, c = C.teal): Stroke[] => { const h = d * 0.7, m = x + d / 2, t = y + d * 0.15; return [stroke(poly([[m, t + 6], [x, t], [x, t + h], [m, t + h + 6], [x + d, t + h], [x + d, t], [m, t + 6], [m, t + h + 6]], 4), c, 2.4, 'pen', false), ...[0.3, 0.5].map((k) => stroke(poly([[x + 8, t + h * k], [m - 8, t + h * k + 3]], 3), c, 1.6, 'pen', false))]; },
  check: (x: number, y: number, d: number, c = C.green): Stroke[] => [stroke(circle(x + d / 2, y + d / 2, d / 2, d / 2, 0, 360, 30), c, 2.4, 'pen'), stroke(poly([[x + d * 0.27, y + d * 0.52], [x + d * 0.44, y + d * 0.68], [x + d * 0.74, y + d * 0.34]], 3), c, 3.2, 'pen', false)],
  clock: (x: number, y: number, d: number, c = C.ink): Stroke[] => { const r = d / 2, cx = x + r, cy = y + r; return [stroke(circle(cx, cy, r, r, 0, 360, 30), c, 2.4, 'pen'), stroke(poly([[cx, cy - r * 0.6], [cx, cy], [cx + r * 0.45, cy + r * 0.2]], 3), c, 2.6, 'pen', false)]; },
  trophy: (x: number, y: number, d: number, c = '#e0a100'): Stroke[] => { const m = x + d / 2; return [stroke(poly([[x + d * 0.2, y], [x + d * 0.8, y]], 3), c, 2.6, 'pen', false), stroke([[x + d * 0.2, y], [x + d * 0.25, y + d * 0.35], [m, y + d * 0.55], [x + d * 0.75, y + d * 0.35], [x + d * 0.8, y]], c, 2.6, 'pen'), stroke(circle(x + d * 0.18, y + d * 0.17, d * 0.13, d * 0.13, 90, 270, 10), c, 2.2, 'pen'), stroke(circle(x + d * 0.82, y + d * 0.17, d * 0.13, d * 0.13, -90, 90, 10), c, 2.2, 'pen'), stroke(poly([[m, y + d * 0.55], [m, y + d * 0.8]], 3), c, 2.6, 'pen', false), stroke(poly([[x + d * 0.3, y + d * 0.85], [x + d * 0.7, y + d * 0.85]], 3), c, 3, 'pen', false)]; },
};

/** Small labels written by the app (a post-it without background is a plain note on the page). */
const label = (x: number, y: number, w: number, text: string, color = '#ffffff') => sticky(x, y, w, 20 + 20 * Math.ceil(text.length / Math.floor(w / 6.4)), color, text, 0);

/** Page 1: a cover written by hand, with everything a page can hold. */
function cover() {
  const strokes: Stroke[] = [];
  strokes.push(stroke(wave(60, 330, 168, 3, 3), '#ffe066', 22, 'highlighter'));
  strokes.push(...write('Ciao!', 62, 70, 92, C.green, 5.2).strokes);
  const calc = write('12 × 4 = ', 70, 300, 46, C.blue, 3.4);
  strokes.push(...calc.strokes);
  const res = write('48', 70 + calc.w, 300, 46, C.blue, 3.4);
  strokes.push(...res.strokes);
  strokes.push(stroke([[60 + calc.w, 326], [100 + calc.w + res.w, 326]], '#9ad1f5', 44, 'tape', false));
  strokes.push(stroke(circle(92 + calc.w + res.w / 2, 323, res.w / 2 + 34, 40, 200, 545, 30), C.red, 2.4, 'pen'));
  strokes.push(stroke(star(735, 250, 30), '#e0a100', 3, 'pen', false));
  strokes.push(stroke(heart(430, 250, 24), C.red, 2.6, 'pen'));
  strokes.push(stroke(wave(60, 740, 420, 5, 14), '#9aa8b8', 2, 'pencil'));
  strokes.push(...arrow([560, 330], [400, 325], -30, C.orange));
  strokes.push(...arrow([250, 560], [230, 680], 25, C.purple));
  const items: PageItem[] = [
    sticky(470, 60, 270, 125, '#fff3a3', $t("Questa è una pagina a mano: scrivi con la penna, cancella con la gomma, sposta tutto col lazo. Niente di quello che c’è qui si rompe: prova!"), 2),
    sticky(560, 285, 210, 115, '#d4f5d0', $t("Scrivi un calcolo e fermati: il risultato arriva da solo. Tocca il nastro azzurro per vedere quello sotto."), -2),
    sticky(110, 455, 300, 95, '#cdeffd', $t("Il nastro nasconde le risposte: perfetto per ripassare. Lo trovi nel portapenne (tieni premuta una penna)."), 1),
    item({ type: 'plane', x: 450, y: 455, w: 300, h: 220, plane: { quad: 4, data: false, xMax: 7, yMax: 2, xLabel: 'x', yLabel: 'y', pts: [], line: false, color: C.blue,
      fns: [{ expr: 'sin(x)', tex: '\\sin(x)', color: '#1e88e5', segs: [Array.from({ length: 141 }, (_, i) => { const x = -7 + i * 0.1; return [+x.toFixed(2), +Math.sin(x).toFixed(4)] as [number, number]; })] }] } }),
    sticky(110, 690, 300, 105, '#e6dcff', $t("Grafici, tabelle, post-it, immagini e PDF stanno sulla pagina insieme alla scrittura. Tutto si sposta e si ingrandisce con due dita."), -1),
    item({ type: 'table', x: 450, y: 720, w: 300, h: 150, rows: [[$t("Gesto"), $t("Cosa fa")], [$t("Due dita aperte"), $t("Zoom")], [$t("Tocco con due dita"), $t("Annulla")], [$t("Forma tenuta ferma"), $t("Diventa perfetta")]] }),
    sticky(110, 920, 640, 80, '#ffd6e0', $t("Nelle pagine dopo: forme e calcoli, lo studio, e una pagina per provare. Più sotto c’è la guida a tutte le funzioni, con le principali spiegate passo per passo."), 0),
  ];
  strokes.push(...doodle.smile(360, 74, 64), ...doodle.bulb(40, 450, 56), ...doodle.star(40, 700, 56), ...doodle.book(36, 925, 64));
  return { id: uid(), strokes, items };
}

/** Page 2: before and after. Rough shapes that become perfect, calculations that solve themselves, the lasso. */
function shapesAndMath() {
  const s: Stroke[] = [];
  const grey = '#8a96a3';
  // Row 1: circle, triangle, arrow drawn roughly → the same made perfect.
  s.push(stroke(shaky(circle(130, 190, 62, 55, 0, 350, 26), 3), grey, 2.4, 'pencil'));
  s.push(...arrow([215, 190], [300, 190], 0, C.orange));
  s.push(stroke(circle(380, 190, 60, 60, 0, 360, 40), C.blue, 2.6, 'pen', false));
  s.push(stroke(shaky([[480, 245], [545, 128], [610, 248], [478, 240]], 2.5), grey, 2.4, 'pencil'));
  s.push(...arrow([625, 190], [680, 190], 0, C.orange));
  s.push(stroke(poly([[680, 250], [725, 150], [770, 250], [680, 250]]), C.blue, 2.6, 'pen', false));
  // Row 2: a dashed line drawn as dashes, a rough arrow → a clean arrow.
  s.push(stroke(shaky([[70, 400], [170, 380], [280, 395]], 4), grey, 2.4, 'pencil'));
  s.push(stroke(shaky([[262, 380], [282, 396], [258, 410]], 1.5), grey, 2.4, 'pencil', false));
  s.push(...arrow([300, 395], [360, 395], 0, C.orange));
  s.push(stroke(poly([[380, 395], [560, 395]]), C.blue, 2.6, 'pen', false), stroke(poly([[540, 383], [562, 395], [540, 407]], 3), C.blue, 2.6, 'pen', false));
  // Calculations: written by hand, the result in green as the app writes it.
  s.push(stroke(wave(60, 740, 480, 4, 14), '#c9d3dc', 2, 'pencil'));
  const a = write('3/6 = ', 80, 560, 50, C.ink, 3.2); s.push(...a.strokes);
  s.push(...write('1/2', 80 + a.w, 560, 50, C.green, 3.2).strokes);
  const b = write('2 + 3 × 4 = ', 80, 660, 50, C.ink, 3.2); s.push(...b.strokes);
  s.push(...write('14', 80 + b.w, 660, 50, C.green, 3.2).strokes);
  // The lasso: a dashed loop around some writing, with the menu that appears.
  const lw = write('Ciao', 120, 860, 54, C.purple, 3.2); s.push(...lw.strokes);
  s.push(...dashed(shaky(circle(120 + lw.w / 2, 888, lw.w / 2 + 40, 52, 0, 360, 36), 1.5), C.teal, 2));
  const items: PageItem[] = [
    label(60, 40, 680, $t("Forme e calcoli. Disegna come viene e tieni ferma la penna un attimo: a sinistra quello che disegni, a destra cosa diventa."), '#f3f6f9'),
    label(70, 275, 260, $t("Cerchio tremolante → cerchio preciso")),
    label(470, 275, 300, $t("Triangolo → triangolo, modificabile negli spigoli")),
    label(60, 425, 520, $t("Linea con la punta → freccia. Tre o più trattini in fila diventano una linea tratteggiata.")),
    sticky(470, 540, 280, 170, '#d4f5d0', $t("Calcoli vivi: scrivi un calcolo con i numeri e “=”, poi fermati. Il risultato si scrive da solo, con la tua grafia, in verde. Frazioni, potenze, il puntino per moltiplicare: tutto esatto."), -1.5),
    label(80, 760, 360, $t("Con le lettere (equazioni, funzioni) compare “Risolvi”: passo per passo o solo il risultato.")),
    sticky(470, 820, 280, 150, '#cdeffd', $t("Lazo: gira attorno a qualcosa per selezionarlo. Poi sposta, copia, cambia colore, allinea, riscrivi in bella col tuo carattere o trasformalo in testo."), 1.5),
  ];
  s.push(...doodle.check(690, 1010, 54));
  return { id: uid(), strokes: s, items };
}

/** Page 3: studying. A flashcard front and back, tape on an answer, a recording linked to the writing, the week. */
function study() {
  const s: Stroke[] = [];
  // Flashcard: two cards, a curved arrow "gira".
  s.push(stroke(rect(70, 120, 260, 160), C.ink, 2.2, 'pen', false), stroke(rect(450, 120, 260, 160), C.ink, 2.2, 'pen', false));
  s.push(...arrow([340, 170], [440, 170], -25, C.orange));
  const q = write('3 × 4 = ', 105, 175, 46, C.blue, 3); s.push(...q.strokes);
  s.push(...write('12', 500, 175, 52, C.green, 3.2).strokes);
  // Tape over an answer.
  const t = write('6 × 8 = ', 80, 400, 46, C.ink, 3); s.push(...t.strokes);
  const ans = write('48', 80 + t.w, 400, 46, C.ink, 3); s.push(...ans.strokes);
  s.push(stroke([[68 + t.w, 425], [96 + t.w + ans.w, 425]], '#f6b26b', 48, 'tape', false));
  // A recording: a sound wave with the minute marks and a line to the writing made at that moment.
  const wav: P[] = Array.from({ length: 120 }, (_, i) => [70 + i * 5.6, 650 + Math.sin(i * 1.3) * (3 + 24 * Math.abs(Math.sin(i * 0.071) * Math.cos(i * 0.23)))]);
  s.push(stroke(wav, C.purple, 1.8, 'pen', false));
  s.push(stroke([[70, 700], [740, 700]], '#c9d3dc', 1.5, 'pencil', false));
  for (const x of [70, 293, 516, 740]) s.push(stroke([[x, 694], [x, 706]], '#9aa8b8', 1.5, 'pencil', false));
  s.push(stroke(circle(330, 650, 8, 8, 0, 360, 14), C.red, 6, 'pen', false));
  s.push(...arrow([330, 700], [300, 790], -20, C.red));
  s.push(...write('2 + 3 = 5', 200, 800, 40, C.ink, 2.6).strokes);
  // The week of lessons: a little grid with three coloured lessons.
  const gx = 70, gy = 975, cw = 130, rh = 36;
  for (let c = 0; c <= 5; c++) s.push(stroke([[gx + c * cw, gy], [gx + c * cw, gy + rh * 3]], '#c9d3dc', 1.2, 'pencil', false));
  for (let r = 0; r <= 3; r++) s.push(stroke([[gx, gy + r * rh], [gx + cw * 5, gy + r * rh]], '#c9d3dc', 1.2, 'pencil', false));
  s.push(stroke([[gx + 6, gy + rh + 18], [gx + cw - 6, gy + rh + 18]], '#9fd8c3', 26, 'highlighter', false));
  s.push(stroke([[gx + cw * 2 + 6, gy + rh * 2 + 18], [gx + cw * 3 - 6, gy + rh * 2 + 18]], '#ffd59a', 26, 'highlighter', false));
  s.push(stroke([[gx + cw * 3 + 6, gy + 18], [gx + cw * 4 - 6, gy + 18]], '#cbbcf6', 26, 'highlighter', false));
  const items: PageItem[] = [
    label(60, 40, 680, $t("Studiare. Flashcard, nastro, registrazioni e orario: tutto parte dai tuoi appunti."), '#f3f6f9'),
    label(70, 290, 260, $t("Davanti: la domanda")),
    label(450, 290, 260, $t("Dietro: la risposta")),
    sticky(470, 360, 280, 150, '#fff3a3', $t("Flashcard dagli appunti: cerchia col lazo e tocca il cappello da laureato. Il ripasso torna al momento giusto, più spesso le carte difficili."), 1.5),
    label(80, 470, 330, $t("Nastro: copre la risposta, toccalo per vederla.")),
    label(60, 560, 680, $t("Registra la lezione mentre scrivi: tocca una parola scritta e senti cosa si diceva in quel momento."), '#ffffff'),
    sticky(470, 760, 280, 120, '#e6dcff', $t("Con il modello scaricato la registrazione diventa testo, anche dal vivo, e puoi farne un riassunto."), -1),
    label(gx, 915, 650, $t("Lun · Mar · Mer · Gio · Ven: all’ora della lezione la schermata iniziale apre gli appunti giusti.")),
  ];
  s.push(...doodle.clock(726, 914, 44));
  return { id: uid(), strokes: s, items };
}

/** Page 4: exercises to try, with room to write. */
function practice() {
  const strokes: Stroke[] = [stroke(wave(60, 740, 115, 4, 14), '#b9c6d3', 2, 'pencil')];
  const tasks: [string, string, string][] = [
    ['#fff3a3', '1', $t("Disegna un cerchio e tieni ferma la penna un attimo: diventa un cerchio perfetto.")],
    ['#d4f5d0', '2', $t("Scrivi 3/6 = e fermati: compare 1/2 = 0,5. Con il pulsante accanto passi da frazione a numero.")],
    ['#cdeffd', '3', $t("Scegli il lazo, cerchia quello che hai scritto e trascinalo. Dal menu del lazo puoi anche riscriverlo in bella.")],
    ['#ffe2c2', '4', $t("Tieni premuta una penna nel portapenne: cambi colore, spessore e tipo (stilografica, matita, evidenziatore…).")],
  ];
  const items: PageItem[] = [label(60, 40, 680, $t("Prova qui: quattro cose da fare in un minuto. Scrivi direttamente su questa pagina."), '#f3f6f9')];
  tasks.forEach(([col, n, t], i) => {
    const y = 150 + i * 240;
    items.push(sticky(60, y, 230, 115, col, `${n}. ${t}`, i % 2 ? 1.5 : -1.5));
    strokes.push(stroke([[320, y + 210], [740, y + 210]], '#d9e1ea', 1.2, 'pencil', false));
  });
  strokes.push(...doodle.trophy(680, 1030, 64));
  return { id: uid(), strokes, items };
}

function inkPages(): Block {
  return { id: uid(), type: 'ink', paper: { ...PAPER }, format: 'A4', landscape: false, layers: [{ id: 'base', name: $t("Livello 1"), visible: true, opacity: 1 }], activeLayer: 'base', pages: [cover(), shapesAndMath(), study(), practice()] } as unknown as Block;
}

// ---- The guide: the app's own text blocks. No emoji: titles in the handwritten font, colour for each area. ----
/** A big title in the handwritten font, in the area's colour. */
const title = (text: string, color: string): Block => ({ id: uid(), type: 'text', font: 'hand', size: 36, text, html: `<div><b><span style="color: ${color}">${esc(text)}</span></b></div>` });
const para = (text: string): Block => ({ id: uid(), type: 'text', text, html: `<div>${esc(text)}</div>` });
/** A coloured box with a short tip: a bold word, then the text. */
const tip = (head: string, text: string, bg: string): Block => ({ id: uid(), type: 'text', text: `${head}: ${text}`, html: `<div style="background-color: ${bg}"><b>${esc(head)}:</b> ${esc(text)}</div>` });
/** One function explained in detail: what it is, how to do it (numbered steps), where it is. */
const feature = (name: string, what: string, how: string[], where: string, color: string): Block => ({
  id: uid(), type: 'text',
  text: `${name}\n${what}\n${how.map((h, i) => `${i + 1}. ${h}`).join('\n')}\n${$t("Dove")}: ${where}`,
  html: `<div><b><span style="color: ${color}">${esc(name)}</span></b></div><div>${esc(what)}</div><ol>${how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol><div><i><span style="color: #6b7670">${esc($t("Dove"))}: ${esc(where)}</span></i></div>`,
});
/** A list whose items start with a word in bold ("Nome — spiegazione"). */
const list = (items: [string, string][], color: string): Block => ({
  id: uid(), type: 'text', text: items.map(([a, b]) => `• ${a}: ${b}`).join('\n'),
  html: `<ul>${items.map(([a, b]) => `<li><b><span style="color: ${color}">${esc(a)}</span></b> — ${esc(b)}</li>`).join('')}</ul>`,
});
/** Numbered steps. */
const steps = (items: string[]): Block => ({ id: uid(), type: 'text', text: items.map((t, i) => `${i + 1}. ${t}`).join('\n'), html: `<ol>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` });
const table = (rows: string[][]): Block => ({ id: uid(), type: 'table', header: true, rows });

function map(): Block {
  const nodes: MindNode[] = [];
  const add = (text: string, parent: string | null, color?: string) => { const id = uid(); nodes.push({ id, text, parent, color }); return id; };
  const root = add($t("Note"), null);
  // Two levels only (centre + the six areas): it reads at a glance, also on a phone; the details are in the sections below.
  for (const [g, col] of [[$t("Scrivere a mano"), C.blue], [$t("Calcoli"), C.teal], [$t("Studiare"), C.green], [$t("IA sul dispositivo"), C.purple], [$t("Organizzare e file"), C.orange], [$t("Personalizzare"), C.red]]) add(g, root, col);
  return { id: uid(), type: 'mind', nodes };
}

export function welcomeNote(): Note {
  const now = Date.now();
  const blocks: Block[] = [
    inkPages(),
    title($t("Benvenuto! L’app in dieci minuti"), C.green),
    para($t("Sopra ci sono quattro pagine scritte a mano: sono vere, puoi scriverci, cancellare e spostare tutto. Qui sotto c’è la guida: prima le funzioni principali spiegate passo per passo, poi tutte le altre in breve, e dove sistemare l’app come piace a te. È una nota come le altre: cambiala o buttala nel cestino.")),
    tip($t("Tutto si può spegnere"), $t("ogni funzione ha il suo interruttore in Impostazioni → Funzioni, e quello che l’app corregge da sola nella scrittura si riporta sempre com’era con “Torna com’era”."), '#e8f5ef'),
    para($t("Le sei aree dell’app (la mappa è un blocco come gli altri: tocca un’idea per aggiungerne):")),
    map(),

    title($t("Il primo quaderno in tre passi"), C.orange),
    steps([
      $t("Tocca + nella schermata iniziale e scegli “Nota rapida” (scrivi subito) oppure “Altro foglio o modello…” per righe, quadretti, puntini, formato e colore della carta."),
      $t("Dal menu ⋮ crea una cartella per ogni materia: con colore e copertina diventa un quaderno. Tieni premuta una nota per spostarla."),
      $t("Imposta l’orario delle lezioni (Impostazioni → Funzioni → Orario): all’ora giusta la schermata iniziale ti propone il quaderno della lezione."),
    ]),

    title($t("Scrivere a mano"), C.blue),
    feature($t("Portapenne"), $t("La barra mobile con le tue penne: ognuna ha il suo colore, il suo tipo (sfera, stilografica, matita, evidenziatore, nastro…) e il suo spessore."),
      [$t("Tocca una penna per sceglierla."), $t("Toccala di nuovo per cambiare tipo, colore e spessore; i colori usati di recente restano a portata di mano."), $t("Trascina il portapenne dove ti è comodo, in orizzontale o in verticale; con + aggiungi una penna.")],
      $t("sulla pagina di ogni nota a mano; più portapenne dalla lettera all’inizio"), C.blue),
    feature($t("Gomma, lazo e forme"), $t("I tre strumenti della barra in alto che usi di più dopo la penna."),
      [$t("Gomma: cancella solo dove passi o il tratto intero (toccala di nuovo per scegliere)."), $t("Lazo: gira attorno a qualcosa, poi sposta, copia, cambia colore, allinea o riscrivi in bella."), $t("Forme: disegna e tieni ferma la penna, oppure scegli linee, figure, solidi e grafici dal pulsante Forme.")],
      $t("barra in alto della nota; il tasto della S Pen fa da gomma o lazo al volo"), C.blue),
    list([
      [$t("Penna o dito"), $t("il primo pulsante della barra decide se il dito scrive o scorre la pagina")],
      [$t("Righello, squadra e goniometro"), $t("dal menu ⋯ della barra → Misura: la penna segue il bordo")],
      [$t("Post-it, adesivi, immagini, link"), $t("dal pulsante Inserisci della barra")],
      [$t("Fogli e formati"), $t("righe, quadretti, puntini, millimetrata, pentagramma, Cornell; A4, A5, infinito, presentazione")],
      [$t("Pagine e livelli"), $t("miniature per aggiungere e spostare pagine; livelli da nascondere")],
      [$t("Laser"), $t("per presentare: solo il puntino o con la scia")],
      [$t("Firma"), $t("disegnata una volta, messa con un tocco su note e PDF")],
    ], C.blue),

    title($t("Calcoli"), C.teal),
    feature($t("Calcoli scritti a mano"), $t("L’app legge i calcoli che scrivi: con i soli numeri il risultato è esatto e immediato, con le lettere ti spiega i passaggi."),
      [$t("Scrivi un calcolo seguito da “=”, per esempio 12 × 4 =, 3/6 = oppure 2³ =."), $t("Fermati un attimo: il risultato si scrive da solo con la tua grafia."), $t("Per equazioni e funzioni tocca “Risolvi”: scegli “Passo per passo” o solo “Risultato”.")],
      $t("in ogni pagina a mano; si spegne in Impostazioni → Funzioni"), C.teal),
    table([
      [$t("Scrivi"), $t("Ottieni")],
      ['3/6 =', '1/2 (0,5)'],
      ['2 + 3 × 4 =', '14'],
      ['2x + 3 = 7', $t("x = 2, con i passaggi")],
      ['y = x²', $t("il grafico sul piano cartesiano")],
    ]),
    list([
      [$t("Calcolatrice"), $t("con il calcolo come è stato capito e “Impara passo per passo”")],
      [$t("Piano cartesiano"), $t("con 1, 2 o 4 quadranti, funzioni e tabelle di valori")],
      [$t("Tabelle dalla scrittura"), $t("valori scritti in righe e colonne diventano una tabella")],
    ], C.teal),

    title($t("Studiare"), C.green),
    feature($t("Flashcard e ripasso"), $t("Le carte si fanno dai tuoi appunti e tornano quando stai per dimenticarle."),
      [$t("Col lazo cerchia una parte della pagina e tocca il cappello da laureato → “Fai una flashcard”."), $t("Tocca “Ripassa”: dopo ogni risposta scegli Di nuovo, Difficile, Bene o Facile."), $t("Metti la data dell’esame: i ripassi si concentrano prima di quel giorno.")],
      $t("pulsante + → Flashcard per un mazzo nuovo; la home ricorda le carte da studiare oggi"), C.green),
    feature($t("Registra la lezione"), $t("Registri mentre scrivi: ogni tratto ricorda il momento in cui l’hai scritto."),
      [$t("Tocca il microfono nella barra in alto: parte la registrazione."), $t("Scrivi come sempre; tocca “Segna” per ricordare un momento importante."), $t("Poi tocca una parola scritta: senti cosa si diceva in quel momento.")],
      $t("microfono nella barra della nota; trascrizione e riassunto con il modello scaricato"), C.green),
    list([
      [$t("Quiz"), $t("dalle tue carte, subito, o dalla nota con l’IA")],
      [$t("Nastro"), $t("copre le risposte sulla pagina: tocca per scoprirle")],
      [$t("Immagine con parti coperte"), $t("per schemi e figure da ricordare")],
      [$t("Timer di studio"), $t("pomodoro o sequenze tue, dal menu ⋮")],
      [$t("Orario delle lezioni"), $t("la settimana come un calendario: tocca un’ora per aggiungere una lezione")],
      [$t("Anki e Quizlet"), $t("importa ed esporta le carte")],
    ], C.green),

    title($t("Intelligenza artificiale, tutta sul dispositivo"), C.purple),
    feature($t("Chiedi alle tue note"), $t("Fai una domanda sui tuoi appunti: la risposta cita nota, pagina e minuto della registrazione."),
      [$t("Scarica il modello una volta (Impostazioni → Funzioni → Intelligenza artificiale)."), $t("Scrivi la domanda nella ricerca della schermata iniziale."), $t("Tocca “Chiedi all’IA” e apri le fonti per tornare al punto giusto.")],
      $t("ricerca della schermata iniziale, o menu ⋮ di una nota → Studia"), C.purple),
    list([
      [$t("Riassumi, spiega, traduci"), $t("col lazo e il cappello da laureato")],
      [$t("Quiz e flashcard su misura"), $t("dal menu della nota o del mazzo")],
      [$t("Interrogami"), $t("l’IA ti fa domande sulle tue carte, rispondi scrivendo o a voce")],
      [$t("Trascrizione"), $t("le lezioni registrate diventano testo")],
    ], C.purple),
    tip($t("Privato"), $t("funziona senza internet: le tue note non escono mai dal dispositivo. Quando il modello è pronto, l’app te lo dice con un breve tutorial."), '#f1ecfb'),

    title($t("Organizzare e ritrovare"), C.orange),
    list([
      [$t("Cartelle e quaderni"), $t("con sottocartelle, colore e copertina")],
      [$t("Etichette, preferiti, colori"), $t("dal menu ⋮ di ogni nota; le etichette diventano filtri")],
      [$t("Ricerca"), $t("anche nella scrittura a mano, nei PDF e nelle registrazioni trascritte")],
      [$t("Note per data"), $t("il calendario della schermata iniziale")],
      [$t("PDF ed e-book"), $t("importa dal pulsante + e scrivi sopra; il testo si cerca e si copia")],
      [$t("Esporta e condividi"), $t("PDF, immagine, Word, Markdown o testo dal menu ⋮")],
      [$t("Schede e schermo diviso"), $t("su tablet e PC le note aperte restano in alto, anche affiancate")],
      [$t("Cartella sicura"), $t("note protette da PIN, password o impronta")],
      [$t("Cronologia versioni"), $t("una copia ogni 10 minuti mentre lavori")],
    ], C.orange),
    tip($t("Backup"), $t("ogni tanto salva un backup (Impostazioni → I tuoi dati): un solo file con note, cartelle, etichette e file, da tenere al sicuro o da portare su un altro dispositivo."), '#fdf1e4'),

    title($t("Sistemala come vuoi"), C.red),
    table([
      [$t("In Impostazioni"), $t("Cosa trovi")],
      [$t("Aspetto"), $t("tema chiaro o scuro, colori, lingua, grandezza dei testi, schermata iniziale")],
      [$t("Scrivere a mano"), $t("penna o dito, mano destra o sinistra, tasto della S Pen, gesti, nota rapida")],
      [$t("Strumenti e forme"), $t("cosa tenere nella barra, come lavora il lazo, aiuti per le forme")],
      [$t("Funzioni"), $t("IA, trascrizione, orario, calcoli e le altre: ognuna si accende e si spegne")],
      [$t("I tuoi dati"), $t("backup in un file, cartella sicura, blocco dell’app")],
      [$t("Aiuto"), $t("la guida completa, il tutorial da rifare e le novità")],
    ]),

    title($t("Gesti utili"), C.teal),
    table([
      [$t("Gesto"), $t("Cosa fa")],
      [$t("Due dita che si allargano"), $t("Ingrandisce la pagina")],
      [$t("Tocco con due dita"), $t("Annulla")],
      [$t("Tocco con tre dita"), $t("Ripeti")],
      [$t("Forma tenuta ferma"), $t("Diventa una forma perfetta")],
      [$t("Zig-zag sulla scrittura"), $t("La cancella")],
      [$t("Tasto della S Pen"), $t("Gomma o lazo al volo")],
      [$t("Ctrl+Z / Ctrl+Y sul PC"), $t("Annulla e ripeti")],
    ]),
    tip($t("Buono studio"), $t("se qualcosa non ti è chiaro, in Impostazioni → Aiuto c’è la guida completa con la ricerca."), '#e8f5ef'),
  ];
  return { id: uid(), title: $t("Benvenuto in Note"), blocks, tags: [], color: 'none', pinned: true, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 } as unknown as Note;
}

/** Only once, on the very first launch of the app. */
export async function makeWelcomeNote() {
  try { if (localStorage.getItem('welcomeNote')) return; localStorage.setItem('welcomeNote', '1'); } catch { return; }
  try { if (await db.notes.count()) return; } catch { /* make it anyway */ }
  await saveNote(welcomeNote());
}
