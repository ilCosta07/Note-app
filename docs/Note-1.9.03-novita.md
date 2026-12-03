# Note 1.9.03 — novità e correzioni
- **Portapenne**: strumenti più grandi (disegno 30×75 invece di 24×60, pulsanti 42×74) e simmetrici: niente fermaglio di lato sulla penna a sfera, pennino calligrafico, punta dell'evidenziatore e nastro centrati.

Correzioni dalla prova sul tablet del 2 dicembre 2026, più tre richieste nuove.

## Funzioni nuove per studiare (ognuna si spegne in Impostazioni → Funzioni)
- **Promemoria con notifica** (`src/notify.ts`): un segno sulla pagina può avere un'ora («Stasera alle 20», «Domani alle 9» o a scelta); notifica anche ad app chiusa, toccandola si apre la pagina. In più, a scelta: carte da ripassare all'ora scelta, esami 7 giorni e 1 giorno prima, lezioni 5–30 minuti prima. Spento finché non lo accendi (chiede il permesso).
- **Piano verso l'esame** (`examPlan` in `study.ts`): nel mazzo con la data d'esame, giorno per giorno carte da ripassare, carte nuove e note da rileggere; l'ultimo giorno ripasso generale.
- **Leggi ad alta voce** (`src/speak.ts`, `SpeakBar.tsx`, plugin Android `TtsPlugin.java`): dal menu ⋮ della nota (anche la scrittura a mano), sotto le risposte dell'IA e nel ripasso delle flashcard. Barra con frase prima/dopo, pausa, velocità; lingua della voce nelle impostazioni.
- **Scansiona fogli** (`src/scan.ts`, `ScanPanel.tsx`): pulsante + → Scansiona fogli. Angoli trovati da soli e spostabili, raddrizzamento, filtri Documento / Bianco e nero / Colori originali, più pagine in una nota su cui scrivere.
- **Statistiche di studio** (`src/studylog.ts`, `StatsBox.tsx`): nella pagina iniziale dopo il primo ripasso o Timer; giorni di fila, carte e percentuale di giuste, minuti, 7 barre, materie rimaste indietro. Si azzerano nelle impostazioni.
- **Orario ed esami nel calendario** (`src/ics.ts`): nell'orario, «Esporta nel calendario» crea un file .ics (lezioni settimanali, date d'esame dei mazzi, avviso 10 minuti prima).
- **Backup grandi**: esportazione e importazione del .zip a pezzi; con molte registrazioni e PDF la memoria in più passa da circa 1,8 GB a 36 MB.

