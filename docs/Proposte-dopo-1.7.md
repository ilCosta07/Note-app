# Proposte per le prossime versioni (dopo la 1.7)

Ricerca fatta il 30 novembre 2026 su GoodNotes, Notability, Samsung Notes, MyScript Notes (ex Nebo), OneNote, Noteshelf, Apple Notes, Flexcil, StarNote e Penly, sulle bacheche di richieste degli utenti (soprattutto quella pubblica di GoodNotes) e su recensioni e analisi di usabilità.
**Scelte del 1° dicembre 2026**: vedi la sezione “Decisioni” qui sotto.

Legenda: ⭐ = consigliata, (A) = solo Android, (PC) = solo computer. Lo sforzo è indicativo: piccolo / medio / grande.

## Decisioni (1° dicembre 2026)

Regola generale: **ogni novità si può attivare o disattivare** e **tutto ciò che l’app trasforma si può riportare com’era** (scrittura allineata o riscritta, forme, linee tratteggiate, tabelle, elenchi, calcoli, parole corrette, traduzioni…).

| N. | Funzione | Scelta |
|---|---|---|
| 1–4, 6, 8 | Flashcard, quiz, chiedi alle note, riassunto/spiega, traduci, incolla come scrittura | **Sì** (flashcard e quiz partono da come funziona Flashback, vedi sotto) |
| 5 | Titoli ed elenchi automatici | Da spiegare meglio, in attesa |
| 7 | Correttore mentre scrivi | **Sì, ma** segna solo la parola scritta male (sottolineata), **senza** proporre subito la correzione: la proposta compare quando la tocchi |
| 9 | Calcoli “vivi” | **Sì, solo per i calcoli semplici** (si risolvono in un passaggio). Per gli altri compare da solo il tasto **Risolvi**, senza lazo. La scelta “passo per passo” o “risultato subito” è visibile al primo sguardo, appena finisci di scrivere. Il risultato, subito o alla fine dei passaggi, è **scritto con la tua grafia** |
| 10 | Gesti per lo spazio | Da spiegare meglio, in attesa |
| 11 | Reflow della scrittura | **Sì, a scelta** (impostazione) |
| 12–15 | Contorno/riempimento, sopra/sotto, vista 2–4 pagine, lavagna | **Sì** |
| 16 | Nomi e segnalibri delle registrazioni | **Sì** |
| 17 | Trascrizione dal vivo | **Sì**: doveva già esserci, va fatta |
| 18–20 | Orario delle lezioni, indice, note per giorno/settimana/mese | **Sì** |
| 21 | Sezioni richiudibili | Da spiegare meglio, in attesa |
| 22 | Widget | **Sì**, con più dimensioni e più funzioni |
| 23 | Cartelle condivise | **Più avanti** (ricordato) |
| Sez. 3 | Migliorare quello che c’è | **Tutto**, con “Torna com’era” ovunque |
| Sez. 4 | Aspetto e facilità d’uso | **Tutto, ogni cosa a scelta**: es. le opzioni di penna e selezione nel pannello in basso **oppure** vicino alla mano libera. **Accessibilità** completamente personalizzabile (dimensione del testo, dell’interfaccia, contrasto, spaziature), con testi e pannelli che si adattano senza uscire dai bordi né sovrapporsi |
| Ordine | | Come proposto: 1.8 studio, 1.9 IA, poi il resto |

Correzioni segnalate sulla 1.7 (già fatte il 1° dicembre): riquadro del tutorial che usciva dallo schermo, evidenziazione di gomma, lazo e forme insieme, ricerca degli strumenti come vero campo nella barra, passo del tutorial che invita a scaricare l’IA.

### Studio con flashcard e quiz, partendo da Flashback

Cosa fa Flashback (sito ufficiale flashbackstudy.com, letto il 1° dicembre; l’app vera richiede l’accesso, quindi il funzionamento interno non l’ho visto). È fatto da studenti e si basa su tre parti, appoggiate a due studi sulla memoria (l’effetto del test di Roediger e Karpicke, 2006; l’“errore produttivo” di Kornell, Hays e Bjork, 2009):
1. **Genera flashcard** da pagine di Notion, video di YouTube, PDF o testo incollato; le carte si esportano in Anki.
2. **Mettiti alla prova**: quiz a scelta multipla legati al materiale del corso e domande a risposta aperta **corrette dall’IA**, con **riscontro immediato**.
3. **Chat, compagno di studio**: richiamo attivo in forma di conversazione; puoi **ripassare a voce** o scrivendo, fare domande per chiarire i concetti ed **esercitarti a spiegarli** con parole tue.

