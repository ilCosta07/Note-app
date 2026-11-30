import { useEffect, useLayoutEffect, useState } from 'react';
import { Hand, PenLine } from 'lucide-react';
import { setTools } from '../ink';
import { $t } from '../i18n';

/**
 * A short guided tour, in two parts so it can point at the real buttons:
 * the main screen (first launch) and a handwritten note (first time one is opened).
 * Skippable at any step; Settings → Aiuto starts it again.
 */
interface Step { sel?: string; title: string; text: string; finger?: boolean }

const LIST_TOUR: Step[] = [
  { title: $t("Benvenuto in Note"), text: $t("Appunti a mano e digitati, PDF da annotare, tutto sincronizzato su telefono, tablet e computer. Ti mostro le cose principali in un minuto: puoi saltare quando vuoi.") },
  { sel: '.fab', title: $t("Il pulsante +"), text: $t("Da qui crei tutto. “Nota rapida” apre subito una nota a mano col tuo foglio preferito; poi Checklist, “Nuova nota…” per scegliere foglio, testo, modello o agenda, e “Importa file” per PDF, e-book, Word, PowerPoint e immagini.") },
  { sel: '.bar [aria-label^="Nuova cartella"], .bar [aria-label^="Nuova sottocartella"]', title: $t("Cartelle e quaderni"), text: $t("Crea cartelle con colore, icona e copertina, anche una dentro l’altra (come quaderni con le sezioni).") },
  { sel: '.bar .search', title: $t("Cerca"), text: $t("Trova le note per titolo, testo, etichette, testo dei PDF e scrittura a mano.") },
  { sel: '.bar [aria-label="Impostazioni"]', title: $t("Impostazioni"), text: $t("Tema, foglio della Nota rapida, penna o dito, barra strumenti, sicurezza e backup. In “Aiuto” trovi la guida di tutte le funzioni e puoi rivedere questo tutorial.") },
  { title: $t("Pronto!"), text: $t("Crea una nota a mano: la prima volta ti mostro anche il portapenne e gli strumenti.") },
];

const NOTE_TOUR: Step[] = [
  { sel: '.pencase', title: $t("Il portapenne"), text: $t("Le tue penne, ognuna col suo colore; il pallino sotto mostra lo spessore. Tocca una penna per sceglierla e toccala di nuovo per tipo, colore e spessore. Trascinalo da un punto qualsiasi (anche col dito) dove vuoi; il pulsante con le frecce lo riduce a un cerchio.") },
  { sel: '.ink-topbar .tb[aria-label^="Gomma"]', title: $t("Gomma, lazo e forme"), text: $t("Sono nella barra strumenti, uguali per tutti i portapenne: tocca per usarli, tocca di nuovo per le opzioni. Accanto, “Strumento al volo” ti dà una penna diversa per un momento, senza cambiare il portapenne.") },
  { sel: '.ink-topbar .tb[aria-label^="Il dito"]', title: $t("Penna o dito"), text: $t("Il primo pulsante della barra decide se il dito scrive (mano) o se scrive solo la penna e il dito scorre e ingrandisce la pagina (penna). Come scrivi su questo dispositivo?"), finger: true },
  { sel: '.pencase .pc-name', title: $t("Portapenne diversi"), text: $t("Tocca la lettera per creare portapenne diversi (es. Appunti e Presentazioni), scegliere cosa fa il tasto della S Pen e quanto ammorbidire il tratto.") },
  { sel: '.ink-topbar', title: $t("La barra strumenti"), text: $t("Annulla, ripeti, zoom e gli strumenti che usi di più. Tocca la percentuale per lo zoom preciso e i preferiti; con due dita sulla pagina ingrandisci dal punto che vuoi.") },
  { sel: '.ink-topbar [aria-label="Cerca uno strumento"]', title: $t("Cerca uno strumento"), text: $t("Non trovi qualcosa? Scrivi il nome (es. “righello”, “grafico”, “gomma”) e lo apri subito.") },
  { sel: '.ink-topbar [aria-label="Altro"]', title: $t("Altri strumenti"), text: $t("Tutti gli altri strumenti, divisi per gruppi: pagine, inserisci (post-it, immagini, link, piano cartesiano, firma), misura (righello, squadra, goniometro), lente, lettura e timer. Cosa tenere nella barra lo scegli in Impostazioni → Strumenti e forme.") },
  { sel: '.bar [aria-label="Esporta e condividi"]', title: $t("Esporta e condividi"), text: $t("PDF, immagine, Word o testo. Accanto, il menu ⋯ con colore, etichette, cartella, cronologia e cestino.") },
  { title: $t("Trucchi"), text: $t("Tocco con due dita = annulla, con tre = ripeti. Disegna una forma o una freccia e tieni ferma la penna: diventa perfetta (toccala per modificarla). Col lazo sposti, copi, allinei la scrittura o la riscrivi in bella col tuo carattere. Il microfono registra la lezione legata a ciò che scrivi. Buono studio!") },
];

