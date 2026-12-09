# Correzioni nei PDF (1.9.04) — punti 9, 10 e 11 della prova del 7 dicembre

## 9. L'evidenziatore passa sotto il testo dei PDF
- Prima: l'evidenziatore era disegnato sopra la pagina del PDF con il 35% di colore, quindi il testo sotto diventava giallo-marrone e meno leggibile.
- Ora: sulle pagine PDF l'evidenziatore ha un livello suo, tra il PDF e la scrittura, fuso con la pagina come un evidenziatore vero su carta (moltiplica). Il testo resta nero e nitido; la penna resta sopra.
- Vale mentre si disegna, dopo lo zoom, scorrendo, con Annulla/Ripeti e con la gomma. Anche nel PDF esportato l'evidenziatore è fuso con la pagina.
- Le pagine normali (non PDF) non cambiano.
- Codice: `InkPage.tsx` (canvas `hl`, `renderHl`, `inkOf`), `styles.css` (`.ink-canvas.hl`), `exporter.ts` (`BlendMode.Multiply`).

## 10. Doppio cursore a destra nei PDF
- Causa: Android disegna una sua barra di scorrimento sul lato della WebView, fuori dalla pagina; il CSS che nasconde la barra della pagina non la raggiunge. Nei PDF (più pagine) c'era anche il cursore dell'app, quindi due.
- Ora: quando c'è il cursore delle pagine dell'app, la barra di Android viene spenta (`ShareIn.scrollbars`, `nativeScrollbar` in `sharein.ts`) e riaccesa quando si esce dalla nota.

## 11. Aprire un PDF da un'altra app porta nell'app delle note
- Causa: l'altra app avviava direttamente la schermata principale delle note; quando lo fa «aspettando un risultato» o dentro il suo stesso compito (Files, Gmail, Drive, WhatsApp, lettori PDF) la nota si apriva dentro quell'app.
- Ora: «Apri con» e «Condividi» arrivano a una piccola schermata di passaggio trasparente (`OpenInActivity.java`) che passa il file all'app delle note nel suo compito e si chiude subito.

## Prove sul PC (build `--mode test`)
Script in `/mnt/project-files/verifica/1.9.04-pdf/`: `hl.cjs` (prima/dopo: pixel neri del testo sotto l'evidenziatore 0 → 1024), `live.cjs` (10 controlli: disegno, zoom, scorrimento, annulla/ripeti, gomma), `plain.cjs` (pagine normali invariate). Tutti OK, nessun errore.
I punti 10 e 11 sono solo Android: non si possono provare sul PC.

## Prova sul tablet
1. Apri un PDF con del testo, scegli l'evidenziatore e passa sopra una riga: il testo deve restare nero mentre disegni e dopo. Prova anche zoom, scorrimento, gomma e Annulla.
2. Scorri il PDF: a destra deve esserci un solo cursore (quello dell'app). In una nota di testo lunga la barra di Android deve esserci ancora.
3. Da Files (o Gmail/Drive/WhatsApp) apri un PDF con «Apri con → Note»: deve aprirsi l'app delle note, non restare dentro l'altra app. Nelle app recenti le note devono essere una scheda a sé. Prova anche «Condividi → Note».
