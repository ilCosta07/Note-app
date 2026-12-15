import { $t } from './i18n';
// Per-device settings (theme and PIN are deliberately not synced).

// ---- themes ----
// A theme is a few colours, one per group of elements; the rest (secondary text, borders,
// text on buttons) is worked out from them so every combination stays readable.
export interface ThemeColors {
  dark: boolean;
  /** Background of the screens. */ bg: string;
  /** Panels, cards, menus, bars. */ surface: string;
  /** Text. */ text: string;
  /** Buttons, selections, switches. */ accent: string;
  /** Icons of the buttons. */ icon: string;
  /** Lines between elements (optional: worked out when missing). */ border?: string;
}
// colour helpers
const rgb = (h: string) => { const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = (c: number[]) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const luminance = (h: string) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** Text colour that reads well on the given background. */
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// 1.9.07 (giro grafico): white text stays on the accent only while it reads well (≥ 3.8:1, so Salvia, Mare,
// Pesca keep it); on lighter accents (Ardesia, Menta, Tramonto, the dark themes' light accents) the text turns dark.
export const onColor = (h: string) => (1.05 / (luminance(h) + 0.05) >= 3 ? '#ffffff' : '#111111');
export const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

export type Theme = string;
export interface ThemeDef extends ThemeColors { id: Theme; label: string; group: 'neutri' | 'colori' }
const T = (id: string, label: string, group: ThemeDef['group'], dark: boolean, bg: string, surface: string, text: string, accent: string, icon = text): ThemeDef =>
  ({ id, label, group, dark, bg, surface, text, accent, icon });
// 1.9.02: the default look is "Salvia" (green-tinted grey with a sage accent).
const SALVIA_LIGHT = T('salvia', $t("Salvia"), 'neutri', false, '#e7eae8', '#f6f8f7', '#1b2320', '#2b8a76', '#2c3632');
const SALVIA_DARK = T('salviadark', $t("Salvia scuro"), 'neutri', true, '#191e1c', '#232a27', '#e2eae6', '#6fcfb7', '#c9d6d0');
const NEUTRAL_LIGHT = T('light', $t("Chiaro"), 'neutri', false, '#ececee', '#fafafa', '#1d1d1f', '#3a3a3c', '#3a3a3c');
const NEUTRAL_DARK = T('dark', $t("Scuro"), 'neutri', true, '#2f3033', '#3a3b3f', '#ededee', '#d4d4d6', '#d4d4d6');
/** A theme from its background and accent: panels and text are worked out from them. */
const D = (id: string, label: string, dark: boolean, bg: string, accent: string): ThemeDef =>
  T(id, label, 'colori', dark, bg, dark ? mix(bg, '#ffffff', 0.07) : mix(bg, '#ffffff', 0.65), dark ? mix(bg, '#ffffff', 0.88) : mix(bg, '#000000', 0.86), accent);
export const THEMES: ThemeDef[] = [
  { ...SALVIA_LIGHT, id: 'system', label: $t("Automatico") },
  SALVIA_LIGHT,
  SALVIA_DARK,
  NEUTRAL_LIGHT,
  NEUTRAL_DARK,
  T('white', $t("Bianco"), 'neutri', false, '#ffffff', '#f6f6f7', '#111111', '#111111', '#111111'),
  T('graphite', $t("Grafite"), 'neutri', true, '#1b1b1b', '#262626', '#ececec', '#e0e0e0'),
  T('black', $t("Nero"), 'neutri', true, '#000000', '#111111', '#f2f2f2', '#ffffff'),
  T('contrast', $t("Alto contrasto"), 'neutri', false, '#ffffff', '#ffffff', '#000000', '#0040c0', '#000000'),
  D('ardesia', $t("Ardesia"), false, '#e8e7e4', '#c4862a'),
  D('mare', $t("Mare"), false, '#e4ecee', '#0f8fa0'),
  D('pesca', $t("Pesca"), false, '#f1e8e3', '#d4573b'),
  D('mirtillo', $t("Mirtillo"), false, '#e8e8f1', '#4b52c4'),
  D('rosaantico', $t("Rosa antico"), false, '#efe7ea', '#b2486c'),
  D('ardesiadark', $t("Ardesia scuro"), true, '#252422', '#e6ac4f'),
  D('maredark', $t("Mare scuro"), true, '#0e1e24', '#5fd0dd'),
  D('mirtillodark', $t("Mirtillo scuro"), true, '#16172a', '#9aa2ff'),
  T('blue', $t("Blu"), 'colori', false, '#f7f7f8', '#ffffff', '#1c1d21', '#1f6feb', '#3d4250'),
  T('bluedark', $t("Blu scuro"), 'colori', true, '#141518', '#1d1f23', '#e8e9ec', '#5b9bff', '#b9c3d6'),
  T('paper', $t("Carta"), 'colori', false, '#f3ecdd', '#fbf6ea', '#3b2f23', '#9a5b2e'),
  T('green', $t("Verde"), 'colori', false, '#eef5ef', '#ffffff', '#1d2b22', '#2f8f5b'),
  T('mint', $t("Menta"), 'colori', false, '#e9f7f3', '#ffffff', '#14302a', '#139a7c'),
  T('lavender', $t("Lavanda"), 'colori', false, '#f3f0fa', '#ffffff', '#26203a', '#7b5cc7'),
  T('rose', $t("Rosa"), 'colori', false, '#fbf0f3', '#ffffff', '#3a1f28', '#c2416b'),
  T('sunset', $t("Tramonto"), 'colori', false, '#fdf1e7', '#ffffff', '#3a2416', '#e0662d'),
  T('night', $t("Notte blu"), 'colori', true, '#0f1730', '#17213f', '#e8ecf8', '#f2c14e'),
  T('ocean', $t("Oceano"), 'colori', true, '#0b2027', '#123039', '#e3f2f5', '#3cc6d6'),
  T('forest', $t("Bosco"), 'colori', true, '#121c16', '#1a271f', '#e4efe7', '#7ccf8e'),
  T('sand', $t("Sabbia"), 'colori', true, '#2a241d', '#332c23', '#f1e6d6', '#e0a85c'),
  T('wine', $t("Vinaccia"), 'colori', true, '#1f1216', '#2b1a20', '#f3e4e8', '#e57a9a'),
];
export const CUSTOM_DEFAULT: ThemeColors = { dark: false, bg: '#f4f4f5', surface: '#ffffff', text: '#1d1d1f', accent: '#f2c14e', icon: '#c62828' };

const get = (k: string) => {
  try { return localStorage.getItem(k); } catch { return null; }
};
const set = (k: string, v: string | null) => {
  try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ }
};

