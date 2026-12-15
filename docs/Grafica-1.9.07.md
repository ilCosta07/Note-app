# Grafica 1.9.07: correzioni dal giro estetico sul tablet

Rapporto del giro: `verifica/1.9.06-utenti/rapporto-estetica.md` nei file del progetto (35 punti). Ia ha scelto di applicare la scala unica.
Prova: `tests/features/grafica-1.9.07.cjs` (build di prova su :4199; `AUDIT=1` stampa solo le misure, utile per confrontare prima e dopo).

## Scala unica
- Testi: 12 · 13 · 15 · 17 · 20 · 24 (corpo 15). Prima 13 grandezze diverse nelle schermate provate (25 sul tablet), ora 5.
- Spazi: 4 · 8 · 12 · 16 · 24 · 32. Angoli: 6 · 10 · 14 · tondo.
- I fogli di stile sono stati portati sulla scala con uno script (grandezze, angoli, padding/margini/spazi); i righelli, le tacche e le pagine a mano sono rimasti come erano.
- `src/armonia.css` (caricato per ultimo): variabili `--fs-*`, `--sp-*`, `--r-*`, `--h-*` e una misura per tipo: pulsanti 44 (36 nelle barre compatte), segmenti 36, chip 32 tondi, campi 36/44, voci di menu 44 con icona 20, titoletti MAIUSCOLI 12/600, Chiudi dei pannelli 44 con X 20, icone con tratto 2.

## Leggibilità
- Grigi secondari calcolati per tema (`muted()` in `settings.ts`): almeno 4,6:1 su pagina, pannelli e barra laterale.
- Accento usato come testo (`accentInk()`): almeno 4,6:1 (prima 3:1; le etichette in Mare erano 3,6:1).
- Testo sull'accento (`onColor`): bianco solo se si legge (≥ 3,8:1), altrimenti scuro (Ardesia, Menta, Tramonto, accenti chiari dei temi scuri).
- Lezioni dell'orario, etichette colorate, mappe e indice: testo bianco o scuro secondo il colore (`textOn` in `src/contrast.ts`). Prima bianco su giallo 2,3:1.
- Lettore delle registrazioni: le scelte attive usavano un colore mai definito (`--on-accent`), ora `--accent-text`.
- Risultato della prova: nessun testo sotto 4,5:1 in Salvia, Salvia scuro, Mare, Chiaro e Scuro (prima decine per tema).

## Altro
- Filtri della home larghi almeno 44 (prima «PDF» 26 px).
- Primo avvio: riquadro della stessa altezza, «Avanti» fermo (prima si spostava fino a 42 px); «Salta» alto 44.
- Icone: Inserisci = più nel quadrato (era «aggiungi immagine»), Promemoria = campanella, Etichette = etichetta, Flashcard = carte, Quiz = lista con le spunte, Studia del lazo = libro aperto, Riassumi/Spiegami/Traduci = testo, lampadina, lingue (le stelline restano solo per l'IA), Duplica = copia con il più, Vai alla fonte = freccia in alto a destra, Funzioni = interruttore.
- Testi senza simboli: niente più ⋯ ⋮ → in guida, benvenuto, tutorial, primo avvio, impostazioni e novità («Altro», «il menu della nota in alto a destra», percorsi con «>»). Timer: «25 min» e «3 cicli».
- Emoji vere: nessuna nell'app.

## Lasciati ad altri lavori (PR #55, #56)
Freccia indietro nella nota, schede aperte, portapenne, Altro, lazo, finestre di scelta.
