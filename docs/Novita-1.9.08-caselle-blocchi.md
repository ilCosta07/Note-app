# 1.9.08: caselle di testo e blocchi tra le pagine

## Casella di testo
- Inserisci > «Casella di testo» (anche strumento `textbox`, da aggiungere alla barra), tocco sul punto, si scrive sulla pagina. Barretta: carattere, grandezza, grassetto, corsivo, allineamento, colore, sfondo. L'ultimo aspetto resta per la prossima.
- È un oggetto della pagina `sticky` con `plain: true` (campi nuovi `ital`, `al`, `fill`): le versioni precedenti la mostrano come testo semplice. Codice: `src/textbox.ts`, `src/components/TextBox.tsx`, `openText`/`saveText` in `InkPage.tsx`.
- Quello che si scrive si salva mentre si scrive; dall'apertura alla chiusura è un solo Annulla. Una casella vuota non resta.
- Lazo: sposta, ruota, copia; ingrandendo cresce anche il testo. Un tocco sulla casella già selezionata la riapre.

## Blocchi tra le pagine
- Inserisci > «Blocchi dopo questa pagina»: testo, checklist, tabella, codice. Barretta sul blocco in uso: su, giù, sotto tutte le pagine, elimina (con Annulla). Anche i blocchi in fondo alla nota possono salire tra le pagine.
- Il blocco resta nell'elenco `note.blocks` e ricorda solo la pagina dopo cui va (`at: { ink, page }`, `page ''` = prima della prima): ricerca, backup, sincronizzazione e versioni vecchie lo trovano sempre. Regole in `src/between.ts`; se la pagina viene eliminata il blocco passa dopo quella precedente (`keepPlaces`).
- Larghi quanto la colonna del testo, non ingranditi con lo zoom, sempre in vista scorrendo di lato.

## Esportazione, ricerca, IA
- PDF, Word, pagina web, Markdown e testo semplice nell'ordine della nota (`readingOrder`). Nel PDF le caselle sono testo vero con il loro carattere; con lettere che i caratteri PDF non hanno (greco, emoji) la casella diventa un'immagine.
- «Cerca nella nota» trova caselle, post-it e blocchi tra le pagine; riassunto e «Chiedi alle tue note» leggono anche le caselle.

## Limiti
- Il formato vale per tutta la casella, non per una singola parola.
- I blocchi stanno tra una pagina e l'altra, non dentro la pagina, e nel PDF esportato occupano un foglio A4 proprio.
- Aggiungere, spostare o eliminare un blocco non entra nell'Annulla della barra (l'eliminazione ha il suo Annulla).

## Prove
`tests/features/caselle-blocchi-1.9.08.cjs` (`pc`, `tablet`, `telefono`; secondo argomento `nota` o `pdf`). Da provare sul tablet vero: tastiera Android e S Pen dentro la casella.
