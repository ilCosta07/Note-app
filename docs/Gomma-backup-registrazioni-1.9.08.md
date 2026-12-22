# Gomma, backup e copia della registrazione (1.9.08)

I tre limiti segnati nelle prove pesanti della 1.9.02 erano già stati affrontati nella 1.9.03, ma non erano mai stati
rimisurati. Qui il confronto fra la 1.9.02, dev del 21 dicembre 2026 e questa modifica.

## Misure (browser su PC, senza GPU)
| Prova | 1.9.02 | dev | Ora |
|---|---|---|---|
| Stessa passata di gomma, 1.500 tratti | 8,2 s | 1,4 s | non ripetuta |
| 5.000 tratti | 23,5 s | 1,5 s | non ripetuta |
| 20.000 tratti | la prova si interrompe per il tempo | 3,3 s | 2,8 s |
| 5.000 tratti, CPU 4x (due prove) | - | 7,5 e 6,6 s, p95 117 e 67 ms | 5,5 e 5,9 s, p95 50 ms |
| 20.000 tratti, CPU 4x | - | 18,8 s, p95 333 ms | 11,8 s, p95 183 ms |
| 20.000 tratti, CPU 4x, gomma a tratto intero | - | 20,5 s, p95 450 ms | 12,6 s, p95 233 ms |
| Esporta backup .zip da 430 MB, memoria in più | 1.433 MB | 559 MB (pagina: 191 MB) | non toccato |
| Importa lo stesso backup, memoria in più | 1.404 MB, 3 s | 617 MB, 10 s | non toccato |
| Copia di sicurezza, 30 minuti di lezione (11 MB) | 502 MB scritti | 11 MB scritti | non toccato |

«p95»: 95 fotogrammi su 100 durano meno di così. Backup e registrazione sono stati provati insieme, quindi i secondi
sono indicativi; la memoria e i byte scritti no. La registrazione è simulata e accelerata (90 copie). Dopo una chiusura
improvvisa la registrazione torna nella nota tutta intera, e lo zip passa `unzip -t`.

## Correzione (`src/eraser.ts`, usato da `InkPage.tsx`)
- La pagina si divide in quadretti quando la gomma tocca il foglio: a ogni passo si guardano solo i tratti vicini.
  Prima, per ogni passo di una passata veloce, si riguardavano tutti i tratti della pagina e si rifaceva l'elenco.
- L'elenco dei tratti si rimette insieme una volta per fotogramma, il cerchio della gomma si disegna una volta per movimento.

## Prove
- `tests/features/gomma-1.9.08.cjs`: 60 pagine casuali (gruppi, livelli, tratti lunghi, punti, due tipi di gomma):
  risultato identico al vecchio modo.
- Gomma, Annulla, Ripeti, immagini, pagine fluide: a posto. Dopo la gomma la pagina è uguale, pixel per pixel, a quella riaperta.
- Misure: `tests/perf/gomma.cjs`, `backup-memoria.cjs`, `registrazione-copia.cjs`.

## Resta
- Con 20.000 tratti e CPU rallentata la gomma non è ancora del tutto fluida: il tempo rimasto è soprattutto disegno.
- Da provare sul tablet vero.
