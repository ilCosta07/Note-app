# Note 1.9.04 — novità e correzioni

Seconda serie di correzioni dalle prove sul tablet (7–8 dicembre 2026), più le richieste nuove. Da questa versione l'app è **solo in italiano** (il lavoro sulle altre lingue è nel ramo `archivio/lingue`, vedi `docs/Lingue-archivio.md`).

## Barra, zoom e ricerca
- **Barra vera a tutta larghezza** sotto le note aperte: annulla, ripeti e pochi strumenti a sinistra; zoom (percentuale con − e +), Altro (⋯) e «Cerca strumento» a destra. In Impostazioni → Barra strumenti si sceglie cosa sta a sinistra e cosa a destra. Tenendo il dito su un'icona se ne vede il nome. Tutorial della nota in 4 passi.
- **Zoom solo come percentuale**: pannello con −/+, 100%, Adatta alla larghezza, Pagina intera e scorrimento libero; sul PC Ctrl+rotella, Ctrl + e Ctrl −.
- **Cerca nella nota**: il riquadro giallo segna solo la parola trovata e resta al suo posto con lo zoom (`wordBox` in `FindBar.tsx`).

## Registrazioni e trascrizione
- **Microfono per la voce lontana**: Normale, Aula, Aula grande (Impostazioni → Registrazioni e trascrizione). In Aula e Aula grande la voce si alza fino a +36/+48 dB, il filtro anti-rumore del sistema resta acceso, un limitatore tiene i picchi intorno a −3 dB.
- **Niente più chiusure all'avvio della registrazione** (`KeepAliveService`: `startForegroundService` solo per avviare una registrazione, tipo microfono, `stopSelfResult`) e **salvataggio entro 3 s** da «Ferma e salva» (il testo dal vivo non fa più aspettare).
- **Testo dal vivo in due passate** (`livestt.ts`): parole subito con Whisper Base, ogni frase finita riletta con Small; modelli riscaldati all'avvio della registrazione; encoder grande quanto il pezzo; un quarto di secondo di sovrapposizione tra le finestre; correzione di una scrittura fuori buffer nel VAD di whisper.cpp.

## Pagine a mano
- **Calcoli a mano**: integrali (∫ … dx), derivate (d/dx, f′(x), y′), limiti, Taylor e MacLaurin, parentesi quadre e graffe, scrittura tremolante, veloce o storta (`level()` raddrizza la riga). Mai un risultato da una lettura non valida.
- **Frecce disegnate a mano** (`handArrow` in `shapes.ts`): in un tratto, linea + V, linea + due trattini, anche curve.
- **Cerchi, ovali e curve**: un cerchio chiuso oltre l'inizio resta cerchio; l'ovale cresce dai due lati col centro fermo e non gira; «Libera / Cerchio»; una curva a mano diventa una linea curva («Linea curva» nelle Forme). **Grafici modificabili** con un tocco (`GraphEditor.tsx`).
- **Lazo più preciso**: barra, menu e maniglie restano dentro la pagina; trascinamento senza scatti.
- **Penna e portapenne**: gesti con il polso appoggiato, portapenne fluido che si gira di lato e diventa trasparente sotto la penna, righello e linee trascinabili.
- **Pagine fluide**: le pagine si disegnano in un worker (OffscreenCanvas); salvataggio delle note piene con punti a 4 byte e cronologia impacchettata (le note vecchie si leggono come prima).
- **Inserire pagine** prima o dopo quella aperta; dopo l'importazione di un file l'app chiede cartella, etichette e titolo.

## PDF
- **Evidenziatore sotto il testo** dei PDF (anche nel PDF esportato) e un solo cursore di scorrimento.
- **Apri con / Condividi** da un'altra app: il PDF si apre nell'app delle note, come attività a sé.

## Primo avvio e guida
- Primo avvio in 5 passi, senza la scelta della lingua; l'ultimo apre il quaderno **«Guida di Note»** a capitoli con schermate vere (al posto della nota di benvenuto).

Prove: `docs/Verifica-1.9.04.md`.
