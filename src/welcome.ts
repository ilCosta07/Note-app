// 1.9.03: the very first time the app is opened a "Benvenuto" note is made by itself. It opens with two
// handwritten pages (a cover with writing, post-its, stickers, a calculation, a graph and tape to try on, then a
// page to practise on), followed by a guide written with the app's own blocks: coloured titles, boxes with tips,
// a map of the app, a checklist, tables. It is an ordinary note: change it or throw it away.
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
    stroke([[to[0] - L * Math.cos(a - 0.5), to[1] - L * Math.sin(a - 0.5)], to, [to[0] - L * Math.cos(a + 0.5), to[1] - L * Math.sin(a + 0.5)]], color, 2.6, 'pen', false)];
};
const star = (cx: number, cy: number, r: number): P[] => Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; });
const heart = (cx: number, cy: number, s: number): P[] => Array.from({ length: 33 }, (_, i) => { const t = (i / 32) * Math.PI * 2; return [cx + s * Math.sin(t) ** 3, cy - (s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]; });

const item = (o: Omit<PageItem, 'id'>): PageItem => ({ id: uid(), ...o });
const sticky = (x: number, y: number, w: number, h: number, color: string, text: string, rot = 0) => item({ type: 'sticky', x, y, w, h, color, text, rot });
const sticker = (x: number, y: number, s: number, name: string, rot = 0) => item({ type: 'sticker', x, y, w: s, h: s, sticker: name, rot });

const PAPER = { kind: 'dots', spacing: 6, bg: '#fffdf7', line: 'auto', margin: false } as const;

/** Page 1: a cover written by hand, with everything a page can hold. */
function cover() {
  const strokes: Stroke[] = [];
  // "Ciao!" big and green, a yellow highlighter under it.
  strokes.push(stroke(wave(60, 330, 168, 3, 3), '#ffe066', 22, 'highlighter'));
  const hi = write('Ciao!', 62, 70, 92, C.green, 5.2);
  strokes.push(...hi.strokes);
  // A calculation written by hand, the result under tape (tap it to see it).
  const calc = write('12 × 4 = ', 70, 300, 46, C.blue, 3.4);
  strokes.push(...calc.strokes);
  const res = write('48', 70 + calc.w, 300, 46, C.blue, 3.4);
  strokes.push(...res.strokes);
  strokes.push(stroke([[60 + calc.w, 326], [100 + calc.w + res.w, 326]], '#9ad1f5', 44, 'tape', false));
  strokes.push(stroke(circle(92 + calc.w + res.w / 2, 323, res.w / 2 + 34, 40, 200, 545, 30), C.red, 2.4, 'pen'));
  // Doodles: a star, a heart, a wavy line to close the top.
  strokes.push(stroke(star(735, 250, 30), '#e0a100', 3, 'pen', false));
  strokes.push(stroke(heart(430, 250, 24), C.red, 2.6, 'pen'));
  strokes.push(stroke(wave(60, 740, 420, 5, 14), '#9aa8b8', 2, 'pencil'));
  // Arrows from the post-its to what they talk about.
  strokes.push(...arrow([560, 330], [400, 325], -30, C.orange));
  strokes.push(...arrow([250, 560], [230, 680], 25, C.purple));
  const items: PageItem[] = [
    sticky(470, 60, 270, 125, '#fff3a3', $t("Questa è una pagina a mano: scrivi con la penna, cancella con la gomma, sposta tutto col lazo. Niente di quello che c’è qui si rompe: prova!"), 2),
    sticker(360, 74, 64, 'smile', -8),
    sticky(560, 285, 210, 115, '#d4f5d0', $t("Scrivi un calcolo e fermati: il risultato arriva da solo. Tocca il nastro azzurro per vedere quello sotto."), -2),
    sticker(40, 450, 56, 'idea'),
    sticky(110, 455, 300, 95, '#cdeffd', $t("Il nastro nasconde le risposte: perfetto per ripassare. Lo trovi nel portapenne (tieni premuta una penna)."), 1),
    item({ type: 'plane', x: 450, y: 455, w: 300, h: 220, plane: { quad: 4, data: false, xMax: 7, yMax: 2, xLabel: 'x', yLabel: 'y', pts: [], line: false, color: C.blue,
      fns: [{ expr: 'sin(x)', tex: '\\sin(x)', color: '#1e88e5', segs: [Array.from({ length: 141 }, (_, i) => { const x = -7 + i * 0.1; return [+x.toFixed(2), +Math.sin(x).toFixed(4)] as [number, number]; })] }] } }),
    sticky(110, 690, 300, 105, '#e6dcff', $t("Grafici, tabelle, post-it, immagini e PDF stanno sulla pagina insieme alla scrittura. Tutto si sposta e si ingrandisce con due dita."), -1),
    sticker(40, 700, 56, 'star', 10),
    item({ type: 'table', x: 450, y: 720, w: 300, h: 150, rows: [[$t("Gesto"), $t("Cosa fa")], [$t("Due dita aperte"), $t("Zoom")], [$t("Tocco con due dita"), $t("Annulla")], [$t("Forma tenuta ferma"), $t("Diventa perfetta")]] }),
    sticky(110, 920, 640, 80, '#ffd6e0', $t("Nella pagina dopo c’è spazio per provare. Più sotto trovi la guida: l’app in dieci minuti, con tutto quello che puoi sistemare come vuoi."), 0),
    sticker(40, 925, 56, 'book', -6),
  ];
  return { id: uid(), strokes, items };
}

/** Page 2: exercises to try, with room to write. */
function practice() {
  const strokes: Stroke[] = [stroke(wave(60, 740, 115, 4, 14), '#b9c6d3', 2, 'pencil')];
  const tasks: [string, string, string][] = [
    ['#fff3a3', '1', $t("Disegna un cerchio e tieni ferma la penna un attimo: diventa un cerchio perfetto.")],
    ['#d4f5d0', '2', $t("Scrivi 3/6 = e fermati: compare 1/2 = 0,5. Con il pulsante accanto passi da frazione a numero.")],
    ['#cdeffd', '3', $t("Scegli il lazo, cerchia quello che hai scritto e trascinalo. Dal menu del lazo puoi anche riscriverlo in bella.")],
    ['#ffe2c2', '4', $t("Tieni premuta una penna nel portapenne: cambi colore, spessore e tipo (stilografica, matita, evidenziatore…).")],
  ];
  const items: PageItem[] = [sticky(60, 40, 680, 50, '#ffffff', $t("✏️ Prova qui: quattro cose da fare in un minuto. Scrivi direttamente su questa pagina."), 0)];
  tasks.forEach(([col, n, t], i) => {
    const y = 150 + i * 240;
    items.push(sticky(60, y, 230, 115, col, `${n}. ${t}`, i % 2 ? 1.5 : -1.5));
    strokes.push(stroke([[320, y + 210], [740, y + 210]], '#d9e1ea', 1.2, 'pencil', false));
  });
  items.push(sticker(680, 1040, 60, 'trophy', 8));
  return { id: uid(), strokes, items };
}

function inkPages(): Block {
  return { id: uid(), type: 'ink', paper: { ...PAPER }, format: 'A4', landscape: false, layers: [{ id: 'base', name: $t("Livello 1"), visible: true, opacity: 1 }], activeLayer: 'base', pages: [cover(), practice()] } as unknown as Block;
}

// ---------- the guide, with the text blocks ----------
const title = (emoji: string, text: string, color: string): Block => ({ id: uid(), type: 'text', size: 21, text: `${emoji} ${text}`, html: `<div><b><span style="color: ${color}">${emoji} ${esc(text)}</span></b></div>` });
const para = (text: string): Block => ({ id: uid(), type: 'text', text, html: `<div>${esc(text)}</div>` });
/** A coloured box with a tip ("Lo sapevi?"). */
const tip = (head: string, text: string, bg: string): Block => ({ id: uid(), type: 'text', text: `${head} ${text}`, html: `<div style="background-color: ${bg}"><b>${esc(head)}</b> ${esc(text)}</div>` });
/** A list whose items start with a word in bold ("Nome — spiegazione"). */
const list = (items: [string, string][], color: string): Block => ({
  id: uid(), type: 'text', text: items.map(([a, b]) => `• ${a}: ${b}`).join('\n'),
  html: `<ul>${items.map(([a, b]) => `<li><b><span style="color: ${color}">${esc(a)}</span></b> — ${esc(b)}</li>`).join('')}</ul>`,
});
/** Numbered steps. */
const steps = (items: string[]): Block => ({ id: uid(), type: 'text', text: items.map((t, i) => `${i + 1}. ${t}`).join('\n'), html: `<ol>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` });

function map(): Block {
  const nodes: MindNode[] = [];
  const add = (text: string, parent: string | null, color?: string) => { const id = uid(); nodes.push({ id, text, parent, color }); return id; };
  const root = add($t("Note"), null);
  const groups: [string, string, string[]][] = [
    [$t("Scrivere a mano"), C.blue, [$t("Portapenne"), $t("Gomma, lazo, forme"), $t("Righello e goniometro"), $t("Riscrivi in bella")]],
    [$t("Studiare"), C.green, [$t("Flashcard e ripasso"), $t("Quiz"), $t("Timer di studio"), $t("Orario delle lezioni")]],
    [$t("IA sul dispositivo"), C.purple, [$t("Calcoli passo per passo"), $t("Chiedi alle tue note"), $t("Riassunti"), $t("Trascrizione delle lezioni")]],
    [$t("Organizzare"), C.orange, [$t("Cartelle e quaderni"), $t("Etichette e colori"), $t("Ricerca anche nella scrittura"), $t("Note per data")]],
    [$t("File"), C.teal, [$t("PDF, Word, e-book"), $t("Esporta e condividi"), $t("Backup")]],
    [$t("Personalizzare"), C.red, [$t("Tema e colori"), $t("Barra strumenti"), $t("Gesti"), $t("Lingua")]],
  ];
  // Two levels only (centre + six areas, each with its two key words): short enough to read without scrolling
  // sideways on a phone; the details are in the sections below.
  for (const [g, col, kids] of groups) add(`${g}: ${kids.slice(0, 2).join(', ').toLowerCase()}`, root, col);
  return { id: uid(), type: 'mind', nodes };
}

export function welcomeNote(): Note {
  const now = Date.now();
  const blocks: Block[] = [
    inkPages(),
    title('👋', $t("Benvenuto! L’app in dieci minuti"), C.green),
    para($t("Sopra ci sono due pagine scritte a mano: sono vere, puoi scriverci, cancellare e spostare tutto. Qui sotto trovi la guida rapida: cosa sa fare l’app e dove sistemarla come piace a te. È una nota come le altre: cambiala o buttala nel cestino quando vuoi.")),
    tip('💡', $t("Tutto si può spegnere: ogni funzione ha il suo interruttore in Impostazioni → Funzioni, e quello che l’app corregge da sola nella scrittura si riporta sempre com’era con “Torna com’era”."), '#e8f5ef'),
    title('🗺️', $t("Tutto in una mappa"), C.blue),
    para($t("Le sei aree dell’app con le cose principali di ognuna; più sotto sono spiegate una per una. Tocca un’idea per aggiungerne altre: anche questa mappa è tua.")),
    map(),
    title('🚀', $t("Il primo quaderno in tre passi"), C.orange),
    steps([
      $t("Tocca + nella schermata iniziale e scegli “Nota rapida” (scrivi subito) oppure “Altro foglio o modello…” per righe, quadretti, puntini, formato e colore della carta."),
      $t("Dal menu ⋮ crea una cartella per ogni materia: con colore e copertina diventa un quaderno. Tieni premuta una nota per spostarla."),
      $t("Imposta l’orario delle lezioni (Impostazioni → Funzioni → Orario): all’ora giusta la schermata iniziale ti propone il quaderno della lezione."),
    ]),
    { id: uid(), type: 'checklist', items: [
      $t("Scrivi qualcosa a mano in una Nota rapida"),
      $t("Disegna un cerchio e tieni ferma la penna"),
      $t("Scrivi 12 × 4 = e fermati"),
      $t("Cerchia una parola col lazo e spostala"),
      $t("Importa un PDF dal pulsante + e sottolinealo"),
      $t("Crea una cartella dal menu ⋮"),
      $t("Scegli il tema in Impostazioni → Aspetto"),
    ].map((text) => ({ id: uid(), text, done: false })) },
    title('✍️', $t("Scrivere a mano"), C.blue),
    list([
      [$t("Portapenne"), $t("tocca una penna per sceglierla, toccala di nuovo per tipo, colore e spessore; i colori usati di recente restano a portata di mano; trascinalo dove ti è comodo")],
      [$t("Penna o dito"), $t("il primo pulsante della barra decide se il dito scrive o scorre la pagina; la S Pen scrive sempre")],
      [$t("Gomma"), $t("cancella una parte o tutto il tratto; con il tasto della S Pen diventa gomma al volo")],
      [$t("Lazo"), $t("sposta, copia, ridimensiona, cambia colore, allinea e riscrive in bella con il tuo carattere")],
      [$t("Forme"), $t("una forma tenuta ferma diventa perfetta: cerchi, poligoni, frecce, assi cartesiani, solidi")],
      [$t("Righello, squadra e goniometro"), $t("dal menu ⋯ della barra: la penna segue il bordo")],
      [$t("Laser"), $t("per presentare: solo il puntino o con la scia, lunga quanto vuoi")],
    ], C.blue),
    tip('🔢', $t("Calcoli scritti a mano: scrivi l’esercizio e fermati. I calcoli con i numeri sono esatti e immediati (anche frazioni, potenze e il puntino per moltiplicare); per equazioni e funzioni compaiono “Passo per passo” e “Risultato”."), '#eef3fd'),
    title('🎓', $t("Studiare"), C.green),
    list([
      [$t("Flashcard"), $t("col lazo e il cappello da laureato una parte degli appunti diventa una carta; il ripasso arriva al momento giusto")],
      [$t("Nastro"), $t("copre le risposte sulla pagina: tocca per scoprirle, come nella pagina qui sopra")],
      [$t("Registra la lezione"), $t("il microfono nella barra registra mentre scrivi: toccando una parola senti cosa si diceva in quel momento")],
      [$t("Timer di studio"), $t("dal menu ⋮: sessioni con le pause, e il conto del tempo studiato")],
      [$t("Orario delle lezioni"), $t("come Google Calendar: tocca un’ora libera per aggiungere una lezione, trascinala per spostarla")],
    ], C.green),
    title('🤖', $t("Intelligenza artificiale, tutta sul dispositivo"), C.purple),
    list([
      [$t("Chiedi alle tue note"), $t("scrivi una domanda nella ricerca: risponde citando nota, pagina e minuto della registrazione")],
      [$t("Riassunti, quiz e flashcard"), $t("dal menu della nota o dal pannello della registrazione")],
      [$t("Trascrizione"), $t("le lezioni registrate diventano testo, anche mentre registri")],
      [$t("Calcoli passo per passo"), $t("spiega i passaggi degli esercizi scritti a mano")],
    ], C.purple),
    tip('🔒', $t("Si scarica una volta sola (Impostazioni → Funzioni → Intelligenza artificiale) e poi funziona senza internet: le tue note non escono mai dal dispositivo. Quando il modello è pronto, l’app te lo dice con un breve tutorial."), '#f2ecfb'),
    title('🗂️', $t("Organizzare e ritrovare"), C.orange),
    list([
      [$t("Cartelle e quaderni"), $t("con sottocartelle, colore e copertina")],
      [$t("Etichette, preferiti e colori"), $t("dal menu ⋮ di ogni nota")],
      [$t("Ricerca"), $t("trova le parole anche nella scrittura a mano, nei PDF e nelle registrazioni trascritte")],
      [$t("Vista per data"), $t("il calendario nella schermata iniziale mostra le note giorno per giorno")],
      [$t("File"), $t("importa PDF, Word, PowerPoint, e-book e immagini; esporta in PDF, immagine o testo")],
    ], C.orange),
    title('🎨', $t("Sistemala come vuoi"), C.red),
    { id: uid(), type: 'table', header: true, rows: [
      [$t("Dove"), $t("Cosa trovi")],
      [$t("Aspetto"), $t("tema chiaro o scuro, colori, lingua, grandezza dei testi, schermata iniziale")],
      [$t("Scrivere a mano"), $t("penna o dito, mano destra o sinistra, tasto della S Pen, gesti, nota rapida")],
      [$t("Strumenti e forme"), $t("cosa tenere nella barra, come lavora il lazo, aiuti per le forme")],
      [$t("Funzioni"), $t("IA, trascrizione, orario, calcoli e le altre: ognuna si accende e si spegne")],
      [$t("I tuoi dati"), $t("backup in un file, cartella sicura, blocco dell’app")],
      [$t("Aiuto"), $t("la guida completa, il tutorial da rifare e le novità")],
    ] },
    para($t("Tutto è in Impostazioni, con una ricerca in alto per trovare subito un’opzione.")),
    tip('💾', $t("Fai ogni tanto un backup (Impostazioni → I tuoi dati): un solo file con note, cartelle, etichette e file, da tenere al sicuro o da portare su un altro dispositivo."), '#fdf1e4'),
    title('👆', $t("Gesti utili"), C.teal),
    { id: uid(), type: 'table', header: true, rows: [
      [$t("Gesto"), $t("Cosa fa")],
      [$t("Due dita che si allargano"), $t("Ingrandisce la pagina")],
      [$t("Tocco con due dita"), $t("Annulla")],
      [$t("Tocco con tre dita"), $t("Ripeti")],
      [$t("Forma tenuta ferma"), $t("Diventa una forma perfetta")],
      [$t("Tasto della S Pen"), $t("Gomma o lazo al volo (si sceglie nel portapenne)")],
      [$t("Ctrl+Z / Ctrl+Y sul PC"), $t("Annulla e ripeti")],
    ] },
    tip('📚', $t("Buono studio! Se qualcosa non ti è chiaro, in Impostazioni → Aiuto c’è la guida completa con la ricerca."), '#e8f5ef'),
  ];
  return { id: uid(), title: $t("Benvenuto in Note"), blocks, tags: [], color: 'none', pinned: true, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 } as unknown as Note;
}

/** Only once, on the very first launch of the app. */
export async function makeWelcomeNote() {
  try { if (localStorage.getItem('welcomeNote')) return; localStorage.setItem('welcomeNote', '1'); } catch { return; }
  try { if (await db.notes.count()) return; } catch { /* make it anyway */ }
  await saveNote(welcomeNote());
}
