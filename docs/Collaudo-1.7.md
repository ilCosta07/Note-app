# Collaudo della 1.7 (1° dicembre 2026) — problemi da correggere

Segnalati dall'utente provando la 1.7 pubblicata. Stato: [ ] da fare, [x] fatto.

## Gravi
- [x] Crash: disegnando una specie di spirale a mano e tenendo ferma la penna (per farla diventare forma). Capire perché e correggere; aggiungere la forma "spirale".
- [x] Il PDF importato viene modificato/riorganizzato (testi e immagini sovrapposti): deve restare identico all'originale. (Causa probabile: caratteri del PDF non incorporati disegnati con i caratteri del telefono; ora l'app ha i caratteri standard dei PDF al suo interno. Da riprovare sul tablet.)
- [x] Scrivendo vicino o sopra a una scritta cancellata, la scritta cancellata a volte ricompare e scompare.
- [x] Lazo su una zona dove la scritta è stata cancellata: viene selezionato qualcosa e compaiono strani segni di penna che non si cancellano.
- [x] Schermo diviso: le note cambiano dimensione, poca fluidità, la divisione non si chiude da sola oltre un certo punto. Ottimizzare l'app per lo schermo diviso (anche di Android). (Corretto: mentre si trascina si muove solo una guida, al bordo si chiude; ora anche sopra/sotto. Da riprovare sul tablet.)
- [x] Apertura diretta del PDF (da un'altra app): si resta nell'app di partenza invece di passare a Note. (Corretto: Note va subito in primo piano, il file si copia in sottofondo. Da riprovare sul tablet.)

## Zoom e scorrimento
- [x] Zoom avanti/indietro: compare prima un'immagine molto piccola e poi lo zoom vero. (Il PDF nitido viene ingrandito subito con la pagina, poi ridisegnato.)
- [x] "Adatta allo schermo" deve riempire tutto (restano bordi a destra e sinistra); "adatta a schermo" e "adatta a larghezza" non funzionano come dovrebbero. (Ora: "Adatta alla larghezza" = pagina da bordo a bordo; "Pagina intera" = tutta la pagina visibile.)
- [x] Blocco dello zoom scomodo; con lo zoom bloccato due dita non muovono la pagina. (Lucchetto accanto a + nel pannello dello zoom; da bloccato due dita spostano la pagina.)
- [x] Pagina senza "libero scorrimento": si muove lo stesso, a metà. O è ferma o si muove. (Se la pagina entra nello schermo non si sposta di lato; ingrandita, i margini vuoti ai lati si riducono.)
- [x] Scorrimento laterale che parte sfiorando con la mano. (Il palmo, o un dito subito dopo la penna, non sposta la pagina.)
- [x] Scorrendo sul bordo, pagine e immagini non sono fluide (ne carica una sola). Al posto del numero di pagina un cursore laterale; il numero più in basso, semitrasparente, che sparisce finito lo scorrimento. (Cursore sottile continuo; numero in basso che sparisce.)

## Penne e portapenne
- [x] Dopo aver usato il lazo, tornando alla penna il tratto mentre si scrive è tratteggiato (torna normale staccando la penna).
- [x] Anteprima del tratto delle penne: a spessori grandi riempie tutta la casella e non si capisce più. (Ora viene rimpicciolita e lo dice: "ridotta ×0,3".)
- [x] Opacità massima dell'evidenziatore troppo bassa (non si vede sopra altre scritte o sul PDF). (Fino al 100%, cursore visibile subito nelle opzioni dell'evidenziatore.)
- [x] Spessore della penna inseribile in modo preciso (scrivendo il numero).
- [x] Scelta dei colori della penna poco intuitiva. (Colori usati di recente nella stessa fila; "Altri colori" apre tavolozza, ruota e codice.)
- [x] Colori sbagliati nell'anteprima della personalizzazione del portapenne (vedi foto: pallini bianchi/grigi al posto dei colori veri). (Causa: col tema scuro il colore "automatico" era mostrato bianco anche su carta chiara; ora pallini e anteprima usano il colore vero del foglio.)
- [x] Il portapenne deve orientarsi da solo avvicinandolo al bordo, e la punta degli strumenti deve guardare dalla parte giusta (vicino al bordo sinistro ora puntano a sinistra).

