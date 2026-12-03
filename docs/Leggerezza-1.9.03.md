# App più leggera — misure e interventi (2 dicembre 2026)

Misure sul PC (Chromium, build `--mode test`, finestra 1280×800 a densità 2 come il tablet), confronto tra `dev` e questo ramo. Il tablet era occupato dalle prove della 1.9.03: **le prove sul tablet vero sono ancora da fare** (vedi in fondo).

## Fatto in questo ramo

| # | Cosa | Dove | Misura prima → dopo |
|---|---|---|---|
| 1 | La nota aperta non è più tenuta **due volte** in memoria: le schede in alto leggevano ogni nota aperta per intero (tutta la scrittura) solo per mostrarne il titolo, e la tenevano lì. Ora leggono solo il titolo delle altre schede; quello della nota aperta arriva dall'editor. | `src/components/LinkChip.tsx` (`Tabs`), `Editor.tsx` (prop `currentTitle`) | Nota da 20 pagine × 1.500 tratti: memoria JavaScript **123 → 44 MB** all'apertura, **127 → 55 MB** dopo zoom e scorrimento (insieme al punto 2) |
| 2 | I punti della scrittura letti dal database vengono ricopiati in una lista compatta all'apertura della nota (stessi numeri, 8 byte invece di ~20 l'uno). Nulla viene salvato. | `src/db.ts` (`compactInk`), `Editor.tsx` | Da solo: 123 → 103 MB sulla stessa nota |
| 3 | La libreria della sincronizzazione (Supabase, ~120 KB, un nono del codice letto all'avvio) si carica solo per chi ha fatto l'accesso o quando si preme Accedi/Crea account. Prima partiva sempre, con i suoi timer. | `src/sync.ts`, `src/files.ts` (solo il tipo) | Codice letto all'avvio **1.209 → 1.110 KB**; avvio con CPU rallentata ×6: mediana 747 → 697 ms |
| 4 | I PDF aperti si chiudono dopo 2-3 minuti senza uso (si riaprono da soli quando servono). Prima ogni PDF restava aperto fino alla chiusura dell'app, anche quelli aperti solo per disegnare l'anteprima nella home. | `src/files.ts` (`getPdf`, `renderPdfRegion*`) | Un PDF aperto tiene il file intero più caratteri e immagini (spesso decine di MB) |
| 5 | Esportare una nota con PDF in PDF non lascia più in memoria i PDF di partenza. | `src/exporter.ts` (`notePdf`) | — |
| 6 | **IA**: il modello (1-3 GB di memoria) viene liberato dopo 10 minuti senza domande, o 1 minuto dopo che l'app è andata in secondo piano; si ricarica da solo alla domanda successiva (compare «Sto caricando il modello…»). Sul PC il server di llama.cpp si ferma dopo 10 minuti senza domande. | `android/.../GemmaPlugin.java` (`freeLater`, `handleOnStop/Start`), `desktop/gemma.cjs` (`stopLater`) | Con il modello caricato Android chiude l'app in secondo piano molto prima: per questo «ricaricava il modello a ogni apertura» |
| 7 | **Cronologia**: la scrittura di ogni pagina è salvata una volta sola e condivisa da tutte le versioni in cui quella pagina non è cambiata (prima ogni versione era una copia intera della nota). Le copie che nessuna versione usa più vengono tolte. | `src/db.ts` (`packVersion`, `fullVersion`, `dropUnusedStrokes`, tabella `vstrokes`), `History.tsx` | Nota da 4 pagine, 6 versioni: spazio **23 → 8 MB**; il ripristino della versione più vecchia dà gli stessi tratti di prima |
| 8 | **Salvataggio delle note enormi**: i punti di ogni pagina sono salvati in un unico blocco di numeri e solo le pagine cambiate vengono preparate di nuovo. Alla lettura le pagine si ricostruiscono quando servono (l'elenco e le anteprime non le ricostruiscono). | `src/db.ts` (`packNote`, `unpackNote`, `slimNote`) | Blocco dell'app a ogni salvataggio della nota da 20 pagine (CPU ×4): **~2,1 s → 0,4 s**; elenco con 30 note a mano: 3,9-7,3 s → 2,4 s |

Prove: `tsc --noEmit` pulito; Playwright (script in `/mnt/project-files/verifica/leggerezza/`): memoria della nota pesante, 10 tratti scritti e salvati (1.510 tratti nella pagina), titolo della scheda giusto, accesso: modulo visibile e libreria caricata solo dopo «Accedi», con una sessione salvata la libreria si carica all'avvio; PDF: disegnato all'apertura e di nuovo dopo la chiusura automatica, anche nelle pagine più in basso. Nessun errore in console.

Guida e novità: la riga della guida sull'IA (`src/guide.ts`) e le novità della 1.9.03 sono riscritte dalla PR 7; la frase sul modello liberato dopo 10 minuti va aggiunta lì all'unione, per non creare conflitti.

## Seconda parte (dopo l'unione della 1.9.03)

| # | Cosa | Dove | Misura prima → dopo |
|---|---|---|---|
| 9 | **Fogli di scrittura liberati in pausa**: il foglio dove si disegna il tratto in corso (e la sua copia) si restituisce 20 secondi dopo l'ultimo tocco e si ricrea al tocco successivo. | `src/components/InkPage.tsx` (`freeLiveLater`) | Fogli in memoria dopo zoom e scorrimento: **115 → 66 MB**; scrittura subito dopo la pausa provata (22 tratti salvati) |
| 10 | **Avvio**: editor, Impostazioni e cartella sicura si caricano quando si aprono. | `src/App.tsx` (`lazy`) | Codice letto all'avvio **1.153 → 680 KB**; avvio mediano 667 → 620 ms |
| 11 | **Pressioni dei tratti** tenute in `Float32Array`. | `src/ink.ts` (`pressCache`) | ~10% della memoria della nota |
| 12 | **Timer di studio**: niente più controllo ogni secondo né ridisegno ogni 0,5 s quando nessun timer è attivo. | `src/timer.ts` | Meno risvegli (batteria) |

Lasciati così:
- `WHOLE_PAGE_PX` (pagina intera fino a 9 milioni di pixel): abbassarlo rende lo zoom meno nitido e i fogli liberati al punto 9 danno già quasi tutto il guadagno.
- Motore matematico scaricabile (12,3 MB dell'APK): sarebbe una modalità nuova, e Ia ha chiesto di non aggiungerne per ora. R8 resta da valutare con prove sul tablet.

## Da provare sul tablet (quando è libero)
- Scrittura dopo 20 s di pausa (il primo tratto deve comparire subito).
- Timer di studio: passaggio da solo alla fase successiva.
- Memoria con la nota pesante (prima 424 → 695 MB dopo zoom e scorrimento) e con 2.000 note (~340 MB).
- IA: domanda, 10 minuti di attesa, nuova domanda (deve ricaricare con «Sto caricando…»); app in secondo piano per 2 minuti e ritorno.
- Note con PDF: aprire, tornare alla home, aspettare 3 minuti, riaprire e scorrere.
- Accesso e sincronizzazione con un account (se usato).
