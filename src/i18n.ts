// Languages of the app. Italian is built in; every other language is a separate file (src/lang/xx.json)
// that is loaded only when it is chosen. Texts are looked up by their Italian wording: $t('Annulla').
// Changing language restarts the app (texts made when it started are then made again in the new language).

export interface Lang { code: string; name: string; it: string; rtl?: boolean; region: 'Europa' | 'Asia e Medio Oriente' | 'Americhe' }
export const LANGS: Lang[] = [
  { code: 'it', name: 'Italiano', it: 'Italiano', region: 'Europa' },
  { code: 'en', name: 'English', it: 'Inglese', region: 'Europa' },
  { code: 'es', name: 'Español (España)', it: 'Spagnolo (Spagna)', region: 'Europa' },
  { code: 'fr', name: 'Français', it: 'Francese', region: 'Europa' },
  { code: 'de', name: 'Deutsch', it: 'Tedesco', region: 'Europa' },
  { code: 'pt', name: 'Português (Portugal)', it: 'Portoghese (Portogallo)', region: 'Europa' },
  { code: 'nl', name: 'Nederlands', it: 'Olandese', region: 'Europa' },
  { code: 'pl', name: 'Polski', it: 'Polacco', region: 'Europa' },
  { code: 'ro', name: 'Română', it: 'Rumeno', region: 'Europa' },
  { code: 'cs', name: 'Čeština', it: 'Ceco', region: 'Europa' },
  { code: 'sk', name: 'Slovenčina', it: 'Slovacco', region: 'Europa' },
  { code: 'hu', name: 'Magyar', it: 'Ungherese', region: 'Europa' },
  { code: 'sv', name: 'Svenska', it: 'Svedese', region: 'Europa' },
  { code: 'da', name: 'Dansk', it: 'Danese', region: 'Europa' },
  { code: 'nb', name: 'Norsk bokmål', it: 'Norvegese', region: 'Europa' },
  { code: 'fi', name: 'Suomi', it: 'Finlandese', region: 'Europa' },
  { code: 'is', name: 'Íslenska', it: 'Islandese', region: 'Europa' },
  { code: 'el', name: 'Ελληνικά', it: 'Greco', region: 'Europa' },
  { code: 'bg', name: 'Български', it: 'Bulgaro', region: 'Europa' },
  { code: 'hr', name: 'Hrvatski', it: 'Croato', region: 'Europa' },
  { code: 'bs', name: 'Bosanski', it: 'Bosniaco', region: 'Europa' },
  { code: 'sr', name: 'Српски', it: 'Serbo', region: 'Europa' },
  { code: 'sl', name: 'Slovenščina', it: 'Sloveno', region: 'Europa' },
  { code: 'mk', name: 'Македонски', it: 'Macedone', region: 'Europa' },
  { code: 'sq', name: 'Shqip', it: 'Albanese', region: 'Europa' },
  { code: 'uk', name: 'Українська', it: 'Ucraino', region: 'Europa' },
  { code: 'be', name: 'Беларуская', it: 'Bielorusso', region: 'Europa' },
  { code: 'ru', name: 'Русский', it: 'Russo', region: 'Europa' },
  { code: 'lt', name: 'Lietuvių', it: 'Lituano', region: 'Europa' },
  { code: 'lv', name: 'Latviešu', it: 'Lettone', region: 'Europa' },
  { code: 'et', name: 'Eesti', it: 'Estone', region: 'Europa' },
  { code: 'ga', name: 'Gaeilge', it: 'Irlandese', region: 'Europa' },
  { code: 'mt', name: 'Malti', it: 'Maltese', region: 'Europa' },
  { code: 'ca', name: 'Català', it: 'Catalano', region: 'Europa' },
  { code: 'eu', name: 'Euskara', it: 'Basco', region: 'Europa' },
  { code: 'gl', name: 'Galego', it: 'Galiziano', region: 'Europa' },
  { code: 'tr', name: 'Türkçe', it: 'Turco', region: 'Europa' },
  { code: 'zh-Hans', name: '简体中文', it: 'Cinese semplificato', region: 'Asia e Medio Oriente' },
  { code: 'zh-Hant', name: '繁體中文', it: 'Cinese tradizionale', region: 'Asia e Medio Oriente' },
  { code: 'ja', name: '日本語', it: 'Giapponese', region: 'Asia e Medio Oriente' },
  { code: 'ko', name: '한국어', it: 'Coreano', region: 'Asia e Medio Oriente' },
  { code: 'hi', name: 'हिन्दी', it: 'Hindi', region: 'Asia e Medio Oriente' },
  { code: 'bn', name: 'বাংলা', it: 'Bengalese', region: 'Asia e Medio Oriente' },
  { code: 'ta', name: 'தமிழ்', it: 'Tamil', region: 'Asia e Medio Oriente' },
  { code: 'ur', name: 'اردو', it: 'Urdu', rtl: true, region: 'Asia e Medio Oriente' },
  { code: 'id', name: 'Bahasa Indonesia', it: 'Indonesiano', region: 'Asia e Medio Oriente' },
  { code: 'ms', name: 'Bahasa Melayu', it: 'Malese', region: 'Asia e Medio Oriente' },
  { code: 'fil', name: 'Filipino', it: 'Filippino', region: 'Asia e Medio Oriente' },
  { code: 'th', name: 'ไทย', it: 'Thailandese', region: 'Asia e Medio Oriente' },
  { code: 'vi', name: 'Tiếng Việt', it: 'Vietnamita', region: 'Asia e Medio Oriente' },
  { code: 'ar', name: 'العربية', it: 'Arabo', rtl: true, region: 'Asia e Medio Oriente' },
  { code: 'fa', name: 'فارسی', it: 'Persiano', rtl: true, region: 'Asia e Medio Oriente' },
  { code: 'he', name: 'עברית', it: 'Ebraico', rtl: true, region: 'Asia e Medio Oriente' },
  { code: 'es-419', name: 'Español (Latinoamérica)', it: 'Spagnolo (America Latina)', region: 'Americhe' },
  { code: 'pt-BR', name: 'Português (Brasil)', it: 'Portoghese (Brasile)', region: 'Americhe' },
];

