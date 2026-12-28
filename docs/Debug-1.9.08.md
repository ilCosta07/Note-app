# Debug completo 1.9.08 (21 dicembre 2026)

Versione provata: `dev` a 200ed2e, con le PR #63–#69 già unite. Correzioni sul ramo `claude/project-thread-ep8tat`, PR verso `dev`.
Niente unito in `main`, niente pubblicato.

## Come è stato provato

- **A = prova automatica**: Playwright sulla build `--mode test`, con tablet (1280×800) e telefono (390×800, tocco).
- **S = solo con lo schermo**: schermate guardate a occhio, senza un controllo scritto nella prova.
- **T = serve il tablet vero**: cose che il browser non riproduce (S Pen con pressione e tasto, lag sull'hardware, tasto Indietro di sistema).

Prove nuove:

- `tests/features/giro-completo-1.9.08.cjs`: per ogni schermata (Home, cestino, Impostazioni e ogni sua pagina, Funzioni › Registrazioni,
  Funzioni › Orario, nota a mano, nota di testo, nota di testo mentre si scrive; tablet e telefono) preme **ogni pulsante visibile**
  uno alla volta ripartendo da capo, e dentro ogni menu o finestra che si apre preme **ogni voce**. Dopo ogni tocco controlla:
  nessun errore nella pagina, niente che esce di lato, nessuna finestra più alta dello schermo che non scorre, e che **Indietro**
  chiuda ciò che si è aperto senza lasciare la schermata e senza mandare l'app in secondo piano.
  Esito finale: **294 pulsanti e tutte le voci dei loro menu, nessun problema** (un solo avviso falso: il pulsante «Titolo» del testo
  crea un'intestazione e la prova lo scambia per un cambio di schermata).
- `tests/features/funzioni-1.9.08.cjs`: le funzioni dall'inizio alla fine, **71 controlli, tutti OK** (elenco sotto).

Prove esistenti rilanciate (34): tutte OK tranne `calcoli-a-mano` (24/48) e `frecce-a-mano` (11/22), che sono le soglie lunghe dei
calcoli a mano già note (obiettivo 97% di lungo periodo). `misure-forme-1.9.06` passa se nella cartella c'è `foto.jpg` (la prova lo chiede).

## Bug trovati e corretti

Tutti riguardano il **tasto Indietro di Android**: alcune finestre non erano collegate al tasto, così Indietro muoveva la schermata
sotto (o usciva dalla nota) lasciando la finestra aperta, oppure mandava l'app in secondo piano.

| # | Dove | Prima | Ora | File |
|---|------|-------|-----|------|
| 1 | Tutorial (Impostazioni › Aiuto › Rivedi il tutorial, primo avvio) | Indietro cambiava schermata sotto il tutorial, che restava sopra | Indietro torna al passo prima; al primo passo chiude il tutorial | `Tutorial.tsx` |
| 2 | Nota › Altre azioni › Condividi (e Colore, Etichette, Indice, Sposta, Cronologia…) | Indietro chiudeva la nota con il pannello aperto | Indietro chiude il pannello e resta nella nota | `Editor.tsx` |
| 3 | Nota › Cerca nella nota | Indietro chiudeva la nota | Indietro chiude la barra di ricerca | `FindBar.tsx` |
| 4 | Home › + › Altro foglio o modello… | Indietro mandava l'app in secondo piano con la finestra aperta | Indietro chiude la finestra | `NewSheet.tsx` |
| 5 | Impostazioni › Funzioni › Scansiona | Indietro non chiudeva lo scanner | Indietro chiude come la X | `ScanPanel.tsx` |
| 6 | Impostazioni › Funzioni › Crea il mio carattere | Indietro usciva dalle Impostazioni lasciando aperto l'editor delle lettere | Indietro torna a Funzioni | `FontMaker.tsx` |
| 7 | Impostazioni › Funzioni › Orario › Aggiungi la lezione | Indietro usciva dall'orario con la finestra aperta | Indietro chiude la finestra della lezione | `TimetableSettings.tsx` |
| 8 | Finestra «File importato» (titolo, cartella, etichette) | Indietro mandava l'app in secondo piano con la finestra aperta | Indietro = «Salta» (la nota resta con il nome del file) | `ImportSheet.tsx` |
| 9 | Riquadro di un promemoria/segno e barra dei segni sul testo | Nessun collegamento al tasto | Indietro chiude come la X (il testo scritto si salva comunque) | `MarkPopover.tsx`, `TextMarkBar.tsx` |

Per tutti c'è un solo aiuto nuovo, `useBackClose` in `src/backkey.ts`: una finestra disegnata da sola (senza lo sfondo scuro dei
fogli) si chiude con Indietro come con il suo pulsante di chiusura. I casi 1–8 hanno un controllo nella prova `funzioni-1.9.08.cjs`;
il 9 è corretto nel codice ma provato solo a mano (serve un promemoria aperto).

## Funzioni: cosa ci si aspetta, cosa succede, esito

| Funzione | Ci si aspetta | Succede | Esito | Prova |
|---|---|---|---|---|
| Home: elenco, schede A mano/Testo/PDF, etichette, Preferite | Filtri e viste cambiano senza errori | Così | OK | A (giro completo) |
| Home: vista griglia, elenco, per giorno, calendario | Il calendario mostra il mese e le note del giorno | Così (21 dicembre con 4 note) | OK | A + S |
| Home: Ordina, Seleziona più note | Menu e selezione si aprono e si chiudono con Indietro | Così | OK | A |
| Home: cerca | Trova una nota da una parola del testo | Trova «covalente» | OK | A |
| Nuova nota di testo | Si apre, titolo e testo salvati, Ctrl+Z annulla | Così | OK | A |
| Nuova nota a mano (Nota rapida) | Il tratto resta dopo averla chiusa | Così | OK | A |
| Checklist | Le voci scritte restano | Così | OK | A |
| Penna, Annulla, Ripeti | 2 tratti → Annulla 1 → Ripeti 2 | Così | OK | A |
| Gomma (ad area, la scelta di base) | Toglie il pezzo toccato | Divide il tratto in due pezzi | OK | A |
| Evidenziatore dal portapenne | Tratto da evidenziatore | Così | OK | A (+ `evidenziatore-forme-1.9.08`) |
| Opzioni di penna, matita, evidenziatore, gomma, lazo, forme (secondo tocco) | Si apre il foglio delle opzioni, Indietro lo chiude | Così su tablet e telefono | OK | A + S |
| Portapenne (aggiungi, riduci, ordine, limite 15) | Come nella PR #65 | Così | OK | A (`portapenne-1.9.08`, giro completo) |
| Lazo (riquadri, trascinamento, tra pagine, incolla, figure) | Come nelle PR #36 e #68 | Così (327 + 36 + 12 + 6 controlli) | OK | A |
| Forme, parallelogramma, immagini | Come nelle PR #37, #49, #66 | Così | OK | A |
| Barra della nota: Inserisci, Zoom, Altro, Cerca strumento, Registra | Ogni voce si apre senza errori e si chiude con Indietro | Così | OK | A |
| Cerca nella nota | Trova e chiude con Indietro | Prima chiudeva la nota (bug 3) | Corretto | A |
| Promemoria | Orari, campanello, elenco | Così | OK | A (`cerca-promemoria-1.9.08`) |
| Importare un PDF | Chiede titolo e cartella, poi la nota con tutte le pagine | Così (3 pagine) | OK | A |
| Importare un file di testo | Nota con il contenuto | Così | OK | A |
| PDF di 500 pagine | Scorrimento fluido | 60 fps (CPU 4× più lenta); zoom a due dita 21 fps, come dopo la PR #69 | OK, zoom da migliorare | A (`tests/perf/pdf-500.cjs`) |
| Nota lunga piena | Scorrimento fluido | 60 fps, fotogramma peggiore 17 ms | OK | A (`tests/perf/scorrimento-nota.cjs`) |
| Flashcard: nuova carta, ripasso, risposta | La carta torna più avanti dopo «Bene» | Così (la carta passa a un ripasso successivo) | OK | A |
| Backup in un file e ritorno | Esporta .zip, reimporta tutte le note | 6 note su 6 | OK | A |
| Esportare la nota: PDF, Word, pagina web, Markdown, testo | Si scarica il file giusto | Così; il PDF è un PDF vero | OK | A |
| Cestino | Nota eliminata → nel cestino → Ripristina | Così | OK | A |
| Cartelle | Nuova cartella visibile, nota spostata | Così | OK | A |
| Impostazioni: Aspetto, Scrivere a mano, Strumenti e forme, Funzioni, I tuoi dati, Aiuto | Ogni interruttore, scelta e pulsante senza errori, niente fuori schermo | Così (177 controlli) | OK | A |
| Impostazioni › Funzioni › Registrazioni e Orario | Come sopra | Prima Indietro non chiudeva la lezione (bug 7) | Corretto | A |
| Impostazioni › Intelligenza artificiale | — | Nel browser la pagina non c'è (compare solo su Android e PC) | Non provata qui | T |
| Tutorial e guida | Il tutorial scorre i passi, la guida si apre | Prima Indietro non chiudeva il tutorial (bug 1) | Corretto | A |
| Tasto Indietro | Chiude ciò che è aperto, poi torna indietro; nella Home l'app va solo in secondo piano | Così dopo le correzioni | Corretto | A (simulato) + T |

## Prove sul tablet vero (21 dicembre, app di prova prova-1.9.08-debug)

- **Tasto Indietro vero** (adb, tasto di sistema): 9 casi su 9. Dalla Home l'app va in secondo piano senza chiudersi.
- **Fluidità** su pagine con 2.812 tratti: 74–81 fotogrammi al secondo scorrendo, 51–58 con lo zoom a due dita; scatto peggiore 0,17 s scorrendo con la pagina ingrandita.
- **Prove generali** (`tests/device/prove.mjs`): 37 su 39, nessun crash. **IA**: Gemma 10 domande giuste su 10 sui documenti da 500 pagine; Whisper trascrive bene i file audio.
- Due difetti trovati e corretti nella stessa PR:
  1. **Prima forma di una nota nuova**: con la penna ferma non si raddrizzava (6 volte su 6), dalla seconda sì. Appena aperta la nota la
     pagina è occupata, i controlli della penna ferma arrivavano in ritardo e venivano saltati. Ora, quando la penna si alza, se
     dai tempi degli eventi della penna risulta ferma da 0,8 s (e il tasto della S Pen non è premuto) la forma si fa lo stesso
     (`holdShape` in `InkPage.tsx`). Riprodotto qui con la pagina occupata: prima 0 su 4, ora 4 su 4.
  2. **Calcoli a mano con risultato sbagliato**: 1,25 × 0,8 + 3 letto «125*0.8+3» scriveva 103: la virgola scritta in fretta è lunga e
     scende sotto la riga, e non era contata (`lowMarks` in `textrec.ts`, ora fino a metà cifra se scende sotto la riga). Con la
     grafia disordinata delle prove la virgola è riconosciuta in 30 casi su 40 invece di 19. Un «+» letto «t» tra due numeri,
     senza altre lettere, ora è un più (`mathText`). Prova `tests/features/calcoli-1.9.08.cjs`.
- I calcoli scritti piccoli e in disordine restano letti giusti circa 1 volta su 4 (come a metà dicembre): è il lavoro di lungo periodo.
- Non provati: trascrizione dal vivo (volume del tablet a 0), primo avvio (cancellerebbe le note dell'app di prova), S Pen (a mano).

### Secondo giro (22 dicembre, app di prova prova-1.9.08-debug2)

- **Prima forma di una nota nuova: corretta.** Cerchio disegnato per primo in 8 note appena aperte: si raddrizza 8 volte su 8 (prima 0 su 6). Ovale, arco e S 8 su 8, la Z resta spezzata come deve. Nessun crash.
- **Calcoli: migliorati solo in parte.** Calcoli lunghi 3 giusti su 17 (prima 4), 5 risultati sbagliati scritti (prima 4). Calcoli disordinati 10 giusti su 30 (prima 8), 3 sbagliati scritti (come prima). Il riconoscitore legge in modo un po' diverso a ogni giro: uno o due calcoli di differenza non contano.
  - Corretto: il «+» letto «t» (3/4+2/5 dà 23/20).
  - Ancora sbagliati: 1,25×0,8+3 → 12253 (la virgola si perde ancora); (3+5)·(12−7):4 → 22; e^2+ln(1) → 8,3891; 0,5^2+0,75 → 1,25; (2−5)^2 → 46225; √16+3^2 → 7. Gli esponenti e le virgole letti male si ripetono a ogni giro.
  - Effetto nuovo: 144:12:3 e 2^10:2^8 sono letti giusti ma non danno più risultato (prima 144:12:3 dava 4). Causa: il puntino basso di un «:» scritto grande era preso per una virgola mancante. Corretto (`lowMarks`, il puntino sopra conta fino a mezza cifra), prova in `calcoli-1.9.08.cjs`; da riprovare sul tablet.
- **«Solo se la lettura è sicura»** (Impostazioni > Funzioni > Calcoli e tabelle, acceso di base; chiesto da Ia il 22 dicembre).
  Il risultato si scrive da solo solo se nella lettura c'è tutto quello che si vede nei tratti (`shapeDoubts` in `textrec.ts`):
  ogni meno (un tratto piatto da solo, a metà altezza, non la stanghetta di un 5), ogni esponente (un segno piccolo in alto
  dopo una cifra, non un «=» o il puntino di «:»), nessuna «/» senza linea di frazione o «:». Altrimenti compaiono solo
  «Passo per passo» e «Risultato» con la lettura, da controllare. Spento: tutto come prima.
  - Sulle 26 letture vere del tablet che hanno scritto un risultato (21 e 22 dicembre, coi riquadri veri dei tratti):
    13 giusti su 13 restano scritti, 8 sbagliati su 13 non vengono più scritti ((2−5)² → 46225, √16 + 3² → 7 due volte,
    e² + ln(1) → 8,39, 7 × (8 − 3)² due volte, 0,5² + 0,75 → 1,25, 2⁵ − 3³ → −1).
  - Restano scritti 5 sbagliati dove una cifra è letta come un'altra (7 letto 1, 1 letto 7, + letto ×) o la virgola si perde
    attaccata alla cifra: i tratti non mostrano che manca qualcosa.
  - Sulla scrittura finta di `calcoli-a-mano.cjs`: 6 giusti su 1.248 diventerebbero solo suggerimento.
  - Prove `tests/features/calcoli-sicuri-1.9.08.cjs` (letture vere) e `calcoli-sicuri-app-1.9.08.cjs` (nell'app: acceso
    niente risultato e suggerimento, spento il risultato scritto). Da riprovare sul tablet; novità da aggiungere alla release.

## Cosa serve il tablet vero

1. **Tasto Indietro di sistema**: nelle prove è simulato chiamando lo stesso codice del tasto (`__androidBack`); sul tablet va
   premuto davvero nei 9 punti della tabella dei bug.
2. **S Pen**: pressione, palmo appoggiato, tasto laterale (gomma o lazo), evidenziatore che non si trasforma in forma.
3. **Lag**: zoom a due dita su un PDF lungo (qui 21 fps con la CPU rallentata), scorrimento tra le pagine dopo la PR #69.
4. **IA, voce e trascrizione**: i modelli veri (Gemma, Whisper) non girano nel browser di prova.
5. **Scansione con la fotocamera**, notifiche dei promemoria ad app chiusa, widget.

## File toccati

- `src/backkey.ts` (nuovo aiuto `useBackClose`)
- `src/components/InkPage.tsx` (forma alla penna alzata), `src/textrec.ts` (virgole lunghe, «t» come più)
- `src/components/Tutorial.tsx`, `Editor.tsx`, `FindBar.tsx`, `NewSheet.tsx`, `ScanPanel.tsx`, `FontMaker.tsx`,
  `TimetableSettings.tsx`, `ImportSheet.tsx`, `MarkPopover.tsx`, `TextMarkBar.tsx`
- Prove: `tests/features/giro-completo-1.9.08.cjs`, `tests/features/funzioni-1.9.08.cjs`, `tests/features/calcoli-1.9.08.cjs` (nuove), `letture-tablet.cjs` (la «t» del caso |3/4|+|2/5| ora dà il risultato giusto), `tests/features/base.cjs`
  (porta scelta con `PORT`, come in `tests/perf`)
