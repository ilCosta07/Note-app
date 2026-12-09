# Verifica 1.9.04: forme, ovali e grafici (punti 1, 2, 3, 5 del 7 dicembre)

## Cosa cambia
1. **Ovale con asse fisso.** Le maniglie di un'ellisse la allargano o restringono in modo uguale dai due lati: centro e assi restano fermi. Se dopo il riconoscimento si continua a muovere la penna senza alzarla, l'ellisse cresce attorno al centro e **non gira più**.
2. **Linea curva subito.** Una curva disegnata a mano (arco, «S», onda) tenendo ferma la penna diventa una linea curva con i punti di piega, già modificabile. Una spezzata con spigoli veri («Z», «V», «L») resta una spezzata. Nelle Forme c'è anche «Linea curva», già piegata.
3. **Grafici modificabili.** Assi, parabola, sinusoide e grafico di una funzione ricordano come sono fatti: toccandoli (penna su una loro linea; dito o Forme anche dentro il riquadro; lazo con un tocco o con «Modifica il grafico») si apre un riquadro da spostare e ingrandire dall'angolo, con formula, intervallo, assi, quadranti, tacche, onde, verso. Annulla funziona. Anche il **piano cartesiano** inserito ha sempre «Modifica» (prima solo quello con la tabella). I grafici fatti prima di questa versione non hanno la descrizione e restano come prima.
5. **Cerchio.** Un cerchio chiuso andando oltre l'inizio (anche un po' più piccolo alla fine) prima diventava una spirale o niente: ora è un cerchio. Nelle opzioni dell'ellisse ci sono «Libera» e «Cerchio» (blocco, come Quadrato/Rettangolo); trascinando una maniglia vicino al cerchio scatta un piccolo aggancio (etichetta «Cerchio» e vibrazione). Un cerchio fatto con le Forme nasce bloccato.

## Prove sul PC (Playwright, build `--mode test`)
`verifica/1.9.04-forme/forme.cjs`: **35 su 35 OK**, nessun errore in console.
Riconoscimento su 1.000 tratti simulati (tremolio, chiusure imprecise): cerchi 100% cerchio (prima 80%, il resto spirale o niente), ovali 100% (prima 92%), archi e «S» 100% linea curva (prima spezzate o niente), quadrati con sovrapposizione 100% quadrilatero (prima 26%), triangoli chiusi ripassando 100% triangolo (prima 0%), «Z/V/L» invariate, spirali vere ancora spirali.
Le prove `verifica/1.9.04-penna` (shape, case, ruler) danno gli stessi risultati su `dev` e su questo ramo: i FAIL riguardano lavori di un altro ramo non ancora in `dev`.

## Prova sul tablet (da fare con la penna)
1. Disegna un cerchio a mano andando un po' oltre l'inizio e tieni ferma la penna: deve diventare un cerchio (non una spirale).
2. Tocca il cerchio: in basso «Libera / Cerchio». Trascina la maniglia destra: si allarga anche a sinistra, il centro non si sposta. Passando vicino al tondo deve comparire «Cerchio» e sentirsi la vibrazione.
3. Disegna un ovale, tieni ferma la penna e, senza alzarla, allontanala: l'ovale cresce ma non gira.
4. Disegna un arco e una «S» e tieni ferma la penna: diventano linee curve con i pallini per piegarle. Una «Z» resta con gli spigoli.
5. Forme → Grafici → Grafico di una funzione: trascina un riquadro. Cambia la formula (es. x^2), l'intervallo e «Solo la curva»; ingrandisci dall'angolo in basso a destra; sposta il riquadro; «Fine». Annulla deve tornare indietro di un passo.
6. Tocca il grafico con la penna su una sua linea, poi con il dito dentro il riquadro: si riapre. Lo stesso per assi (1/2/4 quadranti, tacche), sinusoide (− / +) e parabola (in su / in giù).
7. Lazo attorno a un grafico: nella barra c'è l'icona «Modifica il grafico».
8. Inserisci un piano cartesiano libero: in alto a destra «Modifica» apre dati, funzioni e assi.
