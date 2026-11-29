// Entry point: the chosen language is loaded first, so every text of the app is created already
// translated; then the app itself starts (boot.tsx).
import { initLang } from './i18n';

void initLang().finally(() => import('./boot'));
