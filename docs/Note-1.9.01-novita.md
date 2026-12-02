# Note 1.9.01 — correzioni

Versione di sole correzioni, nata da una verifica completa dell'app (2 dicembre 2026): prove nel browser sulla build di prova e revisione del codice di scrittura a mano, forme, calcoli, registrazioni, IA e salvataggio.

## Corretto (in ordine di gravità)

### Gravi
- **Nota nuova cancellata** — scrivendo su una nota nuova e tornando subito indietro (entro mezzo secondo), la nota veniva considerata vuota e cancellata insieme alla scrittura. Provato: con la 1.9 su 5 note così ne restavano 0, ora 5 su 5. (`Editor.tsx`: il controllo "nota vuota" ora aspetta il salvataggio.)
- **Registrazioni lunghe che riempiono la memoria** — ogni 20 secondi veniva salvata una copia di sicurezza con tutto l'audio fin lì, e nessuna veniva mai cancellata (un'ora di lezione ≈ 180 copie, quasi 2 GB, anche messe in coda per il caricamento). Ora resta solo l'ultima copia, cancellata quando la registrazione è salvata. (`recorder.ts`)
- **Trascrizione dal vivo che cresce senza limite** — senza modello Whisper pronto (o con un'altra trascrizione in corso) l'audio in attesa non veniva mai lasciato andare: memoria in crescita e copie sempre più lente per tutta la lezione. Ora la finestra resta limitata. (`livestt.ts`)

### Medi
- **Microfono acceso** se l'avvio della registrazione falliva dopo aver aperto il microfono; **registratore bloccato su "registra"** se il salvataggio finale falliva (memoria piena). Ora il microfono si spegne sempre e lo stato torna a riposo; se il salvataggio fallisce resta la copia di sicurezza. Se la nota non può ricevere la registrazione (cartella bloccata) la registrazione resta come copia di sicurezza invece di perdersi. (`recorder.ts`)
- **Gemma: una richiesta alla volta** — due richieste insieme (es. chiudere un pannello mentre scrive e aprirne un altro) potevano bloccarsi a vicenda; ora sono in coda e chiudere il pannello ferma la risposta in corso. (`gemma.ts`, `AssistPanel.tsx`)
- **Gomma lenta sulle pagine piene** — a ogni movimento controllava ogni segmento di ogni tratto; ora scarta subito i tratti lontani. E un tratto solo sfiorato non viene più sostituito da una copia con più punti (si appesantiva a ogni passaggio e aggiungeva passi inutili ad Annulla). (`ink.ts`)
- **Pagina sovrascritta da un controllo in ritardo** — raddrizzamento righe, controllo parole e altri controlli che scattano qualche secondo dopo potevano scrivere sulla pagina sbagliata se nel frattempo le pagine erano state spostate o eliminate. Ora la pagina si cerca per identità. (`InkBlock.tsx`, `InkPage.tsx`)
- **Calcoli vivi**: `2^{20}` diventava `2²0`; `−2² =` dava 4 invece di −4; `1.000 + 1 =` dava 2 invece di 1001; numeri enormi o piccolissimi scritti come `1e+21` o `≈ 0`; `\frac{2}{3}x` scritto `2/3x`. Corretti. (`quickcalc.ts`)
- **Calcolatrice**: le parole che iniziano con la D («Domani», «Dante», «Data 12/3») venivano prese per derivate; `CAFE₁₆`, `13₁₀` non erano riconosciuti come basi. Corretti. (`mathintent.ts`)
- **Copia/incolla e Duplica di figure**: la copia incollata aveva le maniglie sul vecchio posto e, alla prima modifica, saltava sull'originale; le copie di gruppi (cubo, assi…) restavano legate all'originale (selezionare o cancellare la copia toccava anche l'originale). Corretti. (`InkPage.tsx`, `Selection.tsx`, `ink.ts`)
- **Riquadri lunghi e sottili** (attorno a una riga di testo) riconosciuti come triangolo: ora restano rettangoli. (`geometry.ts`)
- **Righe lette a mano fuori posto**: una riga illeggibile spostava le letture delle righe successive ("Scrivi in bella", "Allinea"). Corretto. (`textrec.ts`, `handtidy.ts`)

- **PC: Gemma che si blocca** — i messaggi del server di Gemma non venivano letti e, a buffer pieno, il server poteva fermarsi a metà risposta. **Download dei modelli con disco pieno**: ora finisce con un errore invece di far chiudere l'app. (`desktop/gemma.cjs`, `desktop/whisper.cjs`)
- **Interrogami**: chiudendolo mentre registravi la risposta, il microfono restava acceso. (`Deck.tsx`)

### Minori
- Il tratto interrotto dal sistema (palmo, gesto di sistema: *pointercancel*) non aggiunge più un punto in posizione casuale e non conta come tocco.
- `setPointerCapture` protetto ovunque: un tocco velocissimo non può più far perdere l'inizio del tratto.
- Salvataggio anche alla chiusura della finestra su PC; "Sposta nel cestino" e "Cronologia" aspettano il salvataggio in corso.
- Timer della pagina fermati quando la pagina viene chiusa.

### Seconda parte (dai punti rimasti aperti nella verifica)
- **Penna e palmo** — con "il dito scrive" attivo, se il palmo toccava prima della penna restava il segno del palmo e la penna veniva ignorata. Provato: con la 1.9 restava il palmo, ora resta solo la penna. (`InkPage.tsx`)
- **Backup completo** — "Esporta" può includere registrazioni, PDF e immagini in un unico `.zip` (casella attiva di base); "Importa" accetta `.zip` e `.json` e ripristina anche cartelle e tag (prima venivano ignorati). Provato: esporta → cancella tutto → importa riporta nota, file, cartella e tag. I backup automatici restano `.json` (solo note, cartelle e tag). Corretto anche il nome della cartella dei backup automatici su Android quando la lingua non è l'italiano. (`backup.ts`, `SettingsView.tsx`)
- **Sincronizzazione** — una nota aperta si aggiorna quando arriva una copia più nuova da un altro dispositivo (prima la modifica successiva la sovrascriveva); lo stesso per carte aggiunte a un mazzo aperto, trascrizioni e registrazioni salvate dalla notifica. (`sync.ts`, `Deck.tsx`, `transcribe.ts`, `recorder.ts`)
- **Quiz e flashcard** — al massimo 6 domande per richiesta a Gemma (con 20–60 domande si superava la sua memoria e si perdeva tutto); una risposta troncata conserva le domande complete; le trascrizioni senza punti vengono comunque divise in parti. (`aigen.ts`)
- **Pulizia della voce** — molta meno memoria sulle registrazioni lunghe (due copie intere dell'audio in meno); risultato identico, verificato. (`voicefilter.ts`)
- **Evidenziatore** — appena scritto va subito sotto la scrittura (prima la copriva fino al ridisegno); lo stesso per la scrittura sotto il nastro e sui livelli inferiori. (`InkPage.tsx`)
- **Calcolatrice** — virgola decimale (`3,5+1`), gradi (`sin(30°)` = 1/2), percentuali (`20% di 50`, `80 + 10%`), `7 mod 3`; i numeri troppo grandi (`9^9^9`) danno un messaggio invece di bloccare il motore. (`cas/solver.py`, `MathPanel.tsx`)
- **Grafici di funzioni** — `log` è il logaritmo naturale come nella calcolatrice (prima era in base 10 solo nei grafici); `log2 x`, `log_3 x`, `sin^-1 x`, `x^{2}`, `x⁴`, `x^(1/3)` con x negativo. (`fnplot.ts`)
- **Lazo** — in modalità parziale prende anche le linee con pochi punti che attraversa (linee, tratteggi). **Magnete** — un angolo di una figura bloccata non si aggancia più agli altri angoli della stessa figura (si schiacciava). **Allinea** — linee e poligoni restano modificabili. **Forme aperte** ("Z", spezzate): ruotano attorno al centro giusto. (`geometry.ts`, `Selection.tsx`, `handtidy.ts`)
- **Lente** — un secondo dito non prende più il tratto, l'interruzione del sistema è gestita, il riquadro non viene riallocato a ogni movimento. (`Magnifier.tsx`)
- **Ripeti** — dopo una modifica senza passo di annullamento, "Ripeti" non rimette più una pagina vecchia. (`Editor.tsx`)
- **Android** — Whisper: un nuovo lavoro non annulla più per sbaglio l'annullamento di quello in corso. Gemma: se l'unione dei due pezzi scaricati o il controllo falliscono, lo dice una volta ("riprova") invece di riprovare all'infinito in silenzio. (`WhisperPlugin.java`, `GemmaPlugin.java`)

## Lasciati così (scelte, non errori)
Vedi `docs/Verifica-1.9.01.md`.
