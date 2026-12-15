// 1.9.03: the start guide ("Guida di Note"), made by itself the very first time the app is opened. A notebook of handwritten
// pages, one for each function, in four parts with their own colour (Scrivere, Calcolare, Studiare, Organizzare): a big number,
// the title in the handwritten font, a real picture of the app with what matters circled in pen, two or three sentences with
// the key words highlighted, a "Prova qui" box to try it on the same page, and where it is and where it is turned off.
// On a phone the same pages, in the same order, are narrower: the picture sits above the text and is taken on a phone.
// The pictures are made by scripts/guida-shots.cjs (see src/assets/guida/). No emoji anywhere. It is an ordinary note.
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
  '7': { w: 0.66, s: [[[0.05, 0.02], [0.6, 0.02], [0.25, 1]]] },
  '9': { w: 0.7, s: [[...circle(0.32, 0.3, 0.25, 0.28, 10, 370), [0.57, 0.3], [0.5, 0.75], [0.3, 1], [0.08, 0.92]]] },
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



// ---------------------------------------------------------------- the guide ----------------------------------------------------------------

/** The four parts, each with its colour (muted inks of the pen case), the tint of its pages and its opening line. */
const PARTS = [
  { name: $t("Scrivere"), ink: '#2a4a7f', tint: '#eef2f8', soft: '#c9d4e6', intro: $t("A lezione, in riunione o sul divano: prendi la penna e scrivi. Qui c’è tutto quello che serve per farlo bene.") },
  { name: $t("Calcolare"), ink: '#2b7a68', tint: '#eaf4ef', soft: '#bfdcd1', intro: $t("Hai un esercizio davanti? Scrivilo come sul quaderno: l’app legge la tua grafia e fa i conti con te.") },
  { name: $t("Studiare"), ink: '#9b3b33', tint: '#f8eeec', soft: '#e7c8c3', intro: $t("Dalla lezione all’esame. L’IA lavora sul tuo dispositivo, senza internet, e usa solo quello che hai scritto tu.") },
  { name: $t("Organizzare"), ink: '#a86f12', tint: '#f9f2e4', soft: '#ecd8b0', intro: $t("Tanti appunti, nessun disordine. E l’app la sistemi come piace a te.") },
];
const INK = '#232a28', GREY = '#5b6662', RED = '#b8453b', SAGE = '#2b8a76';

interface Chapter {
  shot?: string; part: number; title: string; text: string; hl: string[]; prova: string; where: string;
  /** Something already on the page inside the "Prova qui" box (x, y = top left of the box, w = its width). */
  ready?: (x: number, y: number, w: number, h: number) => { strokes?: Stroke[]; items?: PageItem[] };
  /** No picture: a table instead (the gestures). */ table?: string[][];
  /** No picture: a drawing made with the pen instead (x, y = top left, w × h). */ art?: (x: number, y: number, w: number, h: number) => { strokes: Stroke[]; items: PageItem[] };
}

