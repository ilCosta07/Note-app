# 1.9.06 — Testo dal vivo e trascrizione

Segnalazione di Ia (9 dicembre 2026, build 1.9.04): il testo dal vivo arriva lento, a tratti non prende nessuna parola, e la trascrizione finale non è abbastanza precisa.

## Come è stato misurato

Banco di prova in `tests/trascrizione/` (vedi `LEGGIMI.md`): whisper.cpp 1.7.6 con le stesse impostazioni di `whisper_jni.cpp`, l'app vera (build di prova) con il microfono finto che suona una lezione di 2 minuti in italiano (21 frasi, 246 parole: derivate, parabola, Newton e Leibniz). Tre ambienti:

- **Tablet virtuale**: modelli tenuti caricati come su Android, ogni lettura allungata 3 volte (tablet medio) o 5 volte (tablet lento) rispetto al PC di prova.
- **PC**: `whisper-cli` lanciato a ogni pezzo, come `desktop/whisper.cjs`.
- Voce **pulita** (pico2wave e mbrola it4) e **aula** (riverbero, brusio, voce lontana, 10 dB sopra il rumore).

Il tablet vero era scollegato: i numeri del tablet sono stime e vanno riprovati in lezione.

## Perché il testo dal vivo restava indietro e perdeva parole

1. **La finestra cresceva da sola**: si leggeva da capo tutto il parlato dall'ultima frase chiusa; una frase si chiudeva solo se finiva 2,5 s prima della fine. Con letture lente la finestra arrivava a 15–30 s, e ogni lettura diventava ancora più lenta.
2. **Audio mai letto buttato via**: oltre 15 s, i 10 s più vecchi venivano scartati senza essere stati trascritti → frasi intere sparite (sul tablet lento 100 parole su 246).
3. **64 parole al massimo per lettura** (`max_tokens` dal vivo): su una finestra lunga il resto veniva tagliato.
4. **La rilettura con Small bloccava Base**: dopo ogni lettura veloce partiva quella precisa (3–20 s sul tablet), e intanto il testo non si muoveva (fino a 43 s fermo).
5. **All'avvio** si caricava anche Small prima della prima parola (fino a 10 s sul tablet lento).

## Cosa cambia (`src/livestt.ts`, `src/transcribe.ts`)

- Finestra corta: da 4 a 7 s. Le parole finite da 1,5 s si fissano; una frase lunga si taglia dopo una virgola o un punto (o tra due parole) alla stima del momento in cui sono state dette. Niente audio scartato senza leggerlo (solo se 7 s danno solo rumore).
- Lettura ogni 0,8 s di suono nuovo invece di 1 s.
- Small rilegge le frasi solo nelle pause, o sempre se il dispositivo legge con Base + Small in meno della metà del tempo del suono; le frasi in attesa da più di 45 s restano con il testo di Base (la trascrizione finale rilegge comunque tutto).
- **Nuova scelta** in Impostazioni → Registrazioni e trascrizione → «Testo dal vivo»: **Automatico** (predefinito: Small se il dispositivo lo legge in meno del 55% del tempo del suono, misurato sulle prime frasi; torna a Base solo sopra l'80%), **Più veloce** (Base, Small nelle pause), **Più preciso** (sempre Small).
- Frasi ripetute: una frase di 5 parole o più ripetuta subito si tiene una volta (`collapseRepetitions`), le parole lette due volte al confine tra due letture si tolgono fino a 12 (anche con una parola diversa su quattro).
- All'avvio si scalda solo il modello veloce; Small si carica alla prima pausa.
- Provato e scartato: dare a Whisper come contesto la fine del testo già scritto. Con la voce pulita non cambiava nulla, nel rumore faceva ripetere la stessa frase in loop.

## Numeri prima e dopo (testo dal vivo)

Ritardo = da quando la frase finisce a quando ne compare il 60% delle parole (mediano / 9 frasi su 10). Errori = parole sbagliate, mancanti o in più sul totale (WER).

| Caso | Ritardo prima | Ritardo dopo | Frasi mai comparse | Testo fermo mentre si parla | Errori prima | Errori dopo |
|---|---|---|---|---|---|---|
| Tablet medio, voce pulita | 2,8 / 6,4 s | 2,1 / 3,8 s | 1 → 1 su 21 | 3,3 → 0 s | 18,3% | **11,0%** (Automatico → Small) |
| Tablet medio, voce pulita, con Base (come «Più veloce») | 2,8 / 6,4 s | **0 / 1,2 s** (compare mentre la frase finisce) | 1 → 0 | 3,3 → 0,3 s | 18,3% | 17,1% |
| Tablet lento, voce pulita | 7,0 / 18,2 s | **1,3 / 2,7 s** | 7 → **0** | 43,5 → **0** s | 48,0% (100 parole perse) | **17,5%** |
| PC, voce pulita | 2,6 / 16 s | 1,6 / 3,8 s | 3 → 0 | 17,3 → 4,3 s | 33,3% | **9,3%** |
| Tablet medio, voce mbrola (più difficile) | 5,4 / 13,7 s | 4,0 / 9,5 s | 4 → 7 | 4,3 → 5,3 s | 39,0% | 32,5% |
| Tablet medio, aula rumorosa | 7,3 / 10,6 s | 4,8 / 6,7 s | 11 → 11 | 2,0 → 7,8 s | 105,7% | 73,6% |
| PC, aula rumorosa | 6,4 / 43,9 s | 10,1 / 64,8 s | 15 → 16 | 44 → 4 s | 83,7% | 89,4% |

Il salvataggio dopo «Ferma e salva» aspetta 1,6–4,5 s (prima fino a 4 s): l'ultima parte detta viene letta prima di salvare.

## Trascrizione finale

Small su tutta la lezione (come su Android, VAD compreso): **3,7%** di errori sulla voce pulita registrata dall'app, 20% con la voce mbrola, 31–44% nell'aula, 75% nell'aula con la voce mbrola. La catena dell'app (Aula, Voce più chiara, opus 48 kbps) non peggiora la voce pulita (3,7% contro 4,9% del file originale).

Provate 7 impostazioni su 5 registrazioni (margine del VAD 0,2 s, VAD più sensibile, ricerca a 5 fasci, senza VAD e combinazioni): media 35,0% di partenza, la migliore 32,5%, ma su un singolo file la stessa impostazione sposta gli errori di ±20 punti in un verso o nell'altro (es. aula mbrola 75% → 116% con 5 fasci). Nessuna migliora in modo affidabile, quindi la trascrizione finale **resta com'è**. Gli errori che restano vengono dal rumore: per ridurli servono un modello più grande (Large v3 Turbo, già scelto sul PC) o un modello adattato alle lezioni di Ia (rimandato).

## Da provare sul tablet vero

- Quale modo sceglie «Automatico» sul tablet di Ia e il ritardo vero (qui stimato con un tablet 3 e 5 volte più lento del PC di prova).
- In aula, con la voce della prof: parole mancanti e frasi ripetute.
- Che il salvataggio dopo «Ferma e salva» non sembri lento.
