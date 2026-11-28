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
- [x] Fase 2a: fogli a mano con S Pen (penna, matita, evidenziatore, gomma, tasto laterale, fogli, annulla/ripeti), menu del +, modelli
- [ ] Fase 2b: strato d'inchiostro sopra tutta la nota, immagini libere, selezione a lazo
- [ ] Fase 3: tabelle e grafici, quaderni, audio con trascrizione, ricerca nella scrittura a mano, condivisione verso l'app, widget, cronologia versioni, collegamenti tra note, immagini libere nella nota, PDF annotabili, promemoria su Google Calendar, esportazione PDF
