# Note

App personale per le note: Android (telefono e tablet) e browser (PC).

## Installare sul telefono / tablet
1. Apri la pagina **Releases** di questo repository dal telefono.
2. Scarica `app-release.apk` dall'ultima versione.
3. Aprilo e consenti l'installazione da "origini sconosciute" se richiesto.

Ogni modifica al ramo `main` genera automaticamente una nuova versione (GitHub Actions → *Build APK*).
Le nuove versioni si installano sopra la precedente senza perdere le note.

## Sviluppo
```
npm install
npm run dev        # versione web
npm run build && npx cap sync android
```

## Fasi
- [x] Fase 1a: note, checklist, ricerca, etichette, colori, fissate, cestino, tema scuro, PIN, backup
- [x] Fase 1b: sincronizzazione (Supabase, accesso con email; Google in arrivo)
- [ ] Fase 2: scrittura a mano con S Pen (fogli, penne, strato d'inchiostro sopra la nota)
- [ ] Fase 3: immagini libere nella nota, PDF annotabili, promemoria su Google Calendar, esportazione PDF
