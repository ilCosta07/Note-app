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
