# 1.9.04 — zoom, ricerca, scorrimento libero, barra più chiara, logo dei grafici

Dalla prova sul tablet del 7 dicembre 2026 (punti 1, 6, 7, 8, 11 della segnalazione).

| Punto | Cosa è cambiato | Dove |
|---|---|---|
| 1 Zoom nei tre puntini | Lo zoom torna nella barra: «− percentuale +». La percentuale apre il pannello, riordinato: − numero +, 100% / Adatta alla larghezza / Pagina intera, interruttori «Blocca lo zoom» e «Scorrimento libero», pagine visibili, preferiti, «Come si usa». Sul PC Ctrl + rotella (dal puntatore), Ctrl +, Ctrl −, Ctrl 0. | `InkToolbar.tsx` (ZoomPanel, barra), `Editor.tsx` (Ctrl+rotella), `toolbar.ts` |
| 6 Riquadro di «Cerca» | La riga letta viene divisa in parole ai vuoti più larghi tra i tratti: il riquadro sta solo attorno alla parola (o alle lettere) trovata, alto quanto quei tratti, con bordo di 1 px. Anche nei PDF solo le lettere trovate. Il riquadro è in percentuale del foglio: resta sulla parola anche cambiando lo zoom. | `FindBar.tsx` (`wordBox`), `styles.css` (`.find-mark.ink`) |
| 7 Scorrimento libero | Nuovo pulsante «Scorrimento libero» (quattro frecce) nella barra, anche nel pannello dello zoom; resta in Impostazioni → Gesti. | `InkToolbar.tsx`, `toolbar.ts`, `ToolbarSettings.tsx` |
| 8 Comandi poco intuitivi | Nome sotto ogni icona della barra (interruttore «Nomi sotto le icone», acceso su tablet e PC, spento sul telefono). Sul telefono gli strumenti scorrono di lato e «Altro» / «Nascondi» restano sempre visibili. Il pulsante penna/dito dice «Dito scrive» o «Dito scorre». Gesti spiegati in Impostazioni. Nuovo passo del tutorial. | `InkToolbar.tsx`, `styles.css`, `SettingsView.tsx`, `Tutorial.tsx` |
| 11 Logo dei grafici | Le figure dei quadranti sono disegni puliti (frecce sottili, niente numeri ammassati). Nei piani piccoli frecce e numeri sono in proporzione. | `plane.ts` (`planeIconSvg`, `planeSvg`) |

Le barre salvate ricevono zoom e scorrimento libero una volta (`bar1904`), dopo Annulla/Ripeti; si possono togliere.

Trovato durante il lavoro: nelle novità della 1.9.03 «Penne più grandi» compariva due volte (chiave React doppia): tolta.

## Prove (Playwright, build `--mode test`)
- `find.cjs`: «mondo» riquadrato solo sulla parola (x 156–258 su una parola 160–260), «bel» solo le lettere di «bello», seconda riga, il riquadro resta sulla parola dopo lo zoom.
- `shot1.cjs` (tablet 1280×800 e telefono 390×844): + e − nella barra, scorrimento libero acceso e spento dalla barra, Ctrl+rotella, Ctrl+0.
- `left.cjs`: barra a sinistra, «Altro» visibile. `news.cjs`: novità 1.9.04, barra salvata riceve zoom e scorrimento, passo del tutorial.
- Di nuovo verdi: `ui.cjs`, `zoom.cjs`, `zoom2.cjs`, `lasso.cjs` della 1.9.03.

Da provare sul tablet: larghezza della barra con i nomi, riquadro di «Cerca» su scrittura vera (corsivo unito: se le parole non si separano usa la posizione delle lettere).

## 8 dicembre: barra più calma (richiesta di Ia: «troppo piena e caotica», niente nomi sotto le icone)
- Niente nomi sotto le icone (`labels` spento di base; si accende in Impostazioni → Barra strumenti; le prove della 1.9.04 lo avevano acceso da sole: `barCalm` lo spegne una volta).
- Lo zoom nella barra è solo la percentuale: − e + e lo scorrimento libero sono nel suo pannello (lo scorrimento è anche in «Altro»). `freescroll` non è più nella barra di partenza.
- Icone in piccoli gruppi con una linea sottile (`barCluster` in `toolbar.ts`): penna/dito · annulla e ripeti · zoom · gomma, lazo, forme · il resto.
- Dito tenuto mezzo secondo su un'icona: compare il suo nome (quel tocco non fa altro).
- Prove: `shot1.cjs` (gruppi, niente nomi, nome col dito tenuto, − e + nel pannello, scorrimento dal pannello, Ctrl+rotella, Ctrl+0; tablet e telefono), `find`, `left`, `news`, `ui`, `zoom`, `zoom2`, `lasso`: tutte OK. Schermata `barra-prima-dopo.png`.

