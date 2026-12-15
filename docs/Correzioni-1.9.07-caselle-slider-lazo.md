# Correzioni 1.9.07: caselle di testo, slider e lazo

Segnalati da Ia il 14 dicembre 2026. Prova: `tests/features/caselle-slider-lazo-1.9.07.cjs` (30 controlli).

## 1. Caselle di testo che cancellavano le lettere

**Causa.** Tutte le caselle erano «controllate» da React: a ogni tasto il testo andava nello stato dell'app e React lo
riscriveva nella casella. La tastiera di Android (Gboard, Samsung, scrittura con la penna) tiene la parola che si sta
scrivendo come «composizione». Quando l'app arrivava in ritardo (una nota grande ridisegnata a ogni tasto, un
salvataggio, la nota riletta dal database mentre si scriveva) riscriveva nella casella un testo più vecchio: la
composizione si interrompeva e la tastiera sostituiva la parola con l'ultima lettera. Un caso preciso era nell'editor:
alla rilettura della nota (`note-updated`, per esempio dalla sincronizzazione) il controllo «c'è qualcosa da salvare?»
avveniva prima della lettura dal database, non dopo, e il titolo appena scritto tornava indietro.

**Correzione.**
- `src/components/TextField.tsx`: `TextIn` e `TextArea`, stesse proprietà di `<input>` e `<textarea>`. Mentre la casella
  ha il fuoco il testo è suo: un valore che torna dall'app viene scritto solo se è un cambiamento vero (per esempio la
  casella svuotata dopo Invio), mai se è uno dei testi scritti negli ultimi due secondi che arriva in ritardo, e mai
  durante la composizione di una parola.
- Sostituite tutte le 60 caselle di testo controllate dell'app (email, password, titolo, ricerche, etichette, flashcard,
  orario, calcolatrice, tabelle, ecc.). Le caselle numeriche e di data restano com'erano.
- `Editor.tsx`: la nota riletta non sostituisce più quella che si sta modificando se nel frattempo si è scritto.

**Da provare sul tablet** (non usato in questo giro): scrivere l'email veloce con Gboard e con la penna.

## 2. Slider

**Causa.** Era lo slider del browser con, per gli spessori, una scala logaritmica: lo stesso movimento cambiava poco a
un'estremità e molto all'altra; il valore veniva arrotondato e rimesso sotto il dito, quindi il pallino saltava.

**Correzione** (`src/components/Slider.tsx`, uno per tutta l'app, anche tonalità del colore e posizione della
registrazione):
- scala sempre lineare (spessore della penna 0,1–20 mm a passi di 0,05; gomma a passi di 0,1);
- il pallino segue il dito esattamente, l'app riceve il valore una volta per fotogramma;
- precisione: trascinando, allontanare il dito dalla barra di 36 px rende il movimento 4 volte più lento, oltre 90 px
  10 volte più lento, con l'avviso «Preciso» / «Molto preciso»;
- pulsanti − e + (un passo; tenuti premuti ripetono), frecce della tastiera, casella con il valore esatto.

## 3. Lazo

- «Dimensione e ordine»: cursore «Dimensione» dal 10% al 500% con anteprima mentre si trascina e un solo Annulla;
  «Rimpicciolisci» e «Ingrandisci» muovono lo stesso cursore.
- «Colore, penna e spessore»: cursore «Spessore» (10–500%) al posto dei soli − e +; nuova riga «Ripassa con una penna
  del portapenne» con le penne del portapenne in uso: un tocco dà alla scrittura selezionata tipo, colore, spessore,
  opacità e tipo di linea di quella penna. La penna già usata è evidenziata.

## Proposta per le Novità (FEATURES_VERSION non cambiato)
- Le caselle di testo non perdono più le lettere scritte veloci.
- Cursori uniformi e precisi: allontana il dito dalla barra per andare più piano, − e + per un passo.
- Lazo: cursori per dimensione e spessore, e «Ripassa con una penna del portapenne».
