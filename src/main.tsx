// Entry point: the page is set to Italian, then the app itself starts (boot.tsx).
import { initLang } from './i18n';

initLang();
void import('./boot');
