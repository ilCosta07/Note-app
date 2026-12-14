# Correzioni 1.9.06: immagini

Segnalazione di Ia sulla 1.9.05 (build 29): le immagini «leggano», non si possono muovere, una volta colorate il colore non si toglie.

## Cosa è stato provato
Prova nuova `tests/features/immagini-1.9.06.cjs` (`node immagini-1.9.06.cjs pc|tablet`, build di prova su localhost:4199).
Sul tablet virtuale usa una penna vera (eventi `pointerType: 'pen'`) e il dito (con «il dito non scrive»).
20 controlli: inserimento e salvataggio, selezione con un tocco, trascinamento, Annulla/Ripeti dello spostamento,
evidenziatore sopra l'immagine e gomma, cambio colore dal lazo e Annulla, ingrandimento dalla maniglia,
eliminazione e Annulla, riapertura della nota (posizione, misura, immagine caricata), nessun errore.

## Cosa non andava
- **Non si potevano prendere con un tocco.** Forme, grafici e piani si aprivano col tocco, le immagini no: si
  potevano prendere solo girandoci intorno col lazo. Col dito o con la penna non c'era modo di spostarle.
- **Entravano piccole** (300 su 800 di larghezza della pagina): la scritta di una foto della lavagna non si leggeva.

## Cosa è cambiato
- `InkPage.tsx`: un tocco col lazo, o col dito quando il dito non scrive, su un'immagine, un adesivo, un post-it o
  una tabella la seleziona (`tapItem`/`selectItem`); poi si sposta, si ingrandisce, si gira, si elimina.
- `InkToolbar.tsx`: le immagini entrano grandi come sullo schermo, fino a 540 di larghezza e 700 di altezza.
  `InkPage.tsx`: un'immagine nuova resta dentro la pagina.
- Guida (Inserisci) e Novità.

## Controllato e già a posto (nessuna correzione necessaria)
- Spostare col lazo, Annulla e Ripeti, salvataggio e riapertura: funzionano su PC e tablet virtuale.
- Colore sopra l'immagine (evidenziatore, penna): la gomma lo toglie; il cambio colore dal lazo si annulla con un
  Annulla. Attenzione: se dopo il cambio colore si tocca anche il tipo di penna o lo spessore, servono due Annulla.

## Prove già presenti, rieseguite (nessuna regressione rispetto a dev)
hooks 25/25, ui 7/7, unit 21/21, lazo-figure 12/12, lazo-trascinamento, pagine-fluide 8/8, navigazione-riassunto 29/29,
scorrimento-libero 42/42, zoom-portapenne-cerca 51/51. lazo-riquadri 301 OK e 2 FAIL sul telefono (lazo sul bordo
destro), uguali su dev. calcoli-a-mano e frecce-a-mano sono misure di precisione, stesso risultato di dev.

## Misure (CPU 4x, tablet virtuale)
Spostare una foto da 12 MP: fotogramma massimo 283 ms (una volta), poi fluido. Zoom e scorrimento con 3 foto da
12 MP: p95 67 ms contro 50 ms senza foto. Se Ia conferma che «leggano» vuol dire «laggano», il passo successivo è
mostrare una copia ridotta delle foto grandi quando non si fa zoom.

# Forme e portapenne (Ia, 13 dic 2026)
Ia ha chiarito: erano le **forme** a «laggare» e a non perdere il riempimento; più il portapenne che si girava solo
col dito vicino al bordo.

## Cosa non andava e cosa è cambiato
- **«Vuota» non toglieva il riempimento** (`Selection.tsx`): il tasto passava `undefined` a `withShape(n, f = fill)`,
  e il valore predefinito rimetteva il riempimento di prima. Ora `'none'` lo toglie (e toglie anche «Senza contorno»).
- **Dopo Annulla le maniglie restavano sulla forma vecchia** (`InkPage.tsx`): Annulla rimette un oggetto diverso, e
  ogni modifica dopo (riempimento, maniglie, spostamento, rotazione, Quadrato, Specchia) andava a vuoto: la forma
  sembrava ferma o tornava indietro. Ora le maniglie seguono la forma rimessa da Annulla/Ripeti (o si chiudono).
- **Portapenne** (`InkToolbar.tsx`): si mette in piedi quando è il portapenne ad arrivare al bordo, dovunque lo si
  tenga, e resta attaccato al bordo; torna sdraiato portato verso il centro. Sul telefono (portapenne largo quasi
  come lo schermo) resta la regola di prima, altrimenti si girerebbe subito. Contro il fondo si sdraia solo se in piedi.

## Prove nuove
- `tests/features/forme-1.9.06.cjs`: 17 controlli (Piena/Vuota/Leggera/Senza contorno con i pixel, Annulla/Ripeti,
  maniglia, rotazione, spostamento, Quadrato, Specchia, Fine, riapertura).
- `tests/features/portapenne-1.9.06.cjs`: tablet e telefono.
- Ritardo delle forme (`verifica/1.9.05-forme-lag/lag.cjs`, CPU 4x, 600 tratti): 1-6 ms tra il movimento e il disegno.
  Il «lag» che si vedeva era con buona probabilità la forma che dopo un Annulla non seguiva più la penna.

## Misure di ingrandimento, spostamento e rotazione (13 dic 2026, `tests/features/misure-forme-1.9.06.cjs`)
Pagina con 600 tratti, ritardo tra il movimento della penna e il disegno (medio/p95, ms), PC e tablet simulato (CPU 4x):
| Figura | Ingrandita | Spostata | Ruotata |
|---|---|---|---|
| Rettangolo, ovale, cerchio, ovale pieno | PC 0/1, tablet 2/3 | PC 0/1, tablet 2/3 | PC 0/1, tablet 2–3/3–6 |
| Linea, linea curva | PC 0–1/1, tablet 2–3/3–4 | PC 0/0, tablet 1/1–2 | PC 0–1/1, tablet 2/4 |
| Grafico | PC 1/1, tablet 3/3 | PC 0/1, tablet 2/3 | — |
| Selezione col lazo | tablet 3/4 | PC 1/1, tablet 2–3/3–5 | tablet 3/4 |
| Adesivo | tablet 9/14 | tablet 9/14 | tablet 6/10 |
| Immagine (foto 12 MP) | tablet 10/18 | tablet 10/16 | tablet 8/14 |
Nessun salto alla fine (la figura resta dove si alza la penna). Nella rotazione i primi 3 gradi restano fermi apposta
(aggancio «Orizzonte»): per questo senza `SKIP` la rotazione sembra in ritardo all'inizio.

Correzioni trovate misurando:
- **Maniglie coperte**: con la figura in basso, la maniglia per ingrandire finiva sotto il portapenne o sotto
  l'avviso «Lo sapevi?», che prendevano il tocco. Ora il portapenne sopra una maniglia diventa trasparente e lascia
  passare il tocco, e l'avviso prende il tocco solo sul suo pulsante.
- **Foto e adesivi ruotati**: mentre si trascinano li muove la scheda grafica (`will-change`).