const CHAPTERS: Chapter[] = [
  // ---- Scrivere ----
  { part: 0, shot: 'quaderno', title: $t("Il primo quaderno"),
    text: $t("Tocca + > Nota rapida e sei già sul foglio. Per tenere insieme gli appunti di una materia crea una cartella e segnala come quaderno: avrà la sua copertina, con colore, motivo, elastico e nome che scegli tu."),
    hl: [$t("+ > Nota rapida"), $t("quaderno")], prova: $t("Disegna qui la copertina del tuo primo quaderno."),
    where: $t("Dove: pulsante + nella schermata iniziale · Si regola: il foglio della Nota rapida in Impostazioni > Scrivere a mano") },
  { part: 0, shot: 'portapenne', title: $t("Penne e portapenne"),
    text: $t("Il portapenne tiene le tue penne a portata di mano. Tocca una penna per prenderla, toccala di nuovo per cambiarne tipo, colore e spessore. Trascinalo dalla maniglia dove ti è più comodo. In Altro > Penna/dito scegli se scrive solo la penna o anche il dito."),
    hl: [$t("portapenne"), $t("toccala di nuovo"), $t("solo la penna")], prova: $t("Scrivi la stessa parola con la sfera, la stilografica e la matita."),
    ready: (x, y, w, h) => ({ strokes: [0.42, 0.64, 0.86].map((k) => stroke([[x + 24, y + h * k], [x + w - 24, y + h * k]], '#c9d0cd', 1.2, 'pencil', false)) }),
    where: $t("Dove: ogni pagina a mano · Si regola: lato della mano, tasto della S Pen e più portapenne in Impostazioni > Scrivere a mano") },
  { part: 0, shot: 'gomma', title: $t("Gomma e gesti con la penna"),
    text: $t("La gomma cancella solo dove passi; toccala di nuovo per cancellare il tratto intero. Ancora più veloce: scarabocchia a zig-zag sopra una parola e sparisce. Un tocco con due dita annulla, con tre ripete."),
    hl: [$t("gomma"), $t("scarabocchia a zig-zag"), $t("due dita annulla")], prova: $t("Cancella questo «Ciao» con lo zig-zag, poi riportalo con due dita."),
    ready: (x, y, w, h) => ({ strokes: write('Ciao', x + 30, y + Math.max(4, h * 0.12), Math.min(54, h * 0.55), INK, 3).strokes }),
    where: $t("Dove: barra della nota · Si spegne: gesti con la penna in Impostazioni > Scrivere a mano; gesti con le dita in Impostazioni > Scrivere a mano > Gesti con le dita") },
  { part: 0, shot: 'lazo', title: $t("Il lazo"),
    text: $t("Disegna un giro attorno a ciò che vuoi prendere. Poi spostalo, copialo o cambiagli colore. Dal gruppo Scrittura puoi allineare le righe storte o riscriverle in bella con il tuo carattere."),
    hl: [$t("spostalo, copialo o cambiagli colore"), $t("allineare"), $t("riscriverle in bella")], prova: $t("Cerchia questo «Ciao» con il lazo e spostalo."),
    ready: (x, y, w, h) => ({ strokes: write('Ciao', x + 30, y + Math.max(4, h * 0.12), Math.min(54, h * 0.55), '#6b4fa0', 3).strokes }),
    where: $t("Dove: lazo nella barra della nota · Si regola: «Il mio carattere» in Impostazioni > Funzioni. Dopo ogni riscrittura c’è «Torna com’era».") },
  { part: 0, shot: 'forme', title: $t("Forme e frecce"),
    text: $t("Disegna una forma e tieni ferma la penna un attimo: diventa precisa. Un cerchio tremolante diventa un cerchio, una linea con la punta una freccia, una fila di trattini una linea tratteggiata. Per misurare ci sono righello, squadra e goniometro."),
    hl: [$t("tieni ferma la penna"), $t("linea tratteggiata")], prova: $t("Disegna un triangolo e tieni ferma la penna."),
    where: $t("Dove: a mano libera ovunque, o pulsante Forme nella barra · Si regola: Impostazioni > Strumenti e forme") },
  { part: 0, shot: 'inserisci', title: $t("Post-it, immagini, link e promemoria"),
    text: $t("Dal pulsante Inserisci aggiungi post-it, adesivi, immagini, link a siti e video e la tua firma. Un promemoria è un segno sulla pagina, come «manca slide 13»: lo ritrovi nell’elenco e, se vuoi, ti avvisa."),
    hl: [$t("Inserisci"), $t("promemoria")], prova: $t("Attacca un post-it qui e scrivici sopra."),
    where: $t("Dove: Inserisci nella barra della nota · Si spegne: gli avvisi in Impostazioni > Funzioni > Promemoria e avvisi") },
  { part: 0, shot: 'importa', title: $t("PDF, libri e fogli scansionati"),
    text: $t("Importa PDF, e-book, Word e PowerPoint e scrivi sopra come su carta. Il testo del PDF si seleziona per evidenziarlo o copiarlo. Con Scansiona fogli fotografi una pagina vera: l’app la raddrizza e toglie le ombre."),
    hl: [$t("Importa"), $t("si seleziona"), $t("Scansiona fogli")], prova: $t("Sottolinea questa riga e scrivi un commento a fianco."),
    ready: (x, y, w) => ({ items: [item({ type: 'sticky', plain: true, x: x + 24, y: y + 62, w: w - 48, h: 30, fs: 17, tc: INK, color: 'transparent', text: $t("La cellula è l’unità più piccola di un essere vivente.") })] }),
    where: $t("Dove: pulsante + > Importa file o Scansiona fogli · Si regola: spazio ai margini con «Allarga la pagina»") },
  { part: 0, shot: 'pagine', title: $t("Pagine, fogli e livelli"),
    text: $t("Scegli il foglio che vuoi: righe, quadretti, puntini, Cornell, pentagramma o pagina infinita. Dalle miniature aggiungi, sposti e duplichi le pagine. I livelli tengono separate le cose, per esempio la traccia e le tue risposte."),
    hl: [$t("foglio"), $t("miniature"), $t("livelli")], prova: $t("Dalle miniature aggiungi una pagina a quadretti dopo questa."),
    where: $t("Dove: miniature delle pagine (il + inserisce una pagina con il foglio che vuoi) · Si regola: il foglio delle note nuove in Impostazioni > Scrivere a mano") },
  // ---- Calcolare ----
  { part: 1, shot: 'calcoli', title: $t("Calcoli a mano"),
    text: $t("Scrivi un calcolo con «=» e fermati un attimo: il risultato arriva con la tua grafia. Frazioni e potenze restano esatte, mai «circa»: tocca il pulsante accanto per passare da 1/3 a 0,3333."),
    hl: [$t("«=»"), $t("con la tua grafia")], prova: $t("Scrivi 3/6 = e aspetta."),
    where: $t("Dove: ogni pagina a mano · Si spegne: Impostazioni > Funzioni > Calcoli e tabelle (anche risultato in frazione o in numero)") },
  { part: 1, shot: 'risolvi', title: $t("Equazioni e Risolvi"),
    text: $t("Quando scrivi un’equazione e ti fermi compare Risolvi. Scegli «Solo il risultato» oppure «Passo per passo»: un passaggio alla volta, provi da solo e poi controlli. Per tutto il resto c’è la calcolatrice: derivate, integrali, limiti, matrici."),
    hl: [$t("Risolvi"), $t("«Passo per passo»"), $t("calcolatrice")], prova: $t("Scrivi 2x + 3 = 7 e tocca Risolvi."),
    where: $t("Dove: sopra l’equazione, o lazo > Studia > Risolvi; calcolatrice nella barra · Si spegne: «Risolvi mentre scrivi» in Impostazioni > Funzioni") },
  { part: 1, shot: 'grafici', title: $t("Grafici e piano cartesiano"),
    text: $t("Scrivi y = x² e tocca Risolvi: compare il grafico. Oppure prendi gli assi da Forme, con 1, 2 o 4 quadranti, e disegnaci sopra a mano o metti i punti da una tabella di valori."),
    hl: [$t("y = x²"), $t("assi")], prova: $t("Disegna la retta y = x su questo piano."),
    ready: (x, y, w, h) => ({ items: [item({ type: 'plane', x: x + w / 2 - Math.min(w - 40, h * 1.3 - 70) / 2, y: y + 48, w: Math.min(w - 40, h * 1.3 - 70), h: h - 64, plane: { quad: 4, data: false, xMax: 5, yMax: 5, xLabel: 'x', yLabel: 'y', pts: [], line: false, color: '#2a4a7f', fns: [] } as unknown as PageItem['plane'] })] }),
    where: $t("Dove: Forme > Grafico, o Risolvi su una funzione · Si regola: quadranti e griglia nelle opzioni di Forme") },
  { part: 1, shot: 'tabelle', title: $t("Tabelle dalla scrittura"),
    text: $t("Scrivi dei valori in righe e colonne, per esempio x | y: l’app li riconosce e propone «Trasforma in tabella». Con i numeri nelle prime due colonne c’è anche «Fai il grafico»."),
    hl: [$t("x | y"), $t("«Trasforma in tabella»"), $t("«Fai il grafico»")], prova: $t("Scrivi tre righe di x e y separate da una linea."),
    where: $t("Dove: ogni pagina a mano; la tabella si modifica col lazo · Si spegne: Impostazioni > Funzioni > Calcoli e tabelle. «Torna com’era» riporta la scrittura.") },
  // ---- Studiare ----
  { part: 2, shot: 'registra', title: $t("Registra la lezione"),
    text: $t("Tocca il microfono e scrivi come sempre: ogni tratto ricorda il suo momento. Tocca «Segna» per i punti importanti. Riascoltando, tocca una parola e senti cosa si diceva mentre la scrivevi."),
    hl: [$t("microfono"), $t("«Segna»"), $t("tocca una parola")], prova: $t("Registra cinque secondi mentre scrivi il tuo nome, poi toccalo."),
    where: $t("Dove: microfono nella barra della nota · Si regola: qualità e voce più chiara in Impostazioni > Funzioni > Registrazioni") },
  { part: 2, title: $t("Trascrizione e riassunto"),
    art: (x, y, w, h) => {
      // The sound of the lesson → the text, written by the app.
      const ww = w * (w > 500 ? 0.38 : 0.26), cy = y + h / 2;
      const wav: P[] = Array.from({ length: 70 }, (_, i) => [x + 10 + (i * ww) / 70, cy + Math.sin(i * 1.3) * (4 + 34 * Math.abs(Math.sin(i * 0.09) * Math.cos(i * 0.27)))]);
      const tx = x + ww + (w > 500 ? 110 : 76), tw = w - (tx - x);
      return { strokes: [stroke(wav, '#9b3b33', 2, 'pen', false), ...arrow([x + ww + 14, cy], [tx - 14, cy], -14, '#a86f12')],
        items: [item({ type: 'sticky', x: tx, y: y + 10, w: tw, h: h - 20, color: '#fdf6f4', fs: w > 500 ? 15 : 11.5, tc: INK,
          text: $t("«La mitosi è la divisione della cellula in due cellule figlie uguali…»\n\nRiassunto: mitosi = due cellule uguali; meiosi = gameti.") })] };
    },
    text: $t("La registrazione diventa testo, anche dal vivo mentre registri. Poi un tocco fa il riassunto della lezione. Tutto sul dispositivo: il modello si scarica una volta sola."),
    hl: [$t("testo"), $t("dal vivo"), $t("riassunto")], prova: $t("Leggi ad alta voce questa frase mentre registri e guarda il testo comparire."),
    where: $t("Dove: lettore della registrazione · Si scarica e si spegne: Impostazioni > Funzioni > Trascrizione") },
  { part: 2, shot: 'chiedi', title: $t("Chiedi alle tue note"),
    text: $t("Fai una domanda nella ricerca e tocca «Chiedi all’IA». La risposta usa solo i tuoi appunti, i PDF e le lezioni trascritte, e dice da dove viene: tocca [1] e si apre la pagina giusta."),
    hl: [$t("«Chiedi all’IA»"), $t("solo i tuoi appunti"), $t("[1]")], prova: $t("Chiedi: che cosa c’è nella prima pagina della guida?"),
    where: $t("Dove: ricerca della schermata iniziale, o menu della nota in alto a destra > Studia · Si scarica e si spegne: Impostazioni > Funzioni > Intelligenza artificiale") },
  { part: 2, shot: 'studia', title: $t("Riassumi, spiega, traduci"),
    text: $t("Cerchia una parte con il lazo e tocca «Studia» (il libro aperto): Riassumi, Spiegami o Traduci. Il risultato si aggiunge alla nota o si copia."),
    hl: [$t("Studia"), $t("Riassumi"), $t("Spiegami"), $t("Traduci")], prova: $t("Seleziona questa frase e traducila."),
    ready: (x, y, w) => ({ items: [item({ type: 'sticky', plain: true, x: x + 24, y: y + 62, w: w - 48, h: 30, fs: 17, tc: INK, color: 'transparent', text: 'The mitochondria are the powerhouse of the cell.' })] }),
    where: $t("Dove: lazo > Studia; menu della nota in alto a destra > Riassunto della nota · Si spegne: insieme all’IA in Impostazioni > Funzioni") },
  { part: 2, shot: 'flashcard', title: $t("Flashcard, nastro e ripasso"),
    text: $t("Cerchia una parte degli appunti e tocca «Fai una flashcard». Il nastro copre una risposta sulla pagina: toccalo per scoprirla. «Ripassa» ti mostra le carte poco prima che tu le dimentichi; con la data dell’esame i ripassi si concentrano prima di quel giorno."),
    hl: [$t("«Fai una flashcard»"), $t("nastro"), $t("data dell’esame")], prova: $t("Tocca il nastro arancione per vedere il risultato."),
    ready: (x, y, w, h) => { const z = Math.min(46, h * 0.5), yy = y + Math.max(4, h * 0.12); const t = write('6 × 8 = ', x + 30, yy, z, INK, 3); const a = write('48', x + 30 + t.w, yy, z, INK, 3);
      return { strokes: [...t.strokes, ...a.strokes, stroke([[x + 18 + t.w, yy + z * 0.55], [x + 46 + t.w + a.w, yy + z * 0.55]], '#f6b26b', z * 1.05, 'tape', false)] }; },
    where: $t("Dove: pulsante + > Flashcard; il nastro nel portapenne · Si spegne: Impostazioni > Funzioni > Studio") },
  { part: 2, shot: 'quiz', title: $t("Quiz su misura"),
    text: $t("Dalle tue carte, subito, oppure con l’IA da una nota intera. Scegli quante domande, il formato, la difficoltà e su cosa concentrarti. Le domande sbagliate tornano nel ripasso."),
    hl: [$t("con l’IA"), $t("ripasso")], prova: $t("Fai un quiz di tre domande su questa guida."),
    where: $t("Dove: nel mazzo > Quiz, o menu della nota in alto a destra > Studia · Si spegne: insieme all’IA in Impostazioni > Funzioni") },
  { part: 2, shot: 'mappa', title: $t("Mappe mentali"),
    text: $t("In fondo a una nota tocca Mappa: scrivi l’argomento al centro, Tab aggiunge una sotto-idea, Invio un’idea sorella. Le idee si dispongono da sole e si colorano."),
    hl: [$t("Mappa"), $t("Tab"), $t("Invio")], prova: $t("Disegna qui tre idee su quello che studi oggi."),
    where: $t("Dove: «+ Aggiungi» > Mappa, in fondo alla nota") },
  { part: 2, shot: 'orario', title: $t("Orario, timer e statistiche"),
    text: $t("Metti l’orario delle lezioni: la schermata iniziale ti mostra la prossima lezione e apre il quaderno giusto. Il timer di studio fa pomodoro o sequenze tue. Le statistiche contano i giorni di studio di fila e le carte ripassate."),
    hl: [$t("orario delle lezioni"), $t("prossima lezione"), $t("timer di studio"), $t("statistiche")], prova: $t("Scrivi la tua prossima lezione: materia, giorno, ora."),
    where: $t("Dove: Impostazioni > Funzioni > Orario delle lezioni; timer nella barra della nota · Si spegne: ognuno con il suo interruttore in Impostazioni > Funzioni") },
  // ---- Organizzare ----
  { part: 3, shot: 'ricerca', title: $t("Cartelle, etichette e ricerca"),
    text: $t("Metti le note in cartelle, dai loro etichette colorate e la stella alle preferite. La ricerca trova anche la tua scrittura a mano, il testo dei PDF e le parole dette nelle registrazioni, e ti porta al punto giusto."),
    hl: [$t("cartelle"), $t("etichette"), $t("stella"), $t("ricerca")], prova: $t("Scrivi qui una parola strana, poi cercala dalla schermata iniziale."),
    where: $t("Dove: schermata iniziale; etichette dal menu della nota in alto a destra · Si regola: lettura della scrittura in Impostazioni > Funzioni") },
  { part: 3, shot: 'schede', title: $t("Schede e schermo diviso"),
    text: $t("Su tablet e PC le note aperte restano come schede in alto. Apri due note affiancate, per esempio il PDF della lezione e i tuoi appunti, e trascina la barra in mezzo per cambiare le misure."),
    hl: [$t("schede"), $t("affiancate")], prova: $t("Apri questa guida accanto a una tua nota."),
    where: $t("Dove: schede in alto, su tablet e PC") },
  { part: 3, shot: 'dati', title: $t("Al sicuro: backup ed esportazione"),
    text: $t("Fai un backup in un file .zip con cartelle, etichette, registrazioni e PDF. Esporta una nota in PDF, Word o immagine. La cronologia versioni tiene una copia ogni 10 minuti, e la cartella sicura nasconde le note dietro un PIN o l’impronta."),
    hl: [$t("backup"), $t("Esporta"), $t("cronologia versioni"), $t("cartella sicura")], prova: $t("Dal menu in alto a destra esporta questa pagina come immagine."),
    where: $t("Dove: menu della nota in alto a destra > Condividi; Impostazioni > I tuoi dati · Si regola: backup automatici e sincronizzazione in Impostazioni > I tuoi dati") },
  { part: 3, title: $t("Gesti con le dita"),
    text: $t("Pochi gesti da ricordare, tutti modificabili."), hl: [],
    table: [[$t("Gesto"), $t("Cosa fa")], [$t("Due dita che si allargano"), $t("Zoom")], [$t("Tocco con due dita"), $t("Annulla")], [$t("Tocco con tre dita"), $t("Ripeti")], [$t("Forma tenuta ferma"), $t("Diventa perfetta")], [$t("Cerchio con la penna, poi tocco col dito"), $t("Selezione come col lazo")]],
    prova: $t("Fai un segno qui e annullalo con due dita."),
    where: $t("Dove: ogni pagina a mano · Si regola: Impostazioni > Scrivere a mano > Gesti con le dita") },
  { part: 3, shot: 'funzioni', title: $t("Su misura per te"),
    text: $t("Scegli un tema (Salvia è quello di base) o crea il tuo. Decidi cosa sta nella barra degli strumenti e da che lato. In Impostazioni > Funzioni ogni funzione ha il suo interruttore: spegni quello che non usi e lo riaccendi quando vuoi."),
    hl: [$t("tema"), $t("barra degli strumenti"), $t("spegni quello che non usi")], prova: $t("Apri Impostazioni e cambia tema per un minuto."),
    where: $t("Dove: Impostazioni (in alto c’è la ricerca per trovare un’opzione al volo)") },
];

