# Prova sul tablet: lazo e riquadri (1.9.04)

Cosa è cambiato: la barra del lazo, i suoi menu (Dimensione e ordine, Scrittura, Studia, Collega, Colore), le maniglie, la barra delle opzioni delle figure e la barra del testo selezionato nei PDF restano sempre dentro la parte di pagina che si vede. Il trascinamento del lazo calcola una sola volta per fotogramma.

Da provare sul tablet (penna e dito), in verticale e in orizzontale:
1. Scrivi una parola in basso nella schermata, giro di lazo attorno: la barra compare sopra (non sotto) e non finisce sotto il portapenne. Apri ogni gruppo: il menu si apre verso l’alto se sotto non c’è posto.
2. Stessa cosa vicino al bordo destro e a quello sinistro della pagina: barra e menu non escono dal foglio.
3. Selezione in cima alla pagina: la maniglia di rotazione va dentro il riquadro invece che fuori dal foglio.
4. Seleziona tutta la pagina: la barra resta visibile dentro la schermata.
5. Disegna un rettangolo e un cerchio vicino ai bordi (alto, basso, destra): la barra Libero/Rettangolo, Riempimento, Calamita… sta dentro la pagina.
6. Sposta e ruota una selezione grande (molta scrittura): il movimento deve seguire la penna senza scatti.
7. Seleziona del testo in un PDF vicino al bordo alto e basso: la barra Evidenzia/Sottolinea sta dentro.
8. Scorri la pagina con una selezione aperta: la barra si risistema da sola.

Prove sul PC (Playwright, build `--mode test`): `tests/features/lazo-riquadri-1.9.04.cjs [desktop|tablet|telefono]`, `lazo-figure-1.9.04.cjs`, `lazo-trascinamento-1.9.04.cjs` (porta 4199; `base.cjs` e `seed.cjs` accanto).
Risultati: barra, menu e maniglie dentro la pagina in 8 posizioni su PC, tablet e telefono (109 controlli su PC e su tablet, 83 sul telefono); barra figure in 5 posizioni su PC e telefono; trascinamento di 150 movimenti in un colpo: blocco da 65–81 ms a 2–5 ms, stessa posizione finale.
Due punti restano di prova solo su telefono: selezioni a ridosso del bordo destro nella prova completa (non si selezionava già prima: limite della prova, da sole passano).
