# 1.9.07 — correzioni dai giri sul tablet (novizio ed esperto, 14 dic 2026)

Rapporti: `Note-prove\utenti\novizio\rapporto.md` (29 problemi) ed `esperto\rapporto.md` (22). Prove: `tests/features/correzioni-1.9.07.cjs` (build di prova su 4199) e `tests/features/unit-1.9.07.cjs` (vite dev su 5199).

## Corretti

| Rapporto | Problema | Correzione |
|---|---|---|
| N1 | Indietro di Android chiudeva l'app (schede e Annulla persi) | `MainActivity` chiede alla pagina (`window.__androidBack`, `src/backkey.ts`): chiude la finestra o il menu sopra, poi torna indietro di una schermata; nella prima schermata l'app va solo in secondo piano, non si chiude |
| E1 | «Crea da una nota»: finestra più alta dello schermo, solo 12 note | Tutte le note, con cartella e ricerca; le finestre a scelta non superano mai lo schermo e l'elenco scorre dentro (`dialogs.tsx`) |
| E2 | Barra a lato con molti strumenti: gli ultimi irraggiungibili | La barra scorre col dito, sfuma in fondo e mostra una freccia «Altri strumenti più in basso» |
| N2, E4 | Interrogami in inglese | Tutte le richieste all'IA di studio scritte in italiano e con «solo in italiano» (`study.ts`) |
| E3 | Carte IA: «Falso — false», «Vero o falso? Vero o Falso:» | Niente inglese, niente prefisso doppio; se la spiegazione dice «Vero» vince sul campo sbagliato; richiesta di controllare le risposte (`aigen.ts`) |
| E5 | Formule in LaTeX grezzo | `src/plainmath.ts`: LaTeX in testo con simboli (lim(x→0), x², ∫₀¹, √2) nelle risposte, nei riassunti e nelle carte |
| N4 | Testo dal vivo che inventa frasi dal silenzio | Si legge una finestra solo se c'è voce più forte del rumore della stanza (`hasSpeech`); frasi tipiche inventate da sole tolte; niente riassunto con meno di 25 parole |
| N3 | Riassunto solo della registrazione, titolo doppio | Il testo per il riassunto dice da dove viene ogni parte (testo, scritto a mano, registrazione) e chiede di riassumerle tutte; «Ecco il riassunto:» tolto |
| N5 | Riassunto di scarabocchi: risposta da chat | Messaggio dell'app «Non riesco a leggere la scrittura selezionata» |
| E6 | Niente selezione multipla di note | Tieni premuta una nota (o «Seleziona»): Sposta, Etichetta, Preferita, Cestino (con Annulla); nel cestino Ripristina ed Elimina; Indietro esce dalla selezione |
| E7 | Griglia delle pagine del PDF di 500 pagine: 8,5 s | Le miniature si disegnano solo vicino allo schermo (300 pagine: 24 tele, 130 ms nella prova) |
| E8 | «Elimina» dove nella nota c'è il ⋮; tocco che seleziona | Le azioni della selezione stanno in una barra in basso; tocco = apri la pagina, pressione lunga = seleziona (poi trascina) |
| E9 | Barra delle pagine che sposta gli strumenti e finisce sotto il portapenne | Strumenti e titolo fermi; le pagine stanno sotto la barra; si aprono dal lato opposto al portapenne |
| N6 | PDF importato in una cartella finiva nella Home | Il file resta nella cartella (e con l'etichetta) aperta, anche saltando i dettagli |
| N7 | Grandezza dei pulsanti senza effetto nella nota | La barra degli strumenti e il portapenne crescono con «Grandezza di pulsanti, barre e pannelli» |
| N11 | Ricerca nelle impostazioni a pezzi di parola; «portapenne», «cestino» | Parole intere o loro inizio, senza accenti, prima i nomi; voci nuove per portapenne e cestino |
| E12 | Ordine per titolo 1, 10, 2 | Ordine naturale (1, 2, 3, 10) |
| E13 | Lezioni sovrapposte accettate, «aula Aula 3» | Avviso con «Salva lo stesso»; «aula» non ripetuto |
| E14 | Piano d'esame «1 carte», riposo prima dell'esame | Singolare giusto; gli ultimi giorni dicono «Ripasso delle carte più difficili» |
| N18 | Altro con 24 voci, ultima riga fuori schermo | «Misura» e «Studio e vista» dietro un pulsante (ricordato); nomi più chiari (Scorri libero, Penna al volo, Allarga pagina, Video e siti, Concentrazione) |
| N15 | «Togli dal portapenne» lasciava il pannello aperto | Il pannello si chiude e un avviso dice cosa è stato tolto |
| N25, E17 | Colori chiamati «#e53935», «ink» | Nomi in italiano (Rosso, Blu, Giallo chiaro, Automatico) in tutte le caselle dei colori |
| N17, N20, N26 | Parole tecniche | Gemma → IA; scheda grafica/processore → modo veloce/lento; «Copia (LaTeX)» → «Copia la formula»; basi senza CA2; «Esporta (.ics)» → «Esporta nel calendario»; «44 pixel»; «Nessun server»; titolo «Promemoria e avvisi» non più ripetuto |
| N10 | «Note 1.9.03 (sviluppo)» nell'app di prova | Numero preso dalla versione delle funzioni, «(versione di prova)» |
| N24, E19 | Pulsanti piccoli | Chiudi scheda e Apri affiancata 32 px; viste e filtri più alti; con «Pulsanti grandi» anche la larghezza |

## Dal giro grafico (rapporto-estetica.md, punti assegnati a questo ramo)

- 20: schede alte 36 con un solo pulsante (Chiudi, 32 px, icona 16); «Apri affiancata» nel menu della scheda (tienila premuta o tasto destro).
- 21: portapenne con pulsanti di 44 sul lato corto, maniglia e «Riduci» 32. Scelta di Ia: le penne sono disegnate intere dentro i pulsanti (disegno ridotto a 56 px, prima 75 px usciva dal pulsante di 74).
- 23: barra del lazo con i nomi sotto le icone su tablet e PC; Elimina rossa e separata.
- 1: la freccia indietro è tolta nella PR #55 (ancora da unire in dev).
- 10 (due famiglie di finestre) e 15 (menu): restano, insieme alla scala unica del giro grafico.

## Non riprodotti o da guardare sul tablet

- E11 «Prima di ogni lezione» spenta dopo aver spento e riacceso i promemoria: nel codice le sotto-opzioni restano salvate a parte; da riprovare sul tablet.
- E21/E22 tabella e «25x4=» a mano non proposti: dipendono dal riconoscimento (tratti perfettamente dritti di adb), da riprovare con lo stilo vero.
- N8 ordine del primo avvio, N12 «Aggiungi pagina», N13 «Nuova cartella» dentro una cartella, N14 orario dalla Home, N16 lettore sopra Altro, N19 icone del lazo senza testo, N21 «Salva e aggiungi un'altra», N22 barra della forma, N23/E10 penne tagliate a destra, N27–N29, E15 Indietro/Home, E16 menu ⋮ diversi, E18 fonti di Chiedi alle note, E20 schede: restano per il prossimo giro (alcuni sono del giro grafico).
