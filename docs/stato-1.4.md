# Stato del lavoro 1.4 (ramo lingue-1.4, NON pubblicato)

Promemoria per riprendere se il lavoro si interrompe (limite di utilizzo, riavvio).

## Fatto
- 54 lingue tradotte (blocchi c01–c19), controllo automatico `node i18n/check.cjs` → 0 problemi.

## Da fare
- Tutti i controlli richiesti sono completati. Manca solo la pubblicazione: solo dopo "pubblica".

## Piano originale (completato)
1. Test lingue: scansione automatica di tutte le schermate in tutte le lingue
   (telefono, tablet, PC; anche lingue da destra a sinistra) per testi che escono dai tasti,
   si sovrappongono o fanno scorrere la pagina in orizzontale. Correggere.
2. Controllo completo di funzionalità e comodità d'uso: tutto chiaro, facile, non opprimente;
   funzioni efficienti e funzionanti. Correggere.
3. Controllo finale lingue: tutto tradotto, pacchetti leggeri, nessun testo che esce dai tasti.
4. Aggiornare docs/lingue-avanzamento.md e scrivere il changelog 1.4. Non pubblicare senza "pubblica".

## Fatto durante i test (30/11)
- Telefono: barra strumenti dentro lo schermo; pannello Pagine sopra la nota; spazio in fondo alle note per il portapenne.
- Testi che vanno a capo invece di essere tagliati (caratteri, penne, riquadri strumenti, barra laterale, suggerimenti).
- GRAVE corretto: impostazioni vuote nelle lingue diverse dall'italiano.
- Lingue da destra a sinistra: allineamento del testo e frecce corretti.
- Numeri decimali col separatore della lingua.
- Pacchetti lingua compatti (5,2 → 3,0 MB); avvio più leggero (PDF, esportazione, colori codice a richiesta).
- Robustezza: note danneggiate non bloccano l'app; schermata di recupero.
- Suite funzionali: full.cjs (56 OK) e func14.cjs (42 OK) nella cartella temporanea di lavoro.
- Lista note veloce anche con centinaia di note (400 note: apertura 2,0 → 0,9 s; ritorno alla lista 1,2 → 0,16 s).
- Trovate e tradotte in 54 lingue 18 scritte rimaste in italiano (temi Alto contrasto/Notte blu, filtro Molto forte,
  testi nei modelli di pagina, Pausa lunga, segnaposto "Scrivi qui…", messaggi server). Pausa (riposo) separata da Metti in pausa.
- Comodità: pannello Zoom più semplice, temi colorati a comparsa, data di modifica senza secondi.
- Scansione finale lingue completata: 54 lingue × telefono/tablet/PC (165 combinazioni) → 0 testi fuori dai tasti,
  0 sovrapposizioni, 0 errori. Ricontrollate sulla build aggiornata fr, cs, ru, pt, be (correzioni del "tu").
- Ripetuti dopo l'ultima build: full.cjs e func14.cjs tutti OK, nessun errore.

## Registro interruzioni
- 2026-11-30 01:30: scansione isall2 fermata di proposito (la build cambiava durante la scansione e falsava i risultati);
  rifatta da capo su copia congelata come `final`.
- 2026-11-30: riavvio del processo e limite di utilizzo raggiunto, ripreso dal punto 1.
- 2026-11-30 ~03:00: il controllo in attesa della scansione si è fermato per il tempo massimo dei comandi in background;
  riavviato, la scansione stessa non si è interrotta.
- 2026-11-30 ~03:10: primo ricontrollo fr/cs/ru/pt/be lanciato con argomento sbagliato (file invece di cartella); rilanciato correttamente.
- 2026-11-30 03:10–03:59: ricontrollo fermo (macchina di lavoro in pausa per inattività); ripartito da solo alle 03:59,
  completato: fr, cs, ru, pt, be × telefono/tablet/PC → 0 problemi.