/** What the two map pages point at: a part of the screen (pin number = position in `pins` of the picture) and its chapter. */
const MAPS: { shot: string; title: string; text: string; legend: [string, number][] }[] = [
  { shot: 'home', title: $t("La mappa: la schermata iniziale"), text: $t("Prima di partire, ecco dove sta ogni cosa. Tocca una riga per andare al suo capitolo."),
    legend: [[$t("Cartelle e quaderni"), 0], [$t("Ricerca e «Chiedi alle tue note»"), 14], [$t("Pulsante +: nota, flashcard, importa, scansiona"), 0], [$t("Impostazioni"), 24]] },
  { shot: 'nota', title: $t("La mappa: una nota"), text: $t("E questa è una nota a mano. Ogni numero ha il suo capitolo."),
    legend: [[$t("Annulla e ripeti"), 2], [$t("Portapenne"), 1], [$t("Gomma e lazo"), 2], [$t("Inserisci"), 5], [$t("Microfono"), 12], [$t("Zoom"), 23], [$t("Altro: penna/dito e tutti gli strumenti"), 24], [$t("Menu in alto a destra: Studia, Condividi, Indice"), 15]] },
];

// ---- the pictures (made by scripts/guida-shots.cjs; a missing one simply leaves its place to the text) ----
interface Shot { w: number; h: number; mark?: [number, number, number, number]; pins?: ([number, number] | null)[] }
type Device = 'tablet' | 'phone';
const SHOT_URLS = import.meta.glob('./assets/guida/*/*.jpg', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const SHOT_INFO = import.meta.glob('./assets/guida/shots.json', { import: 'default', eager: true }) as Record<string, Record<Device, Record<string, Shot>>>;
function shotOf(dev: Device, id?: string): { url: string; info: Shot } | null {
  if (!id) return null;
  const info = Object.values(SHOT_INFO)[0] ?? ({} as Record<Device, Record<string, Shot>>);
  for (const d of dev === 'phone' ? (['phone', 'tablet'] as Device[]) : (['tablet'] as Device[])) {
    const url = SHOT_URLS[`./assets/guida/${d}/${id}.jpg`], i = info[d]?.[id];
    if (url && i) return { url, info: i };
  }
  return null;
}
/** Stores the picture in the app's files, so the note keeps it like any image the user puts on a page. */
async function storeShot(url: string): Promise<string | null> {
  try { const { addFile } = await import('./files'); const b = await (await fetch(url)).blob(); return await addFile(b, 'image/jpeg'); } catch { return null; }
}

// ---- page layout ----
interface Layout { dev: Device; W: number; H: number; m: number; title: number; num: number; text: number; small: number; shotH: number; hand: number }
const TABLET: Layout = { dev: 'tablet', W: 800, H: 1131, m: 60, title: 60, num: 118, text: 21, small: 14, shotH: 400, hand: 27 };
const PHONE: Layout = { dev: 'phone', W: 400, H: 800, m: 22, title: 40, num: 64, text: 16, small: 11.5, shotH: 290, hand: 22 };

/** How tall a text will be when it wraps in `w` (a little generous, so it never gets cut). */
function textH(text: string, w: number, fs: number, hand = false) {
  const per = Math.max(8, Math.floor(w / (fs * (hand ? 0.43 : 0.53))));
  const lines = text.split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / per)), 0);
  return Math.ceil(lines * fs * (hand ? 1.1 : 1.36)) + 4;
}
const words = (x: number, y: number, w: number, text: string, o: Partial<PageItem> & { fs: number }) =>
  item({ type: 'sticky', plain: true, color: 'transparent', x, y, w, h: textH(text, w, o.fs, o.font === 'hand'), text, tc: INK, ...o });

