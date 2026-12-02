# Interfaccia più chiara e meno oppressiva (1.9.03)

Guardate le schermate su telefono (412×915), tablet (1280×800) e PC (1366×768) dalla build di prova, con note di esempio e la nota di benvenuto. Ordine per impatto.

## Corretto nel codice

| # | Schermata | Problema | Cosa cambia | File |
|---|---|---|---|---|
| 1 | Home, telefono | Cinque fasce di comandi prima delle note (titolo, ricerca, filtri, ordine + vista, Recenti) | Ordine e vista in un pulsante a due frecce in fondo alla riga dei filtri; «Recenti» nascosti quando l’elenco è già ordinato per ultima modifica senza filtri (erano le stesse note); niente ingranaggio in alto quando c’è la barra in basso con Impostazioni | `NoteList.tsx`, `calm.css` |
| 2 | Ogni nota | Otto pulsanti (Testo, Checklist, A mano, Link, Tabella, Codice, Mappa, Pagina web) sempre sotto la nota; sulle note a mano finivano sotto il portapenne | Un solo «+ Aggiungi» tenue che apre gli otto tipi e si richiude dopo la scelta | `Editor.tsx`, `calm.css` |
| 3 | Tabelle | Testo delle celle tagliato a metà finché non lo si modificava | Le celle prendono subito l’altezza del testo | `Blocks.tsx` |
| 4 | Checklist | Voci lunghe tagliate su una riga | Le voci vanno a capo (Invio crea sempre una voce nuova) | `Editor.tsx`, `calm.css` |
| 5 | Tabelle e mappe | «+ Riga, + Colonna, Intestazione, cestino» e «Sotto-idea, Idea sorella» sempre in vista anche solo leggendo | Compaiono quando tocchi la tabella o scegli un’idea (quelli della mappa sotto la mappa, così non si sposta niente) | `calm.css`, `MindMap.tsx` |
| 6 | Mappe sul telefono | Mappa tagliata a destra, nomi con i puntini | Le idee si stringono per stare nella larghezza (fino a 110 px), nomi su due righe | `MindMap.tsx`, `calm.css` |
| 7 | Note colorate | Tutto lo schermo della nota a piena tinta | Stessa tinta, più tenue (45%) | `calm.css` |
| 8 | Schede della home | Doppio bordo (scheda + anteprima) | Anteprima come foglio appoggiato, testo un po’ più leggibile | `calm.css` |
| 9 | Benvenuto | Mappa di 24 idee alta 1300 px e tagliata sul telefono; sfondo verde su tutta la nota; titoli grandi | Mappa con le sei aree (i dettagli sono nelle sezioni sotto); nota senza colore di sfondo; titoli 21 invece di 24 | `welcome.ts` |
| 10 | Pannello penna | «Spessore:» con i due punti, unico titolo così | «Spessore» | `InkToolbar.tsx` |

Prove: `verifica/1.9.03/calm.cjs` (24 controlli su telefono e PC), più `ui.cjs` e `welcome.cjs` della 1.9.03: tutto OK, nessun errore in console.

## Punti rimasti aperti dopo il primo giro: come sono stati chiusi

1. **Barra strumenti a mano sul telefono**: provata anche a 360 px di larghezza, tutte le icone stanno sulla riga senza scorrere di lato. Resta com'è: microfono e immagine sono funzioni principali e la barra si personalizza già in Impostazioni → Strumenti e forme.
2. **Schede della home sul telefono**: anteprime più basse (128 px invece di 160), si vedono più note per schermata. Nessuna vista nuova.
3. **Titoli del benvenuto**: niente più emoji; i titoli sono nel carattere scritto a mano, con il colore della loro area (lo stesso della mappa).
4. **Pagine a mano sul telefono**: la pagina A4 si adatta alla larghezza dello schermo e si ingrandisce con due dita; nel benvenuto tutto quello che dicono i post-it è ripetuto, a grandezza normale, nella guida sotto le pagine.

Nessuna nuova modalità aggiunta.

Prova in più: `verifica/1.9.03/narrow.cjs` (360 e 412 px: home e nota a mano senza scorrimento di lato, nessun errore).