// Each language file is its own small piece of the app, loaded only when that language is chosen.
// A language file is a list of translations in the order of lang-keys.json (the Italian texts, stored once); 0 = not translated.
const PACKS = import.meta.glob<{ default: (string | 0)[] }>('./lang/*.json');

let dict: Record<string, string> | null = null;
let current = 'it';

/** The text in the current language (the Italian wording when a translation is missing). {0}, {1}… are filled from args. */
export function $t(key: string, args?: unknown[]): string {
  let s = (dict && dict[key]) || key;
  // Plural forms: "one:{0} file|few:{0} files|other:{0} files" — the form is chosen by the number {0}.
  if (s.includes('|') && /^(zero|one|two|few|many|other):/.test(s) && args && typeof args[0] === 'number') {
    const forms = Object.fromEntries(s.split('|').map((f) => { const i = f.indexOf(':'); return [f.slice(0, i), f.slice(i + 1)]; }));
    let cat = 'other';
    try { cat = new Intl.PluralRules(locale()).select(args[0] as number); } catch { /* ignore */ }
    s = forms[cat] ?? forms.other ?? Object.values(forms)[0];
  }
  if (args) s = s.replace(/\{(\d)\}/g, (_, i: string) => String(args[+i] ?? ''));
  return s;
}

/** Like $t, but {0}, {1}… become the given pieces (e.g. bold words), so a whole sentence is translated at once. */
export function $tx<T>(key: string, parts: T[]): (string | T)[] {
  const s = (dict && dict[key]) || key;
  return s.split(/(\{\d\})/).filter((x) => x !== '').map((x) => { const m = /^\{(\d)\}$/.exec(x); return m ? parts[+m[1]] : x; });
}

export const currentLang = () => current;
/** For dates and numbers. */
export const locale = () => (current === 'it' ? 'it-IT' : current === 'nb' ? 'nb-NO' : current);
export const isRtl = () => !!LANGS.find((l) => l.code === current)?.rtl;

/** 'auto' = the device's language when the app has it (else Italian). */
export const getLangPref = (): string => { try { return localStorage.getItem('lang') || 'auto'; } catch { return 'auto'; } };
export function setLangPref(code: string) { try { localStorage.setItem('lang', code); } catch { /* ignore */ } location.reload(); }

export const hasPack = (code: string) => code === 'it' || `./lang/${code}.json` in PACKS;
/** The device's preferred language that the app has. */
export function deviceLang(): string {
  const list = (navigator.languages?.length ? navigator.languages : [navigator.language || 'it']).map((x) => x.toLowerCase());
  for (const l of list) {
    if (l.startsWith('zh')) { const c = /tw|hk|mo|hant/.test(l) ? 'zh-Hant' : 'zh-Hans'; if (hasPack(c)) return c; continue; }
    if (l.startsWith('es') && !/^es(-es)?$/.test(l) && hasPack('es-419')) return 'es-419';
    if (l.startsWith('pt-br') && hasPack('pt-BR')) return 'pt-BR';
    if (/^(no|nn|nb)/.test(l) && hasPack('nb')) return 'nb';
    if (l.startsWith('tl') && hasPack('fil')) return 'fil';
    const base = l.split('-')[0];
    const hit = LANGS.find((x) => x.code.toLowerCase() === l || x.code === base);
    if (hit && hasPack(hit.code)) return hit.code;
  }
  return 'it';
}

export async function initLang() {
  const pref = getLangPref();
  const code = pref === 'auto' ? deviceLang() : pref;
  current = 'it';
  if (code !== 'it' && hasPack(code)) {
    try {
      const [pack, keys] = await Promise.all([PACKS[`./lang/${code}.json`](), import('./lang-keys.json')]);
      const d: Record<string, string> = {};
      keys.default.forEach((k: string, i: number) => { const v = pack.default[i]; if (v) d[k] = v; });
      dict = d; current = code;
    } catch { dict = null; }
  }
  const el = document.documentElement;
  el.lang = current;
  el.dir = isRtl() ? 'rtl' : 'ltr';
}

/** Decimal separator of the app's language ("," in Italian, "." in English…), always with Latin digits. */
export function decSep(): string {
  try { return (1.5).toLocaleString(`${locale()}-u-nu-latn`).replace(/\d/g, '').charAt(0) || ','; } catch { return ','; }
}
/** "0.4" → "0,4" or "0.4" according to the language. */
export const dec = (s: string | number) => String(s).replace('.', decSep());
