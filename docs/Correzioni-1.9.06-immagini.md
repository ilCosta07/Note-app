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