## 8 dicembre, notte: barra meno oppressiva (Ia: «all'avvio uno si trova davanti una cosa così e chiude l'app»)
Guardate GoodNotes e Notability (strumenti al centro in una sola fila, annulla/ripeti in un punto fisso, barra personalizzabile; nei forum di GoodNotes le lamentele maggiori sono su annulla/ripeti spostati e sulla barra non personalizzabile).
- Barra di partenza: a sinistra annulla e ripeti, in mezzo gomma, lazo, forme, inserisci, registra (e Testo PDF solo nelle note con PDF), a destra 100%, Altro, Nascondi. Tre zone (`barZone` in `toolbar.ts`) con spazio tra loro, niente separatori. Penna/dito va in «Altro» (si sceglie alla prima apertura e in Impostazioni).
- Barre mai cambiate (predefinita 1.9.02/1.9.03 e quelle delle build di prova 1.9.04) prendono la nuova; quelle personalizzate ricevono solo lo zoom. Tutto resta personalizzabile da «Modifica la barra».
- Prima apertura di una nota: tutorial da 9 a 4 passi (Scrivi, Penna o dito, La barra, Tutto il resto).
- Prove: `shot1.cjs` (tre zone, penna/dito fuori, niente nomi, nome col dito, pannello zoom, scorrimento, Ctrl+rotella) su tablet e telefono, `find`, `left`, `news` (tutorial corto), `ui`, `zoom`, `zoom2`, `lasso`: tutte OK. Schermate `barra-prima-dopo-2.png`, `dopo-first-1.png`.

## 8 dicembre, mezzogiorno: ancora più leggera (Ia: «meglio di prima, ma ancora un po' piena e caotica»)
- Su schermi larghi (≥ 1000 px: tablet in orizzontale, PC) la barra sta nella riga del titolo, al centro: una riga sola invece di due, come GoodNotes. Interruttore «Una sola riga in alto» in Impostazioni → Barra strumenti (`merge`, classe `bar-merge`, larghezza della barra in `--tbw` per fermare le schede prima). Sotto i 1000 px restano due righe.
- «Nascondi la barra» non è più un'icona fissa: è in Altro. Più spazio tra gli strumenti centrali.
- Inserisci ha in cima «Registra audio» e «Immagine».
- Prove: `merge.cjs` (4 schede aperte non finiscono sotto la barra, barra dentro la riga del titolo, Nascondi da Altro e ritorno, Registra in Inserisci), `shot1` a 1280×800, 800×1280 e 390×844, `find`, `left`, `news`, `ui`, `zoom`, `zoom2`, `lasso`: tutte OK. Schermate `barra-una-riga.png`.

## Giro 4 (8 dicembre, pomeriggio): una barra vera
Ia: «la vuole come una barra vera, come prima», «non voglio siano allineati con le note aperte», personalizzazione totale anche su cosa sta a sinistra e a destra.
- La barra torna una riga a sé sotto le note aperte, a tutta larghezza (la «riga sola» col titolo è spenta e l'interruttore tolto; chi l'aveva accesa nelle prove torna alla barra a sé).
- A sinistra annulla, ripeti e gli strumenti; a destra la percentuale dello zoom, Altro (⋯) e il campo «Cerca strumento» (sul telefono un'icona).
- In Impostazioni → Barra strumenti la riga «A destra» divide la lista: tutto quello che sta sotto va a destra, si sposta con le frecce. Gli strumenti aggiunti vanno a sinistra. Le barre personalizzate tengono l'aspetto di prima.
- Prove: `verifica/1.9.04/real.cjs` (tablet orizzontale e verticale, PC, telefono, sinistra/destra personalizzate) e la prova «barra» sul tablet aggiornata. Schermate `verifica/1.9.04/schermate/barra-vera-*.png`.
