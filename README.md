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

## Fatto
- Note di testo, checklist, ricerca, etichette, colori, cestino, tema, backup, sincronizzazione (Supabase)
- Scrittura a mano: portapenne sincronizzati, barra mobile, gomma parziale/intera, tasto S Pen configurabile
- Pagine: formati A6–A3, B5, B4, Letter, Legal, Executive, Tabloid, 16:9, 4:3, personalizzato, pagina infinita; pagina automatica; barra laterale con miniature
- Zoom 10–1600% con preferiti e blocco; nitidezza a ogni zoom; penne in mm o in px; livelli (nota o pagina)
- Cartella sicura nascosta con PIN/password/sequenza, blocco automatico e cifratura per nota