Prezzi: gratis 1 mazzo, 4 generazioni di carte, 2 quiz a scelta multipla, 2 a risposta aperta e 20 chat al mese; illimitato a 9 $/mese (annuale) o 14 $/mese. Le recensioni dicono che il ciclo migliore è “genera → interrogati → chiedi alla chat solo se sei bloccato”. Da notare: **non ha un suo ripasso a intervalli**, per quello rimanda ad Anki.

Come lo farei qui, migliorandolo:
- **Da tutto quello che hai nell’app**: pagine scritte a mano (con il riconoscimento), testo, PDF, foto, **lezioni registrate e trascritte**; anche solo una parte scelta col lazo.
- **Carte di più tipi**: domanda/risposta, completa la frase (parole nascoste), **immagine con parti coperte** (es. una figura di anatomia o un grafico dalla pagina), formula. Le carte create a mano si scrivono anche **con la penna**.
- **Ogni carta rimanda alla fonte**: tocchi e vai alla pagina, al punto del PDF o al minuto della registrazione in cui se ne parla.
- **Ripasso a intervalli già dentro l’app** (Flashback lo lascia ad Anki): algoritmo **FSRS** (quello di Anki oggi), con **data dell’esame**: il piano si distribuisce da solo fino a quel giorno.
- **Quiz**: scelta multipla, vero/falso, risposta aperta **anche scritta a mano**, corretta da Gemma con spiegazione dell’errore e rimando alla fonte. Le domande sbagliate tornano più spesso.
- **Interrogazione a voce**: l’app fa la domanda, rispondi parlando, Whisper trascrive e Gemma valuta (come un’interrogazione vera).
- **Chat di studio** che risponde **solo da quello che hai nelle note**, citando dove.
- **Statistiche semplici**: carte da ripassare oggi, argomenti deboli, serie di giorni; tutto disattivabile.
- **Sul dispositivo e gratis**: niente limiti mensili né invio dei tuoi appunti a un server. Importa ed esporta Anki e CSV.

---

## 1. Cosa fanno gli altri, in breve

| App | Punti forti che a noi mancano o che facciamo diversamente |
|---|---|
| **GoodNotes** | *Study Sets*: flashcard con ripetizione spaziata (anche da scrittura a mano, importa da Anki e Quizlet); *Ask Goodnotes*: domande alle proprie note; *Restyle*: pulisce la scrittura mantenendo lo stile; *reflow*: la scrittura si riadatta quando cambi la larghezza; correttore ortografico sulla scrittura a mano, sul dispositivo; lavagna con elementi da diagramma di flusso; *Note Replay* (come il nostro “Ripercorri la scrittura”). |
| **Notability** | *Learn*: riassunti, quiz e flashcard dalle note; chat con le note; trascrizione dal vivo; registrazioni organizzate dal calendario; in arrivo: importa il programma del corso e crea da solo lezioni, studio ed esami. Ora c’è anche su Android. |
| **Samsung Notes** | *Note Assist*: pulizia della scrittura (allineamento, spaziatura, forma delle lettere), titoli ed elenchi automatici, riassunti, traduzione sovrapposta, copertina generata; risolutore di calcoli scritti a mano; barra personalizzabile. |
| **MyScript Notes (ex Nebo)** | Gesti con la penna per **inserire e togliere spazio**, sottolineare, cancellare; conversione di formule in LaTeX; scelta se convertire scrittura e disegni. Critica degli utenti: la conversione non si può annullare. |
| **OneNote** | Copilot legge anche la scrittura a mano: riassumi, riscrivi, crea una lista di cose da fare. |
| **Noteshelf** | IA che genera una pagina di appunti da un titolo, anche **come scrittura a mano**; “spiega la selezione”; traduzione; riconoscimento in 65 lingue. |
| **Apple Notes** | *Smart Script*: incolla testo **nella tua grafia**; parole sbagliate sottolineate e corrette nel tuo stile; *Math Notes*: scrivi “=” e il risultato compare, anche con variabili. |
| **Flexcil / StarNote / Penly** | Vista di 2 o 4 pagine insieme per i PDF; acquisto una tantum; scrittura con latenza bassissima. Lamentele degli utenti: mancanza di widget, sincronizzazione solo tra Android. |

