import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Hand, PenLine } from 'lucide-react';
import { setTools } from '../ink';
import { engine } from '../transcribe';
import { $t } from '../i18n';

/**
 * A short guided tour, in two parts so it can point at the real buttons:
 * the main screen (first launch) and a handwritten note (first time one is opened).
 * Skippable at any step; Settings → Aiuto starts it again.
 */
interface Step { sel?: string; title: string; text: string; finger?: boolean; action?: { label: string; section: string } }

const LIST_TOUR: Step[] = [
  { title: $t("Benvenuto in Note"), text: $t("Appunti a mano e digitati, PDF da annotare, tutto sincronizzato su telefono, tablet e computer. Ti mostro le cose principali in un minuto: puoi saltare quando vuoi.") },
  { sel: '.fab', title: $t("Il pulsante +"), text: $t("Da qui crei tutto: “Nota rapida” apre subito una nota a mano col tuo foglio preferito; poi Testo, Checklist, Flashcard, “Importa file” per PDF, e-book, Word e immagini, e “Altro foglio o modello” per scegliere formato, righe o agenda.") },
  { sel: '.bar [aria-label="Altro"]', title: $t("Il menu ⋮"), text: $t("Nuova cartella (anche come quaderno con copertina), timer di studio, cartella sicura e cestino.") },
  { sel: '.bar .search', title: $t("Cerca"), text: $t("Trova le note per titolo, testo, etichette, testo dei PDF e scrittura a mano. Se l’IA è scaricata, puoi anche fare una domanda: “Chiedi all’IA” risponde citando le tue note.") },
  { sel: '.bar [aria-label="Impostazioni"]', title: $t("Impostazioni"), text: $t("Sei aree: Aspetto, Scrivere a mano, Strumenti e forme, Funzioni (ognuna si accende e si spegne), I tuoi dati e Aiuto. Le scelte meno comuni stanno in “Avanzate”; in cima c’è la ricerca.") },
  // The AI runs on the device, so it has to be downloaded once: suggest it (only where it exists).
  ...(engine === 'android' ? [{ title: $t("Intelligenza artificiale"), text: $t("Scarica una volta le intelligenze artificiali e funzionano anche senza internet: una legge gli esercizi scritti a mano, spiega i passaggi, riassume le lezioni e ti segnala le parole scritte di fretta; l’altra trascrive le registrazioni. Puoi farlo anche più tardi da Impostazioni → Funzioni."), action: { label: $t("Scaricale ora"), section: 'ia' } }]
    : engine === 'desktop' ? [{ title: $t("Trascrizione"), text: $t("Scarica una volta il modello di trascrizione: le registrazioni diventano testo sul computer, anche senza internet. Puoi farlo anche più tardi da Impostazioni."), action: { label: $t("Scaricalo ora"), section: 'trascrizione' } }] : []),
  { title: $t("Pronto!"), text: $t("Crea una nota a mano: la prima volta ti mostro anche il portapenne e gli strumenti.") },
];

