# 1.9.08 — Forme fatte con l'evidenziatore

Segnalazione di Ia (20 dic 2026, punto 3): spigoli strani (alcuni curvi, altri no); premendo il tasto della S Pen mentre si disegna la forma si trasforma invece di passare alla gomma; «trova e risolvi il resto».

## Problemi trovati e correzioni

| # | Problema | Causa | Correzione |
|---|----------|-------|------------|
| 1 | Un angolo diverso dagli altri: con l'evidenziatore una tacca/gradino, con le altre penne arrotondato | Il tracciato della figura non era chiuso: nell'angolo dove si chiude si incontravano le due estremità (punta piatta dell'evidenziatore, tonda delle penne) mentre gli altri angoli erano a punta | `closePath()` per poligoni, cerchi e ovali chiusi (`closedShape` in `src/inkdraw.ts`); anche nel PDF esportato (`Z` in `exporter.ts`) |
| 2 | Tasto S Pen: la linea diventa figura e poi si sposta/deforma con la penna | Per premere il tasto si tiene la penna ferma: dopo 0,6 s scattava «tieni fermo = forma». Poi il passaggio alla gomma valeva solo per tratti appena iniziati e mai per una figura | Con il tasto premuto la forma non scatta più; se il tasto arriva entro 0,9 s dalla figura torna il tratto disegnato; il tratto già fatto resta sulla pagina e da lì la penna cancella (anche su tratti lunghi). Con altre azioni del tasto la figura resta ferma (`InkPage.tsx`, `onMove` e timer della forma). Su PC vale `buttons & 2` |
| 3 | Punte degli angoli acuti tagliate a metà dopo una cancellatura o uno spostamento vicino | La punta di un angolo stretto sporge fino a 5 larghezze, ma il riquadro del tratto ne contava 1,5: i ridisegni parziali la tagliavano | Riquadro più largo per i poligoni (`strokeBox`), limite delle punte fissato (`MITER = 10`) |
| 4 | Figura riempita a evidenziatore: bordo a due strisce | Riempimento e bordo trasparenti si sovrapponevano nella metà interna del bordo | Il riempimento si ferma al bordo interno (`insetLoop`) quando il bordo è trasparente |
| 5 | Frecce a evidenziatore con le punte tronche | Estremità piatte sulle stanghette | Estremità tonde per le frecce |
| 6 | Un tratto corto (meno di 2,5 cm) a evidenziatore tenuto fermo non si raddrizzava | La soglia «segno troppo piccolo» era 5 larghezze, e l'evidenziatore è largo 5 mm | 2,5 larghezze per l'evidenziatore |
| 7 | Sui PDF, mentre si trascinano le maniglie, la figura a evidenziatore copriva il testo | La tela del movimento non usava la fusione «moltiplica» | Fusione come a figura finita |

## Prove
`tests/features/evidenziatore-forme-1.9.08.cjs` (18/18 sulla build nuova; sulla build di prima falliscono 7 controlli e si blocca con le maniglie aperte). Ancora verdi: `forme-1.9.06`, `lazo-figure-1.9.04`, `scarabocchi`, `unit-1.9.07`.

Da provare sul tablet vero: tasto S Pen premuto a metà di un tratto (evento nativo di Samsung).
Novità (WhatsNew) da aggiungere quando si unisce la 1.9.08.