**Dove siamo già avanti**: calcolatrice esatta senza internet; registrazione sincronizzata con la scrittura in entrambe le direzioni; trascrizione sul dispositivo con Whisper (gli altri usano il cloud); il tuo carattere personale; parole scritte di fretta corrette usando la registrazione; strumenti di misura; 54 lingue; gratis e privato.

---

## 2. Nuove funzioni proposte

### Studio e IA (sul dispositivo, gratis e privato come il resto)
1. ⭐ **Flashcard dalle note** — lazo → “Fai una flashcard”, oppure Gemma le propone da una pagina o da una lezione trascritta. Ripasso con ripetizione spaziata (algoritmo FSRS, quello usato oggi da Anki); importa ed esporta CSV di Anki e Quizlet. *Da GoodNotes Study Sets e Notability Learn; è anche tra le richieste più votate degli utenti GoodNotes.* — medio/grande
2. ⭐ **Quiz di ripasso** — Gemma prepara domande a scelta multipla o aperte dalla nota o dalla trascrizione, e corregge le risposte. *Notability.* — medio (A)
3. ⭐ **Chiedi alle tue note** — una domanda (“cosa ha detto il prof sulla fotosintesi?”) cerca tra testo, scrittura riconosciuta, PDF e trascrizioni, e Gemma risponde citando nota, pagina e minuto della registrazione. *Ask Goodnotes, Notability, OneNote Copilot.* — grande (A)
4. **Riassunto e “Spiega la selezione”** per qualsiasi pagina, non solo per le lezioni registrate. *Noteshelf, Samsung, OneNote.* — piccolo (A)
5. **Titoli ed elenchi automatici** — la scrittura viene ordinata in titoli, elenchi e paragrafi (è il passo successivo al nostro “Allinea”). *Samsung Note Assist.* — medio
6. **Traduci la selezione** — scrittura, testo o PDF tradotti accanto, sul dispositivo. *Samsung, Noteshelf.* — medio (A)
7. ⭐ **Correttore mentre scrivi** — sottolinea subito le parole dubbie e propone la correzione nel tuo carattere; oggi lo facciamo a richiesta o dopo una pausa. *GoodNotes, Apple.* — piccolo
8. ⭐ **Incolla come scrittura** — testo copiato da altrove scritto con il tuo carattere. *Apple Smart Script.* — piccolo
9. **Calcoli “vivi” sulla pagina** — scrivi “=” e il risultato compare scritto con il tuo carattere; con variabili (“a = 3” poi “a·2 =”). Oggi compare il pulsante Risolvi. *Apple Math Notes, Samsung.* — medio

### Scrittura e pagina
10. ⭐ **Gesti per lo spazio** — una linea verticale tra due parole apre spazio, un trattino verticale lo chiude; lo spazio tra due righe si apre trascinando. *MyScript.* — medio
11. **Reflow della scrittura** — se allarghi o restringi un blocco, le parole vanno a capo da sole come nel testo. *GoodNotes Smart Ink.* — grande
12. **Togli il contorno, tieni il riempimento** delle forme. *Richiesta degli utenti GoodNotes.* — piccolo
13. **Oggetti sopra o sotto la scrittura** (immagini, post-it): “Porta avanti” / “Porta dietro”. *Richiesta GoodNotes.* — piccolo
14. **Vista a 2 o 4 pagine** per PDF e quaderni sul tablet orizzontale. *Flexcil.* — medio
15. **Lavagna / mappa mentale** — tela infinita con riquadri, frecce che restano attaccate quando sposti i riquadri, elementi da diagramma di flusso. *GoodNotes Whiteboard.* — grande

