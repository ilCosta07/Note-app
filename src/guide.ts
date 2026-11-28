// The guide to every function of the app: shown in Settings → Aiuto and used for the printable summary.
export interface GuideItem { t: string; d: string }
export interface GuideSection { title: string; items: GuideItem[] }

export const GUIDE: GuideSection[] = [
  { title: 'Creare e importare', items: [
    { t: 'Nota rapida', d: 'Pulsante + → Nota rapida: una nota a mano con il tuo foglio preferito, pronta in un tocco. Il foglio si sceglie in Impostazioni → Scrittura e penna → Nota rapida.' },
    { t: 'Checklist', d: 'Pulsante + → Checklist. Invio aggiunge una voce, Cancella su una voce vuota la toglie; le voci fatte scendono in fondo.' },
    { t: 'Nuova nota…', d: 'Pulsante + → Nuova nota: a mano con un altro formato e foglio, di testo, da modello (lista della spesa, diario, verbale, lezione…) o agenda con anno, mesi e settimane collegati.' },
    { t: 'Importa file', d: 'Pulsante + → Importa file: PDF, Word, PowerPoint, immagini o testo. L’app riconosce da sola il tipo; PDF, Word e PowerPoint diventano pagine su cui scrivere, con il testo cercabile.' },
    { t: 'Condividi → Note (Android)', d: 'Da un’altra app scegli Condividi → Note: PDF, immagini, testo e link diventano una nota. Il widget sulla schermata Home crea una nota al volo.' },
  ] },
  { title: 'Organizzare', items: [
    { t: 'Cartelle e quaderni', d: 'Icona cartella con + in alto nell’elenco. Ogni cartella ha colore, icona e copertina, e può contenere sottocartelle (sezioni). Dal ⋮ della cartella la modifichi o la elimini (le note non si perdono).' },
    { t: 'Etichette', d: 'Nella nota tocca # e scrivi un’etichetta. In elenco le etichette diventano filtri; con l’icona tavolozza dai loro colore e icona.' },
    { t: 'Ricerca', d: 'Cerca nel titolo, nel testo, nelle etichette, nel testo dei PDF e (su Android) nella scrittura a mano.' },
    { t: 'Fissare, colorare, spostare', d: 'Nella nota: puntina per tenerla in alto, tavolozza per il colore, cartella con freccia per spostarla.' },
    { t: 'Cestino', d: 'Le note eliminate restano nel cestino finché non lo svuoti; da lì le ripristini.' },
    { t: 'Schede e schermo diviso', d: 'Le note aperte restano come schede in alto (su tablet e PC). L’icona accanto a una scheda la apre affiancata.' },
  ] },
  { title: 'Scrivere a mano', items: [
    { t: 'Portapenne', d: 'La barra mobile con le penne. Tocca una penna per sceglierla, toccala di nuovo per colore, spessore, pressione e inclinazione. Trascinalo dalla maniglia; il pulsante con le frecce lo riduce a un cerchio.' },
    { t: 'Penna o dito', d: 'Il primo pulsante del portapenne: mano = il dito scrive; penna = scrive solo la penna e il dito scorre e ingrandisce. Appena usi la S Pen il dito passa da solo a scorrere.' },
    { t: 'Più portapenne', d: 'Tocca la lettera all’inizio del portapenne: crei portapenne diversi (es. Appunti, Presentazioni), scegli cosa fa il tasto della S Pen e la stabilizzazione del tratto. Si sincronizzano su tutti i dispositivi.' },
    { t: 'Penne', d: 'Penna a sfera, stilografica, calligrafica, pennello, pennarello, matita, evidenziatore, nastro (copre e si scopre con un tocco), puntatore laser, lazo e gomma.' },
    { t: 'Gomma', d: 'Dove passo (cancella solo dove passi) o Tratto intero (toglie tutto il tratto). Si sceglie toccando di nuovo la gomma.' },
    { t: 'Tasto della S Pen', d: 'Tenendolo premuto: gomma, annulla, penna precedente o niente, a scelta per ogni portapenne. Prova in Impostazioni → Scrittura e penna.' },
    { t: 'Forme perfette', d: 'Disegna una forma e tieni ferma la penna: diventa una linea, un rettangolo, un triangolo o un’ellisse precisi. Poi puoi spostarne i vertici e vedere angoli e lunghezze.' },
    { t: 'Lazo', d: 'Circonda tratti e oggetti: puoi spostarli, ridimensionarli, ruotarli, cambiare colore, copiarli, duplicarli, eliminarli, leggerne il testo o collegarli.' },
    { t: 'Annulla e ripeti', d: 'Frecce nella barra; con i gesti, tocco con due dita = annulla, con tre dita = ripeti (modificabili in Impostazioni).' },
  ] },
  { title: 'Pagine e fogli', items: [
    { t: 'Formati', d: 'Pagina infinita, A6–A3, B5, B4, Letter, Legal, quadrato, presentazione 16:9 e 4:3 o personalizzato, verticale o orizzontale. Scrivendo nell’ultimo quarto dell’ultima pagina se ne aggiunge una.' },
    { t: 'Fogli', d: 'Bianco, righe, quadretti, puntini, millimetrata, pentagramma e modelli (Cornell, cose da fare, abitudini, orario, giornata, settimana, campo da calcio). Il colore del foglio non cambia col tema.' },
    { t: 'Pagine', d: 'Barra laterale con le miniature (aggiungi, sposta, duplica, elimina) o griglia di tutte le pagine per riordinarle trascinando.' },
    { t: 'Allarga la pagina', d: 'Aggiunge spazio a destra o sotto per scrivere oltre il bordo del foglio.' },
    { t: 'Livelli', d: 'Scrivi su livelli separati da nascondere o rendere trasparenti, per tutta la nota o per una pagina.' },
    { t: 'Zoom', d: 'Con due dita o dalla percentuale nella barra: dal 10% al 1600%, preferiti personalizzati e blocco dello zoom (con due dita la pagina scorre).' },
  ] },
  { title: 'Strumenti', items: [
    { t: 'Barra strumenti', d: 'Gli strumenti che usi di più sono nella barra; tutti gli altri in “Altro” (⋯), divisi per gruppi. Cosa mettere nella barra e dove (sopra, sotto, a lato) si sceglie in Impostazioni → Barra strumenti, per ogni dispositivo.' },
    { t: 'Righello, squadra e goniometro', d: 'In Altro → Misura. Spostali con il dito, ruotali dal pulsante rotondo; la penna scorre lungo i bordi per linee dritte, angoli precisi e archi. La squadra passa da 45° a 30/60° con il pulsante a frecce.' },
    { t: 'Inserisci', d: 'Post-it, adesivi, immagini tue, link a siti o video, link a una pagina e incolla.' },
    { t: 'Lente per scrivere', d: 'Scrivi grande in un riquadro in basso e il tratto finisce piccolo sulla pagina; il riquadro avanza da solo.' },
    { t: 'Modalità lettura', d: 'Mostra solo le pagine, senza barre.' },
    { t: 'Timer di studio', d: 'Pomodoro, concentrazione o sequenze tue con passi e nomi; resta visibile in alto anche cambiando nota.' },
  ] },
  { title: 'Testo, PDF e collegamenti', items: [
    { t: 'Blocchi', d: 'In fondo alla nota: testo, checklist, a mano, link, tabella, codice (con i colori del linguaggio) e pagina web salvata.' },
    { t: 'PDF', d: 'Scrivi sopra le pagine importate; il testo del PDF è cercabile e si può copiare selezionandolo col lazo e toccando Testo.' },
    { t: 'Testo da scrittura e foto', d: 'Col lazo → Testo leggi la scrittura a mano (Android) o il testo di un’immagine e lo aggiungi alla nota.' },
    { t: 'Collega', d: 'Col lazo → Collega copi un collegamento a quella parte o un estratto collegato; incollalo in un’altra nota da Inserisci. Nascono anche i collegamenti di ritorno.' },
  ] },
  { title: 'Esportare e proteggere', items: [
    { t: 'Esporta e condividi', d: 'Icona condividi nella nota: PDF della nota intera (a dimensione reale), pagina come immagine, Word o testo.' },
    { t: 'Cronologia versioni', d: 'Esporta → Cronologia versioni: l’app tiene una copia ogni 10 minuti mentre lavori (le ultime 30) e puoi tornare indietro.' },
    { t: 'Cartella sicura', d: 'Note nascoste e protette da PIN, password o sequenza (anche impronta digitale), eventualmente cifrate. Si configura in Impostazioni → Sicurezza.' },
    { t: 'Sincronizzazione e backup', d: 'Con un account le note sono uguali su telefono, tablet e PC. In più puoi salvare backup automatici sul dispositivo o esportare tutto in un file.' },
  ] },
];
