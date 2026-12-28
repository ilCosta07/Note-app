# Note-app — istruzioni e contesto per chi lavora su questo repository

App di note personali (Android telefono + tablet con penna, Windows), gratuita, tutta sul dispositivo.
Stack: Vite + React + TypeScript, Dexie (IndexedDB 'note-app'), Capacitor (Android), Electron (Windows).

## Regole dell'utente (sempre)
- Rispondere **sempre in italiano**. L'app è **solo in italiano** dal 1.9.04 (scelta dell'utente): niente traduzioni. Il lavoro sulle 54 lingue è nel ramo `archivio/lingue`; come reintegrarlo in `docs/Lingue-archivio.md`. Scrivere comunque i testi come `$t('…')`.
- **Lavorare in autonomia** (non chiedere conferma passo per passo); se ci sono dubbi o proposte, chiedere/proporre.
- **Ogni funzione è facoltativa** (si attiva/disattiva) e **tutto ciò che l'app trasforma si riporta com'era** ("Torna com'era").
- **IA tutta locale e offline**, scaricabile dall'app (Whisper, Gemma 4 E2B: Android LiteRT-LM, PC llama.cpp GGUF). Nessuna piattaforma esterna.
- Test **molto accurati** (Playwright sulla build `--mode test`); aggiornare **guida** (`src/guide.ts`), tutorial e novità quando cambia qualcosa.
- Non chiedere mai chiavi segrete / service_role / password del DB. L'email dell'utente è privata.
- Per i sottocompiti di ricerca e test scegliere modelli più economici.
- **Un push su `main` è una release** (GitHub Actions `android.yml` compila APK + Windows, `APP_VERSION` = versione). Lavorare su `dev` (verifica `android-check.yml`), poi unire in `main` quando l'utente vuole pubblicare.

## Stato al 21 dicembre 2026
- **Debug completo 1.9.08** su `dev` con PR #63–#69 (ramo `claude/project-thread-ep8tat`, PR verso `dev`): 9 finestre che non si chiudevano col tasto Indietro (aiuto `useBackClose` in `src/backkey.ts`). Rapporto `docs/Debug-1.9.08.md`; prove `tests/features/giro-completo-1.9.08.cjs` (ogni pulsante e ogni voce di menu, con Indietro) e `funzioni-1.9.08.cjs`. `base.cjs` accetta `PORT`.

## Stato al 28 dicembre 2026 (sera)
- **1.9.09** (release da `dev` → `main`): PR #76, analisi completa. Grafica rifinita in `src/rifinitura.css` (caricato per ultimo), cronologia versioni (`keepBefore`, `closeVersion`, `sealHistory`, `forgetHistory`, `dropFilesOf` in `db.ts`), casi limite con testo ingrandito e schermi piccoli, nome della cartella una volta sola, schede in alto solo da due note aperte, «Libera spazio» (`leftovers` in `db.ts`). `FEATURES_VERSION='1.9.09'`. Rapporto `docs/Analisi-1.9.09.md`; prove `usi-1.9.09.cjs` e `grafica-1.9.09.cjs` sulla libreria realistica `libreria.cjs`. I plurali si scrivono `$t("{0} {0|carta|carte}", [n])`. Pubblicata senza prova sul tablet (scelta di Ia): S Pen, IA, trascrizione, notifiche e widget da provare.

## Stato al 28 dicembre 2026
- **1.9.08** (release da `dev` → `main`): PR #63–#73 (schede della home, promemoria e ricerca, portapenne max 15 con ordine, parallelogramma e rombo, forme con l'evidenziatore, lazo tra le pagine e Incolla, pagine come immagini finite, tasto Indietro, scorciatoie, gomma per zone, caselle di testo e blocchi tra le pagine, «Solo se la lettura è sicura»). `FEATURES_VERSION='1.9.08'`. Rapporto `docs/Debug-1.9.08.md`.

