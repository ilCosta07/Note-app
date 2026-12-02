# Verifica di bug, errori e lag — 2 dicembre 2026

Base: 1.9 (`dev` bf58eb5). Correzioni nella 1.9.01: vedi `docs/Note-1.9.01-novita.md`.

## Cosa è stato provato davvero
- `npx tsc --noEmit -p .` e build `--mode test`: nessun errore.
- Browser (Chromium, build di prova, eventi penna simulati):
  - scrittura, puntino singolo, cerchio: corretti;
  - 200 tratti su una pagina: ~1,5–3,5 ms per tratto da 80 movimenti, nessun "long task" (né scrivendo né scorrendo) — su PC; il tablet è più lento;
  - gomma con zoom 200% e scorrimento subito dopo: il punto cancellato è giusto e non ricompare (nessun flash su PC);
  - **nota nuova cancellata**: riprodotto sulla 1.9 (0 note su 5), corretto nella 1.9.01 (5 su 5);
  - gomma che taglia a metà di un segmento lungo, tratto interrotto da *pointercancel* a (0,0): corretti nella 1.9.01.
- Funzioni pure eseguite con script (input sintetici): calcoli vivi, intenti della calcolatrice, basi, grafici di funzione, riconoscimento forme (60 varianti con rumore per ogni caso: i rettangoli 200×14 diventavano triangoli 43–60 volte su 60, ora 51–59 su 60 sono rettangoli; cerchi ed ellissi invariati).
- Il resto è dedotto leggendo il codice (indicato sotto).

## Punti aperti: corretti nella seconda parte della 1.9.01
Tutti i punti medi e quasi tutti i minori della prima verifica sono corretti (elenco in `docs/Note-1.9.01-novita.md`, "Seconda parte"). Provati nel browser: penna dopo il palmo (con la 1.9 restava il palmo), backup .zip esporta → cancella → importa (nota, file, cartella e tag tornano), evidenziatore sotto la scrittura subito, e di nuovo le prove della prima parte. Provati con script: calcolatrice (sympy), grafici, lazo, centro delle forme aperte, pulizia della voce (stesso risultato di prima, scarto massimo 3·10⁻⁸).

## Lasciati così (scelte, non errori)
- Calcoli vivi: `10:30 =` e `12/3 =` vengono calcolati, perché a scuola «:» e «/» sono divisioni; senza «=» non succede nulla da solo.
- Forme tenute ferme: una "8" diventa un ovale, un arco basso una "V". Succede solo tenendo ferma la penna per trasformare in forma, ed è annullabile.
- Un tratto di 2–3 campioni non diventa linea tenendo ferma la penna (troppo pochi punti per capirlo).
- Whisper Android: il modello resta caricato fra un lavoro e l'altro (serve alla trascrizione dal vivo); i modelli sono controllati per dimensione perché non ci sono impronte SHA pubblicate da confrontare.
- Riassunto di una lezione lunga: è una catena di richieste senza "Ferma" a metà (da migliorare con la revisione dell'interfaccia).
- Compilazione Android: il codice Java modificato va verificato con la build (`android-check.yml`).

## Da provare sul tablet
- Crash dei puntini (#185): non riprodotto su PC; nessun ciclo di aggiornamenti trovato nel codice.
- Flash della gomma con lo zoom (anche a due dita): non riprodotto su PC.
- Agganci delle forme e frecce; riquadri sottili attorno a una riga (ora rettangoli).
- Gomma su una pagina molto piena (dovrebbe essere più fluida).
- Registrazione di una lezione lunga (memoria, copia di sicurezza unica) e trascrizione dal vivo senza modello.
- Gemma: aprire/chiudere pannelli mentre scrive (ora in coda), quiz con 20–30 domande.
- Palmo appoggiato prima della penna con "il dito scrive" attivo.