type PageOut = { id: string; strokes: Stroke[]; items: PageItem[]; paper?: typeof PAPER | { kind: string; spacing: number; bg: string; line: string; margin: boolean }; title?: string };
const tinted = (bg: string) => ({ kind: 'dots', spacing: 6, bg, line: 'auto', margin: false });

/** The big number of the chapter, drawn with the pen in a light colour at the top right. */
function bigNumber(n: number, L: Layout, color: string): Stroke[] {
  const t = String(n).padStart(2, '0'), probe = write(t, 0, 0, L.num, color, 1);
  return write(t, L.W - L.m - probe.w + 6, L.m - 20, L.num, color, L.dev === 'tablet' ? 7 : 4.5).strokes;
}

/** A picture placed on the page with a pencil frame, and what matters circled in red pen. */
function picture(s: { info: Shot } | null, file: string | null, x: number, y: number, maxW: number, maxH: number) {
  if (!s || !file) return { h: 0, strokes: [] as Stroke[], items: [] as PageItem[], k: 0, x: 0, y: 0 };
  const k = Math.min(maxW / s.info.w, maxH / s.info.h), w = s.info.w * k, h = s.info.h * k, px = x + (maxW - w) / 2;
  const strokes: Stroke[] = [stroke(rect(px - 5, y - 5, w + 10, h + 10), '#9aa5a1', 1.4, 'pencil', false)];
  if (s.info.mark) {
    const [mx, my, mw, mh] = s.info.mark, cx = px + (mx + mw / 2) * k, cy = y + (my + mh / 2) * k;
    strokes.push(stroke(shaky(circle(cx, cy, (mw * k) / 2 + 14, (mh * k) / 2 + 12, -100, 255, 34), 1.2), RED, 2.8, 'pen'));
  }
  return { h: h + 10, strokes, items: [item({ type: 'image', file, x: px, y, w, h })], k, x: px, y };
}

