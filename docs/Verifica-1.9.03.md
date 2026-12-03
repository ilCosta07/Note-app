# Verifica 1.9.03

Build `vite build --mode test`, Playwright (Chromium). Script in `/mnt/project-files/verifica/1.9.03/`.

| Prova | Esito |
|---|---|
| 3 · 3 = con il puntino a metà altezza (il lettore da solo darebbe «3.3=») → scrive 9 | OK |
| 3 sopra 6 = (frazione con la linea) → scrive 1/2 = 0,5 | OK |
| 2³ = (3 piccolo in alto) → scrive 8 | OK |
| Calcolo esatto: 1/3+1/6, 2^-2, √16, 8^(1/3), (1/2+1/3), 10/0, x+1 | OK (unità) |
| Primo avvio a 360 e 1280 px: le scelte non vanno avanti da sole, Avanti ovunque | OK |
| Tutorial: nessun pulsante esce dalla scheda | OK |
| Nota di benvenuto creata e fissata | OK |
| Portapenne a sinistra con le punte verso la pagina all'apertura | OK |
| Orario: tocco crea 10–11, trascinamento a mercoledì 11–12, bordo fino a 12:45, Duplica | OK |
| Interruttori tutti larghi 44 px | OK |
| Avviso modello pronto + tutorial a 3 schede | OK |
| Home: ⋮ poi Impostazioni | OK |
| Colori: tavolozza a righe e ruota con codice | OK |
| Zoom a due dita (CDP touch): ridisegno a dita ferme, pagina centrata durante il gesto (in avanti e indietro), nessun salto al rilascio | OK |
| Errori in console | nessuno |

## Da provare sul tablet
- Lettura del puntino, degli esponenti e delle frazioni con il riconoscitore Google vero (le prove usano un lettore finto).
- Fluidità dello zoom con pagine piene (il ridisegno a metà gesto costa un fotogramma).
- Laser con la penna; avviso del modello pronto con un download vero.

## Prove pesanti e prove sul tablet (2 dicembre, pomeriggio)
Script in `tests/device/` (tablet, via adb e protocollo di Chrome sull'app di prova «Note prova», `it.ilcosta.note.prova`, installata accanto all'app vera senza toccarla) e in `/mnt/project-files/verifica/1.9.03/` (Playwright).

| Prova | Prima | Dopo |
|---|---|---|
| 30 blocchi di codice da 150 righe (Playwright, CPU ×4): elementi della pagina | 27.733 | ~730–1.500 |
| … tempo dei compiti lunghi | 5,6 s | 0,05 s |
| … 10 tasti nel primo blocco | 1.503 ms | 444 ms |
| Blocchi di codice: elimina quello in mezzo, modifica l'ultimo, ricarica | — | OK |
| Gomma su 1.500 tratti, 60 movimenti (CPU ×4) | 30,5 s | 4,0 s, pagina identica al pixel |
| Copia di sicurezza della registrazione (40 s): pezzi salvati | tutto ogni volta | 2 pezzi; ripristino in un file da 36 s che si ascolta |
| Tablet (Tab S10 FE+, Android 16): 12 prove (avvio, impostazioni con tutti gli interruttori, blocchi, 40 blocchi di codice, scrittura, nota da 20 pagine × 1.500 tratti, 2.000 note, calcoli, orario, IA, secondo piano) | — | nessun crash, nessun ANR; memoria stabile con i blocchi di codice (~340 MB) |

## Giro finale sul tablet (2 dicembre, sera, app di prova da `ddae66a`)
| Prova | Esito |
|---|---|
| Pagine da 16 KB: 11 librerie su 11 con segmenti allineati a 16384, `zipalign -P 16` ok, `pageSizeCompat=0`, nessun avviso all'avvio | OK |
| Calcolo a mano «12+3=» con la penna: letto «12+3» e scritto 15 a mano dall'app, 236 ms dalla fine dell'«=» (lettura 231 ms, calcolo 3 ms, scrittura 2 ms) | OK |
| Riconoscitore da solo su «12+3»: 23–34 ms (primo uso dopo l'installazione 1,2 s) | OK |
| Scrivere a mano: 150 tratti salvati, annulla, ripeti, gomma, lazo | OK |
| Gemma (rete accesa): brevi 1,9–5,3 s, riassunto 24 s, quiz 45 s, chiedi alle note 8,7 s, traduzione 11 s, immagine 33 s | OK |
| Gemma, scrittura a mano, Whisper con Wi-Fi e dati spenti | OK |
| Whisper base 10,5 s e small 22,8 s per 81 s di audio | OK |
| Crash, ANR | nessuno |

Nota sulle prove: un «calcolo a mano senza risultato» nei primi giri era della prova stessa (era rimasto scelto il lazo da una prova precedente); ora ogni prova sceglie la penna prima di disegnare.

## Giro completo sul tablet (3 dicembre, mattina, app di prova da `5f97f02`)
22 prove dell'app, poi Gemma e Whisper con e senza rete. Nessun crash, nessun ANR.

| Prova | Esito |
|---|---|
| avvio, impostazioni (65 interruttori), blocchi, 40 blocchi di codice, scrittura a mano, nota da 20 × 1.500 tratti, 2.000 note, calcoli («12+3» → scritto 15), registrazione 60 s, orario, IA, secondo piano, voce, scansione dalla galleria, prima nota dopo il riavvio (624 ms) | OK |
| Gemma online e offline: brevi 1,8–5,2 s, riassunto 22 s, quiz 43 s, chiedi alle note 8,6 s, traduzione 10 s, immagine 31 s; Whisper base 1,69× e small 1,34× il tempo reale | OK |
| Promemoria con l'app in secondo piano e chiusa dal sistema | non arrivati: sveglie esatte negate → corretto con `USE_EXACT_ALARM` |
| «Scatta una foto» nella scansione | apriva la galleria → corretto con `<queries>` IMAGE_CAPTURE |
| Quiz di Gemma: indice della risposta giusta copiato dall'esempio (0) | corretto: vale il testo della risposta |
| backup, versioni, pausa, statistiche, calendario | errori delle prove stesse (lettura del file, conferma «OK», pagine salvate a blocchi, Indietro che chiudeva l'app): prove corrette e da rifare |

## Terzo giro sul tablet (3 dicembre, mattina)
| Prova | Esito |
|---|---|
| Scansione: «Scatta una foto» apre la fotocamera Samsung; annullando si torna all'app con il pannello aperto (nessuna galleria); foto raddrizzata e nota creata | OK |
| Backup con 2.145 note (9,3 MB): file salvato in Documenti/Note/Backup, ma il messaggio «Backup salvato» compariva solo dopo aver chiuso la finestra di condivisione | corretto: il messaggio compare subito, la condivisione resta aperta finché si vuole |
| Quarto e quinto giro (app con la correzione del backup): avvio, scansione, calendario, prima nota, backup (esportato in 1,6 s, «Backup salvato» subito, reimportato: 0 note doppie, com'è giusto) | OK |
