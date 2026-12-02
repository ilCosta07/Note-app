# Note 1.9.03 — novità e correzioni

Correzioni dalla prova sul tablet del 2 dicembre 2026, più tre richieste nuove.

## Calcoli
- **Calcolo esatto e immediato** (`src/exactcalc.ts`): numeri, + − · : /, potenze, parentesi, radici esatte e frazioni sono calcolati sul dispositivo con interi senza limiti, senza aspettare il motore SymPy.
- **Il puntino della moltiplicazione** a metà altezza è letto come «per» (il punto in basso resta la virgola; due punti uno sopra l'altro restano «diviso»).
- **Potenze**: le cifre scritte piccole e in alto dopo un numero diventano esponente (2³ = 8).
- **Frazioni scritte una sopra l'altra**: numeratore e denominatore sono letti a parte (`mathLayout` in `textrec.ts`); il risultato è semplificato e dato anche come numero (3/6 = 1/2 = 0,5).
- **Mai «circa»**: un risultato che non finisce resta frazione (1/3); un pulsante accanto lo cambia in numero (0,3333) e viceversa. Scelta predefinita in Impostazioni → Funzioni → Calcoli e tabelle (In frazione / In numero).
- **Più veloce**: «Passo per passo» con un esercizio già letto bene parte subito, senza far rileggere la foto a Gemma; il motore matematico si avvia appena compare «Risolvi».
- Carattere dei risultati: il tuo carattere (Impostazioni → Funzioni → Il mio carattere) se l'hai creato, altrimenti cifre e segni scritti a mano già pronti nell'app.

## Pagine a mano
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
