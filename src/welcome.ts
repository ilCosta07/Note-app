// 1.9.03: the very first time the app is opened a "Benvenuto" note is made by itself. It shows, with the app's
// own blocks (coloured titles, a mind map, a checklist to try things, a table of gestures), everything the app
// can do and where to arrange and personalise it. It is an ordinary note: change it or throw it away.
import { db, saveNote, uid, type Block, type MindNode, type Note } from './db';
import { $t } from './i18n';

const C = { green: '#2f8f6a', blue: '#3d6fd1', orange: '#d0782f', purple: '#8a5cc9', red: '#c94f5a', teal: '#2c8c97' };
const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const title = (emoji: string, text: string, color: string): Block => ({ id: uid(), type: 'text', size: 24, text: `${emoji} ${text}`, html: `<div><b><span style="color: ${color}">${emoji} ${esc(text)}</span></b></div>` });
const para = (text: string): Block => ({ id: uid(), type: 'text', text, html: `<div>${esc(text)}</div>` });
/** A list whose items start with a word in bold ("Nome: spiegazione"). */
const list = (items: [string, string][], color: string): Block => ({
  id: uid(), type: 'text', text: items.map(([a, b]) => `• ${a}: ${b}`).join('\n'),
  html: `<ul>${items.map(([a, b]) => `<li><b><span style="color: ${color}">${esc(a)}</span></b> — ${esc(b)}</li>`).join('')}</ul>`,
});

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
  for (const [g, col, kids] of groups) { const id = add(g, root, col); kids.forEach((k) => add(k, id, col)); }
  return { id: uid(), type: 'mind', nodes };
}

export function welcomeNote(): Note {
  const now = Date.now();
  const blocks: Block[] = [
    title('👋', $t("Ciao! Ecco come funziona"), C.green),
    para($t("Questa nota te l’ho preparata io: in pochi minuti vedi tutto quello che l’app sa fare e dove sistemarla come piace a te. È una nota come le altre: puoi scriverci, cambiarla o buttarla nel cestino. La guida completa è in Impostazioni → Aiuto.")),
    title('🗺️', $t("Tutto in una mappa"), C.blue),
    para($t("Le sei aree dell’app, con le cose principali di ognuna. Qui sotto le trovi spiegate una per una.")),
    map(),
    title('✅', $t("Prime cose da provare"), C.orange),
    { id: uid(), type: 'checklist', items: [
      $t("Tocca + → Nota rapida e scrivi qualcosa a mano"),
      $t("Disegna un cerchio e tieni ferma la penna: diventa perfetto"),
      $t("Scrivi 12 × 4 = e fermati: il risultato si scrive da solo"),
      $t("Cerchia una parola col lazo e spostala"),
      $t("Importa un PDF dal pulsante + e sottolinealo"),
      $t("Crea una cartella dal menu ⋮ della schermata iniziale"),
      $t("Apri Impostazioni → Aspetto e scegli il tema"),
    ].map((text) => ({ id: uid(), text, done: false })) },
    title('✍️', $t("Scrivere a mano"), C.blue),
    list([
      [$t("Portapenne"), $t("tocca una penna per sceglierla, toccala di nuovo per tipo, colore e spessore; trascinalo dove vuoi")],
      [$t("Gomma, lazo e forme"), $t("nella barra in alto; il lazo sposta, copia, allinea e riscrive in bella col tuo carattere")],
      [$t("Penna o dito"), $t("il primo pulsante della barra decide se il dito scrive o scorre la pagina")],
      [$t("Calcoli"), $t("scrivi un esercizio e fermati: compaiono “Passo per passo” e “Risultato”, frazioni e potenze comprese")],
      [$t("Laser"), $t("per presentare: solo il puntino o con la scia, lunga quanto vuoi")],
    ], C.blue),
    title('🎓', $t("Studiare"), C.green),
    list([
      [$t("Flashcard"), $t("col lazo e il cappello da laureato una parte degli appunti diventa una carta; il ripasso arriva al momento giusto")],
      [$t("Registra la lezione"), $t("il microfono nella barra registra mentre scrivi: toccando una parola senti cosa si diceva")],
      [$t("Orario delle lezioni"), $t("Impostazioni → Funzioni → Orario: all’ora giusta la schermata iniziale apre gli appunti della lezione")],
      [$t("Intelligenza artificiale"), $t("si scarica una volta (Impostazioni → Funzioni) e funziona senza internet: riassunti, quiz, “Chiedi alle tue note”")],
    ], C.green),
    title('🎨', $t("Sistemala come vuoi"), C.red),
    list([
      [$t("Aspetto"), $t("tema chiaro o scuro, colori, carattere e grandezza dei testi")],
      [$t("Scrivere a mano"), $t("mano destra o sinistra, dove si aprono le opzioni della penna, sensibilità della penna")],
      [$t("Strumenti e forme"), $t("cosa tenere nella barra strumenti e come si comportano le forme")],
      [$t("Funzioni"), $t("ogni funzione si accende e si spegne: tieni solo quelle che usi")],
      [$t("I tuoi dati"), $t("backup in un file, sincronizzazione e cestino")],
      [$t("Aiuto"), $t("la guida completa e il tutorial da rifare quando vuoi")],
    ], C.red),
    para($t("Tutto è in Impostazioni (l’ingranaggio in alto), con una ricerca per trovare subito un’opzione. Quello che l’app corregge da sola nella scrittura si riporta sempre com’era con “Torna com’era”.")),
    title('👆', $t("Gesti utili"), C.teal),
    { id: uid(), type: 'table', header: true, rows: [
      [$t("Gesto"), $t("Cosa fa")],
      [$t("Due dita che si allargano"), $t("Ingrandisce la pagina")],
      [$t("Tocco con due dita"), $t("Annulla")],
      [$t("Tocco con tre dita"), $t("Ripeti")],
      [$t("Forma tenuta ferma"), $t("Diventa una forma perfetta")],
      [$t("Tasto della S Pen"), $t("Gomma o lazo al volo (si sceglie nel portapenne)")],
    ] },
    para($t("Buono studio! 📚")),
  ];
  return { id: uid(), title: $t("Benvenuto in Note"), blocks, tags: [], color: 'green', pinned: true, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 } as unknown as Note;
}

/** Only once, on the very first launch of the app. */
export async function makeWelcomeNote() {
  try { if (localStorage.getItem('welcomeNote')) return; localStorage.setItem('welcomeNote', '1'); } catch { return; }
  try { if (await db.notes.count()) return; } catch { /* make it anyway */ }
  await saveNote(welcomeNote());
}
