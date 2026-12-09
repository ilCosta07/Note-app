# 1.9.05 — Forme in ritardo (maniglie, spostamento, rotazione, lazo, grafici)

Segnalazione di Ia sulla 1.9.04 (build28): le forme disegnate si muovono in ritardo e anche le modifiche sono in
ritardo, praticamente inutilizzabili.

## Causa
A ogni movimento della penna su una maniglia (ovale, cerchio, linea, curva, rotazione, spostamento), sulla
selezione del lazo o sul riquadro di un grafico, `InkPage` chiedeva al disegnatore in secondo piano (`inkworker`)
**tutta la pagina** con la forma nella nuova posizione: la pagina intera veniva reimpacchettata sul filo principale
e ridisegnata nel worker. Ogni nuova richiesta scartava quella precedente non ancora tornata, quindi su una pagina
con un po' di scrittura **nessun disegno arrivava mai finché la penna si muoveva**: le maniglie seguivano la penna,
la forma restava ferma al vecchio posto e compariva nel posto nuovo solo dopo aver alzato la penna.

## Correzione (aspetto invariato)
- `showMoving` / `endMoving` in `InkPage.tsx`: all'inizio del trascinamento la pagina sotto viene ridisegnata una
  sola volta senza ciò che si sposta, e solo nel riquadro dove stava (`renderPart`); a ogni movimento si ridisegna
  solo la forma (o la selezione, o il grafico) sulla tela del tratto, sopra la pagina. Quando la modifica è salvata
  la pagina si ridisegna intera come prima (stesso disegno finale).
- Selezione col lazo senza post-it/immagini: l'anteprima non rifà più tutto `InkPage` (React) a ogni movimento.
- `GraphEditor`: il grafico viene rifatto una volta per fotogramma con l'ultima posizione (prima a ogni evento).

## Tempi (pagina con 600 tratti di scrittura, penna a ~120 Hz, 60 movimenti)
Ritardo = tempo tra un movimento della penna e il primo disegno nuovo sullo schermo.

| Gesto | PC: aggiornamenti/s | PC: ritardo medio | Tablet virtuale (CPU 4x): aggiornamenti/s | Tablet: ritardo medio (p95) |
|---|---|---|---|---|
| Maniglia dell'ovale | 0 → 35 | 763 → 1 ms | 0 → 19 | 1600 (2746) → 3 (5) ms |
| Ovale spostato | 0 → 44 | 777 → 1 ms | 0 → 19 | 1566 (2840) → 3 (5) ms |
| Ovale ruotato | 0 → 35 | 767 → 1 ms | 1 → 19 | 897 (1834) → 4 (7) ms |
| Selezione col lazo spostata | 0 → 146 | 914 → 1 ms | 0 → 97 | 1405 (2629) → 4 (6) ms |
| Grafico ingrandito | 0 → 66 | 827 → 1 ms | 0 → 45 | 1659 (3034) → 4 (6) ms |
| Scrivere / forma appena riconosciuta | invariato | 0 ms | invariato | 1–2 ms |

Il disegno del tratto e la forma appena riconosciuta (penna tenuta ferma e poi mossa) erano già fluidi.

## Prove
- `verifica/1.9.05-forme-lag/lag.cjs` (misure, `node lag.cjs <cpu> <tratti>`), `shots.cjs` (schermate a metà gesto:
  prima la forma restava al vecchio posto, ora segue la penna senza ombra).
- Prove esistenti: forme/ovali/grafici 1.9.04 (tutte OK), riga spostata e Annulla, lazo.
- Da provare sul tablet vero: trascinare maniglie, spostare e ruotare forme, lazo su pagina piena.
