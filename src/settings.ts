// Per-device settings (theme and PIN are deliberately not synced).
export type Theme = 'system' | 'light' | 'dark';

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