const NOTE_TOUR: Step[] = [
  { sel: '.pencase', title: $t("Il portapenne"), text: $t("Le tue penne, ognuna col suo colore; il pallino sotto mostra lo spessore. Tocca una penna per sceglierla e toccala di nuovo per tipo, colore e spessore. Trascinalo da un punto qualsiasi (anche col dito) dove vuoi; il pulsante con le frecce lo riduce a un cerchio.") },
  { sel: '.ink-topbar .tb[aria-label^="Gomma"], .ink-topbar .tb[aria-label^="Lazo"], .ink-topbar .tb[aria-label^="Forme"], .ink-topbar .tb[aria-label^="Strumento al volo"]', title: $t("Gomma, lazo e forme"), text: $t("Sono nella barra strumenti, uguali per tutti i portapenne: tocca per usarli, tocca di nuovo per le opzioni. Accanto, “Strumento al volo” ti dà una penna diversa per un momento, senza cambiare il portapenne.") },
  { sel: '.ink-topbar .tb[aria-label^="Il dito"]', title: $t("Penna o dito"), text: $t("Il primo pulsante della barra decide se il dito scrive (mano) o se scrive solo la penna e il dito scorre e ingrandisce la pagina (penna). Come scrivi su questo dispositivo?"), finger: true },
  { sel: '.pencase .pc-name', title: $t("Portapenne diversi"), text: $t("Tocca la lettera per creare portapenne diversi (es. Appunti e Presentazioni), scegliere cosa fa il tasto della S Pen e quanto ammorbidire il tratto.") },
  { sel: '.ink-topbar', title: $t("La barra strumenti"), text: $t("Annulla, ripeti e gli strumenti che usi di più, ognuno con il suo nome sotto l’icona.") },
  { sel: '.ink-topbar .tb-zoom, .ink-topbar .tb[aria-label^="Scorrimento libero"]', title: $t("Zoom e scorrimento libero"), text: $t("− e + cambiano lo zoom, la percentuale apre tutte le opzioni. Con due dita sulla pagina ingrandisci dal punto che vuoi. Le quattro frecce accendono lo scorrimento libero: il foglio si sposta in ogni direzione, anche oltre i bordi.") },
  { sel: '.ink-topbar [aria-label="Altro"]', title: $t("Altri strumenti"), text: $t("Tutti gli altri strumenti, divisi per gruppi: cerca uno strumento per nome, strumento al volo, pagine, inserisci (post-it, immagini, link, piano cartesiano, firma), misura (righello, squadra, goniometro), calcolatrice, lente, lettura e timer. Cosa tenere nella barra lo scegli in Impostazioni → Strumenti e forme.") },
  { sel: '.bar [aria-label="Altre azioni"]', title: $t("Il menu della nota"), text: $t("In cima Condividi (PDF, immagine, Word…), Cerca, Sposta e Fissa; sotto i gruppi Organizza, Studia e In questa nota. In fondo il cestino.") },
  { title: $t("Trucchi"), text: $t("Tocco con due dita = annulla, con tre = ripeti. Disegna una forma o una freccia e tieni ferma la penna: diventa perfetta (toccala per modificarla). Col lazo sposti, copi, allinei la scrittura o la riscrivi in bella col tuo carattere. Il microfono registra la lezione legata a ciò che scrivi. Cerchia una parte col lazo e tocca il cappello da laureato per farne una flashcard. Buono studio!") },
];