## Forme e linee
- [x] Aggancio all'orizzonte delle linee non funziona (nemmeno per le linee semplici).
- [x] Linee e forme muovibili subito dopo averle create, senza sollevare la penna.
- [x] Linee e forme con tutti gli strumenti di scrittura, anche l'evidenziatore (linea dritta per evidenziare).
- [x] Punta della freccia: dimensione ancora più personalizzabile (più piccola e più grande), con un cursore. (Dal 25% al 300%, nelle opzioni delle Forme e modificando la freccia.)
- [x] Curvatura delle frecce più armoniosa quando si aggiungono punti di curva. (Curva senza pieghe anche con punti vicini; la punta segue l'ultimo tratto della curva.)
- [x] Freccia curva riconosciuta già disegnandola (almeno un punto di curvatura).
- [x] Frecce disegnate a mano quasi mai riconosciute: devono funzionare in tutte le direzioni (su, giù, destra, diagonale…).
- [x] Ovali che non diventano cerchi; spesso un ovale diventa una figura con tanti lati irregolari.
- [x] Ovale non modificabile bene: i punti di modifica sono su "vertici" immaginari; metterli direttamente sulla figura (per tutte le figure), per cambiare altezza senza larghezza e viceversa. (4 maniglie sulla curva; le altre figure le hanno già sui vertici.)
- [x] Spostando un cerchio si spostano anche le icone dei comandi. (Durante il trascinamento la barra resta ferma e sbiadita.)
- [x] Un puntino disegnato girando sullo stesso punto non viene riconosciuto come puntino.
- [x] Cancellare scarabocchiando: deve essere un'opzione attivabile a scelta. (C'era già: Impostazioni → Penna e scrittura → "Scarabocchia per cancellare".)

## Riconoscimento
- [x] Riconoscimento delle tabelle e degli elenchi puntati non funziona. (Tabelle: «0»/«1» diventati forme, colonne vicine, stanghette «|». Elenchi: segno riconosciuto anche dalla forma. Da riprovare sul tablet.)

## Note, schede, file
- [x] Barra delle note aperte (schede): con una sola nota aperta non compare; deve comparire ed essere chiudibile (anche tutte chiuse).
- [x] Passaggio da una nota all'altra dalle schede: troppo lento. (Ogni nota riapre subito con lo stesso zoom e nello stesso punto; da riprovare sul tablet.)
- [x] Riconoscere se un file è già stato importato (stesso file più volte).
- [x] Importare più file in una volta.
- [x] Cerca nella nota (come Ctrl+F), sia scrittura a mano sia testo, che porta a ogni punto in cui la parola compare. (Menu ⋮ → Cerca nella nota o Ctrl+F; la scrittura a mano va prima letta dall'IA.)
- [x] Lazo + ingrandimento: poter rimpicciolire di nuovo; a scelta mantenere lo spessore della penna uguale o ingrandirlo insieme. (Pulsanti − e + nella barra della selezione; «Aa» sceglie se lo spessore cambia.)

## Segnalati dopo (1° dicembre)
- [x] La penna diventa invisibile dopo aver usato altri strumenti; anche il lazo (dopo il registratore). (Il canvas del tratto viene ricreato dopo cambio strumento, registratore, pannelli e ritorno all'app. Da riprovare sul tablet.)
- [x] Le scritte non devono spostarsi quando vengono ridisegnate per lo zoom. (Misurato: restano ferme entro mezzo pixel, anche sopra i PDF.)
- [x] Schermo diviso orizzontale (sopra/sotto).
