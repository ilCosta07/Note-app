# Analisi completa dell'app (28 dicembre 2026, verso la 1.9.09)

Richiesta di Ia: guardare tutte le funzioni, i tasti, le grafiche e gli usi, vedendo davvero l'app girare; correggere gli errori; grafica curata e non opprimente.

## Come è stata provata
- App vera (build di prova) in un browser, con una **libreria realistica** (`tests/features/libreria.cjs`: cartelle, note a mano, testo, tabelle, codice, mappa, flashcard, orario, statistiche), su tablet, tablet in verticale, telefono, telefono piccolo (320), telefono in orizzontale e PC, tema chiaro e scuro. Circa 150 schermate guardate una per una.
- Ogni pulsante e ogni voce di menu con `giro-completo-1.9.08.cjs`; le funzioni con le prove esistenti; gli **usi veri** con `usi-1.9.09.cjs`, che controlla i dati salvati e non solo che si apra qualcosa.
- Non provati qui, perché servono il tablet o i modelli scaricati: penna vera (pressione, palmo, tasto), IA locale, trascrizione, notifiche e widget di Android.

## Errori veri corretti (dati)
1. **Cronologia: il testo attuale andava perso.** Ripristinando una versione entro dieci minuti dall'ultima modifica, la versione ripristinata prendeva il posto di quella attuale, che l'app prometteva di tenere (`closeVersion` in `db.ts`).
2. **Cronologia vuota per note importate, tornate da un backup o arrivate da un altro dispositivo**: la prima modifica non si poteva annullare dopo aver chiuso la nota. Ora si tiene la nota com'era prima (`keepBefore`).
3. **Note cifrate con vecchie copie leggibili**: cifrando una nota la sua cronologia restava in chiaro sul dispositivo. Ora si cifra anche quella; cambiando codice viene cifrata di nuovo (prima sarebbe rimasta illeggibile).
4. **Eliminata per sempre, ma non del tutto**: restavano versioni, tratti, PDF, immagini, registrazioni e il nome del file importato. Ora spariscono, ma solo i file che nessun'altra nota, versione, copertina o modello usa (nel dubbio non si tocca niente). I file rimasti da eliminazioni fatte prima si tolgono con «Libera spazio».
5. **Annulla e cronologia**: una pagina tornata a tratti già tolti dalla cronologia poteva essere salvata senza scrittura in quella versione.
6. **Ripristinare una versione** non cambia più cartella, colore, segno «fissata» né toglie la nota dalla cartella sicura.
7. **Cartella eliminata ma ancora nell'orario**: gli appunti della lezione nascevano in una cartella che non c'era più.
8. **Tabelle**: dopo «Riga» o «Colonna» i comandi sparivano; ora il cursore va nella cella nuova.
9. **Mappe**: Invio dopo l'ultima idea lasciava sempre un riquadro vuoto.
10. **Cartella sicura: il codice non si poteva cambiare sul tablet in orizzontale.** Il riquadro era alto quanto il suo contenuto e non scorreva: il pulsante OK restava sotto il bordo. Ora è un foglio come gli altri, con il solo tastierino mentre si cambia codice e il tasto Indietro che lo chiude. Sul telefono il titolo «Cartella sicura» non è più tagliato.

## Grafica
- 47 difetti corretti nel primo giro (`src/rifinitura.css`, `abovecase.ts`, `itemsthumb.ts`): pulsanti e riquadri più leggeri, niente riquadri dentro riquadri, barre sopra il portapenne invece che sul foglio, comandi della tabella che galleggiano, barra delle forme e del lazo in ordine, titolo lungo a capo, miniature con post-it, immagini e tabelle, colori distinti per materia, plurali giusti, penne e colori scuri visibili nel tema scuro.
- 10 difetti nei casi limite: menu «+» con le voci una sull'altra in orizzontale, portapenne fuori dallo schermo e scritte fuori dai pulsanti con testo e comandi ingranditi, buchi agli angoli delle opzioni della penna, «Calcola» tagliato sul telefono piccolo.

## Prove
- Nuove: `usi-1.9.09.cjs`, `grafica-1.9.09.cjs` (15 schermate per 6 formati), `libreria.cjs`.
- Aggiornate perché la grafica è cambiata: titolo della nota (ora va a capo), preferiti dello zoom su due file sul telefono, firma delle schermate nel giro completo (il titolo dentro il testo contava come cambio di schermata).
- Falliscono anche su `dev`, senza legami con questo lavoro: un controllo di `pagine-immagini-1.9.08` (che il vecchio modo ricopiava le pagine) e le due prove di lettura di calcoli e frecce a mano, sotto soglia da tempo.
- `pagine-fluide-1.9.04` va lanciata da sola: con altre prove insieme lo zoom si ferma un pixel più in là e il confronto fallisce.

## Miglioramenti aggiunti (28 dicembre, ok di Ia)
- **Nome della cartella una volta sola**, sotto la copertina. Chi lo vuole anche sopra accende «Nome anche sulla copertina» in «Modifica cartella» (quaderni e cartelle).
- **Schede in alto** solo con almeno due note aperte (`Tabs` in `LinkChip.tsx`).
- **Libera spazio** (Impostazioni > I tuoi dati): conta e, dopo la conferma, toglie i file che nessuna nota, cestino, versione, copertina, modello o registrazione in corso usa, e la cronologia delle note eliminate per sempre (`leftovers` in `db.ts`). Con note cifrate chiuse non tocca niente e non dice perché, per non rivelare la cartella sicura.