## Stato al 15 dicembre 2026
- **1.9.07** (release da `dev` → `main`): PR #55–#60 (freccia indietro, correzioni dei giri novizio/esperto, scala unica `src/armonia.css`, caselle/slider/lazo, home uniforme, portapenne) + scorrevolezza (riconoscimento in sottofondo che aspetta la quiete `waitQuiet` in `hwindex.ts`, miniature PDF in coda con cache in `PageNav.tsx`, `content-visibility` sulle pagine lontane) e correzioni del secondo giro (cestino con Annulla, casetta che torna alla cartella, «+» del portapenne che chiede lo strumento, ricerca che perdona un errore, elenchi automatici, Interrogami con «non lo so»). `FEATURES_VERSION='1.9.07'`. Prove `tests/features/grafica-1.9.07.cjs`, `correzioni-1.9.07.cjs`, misure di fluidità `tests/perf/`.

## Stato al 14 dicembre 2026
- **1.9.06** (release da `dev` → `main`, ramo `claude/project-thread-43ea61`): PR #31, #32, #49, #50, #51, #52 (pagine fluide, calcoli e frecce a mano, «Impara la mia scrittura», forme e immagini, testo dal vivo, debug completo, scorrimento col dito). `FEATURES_VERSION='1.9.06'`. Note `docs/Debug-1.9.06.md`, `docs/Correzioni-1.9.06-*.md`.

## Stato al 9 dicembre 2026
- **1.9.05** (release dal ramo `claude/project-thread-q9d8zf`, via `dev` → `main`): PR #41 (Home e indietro nelle note, riassunto IA formattato `aimd.ts`, importazione con cartelle ed etichette) e PR #42 (pannello zoom, portapenne calmo, strumento `find` «Cerca nella nota», riquadro `matchLines`). `FEATURES_VERSION='1.9.05'`. Note `docs/Correzioni-1.9.05-navigazione.md`, `docs/Correzioni-1.9.05-zoom-portapenne-cerca.md`.

## Stato all'8 dicembre 2026
- **1.9.04** (release unica dal ramo `claude/project-thread-yif7se`, via `dev` → `main`): PR #28–#37 unite e provate sul tablet vero (build 09a360f). Note `docs/Note-1.9.04-novita.md`, prove `docs/Verifica-1.9.04.md`. Registrazioni: `KeepAliveService` (startForegroundService solo all'avvio di una registrazione), testo dal vivo in due passate (Base + Small, `__liveTimes`). Salvataggio dei tratti a 4 byte (`packStrokes` in `db.ts`). Prove sul tablet: `tests/device/prove.mjs` (anche `forme`, `trascrizione` con parole giuste e ritardo). Calcoli a mano verso il 97%: commit dopo la release sul ramo `claude/project-thread-8tjn1z`.

