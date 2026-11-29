// Public client settings. The publishable key is meant to ship inside the app:
// access to data is restricted by the row-level security rules in supabase/schema.sql.
const APP_URL = 'https://xnqhjaldsutctjcemoiz.supabase.co';
const APP_KEY = 'sb_publishable_1nYAPQhJeSICdtmt3D0_nQ_8gEOZKzW';

/**
 * Someone can use their own free Supabase project instead (Settings → Account → Server): their notes then
 * live only there. Stored on this device only (it is chosen before signing in).
 */
export interface Server { url: string; key: string }
export function getCustomServer(): Server | null {
  try { const s = JSON.parse(localStorage.getItem('customServer') || 'null'); return s && s.url && s.key ? s : null; } catch { return null; }
}
export function setCustomServer(s: Server | null) {
  try { if (s) localStorage.setItem('customServer', JSON.stringify(s)); else localStorage.removeItem('customServer'); } catch { /* ignore */ }
}
const custom = getCustomServer();
export const SUPABASE_URL = custom?.url ?? APP_URL;
export const SUPABASE_KEY = custom?.key ?? APP_KEY;
export const usingCustomServer = !!custom;
