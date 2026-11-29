// A short sentence about studying, shown the first time the app is opened each day.
const QUOTES = [
  'Un passo alla volta: anche oggi conta.',
  'Non serve essere perfetti, serve essere costanti.',
  'Quello che studi oggi è un regalo per il te di domani.',
  'Venticinque minuti di concentrazione valgono più di tre ore di distrazione.',
  'Ogni pagina capita è una pagina che resta.',
  'Gli errori sono il modo in cui si impara davvero.',
  'Inizia dalla cosa più difficile: il resto sembrerà facile.',
  'La motivazione ti fa iniziare, l’abitudine ti fa continuare.',
  'Spiega con parole tue: è il modo migliore per capire.',
  'Una pausa fatta bene fa parte dello studio.',
  'Non confrontarti con gli altri: confrontati con te di ieri.',
  'Piccoli progressi ogni giorno fanno grandi risultati.',
  'Se una cosa sembra impossibile, dividila in pezzi più piccoli.',
  'Ripassare oggi è dimenticare meno domani.',
  'La curiosità è il miglior motore per imparare.',
  'Fai oggi quello che il te di domani ti ringrazierà di aver fatto.',
  'Concentrati su una cosa sola: il cervello ringrazia.',
  'Studiare non è riempire un vaso, è accendere un fuoco.',
  'Chi fa domande impara il doppio.',
  'Disegna, schematizza, colora: la memoria ama le immagini.',
  'Il segreto per andare avanti è iniziare.',
  'Anche dieci minuti sono meglio di niente.',
  'Ogni esperto è stato un principiante.',
  'Credi nel lavoro di oggi: i risultati arrivano.',
  'Metti via il telefono per mezz’ora: vedrai la differenza.',
  'Dormire bene è parte della preparazione.',
  'Capire è meglio che ricordare a memoria.',
  'La fatica di oggi è la sicurezza di domani all’esame.',
  'Rileggi i tuoi appunti come se dovessi spiegarli a un amico.',
  'Festeggia anche le piccole vittorie.',
];
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
export const getQuoteOn = () => get('quoteOn') !== '0';
export const setQuoteOn = (on: boolean) => set('quoteOn', on ? '1' : '0');
const today = () => new Date().toISOString().slice(0, 10);
/** Today's quote, or null if already shown today (or turned off). Marks it as shown. */
export function quoteOfTheDay(): string | null {
  if (!getQuoteOn() || get('quoteDay') === today()) return null;
  set('quoteDay', today());
  const d = Math.floor(Date.now() / 86_400_000);
  return QUOTES[d % QUOTES.length];
}