/** The "Prova qui" box: a dashed frame with its label and what to try, plus anything already there to play with. */
function provaBox(c: Chapter, L: Layout, y: number, h: number, color: string) {
  const x = L.m, w = L.W - 2 * L.m;
  const strokes = dashed(poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 4), color, 1.6);
  const items: PageItem[] = [
    words(x + 18, y + 14, w - 36, $t("PROVA QUI"), { fs: L.small, fw: 700, tc: color }),
    words(x + 18, y + 14 + L.small * 1.6, w - 36, c.prova, { fs: L.hand, font: 'hand', tc: GREY }),
  ];
  const r = c.ready?.(x, y + L.small * 1.6 + L.hand * 1.3, w, h - (L.small * 1.6 + L.hand * 1.3));
  return { strokes: [...strokes, ...(r?.strokes ?? [])], items: [...items, ...(r?.items ?? [])] };
}

function chapterPage(c: Chapter, n: number, first: boolean, L: Layout, shot: { s: ReturnType<typeof shotOf>; file: string | null }): PageOut {
  const P = PARTS[c.part], x = L.m, w = L.W - 2 * L.m;
  const strokes: Stroke[] = bigNumber(n, L, P.soft), items: PageItem[] = [];
  let y = L.m - 10;
  items.push(words(x, y, w * 0.7, P.name.toUpperCase(), { fs: L.small, fw: 700, tc: P.ink })); y += L.small * 1.7;
  const tt = words(x, y, w * (L.dev === 'tablet' ? 0.78 : 0.74), c.title, { fs: L.title, font: 'hand', fw: 700 }); items.push(tt); y += tt.h + 8;
  if (first) { const it = words(x, y, w * 0.76, P.intro, { fs: L.hand, font: 'hand', tc: P.ink }); items.push(it); y += it.h + 14; }
  y = Math.max(y, L.m - 20 + L.num + 12); // below the big number
  // The footer first (it sits at the bottom), so the picture and the box share what is left.
  const foot = words(x, 0, w, c.where, { fs: L.small, tc: GREY });
  const footY = L.H - L.m + 10 - foot.h; foot.y = footY;
  strokes.push(stroke([[x, footY - 10], [x + w, footY - 10]], '#c9d0cd', 1.2, 'pencil', false));
  items.push(foot);
  const body = words(x, 0, w, c.text, { fs: L.text, hl: c.hl });
  const minBox = L.dev === 'tablet' ? 210 : 150;
  const free = footY - 24 - y - body.h - 20 - minBox - 16;
  if (c.table) {
    body.y = y; items.push(body); y += body.h + 12;
    const th = c.table.length * (L.text * 1.9);
    items.push(item({ type: 'table', x, y, w, h: th, rows: c.table })); y += th + 20;
  } else {
    if (c.art) {
      const ah = Math.min(L.dev === 'tablet' ? 220 : 150, Math.max(0, free)), r = c.art(x, y, w, ah);
      strokes.push(...r.strokes); items.push(...r.items); y += ah + 18;
    } else {
      const pic = picture(shot.s, shot.file, x, y, w, Math.max(0, Math.min(L.shotH, free)));
      strokes.push(...pic.strokes); items.push(...pic.items); if (pic.h) y += pic.h + 18;
    }
    body.y = y; items.push(body); y += body.h + 16;
  }
  const box = provaBox(c, L, y, Math.max(minBox * 0.7, footY - 24 - y), P.ink);
  strokes.push(...box.strokes); items.push(...box.items);
  return { id: uid(), strokes, items, paper: tinted(P.tint), title: `${n}. ${c.title}` };
}

