# Lingue 1.4: avanzamento (ramo lingue-1.4)

Come funziona
- Ogni testo visibile passa da `$t("testo italiano")` (src/i18n.ts). Le lingue sono file separati in `src/lang/<codice>.json`, caricati solo se scelti.
- `node i18n/keys.cjs` raccoglie i testi; `node i18n/chunks.cjs split` mette i testi nuovi in nuovi blocchi (`i18n/chunks/cNN.json`).
- Traduzioni: `i18n/tr/<codice>/cNN.txt`, righe `indice<TAB>traduzione` (⏎ = a capo). `node i18n/chunks.cjs show N` mostra il blocco N.
- `node i18n/chunks.cjs build` crea `src/lang/*.json`; `node i18n/chunks.cjs status` mostra cosa manca.

Ordine di lavoro
1. Tradurre tutti i blocchi per tutte le lingue (vedi `status`).
2. Controlli automatici (segnaposto {0}, alfabeto giusto, parole italiane rimaste, lunghezze).
3. Test approfonditi di ogni funzione in più lingue (anche da destra a sinistra), schermate su tablet, telefono e PC.
4. Elenco delle novità della 1.4; non pubblicare senza l'ok dell'utente.

Stato (30/11/2026)
- Fatti i punti 1–3: 54 lingue complete (1268 testi), `node i18n/check.cjs` → 0 problemi, scansione schermate 165/165 senza problemi.
- Pacchetti: 15–20 KB compressi ciascuno, caricati solo se scelti.
- Punto 4: novità in docs/Note-1.4-novita.md. In attesa di "pubblica".
