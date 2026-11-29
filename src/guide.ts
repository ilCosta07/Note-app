// The guide to every function of the app: shown in Settings → Aiuto and used for the printable summary.
export interface GuideItem { t: string; d: string }
export interface GuideSection { title: string; items: GuideItem[] }

export const GUIDE: GuideSection[] = [
  { title: 'Creare e importare', items: [
    { t: 'Nota rapida', d: 'Pulsante + → Nota rapida: una nota a mano con il tuo foglio preferito, pronta in un tocco. Il foglio si sceglie in Impostazioni → Penna e scrittura → Nota rapida.' },
    { t: 'Checklist', d: 'Pulsante + → Checklist. Invio aggiunge una voce, Cancella su una voce vuota la toglie; le voci fatte scendono in fondo.' },
    { t: 'Nuova nota…', d: 'Pulsante + → Nuova nota: a mano con un altro formato e foglio, di testo, da modello (lista della spesa, diario, verbale, lezione…) o agenda con anno, mesi e settimane collegati.' },
    { t: 'Importa file', d: 'Pulsante + → Importa file: PDF, e-book (EPUB, Kindle MOBI / AZW3 / AZW / PRC, FB2), pagine web HTML, Word, PowerPoint, immagini o testo. L’app riconosce da sola il tipo. Gli e-book vengono impaginati come un libro (pagine A5, capitoli, immagini) su cui leggere, cercare, evidenziare e scrivere; quelli protetti da DRM non si possono aprire.' },
    { t: 'Condividi → Note (Android)', d: 'Da un’altra app scegli Condividi → Note: PDF, immagini, testo e link diventano una nota. Il widget sulla schermata Home crea una nota al volo.' },
  ] },
  { title: 'Organizzare', items: [
    { t: 'Cartelle e quaderni', d: 'Icona cartella con + in alto nell’elenco (o “Nuova cartella” nella barra laterale sul tablet). Ogni cartella ha colore, copertina e un’icona scelta tra circa 80, divise per materia (scuola, matematica, scienze, lingue, storia, arte, informatica…). Può contenere sottocartelle (sezioni). Dal ⋮ la modifichi o la elimini (le note non si perdono).' },
    { t: 'Elenco delle note', d: 'Filtri Tutte, A mano, Testo e PDF; ordine per modifica, creazione o titolo; vista a griglia o a elenco compatto. Sul tablet in orizzontale a sinistra c’è la barra con tutte le cartelle, le etichette e il cestino.' },
    { t: 'Etichette', d: 'Nella nota: menu ⋯ → Etichette, poi scrivi un’etichetta. In elenco le etichette diventano filtri; con l’icona tavolozza dai loro colore e icona.' },
    { t: 'Ricerca', d: 'Cerca nel titolo, nel testo, nelle etichette, nel testo dei PDF e (su Android) nella scrittura a mano.' },
    { t: 'Fissare, colorare, spostare', d: 'Nella nota, menu ⋯ in alto a destra: Fissa in alto, Colore, Etichette, Sposta in cartella, Privacy, Cronologia versioni e Sposta nel cestino.' },
    { t: 'Cestino', d: 'Le note eliminate restano nel cestino finché non lo svuoti; da lì le ripristini.' },
    { t: 'Schede e schermo diviso', d: 'Le note aperte restano come schede in alto (su tablet e PC). L’icona accanto a una scheda la apre affiancata.' },
  ] },
  { title: 'Scrivere a mano', items: [
    { t: 'Portapenne', d: 'La barra mobile con le penne: ogni penna è disegnata col suo colore e il pallino sotto mostra lo spessore. Tocca una penna per sceglierla, toccala di nuovo per tipo, colore, spessore e (in Altre opzioni) opacità, pressione e inclinazione; un’anteprima mostra il tratto. Trascinalo dalla maniglia; il pulsante con le frecce lo riduce a un cerchio.' },
    { t: 'Penna o dito', d: 'Il primo pulsante della barra strumenti: mano = il dito scrive; penna = scrive solo la penna e il dito scorre e ingrandisce. Vale per tutti i portapenne. Appena usi la S Pen il dito passa da solo a scorrere.' },
    { t: 'Più portapenne', d: 'Tocca la lettera all’inizio del portapenne: scegli o crei portapenne diversi (es. Appunti, Presentazioni), il tasto della S Pen, quanto ammorbidire il tratto e se il portapenne sta in orizzontale o in verticale. Si sincronizzano su tutti i dispositivi.' },
    { t: 'Penne', d: 'Penna a sfera, stilografica, calligrafica, pennello, pennarello, matita, evidenziatore, nastro (copre e si scopre con un tocco), puntatore laser, lazo e gomma.' },
    { t: 'Gomma', d: '“Solo dove passo” o “Il tratto intero”: si sceglie toccando di nuovo la gomma. Cancella solo sul livello selezionato.' },
    { t: 'Tasto della S Pen', d: 'Passa alla gomma, al lazo o all’evidenziatore (il portapenne mostra lo strumento attivo), oppure annulla o torna alla penna precedente. Funziona “finché lo tieni premuto” (anche se premi prima di toccare il foglio) o “premi una volta / di nuovo”. Si sceglie nel portapenne o in Impostazioni → Penna e scrittura, dove c’è anche un riquadro di prova.' },
    { t: 'Forme perfette', d: 'Disegna una forma e tieni ferma la penna: diventa una linea, un rettangolo, un triangolo o un’ellisse precisi. Poi puoi spostarne i vertici e vedere angoli e lunghezze.' },
    { t: 'Lazo', d: 'Disegna un giro attorno a tratti e oggetti: la selezione parte quando chiudi il giro (o quasi). Prende anche ciò che tocchi solo in parte (si può cambiare in Impostazioni → Penna e scrittura). Poi puoi spostare, ridimensionare, ruotare, cambiare colore, copiare, duplicare, eliminare, leggere il testo o collegare.' },
    { t: 'Annulla e ripeti', d: 'Frecce nella barra; con i gesti, tocco con due dita = annulla, con tre dita = ripeti (modificabili in Impostazioni).' },
  ] },
  { title: 'Pagine e fogli', items: [
    { t: 'Formati', d: 'Pagina infinita, A6–A3, B5, B4, Letter, Legal, quadrato, presentazione 16:9 e 4:3 o personalizzato, verticale o orizzontale. Scrivendo nell’ultimo quarto dell’ultima pagina se ne aggiunge una.' },
    { t: 'Fogli', d: 'Bianco, righe, quadretti, puntini, millimetrata, pentagramma e modelli (Cornell, cose da fare, abitudini, orario, giornata, settimana, campo da calcio, metodo McKinsey con fatti / interpretazione / azioni, Università di Tokyo con righe a puntini). Il colore del foglio non cambia col tema.' },
    { t: 'Pagine', d: 'Barra laterale con le miniature (aggiungi, sposta, duplica, elimina) o griglia di tutte le pagine per riordinarle trascinando.' },
    { t: 'Allarga la pagina', d: 'Aggiunge spazio a destra o sotto per scrivere oltre il bordo del foglio (utile accanto ai PDF), su una pagina o su tutte.' },
    { t: 'Livelli', d: 'Scrivi su livelli separati da nascondere o rendere trasparenti, per tutta la nota o per una pagina.' },
    { t: 'Zoom', d: 'Con due dita: lo zoom resta centrato tra le dita e le segue se le sposti; mentre zoomi la scrittura resta visibile e torna nitida appena alzi le dita. Dalla percentuale nella barra: dal 10% al 1600%, preferiti e blocco dello zoom.' },
  ] },
  { title: 'Strumenti', items: [
    { t: 'Barra strumenti', d: 'Gli strumenti che usi di più sono nella barra; tutti gli altri in “Altro” (⋯), divisi per gruppi. Cosa mettere nella barra e dove (sopra, sotto, a lato) si sceglie in Impostazioni → Barra strumenti, per ogni dispositivo.' },
    { t: 'Cerca uno strumento', d: 'La lente nella barra: scrivi cosa ti serve (es. “righello”, “grafico”, “gomma”, “firma”) e lo apri subito, comprese le penne.' },
    { t: 'Link', d: 'Strumento Link: un sito, un video o un’altra nota, in quattro aspetti: anteprima (titolo, riassunto e immagine, come Wikipedia), pulsante, link breve o indirizzo completo.' },
    { t: 'Piano cartesiano', d: 'Con 1, 2 o 4 quadranti. Libero, per disegnarci la funzione a mano, o con una tabella di valori x e y che diventano punti (anche uniti da una linea); il pulsante Dati riapre la tabella e “Adatta gli assi” sistema la scala. Si può sempre scrivere sopra con la penna.' },
    { t: 'Firma', d: 'Disegni la firma una volta (anche in Impostazioni → Penna e scrittura) e poi la metti con un tocco su note e PDF, già selezionata per spostarla e ridimensionarla.' },
    { t: 'Evidenziature', d: 'Tutti i passaggi evidenziati della nota in un elenco, filtrabili per colore; sui PDF mostra anche il testo evidenziato. Tocca un passaggio per andare alla sua pagina.' },
    { t: 'Righello, squadra e goniometro', d: 'In Altro → Misura. Spostali con il dito, ruotali dal pulsante rotondo; la penna scorre lungo i bordi per linee dritte, angoli precisi e archi. La squadra passa da 45° a 30/60° con il pulsante a frecce.' },
    { t: 'Inserisci', d: 'Post-it, adesivi, immagini tue, link a siti o video, link a una pagina e incolla.' },
    { t: 'Lente per scrivere', d: 'Scrivi grande in un riquadro in basso e il tratto finisce piccolo sulla pagina; il riquadro avanza da solo.' },
    { t: 'Modalità lettura', d: 'Mostra solo le pagine, senza barre.' },
    { t: 'Timer di studio', d: 'Pomodoro, concentrazione o sequenze tue con passi e nomi; resta visibile in alto anche cambiando nota.' },
  ] },
  { title: 'Testo, PDF e collegamenti', items: [
    { t: 'Blocchi', d: 'In fondo alla nota: testo, checklist, a mano, link, tabella, codice (con i colori del linguaggio) e pagina web salvata.' },
    { t: 'Testo formattato', d: 'Scrivendo un testo compare una barra: carattere (standard, molto leggibile, arrotondato, libro, elegante, scritto a mano, macchina da scrivere), dimensione, grassetto, corsivo, sottolineato, barrato, colori, evidenziatore, allineamento (sinistra, centro, destra, giustificato) ed elenchi. Carattere e dimensione di partenza si scelgono in Impostazioni → Aspetto.' },
    { t: 'PDF', d: 'Scrivi sopra le pagine importate; il testo del PDF è cercabile e si può copiare selezionandolo col lazo e toccando Testo.' },
    { t: 'Seleziona testo del PDF', d: 'Pulsante con le righe nella barra (compare nelle note con PDF o e-book): trascini il dito o la penna sul testo e compare una barretta per evidenziarlo, sottolinearlo o barrarlo nel colore che vuoi, copiarlo o metterlo in un post-it. I segni si allineano da soli alle righe del testo. Ritocca il pulsante (o scegli una penna) per tornare a scrivere.' },
    { t: 'Testo da scrittura e foto', d: 'Col lazo → Testo leggi la scrittura a mano (Android) o il testo di un’immagine e lo aggiungi alla nota.' },
    { t: 'Collega', d: 'Col lazo → Collega copi un collegamento a quella parte o un estratto collegato; incollalo in un’altra nota da Inserisci. Nascono anche i collegamenti di ritorno.' },
  ] },
  { title: 'Esportare e proteggere', items: [
    { t: 'Esporta e condividi', d: 'Icona condividi nella nota: PDF della nota intera (a dimensione reale), pagina come immagine, Word, pagina web, Markdown o testo semplice. PDF, Word e pagina web mantengono caratteri, colori, grassetto, corsivo, sottolineato, barrato, evidenziato, allineamento ed elenchi.' },
    { t: 'Cronologia versioni', d: 'Menu ⋯ → Cronologia versioni: l’app tiene una copia ogni 10 minuti mentre lavori (le ultime 30) e puoi tornare indietro.' },
    { t: 'Cartella sicura', d: 'Note nascoste e protette da PIN, password o sequenza (anche impronta digitale), eventualmente cifrate. Si configura in Impostazioni → Sicurezza.' },
    { t: 'Sincronizzazione e backup', d: 'Con un account le note sono uguali su telefono, tablet e PC. In più puoi salvare backup automatici sul dispositivo o esportare tutto in un file.' },
  ] },
  { title: 'Aspetto e impostazioni', items: [
    { t: 'Temi', d: 'Il tema di base è in scala di grigi. Ci sono temi neutri (chiaro, scuro, bianco, grafite, nero, alto contrasto) e colorati, e “Il tuo tema”: scegli col selettore o col codice esadecimale il colore di sfondo, pannelli, testo, pulsanti e icone.' },
    { t: 'Filtro luce blu', d: 'Rende i colori più caldi con quattro intensità, anche solo la sera (20–7). Non cambia le note.' },
    { t: 'Frase del giorno', d: 'La prima volta che apri l’app ogni giorno, una breve frase sullo studio. Si spegne in Impostazioni → Aspetto.' },
    { t: 'Impostazioni', d: 'Divise in Personalizza, I tuoi dati e Aiuto, con una ricerca in alto per trovare subito un’opzione. Le opzioni meno usate sono chiuse sotto “Altre opzioni”.' },
  ] },
];