/** Pins with numbers drawn on a map picture, and the legend: each line opens its chapter. */
function mapPage(m: (typeof MAPS)[number], L: Layout, shot: { s: ReturnType<typeof shotOf>; file: string | null }, chapterPage: (i: number) => string, noteId: string): PageOut {
  const x = L.m, w = L.W - 2 * L.m, strokes: Stroke[] = [], items: PageItem[] = [];
  let y = L.m - 10;
  items.push(words(x, y, w, $t("PRIMA DI INIZIARE"), { fs: L.small, fw: 700, tc: SAGE })); y += L.small * 1.7;
  const tt = words(x, y, w, m.title, { fs: L.title * 0.85, font: 'hand', fw: 700 }); items.push(tt); y += tt.h + 6;
  const tx = words(x, y, w, m.text, { fs: L.text }); items.push(tx); y += tx.h + 14;
  const rowH = L.text * 2.2, legendH = m.legend.length * rowH + 10;
  const pic = picture(shot.s, shot.file, x, y, w, Math.min(L.dev === 'tablet' ? 560 : 420, L.H - L.m - y - legendH - 24));
  strokes.push(...pic.strokes); items.push(...pic.items);
  const pins = shot.s?.info.pins ?? [];
  const pin = (n: number, cx: number, cy: number, r: number) => {
    strokes.push(stroke(circle(cx, cy, r * 0.55, r * 0.55, 0, 360, 16), SAGE, r * 1.1, 'pen', false));
    const d = write(String(n), 0, 0, r * 1.15, '#ffffff', 1);
    strokes.push(...write(String(n), cx - d.w / 2 + r * 0.05, cy - r * 0.58, r * 1.15, '#ffffff', L.dev === 'tablet' ? 2.6 : 2).strokes);
  };
  const r = L.dev === 'tablet' ? 15 : 11;
  pins.forEach((pt, i) => { if (pt && i < m.legend.length && pic.k) pin(i + 1, pic.x + pt[0] * pic.k, pic.y + pt[1] * pic.k, r); });
  y += (pic.h || 0) + 22;
  m.legend.forEach(([label, ch], i) => {
    const cy = y + i * rowH;
    pin(i + 1, x + r, cy + rowH / 2 - 4, r);
    items.push(item({ type: 'link', linkStyle: 'button', x: x + r * 2 + 12, y: cy + 2, w: w - r * 2 - 12, h: rowH - 6, text: `${label} · ${$t("cap.")} ${ch + 1}`, target: { note: noteId, page: chapterPage(ch) }, color: PARTS[CHAPTERS[ch].part].ink, fs: L.text * 0.8 }));
  });
  return { id: uid(), strokes, items, paper: tinted('#f4f6f5'), title: m.title };
}

