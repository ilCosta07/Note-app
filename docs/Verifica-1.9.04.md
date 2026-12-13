# Verifica 1.9.04 — prove sul tablet vero

Tablet Samsung (R52Y50CKXEZ), app di prova «Note prova» (`it.ilcosta.note.prova`) installata accanto all'app vera senza toccarla. Prove in `tests/device/prove.mjs` e `tests/device/fluidita.mjs` via adb e protocollo di Chrome. Build finale: **09a360f** (prove al commit b6c4cc9), 8 dicembre 2026.

## Build finale 09a360f
| Prova | Esito |
|---|---|
| forme: cerchio chiuso oltre l'inizio, ovale, arco, S (penna ferma) | ellisse, ellisse, linea curva (7 punti), linea curva (5 punti) |
| forme: Z con gli spigoli | resta spezzata (poligono di 4 punti) |
| polso, portapenne (di lato 396×82 sotto il dito; fotogrammi mediana 11 ms), promemoria, righello, gomma | OK |
| barra in orizzontale e in verticale: tutta larghezza, sotto le note, 9 pulsanti, altezza 46, niente fuori schermo; zoom 100 → 125 → 100 | OK |
| cerca: riquadri sulle parole anche dopo lo zoom | OK |
| mano: 150 tratti salvati e riletti (nuovo formato a 4 byte), annulla/ripeti/gomma/lazo | OK |
| versioni: ripristino dalla Cronologia con testo identico | OK |
| backup e reimport | OK, nessun errore |
| avvio: 5 passi senza lingua, ultimo «La tua guida è pronta», guida aperta | OK |
| fluidità (2.812 tratti/pagina, misure 15 s dopo l'apertura): nessun blocco; scorri 13 ms medi, p95 33; zoom avanti in sottofondo p95 89 (fase peggiore) | OK |
| registrazione | OK |
| trascrizione (voce italiana dall'altoparlante del tablet): Aula prima parola 2,0 s, ritardo 1,7 s, 91% parole giuste; Aula grande 2,0 s, 2,0 s, 88%; Whisper Small sul file 100% | OK, nessun crash |

## Registrazioni (build d60cd11 e 9c365c0)
| | Prima (c7a0721) | Dopo (d60cd11) |
|---|---|---|
| Chiusura dell'app all'avvio della registrazione | 2 avvii su 3 | 0 su 5 giri |
| Salvataggio dopo «Ferma e salva» in Aula / Aula grande | a volte mai | entro 3 s in tutti i modi |
| Testo dal vivo, prima parola | 5,3 s / 21,8 s | 2,0–3,0 s |
| Testo dal vivo, parole giuste | 78% / 66% | 88–95% |
| Picchi in Aula / Aula grande | +0,3 / +0,5 dBFS | −3,1 / −2,7 dBFS |

Notifiche (prima ad app aperta, seconda ad app chiusa): OK su d60cd11.

## Altre prove (build 9c365c0)
- Gruppo f: 19 su 20 (notifiche ripetuta poi OK); scansione, voce, statistiche, calendario, orario, IA, sfondo OK.
- Lungo: PDF di 500 pagine importato in 4,2 s; riassunto, quiz e 10 domande con Gemma, 10 risposte giuste su 10.

## Da sapere
- Calcoli a mano con il riconoscitore vero: in corso di miglioramento (obiettivo 97%), vedi le letture del gruppo a. L'app non scrive risultati da letture non valide.
- I grafici fatti prima della 1.9.04 non si riaprono con un tocco (non hanno la descrizione salvata).
