// Per-device settings (theme and PIN are deliberately not synced).
export type Theme = 'system' | 'light' | 'dark' | 'paper' | 'night' | 'green' | 'graphite' | 'lavender' | 'sand';
export const THEMES: { id: Theme; label: string; colors: [string, string, string] }[] = [
  { id: 'system', label: 'Automatico', colors: ['#f7f7f8', '#141518', '#1f6feb'] },
  { id: 'light', label: 'Chiaro', colors: ['#f7f7f8', '#ffffff', '#1f6feb'] },
  { id: 'dark', label: 'Scuro', colors: ['#141518', '#1d1f23', '#5b9bff'] },
  { id: 'paper', label: 'Carta', colors: ['#f3ecdd', '#fbf6ea', '#9a5b2e'] },
  { id: 'night', label: 'Notte blu', colors: ['#0f1730', '#17213f', '#f2c14e'] },
  { id: 'green', label: 'Verde', colors: ['#eef5ef', '#ffffff', '#2f8f5b'] },
  { id: 'graphite', label: 'Grafite', colors: ['#1b1b1b', '#262626', '#e0e0e0'] },
  { id: 'lavender', label: 'Lavanda', colors: ['#f3f0fa', '#ffffff', '#7b5cc7'] },
  { id: 'sand', label: 'Sabbia', colors: ['#2a241d', '#332c23', '#e0a85c'] },
];

const get = (k: string) => {
  try { return localStorage.getItem(k); } catch { return null; }
};
const set = (k: string, v: string | null) => {
  try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ }
};

export const getTheme = (): Theme => (get('theme') as Theme) || 'system';
export const setTheme = (t: Theme) => { set('theme', t); applyTheme(); };

export function applyTheme() {
  const t = getTheme();
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('note-app:' + s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hasPin = () => !!get('pinHash');
export const setPin = async (pin: string | null) => set('pinHash', pin ? await sha256(pin) : null);
export const checkPin = async (pin: string) => (await sha256(pin)) === get('pinHash');
