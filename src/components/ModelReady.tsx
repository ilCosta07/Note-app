// 1.9.03: "Il modello è pronto": a small notice inside the app when a downloaded model has been checked,
// with a short tour (three cards) of what it can do now.
import { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { startWatch, type Pending } from '../modelwatch';
import { $t } from '../i18n';

const TIPS: Record<Pending['kind'], { title: string; text: string }[]> = {
  gemma: [
    { title: $t("Calcoli scritti a mano"), text: $t("Scrivi un esercizio sulla pagina e fermati: accanto compaiono “Passo per passo” e “Risultato”. L’IA legge anche gli esercizi difficili da riconoscere.") },
    { title: $t("Chiedi alle tue note"), text: $t("Scrivi una domanda nella ricerca della schermata iniziale e tocca “Chiedi all’IA”: risponde solo con quello che hai scritto e ti dice da dove lo prende.") },
    { title: $t("Riassunti, quiz e flashcard"), text: $t("Dal menu della nota in alto a destra > Studia: riassunto della nota, quiz su misura e “Chiedi alle tue note”. Col lazo e «Studia» (il libro aperto) riassumi, spieghi o traduci solo una parte.") },
  ],
  whisper: [
    { title: $t("Registra la lezione"), text: $t("Tocca il microfono nella barra della nota: mentre registri vedi il testo dal vivo, alla fine arriva quello preciso.") },
    { title: $t("Riascolta dal testo"), text: $t("Nel lettore, “Testo” mostra le frasi: toccane una e l’audio salta lì. Con “Correggi” sistemi un nome e l’app se lo ricorda.") },
    { title: $t("Trova quello che è stato detto"), text: $t("La ricerca trova anche le parole delle registrazioni e apre la lezione al minuto giusto.") },
  ],
};

export default function ModelReady() {
  const [ready, setReady] = useState<Pending | null>(null);
  const [tour, setTour] = useState(-1);
  useEffect(() => {
    const f = (e: Event) => { setReady((e as CustomEvent<Pending>).detail); setTour(-1); };
    addEventListener('model-ready', f);
    // A download started before the app was closed is followed again.
    startWatch();
    return () => removeEventListener('model-ready', f);
  }, []);
  if (!ready) return null;
  const tips = TIPS[ready.kind];
  const name = ready.kind === 'gemma' ? $t("L’intelligenza artificiale (Gemma)") : $t("Il modello per la trascrizione");
  const close = () => { setReady(null); setTour(-1); };
  const tip = tour >= 0 ? tips[tour] : null;
  return (
    <div className="model-ready" role="status" aria-live="polite">
      <button className="icon small mr-x" onClick={close} aria-label={$t("Chiudi")}><X size={16} /></button>
      {!tip ? (
        <>
          <p className="mr-title"><CheckCircle2 size={20} /> {$t("{0} è pronto all’uso", [name])}</p>
          <p className="small muted">{$t("Scaricato e controllato: funziona anche senza internet.")}</p>
          <div className="mr-btns">
            <button className="text-btn" onClick={close}>{$t("Più tardi")}</button>
            <button className="btn primary" onClick={() => setTour(0)}>{$t("Mostrami come si usa")}</button>
          </div>
        </>
      ) : (
        <>
          <p className="small muted">{$t("{0} di {1}", [tour + 1, tips.length])}</p>
          <p className="mr-title">{tip.title}</p>
          <p className="small">{tip.text}</p>
          <div className="mr-btns">
            {tour > 0 && <button className="btn" onClick={() => setTour(tour - 1)}>{$t("Indietro")}</button>}
            <span className="spacer" />
            <button className="btn primary" onClick={() => (tour < tips.length - 1 ? setTour(tour + 1) : close())}>{tour < tips.length - 1 ? $t("Avanti") : $t("Fine")}</button>
          </div>
        </>
      )}
    </div>
  );
}
