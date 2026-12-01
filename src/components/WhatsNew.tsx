// "Novità": after an update, once, a short list of what is new, each with "Provala" that opens it.
// Not shown on a fresh install (the tutorial explains everything) nor during the tour; can be turned off.
import { useEffect, useState } from 'react';
import { BookOpenCheck, Calculator, ClipboardCheck, GraduationCap, Mic, PenLine, Rows2, Search, SpellCheck, Sparkles, X } from 'lucide-react';
import { $t } from '../i18n';

export const FEATURES_VERSION = '1.8';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
export const getNewsOn = () => get('newsOn') !== '0';
export const setNewsOn = (on: boolean) => set('newsOn', on ? '1' : '0');

interface Item { icon: React.ReactNode; title: string; text: string; go?: () => void }
const settings = (section: string) => () => dispatchEvent(new CustomEvent('open-settings', { detail: section }));

const NEWS: Record<string, () => Item[]> = {
  '1.8': () => [
    { icon: <GraduationCap size={20} />, title: $t("Flashcard e quiz"), text: $t("Pulsante + → Flashcard. Carte anche scritte a mano o fatte col lazo dagli appunti, ripasso a intervalli con la data dell’esame, quiz e “Interrogami” con l’IA.") },
    { icon: <Calculator size={20} />, title: $t("Calcoli vivi"), text: $t("Scrivi 12 × 4 = e il risultato compare scritto a mano. Per gli altri esercizi (anche derivate, integrali, limiti) scegli “Passo per passo” o “Risultato”.") },
    { icon: <SpellCheck size={20} />, title: $t("Parole da controllare"), text: $t("Le parole scritte di fretta vengono sottolineate; toccale per vedere cosa intendevi."), go: settings('smart') },
    { icon: <PenLine size={20} />, title: $t("Incolla come scrittura"), text: $t("Inserisci → “Incolla come scrittura”: il testo copiato viene scritto con il tuo carattere.") },
    { icon: <Mic size={20} />, title: $t("Segnalibri nelle registrazioni"), text: $t("Mentre registri tocca “Segna”; nel lettore ritrovi i momenti e puoi dare un nome alla registrazione.") },
    { icon: <Sparkles size={20} />, title: $t("IA tutta sul dispositivo"), text: $t("Gemma ora c’è anche sul PC e tutte le IA si scaricano dalla pagina dei modelli di questa app."), go: settings('ia') },
    { icon: <Rows2 size={20} />, title: $t("Schermo diviso sopra e sotto"), text: $t("Con due note aperte, il pulsante tondo sulla barra in mezzo le mette una sopra l’altra o affiancate.") },
    { icon: <Search size={20} />, title: $t("Ricerca degli strumenti nella barra"), text: $t("Scrivi il nome di uno strumento nel campo “Cerca strumento” della barra.") },
    { icon: <ClipboardCheck size={20} />, title: $t("Collaudo"), text: $t("Impostazioni → Collaudo: segna cosa funziona, cosa no e cosa migliorare, poi mandami il resoconto."), go: settings('collaudo') },
    { icon: <BookOpenCheck size={20} />, title: $t("Calcolatrice più ordinata"), text: $t("Il risultato subito sotto il calcolo; le opzioni meno usate in “Opzioni”.") },
  ],
};

export default function WhatsNew() {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    const seen = get('newsSeen');
    // A fresh install starts from this version: nothing is "new" yet.
    if (!seen && !get('onboarded')) { set('newsSeen', FEATURES_VERSION); return; }
    if (seen === FEATURES_VERSION || !getNewsOn() || !get('tourList')) { if (!seen) set('newsSeen', FEATURES_VERSION); return; }
    const t = setTimeout(() => setItems(NEWS[FEATURES_VERSION]?.() ?? null), 1200);
    return () => clearTimeout(t);
  }, []);
  if (!items) return null;
  const close = () => { set('newsSeen', FEATURES_VERSION); setItems(null); };
  return (
    <div className="sheet-backdrop" onPointerDown={close}>
      <div className="sheet news" role="dialog" aria-label={$t("Novità")} onPointerDown={(e) => e.stopPropagation()}>
        <div className="sheet-head"><b>{$t("Novità della versione {0}", [FEATURES_VERSION])}</b><button className="icon" onClick={close} aria-label={$t("Chiudi")}><X size={20} /></button></div>
        <ul className="news-list">
          {items.map((it) => (
            <li key={it.title}>
              <span className="news-ic">{it.icon}</span>
              <span className="news-t"><b>{it.title}</b><small>{it.text}</small></span>
              {it.go && <button className="chip" onClick={() => { close(); it.go!(); }}>{$t("Provala")}</button>}
            </li>
          ))}
        </ul>
        <div className="row">
          <button className="btn primary" onClick={close}>{$t("Ho capito")}</button>
          <button className="text-btn" onClick={() => { setNewsOn(false); close(); }}>{$t("Non mostrare più le novità")}</button>
        </div>
      </div>
    </div>
  );
}
