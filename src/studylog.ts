// Study statistics (Impostazioni → Funzioni → Statistiche di studio): a small diary kept on this device, one line
// per day, with the cards reviewed (and how many right), the minutes of study of the Timer and, per folder, the
// cards reviewed. The home page shows it as a box: days in a row, this week, subjects left behind.
import { useEffect, useState } from 'react';

export interface DayLog { cards: number; right: number; min: number; folders?: Record<string, number> }
const KEY = 'studyLog', ON = 'statsOn';

export const getStatsOn = () => { try { return localStorage.getItem(ON) !== '0'; } catch { return true; } };
export function setStatsOn(on: boolean) { try { localStorage.setItem(ON, on ? '1' : '0'); } catch { /* ignore */ } dispatchEvent(new Event('studylog')); }

export const dayKey = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE');
export function getLog(): Record<string, DayLog> { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
function put(log: Record<string, DayLog>) {
  // Two years are plenty: older days are dropped so the diary stays small.
  const keys = Object.keys(log).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 730))) delete log[k];
  try { localStorage.setItem(KEY, JSON.stringify(log)); } catch { /* ignore */ }
  dispatchEvent(new Event('studylog'));
}
const blank = (): DayLog => ({ cards: 0, right: 0, min: 0 });

/** One card answered (right = "Bene" or "Facile"), from a deck in `folder` (none = top level). */
export function logCard(right: boolean, folder?: string, now = Date.now()) {
  if (!getStatsOn()) return;
  const log = getLog(), k = dayKey(now), d = log[k] ?? blank();
  d.cards++; if (right) d.right++;
  const f = folder || '-';
  d.folders = { ...d.folders, [f]: (d.folders?.[f] ?? 0) + 1 };
  log[k] = d; put(log);
}
/** Minutes of study of the Timer (study steps only, not breaks). */
export function logMinutes(min: number, now = Date.now()) {
  if (!getStatsOn() || !(min > 0)) return;
  const log = getLog(), k = dayKey(now), d = log[k] ?? blank();
  d.min = Math.round((d.min + min) * 10) / 10;
  log[k] = d; put(log);
}

export interface Summary {
  /** Days in a row with some study, up to today (today counts once something is done; yesterday keeps the streak). */
  streak: number;
  week: { cards: number; right: number; min: number };
  /** Last 7 days, oldest first, for the small bars. */
  days: { key: string; cards: number; min: number }[];
  /** Cards reviewed in the last 14 days per folder. */
  folders: Record<string, number>;
}
const active = (d?: DayLog) => !!d && (d.cards > 0 || d.min > 0);
export function summary(log = getLog(), now = Date.now()): Summary {
  const day = (i: number) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); return dayKey(d.getTime()); };
  let streak = 0;
  for (let i = active(log[day(0)]) ? 0 : 1; i < 800 && active(log[day(i)]); i++) streak++;
  const days = Array.from({ length: 7 }, (_, i) => { const k = day(6 - i), d = log[k]; return { key: k, cards: d?.cards ?? 0, min: d?.min ?? 0 }; });
  const week = { cards: 0, right: 0, min: 0 };
  for (let i = 0; i < 7; i++) { const d = log[day(i)]; if (d) { week.cards += d.cards; week.right += d.right; week.min += d.min; } }
  week.min = Math.round(week.min);
  const folders: Record<string, number> = {};
  for (let i = 0; i < 14; i++) for (const [f, n] of Object.entries(log[day(i)]?.folders ?? {})) folders[f] = (folders[f] ?? 0) + n;
  return { streak, week, days, folders };
}
export function useStudyLog() {
  const [s, set] = useState(() => ({ on: getStatsOn(), log: getLog() }));
  useEffect(() => { const f = () => set({ on: getStatsOn(), log: getLog() }); addEventListener('studylog', f); addEventListener('storage', f); return () => { removeEventListener('studylog', f); removeEventListener('storage', f); }; }, []);
  return s;
}
