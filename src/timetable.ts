// The weekly timetable of lessons (Settings → Orario delle lezioni). At lesson time the home page shows the lesson
// with "Appunti della lezione" (today's note in the subject's folder, opened or made) and "Registra".
import { useEffect, useState } from 'react';
import { db, newInkBlock, newNote, saveNote, type Note } from './db';
import { $t, locale } from './i18n';

export interface Lesson {
  id: string;
  /** 1 = Monday … 7 = Sunday. */
  day: number;
  start: string; // "HH:MM"
  end: string;
  subject: string;
  room?: string;
  /** Folder where the lesson's notes go. */
  folder?: string;
  /** Colour in the week view (otherwise one chosen from the subject). */
  color?: string;
}

const KEY = 'timetable';
export const getLessons = (): Lesson[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
export function setLessons(l: Lesson[]) {
  try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* ignore */ }
  dispatchEvent(new Event('timetable'));
}
export function useLessons() {
  const [l, set] = useState(getLessons);
  useEffect(() => { const f = () => set(getLessons()); addEventListener('timetable', f); return () => removeEventListener('timetable', f); }, []);
  return l;
}
export const DAYS = [$t("Lunedì"), $t("Martedì"), $t("Mercoledì"), $t("Giovedì"), $t("Venerdì"), $t("Sabato"), $t("Domenica")];
const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const dayOf = (d: Date) => ((d.getDay() + 6) % 7) + 1;

/** The lesson going on now, or the next one starting within `soon` minutes (with how many minutes to go). */
export function lessonNow(now = new Date(), soon = 15): { lesson: Lesson; startsIn: number } | null {
  const t = now.getHours() * 60 + now.getMinutes(), d = dayOf(now);
  const today = getLessons().filter((l) => l.day === d).sort((a, b) => mins(a.start) - mins(b.start));
  const cur = today.find((l) => mins(l.start) <= t && t < mins(l.end));
  if (cur) return { lesson: cur, startsIn: 0 };
  const next = today.find((l) => mins(l.start) > t && mins(l.start) - t <= soon);
  return next ? { lesson: next, startsIn: mins(next.start) - t } : null;
}

/** Today's note of this lesson: the one already made today (same title, same folder), or a new handwritten one. */
export async function lessonNote(l: Lesson, now = new Date()): Promise<Note> {
  const title = `${l.subject} — ${now.toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}`;
  const found = (await db.notes.toArray()).find((n) => !n.deletedAt && !n.purged && n.title === title && (n.folder ?? null) === (l.folder ?? null));
  if (found) return found;
  const n = { ...newNote(), title, blocks: [newInkBlock()] } as Note;
  if (l.folder) n.folder = l.folder;
  await saveNote(n);
  return n;
}
export const lessonLabel = (l: Lesson) => `${l.subject}${l.room ? ` · ${/^aula\b/i.test(l.room) ? l.room : $t("aula {0}", [l.room])}` : ''} · ${l.start}–${l.end}`;