## Calcoli
- **Calcolo esatto e immediato** (`src/exactcalc.ts`): numeri, + − · : /, potenze, parentesi, radici esatte e frazioni sono calcolati sul dispositivo con interi senza limiti, senza aspettare il motore SymPy.
- **Il puntino della moltiplicazione** a metà altezza è letto come «per» (il punto in basso resta la virgola; due punti uno sopra l'altro restano «diviso»).
- **Potenze**: le cifre scritte piccole e in alto dopo un numero diventano esponente (2³ = 8).
- **Frazioni scritte una sopra l'altra**: numeratore e denominatore sono letti a parte (`mathLayout` in `textrec.ts`); il risultato è semplificato e dato anche come numero (3/6 = 1/2 = 0,5).
- **Mai «circa»**: un risultato che non finisce resta frazione (1/3); un pulsante accanto lo cambia in numero (0,3333) e viceversa. Scelta predefinita in Impostazioni → Funzioni → Calcoli e tabelle (In frazione / In numero).
- **Più veloce**: «Passo per passo» con un esercizio già letto bene parte subito, senza far rileggere la foto a Gemma; il motore matematico si avvia appena compare «Risolvi».
- **Cifre dei risultati rifatte**: le cifre e i segni già pronti sono linee morbide e regolari, un po' inclinate come una scrittura veloce e ordinata, con tre versioni di ogni segno (0,3333 non sembra stampato).
- Carattere dei risultati: il tuo carattere (Impostazioni → Funzioni → Il mio carattere) se l'hai creato, altrimenti cifre e segni scritti a mano già pronti nell'app.

## Pagine a mano
- **Portapenne**: strumenti più grandi (disegno 30×75 invece di 24×60, pulsanti 42×74) e simmetrici: niente fermaglio di lato sulla penna a sfera, pennino calligrafico, punta dell'evidenziatore e nastro centrati.
- **Zoom**: mentre le dita restano sullo schermo, appena si fermano (o ogni mezzo secondo) la pagina viene ridisegnata nitida allo zoom raggiunto; al rilascio nessun salto.
- **Senza scorrimento libero** la pagina resta centrata già durante lo zoom (non attorno alle dita); se è più larga dello schermo i bordi non lasciano mai spazio vuoto.
- **Laser**: solo il puntino, oppure con la scia e la sua lunghezza (0,2–5 s), nelle opzioni del laser.
- **Colori delle penne** in gruppi chiari: colori soliti, «Usati di recente», poi «Altri colori» con due schede: tavolozza (una riga per colore, dal chiaro allo scuro) o ruota con codice esadecimale.

## Tutorial e primo avvio
- Ogni passo funziona allo stesso modo: si sceglie (compare la spunta) e si va avanti con «Avanti». Prima alcune scelte andavano avanti da sole.
- I pulsanti del tutorial restano dentro la scheda (azione extra su una riga sua).
- Il portapenne messo sul lato della mano libera parte con le punte verso la pagina.
- **Nota di benvenuto** al primo avvio: mappa delle funzioni, cose da provare da spuntare, come sistemare e personalizzare l'app, gesti utili (`src/welcome.ts`).

## Altro
- **Orario delle lezioni** come settimana stile Google Calendar: tocca un'ora libera per aggiungere, tocca per modificare/duplicare/eliminare, trascina per spostare, tira il bordo per allungare; un colore per materia.
- Calendario della vista «Per data» staccato dai tipi di nota.
- Interruttori delle impostazioni non più schiacciati dai testi lunghi.
- **Avviso «pronto all'uso»** quando Gemma o un modello di trascrizione è scaricato e controllato, con un breve tutorial; si spegne con «Avvisami quando è pronta». La scelta «Scarica solo con il Wi-Fi» è ricordata.
- Home: menu ⋮ prima, Impostazioni nell'angolo.
- Impostazioni: Leggibilità subito sotto Grandezza; nuova scheda Aspetto → Schermata iniziale (note recenti, barra in basso); «Fuori dal foglio» in Scrivere a mano; «Gesti con le dita» al posto di «Tocchi sulle pagine a mano». Il resto delle proposte è in `docs/Opzioni-1.9.03.md`.

## Stabilità e velocità (prove pesanti e prove sul tablet)
- **Tanti blocchi di codice in una nota**: l'app non si blocca più. Ogni blocco si ridisegna solo quando cambia il suo codice, i colori della sintassi si calcolano solo per i blocchi vicini allo schermo (gli altri mostrano il testo semplice) e mentre scrivi in fretta arrivano un attimo dopo. Con 30 blocchi da 150 righe gli elementi della pagina scendono da circa 27.700 a circa 1.000 e scrivere nel primo blocco è 3 volte più rapido; sul tablet 40 blocchi non danno né crash né aumento di memoria.
- **Gomma**: ridisegna solo la parte di pagina che cambia, invece di tutta la pagina a ogni movimento. Su una pagina con 1.500 tratti una passata passa da 30 s a 4 s (con processore rallentato ×4), e la pagina risultante è identica pixel per pixel.
- **Registrazioni lunghe**: la copia di sicurezza ogni 20 secondi salva solo l'audio nuovo (prima riscriveva tutta la registrazione). Se l'app si chiude a metà, i pezzi vengono riuniti in un solo file che si ascolta tutto.
- **IA**: Gemma si carica in memoria quando apri il pannello dell'IA o quello di quiz e flashcard, mentre scrivi la domanda o scegli le opzioni, non dopo aver premuto il pulsante.
- Un plugin Android si registrava due volte a ogni avvio (avviso nei log): ora una volta sola.

## Nota di benvenuto
- Si apre con due pagine scritte a mano: una copertina («Ciao!» a penna, post-it, adesivi, il calcolo 12 × 4 con il risultato sotto il nastro, un grafico, la tabella dei gesti) e una pagina «Prova qui» con quattro esercizi. Sotto, la guida rapida: riquadri con i consigli, il primo quaderno in tre passi, la mappa dell'app, l'IA, come organizzare, la tabella di dove si sistema ogni cosa, i gesti.

## Correzioni dalla prova completa (2 dicembre, sera)
- **Gemma non resta più appesa per 10 minuti**: la risposta si chiude appena finisce; se l'IA tace per 30 secondi la richiesta si ferma da sola. Sul tablet: risposte brevi in 2–5 s, riassunto 23 s, quiz 44 s.
- **Tutto offline dopo il download**: scrittura a mano, Gemma (domande, flashcard, quiz, riassunto) e Whisper provati sul tablet con Wi-Fi e dati spenti.
- **Calcoli semplici subito**: le operazioni con numeri, + − · : /, potenze e parentesi hanno il risultato senza avviare il motore matematico; dopo aver scritto «=» il calcolo parte quasi subito. Il risultato usa la virgola o il punto della lingua dell'app.
- **Compatibilità con le pagine di memoria da 16 KB** (avviso di Android): tutte le librerie dell'app sono ora allineate (NDK 28, riconoscitore della scrittura aggiornato alla versione 19).
- **Testo**: pulsante «Titolo» nella barra del testo (anche nell'indice e nelle esportazioni); il menu dei caratteri si apre; il testo incollato da pagine web non porta più script o stili nascosti.
- **PDF**: le lingue con alfabeti non latini (arabo, cinese, …) si vedono invece di sparire.
- **Link**: si aprono solo indirizzi web, email e telefono; un link a una nota eliminata lo dice invece di aprire una nota vuota.
- **Quiz e flashcard**: chiudere il pannello ferma Gemma; una risposta che l'IA non sa valutare non viene segnata sbagliata; le flashcard importate con «;» tengono tutta la risposta.
- **Ricerca**: trova le parole anche senza accenti; non cerca dentro il codice nascosto.
- Gomma che non salta tratti con movimenti veloci; il lazo si chiude se la pagina cambia sotto; grafici di funzioni con tacche leggibili sull'asse y; integrali con ln|x|; campi di larghezza e altezza del foglio che si possono scrivere liberamente; orario: «Duplica» dall'ultimo giorno torna al primo.
- Nessuna emoji nell'app: le icone e le parole le sostituiscono.

## Correzioni dal giro completo sul tablet (3 dicembre, mattina)
- **Promemoria puntuali**: su Android 14 e successivi il permesso delle sveglie esatte parte negato, e le notifiche dei promemoria arrivavano in ritardo o non arrivavano. Ora l'app usa il permesso che Android concede all'installazione per i promemoria (`USE_EXACT_ALARM`).
- **Scansione: «Scatta una foto» apre la fotocamera**. Prima, su Android 11 e successivi, si apriva la galleria perché l'app non «vedeva» l'app della fotocamera.
- **Quiz a scelta multipla**: quando l'IA scrive la risposta giusta ma sbaglia il numero dell'opzione (capitava spesso con la prima), vale la risposta scritta.


## Build successiva (3 dicembre)
- **Risultati scritti a mano della grandezza giusta**: la grandezza ora segue le cifre che hai scritto (non più «+», «=» e il margine dello spessore della penna), quindi il risultato è alto come i tuoi numeri e sta sulla stessa riga. Prima poteva uscire molto più piccolo o un po' più grande.
- Cambiando forma al risultato (1/3 ⇄ 0,3333) la grandezza resta uguale.
- **«Torna com'era» più discreto**: non è più un avviso in basso a ogni calcolo, ma un piccolo pulsante accanto al risultato, che sparisce da solo dopo qualche secondo o appena riprendi a scrivere.
- **Parentesi e 5 non diventano più frecce**: la funzione che trasforma una linea in freccia quando ci disegni accanto una punta a «<» scambiava la scrittura per una freccia («(» seguita da un 3, il tratto del 5): la linea diventava una freccia e il segno dopo spariva. Ora la linea deve essere almeno due volte e mezzo più lunga della punta. Inoltre, se l'app era occupata un attimo, non crede più la penna ferma a metà tratto.
- **Niente schermo nero prima del risultato**: la pagina veniva ridisegnata con un disegno «a bassa latenza» che sul tablet poteva mostrare un fotogramma nero; ora lo usa solo la linea che stai scrivendo.
- **Risultato in un solo formato**: mai più «1/2 = 0,5». Accanto al risultato un piccolo interruttore frazione | numero lo cambia, e la scelta resta per i calcoli dopo (anche in Impostazioni → Funzioni: Automatico, In frazione, In numero).
- **Risultato sulla riga giusta**: con le potenze (2³ =) il risultato si allinea all'«=», non più all'esponente.
- **Grafici dalla scrittura a mano**: «y = x² − 1» o «f(x) = sin(x)» con «Passo per passo» aprono la calcolatrice già sul grafico, da mettere nella nota.
- **Radice quadrata**: riconosciuta dalla forma del segno (prima era letta come un 5), sia breve (√16) sia con la barra sopra a tutto ciò che contiene (√(9+16)).
- **Logaritmi, e e π subito**: ln(1) = 0, log10(1000) = 3, log_2(8) = 3, e² = 7,3891, 2π = 6,2832, senza aspettare il motore matematico. Come nella calcolatrice e nei grafici, log senza base è il logaritmo naturale. Anche «lo9(», «1og(», «In(» letti male dal riconoscitore diventano log e ln.
- 2·(3+4) con il puntino letto come virgola dà 14 (non più 14,0); 2(3) è 6 (prima le parentesi attorno a un solo numero venivano tolte e diventava 23); «:» dopo una parentesi è una divisione.
- **Testi lunghi con l'IA**: il riassunto di un PDF o di una nota molto lunghi (anche 500 pagine) legge le frasi principali di tutte le parti, in ordine, invece del solo inizio. Le domande («Chiedi alle tue note») cercano già nei pezzi giusti di tutto il materiale.
