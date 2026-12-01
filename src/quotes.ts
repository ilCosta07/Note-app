import { $t } from './i18n';
// A short sentence about studying, shown the first time the app is opened each day.
const QUOTES = [
  $t("Un passo alla volta: anche oggi conta."),
  $t("Non serve essere perfetti, serve essere costanti."),
  $t("Quello che studi oggi è un regalo per il te di domani."),
  $t("Venticinque minuti di concentrazione valgono più di tre ore di distrazione."),
  $t("Ogni pagina capita è una pagina che resta."),
  $t("Gli errori sono il modo in cui si impara davvero."),
  $t("Inizia dalla cosa più difficile: il resto sembrerà facile."),
  $t("La motivazione ti fa iniziare, l’abitudine ti fa continuare."),
  $t("Spiega con parole tue: è il modo migliore per capire."),
  $t("Una pausa fatta bene fa parte dello studio."),
  $t("Non confrontarti con gli altri: confrontati con te di ieri."),
  $t("Piccoli progressi ogni giorno fanno grandi risultati."),
  $t("Se una cosa sembra impossibile, dividila in pezzi più piccoli."),
  $t("Ripassare oggi è dimenticare meno domani."),
  $t("La curiosità è il miglior motore per imparare."),
  $t("Fai oggi quello che il te di domani ti ringrazierà di aver fatto."),
  $t("Concentrati su una cosa sola: il cervello ringrazia."),
  $t("Studiare non è riempire un vaso, è accendere un fuoco."),
  $t("Chi fa domande impara il doppio."),
  $t("Disegna, schematizza, colora: la memoria ama le immagini."),
  $t("Il segreto per andare avanti è iniziare."),
  $t("Anche dieci minuti sono meglio di niente."),
  $t("Ogni esperto è stato un principiante."),
  $t("Credi nel lavoro di oggi: i risultati arrivano."),
  $t("Metti via il telefono per mezz’ora: vedrai la differenza."),
  $t("Dormire bene è parte della preparazione."),
  $t("Capire è meglio che ricordare a memoria."),
  $t("La fatica di oggi è la sicurezza di domani all’esame."),
  $t("Rileggi i tuoi appunti come se dovessi spiegarli a un amico."),
  $t("Festeggia anche le piccole vittorie."),
];
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
export const getQuoteOn = () => get('quoteOn') !== '0';
export const setQuoteOn = (on: boolean) => set('quoteOn', on ? '1' : '0');
// The local day (the UTC one changed at 1 or 2 at night in Italy, so the quote could appear in the middle of the night or of the day).
const today = () => new Date().toLocaleDateString('sv-SE');
/** Today's quote, or null if already shown today (or turned off). Marks it as shown. */
export function quoteOfTheDay(): string | null {
  if (!getQuoteOn() || get('quoteDay') === today()) return null;
  set('quoteDay', today());
  const now = new Date();
  const d = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  return QUOTES[d % QUOTES.length];
}
