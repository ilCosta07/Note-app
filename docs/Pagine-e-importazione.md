# Inserire pagine e importare file (punti 8 e 11, seconda parte)

## Punto 8 — pagine in mezzo alle altre
- Prima si poteva solo dalla barra laterale (solo «dopo», dopo aver scelto la miniatura): difficile da trovare.
- Ora: barra strumenti → **Inserisci** → «Pagina prima di questa» / «Pagina dopo questa». Si apre «Inserisci pagina»: prima o dopo la pagina sullo schermo, quante pagine (1–50), foglio (come la nota, righe, quadretti…), misura (come la pagina vicina o formato della nota, utile nei PDF). Dopo l'inserimento la nota scorre alla prima pagina nuova.
- Griglia delle pagine: selezionata una pagina compaiono «Nuova prima» e «Nuova dopo».
- Non disponibile sul foglio infinito (non ha pagine).

## Punto 11 (seconda parte) — dopo l'importazione
Lettura scelta: appena un file è importato compare «File importato» con titolo, cartella (con sottocartelle), etichette (con suggerimenti dalle esistenti) e preferiti; cartella ed etichetta della schermata corrente sono già proposte. «Salta» (o Esc, o toccare fuori) importa com'era. Vale per «Importa file» (anche più file, uno alla volta), per i file aperti/condivisi da un'altra app su Android e per «Apri con» su Windows. Non compare nella cartella sicura. Si spegne in Impostazioni → «Chiedi dove mettere i file importati». La nota viene salvata solo dopo la risposta.
(La prima parte del punto 11, l'app che resta quella di origine, non è toccata qui.)

## Prove sul PC (Playwright, build --mode test)
Script in /mnt/project-files/verifica/pagine-import/: `t.cjs` (3 pagine → +2 dopo la prima, ordine mantenuto, poi +1 prima), `imp.cjs` (file .txt: sheet, titolo/cartella/tag/preferito salvati, nota non salvata prima della risposta, «Salta»). Tutte OK, nessun errore in console.

## Da provare sul tablet
1. Nota con 4+ pagine, scorri alla 2: Inserisci → «Pagina dopo questa», 2 pagine, foglio a quadretti → compaiono tra la 2 e la 3, la nota scorre lì.
2. Lo stesso su un PDF: «Come questa pagina» dà pagine della stessa misura del PDF.
3. Griglia → tocca una pagina → «Nuova prima».
4. Importa un PDF dalla lista: compare «File importato», scegli cartella e etichetta, Conferma → la nota è nella cartella.
5. Da un'altra app (Files, Drive) «Apri con» Note: compare la stessa scheda prima di aprire la nota.
