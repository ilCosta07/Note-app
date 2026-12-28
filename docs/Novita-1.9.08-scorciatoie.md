# 1.9.08 — Scorciatoie da tastiera (la sesta funzione della 1.9.03)

Delle sei funzioni proposte per la 1.9.03, la PR #11 ne portò cinque (promemoria e piano verso l'esame, voce, scansione, statistiche, calendario). Le **scorciatoie da tastiera su Windows** erano rimaste a metà: c'erano Ctrl+Z / Ctrl+Y (1.9.02), Ctrl+F, lo zoom e Ctrl+C / X / V (1.9.08); mancavano Canc, i tasti degli strumenti, Ctrl+N, il foglio con l'elenco e l'interruttore.

| Tasto | Cosa fa |
|---|---|
| P, E, G, L | Penna, evidenziatore, gomma, lazo (solo con una pagina a mano aperta) |
| Canc (o Cancella all'indietro) | Elimina la selezione del lazo, la forma o il grafico aperti; un solo Annulla li riporta |
| Ctrl+N | Nota rapida: nella cartella in cui sei, con l'etichetta dell'elenco; da una nota sicura anche la nuova è sicura |
| F1 | Elenco di tutte le scorciatoie (anche dalla Guida e dalle Impostazioni) |

- Codice: `src/shortcuts.ts` (tasti, interruttori, elenco), `ShortcutsSheet.tsx`, `KeysCard` in `StudyFeatures.tsx`.
- Impostazioni → Funzioni → Scorciatoie da tastiera: tutte, o solo le lettere. Le scorciatoie che c'erano già funzionano sempre.
- Nei campi di testo, con una finestra aperta sopra o mentre si disegna i tasti nuovi non fanno nulla.
- Prove: `tests/features/scorciatoie-1.9.08.cjs`, `tests/features/scorciatoie-note-1.9.08.cjs`.
- Da provare nell'app Windows installata (le prove girano in Chromium).