function coverPage(L: Layout, noteId: string, partPage: (p: number) => string, partNo: (p: number) => number): PageOut {
  const x = L.m, w = L.W - 2 * L.m, strokes: Stroke[] = [], items: PageItem[] = [];
  let y = L.m;
  items.push(words(x, y, w, $t("Note · guida di avvio"), { fs: L.hand, font: 'hand', tc: SAGE })); y += L.hand * 1.3;
  const big = words(x, y, w, $t("Iniziamo!"), { fs: L.title * 1.9, font: 'hand', fw: 700 }); items.push(big);
  strokes.push(stroke(wave(x, x + Math.min(w, L.title * 1.9 * 4), y + big.h - L.title * 0.35, 3, 3), '#f3e3a3', L.dev === 'tablet' ? 22 : 14, 'highlighter'));
  y += big.h + 12;
  const intro = words(x, y, w, $t("Questa guida è un quaderno: venticinque capitoli, uno per funzione, in quattro parti. Leggili in ordine o salta dove ti serve. Tutto quello che scrivi qui sopra puoi cancellarlo."), { fs: L.text }); items.push(intro); y += intro.h + 26;
  const rowH = L.dev === 'tablet' ? 92 : 64;
  PARTS.forEach((p, i) => {
    const cy = y + i * rowH;
    items.push(words(x, cy, w * 0.7, `${i + 1} · ${p.name}`, { fs: L.title * 0.8, font: 'hand', fw: 700, tc: p.ink }));
    items.push(words(x + 4, cy + L.title * 0.8 * 1.05, w * 0.62, `${$t("da pagina")} ${partNo(i)}`, { fs: L.small, tc: GREY }));
    items.push(item({ type: 'link', linkStyle: 'button', x: x + w * 0.66, y: cy + 8, w: w * 0.34, h: 36, text: $t("Vai"), target: { note: noteId, page: partPage(i) }, color: p.ink, fs: L.text * 0.85 }));
    strokes.push(stroke([[x, cy + rowH - 12], [x + w, cy + rowH - 12]], '#d9ddd9', 1.1, 'pencil', false));
  });
  y += PARTS.length * rowH + 20;
  const note = item({ type: 'sticky', x: x + (L.dev === 'tablet' ? w * 0.3 : 6), y, w: L.dev === 'tablet' ? w * 0.62 : w - 12, h: L.dev === 'tablet' ? 96 : 86, color: '#fff3a3', rot: -1.5, fs: L.text * 0.82,
    text: $t("La penna, il dito o il mouse: funziona con tutti e tre. Su ogni pagina c’è un riquadro «Prova qui».") });
  items.push(note);
  strokes.push(...doodle.bulb(x, y + 6, L.dev === 'tablet' ? 70 : 46));
  // A notebook drawn with the pen at the top right: it is also what the guide's card shows in the list.
  const bd = L.dev === 'tablet' ? 150 : 84;
  strokes.push(...doodle.book(L.W - L.m - bd, L.m + 6, bd, SAGE), ...doodle.star(L.W - L.m - bd * 0.35, L.m - 4, bd * 0.3));
  return { id: uid(), strokes, items, paper: tinted('#fffdf7'), title: $t("Iniziamo!") };
}

function closingPage(L: Layout): PageOut {
  const x = L.m, w = L.W - 2 * L.m, items: PageItem[] = [];
  let y = L.m + 40;
  const big = words(x, y, w, $t("Ora tocca a te!"), { fs: L.title * 1.5, font: 'hand', fw: 700 }); items.push(big); y += big.h + 14;
  const t = words(x, y, w, $t("Questa guida resta in cima alla schermata iniziale finché vuoi. Quando non ti serve più spostala nel cestino: la ritrovi in Impostazioni > Aiuto > Guida di avvio. Dopo ogni aggiornamento le novità ti aspettano all’apertura."), { fs: L.text });
  items.push(t); y += t.h + 30;
  const d = L.dev === 'tablet' ? 120 : 80;
  return { id: uid(), strokes: [...doodle.check(L.W / 2 - d / 2, y, d, SAGE), stroke(wave(x, x + w, y + d + 40, 4, 8), '#c9d0cd', 2, 'pencil')], items, paper: tinted('#fffdf7'), title: $t("Ora tocca a te!") };
}

/** The guide note, laid out for this device. Pictures are stored in the app's files first. */
export async function guideNote(dev: Device = isPhone() ? 'phone' : 'tablet'): Promise<Note> {
  const L = dev === 'phone' ? PHONE : TABLET, noteId = uid(), now = Date.now();
  const files = new Map<string, string | null>();
  const take = async (id?: string) => { const s = shotOf(dev, id); if (s && !files.has(s.url)) files.set(s.url, await storeShot(s.url)); return { s, file: s ? files.get(s.url) ?? null : null }; };
  // Page ids first: the cover and the maps link to them.
  const firstOfPart = PARTS.map((_, p) => CHAPTERS.findIndex((c) => c.part === p));
  const pages: PageOut[] = [];
  const chapterPages: PageOut[] = [];
  for (let i = 0; i < CHAPTERS.length; i++) chapterPages.push(chapterPage(CHAPTERS[i], i + 1, firstOfPart.includes(i), L, await take(CHAPTERS[i].shot)));
  const before = 1 + MAPS.length;
  pages.push(coverPage(L, noteId, (p) => chapterPages[firstOfPart[p]].id, (p) => before + firstOfPart[p] + 1));
  for (const m of MAPS) pages.push(mapPage(m, L, await take(m.shot), (i) => chapterPages[i].id, noteId));
  pages.push(...chapterPages, closingPage(L));
  const block = { id: uid(), type: 'ink', paper: tinted('#fffdf7'), format: dev === 'phone' ? 'custom' : 'A4', ...(dev === 'phone' ? { custom: { w: 105, h: 210 } } : {}), landscape: false,
    layers: [{ id: 'base', name: $t("Livello 1"), visible: true, opacity: 1 }], activeLayer: 'base', pages } as unknown as Block;
  return { id: noteId, title: $t("Guida di Note"), blocks: [block], tags: [], color: 'none', pinned: true, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 } as unknown as Note;
}

