<<<<<<< HEAD
# Note 1.9.02 — riordino, «Chiedi alle note» a scelta e correzioni dalle prove pesanti

La 1.9.02 contiene il riordino di impostazioni e menu (PR #3) e questa parte: le opzioni di «Chiedi alle tue note» e le correzioni emerse dalle prove pesanti del 2 dicembre 2026.

## Chiedi alle tue note: nuove opzioni
Sotto la domanda (tutte facoltative; senza toccarle funziona come prima):
- **Fonti**: *Tutte le note* (come prima), *Questa nota* (quando si apre dal menu di una nota), *Scegli le note…* (una o più note, con ricerca per titolo, o tutte le note di una cartella con le sottocartelle). Con note scelte e poco testo l'IA legge tutto il testo, quindi funzionano anche domande come «di cosa parla?» o «riassumi».
- **Risposta**: *Breve* (2–3 frasi), *Precisa* (essenziale, con le definizioni esatte degli appunti), *A punti* (elenco da ripasso), *Approfondita* (spiegazione completa con gli esempi degli appunti: se il materiale è tanto lo legge in un massimo di tre parti, ne estrae le informazioni utili e poi risponde; ci mette di più e mostra «Leggo le note: 1 di 3»).
- **Completa con quello che sa l'IA** (spento di base): se negli appunti manca qualcosa l'IA può aggiungerlo, ma solo in un paragrafo a parte che inizia con «Fuori dagli appunti:».
- **Ferma**: interrompe la risposta in corso.
- Stile e completamento vengono ricordati; le fonti si scelgono ogni volta.
- Il materiale letto non è più fisso a 7.000 caratteri: si adatta alla lunghezza della risposta scelta (circa 10.600 caratteri per la breve, 8.400 per l'approfondita, che però ne legge fino a tre volte tanto), restando nei 4096 token del modello su Android e PC.
- Le note di testo lunghe vengono divise in pezzi come le pagine dei PDF: prima una nota lunga era un pezzo unico che non entrava e la risposta usciva senza appunti.

## Correzioni dalle prove pesanti
- **Memoria della schermata iniziale**: l'elenco teneva in memoria ogni tratto di ogni nota (334 MB con 3000 note, rischio di chiusura sul telefono). Ora tiene una copia leggera senza tratti (11 MB nella stessa prova); l'anteprima di una nota a mano legge la nota intera solo quando la scheda arriva sullo schermo. Salvare una copia leggera (fissa, colore, cartella, ripristina dal cestino) riprende sempre le pagine dalla nota salvata: provato che i tratti restano tutti.
- **Altre letture di tutte le note** fatte una nota alla volta invece che tutte insieme: avvio della lettura della scrittura a mano, widget Android, «Chiedi alle tue note», mazzo da studiare dal widget.
- **Windows: Ctrl+Z / Ctrl+Y** (e Ctrl+Maiusc+Z) ora annullano e ripetono la scrittura a mano; nei campi di testo continuano ad annullare la digitazione.
- **Scorrimento delle note lunghe**: ogni pagina che entrava veniva disegnata su un foglio nascosto e poi copiata (la copia era il passo più lento), e la sua copia sfocata ridisegnava di nuovo tutti i tratti. Ora la pagina che arriva si disegna direttamente e la copia sfocata si ricava dal disegno già fatto. Blocchi lunghi durante 30 scatti di rotella: da ~350–500 ms a 0–60 ms (nota da 80 pagine × 500 tratti).

- **Salvataggio delle note molto lunghe**: la cronologia delle versioni non rilegge e non riscrive la copia a ogni salvataggio (una copia per finestra di 10 minuti, aggiornata dopo 20 s di pausa o uscendo); le note a mano enormi si salvano dopo una pausa più lunga (fino a 3 s). Da ~1,7 s di blocchi a ~0,6 s per pausa su una nota da 80 pagine.
- **Anteprima delle note di testo** limitata all'inizio (un testo enorme in un paragrafo bloccava la schermata iniziale).
- **Esporta backup su Android**: il file viene scritto a pezzi in Documenti/Note/Backup e offerto a «Condividi o salva» (prima il link di download non salvava niente).

## Prove eseguite (build `--mode test`, Chromium)
- `ask.cjs` (17 controlli): fonti, stile, nota scelta con domanda generica, completamento, approfondita su materiale lungo (3 letture + risposta, ogni richiesta sotto il limite), stile ricordato, «Questa nota», Ferma.
- `fix.cjs` (9 controlli): memoria lista con 3000 note, ricerca, ripristino dal cestino senza perdere tratti, nessuna copia leggera nel database, Ctrl+Z/Ctrl+Y, scorrimento senza blocchi e pagine disegnate.
- `prev.cjs`: anteprime delle note a mano nella schermata iniziale.
- Prove pesanti di nuovo (s2, s3, s4, s7, s8, s9): risultati in `docs/Verifica-1.9.02.md`.

## Da provare sul tablet
- «Chiedi alle tue note» con Gemma vera: tempi della risposta Approfondita (3 letture + risposta) e qualità delle risposte brevi/precise.
- Scorrimento veloce di una nota lunga (il disegno diretto evita la copia; sul tablet il disegno è su GPU).
=======
# Note 1.9.02 — novità

## Grafica nuova: "Ardesia Salvia"
- **Tema Salvia** predefinito: grigio verdino (#e7eae8) con accento salvia (#2b8a76; scuro #6fcfb7). Il tema "Automatico" segue chiaro/scuro con Salvia.
- **Temi pronti in più**: Salvia, Salvia scuro, Ardesia, Mare, Pesca, Mirtillo, Rosa antico e le versioni scure; restano tutti i temi di prima e "Il tuo tema".
- **Carattere** Plus Jakarta Sans, incluso nell'app (funziona offline).
- Superfici morbide e meno bordi: barre, ricerca, schede, menu, impostazioni, portapenne.

## Quaderni e cartelline
- Ogni cartella è un **quaderno** (copertina con dorso) o una **cartellina** (fogli che spuntano).
- Copertina del quaderno: colore (anche a scelta libera), motivo tenue o nessun motivo (puntini, righe, quadretti, onde, pois, strisce, scacchi), elastico sì/no, nome sulla copertina sì/no, oppure una foto.
- Nel menu laterale un piccolo segno semplice: mini quaderno o mini cartellina del colore della cartella.
- Le cartelle di prima con una copertina scelta diventano quaderni; le altre cartelline.

## Portapenne sobrio
- Strumenti a sagome piatte e semplici: stesso corpo grafite, il colore dell'inchiostro sulla punta.
- Ogni strumento si riconosce dalla punta: sfera (cono sottile), stilografica (pennino a goccia), matita (legno e grafite), pennarello (feltro), calligrafica (pennino piatto obliquo), pennello (manico sottile e ciuffo), evidenziatore (scalpello), nastro, laser (punto rosso), gomma.
- Inchiostri sobri nella tavolozza (riga nuova) e nel portapenne iniziale; il portapenne resta mobile e girevole come prima.

## Pagina iniziale
- **Prossima lezione** in cima per tutto il giorno (prima solo 15 minuti prima), con "Appunti della lezione" e "Registra".
- **Barra in basso sul telefono**: Note, Preferite, Cestino, Impostazioni (si toglie in Impostazioni → Funzioni).
- Le note nuove a mano partono sul **foglio a puntini** (si cambia come sempre).

## Riordino di menu e impostazioni
Vedi la PR #3: impostazioni in sei aree, menu più ordinati, barra di otto strumenti.
>>>>>>> origin/dev
