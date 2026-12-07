# Pagine fluide (1.9.04): zoom, scorrimento, pagine piene

Segnalazioni 1 (rigenerazione dopo lo zoom), 9 (scorrimento tra le pagine) e 15 (pagina molto scritta).

## Causa
Ogni pagina veniva ridisegnata tratto per tratto sul filo principale dell'app: dopo uno zoom, o quando una pagina entrava
nello schermo scorrendo, l'app restava ferma finché il disegno non era finito. Con una pagina piena (~2.800 tratti a penna)
il blocco arrivava a 1-1,7 s su un processore 4 volte più lento di un PC (simile a un tablet).

## Correzione
- `src/inkworker.ts`: un disegnatore in sottofondo (Web Worker con OffscreenCanvas) disegna le pagine e restituisce
  l'immagine pronta; intanto zoom, scorrimento e scrittura continuano. Prima le pagine sullo schermo, poi le vicine;
  una richiesta più nuova della stessa pagina sostituisce quella vecchia.
- `src/inkrender.ts`: lato app; manda solo i tratti nuovi quando si scrive. Se il disegnatore manca o non risponde
  (5 s) l'app torna da sola a disegnare come prima.
- `src/inkdraw.ts`: il disegno dei tratti spostato da `ink.ts` (che lo riesporta), senza dipendenze dall'app.
- `InkPage.tsx`: finché l'immagine nuova non arriva resta quella vecchia ingrandita/rimpicciolita (e la copia sfocata);
  appena la penna tocca la pagina il disegno in attesa si completa subito, così il tratto è sempre al posto giusto.
- Corretto anche: un tratto iniziato mentre la pagina scorreva ancora si spezzava in due (la pagina ora si ferma sotto
  la penna e la posizione si rilegge a ogni scorrimento).

## Misure (Playwright, CPU rallentata 4×, nota di 8 pagine piene)
| Prova | Prima | Dopo |
|---|---|---|
| Ridisegno nitido dopo lo zoom: app ferma | 957 ms | 2-3 ms (pagine nitide dopo ~250 ms, intanto l'app si muove) |
| Scorrimento giù: blocchi >50 ms (totale) | 2.614 ms | 1.259 ms (resto: salvataggio una tantum della nota di prova) |
| Scorrimento su: blocchi (totale) | 1.767 ms | 131 ms |
| Scorrimento col dito: blocco massimo | 335 ms | 109 ms |
| Pinch ingrandisci: blocco massimo | 1.198 ms | 683 ms |
| Pinch rimpicciolisci: blocchi (totale) | 4.290 ms | 801 ms |
| Zoom forte: blocco massimo | 1.028 ms | 56 ms |
| Scorrimento con zoom forte: blocchi | 20 (1.765 ms) | 1 (57 ms) |

Con grafica accelerata (SwiftShader): ridisegno 928 ms -> 3 ms; scorrimento con zoom forte 2.303 ms -> 0 ms di blocchi.
Nel browser di prova (grafica software) il resto dei blocchi durante il pinch è la composizione dello schermo.

Prova di uguaglianza: `tests/features/pagine-fluide-1.9.04.cjs` (stesse azioni con e senza disegnatore: 0 pixel diversi).

## Da provare sul tablet
Pagina piena: zoom con due dita, scorrere avanti e indietro, scrivere subito dopo, gomma e Annulla.
Su Windows (Electron, pagina aperta da file) se il disegnatore non partisse l'app torna da sola al disegno di prima.
