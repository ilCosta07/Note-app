// "Novità": after an update, once, a short list of what is new, each with "Provala" that opens it.
// Not shown on a fresh install (the tutorial explains everything) nor during the tour; can be turned off.
import { useEffect, useState } from 'react';
import { Folder, Type, Settings, Keyboard, MoreVertical, Palette, BookOpen, AudioLines, BookOpenCheck, CalendarClock, Calculator, ClipboardCheck, Columns2, GraduationCap, Magnet, MessageCircleQuestion, Mic, Network, PenLine, Rows2, Search, ShieldCheck, SpellCheck, Sparkles, X, Bell, Volume2, ScanLine, BarChart3, CalendarPlus, HardDriveDownload, Shapes, Image as ImageIcon, ListChecks, Layers } from 'lucide-react';
import { $t } from '../i18n';

export { FEATURES_VERSION } from '../version';
import { FEATURES_VERSION } from '../version';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
export const getNewsOn = () => get('newsOn') !== '0';
export const setNewsOn = (on: boolean) => set('newsOn', on ? '1' : '0');

interface Item { icon: React.ReactNode; title: string; text: string; go?: () => void }
const settings = (section: string) => () => dispatchEvent(new CustomEvent('open-settings', { detail: section }));

const ask = () => dispatchEvent(new CustomEvent('ai-assist', { detail: { mode: 'ask' } }));
const NEWS: Record<string, () => Item[]> = {
  // 1.9.09: the whole app looked at screen by screen (lighter look, big text, small screens) and real uses checked on the saved data.
  '1.9.09': () => [
    { icon: <Palette size={20} />, title: $t("Grafica più leggera"), text: $t("Pulsanti e riquadri pesano meno, le barre non coprono più il foglio, le opzioni della penna, del lazo e delle forme sono in ordine; penne e colori scuri si vedono bene anche nel tema scuro.") },
    { icon: <Type size={20} />, title: $t("Testo grande e schermi piccoli"), text: $t("Con testo e pulsanti ingranditi, sul telefono e in orizzontale nessuna scritta esce più dal suo posto e il portapenne resta tutto sullo schermo. Il titolo lungo di una nota va a capo.") },
    { icon: <ShieldCheck size={20} />, title: $t("Cronologia più sicura"), text: $t("L’app tiene anche la nota com’era prima della prima modifica, e ripristinando una versione quella attuale resta. Cifrando una nota si cifra anche la sua cronologia; eliminandola per sempre spariscono le vecchie copie e i file che usava solo lei.") },
    { icon: <Rows2 size={20} />, title: $t("Tabelle e mappe più comode"), text: $t("Dopo «Riga» e «Colonna» il cursore è già nella cella nuova. Nelle mappe Invio su un’idea vuota finisce di scrivere, senza lasciare riquadri vuoti.") },
    { icon: <Folder size={20} />, title: $t("Meno ripetizioni"), text: $t("Il nome di cartelle e quaderni è scritto una volta sola, sotto la copertina (se lo vuoi anche sopra, accendilo in «Modifica cartella»). Le schede in alto compaiono solo quando hai aperto almeno due note.") },
    { icon: <HardDriveDownload size={20} />, title: $t("Libera spazio"), text: $t("Toglie PDF, immagini e registrazioni rimasti da note eliminate per sempre in passato. Prima ti dice quanti sono e quanto occupano."), go: settings('dati') },
    ...NEWS['1.9.08'](),
  ],
  // 1.9.08: text boxes and blocks between pages, lasso across pages, smoother pages, shapes, shortcuts, safer math.
  '1.9.08': () => [
    { icon: <Shapes size={20} />, title: $t("Parallelogramma e rombo"), text: $t("Nel menu di un quadrilatero ci sono anche «Parallelogramma» e «Rombo»: trascinando gli spigoli la figura resta quella. Un parallelogramma disegnato a mano diventa esatto. «Rettangolo», «Quadrato», i triangoli e «Regolare» non escono più inclinati: una figura quasi dritta diventa dritta, una girata apposta resta girata.") },
    { icon: <Type size={20} />, title: $t("Caselle di testo sulla pagina"), text: $t("Inserisci > «Casella di testo», tocca il punto e scrivi con la tastiera sopra la pagina o il PDF: carattere, grandezza, colore, sfondo e allineamento. Si sposta e si ingrandisce col lazo.") },
    { icon: <Rows2 size={20} />, title: $t("Testo, tabelle e codice tra le pagine"), text: $t("Da Inserisci puoi mettere testo, checklist, tabelle e codice tra una pagina e l’altra, anche nei PDF, e spostarli su e giù. Nel file esportato restano al loro posto.") },
    { icon: <Keyboard size={20} />, title: $t("Scorciatoie da tastiera"), text: $t("Al PC: P penna, E evidenziatore, G gomma, L lazo; Canc elimina ciò che è selezionato, Ctrl+N crea una nota rapida, F1 mostra l’elenco. Si spengono in Impostazioni > Funzioni."), go: settings('funzioni') },
    { icon: <Columns2 size={20} />, title: $t("Lazo tra le pagine e Incolla"), text: $t("Una selezione si trascina su un’altra pagina o sulla nota aperta accanto, e un solo Annulla la riporta. Dopo Copia compare «Incolla»: toccalo e poi tocca il punto dove metterla, anche in un’altra nota.") },
    { icon: <Layers size={20} />, title: $t("Pagine più scorrevoli"), text: $t("Le note piene e i PDF lunghi scorrono senza ricopiare le pagine a ogni passo, e la gomma resta leggera anche sulle pagine con migliaia di tratti.") },
    { icon: <PenLine size={20} />, title: $t("Portapenne ed evidenziatore"), text: $t("Il portapenne tiene fino a 15 strumenti, scorre e si riordina: tieni premuto uno strumento e trascinalo. Le forme fatte con l’evidenziatore hanno angoli uguali e il riempimento senza doppio bordo.") },
    { icon: <Calculator size={20} />, title: $t("Calcoli: solo se la lettura è sicura"), text: $t("Se nella lettura di un calcolo a mano manca un meno, un esponente o una frazione che si vede nei tratti, l’app non scrive il risultato da sola: ti mostra la lettura da controllare. Si spegne in Impostazioni > Funzioni > Calcoli e tabelle."), go: settings('funzioni') },
    { icon: <Bell size={20} />, title: $t("Promemoria, ricerca e tasto Indietro"), text: $t("I promemoria hanno orari pronti e si aggiungono in fretta dall’elenco; «Cerca nella nota» tiene aperta la tastiera mentre scrivi; il tasto Indietro di Android chiude anche tutorial, Condividi, scanner e le altre finestre.") },
    ...NEWS['1.9.07'](),
  ],
  // 1.9.07: three rounds on the tablet (beginner, expert, look): smoother, one scale of sizes, more comfortable.
  '1.9.07': () => [
    { icon: <Rows2 size={20} />, title: $t("Più fluida"), text: $t("Le note lunghe e i PDF scorrono senza scatti, lo zoom con due dita sui PDF grandi è fluido e la griglia delle pagine si apre subito. La scrittura viene letta per la ricerca solo quando le mani sono ferme.") },
    { icon: <Palette size={20} />, title: $t("Aspetto uniforme"), text: $t("Testi, spazi, angoli e pulsanti seguono una sola scala in tutta l’app; scritte leggibili su ogni colore; nella home strisce e schede tutte uguali; icone con il significato giusto e niente simboli strani.") },
    { icon: <PenLine size={20} />, title: $t("Portapenne in ordine"), text: $t("Penne intere e centrate nei pulsanti, con il cerchio dello spessore al suo posto. Il «+» chiede quale strumento aggiungere; nelle opzioni i cerchi dello spessore sono tutti uguali.") },
    { icon: <ListChecks size={20} />, title: $t("Più note insieme"), text: $t("Tieni premuta una nota (o tocca «Seleziona») per spostarne, etichettarne o mandarne nel cestino più di una. Nella griglia delle pagine c’è «Seleziona tutte».") },
    { icon: <ShieldCheck size={20} />, title: $t("Più comoda"), text: $t("Il tasto Indietro di Android torna indietro invece di chiudere l’app; il cestino ha «Annulla»; la casetta riporta alla cartella; la ricerca perdona gli errori di battitura; «- » all’inizio di una riga diventa un elenco; la grandezza del testo si sceglie con un tocco.") },
    { icon: <GraduationCap size={20} />, title: $t("Studiare con l’IA"), text: $t("Interrogami parla italiano e, se non sai rispondere, ti dà la soluzione; quiz e flashcard con meno domande ripetute e formule leggibili; il riassunto usa testo, scrittura e registrazioni.") },
    { icon: <Search size={20} />, title: $t("Impostazioni più chiare"), text: $t("La ricerca nelle impostazioni trova parole intere (anche «buio», «stampa», «lingua»); in «Strumenti e forme» gli strumenti da aggiungere sono divisi in gruppi; meno parole tecniche."), go: settings('') },
    ...NEWS['1.9.06'](),
  ],
  // 1.9.06: debug of the whole app, handwritten math, free scrolling, shapes and images, live text.
  '1.9.06': () => [
    { icon: <Shapes size={20} />, title: $t("Forme sistemate"), text: $t("«Vuota» toglie davvero il riempimento di una forma, e dopo Annulla le maniglie seguono la forma: riempimento, maniglie e spostamento funzionano di nuovo.") },
    { icon: <PenLine size={20} />, title: $t("Portapenne che si gira al bordo"), text: $t("Si mette in piedi quando è lui ad arrivare al bordo, dovunque lo tieni, e resta attaccato lì.") },
    { icon: <ImageIcon size={20} />, title: $t("Immagini più comode"), text: $t("Un tocco su un’immagine, un post-it o un adesivo (col dito o col lazo) lo seleziona: poi si sposta, si ingrandisce o si elimina. Le immagini nuove entrano più grandi, così la scritta di una foto si legge.") },
    { icon: <AudioLines size={20} />, title: $t("Testo dal vivo che non resta indietro"), text: $t("Mentre registri le parole arrivano di continuo anche sui tablet lenti e non si perdono più frasi intere; le frasi ripetute due volte vengono tolte. In Impostazioni > Funzioni > Trascrizione scegli «Testo dal vivo»: Automatico, Più veloce o Più preciso."), go: settings('trascrizione') },
    { icon: <Calculator size={20} />, title: $t("Calcoli a mano letti meglio"), text: $t("Integrali con estremi, limiti, derivate, Taylor, radici, frazioni ed esponenti si leggono meglio anche scritti veloci o storti; un 9 veloce non diventa una freccia e la scrittura tremolante non è più presa per uno scarabocchio. Se la lettura non è sicura non scrive niente.") },
    { icon: <SpellCheck size={20} />, title: $t("Impara la mia scrittura"), text: $t("Facoltativa e spenta all’inizio: in Impostazioni > Funzioni > Calcoli e tabelle scrivi qualche segno e l’app impara a leggere i tuoi calcoli. Si spegne e si cancella quando vuoi."), go: settings('funzioni') },
    { icon: <Rows2 size={20} />, title: $t("Scorrimento col dito affidabile"), text: $t("Un tocco perso non blocca più lo scorrimento con un dito, e riaprendo una nota con lo scorrimento libero il foglio resta dove l’avevi lasciato.") },
    { icon: <ShieldCheck size={20} />, title: $t("Tanti piccoli difetti corretti"), text: $t("Nelle finestre con un campo (nuova cartella, rinomina…) resta tutto quello che scrivi; le note senza titolo si chiamano con la prima riga; in Sposta puoi creare una cartella nuova; sul telefono la barra della nota entra tutta, l’orario mostra tutta la settimana e con il testo grande niente si accavalla.") },
    ...NEWS['1.9.05'](),
  ],
  // 1.9.05: the fixes from using 1.9.04 every day.
  '1.9.05': () => [
    { icon: <Rows2 size={20} />, title: $t("Home e indietro nelle note"), text: $t("Accanto alla freccia di una nota c’è la casetta: torna alla schermata principale da qualsiasi cartella (si toglie in Impostazioni > Schermata iniziale). La freccia indietro, anche quella di Android, torna all’elenco o alla cartella da cui hai aperto la nota invece di spostarti tra le note.") },
    { icon: <Sparkles size={20} />, title: $t("Riassunto in ordine"), text: $t("Le risposte dell’IA hanno titoli, punti e grassetto invece degli asterischi, anche quando le aggiungi alla nota. Toccando fuori il riassunto non si chiude più; richiesto di nuovo sulla stessa nota ricompare subito, e «Rifai» lo riscrive.") },
    { icon: <HardDriveDownload size={20} />, title: $t("Importare con cartelle ed etichette"), text: $t("Dopo l’importazione scegli la cartella con un tocco (le ultime usate in vista, tutte le altre nell’albero, o una nuova) e le etichette già usate; con più file puoi tenere le stesse scelte per tutti.") },
    { icon: <Search size={20} />, title: $t("Zoom più chiaro"), text: $t("Nel pannello dello zoom − e + stanno ai lati della percentuale; 100%, Larghezza e Pagina intera sono in una riga, poi i preferiti e le altre opzioni in ordine.") },
    { icon: <PenLine size={20} />, title: $t("Portapenne più calmo"), text: $t("Si sposta senza girarsi da solo: si mette in piedi solo se lo spingi contro il bordo, e portato in alto scorre sotto la barra.") },
    { icon: <Search size={20} />, title: $t("Cerca nella nota più comodo"), text: $t("Si trova anche scrivendo «cerca» in Cerca strumento; le frecce seguono l’ordine della pagina e il riquadro segna sempre la parola, anche se tra le righe ci sono disegni.") },
    { icon: <Shapes size={20} />, title: $t("Forme senza ritardo"), text: $t("Spostando, ingrandendo o ruotando una forma, una selezione del lazo o un grafico, la figura segue subito la penna invece di comparire al posto nuovo solo alla fine.") },
    { icon: <Rows2 size={20} />, title: $t("Scorrimento libero di nuovo completo"), text: $t("Con lo scorrimento libero acceso la pagina va di nuovo oltre i bordi anche di lato, non solo in alto e in basso.") },
    ...NEWS['1.9.04'](),
  ],
  // 1.9.04: the fixes from the tests on the tablet (second round).
  '1.9.04': () => [
    { icon: <Search size={20} />, title: $t("Zoom di nuovo nella barra"), text: $t("La percentuale dello zoom è di nuovo nella barra strumenti: toccala per − e +, 100%, Adatta alla larghezza, Pagina intera, la spiegazione dei gesti e lo scorrimento libero (anche in Altro). Sul PC: Ctrl e rotella del mouse, Ctrl + e Ctrl −.") },
    { icon: <Settings size={20} />, title: $t("Barra strumenti più ordinata"), text: $t("Meno pulsanti all’avvio: a sinistra annulla, ripeti e pochi strumenti, a destra lo zoom, Altro e la ricerca degli strumenti; tutto il resto è in Altro, anche Penna/dito. In Impostazioni scegli quali strumenti mettere e quali stanno a sinistra o a destra. Tieni il dito su un’icona per vederne il nome. Il tutorial della nota ha 4 passi invece di 9. Sul telefono «Altro» resta sempre in vista anche quando gli strumenti sono tanti. Se vuoi, i nomi sotto le icone si accendono in Impostazioni > Barra strumenti."), go: settings('toolbar') },
    { icon: <Search size={20} />, title: $t("Cerca nella nota più precisa"), text: $t("Il riquadro giallo segna solo la parola trovata, sottile, e resta al suo posto anche se cambi lo zoom.") },
    { icon: <Shapes size={20} />, title: $t("Cerchi, ovali e curve"), text: $t("Un cerchio chiuso andando un po’ oltre l’inizio resta un cerchio. Un ovale si allarga uguale dai due lati con il centro fermo e non gira più mentre lo ingrandisci; vicino al tondo si aggancia, e il tasto “Cerchio” lo blocca. Una curva disegnata a mano diventa subito una linea curva, e nelle Forme c’è “Linea curva”.") },
    { icon: <Shapes size={20} />, title: $t("Grafici da modificare"), text: $t("Assi, parabola, sinusoide e grafico di una funzione si riaprono toccandoli: sposti e ingrandisci il riquadro e cambi formula, intervallo, assi, quadranti, tacche, onde o verso. Anche il piano cartesiano ha sempre “Modifica”.") },
    { icon: <Settings size={20} />, title: $t("Lazo più preciso"), text: $t("La barra del lazo, i suoi menu, le maniglie e le opzioni delle figure restano sempre dentro la pagina che vedi (sopra la selezione se sotto non c’è posto) e non coprono il portapenne. Spostare e ruotare una selezione grande è più fluido.") },
    { icon: <Calculator size={20} />, title: $t("Piano cartesiano"), text: $t("Le figure per scegliere i quadranti sono pulite, con frecce sottili; nei grafici piccoli le frecce e i numeri sono in proporzione.") },
    { icon: <Mic size={20} />, title: $t("Registrare la lezione da lontano"), text: $t("In Impostazioni > Registrazioni e trascrizione scegli Normale, Aula o Aula grande: la voce del professore lontano viene registrata a volume normale, senza alzare il rumore. Le registrazioni si salvano subito dopo «Ferma e salva» e l’app non si chiude più all’inizio della registrazione."), go: settings('trascrizione') },
    { icon: <AudioLines size={20} />, title: $t("Testo dal vivo più rapido e preciso"), text: $t("Mentre registri le parole compaiono dopo circa due secondi; ogni frase finita viene riletta e corretta con il modello più preciso (servono Base e Small, scaricabili in Impostazioni > Registrazioni e trascrizione). Alla fine il testo preciso sostituisce quello dal vivo.") },
    { icon: <Calculator size={20} />, title: $t("Integrali, derivate e limiti a mano"), text: $t("I calcoli vivi leggono anche ∫ … dx, d/dx, f′(x), lim e gli sviluppi di Taylor e MacLaurin, le parentesi quadre e graffe e la scrittura veloce o storta. Se la lettura non è sicura non scrive niente invece di un risultato sbagliato.") },
    { icon: <PenLine size={20} />, title: $t("Frecce disegnate a mano"), text: $t("Una linea con la punta, anche curva o fatta in più tratti, diventa una freccia pulita con la punta in proporzione.") },
    { icon: <PenLine size={20} />, title: $t("Penna e portapenne"), text: $t("Con il polso appoggiato i gesti a due dita non scattano per sbaglio; il portapenne si sposta fluido, si gira se lo porti di lato e diventa trasparente quando ci scrivi sotto; righello e linee si trascinano con un dito.") },
    { icon: <Rows2 size={20} />, title: $t("Pagine più fluide"), text: $t("Le pagine piene di scrittura si disegnano in sottofondo: zoom e scorrimento restano fluidi e il salvataggio delle note lunghe pesa la metà. Si possono inserire pagine prima o dopo quella aperta, e dopo aver importato un file l’app chiede subito cartella, etichette e titolo.") },
    { icon: <BookOpen size={20} />, title: $t("Guida di Note"), text: $t("Al primo avvio c’è il quaderno «Guida di Note», a capitoli con schermate vere, al posto della nota di benvenuto. L’app è ora solo in italiano.") },
    { icon: <PenLine size={20} />, title: $t("Evidenziatore sotto il testo dei PDF"), text: $t("Sui PDF l’evidenziatore passa sotto il testo come su un foglio vero: le parole restano nere e nitide, anche nel PDF esportato. Scorrendo un PDF a destra c’è un solo cursore.") },
    { icon: <BookOpen size={20} />, title: $t("PDF aperti da altre app"), text: $t("Con «Apri con» o «Condividi» da un’altra app (Files, Gmail, Drive, WhatsApp…) il PDF si apre nell’app delle note, non più dentro l’altra app.") },
    ...NEWS['1.9.03'](),
  ],
  // 1.9.03: the fixes from the tests on the tablet.
  '1.9.03': () => [
    { icon: <Bell size={20} />, title: $t("Promemoria con notifica"), text: $t("Un segno sulla pagina può avere un’ora: “Stasera alle 20”, “Domani alle 9” o quando vuoi, e arriva la notifica anche ad app chiusa. Se vuoi, anche il ripasso del giorno, gli esami in arrivo e le lezioni. Da accendere in Impostazioni > Funzioni."), go: settings('funzioni') },
    { icon: <GraduationCap size={20} />, title: $t("Piano verso l’esame"), text: $t("Nel mazzo con la data d’esame, “Piano verso l’esame” divide le carte nuove e le note da rileggere nei giorni che restano, con l’ultimo giorno per il ripasso generale.") },
    { icon: <Volume2 size={20} />, title: $t("Leggi ad alta voce"), text: $t("Dal menu della nota in alto a destra, con la voce del sistema e senza internet: anche il testo scritto a mano. Pausa, frase prima e dopo, velocità. Anche le risposte dell’IA e, nel ripasso, domanda e risposta delle carte.") },
    { icon: <ScanLine size={20} />, title: $t("Scansiona fogli"), text: $t("Pulsante + > Scansiona fogli: fotografa un foglio o la lavagna, l’app trova i bordi, lo raddrizza e toglie le ombre. Più pagine di fila diventano una nota su cui scrivere.") },
    { icon: <BarChart3 size={20} />, title: $t("Statistiche di studio"), text: $t("Nella pagina iniziale: giorni di studio di fila, carte ripassate con le giuste, minuti del Timer e le materie rimaste indietro. Si nascondono con la X.") },
    { icon: <CalendarPlus size={20} />, title: $t("Orario ed esami nel calendario"), text: $t("Nell’orario delle lezioni, “Esporta nel calendario” prepara un file per Google Calendar, Outlook o il calendario del telefono, con le lezioni di ogni settimana e le date degli esami."), go: settings('orario') },
    { icon: <HardDriveDownload size={20} />, title: $t("Backup grandi senza problemi"), text: $t("Esportare e importare tutte le note in un file .zip ora usa pochissima memoria anche con tante registrazioni e PDF.") },
    { icon: <Calculator size={20} />, title: $t("Calcoli più veloci e precisi"), text: $t("I calcoli con soli numeri si risolvono subito sul dispositivo. Riconosce il puntino della moltiplicazione, le potenze scritte in piccolo e le frazioni scritte una sopra l’altra (semplificate, con anche il numero). Niente più «circa»: se il risultato non è esatto resta una frazione, e un tocco la cambia in numero. Le cifre del risultato sono scritte a mano in modo più morbido e regolare. Anche radici (con o senza la barra sopra), logaritmi (ln, log, log10, log_2), e e π hanno il risultato subito; accanto al risultato un piccolo pulsante «Torna com’era» lo toglie e un interruttore lo scrive in frazione o in numero (uno solo dei due). Scrivendo y = … la calcolatrice si apre sul grafico."), go: settings('funzioni') },
    { icon: <CalendarClock size={20} />, title: $t("Orario come un calendario"), text: $t("L’orario delle lezioni è una settimana da toccare: tocca un’ora libera per aggiungere una lezione, trascinala per spostarla, tira il bordo per allungarla. Ogni materia ha il suo colore."), go: settings('orario') },
    { icon: <PenLine size={20} />, title: $t("Penne più grandi"), text: $t("Gli strumenti del portapenne sono più grandi e simmetrici: si riconoscono meglio a colpo d’occhio.") },
    { icon: <PenLine size={20} />, title: $t("Zoom, laser e colori"), text: $t("Lo zoom diventa nitido anche mentre tieni le dita sullo schermo e, senza scorrimento libero, la pagina resta centrata da subito. Il laser può essere solo un puntino o avere una scia lunga quanto vuoi. I colori delle penne sono in gruppi chiari: soliti, recenti, tavolozza o ruota.") },
    { icon: <Sparkles size={20} />, title: $t("Avviso quando l’IA è pronta"), text: $t("Quando un modello finisce di scaricarsi ed è stato controllato, un avviso nell’app ti dice che è pronto e ti mostra in breve come usarlo."), go: settings('ia') },
    { icon: <BookOpen size={20} />, title: $t("Nota di benvenuto"), text: $t("Alla prima apertura c’è una nota di benvenuto con quattro pagine scritte a mano da provare (forme e calcoli prima e dopo, flashcard, nastro, registrazione) e una guida che spiega passo per passo le funzioni principali e in breve tutte le altre.") },
    { icon: <ShieldCheck size={20} />, title: $t("Più stabile e più veloce"), text: $t("Tanti blocchi di codice in una nota non bloccano più l’app; la gomma è molto più veloce sulle pagine piene; le registrazioni lunghe salvano la copia di sicurezza senza riscrivere tutto ogni volta; l’IA si prepara mentre apri il pannello, così risponde prima. Interfaccia più calma: meno pulsanti in vista, niente testo tagliato in tabelle e checklist.") },
    { icon: <MessageCircleQuestion size={20} />, title: $t("IA più rapida, anche offline"), text: $t("Gemma chiude la risposta appena ha finito (prima a volte restava in attesa a lungo) e si ferma da sola se non scrive più niente. Dopo il download, scrittura a mano, Gemma e trascrizione funzionano anche senza internet. Nel testo c’è il pulsante «Titolo»."), go: settings('ia') },
    { icon: <ClipboardCheck size={20} />, title: $t("Tutorial più semplice"), text: $t("Primo avvio e tutorial funzionano sempre allo stesso modo: scegli e poi tocca Avanti. I pulsanti restano dentro la scheda e il portapenne parte girato nel verso giusto. Nella schermata iniziale il menu in alto a destra e le Impostazioni hanno cambiato posto.") },
    ...NEWS['1.9.02'](),
  ],
  // 1.9.02: the same functions, put in order (menus and settings), plus the new look.
  '1.9.02': () => [
    { icon: <Palette size={20} />, title: $t("Grafica nuova: Salvia"), text: $t("Un grigio verdino con l’accento salvia, un carattere nuovo, superfici morbide e meno bordi. Ci sono anche nuovi temi pronti (Ardesia, Mare, Pesca, Mirtillo, Rosa antico, anche scuri) e puoi sempre creare il tuo."), go: settings('aspetto') },
    { icon: <BookOpen size={20} />, title: $t("Quaderni e cartelline"), text: $t("Ogni cartella può essere un quaderno, con copertina a scelta (colore, motivo o nessuno, elastico, nome), o una cartellina con i fogli che spuntano. Le note nuove a mano partono sul foglio a puntini.") },
    { icon: <PenLine size={20} />, title: $t("Portapenne sobrio"), text: $t("Le penne hanno forme semplici: stesso corpo grafite, il colore solo sulla punta, e ogni strumento si riconosce dalla sua punta. Sul telefono c’è la barra in basso e in cima alla home la prossima lezione.") },
    { icon: <MessageCircleQuestion size={20} />, title: $t("Chiedi alle tue note, a modo tuo"), text: $t("Scegli da quali note rispondere (tutte, quella aperta, alcune o una cartella) e come: breve, precisa, a punti o approfondita. Se vuoi, l’IA completa con quello che sa, scritto a parte. E c’è “Ferma”."), go: ask },
    { icon: <ShieldCheck size={20} />, title: $t("Più leggera e più fluida"), text: $t("La schermata iniziale usa molta meno memoria con tante note a mano; le note lunghe scorrono senza scatti; sul PC Ctrl+Z e Ctrl+Y annullano e ripetono la scrittura.") },
    { icon: <Settings size={20} />, title: $t("Impostazioni in sei aree"), text: $t("Aspetto, Scrivere a mano, Strumenti e forme, Funzioni, I tuoi dati e Aiuto. Prima le scelte più comuni, le altre in “Avanzate”. In Funzioni accendi e spegni tutte le funzioni facoltative."), go: settings('funzioni') },
    { icon: <MoreVertical size={20} />, title: $t("Menu più ordinati"), text: $t("Nella pagina iniziale restano Impostazioni e il menu in alto a destra (nuova cartella, timer, cestino); “Chiedi all’IA” è nella ricerca. Il menu della nota ha in cima Condividi, Cerca, Sposta e Fissa, poi i gruppi. Il lazo raccoglie le azioni in Dimensione, Scrittura, Studia e Collega.") },
    { icon: <PenLine size={20} />, title: $t("Barra e penne più semplici"), text: $t("La barra parte con otto strumenti, gli altri sono in Altro (se l’avevi già sistemata resta com’era). Nelle opzioni della penna i quattro tipi più usati sono in vista, gli altri a un tocco.") },
    ...NEWS['1.9.01'](),
  ],
  // A version of fixes: what changed for you first, then the news of 1.9 (for whoever updates from an older one).
  '1.9.01': () => [
    { icon: <ShieldCheck size={20} />, title: $t("Correzioni della 1.9.01"), text: $t("Una nota nuova lasciata subito dopo aver scritto non sparisce più; le registrazioni lunghe non riempiono più la memoria con copie di sicurezza e il microfono si spegne sempre; gomma più rapida sulle pagine piene; calcoli vivi corretti con −2², 1.000 e i numeri molto grandi o piccoli; i riquadri lunghi e sottili restano rettangoli; copiare una figura non la lega più all’originale.") },
    { icon: <ShieldCheck size={20} />, title: $t("Penna, backup e calcolatrice"), text: $t("La penna vince sempre sul palmo appoggiato; il backup in un file può includere registrazioni, PDF e immagini e riporta anche cartelle e tag; la calcolatrice accetta 3,5, i gradi (sin 30°) e le percentuali (20% di 50); quiz con tante domande senza errori."), go: settings('backup') },
    ...NEWS_19(),
  ],
  '1.9': () => NEWS_19(),
};
function NEWS_19(): Item[] {
  return [
    { icon: <MessageCircleQuestion size={20} />, title: $t("Chiedi alle tue note"), text: $t("Fai una domanda: risponde l’intelligenza artificiale sul dispositivo usando i tuoi appunti, i PDF e le lezioni, e ti porta alla pagina o al minuto da cui viene la risposta."), go: ask },
    { icon: <ListChecks size={20} />, title: $t("Quiz e flashcard su misura"), text: $t("Scegli quante domande, il formato, la difficoltà e l’argomento; aggiungi domande di esempio solo per quella serie; giudica ogni domanda con il pollice in su o in giù. Le domande coprono tutti gli appunti.") },
    { icon: <Sparkles size={20} />, title: $t("Riassumi, spiega, traduci"), text: $t("Seleziona con il lazo e tocca le scintille. Dal menu della nota in alto a destra: riassunto della nota e quiz da tenere come flashcard.") },
    { icon: <AudioLines size={20} />, title: $t("Voce più chiara"), text: $t("Mentre registri il rumore di fondo viene attenuato; nel lettore lo stesso pulsante pulisce anche le registrazioni già fatte (l’originale resta). La trascrizione si corregge a mano e impara le tue parole."), go: settings('trascrizione') },
    { icon: <CalendarClock size={20} />, title: $t("Orario delle lezioni"), text: $t("All’ora della lezione la schermata iniziale ti propone gli appunti del giorno nella cartella giusta e il registratore."), go: settings('orario') },
    { icon: <Network size={20} />, title: $t("Mappe mentali"), text: $t("In fondo a una nota tocca “Mappa”: Tab per una sotto-idea, Invio per un’idea sorella.") },
    { icon: <Columns2 size={20} />, title: $t("Due o quattro pagine insieme"), text: $t("Nel pannello dello zoom scegli quante pagine vedere; dalla barra delle pagine puoi inserire una pagina in mezzo alle altre, anche nei PDF, con il foglio che vuoi.") },
    { icon: <Magnet size={20} />, title: $t("Forme più precise"), text: $t("Frecce che si agganciano ai bordi delle figure, lati a 0°, 45° e 90°, figure regolari da 3 a 12 lati, misure di lati e angoli separate, figure senza contorno, porta avanti e dietro.") },
    { icon: <PenLine size={20} />, title: $t("Nastro, slider e portapenne"), text: $t("Nastro con motivi decorativi che resta aperto, “Cancella tutto” nella gomma, slider con il valore da scrivere, portapenne che si gira mentre lo trascini, registratore spostabile.") },
    { icon: <Calculator size={20} />, title: $t("Basi numeriche e grafici di funzioni"), text: $t("Scrivi «1011₂ =» o «13 > bin»; nelle Forme c’è il grafico di sin x, arctan x e di qualsiasi funzione.") },
    { icon: <ShieldCheck size={20} />, title: $t("Correzioni"), text: $t("Niente più chiusure scrivendo un puntino, i puntini restano dove li metti, “Torna com’era” non compare più da solo, le scritte cancellate non lampeggiano.") },
  ];
}
const NEWS_OLD: Record<string, () => Item[]> = {
  '1.8': () => [
    { icon: <Layers size={20} />, title: $t("Flashcard e quiz"), text: $t("Pulsante + > Flashcard. Carte anche scritte a mano o fatte col lazo dagli appunti, ripasso a intervalli con la data dell’esame, quiz e “Interrogami” con l’IA.") },
    { icon: <Calculator size={20} />, title: $t("Calcoli vivi"), text: $t("Scrivi 12 × 4 = e il risultato compare scritto a mano. Per gli altri esercizi (anche derivate, integrali, limiti) scegli “Passo per passo” o “Risultato”.") },
    { icon: <SpellCheck size={20} />, title: $t("Parole da controllare"), text: $t("Le parole scritte di fretta vengono sottolineate; toccale per vedere cosa intendevi."), go: settings('smart') },
    { icon: <PenLine size={20} />, title: $t("Incolla come scrittura"), text: $t("Inserisci > “Incolla come scrittura”: il testo copiato viene scritto con il tuo carattere.") },
    { icon: <Mic size={20} />, title: $t("Segnalibri nelle registrazioni"), text: $t("Mentre registri tocca “Segna”; nel lettore ritrovi i momenti e puoi dare un nome alla registrazione.") },
    { icon: <Sparkles size={20} />, title: $t("IA tutta sul dispositivo"), text: $t("Gemma ora c’è anche sul PC e tutte le IA si scaricano dalla pagina dei modelli di questa app."), go: settings('ia') },
    { icon: <Rows2 size={20} />, title: $t("Schermo diviso sopra e sotto"), text: $t("Con due note aperte, il pulsante tondo sulla barra in mezzo le mette una sopra l’altra o affiancate.") },
    { icon: <Search size={20} />, title: $t("Ricerca degli strumenti nella barra"), text: $t("Scrivi il nome di uno strumento nel campo “Cerca strumento” della barra.") },
    { icon: <ClipboardCheck size={20} />, title: $t("Collaudo"), text: $t("Impostazioni > Aiuto > Collaudo: segna cosa funziona, cosa no e cosa migliorare, poi mandami il resoconto."), go: settings('collaudo') },
    { icon: <BookOpenCheck size={20} />, title: $t("Calcolatrice più ordinata"), text: $t("Il risultato subito sotto il calcolo; le opzioni meno usate in “Opzioni”.") },
  ],
};

