import { $t } from './i18n';
// Built-in stickers, drawn for this app (no third-party content).
const svg = (body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`)}`;
export const STICKERS: { id: string; label: string; src: string }[] = [
  { id: 'star', label: $t("Stella"), src: svg('<path d="M50 6l13 28 30 3-23 20 7 30-27-16-27 16 7-30L7 37l30-3z" fill="#ffc83d" stroke="#e0a100" stroke-width="3" stroke-linejoin="round"/>') },
  { id: 'heart', label: $t("Cuore"), src: svg('<path d="M50 88S10 62 10 34a20 20 0 0 1 40-6 20 20 0 0 1 40 6c0 28-40 54-40 54z" fill="#ef4f6b"/>') },
  { id: 'check', label: $t("Fatto"), src: svg('<circle cx="50" cy="50" r="44" fill="#3cb371"/><path d="M28 52l15 15 30-32" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'cross', label: $t("Sbagliato"), src: svg('<circle cx="50" cy="50" r="44" fill="#e5484d"/><path d="M33 33l34 34M67 33L33 67" stroke="#fff" stroke-width="10" stroke-linecap="round"/>') },
  { id: 'important', label: $t("Importante"), src: svg('<path d="M50 6l46 84H4z" fill="#ff9f1c" stroke="#e07b00" stroke-width="3" stroke-linejoin="round"/><path d="M50 36v26" stroke="#fff" stroke-width="10" stroke-linecap="round"/><circle cx="50" cy="76" r="6" fill="#fff"/>') },
  { id: 'question', label: $t("Domanda"), src: svg('<circle cx="50" cy="50" r="44" fill="#3b82f6"/><path d="M37 38a13 13 0 1 1 18 12c-4 2-5 5-5 9" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="74" r="6" fill="#fff"/>') },
  { id: 'idea', label: $t("Idea"), src: svg('<path d="M50 8a28 28 0 0 0-16 51c4 3 6 7 6 11h20c0-4 2-8 6-11A28 28 0 0 0 50 8z" fill="#ffd84d" stroke="#e0b400" stroke-width="3"/><rect x="38" y="74" width="24" height="8" rx="3" fill="#8a8a8a"/><rect x="41" y="85" width="18" height="7" rx="3" fill="#8a8a8a"/>') },
  { id: 'pin', label: $t("Puntina"), src: svg('<circle cx="50" cy="34" r="22" fill="#e5484d"/><path d="M50 56v38" stroke="#555" stroke-width="5" stroke-linecap="round"/><circle cx="43" cy="28" r="6" fill="#fff" opacity=".6"/>') },
  { id: 'flag', label: $t("Bandierina"), src: svg('<path d="M24 92V10" stroke="#555" stroke-width="6" stroke-linecap="round"/><path d="M27 12h50l-12 18 12 18H27z" fill="#7c5cff"/>') },
  { id: 'arrow', label: $t("Freccia"), src: svg('<path d="M8 50h62M52 26l26 24-26 24" fill="none" stroke="#1f6feb" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'clock', label: $t("Scadenza"), src: svg('<circle cx="50" cy="50" r="42" fill="#fff" stroke="#333" stroke-width="7"/><path d="M50 26v26l16 10" fill="none" stroke="#333" stroke-width="7" stroke-linecap="round"/>') },
  { id: 'book', label: $t("Studio"), src: svg('<path d="M10 20c14-6 28-6 40 4 12-10 26-10 40-4v62c-14-6-28-6-40 4-12-10-26-10-40-4z" fill="#4fb3a9" stroke="#2f8077" stroke-width="3" stroke-linejoin="round"/><path d="M50 24v62" stroke="#2f8077" stroke-width="3"/>') },
  { id: 'smile', label: $t("Sorriso"), src: svg('<circle cx="50" cy="50" r="44" fill="#ffd84d" stroke="#e0b400" stroke-width="3"/><circle cx="36" cy="40" r="6" fill="#333"/><circle cx="64" cy="40" r="6" fill="#333"/><path d="M30 60q20 20 40 0" fill="none" stroke="#333" stroke-width="6" stroke-linecap="round"/>') },
  { id: 'fire', label: $t("Urgente"), src: svg('<path d="M50 6c8 18 30 26 30 52a30 30 0 0 1-60 0c0-14 8-20 12-30 4 10 8 12 12 12-2-12 0-24 6-34z" fill="#ff6a3d"/><path d="M50 52c4 8 14 12 14 24a14 14 0 0 1-28 0c0-8 6-12 8-18 2 4 4 6 6 6z" fill="#ffd84d"/>') },
  { id: 'trophy', label: $t("Obiettivo"), src: svg('<path d="M30 10h40v24a20 20 0 0 1-40 0z" fill="#ffc83d"/><path d="M30 18H14c0 14 8 20 18 20M70 18h16c0 14-8 20-18 20" fill="none" stroke="#e0a100" stroke-width="5"/><path d="M50 54v18" stroke="#e0a100" stroke-width="8"/><rect x="32" y="74" width="36" height="12" rx="3" fill="#8a5a00"/>') },
  { id: 'note', label: $t("Nota"), src: svg('<path d="M14 10h56l16 16v64H14z" fill="#fff" stroke="#555" stroke-width="4" stroke-linejoin="round"/><path d="M26 38h48M26 54h48M26 70h30" stroke="#888" stroke-width="5" stroke-linecap="round"/>') },
];
export const stickerSrc = (id?: string) => STICKERS.find((s) => s.id === id)?.src ?? STICKERS[0].src;