/** A phone: the narrow pages read better there (the side of the screen, not the device, decides). */
export function isPhone() { try { return Math.min(screen.width, screen.height) < 600; } catch { return false; } }

const KEY = 'guideNote';
/** Only once, on the very first launch of the app (no notes yet). Returns the guide's id. */
export async function makeWelcomeNote(): Promise<string | null> {
  try { if (localStorage.getItem('welcomeNote')) return localStorage.getItem(KEY); localStorage.setItem('welcomeNote', '1'); } catch { return null; }
  try { if (await db.notes.count()) return null; } catch { /* make it anyway */ }
  return openGuide(false);
}
/** The guide: the one already there (not in the bin), or a new one. Opens it when asked. */
export async function openGuide(open = true): Promise<string> {
  let id: string | null = null;
  try { id = localStorage.getItem(KEY); } catch { /* ignore */ }
  const have = id ? await db.notes.get(id).catch(() => undefined) : undefined;
  if (!have || have.deletedAt) {
    const n = await guideNote();
    await saveNote(n);
    id = n.id;
    try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  }
  if (open) dispatchEvent(new CustomEvent('open-link', { detail: { note: id } }));
  return id!;
}

// ---- for the guide's pictures (scripts/guida-shots.cjs): a note with a little of everything, written by hand ----
export function demoNote(): Note {
  const now = Date.now(), s: Stroke[] = [];
  const blu = '#2a4a7f', verde = '#2b7a68';
  s.push(...write('Ciao!', 70, 60, 80, verde, 4.6).strokes);
  s.push(stroke(wave(60, 290, 150, 3, 3), '#ffe066', 20, 'highlighter'));
  const a = write('12 × 4 = ', 70, 220, 46, blu, 3.2); s.push(...a.strokes, ...write('48', 70 + a.w, 220, 46, verde, 3.2).strokes);
  const b = write('3/6 = ', 70, 310, 46, INK, 3.2); s.push(...b.strokes, ...write('1/2', 70 + b.w, 310, 46, verde, 3.2).strokes);
  s.push(stroke(circle(560, 120, 62, 62, 0, 360, 40), blu, 2.6, 'pen', false));
  s.push(stroke(poly([[650, 190], [700, 80], [750, 190], [650, 190]]), '#9b3b33', 2.6, 'pen', false));
  s.push(...arrow([420, 300], [600, 300], -20, '#b07a1f'));
  const t = write('6 × 8 = ', 70, 420, 46, INK, 3); const r = write('48', 70 + t.w, 420, 46, INK, 3);
  s.push(...t.strokes, ...r.strokes, stroke([[58 + t.w, 445], [86 + t.w + r.w, 445]], '#f6b26b', 48, 'tape', false));
  const items: PageItem[] = [
    item({ type: 'plane', x: 420, y: 380, w: 320, h: 240, plane: { quad: 4, data: false, xMax: 3, yMax: 9, xLabel: 'x', yLabel: 'y', pts: [], line: false, color: blu,
      fns: [{ expr: 'x^2', tex: 'x^2', color: '#2a4a7f', segs: [Array.from({ length: 61 }, (_, i) => { const x = -3 + i * 0.1; return [+x.toFixed(2), +(x * x).toFixed(4)] as [number, number]; })] }] } as unknown as PageItem['plane'] }),
    item({ type: 'table', x: 70, y: 520, w: 280, h: 150, rows: [['x', 'y'], ['1', '1'], ['2', '4'], ['3', '9']] }),
    sticky(70, 720, 300, 110, '#fff3a3', 'Ripassare per giovedì: capitolo 4 e gli esercizi 12–15.', -2),
  ];
  const ink = { id: uid(), type: 'ink', paper: tinted('#fffdf7'), format: 'A4', landscape: false, layers: [{ id: 'base', name: $t("Livello 1"), visible: true, opacity: 1 }], activeLayer: 'base',
    pages: [{ id: uid(), strokes: s, items }, { id: uid(), strokes: write('2 + 3 = 5', 80, 120, 46, blu, 3).strokes, items: [] }, { id: uid(), strokes: [], items: [] }] } as unknown as Block;
  const nodes: MindNode[] = [{ id: 'r', text: 'Rivoluzione francese', parent: null }, { id: 'a', text: 'Cause', parent: 'r', color: '#2a4a7f' }, { id: 'b', text: 'Fasi', parent: 'r', color: '#2b7a68' },
    { id: 'c', text: 'Personaggi', parent: 'r', color: '#9b3b33' }, { id: 'd', text: 'Conseguenze', parent: 'r', color: '#b07a1f' }, { id: 'e', text: 'Debito pubblico', parent: 'a' }, { id: 'f', text: 'Robespierre', parent: 'c' }];
  return { id: uid(), title: 'Biologia: la cellula', blocks: [ink, { id: uid(), type: 'mind', nodes } as Block], tags: ['biologia'], color: 'none', pinned: false, createdAt: now - 1, updatedAt: now - 1, deletedAt: null, dirty: 1 } as unknown as Note;
}
if (import.meta.env.MODE === 'test') (globalThis as Record<string, unknown>).__guide = { demoNote, guideNote, openGuide, saveNote };