export const getTheme = (): Theme => {
  const t = get('theme') || 'system';
  return t === 'custom' || THEMES.some((x) => x.id === t) ? t : 'system';
};
export const setTheme = (t: Theme) => { set('theme', t); applyTheme(); };
export const getCustomTheme = (): ThemeColors => { try { return { ...CUSTOM_DEFAULT, ...JSON.parse(get('customTheme') || '{}') }; } catch { return CUSTOM_DEFAULT; } };
export const setCustomTheme = (c: ThemeColors) => { set('customTheme', JSON.stringify(c)); applyTheme(); };

/** The colours of a theme (the automatic one follows the system's light / dark setting). */
export function themeColors(t: Theme = getTheme()): ThemeColors {
  if (t === 'custom') return getCustomTheme();
  if (t === 'system') return matchMedia('(prefers-color-scheme: dark)').matches ? SALVIA_DARK : SALVIA_LIGHT;
  return THEMES.find((x) => x.id === t) ?? SALVIA_LIGHT;
}

/** 1.9.07 (giro grafico): grey for secondary text, as soft as it can be while still ≥ 4.6:1 on page, panels and the side bar. */
function muted(c: ThemeColors): string {
  const side = c.dark ? mix(c.bg, '#000000', 0.2) : mix(c.bg, '#000000', 0.04);
  for (let t = 0.42; t > 0; t -= 0.02) {
    const m = mix(c.text, c.bg, t);
    if ([c.bg, c.surface, side].every((b) => contrast(m, b) >= 4.6)) return m;
  }
  return c.text;
}

/** 1.9.07: the accent used as text (tags, chosen tiles, text buttons): darkened or lightened towards the text colour
 *  just enough to read at 4.6:1 on panels and on the soft accent (before: 3:1, Mare's tags were 3.6:1). */
