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

## Ancora aperti (non corretti nella 1.9.01)

### Medi
1. **Quiz/flashcard con molte domande** (`aigen.ts:118-122`) — DEDOTTO: con 30–60 domande per parte il prompt + risposta supera il contesto di 4096 token; se il JSON arriva troncato si perdono tutte le domande di quella parte. Proposta: massimo ~6 domande per chiamata e recupero degli oggetti completi.
2. **Paragrafi lunghi senza punteggiatura** (`aigen.ts:44-47`, trascrizioni Whisper) non vengono spezzati: la parte supera il contesto.
3. **Backup/ripristino** (`SettingsView.tsx:644-668`) — VERIFICATO leggendo: il ripristino ignora cartelle e tag (`orgs`) salvati nel backup; audio, PDF e immagini (`db.files`) non sono nel backup. Da decidere: backup completo (più grande) o separato.
4. **Modifiche da un altro dispositivo sovrascritte** (`Editor.tsx`, `sync.ts`) — DEDOTTO: una nota aperta non si ricarica quando la sincronizzazione porta una versione più nuova; la prossima modifica locale la sovrascrive.
5. **Palmo prima della penna** (`InkPage.tsx` ~843) — DEDOTTO: con "il dito scrive" attivo, se il palmo tocca prima, la penna viene ignorata finché il palmo non si alza. Proposta: la penna ha sempre la precedenza e annulla il tratto del dito.
6. **Pulizia voce su registrazioni lunghe** (`voicefilter.ts`) — DEDOTTO: per 1 ora servono più di 1 GB di memoria; su telefono rischio di chiusura senza avviso.
7. **Evidenziatore appena scritto sopra l'inchiostro** (`InkPage.tsx` ~387) — DEDOTTO: finché la pagina non si ridisegna (zoom, scorrimento) l'evidenziatore nuovo copre la scrittura, poi va sotto: cambia aspetto.

### Minori
- Calcolatrice/CAS: `log` è log10 nei grafici e logaritmo naturale nel risolutore; `sin(30°)` e `20% di 50` danno risultati senza senso presentati come riusciti; virgola decimale non accettata dal risolutore (`3,5+1`); esponenti enormi (`9^9^9`) bloccano il motore fino al timeout.
- Calcoli vivi: `10:30 =` e `12/3 =` (orari, date) vengono calcolati se seguiti da "="; senza "=" compare solo il pulsante Risolvi.
- Forme: tratti aperti a "Z/N/S" o archi bassi tenuti fermi diventano poligoni aperti; una "8" tenuta ferma diventa un ovale; il lazo parziale non prende linee con pochi punti se non ne contiene uno; con il magnete, un vertice di una figura bloccata agganciato a un altro vertice della stessa figura la fa collassare.
- "Allinea" toglie la forma ai tratti spostati (un cerchio riconosciuto non si può più modificare).
- Lente (`Magnifier.tsx`): nessuna gestione di *pointercancel* e ridimensiona la canvas a ogni movimento.
- Whisper Android: modelli verificati solo per dimensione (Gemma usa SHA-256); il contesto Whisper non viene mai liberato.
- Annulla/ripeti: alcune modifiche non svuotano "ripeti".

## Da provare sul tablet
- Crash dei puntini (#185): non riprodotto su PC; nessun ciclo di aggiornamenti trovato nel codice.
- Flash della gomma con lo zoom (anche a due dita): non riprodotto su PC.
- Agganci delle forme e frecce; riquadri sottili attorno a una riga (ora rettangoli).
- Gomma su una pagina molto piena (dovrebbe essere più fluida).
- Registrazione di una lezione lunga (memoria, copia di sicurezza unica) e trascrizione dal vivo senza modello.
- Gemma: aprire/chiudere pannelli mentre scrive (ora in coda), quiz con 20–30 domande.
- Palmo appoggiato prima della penna con "il dito scrive" attivo.