### Registrazioni
16. ⭐ **Nome alle registrazioni e segnalibri ⭐** durante la lezione (anche dalla notifica), che compaiono nel testo, nel riassunto e sulla linea del tempo. *Registratore Lezioni, richieste GoodNotes.* — piccolo
17. **Trascrizione dal vivo** mentre registri: un modello leggero mostra subito il testo e alla fine viene ripassato con quello preciso (come fa Registratore Lezioni). *Notability.* — medio
18. **Orario delle lezioni** — dai il tuo orario; la registrazione parte nella nota giusta (“Storia – lunedì 9:00”) e le note si ordinano per corso. *Notability.* — medio

### Organizzazione
19. **Indice della nota** — titoli e segnalibri di pagina in una barra laterale, con salto rapido. — piccolo
20. **Note per giorno, settimana e mese** (vista calendario delle note). *Richiesta GoodNotes.* — piccolo
21. **Sezioni richiudibili** nelle note di testo. *Richiesta GoodNotes.* — piccolo
22. **Widget** — ultime note, promemoria aperti, registra subito. *Mancanza criticata in StarNote; ne abbiamo uno solo.* — piccolo (A)
23. **Cartelle condivise in sola lettura** (es. docente → studenti). *Richiesta degli insegnanti su GoodNotes.* Serve il server: da decidere insieme alla scelta Supabase o Oracle. — grande

---

## 3. Migliorare quello che c’è già

- **Trascrizione**: due passaggi (anteprima veloce + versione precisa alla fine), riprendibile se interrotta, tempo stimato. Sono già nell’app del tuo amico, si possono portare.
- **Riassunto della lezione**: i minuti della scaletta diventano link che fanno partire l’audio; e un pulsante per trasformare i “Concetti e definizioni” in flashcard.
- **Risolvi**: al posto della lettura di Google, usare Gemma per i calcoli complessi (frazioni a più piani, radici, esponenti), che il riconoscitore del testo legge male.
- **Il mio carattere**: più varianti per lettera (l’app sceglie a caso, così la scrittura sembra più naturale) e lettere che si uniscono.
- **Allinea / In bella**: anteprima prima di confermare e “Torna com’era”. *Critica a MyScript: la conversione non si annulla.*
- **Tabelle**: pulsante “Fai il grafico” direttamente dalla proposta.
- **Prova della penna**: una pagina che mostra pressione, inclinazione, ritardo e se il palmo viene ignorato, per capire subito se un problema è del tablet o dell’app. *Le lamentele più comuni sulle app Android riguardano palmo e ritardo.*

---

## 4. Aspetto e facilità d’uso

Cosa dicono le analisi di usabilità (Notability, GoodNotes, Noteshelf, uno studio della Georgia Tech) e come applicarlo:
- ⭐ **Barra più corta di serie e personalizzazione più visibile** — tieni pochi strumenti e metti “Modifica barra” in vista (oggi è nelle Impostazioni). Gli utenti trovano poco la personalizzazione se è nascosta.
- ⭐ **Menu contestuale vicino alla mano libera** — le opzioni della penna e della selezione compaiono accanto alla mano che non scrive, invece che in un pannello in basso.
- **Modalità concentrazione** — a schermo intero restano solo pagina e portapenne; un tocco con tre dita fa tornare le barre.
- ⭐ **Novità dopo ogni aggiornamento** — una schermata breve con le funzioni nuove e un “Provala” che apre lo strumento. Con tante funzioni, molte rischiano di restare sconosciute.
- **Suggerimenti al momento giusto** — es. la prima volta che disegni tre trattini: “Lo sapevi? Diventano una linea tratteggiata”, con “Non mostrare più”.
- **Coerenza grafica** — stessi pulsanti, raggi degli angoli e spaziature ovunque; un solo stile per i pannelli (oggi alcuni sono fogli dal basso e altri riquadri); icone tutte della stessa famiglia.
- **Vibrazione leggera** quando una forma si aggancia, una linea si allinea o una selezione si chiude.
- **Accessibilità** — grandezza dell’interfaccia regolabile, contrasto alto, pulsanti di almeno 44 px.
- **Home** — sezione “Recenti” in alto e ricerca che mostra anche il punto della nota (pagina e minuto della registrazione).

---

## 5. Ordine consigliato

