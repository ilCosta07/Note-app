# Debug 1.9.06: giro completo dell'app (13 dicembre 2026)

Giro su `dev` (1.9.05) con la build di prova, su telefono (390×844), telefono in orizzontale (844×390), tablet (1280×800) e PC (1366×768); anche con tema scuro, testo e interfaccia grandi (160% / 150%) e primo avvio. Uno script cerca da solo scritte sovrapposte, testi che escono dal loro riquadro, pulsanti fuori dallo schermo o senza stile; il resto guardando le schermate.

Prova: `tests/features/debug-1.9.06.cjs telefono|tablet|pc` (build di prova su :4199). Su `dev` la prova fallisce, con queste correzioni passa (11 controlli sul telefono, 8 su tablet e PC).

## Corretti

| # | Problema | Dove | Correzione |
|---|---|---|---|
| 1 | Nelle finestre con un campo (nuova cartella, rinomina, nome etichetta…) restava solo l'ultima lettera scritta: «Storia moderna» diventava «a» | `dialogs.tsx` | il campo si seleziona solo all'apertura, non a ogni lettera |
| 2 | Telefono: la barra della nota a mano non entrava; scelto uno strumento, Annulla e Ripeti uscivano dallo schermo a sinistra | `styles.css` | pulsanti un po' più stretti sotto i 480 px: la barra predefinita entra da 360 px in su |
| 3 | Ricerca: con «nel testo» sotto la scheda, il titolo veniva schiacciato e finiva sotto l'ora | `styles.css` | la scheda cresce invece di schiacciare titolo e data |
| 4 | Sposta: senza cartelle diceva di crearne una «dal pulsante +», che non ha quella voce | `Folders.tsx` | «Nuova cartella» direttamente in Sposta: la crea e ci mette la nota |
| 5 | Note senza titolo: schede in alto e recenti tutti «Senza titolo», impossibile distinguerle | `db.ts` (`firstLine`), `LinkChip.tsx`, `Editor.tsx`, `NoteList.tsx` | si chiamano con la prima riga scritta (in grigio nella lista) |
| 6 | Telefono, testo grande: i nomi della barra in basso si accavallavano e uscivano dallo schermo; il + copriva Impostazioni | `look.css`, `styles.css` | la barra in basso non viene ingrandita due volte; nomi su una riga con «…» |
| 7 | Menu «Ordine e vista» con testo grande: «in uso» più grande del nome | `styles.css` | la nota piccola segue la grandezza del nome |
| 8 | Calendario: il numero di note («9+») copriva il numero del giorno | `styles.css` | il numero di note va sotto il giorno |
| 9 | Impostazioni → Funzioni: Azzera, Scansiona, Ascolta e Apri impostazione erano pulsanti grigi del browser | `StudyFeatures.tsx` | stile dei pulsanti dell'app |
| 10 | Tablet/PC: il pannello grigio a sinistra della home finiva a metà schermo | `look.css` | arriva fino in fondo |
| 11 | Telefono: nei gesti con le dita il nome andava su tre righe accanto al menu | `styles.css` | il menu va sotto il nome |
| 12 | Telefono: nel menu + le descrizioni erano tagliate a metà parola | `calm.css` | due righe |
| 13 | Tutorial della home sul telefono: il passo «Impostazioni» non indicava niente (l'icona è nella barra in basso) | `Tutorial.tsx` | indica Impostazioni nella barra in basso |
| 14 | Orario sul telefono: il venerdì era fuori vista e la griglia non si sposta di lato col dito | `styles.css` | i giorni si dividono la larghezza |
| 15 | I tuoi dati: la casella «Con registrazioni, PDF e immagini» era staccata dal suo testo | `styles.css` | casella e testo sulla stessa riga (vale per tutte le caselle così) |
| 16 | Flashcard, Nuova carta: scrivendo subito non succedeva niente (nessun campo pronto); la X era attaccata al titolo | `Deck.tsx`, `styles.css` | il campo Domanda è pronto; X a destra (anche Quiz e Importa/esporta) |

## Annotati, non toccati (aree di altri lavori o da decidere)

- **Portapenne** (lavoro «Correggere immagini e controllo completo»): sul telefono in orizzontale copre buona parte della pagina; con una pagina corta copre la riga «Modificata…» (scorrendo si vede).
- **Pannello dello zoom** su tablet e PC: si apre al centro, lontano dal pulsante «100%» in alto a destra.
- **Doppio ingrandimento**: con «Grandezza del testo» e «Grandezza dell'interfaccia» insieme, i testi in `rem` dentro i pannelli ingranditi crescono due volte (corretti barra in basso e «in uso»; il resto è da rivedere insieme, con una regola unica).
- **Impostazioni → Strumenti e forme**: riquadro dentro riquadro (Posizione, Nella barra); «Promemoria e avvisi» ha lo stesso nome due volte (titolo e interruttore).
- **Benvenuto** (tutorial della home): dice «tutto sincronizzato su telefono, tablet e computer», vero solo con un account.
- **Prove vecchie**: `backup-1.9.03.cjs` cerca `src/backup_old.ts`, che non esiste più.

## Prove esistenti (stessi risultati di `dev`)

- OK: hooks 25, lingue 14, ui 7, unit 21, lazo-figure 12, navigazione-riassunto 29, pagine-fluide 8, scorrimento-libero 42, zoom-portapenne-cerca 51.
- `lazo-riquadri-1.9.04`: 301 OK, 2 FAIL (basso-destra, destra sul telefono): uguali su `dev`.
- `frecce-a-mano` 11/11 e `calcoli-a-mano` 7/41: uguali su `dev` (le correzioni sono nella PR #32, non ancora unita).
- `backup-1.9.03`: non parte (modulo che non esiste più).