function accentInk(c: ThemeColors): string {
  const soft = mix(c.bg, c.accent, c.dark ? 0.22 : 0.2);
  for (let t = 0; t <= 1; t += 0.05) {
    const m = mix(c.accent, c.text, t);
    if ([c.surface, c.bg, soft].every((b) => contrast(m, b) >= 4.6)) return m;
  }
  return c.text;
}

/** 1.9.07: a mid accent that keeps white text (Salvia, Mare, Pesca, Verde…) is darkened just enough for 4.5:1,
 *  so «Ripassa», «Segui» and the other filled buttons read well and still look the same colour. */
function readableAccent(a: string): string {
  if (contrast(a, '#ffffff') >= 4.5 || contrast(a, '#ffffff') < 3) return a;
  for (let t = 0.02; t <= 0.4; t += 0.02) { const m = mix(a, '#000000', t); if (contrast(m, '#ffffff') >= 4.5) return m; }
  return a;
}

export function applyTheme() {
  const c0 = themeColors();
  const c = { ...c0, accent: readableAccent(c0.accent) };
  const el = document.documentElement;
  // Light / dark decides the note colours, paper lines and code colours (in the style sheet).
  el.setAttribute('data-theme', c.dark ? 'dark' : 'light');
  el.toggleAttribute('data-dark', c.dark);
  const v: Record<string, string> = {
    '--bg': c.bg, '--surface': c.surface, '--text': c.text,
    '--muted': muted(c),
    '--border': c.border ?? mix(c.text, c.bg, c.dark ? 0.84 : 0.88),
    '--accent': c.accent, '--accent-text': onColor(c.accent), '--icon': c.icon,
    // 1.9.07: red that reads on dark themes too (#c62828 was 2:1 on dark grey).
    '--danger': c.dark ? '#ff8a80' : '#c62828',
    // Accent used as text colour (links, text buttons): darkened / lightened if it would be hard to read.
    '--accent-ink': accentInk(c),
    // 1.9.02: soft accent for selected items, side panel, paper and shadows.
    '--accent-soft': mix(c.bg, c.accent, c.dark ? 0.22 : 0.2),
    '--side': c.dark ? mix(c.bg, '#000000', 0.2) : mix(c.bg, '#000000', 0.04),
    '--surface-2': c.dark ? mix(c.bg, '#ffffff', 0.13) : mix(c.bg, '#000000', 0.07),
    '--paper': c.dark ? mix(c.bg, '#ffffff', 0.04) : mix(c.bg, '#ffffff', 0.8),
    '--shadow': c.dark ? 'rgb(0 0 0 / 0.35)' : `color-mix(in srgb, ${c.text} 14%, transparent)`,
  };
  for (const [k, x] of Object.entries(v)) el.style.setProperty(k, x);
  el.style.colorScheme = c.dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c.bg);
}
if (typeof window !== 'undefined') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => getTheme() === 'system' && applyTheme());

// ---- blue-light filter ----
export interface BlueLight { level: number; evening: boolean }
export const BLUE_LEVELS = [$t("Spento"), $t("Leggero"), $t("Medio"), $t("Forte"), $t("Molto forte")];
export const getBlueLight = (): BlueLight => { try { return { level: 0, evening: false, ...JSON.parse(get('blueLight') || '{}') }; } catch { return { level: 0, evening: false }; } };
export const setBlueLight = (b: BlueLight) => { set('blueLight', JSON.stringify(b)); applyBlueLight(); };
let blueTimer = 0;
/** A warm, see-through layer over the whole app (it never changes the notes themselves). */
export function applyBlueLight() {
  const b = getBlueLight();
  const h = new Date().getHours();
  const on = b.level > 0 && (!b.evening || h >= 20 || h < 7);
  let el = document.getElementById('bluelight');
  if (!el) { el = document.createElement('div'); el.id = 'bluelight'; document.body.appendChild(el); }
  el.style.opacity = on ? String([0, 0.1, 0.18, 0.26, 0.34][b.level] ?? 0) : '0';
  clearInterval(blueTimer);
  if (b.level > 0 && b.evening) blueTimer = window.setInterval(applyBlueLight, 60000);
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('note-app:' + s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hasPin = () => !!get('pinHash');
export const setPin = async (pin: string | null) => set('pinHash', pin ? await sha256(pin) : null);
export const checkPin = async (pin: string) => (await sha256(pin)) === get('pinHash');