- **1.8 (studio)**: 1 Flashcard, 7 Correttore mentre scrivi, 8 Incolla come scrittura, 16 Nomi e segnalibri delle registrazioni, 19 Indice, Novità dopo l’aggiornamento, barra più corta.
- **1.9 (IA)**: 3 Chiedi alle tue note, 2 Quiz, 4 Riassunto di pagina, 17 Trascrizione dal vivo, 10 Gesti per lo spazio.
- **Dopo**: lavagna, reflow, orario delle lezioni, condivisione (insieme alla scelta del server).

---

## Fonti
- GoodNotes: [novità luglio-settembre 2026](https://www.goodnotes.com/blog/whats-new-in-goodnotes-july-september-2026), [novità aprile-giugno 2026](https://www.goodnotes.com/blog/whats-new-in-goodnotes-april-june-2026), [Study Sets](https://www.goodnotes.com/features/study-sets), [Goodnotes 6](https://www.goodnotes.com/blog/introducing-goodnotes-6), [registrazione audio](https://goodnotes.com/features/audio-recording), [bacheca delle richieste](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/filters/top?page=24), [richiesta audio sincronizzato](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/6481557-audio-recording-that-syncs-with-handwritten-notes?page=25), [palmo su Android](https://feedback.goodnotes.com/forums/950440-how-can-we-improve-goodnotes-beta/suggestions/46376674-stylus-mode-android)
- Notability: [App Store](https://apps.apple.com/app/id360593530), [arriva su Android](https://www.morningstar.com/news/business-wire/20260811736505/notability-brings-fully-native-ai-assisted-note-taking-to-android), [registrazioni dal calendario](https://9to5mac.com/2026/08/25/notability-can-now-organize-meeting-recordings-transcriptions-and-notes-around-your-calendar/), [analisi di usabilità (Pratt)](https://ixd.prattsi.org/2026/02/design-critique-notability-ipad-app-3/), [recensioni Capterra](https://www.capterra.com/p/229356/Notability/reviews/)
- Samsung Notes: [Note Assist](https://www.samsung.com/us/support/answer/ANS10000941), [Math Solver](https://www.samsung.com/in/support/mobile-devices/how-to-use-maths-solver-feature-in-notes-on-galaxy-devices/), [novità One UI 8](https://www.androidauthority.com/samsung-notes-one-ui-8-changes-3564222/)
- MyScript Notes: [Google Play](https://play.google.com/store/apps/details?id=com.myscript.nebo), [versioni](https://help.myscript.com/notes/versions/android/)
- OneNote: [Copilot e scrittura a mano](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/onenote-copilot-now-supports-inked-notes/4226693), [nuovo Copilot (MC1559641)](https://mc.merill.net/message/MC1559641)
- Noteshelf: [Noteshelf AI](https://medium.com/noteshelf/introducing-noteshelf-ai-beta-b629dea9964b), [barra personalizzabile](https://medium.com/noteshelf/take-focused-notes-anywhere-5a67359ab571), [App Store](https://apps.apple.com/app/id6458735203)
- Apple: [scrittura a mano in Note](https://support.apple.com/en-ae/121259), [Smart Script (MacStories)](https://www.macstories.net/stories/ipados-18s-smart-script-a-promising-start-but-dont-toss-your-keyboard-out-yet/)
- Altre: [StarNote](https://apps.apple.com/us/app/starnote-handwriting-pdf/id6751570915), [Penly](https://www.itechguides.com/products/penly/), [Flexcil](https://apps.apple.com/app/id1531466462), [Flashback, sito ufficiale](https://flashbackstudy.com), [prezzi](https://flashbackstudy.com/pricing), [Flashback su EliteAi.tools](https://eliteai.tools/tool/flashback), [Flashback su There’s An AI For That](https://theresanaiforthat.com/ai/flashback-study/), [recensione di Flashback (JustLearn)](https://justlearn.com/ai-tools/flashback/), [Flashback, recensione Automateed](https://automateed.com/flashback-study-review), [StudyDeck (FSRS)](https://apps.apple.com/us/app/studydeck-ai-flashcards/id6760428575), [modalità tablet di Xournal++](https://www.omgubuntu.co.uk/2026/03/xournalpp-tablet-mode-ui/amp), [studio Georgia Tech sulle barre](https://capopsicle.github.io/report.pdf), [problemi della scrittura su Android (OneNote)](https://www.wps.com/office-quick-solution/others/fix-onenote-for-android-handwriting-lag-and-unsmooth-pen-input/)