## Stato al 2 dicembre 2026
- **1.9.04** (ramo `claude/project-thread-v9dpff`, PR verso `dev`): barra vera a tutta larghezza sotto le note aperte (strumenti a sinistra; zoom, Altro e campo «Cerca strumento» a destra; nella lista della barra il segno `BAR_SPLIT` '|' divide sinistra e destra, si sposta in Impostazioni; `bar-merge` spento di base e senza interruttore; penna/dito in Altro; tutorial nota di 4 passi), zoom solo come percentuale (− + e scorrimento libero nel pannello), nome col dito tenuto, niente nomi sotto le icone di base, riquadro di «Cerca» preciso (`wordBox` in `FindBar.tsx`), logo dei quadranti (`planeIconSvg`). `FEATURES_VERSION='1.9.04'`. Rapporto `docs/Correzioni-1.9.04-zoom-ricerca.md`.
- **1.9.03** (ramo `claude/project-thread-yif7se`, PR verso `dev`): correzioni dalla prova sul tablet. Calcolo esatto `src/exactcalc.ts` + lettura per forma (puntino, esponenti, frazioni: `mathLayout` in `textrec.ts`), zoom nitido a metà gesto e centrato (`Editor.tsx`), tutorial uniforme, orario come settimana (`TimetableSettings.tsx`), laser con scia (`getLaser` in `ink.ts`), avviso modello pronto (`modelwatch.ts`, `ModelReady.tsx`), nota di benvenuto (`welcome.ts`), colori delle penne riordinati, primi riordini delle opzioni. Note `docs/Note-1.9.03-novita.md`, prove `docs/Verifica-1.9.03.md`, proposte opzioni `docs/Opzioni-1.9.03.md`. Nelle prove `newsSeen='1.9.03'`.
- **1.9.02** su `dev`: riordino di impostazioni e menu (PR #3) + opzioni di «Chiedi alle tue note» (fonti, stile, completamento, Ferma) e correzioni dalle prove pesanti (lista leggera `slimNote`/`scanNotes` in `db.ts`, Ctrl+Z/Ctrl+Y su PC, scorrimento note lunghe). Note: `docs/Note-1.9.02-novita.md`; prove: `docs/Verifica-1.9.02.md`.
- **1.9.01 (correzioni) nella PR #2 verso `dev`** (ramo `claude/project-thread-yyhnl7`): verifica completa di bug/lag e correzione di tutti i punti medi e quasi tutti i minori. Rapporto `docs/Verifica-1.9.01.md` (provato, dedotto, lasciato così, da provare sul tablet); note `docs/Note-1.9.01-novita.md`. Backup in un file ora `.zip` con file, cartelle e tag (`backup.ts`); quiz a gruppi di 6 domande (`aigen.ts`); `log` = logaritmo naturale anche nei grafici.
- **1.9 pubblicata** il 2 dicembre ~01:30 (release `v1.9-build24`: APK + Windows). Novità: `docs/Note-1.9-novita.md`; piano tutto spuntato: `docs/Piano-1.9.md`.
- Da riprovare sul tablet: crash dei puntini, flash della gomma con lo zoom, agganci delle forme, voce più chiara, Gemma (Chiedi alle note, riassunto, quiz, traduzione).
- Prossimo: revisione dell'interfaccia insieme all'utente (chiedergli prima cosa non lo convince; nuova forma delle penne e dello spessore, gruppi degli strumenti); cartelle condivise in sola lettura (servono server e scelta Supabase/Oracle).
- Rimandati dall'utente: plugin Everything Claude Code e spostamento nel progetto app-unti.

## Mappa del codice (principali)
- Pagine a mano: `src/components/InkPage.tsx` (input, disegno, forme, lazo, calcoli vivi, tabelle, fuori dal foglio), `src/ink.ts` (tratti, strumenti, portapenne), `src/geometry.ts` (riconoscimento forme), `src/shapes.ts` (forme, frecce, assi, funzioni), `src/components/Selection.tsx` (lazo, modifica forme).
- Editor e note: `src/components/Editor.tsx`, `InkBlock.tsx`, `InkToolbar.tsx` (barra, portapenne, opzioni penne), `PageNav.tsx`, `FindBar.tsx`.
- Registrazioni: `src/recorder.ts`, `src/livestt.ts` (dal vivo), `src/transcribe.ts` (Whisper), `src/components/RecPanel.tsx`.
- IA per studiare: `src/aiassist.ts`, `src/components/AssistPanel.tsx` (evento `ai-assist`); quiz e flashcard su misura `src/aigen.ts` (classe `Series`: copertura di tutto il materiale, esempi solo nella serie) + `src/components/GenPanel.tsx`. Orario: `src/timetable.ts`. Voce: `src/voicefilter.ts`. Mappe: `src/components/MindMap.tsx`. Slider unico: `src/components/Slider.tsx`. Reflow: `src/reflow.ts`.
- Calcolo: `src/components/MathPanel.tsx`, `src/quickcalc.ts`, `src/mathintent.ts`, `src/mathspot.ts`, `src/bases.ts`, `src/fnplot.ts`.
- Studio: `src/study.ts`, `src/components/Deck.tsx`. Accessibilità: `src/access.ts`. Widget: `src/widgets.ts` + `android/.../NoteWidget.java`, `ListWidgets.java`.
- Android nativo: `android/app/src/main/java/it/ilcosta/note/`. Desktop: `desktop/`.

## Test
- Build di prova: `npx vite build --mode test --outDir <cartella>` servita con `vite preview` (le prove usano mock: `__hwMock`, `__gemmaMock`, `__sttMock`, `__liveMock`, `__wordAsk`).
- Negli script di prova impostare in localStorage `newsOn='0'` (le Novità non coprono mai la pagina, qualunque sia la versione), `newsSeen='1.9.09'`, `tourList/tourNote/fingerChosen/onboarded='1'`, `quoteOn='0'`, `lang='it'`.
- `npx tsc --noEmit -p .` prima di ogni commit.
