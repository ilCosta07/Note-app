# Verifica 1.9.02 — prove dopo le correzioni (2 dicembre 2026)

Build di prova (`--mode test`) del ramo della PR #5 unito con `dev` (grafica nuova compresa). Chromium senza scheda video su un PC del cloud: i tempi assoluti sul tablet sono diversi, i confronti valgono. Script in `/mnt/project-files/verifica/1.9.02/`.

## Esito: tutto passato, nessun crash, nessun errore JavaScript

| Prova | Prima | Ora |
|---|---|---|
| Memoria della schermata iniziale con 3000 note (500 a mano) | 334 MB | 11 MB |
| Blocchi lunghi scorrendo una nota da 40–80 pagine (30–40 scatti) | ~350–500 ms | 0–150 ms |
| Salvataggio dopo aver scritto su una nota da 80 pagine × 500 tratti | 3 blocchi, ~1,7 s in tutto, dopo ogni pausa di 0,4 s | 1 blocco di ~0,6 s dopo una pausa di 3 s (+1 copia della cronologia ogni 10 minuti) |
| Ctrl+Z / Ctrl+Y su PC | non facevano nulla | annullano e ripetono (2420 tratti attesi, 2420 salvati) |
| Chiedi alle note (17 controlli), correzioni (9), anteprime, backup su PC, pannello sul telefono | — | tutti OK |
| Prove pesanti s2, s3, s7, s8, s9 (lista, nota enorme, apri/chiudi 60–150 volte, annulla/ripeti) | — | OK, memoria stabile (5–21 MB dopo i giri) |

## Corretti anche
- Anteprima di una nota di testo lunghissima in un solo paragrafo: finiva intera nella scheda (megabyte nella pagina, la schermata iniziale si fermava). Ora solo l'inizio.
- Backup «Esporta» su Android (segnalato dalle prove pesanti 1.9.02): ora il file viene scritto a pezzi in Documenti/Note/Backup (o nella cartella dell'app) e poi offerto a «Condividi o salva». Sul PC si scarica come prima (provato). Su Android da provare sul telefono.

## Lasciati così (limiti noti)
- Scrivere in una nota di testo di 300.000 parole **in un solo paragrafo** è lento (~0,6 s a tasto): è il browser che rifà l'impaginazione del paragrafo enorme, il codice dell'app impiega ~25 ms a tasto. Con paragrafi normali non succede.
- Il salvataggio di una nota a mano enorme copia la nota intera (~0,6 s per 40.000 tratti): ora avviene solo dopo una pausa; toglierlo del tutto richiede di salvare le pagine separatamente (cambio del database, da valutare).
- Gomma lenta su pagine con migliaia di tratti (ridisegna tutta la pagina a ogni passata): non toccata ora perché la gomma è legata al «flash con lo zoom» da provare sul tablet; da fare insieme.
- Backup .zip molto grandi costruiti in memoria; copia di sicurezza della registrazione riscritta intera ogni 20 s (dalle prove pesanti, minori).

## Da provare sul tablet
- Chiedi alle note con Gemma vera (tempi di «Approfondita»), Esporta backup su Android, scorrimento veloce e scrittura su una nota lunga.