export default function Tutorial() {
  const [tour, setTour] = useState<{ steps: Step[]; key: string } | null>(null);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const start = (steps: Step[], key: string) => { setI(0); setTour({ steps, key }); };
    const list = () => start(LIST_TOUR, 'tourList');
    // The pen-or-finger question is skipped when it was already answered (first-run screens).
    const note = () => start(NOTE_TOUR.filter((st) => !st.finger || !localStorage.getItem('fingerChosen')), 'tourNote');
    const again = () => { try { localStorage.removeItem('tourNote'); } catch { /* ignore */ } list(); };
    addEventListener('tour-list', list); addEventListener('tour-note', note); addEventListener('start-tutorial', again);
    return () => { removeEventListener('tour-list', list); removeEventListener('tour-note', note); removeEventListener('start-tutorial', again); };
  }, []);

  const step = tour?.steps[i];
  useLayoutEffect(() => {
    if (!step?.sel) { setRect(null); return; }
    const find = () => { const el = document.querySelector(step.sel!); setRect(el ? el.getBoundingClientRect() : null); };
    find();
    const t = setInterval(find, 400);
    addEventListener('resize', find);
    return () => { clearInterval(t); removeEventListener('resize', find); };
  }, [step]);

  if (!tour || !step) return null;
  const finish = () => { try { localStorage.setItem(tour.key, '1'); } catch { /* ignore */ } setTour(null); };
  const last = i === tour.steps.length - 1;
  const pickFinger = (draws: boolean) => {
    setTools({ fingerDraws: draws });
    try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
    setI(i + 1);
  };
  // The card goes below the highlighted thing, or above it when there is no room.
  const pad = 8;
  const below = !rect || rect.bottom + 260 < innerHeight;
  const cardStyle: React.CSSProperties = rect
    ? { top: below ? Math.min(innerHeight - 250, rect.bottom + 14) : undefined, bottom: below ? undefined : Math.max(12, innerHeight - rect.top + 14), left: Math.max(12, Math.min(innerWidth - 372, rect.left + rect.width / 2 - 180)) }
    : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={step.title}>
      {rect ? (
        <div className="tour-hole" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + 2 * pad, height: rect.height + 2 * pad }} />
      ) : <div className="tour-dim" />}
      <div className="tour-card" style={cardStyle}>
        <p className="tour-step">{$t("{0} di {1}", [i + 1, tour.steps.length])}</p>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        {step.finger ? (
          <div className="tour-choices">
            <button className="dlg-choice" onClick={() => pickFinger(false)}><b><PenLine size={16} /> {$t("Con la penna")}</b><span>{$t("Il dito scorre la pagina, il palmo non lascia segni")}</span></button>
            <button className="dlg-choice" onClick={() => pickFinger(true)}><b><Hand size={16} /> {$t("Con il dito")}</b><span>{$t("Il dito scrive; per scorrere usa due dita")}</span></button>
          </div>
        ) : (
          <div className="tour-btns">
            <button className="text-btn" onClick={finish}>{last ? '' : $t("Salta")}</button>
            <span className="spacer" />
            {i > 0 && <button className="btn" onClick={() => setI(i - 1)}>{$t("Indietro")}</button>}
            <button className="btn primary" onClick={() => (last ? finish() : setI(i + 1))}>{last ? $t("Fine") : $t("Avanti")}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Start the right part of the tour the first time, once the screen it talks about is shown. */
export function maybeTour(key: 'tourList' | 'tourNote') {
  try {
    if (localStorage.getItem(key)) return false;
    // A fresh install starts with the first-run screens, which start the tour at the end.
    if (key === 'tourList' && !localStorage.getItem('onboarded')) return false;
  } catch { return false; }
  setTimeout(() => dispatchEvent(new Event(key === 'tourList' ? 'tour-list' : 'tour-note')), 700);
  return true;
}
