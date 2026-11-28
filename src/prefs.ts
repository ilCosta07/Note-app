// Preferences that follow the account across devices (pen cases, default sheet, zoom presets).
// The values live in their own modules; this only tracks when they changed, for sync.
let onChange = () => {};
export const setPrefsChangeHandler = (f: () => void) => { onChange = f; };

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

export const prefsUpdatedAt = () => Number(get('prefsUpdatedAt') || 0);
export const prefsDirty = () => get('prefsDirty') === '1';
export function markPrefsChanged() {
  set('prefsUpdatedAt', String(Date.now()));
  set('prefsDirty', '1');
  onChange();
}
export function markPrefsSynced(updatedAt: number, stillDirty = false) {
  set('prefsUpdatedAt', String(updatedAt));
  set('prefsDirty', stillDirty ? '1' : '0');
}
