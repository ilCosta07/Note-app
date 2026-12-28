# Lag scorrendo tra le pagine (1.9.08)

Segnalato da Ia il 20 dicembre 2026 sulla 1.9.07: «c'è lag scorrendo tra le pagine».

## Causa
Ogni pagina mostrava la scrittura, il suo doppione sfocato e il PDF su tele di disegno («2d»). Il browser ricopia una
tela di disegno visibile a **ogni fotogramma** in cui qualcosa della pagina cambia (il cursore di scorrimento, il numero
di pagina, i controlli che seguono lo scorrimento): con due o tre pagine sullo schermo erano 3 copie per fotogramma,
circa 6 ms l'una con la CPU rallentata 4 volte, cioè più di un fotogramma intero solo per ricopiare immagini che non
erano cambiate. Il disegno vero (nel worker dalla 1.9.04) non c'entrava più: il tempo era tutto nel «Commit»
(`Canvas2DResourceProvider::ProduceCanvasResource` nella traccia).

## Correzione (`src/components/InkPage.tsx`)
- Le immagini finite si mostrano su tele «bitmaprenderer», che non vengono mai ricopiate: la pagina che arriva dal
  worker (`shown`, consegnata con `transferFromImageBitmap`, senza la copia sul filo principale che era il passo più
  lento di ogni pagina che entra), il doppione sfocato (`lo-ink`) e il PDF (nitido e sfocato).
- Quando si scrive su una pagina, la sua immagine passa sulla tela di disegno una volta sola (`unfreeze`), poi tutto
  va come prima; al disegno successivo del worker torna immagine.
- `localStorage pageBitmaps='0'` rimette il vecchio modo (per confronti o se un dispositivo desse problemi).

## Misure (browser senza GPU, CPU 4x, 1280×800)
| Prova | Prima | Dopo |
|---|---|---|
| Nota di 43 pagine piene, scorrimento veloce | 47 fps, 61 fotogrammi oltre 32 ms, peggiore 50 ms | 60 fps, 0, peggiore 17 ms |
| Nota di 20 pagine, scorrimento medio | 46 fps, 93 oltre 32 ms | 60 fps, 0 |
| PDF di 500 pagine, scorrimento veloce | 27 fps, peggiore 117 ms | 60 fps, peggiore 17 ms |
| PDF, zoom con due dita | 10 fps | 19 fps |
| Griglia delle pagine | 22 fps | 56 fps |
| Copie di tele mentre si scorre 1200 px | 175 (PDF 234) | 0 (PDF 0) |

Prova nuova: `tests/features/pagine-immagini-1.9.08.cjs` (schermo identico al vecchio modo all'apertura, dopo lo
scorrimento, scrivendo subito dopo, con Annulla, tornando indietro, con lo zoom e su un PDF; nessuna copia scorrendo).
Prove già esistenti ripassate senza errori: pagine-fluide, forme, lazo (figure e trascinamento), immagini,
scorrimento libero, debug, correzioni e grafica 1.9.07, zoom-portapenne-cerca, navigazione, caselle-slider-lazo.

Da provare sul tablet vero: scorrere una nota piena e un PDF lungo (sul tablet la tela di disegno può essere sulla GPU,
dove la copia costa meno: il guadagno sarà minore che nelle misure qui sopra, ma resta la consegna senza copia di ogni
pagina che entra).
