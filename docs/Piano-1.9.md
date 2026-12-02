# Piano della 1.9 (IA e richieste del 1° dicembre)

Regola di sempre: ogni novità si può attivare o disattivare, e quello che l'app trasforma si riporta com'era.

## Richieste del 1° dicembre (prima di tutto)
- [x] **Trascrizione dal vivo più frequente**: testo ogni ~1,5 s con finestra che scorre (commit 3dc0c1e).
- [x] **Lazo: cambiare tipo di penna e spessore** della scrittura selezionata (oltre al colore).
- [x] **Disegnare funzioni** (Forme → Grafico di una funzione: sin x, arctan x, x², eˣ…, con o senza assi).
- [x] **Convertitore di basi** (calcolatrice → Converti tra basi; scritto a mano «1011₂ =», «0x1F =», «13 → bin»).
- [x] **Filtrare l'audio**: tenere la voce del professore e attenuare il rumore (durante la registrazione e per le registrazioni già fatte).

## Segnalazioni del 1° dicembre sera (dopo la prova della 1.8 sul tablet) — DA FARE PER PRIME
Gravi (fatto il 1° dicembre notte, da riprovare sul tablet):
- Crash #185: le barre delle opzioni (forma, lazo) e il portapenne si riposizionavano a ogni disegno con valori decimali → ciclo infinito; ora numeri interi con margine. In più ogni pagina si ripara da sola se va in errore (senza far chiudere l'app).
- Puntini: un tocco resta un puntino esattamente lì (anche premendo poco); tenendo ferma la penna su un puntino non diventa più una forma; «...» resta tre puntini (la linea punteggiata parte da 4); il «puntino pieno» (girare sul posto) non scatta più scrivendo «e», «o», «oo», «@».
- «Torna com'era» da solo: il controllo «fuori dal foglio» contava lo spessore della penna e "tagliava" la scrittura sul bordo senza cambiarla; ora conta solo i punti, non tocca mai il nastro, i puntini vicino al bordo restano.
- Scritte dal nulla: «13 = 2» (o una lettura sbagliata) faceva scrivere una conversione in binario; ora serve «= ?₂», «→ bin», «in base 2».
- Risolvi dal lazo: si apre subito con «Leggo la scrittura…» (prima aspettava la lettura senza dare segni); collegamento: l'estratto incollato va dove guardi, accanto al link; le forme spostate in blocco portano con sé le maniglie.
- [x] **Crash** (foto: «Minified React error #185», cioè troppi aggiornamenti in cascata): scrivendo, si è formato un puntino e l'app è andata in crash. Trovare il ciclo di aggiornamenti (probabilmente puntino/forma + effetto che ridisegna o il controllo "fuori dal foglio" / "Torna com'era").
- [x] **«Torna com'era» ricompare ogni tanto** anche senza modifiche (sospetto: il controllo "fuori dal foglio" ogni 30 s, oppure il nastro).
- [x] **Scritte cancellate che ricompaiono per un attimo** (flash): c'è ancora. → la copia sfocata sotto la pagina ora si aggiorna subito dopo la gomma (si vedeva scorrendo con lo zoom). Da riprovare sul tablet.
- [x] **Risolutore matematico non funziona**: non parte nemmeno dal lazo; scritte che diventano puntini a caso; scritte che compaiono da non si sa dove (calcoli vivi che scrivono risultati a caso?); il collegamento (link) dal lazo non funziona bene.
- [x] **Puntini**: un puntino singolo deve diventare un puntino esattamente dove è stato messo (cercare di capire se è voluto o no).

Trascrizione e registratore:
- [x] **Correggere a mano la trascrizione** (e usare le correzioni per aiutare il modello: es. parole aggiunte al vocabolario/prompt).
- [x] Grafica e comodità del trascrittore da migliorare; **testo tagliato in basso** nella trascrizione.
- [x] **Riquadro del registratore mobile** come il portapenne, sempre orizzontale, **di dimensione fissa** (mostra una frase più breve ma la larghezza resta uguale).

Portapenne e strumenti:
- [x] **Portapenne vicino ai bordi**: movimento meno a scatti, che si orienti già mentre lo trascini (senza doverlo lasciare).
- [x] **Nastro**: stesse estremità dell'evidenziatore (dritte/arrotondate); niente linea tratteggiata sotto quando è aperto; NON deve dare l'avviso "fuori dal foglio" né richiudersi da solo; **motivi decorativi a scelta** ripetuti sopra; **icona nel portapenne brutta** (foto: cerchio tratteggiato con "6") e tratteggiata anche quando non è selezionato.
- [x] **Cancella tutto** quello che è scritto sulla nota (o solo il nastro).
- [x] **Tutti gli slider** (dimensioni, punta della freccia…) laggano e si vedono male: sistemarli e permettere sempre di **scrivere il valore** a mano; la punta della freccia deve poter diventare più piccola.

Forme:
- [x] **Spirale**: le due estremità non seguono bene la curvatura.
- [x] **Agganci delle frecce** non funzionano (né all'orizzonte né altrove); i punti mobili, se mossi velocemente, restano indietro o si staccano dalla figura.
- [x] **Linee di aggancio**: non a tutta pagina, ma solo un segmento nella direzione dell'aggancio (orizzontale/verticale/diagonale) ai vertici del lato che si aggancia.
- [x] Aggancio **anche a 45°**, e **aggancio tra lati** di figure diverse (non solo tra vertici).
- [x] **Toccando dentro la figura** deve aprirsi il menu delle modifiche.
- [x] **Misure di angoli e di lati come due opzioni separate**.
- [x] Figure con **più lati** riconosciute e trasformabili in **figure regolari**.

Pagine e note:
- [x] **Doppio cursore a destra** per scorrere la nota: ne deve restare uno; il **numero di pagina** deve stare proprio in basso al bordo dello schermo, centrato.
- [x] **Inserire pagine tra le pagine** (anche nei PDF e nelle presentazioni), della stessa misura delle vicine se si vuole, con il tipo di foglio a scelta (bianco, quadretti… tutte le opzioni).
- [x] **Blocco di codice**: interfaccia e elenco dei linguaggi ancora da migliorare.

Per l'aggiornamento grafico (insieme alla revisione dell'interfaccia, #60):
- Nuova forma delle penne nel portapenne e nuovo modo di mostrare lo spessore.
- Raggruppare meglio gli strumenti di scrittura (oggi «Altro» ne contiene uno solo).

## Dalle proposte (decise il 1° dicembre)
- [x] 3 **Chiedi alle tue note**: domanda → risposta di Gemma con nota, pagina e minuto citati.
- [x] 2 **Quiz da una nota** o da una lezione (oltre che dai mazzi).
- [x] 4 **Riassunto e “Spiega la selezione”** per qualsiasi pagina o selezione.
- [x] 6 **Traduci la selezione** (scrittura, testo, PDF), sul dispositivo.
- [x] 11 **Reflow della scrittura** (a scelta).
- [x] 12 **Togli il contorno, tieni il riempimento** delle forme.
- [x] 13 **Porta avanti / Porta dietro** per oggetti e scrittura.
- [x] 14 **Vista a 2 o 4 pagine**.
- [x] 15 **Lavagna / mappa mentale**.
- [x] 18 **Orario delle lezioni**.
- In attesa di spiegazione: 5 titoli ed elenchi automatici, 10 gesti per lo spazio, 21 sezioni richiudibili.

## Richieste del 2 dicembre notte
- [x] Quiz e flashcard personalizzabili (quantità, formato, difficoltà, focus), su tutto l'argomento e non tutti simili, giudizio 👍/👎 domanda per domanda, domande di esempio valide solo per la serie in cui vengono caricate (verificato con le prove che non passano alle serie successive).

## Dopo la 1.9
- Revisione dell'interfaccia insieme (coerenza grafica compresa).
- Cartelle condivise in sola lettura (servono il server e la scelta Supabase o Oracle).