export default function Tutorial() {
  const [tour, setTour] = useState<{ steps: Step[]; key: string } | null>(null);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const card = useRef<HTMLDivElement>(null);
  // Movements glide only once the tour is on screen (the first placement is immediate).
  const [live, setLive] = useState(false);
  useEffect(() => { if (!tour) { setLive(false); return; } const r = requestAnimationFrame(() => requestAnimationFrame(() => setLive(true))); return () => cancelAnimationFrame(r); }, [tour]);
  const [cardH, setCardH] = useState(240);
  const [finger, setFinger] = useState<boolean | null>(null);
  useLayoutEffect(() => { const h = card.current?.offsetHeight; if (h && Math.abs(h - cardH) > 2) setCardH(h); });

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
    // Several matches (e.g. eraser, lasso and shapes) are highlighted together.
    const find = () => {
      const rs = [...document.querySelectorAll(step.sel!)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      if (!rs.length) { setRect(null); return; }
      const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top));
      const w = Math.max(...rs.map((r) => r.right)) - l, h = Math.max(...rs.map((r) => r.bottom)) - t;
      // Only a real change re-renders (the CSS transition then glides to the new place).
      setRect((o) => (o && Math.abs(o.left - l) < 0.5 && Math.abs(o.top - t) < 0.5 && Math.abs(o.width - w) < 0.5 && Math.abs(o.height - h) < 0.5 ? o : new DOMRect(l, t, w, h)));
    };
    find();
    // Check again now and then (a panel still opening, the page scrolled); no work during the glide itself.
    const t = setInterval(find, 500);
    addEventListener('resize', find);
    return () => { clearInterval(t); removeEventListener('resize', find); };
  }, [step]);

  // The hole glides from where it was (FLIP): it takes its new size at once and a transform-only animation,
  // done by the graphics card, brings it there from the old place and size. Nothing is repainted per frame.
  const holeEl = useRef<HTMLDivElement>(null);
  const prevHole = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const holeNow = rect ? { x: rect.left - 8, y: rect.top - 8, w: rect.width + 16, h: rect.height + 16 } : { x: innerWidth / 2, y: innerHeight / 2, w: 1, h: 1 };
  useLayoutEffect(() => {
    const el = holeEl.current, o = prevHole.current, n = holeNow;
    prevHole.current = n;
    if (!el || !o || !live || (o.x === n.x && o.y === n.y && o.w === n.w && o.h === n.h)) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([
      { transform: `translate3d(${o.x}px, ${o.y}px, 0) scale(${Math.max(o.w, 1) / Math.max(n.w, 1)}, ${Math.max(o.h, 1) / Math.max(n.h, 1)})` },
      { transform: `translate3d(${n.x}px, ${n.y}px, 0)` },
    ], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [holeNow.x, holeNow.y, holeNow.w, holeNow.h, live]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tour || !step) return null;
  const finish = () => { try { localStorage.setItem(tour.key, '1'); } catch { /* ignore */ } setTour(null); };
  const last = i === tour.steps.length - 1;
  // A choice is only marked: every step goes on with "Avanti", the same everywhere (1.9.03).
  const pickFinger = (draws: boolean) => {
    setTools({ fingerDraws: draws });
    setFinger(draws);
    try { localStorage.setItem('fingerChosen', '1'); } catch { /* ignore */ }
  };
  // The card goes below the highlighted thing, or above it, or beside it (a tall pen case at the edge),
  // and always stays inside the screen.
  // Positions are set with transform only, so the movement runs on the graphics card (smooth, no relayout).
  const at = rect ? place(rect, cardH) : { top: Math.max(12, (innerHeight - cardH) / 2), left: Math.max(12, (innerWidth - Math.min(360, innerWidth - 24)) / 2) };
  const cardStyle: React.CSSProperties = { transform: `translate3d(${Math.round(at.left)}px, ${Math.round(at.top)}px, 0)` };
  // Without a target the hole shrinks to the middle of the screen, so the whole screen is dimmed.
  const hole = holeNow;

  return (
    <div className={live ? 'tour live' : 'tour'} role="dialog" aria-modal="true" aria-label={step.title}>
      <div ref={holeEl} className={rect ? 'tour-hole' : 'tour-hole none'} style={{ transform: `translate3d(${hole.x}px, ${hole.y}px, 0)`, width: hole.w, height: hole.h }} />
      <div ref={card} className="tour-card" style={cardStyle}>
        <div key={i} className="tour-in">
        <p className="tour-step">{$t("{0} di {1}", [i + 1, tour.steps.length])}</p>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        {step.finger && (
          <div className="tour-choices">
            <button className={finger === false ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={finger === false} onClick={() => pickFinger(false)}><b>{finger === false ? <Check size={16} /> : <PenLine size={16} />} {$t("Con la penna")}</b><span>{$t("Il dito scorre la pagina, il palmo non lascia segni")}</span></button>
            <button className={finger === true ? 'dlg-choice on' : 'dlg-choice'} aria-pressed={finger === true} onClick={() => pickFinger(true)}><b>{finger === true ? <Check size={16} /> : <Hand size={16} />} {$t("Con il dito")}</b><span>{$t("Il dito scrive; per scorrere usa due dita")}</span></button>
          </div>
        )}
        {/* The extra action has its own row, so the buttons never come out of the card. */}
        {step.action && <button className="btn tour-action" onClick={() => { const sec = step.action!.section; finish(); dispatchEvent(new CustomEvent('open-settings', { detail: sec })); }}>{step.action.label}</button>}
        <div className="tour-btns">
          {!last && <button className="text-btn" onClick={finish}>{$t("Salta")}</button>}
          <span className="spacer" />
          {i > 0 && <button className="btn" onClick={() => setI(i - 1)}>{$t("Indietro")}</button>}
          <button className="btn primary" disabled={!!step.finger && finger === null} onClick={() => (last ? finish() : setI(i + 1))}>{last ? $t("Fine") : $t("Avanti")}</button>
        </div>
        </div>
      </div>
    </div>
  );
}

function place(r: DOMRect, h: number): { top: number; left: number } {
  const W = Math.min(360, innerWidth - 24), gap = 14, m = 12;
  const cx = (x: number) => Math.max(m, Math.min(innerWidth - W - m, x));
  const cy = (y: number) => Math.max(m, Math.min(innerHeight - h - m, y));
  if (r.bottom + gap + h + m <= innerHeight) return { top: r.bottom + gap, left: cx(r.left + r.width / 2 - W / 2) };
  if (r.top - gap - h - m >= 0) return { top: r.top - gap - h, left: cx(r.left + r.width / 2 - W / 2) };
  if (r.right + gap + W + m <= innerWidth) return { top: cy(r.top + r.height / 2 - h / 2), left: r.right + gap };
  if (r.left - gap - W - m >= 0) return { top: cy(r.top + r.height / 2 - h / 2), left: r.left - gap - W };
  // No side is free enough (phone with a tall pen case): the larger free part, covering as little as possible.
  const top = innerHeight - r.bottom > r.top ? cy(r.bottom + gap) : cy(r.top - gap - h);
  return { top, left: cx((innerWidth - W) / 2) };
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
