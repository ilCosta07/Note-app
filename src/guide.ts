import { $t } from './i18n';
// The guide to every function of the app: shown in Settings → Aiuto and used for the printable summary.
export interface GuideItem { t: string; d: string }
export interface GuideSection { title: string; items: GuideItem[] }

export const GUIDE: GuideSection[] = [
  { title: $t("Creare e importare"), items: [
    { t: $t("Nota rapida"), d: $t("Pulsante + → Nota rapida: una nota a mano con il tuo foglio preferito, pronta in un tocco. Il foglio si sceglie in Impostazioni → Penna e scrittura → Nota rapida.") },
    { t: $t("Checklist"), d: $t("Pulsante + → Checklist. Invio aggiunge una voce, Cancella su una voce vuota la toglie; le voci fatte scendono in fondo.") },
    { t: $t("Nuova nota…"), d: $t("Pulsante + → Nuova nota: a mano con un altro formato e foglio, di testo, da modello (lista della spesa, diario, verbale, lezione…) o agenda con anno, mesi e settimane collegati.") },
    { t: $t("Importa file"), d: $t("Pulsante + → Importa file: PDF, e-book (EPUB, Kindle MOBI / AZW3 / AZW / PRC, FB2), pagine web HTML, Word, PowerPoint, immagini o testo. L’app riconosce da sola il tipo. Gli e-book vengono impaginati come un libro (pagine A5, capitoli, immagini) su cui leggere, cercare, evidenziare e scrivere; quelli protetti da DRM non si possono aprire. Libri in greco, cirillico, armeno, georgiano, etiope, cinese, giapponese o coreano: l’app chiede di scaricare solo i caratteri che servono a quel libro (poi restano sul dispositivo; si gestiscono in Impostazioni → Aspetto → Alfabeti). Arabo, ebraico, hindi, thai e simili usano i caratteri del dispositivo e restano cercabili.") },
    { t: $t("Condividi → Note (Android)"), d: $t("Da un’altra app scegli Condividi → Note: PDF, immagini, testo e link diventano una nota. Il widget sulla schermata Home crea una nota al volo.") },
  ] },
  { title: $t("Organizzare"), items: [
    { t: $t("Cartelle e quaderni"), d: $t("Icona cartella con + in alto nell’elenco (o “Nuova cartella” nella barra laterale sul tablet). Ogni cartella ha colore, copertina e un’icona scelta tra circa 80, divise per materia (scuola, matematica, scienze, lingue, storia, arte, informatica…). Può contenere sottocartelle (sezioni). Dal ⋮ la modifichi o la elimini (le note non si perdono).") },
    { t: $t("Elenco delle note"), d: $t("Filtri Tutte, A mano, Testo e PDF; ordine per modifica, creazione o titolo; vista a griglia o a elenco compatto. Sul tablet in orizzontale a sinistra c’è la barra con tutte le cartelle, le etichette e il cestino.") },
    { t: $t("Etichette"), d: $t("Nella nota: menu ⋯ → Etichette, poi scrivi un’etichetta. In elenco le etichette diventano filtri; con l’icona tavolozza dai loro colore e icona.") },
    { t: $t("Ricerca"), d: $t("Cerca nel titolo, nel testo, nelle etichette, nel testo dei PDF e (su Android) nella scrittura a mano.") },
    { t: $t("Note preferite"), d: $t("Tocca la stella in alto nella nota. Le preferite di tutte le cartelle si ritrovano insieme in Preferite.") },
    { t: $t("Fissare, colorare, spostare"), d: $t("Nella nota, menu ⋯ in alto a destra: Fissa in alto, Colore, Etichette, Sposta in cartella, Privacy, Cronologia versioni e Sposta nel cestino.") },
    { t: $t("Cestino"), d: $t("Le note eliminate restano nel cestino finché non lo svuoti; da lì le ripristini.") },
    { t: $t("Schede e schermo diviso"), d: $t("Le note aperte restano come schede in alto (su tablet e PC). L’icona accanto a una scheda la apre affiancata.") },
  ] },
  { title: $t("Scrivere a mano"), items: [
    { t: $t("Portapenne"), d: $t("La barra mobile con le penne: ogni penna è disegnata col suo colore e il pallino sotto mostra lo spessore. Tocca una penna per sceglierla, toccala di nuovo per tipo, colore, spessore e (in Altre opzioni) opacità, pressione e inclinazione; un’anteprima mostra il tratto. Trascinalo dalla maniglia; il pulsante con le frecce lo riduce a un cerchio.") },
    { t: $t("Penna o dito"), d: $t("Il primo pulsante della barra strumenti: mano = il dito scrive; penna = scrive solo la penna e il dito scorre e ingrandisce. Vale per tutti i portapenne. Appena usi la S Pen il dito passa da solo a scorrere.") },
    { t: $t("Più portapenne"), d: $t("Tocca la lettera all’inizio del portapenne: scegli o crei portapenne diversi (es. Appunti, Presentazioni), il tasto della S Pen, quanto ammorbidire il tratto e se il portapenne sta in orizzontale o in verticale. Si sincronizzano su tutti i dispositivi.") },
    { t: $t("Penne"), d: $t("Penna a sfera, stilografica, calligrafica, pennello, pennarello, matita, evidenziatore, nastro (copre e si scopre con un tocco), puntatore laser, lazo e gomma.") },
    { t: $t("Gomma"), d: $t("“Solo dove passo” o “Il tratto intero”: si sceglie toccando di nuovo la gomma. Cancella solo sul livello selezionato.") },
    { t: $t("Tasto della S Pen"), d: $t("Passa alla gomma, al lazo o all’evidenziatore (il portapenne mostra lo strumento attivo), oppure annulla o torna alla penna precedente. Funziona “finché lo tieni premuto” (anche se premi prima di toccare il foglio) o “premi una volta / di nuovo”. Si sceglie nel portapenne o in Impostazioni → Penna e scrittura, dove c’è anche un riquadro di prova.") },
    { t: $t("Forme perfette"), d: $t("Disegna una forma e tieni ferma la penna: diventa una linea, un rettangolo, un triangolo o un’ellisse precisi. Poi puoi spostarne i vertici e vedere angoli e lunghezze.") },
    { t: $t("Lazo"), d: $t("Disegna un giro attorno a tratti e oggetti: la selezione parte quando chiudi il giro (o quasi). Prende anche ciò che tocchi solo in parte (si può cambiare in Impostazioni → Penna e scrittura). Poi puoi spostare, ridimensionare, ruotare, cambiare colore, copiare, duplicare, eliminare, leggere il testo o collegare.") },
    { t: $t("Annulla e ripeti"), d: $t("Frecce nella barra; con i gesti, tocco con due dita = annulla, con tre dita = ripeti (modificabili in Impostazioni).") },
  ] },
  { title: $t("Pagine e fogli"), items: [
    { t: $t("Formati"), d: $t("Pagina infinita, A6–A3, B5, B4, Letter, Legal, quadrato, presentazione 16:9 e 4:3 o personalizzato, verticale o orizzontale. Scrivendo nell’ultimo quarto dell’ultima pagina se ne aggiunge una.") },
    { t: $t("Fogli"), d: $t("Bianco, righe, quadretti, puntini, millimetrata, pentagramma e modelli (Cornell, cose da fare, abitudini, orario, giornata, settimana, campo da calcio, metodo McKinsey con fatti / interpretazione / azioni, Università di Tokyo con righe a puntini). Il colore del foglio non cambia col tema.") },
    { t: $t("Pagine"), d: $t("Barra laterale con le miniature (aggiungi, sposta, duplica, elimina) o griglia di tutte le pagine per riordinarle trascinando.") },
    { t: $t("Allarga la pagina"), d: $t("Aggiunge spazio a destra o sotto per scrivere oltre il bordo del foglio (utile accanto ai PDF), su una pagina o su tutte.") },
    { t: $t("Livelli"), d: $t("Scrivi su livelli separati da nascondere o rendere trasparenti, per tutta la nota o per una pagina.") },
    { t: $t("Zoom"), d: $t("Con due dita: lo zoom resta centrato tra le dita e le segue se le sposti; mentre zoomi la scrittura resta visibile e torna nitida appena alzi le dita. Dalla percentuale nella barra: dal 10% al 1600%, preferiti e blocco dello zoom.") },
  ] },
  { title: $t("Strumenti"), items: [
    { t: $t("Barra strumenti"), d: $t("Gli strumenti che usi di più sono nella barra; tutti gli altri in “Altro” (⋯), divisi per gruppi. Cosa mettere nella barra e dove (sopra, sotto, a lato) si sceglie in Impostazioni → Barra strumenti, per ogni dispositivo.") },
    { t: $t("Cerca uno strumento"), d: $t("La lente nella barra: scrivi cosa ti serve (es. “righello”, “grafico”, “gomma”, “firma”) e lo apri subito, comprese le penne.") },
    { t: $t("Link"), d: $t("Strumento Link: un sito, un video o un’altra nota, in quattro aspetti: anteprima (titolo, riassunto e immagine, come Wikipedia), pulsante, link breve o indirizzo completo.") },
    { t: $t("Piano cartesiano"), d: $t("Con 1, 2 o 4 quadranti. Libero, per disegnarci la funzione a mano, o con una tabella di valori x e y che diventano punti (anche uniti da una linea); il pulsante Dati riapre la tabella e “Adatta gli assi” sistema la scala. Si può sempre scrivere sopra con la penna.") },
    { t: $t("Firma"), d: $t("Disegni la firma una volta (anche in Impostazioni → Penna e scrittura) e poi la metti con un tocco su note e PDF, già selezionata per spostarla e ridimensionarla.") },
    { t: $t("Evidenziature"), d: $t("Tutti i passaggi evidenziati della nota in un elenco, filtrabili per colore; sui PDF mostra anche il testo evidenziato. Tocca un passaggio per andare alla sua pagina.") },
    { t: $t("Righello, squadra e goniometro"), d: $t("In Altro → Misura. Spostali con il dito, ruotali dal pulsante rotondo; la penna scorre lungo i bordi per linee dritte, angoli precisi e archi. La squadra passa da 45° a 30/60° con il pulsante a frecce.") },
    { t: $t("Inserisci"), d: $t("Post-it, adesivi, immagini tue, link a siti o video, link a una pagina e incolla.") },
    { t: $t("Lente per scrivere"), d: $t("Scrivi grande in un riquadro in basso e il tratto finisce piccolo sulla pagina; il riquadro avanza da solo.") },
    { t: $t("Modalità lettura"), d: $t("Mostra solo le pagine, senza barre.") },
    { t: $t("Timer di studio"), d: $t("Pomodoro, concentrazione o sequenze tue con passi e nomi; resta visibile in alto anche cambiando nota.") },
  ] },
  { title: $t("Testo, PDF e collegamenti"), items: [
    { t: $t("Blocchi"), d: $t("In fondo alla nota: testo, checklist, a mano, link, tabella, codice e pagina web salvata. Nel codice tocchi il nome del linguaggio per cercarlo (più di 30, divisi per gruppi, i recenti in alto); le righe lunghe vanno a capo.") },
    { t: $t("Testo formattato"), d: $t("Scrivendo un testo compare una barra: carattere (standard, molto leggibile, arrotondato, libro, elegante, scritto a mano, macchina da scrivere), dimensione, grassetto, corsivo, sottolineato, barrato, colori, evidenziatore, allineamento (sinistra, centro, destra, giustificato) ed elenchi. Carattere e dimensione di partenza si scelgono in Impostazioni → Aspetto.") },
    { t: $t("PDF"), d: $t("Scrivi sopra le pagine importate; il testo del PDF è cercabile e si può copiare selezionandolo col lazo e toccando Testo.") },
    { t: $t("Finestra mobile"), d: $t("Strumento “Finestra mobile” (in Altro, o tocca un link): un video di YouTube, Vimeo o Dailymotion, un sito, oppure un video o un audio dal dispositivo restano in una finestrella sopra la nota mentre scrivi. La sposti dalla barra, la ingrandisci dall’angolo, la riduci a una striscia. Niente viene scaricato. Se un sito resta vuoto, il pulsante col libro mostra la versione da leggere. Puoi scegliere che i link si aprano invece nel browser.") },
    { t: $t("Seleziona testo del PDF"), d: $t("Pulsante con le righe nella barra (compare nelle note con PDF o e-book): trascini il dito o la penna sul testo e compare una barretta per evidenziarlo, sottolinearlo o barrarlo nel colore che vuoi, copiarlo o metterlo in un post-it. I segni si allineano da soli alle righe del testo. Ritocca il pulsante (o scegli una penna) per tornare a scrivere.") },
    { t: $t("Testo da scrittura e foto"), d: $t("Col lazo → Testo leggi la scrittura a mano (Android) o il testo di un’immagine e lo aggiungi alla nota.") },
    { t: $t("Collega"), d: $t("Col lazo → Collega copi un collegamento a quella parte o un estratto collegato; incollalo in un’altra nota da Inserisci. Nascono anche i collegamenti di ritorno.") },
  ] },
  { title: $t("Esportare e proteggere"), items: [
    { t: $t("Esporta e condividi"), d: $t("Icona condividi nella nota: PDF della nota intera (a dimensione reale), pagina come immagine, Word, pagina web, Markdown o testo semplice. PDF, Word e pagina web mantengono caratteri, colori, grassetto, corsivo, sottolineato, barrato, evidenziato, allineamento ed elenchi.") },
    { t: $t("Cronologia versioni"), d: $t("Menu ⋯ → Cronologia versioni: l’app tiene una copia ogni 10 minuti mentre lavori (le ultime 30) e puoi tornare indietro.") },
    { t: $t("Cartella sicura"), d: $t("Note nascoste e protette da PIN, password o sequenza (anche impronta digitale), eventualmente cifrate. Si configura in Impostazioni → Sicurezza.") },
    { t: $t("Sincronizzazione e backup"), d: $t("Con un account le note sono uguali su telefono, tablet e PC. In più puoi salvare backup automatici sul dispositivo o esportare tutto in un file.") },
    { t: $t("Prestare l’app"), d: $t("Un amico può usare l’app con un suo account: le note restano separate, ma occupano spazio sul server dell’app. In alternativa, in Impostazioni → Account → “Usa un tuo server”, collega un suo progetto Supabase gratuito seguendo i tre passi (lo script di configurazione si copia con un tocco). Senza account l’app funziona lo stesso, solo su quel dispositivo.") },
    { t: $t("Scrittura a mano nella ricerca"), d: $t("Nell’app Android quello che scrivi a mano viene letto in sottofondo e si trova con la ricerca delle note, anche dal PC. La prima volta scarica il riconoscitore (circa 20 MB). In Impostazioni → Penna e scrittura vedi lo stato, puoi provarlo e far rileggere tutte le note.") },
  ] },
  { title: $t("Aspetto e impostazioni"), items: [
    { t: $t("Temi"), d: $t("Il tema di base è in scala di grigi. Ci sono temi neutri (chiaro, scuro, bianco, grafite, nero, alto contrasto) e colorati, e “Il tuo tema”: scegli col selettore o col codice esadecimale il colore di sfondo, pannelli, testo, pulsanti e icone.") },
    { t: $t("Filtro luce blu"), d: $t("Rende i colori più caldi con quattro intensità, anche solo la sera (20–7). Non cambia le note.") },
    { t: $t("Frase del giorno"), d: $t("La prima volta che apri l’app ogni giorno, una breve frase sullo studio. Si spegne in Impostazioni → Aspetto.") },
    { t: $t("Impostazioni"), d: $t("Divise in Personalizza, I tuoi dati e Aiuto, con una ricerca in alto per trovare subito un’opzione. Le opzioni meno usate sono chiuse sotto “Altre opzioni”.") },
  ] },
];
