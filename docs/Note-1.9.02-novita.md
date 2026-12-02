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

## Prove eseguite (build `--mode test`, Chromium)
- `ask.cjs` (17 controlli): fonti, stile, nota scelta con domanda generica, completamento, approfondita su materiale lungo (3 letture + risposta, ogni richiesta sotto il limite), stile ricordato, «Questa nota», Ferma.
- `fix.cjs` (9 controlli): memoria lista con 3000 note, ricerca, ripristino dal cestino senza perdere tratti, nessuna copia leggera nel database, Ctrl+Z/Ctrl+Y, scorrimento senza blocchi e pagine disegnate.
- `prev.cjs`: anteprime delle note a mano nella schermata iniziale.
- Prove pesanti di nuovo (s2, s3, s4, s7, s8, s9): risultati in `docs/Verifica-1.9.02.md`.

## Da provare sul tablet
- «Chiedi alle tue note» con Gemma vera: tempi della risposta Approfondita (3 letture + risposta) e qualità delle risposte brevi/precise.
- Scorrimento veloce di una nota lunga (il disegno diretto evita la copia; sul tablet il disegno è su GPU).