export default function WhatsNew() {
  const [items, setItems] = useState<Item[] | null>(null);
  // 1.9.07: the list was 60+ entries long; the first five, then all of them on request.
  const [all, setAll] = useState(false);
  useEffect(() => {
    const seen = get('newsSeen');
    // A fresh install starts from this version: nothing is "new" yet.
    if (!seen && !get('onboarded')) { set('newsSeen', FEATURES_VERSION); return; }
    if (seen === FEATURES_VERSION || !getNewsOn() || !get('tourList')) { if (!seen) set('newsSeen', FEATURES_VERSION); return; }
    const t = setTimeout(() => setItems(({ ...NEWS_OLD, ...NEWS })[FEATURES_VERSION]?.() ?? null), 1200);
    return () => clearTimeout(t);
  }, []);
  // Settings → Aiuto → "Novità di questa versione": shown on request, even if already seen.
  useEffect(() => {
    const f = () => setItems(({ ...NEWS_OLD, ...NEWS })[FEATURES_VERSION]?.() ?? null);
    addEventListener('show-news', f);
    return () => removeEventListener('show-news', f);
  }, []);
  if (!items) return null;
  const close = () => { set('newsSeen', FEATURES_VERSION); setItems(null); setAll(false); };
  const shown = all ? items : items.slice(0, 5);
  return (
    <div className="sheet-backdrop" onPointerDown={close}>
      <div className="sheet news" role="dialog" aria-label={$t("Novità")} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-head"><b>{$t("Novità della versione {0}", [FEATURES_VERSION])}</b><button className="icon" onClick={close} aria-label={$t("Chiudi")}><X size={20} /></button></div>
        <ul className="news-list">
          {shown.map((it) => (
            <li key={it.title}>
              <span className="news-ic">{it.icon}</span>
              <span className="news-t"><b>{it.title}</b><small>{it.text}</small></span>
              {it.go && <button className="chip" onClick={() => { close(); it.go!(); }}>{$t("Provala")}</button>}
            </li>
          ))}
        </ul>
        {!all && items.length > 5 && <button className="text-btn news-all" onClick={() => setAll(true)}>{$t("Tutte le novità ({0})", [String(items.length)])}</button>}
        <div className="row">
          <button className="btn primary" onClick={close}>{$t("Ho capito")}</button>
          <button className="text-btn" onClick={() => { setNewsOn(false); close(); }}>{$t("Non mostrare più le novità")}</button>
        </div>
      </div>
    </div>
  );
}
