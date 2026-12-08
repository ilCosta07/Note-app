# Lingue: archivio e come reintegrarle

Dal 1.9.04 l'app è **solo in italiano** (scelta di Ia, 8 dicembre 2026), per semplificare le prossime versioni.
Il lavoro sulle 54 lingue non è perso: è salvato intero nel ramo **`archivio/lingue`** su GitHub
(commit `8e214e8`, cioè `dev` subito prima della rimozione). Non va unito né cancellato.

## Cosa è stato tolto
- `src/lang/*.json`: i 54 file di traduzione (circa 3,5 MB), caricati solo quando si sceglieva la lingua.
- `src/lang-keys.json`: l'elenco dei testi italiani in ordine, a cui si appoggiano i file di traduzione.
- `i18n/`: gli strumenti per estrarre, dividere, controllare e inserire le traduzioni (`extract.cjs`, `chunks.cjs`, `check.cjs`, `put.cjs`, `keys.cjs`, cartelle `chunks/` e `tr/`).
- In `src/i18n.ts`: elenco `LANGS`, caricamento dei file (`initLang` con `import.meta.glob`), lingua del dispositivo (`deviceLang`), preferenza (`getLangPref`/`setLangPref`), forme del plurale, scrittura da destra a sinistra (`isRtl`).
- Impostazioni → Aspetto: la scheda «Lingua dell'app» (`LangCard` in `SettingsView.tsx`) e la sua voce nella ricerca.
- Primo avvio: il passo «Scegli la lingua» (`LangStep` in `Onboarding.tsx`); ora i passi sono 4.
- «Leggi ad alta voce»: tolta la scelta «Lingua della voce» (`StudyFeatures.tsx`); la voce è sempre italiana (`voiceLang` in `speak.ts`).
- Trascrizione: tolta la scelta «Lingua parlata» (Italiano / Inglese / Riconosci da sola, `TranscribeSettings.tsx`); si trascrive sempre in italiano (`getLang` in `transcribe.ts`).
- Guida: «Velocità e lingua della voce» diventa «Velocità della voce». La riga «lingua» nella nota di benvenuto non è toccata qui perché la PR #27 riscrive quella nota e la toglie già.

## Cosa è rimasto apposta
- Tutti i testi restano scritti come `$t('…')` e `$tx('…')`: ora restituiscono il testo italiano così com'è
  (con `{0}`, `{1}` riempiti). Così per reintegrare le lingue non serve toccare il resto del codice.
- `currentLang()` (sempre `'it'`), `locale()` (`'it-IT'`), `decSep()` (`,`), `dec()`.
- Restano: gli alfabeti per i PDF (per vedere bene testi in altre scritture), i linguaggi dei blocchi di codice e la funzione IA «Traduci» (che traduce un testo, non cambia la lingua dell'app).
- Le classi CSS `.lang-*` e `.ob-langs` in `styles.css` sono rimaste (non usate) per non toccare un file che cambiano altre PR.

## Come reintegrarle
1. Riportare i file dal ramo archivio:
   `git checkout archivio/lingue -- src/lang src/lang-keys.json i18n src/i18n.ts src/main.tsx`
2. In `src/components/SettingsView.tsx` riportare `LangCard` (e il suo import da `../i18n`), la voce
   «Lingua dell'app» nella ricerca e `<LangCard />` dopo `<ThemeCard />`. Il codice è in
   `git show archivio/lingue:src/components/SettingsView.tsx`.
3. Riportare anche le scelte di lingua della voce e della trascrizione: `git show archivio/lingue:src/components/StudyFeatures.tsx`, `…:src/components/TranscribeSettings.tsx`, `…:src/speak.ts`, `…:src/transcribe.ts`.
4. In `src/components/Onboarding.tsx` riportare il passo `'lang'` e `LangStep`
   (`git show archivio/lingue:src/components/Onboarding.tsx`).
5. Aggiornare le traduzioni dei testi nuovi scritti dopo il 1.9.03: `node i18n/extract.cjs`, poi
   `node i18n/chunks.cjs`, tradurre i blocchi nuovi in `i18n/tr/<lingua>/`, `node i18n/check.cjs`, `node i18n/put.cjs`.
6. `npx tsc --noEmit -p .`, build di prova e la prova `tests/features/lingue-1.9.04.cjs` va capovolta (ora controlla che la lingua *non* ci sia).

Per vedere tutta la differenza: `git diff archivio/lingue <ramo attuale> -- src/i18n.ts src/main.tsx src/components/Onboarding.tsx src/components/SettingsView.tsx`.
