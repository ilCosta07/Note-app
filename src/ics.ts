// "Esporta nel calendario" (Impostazioni → Funzioni → Orario delle lezioni): the timetable (every week), the exam
// dates of the decks and the reminders with a day and time, in a .ics file that Google Calendar, Samsung Calendar
// and Outlook open. A plain text file: no permission, no account.
import { Capacitor } from '@capacitor/core';
import { scanNotes, type InkBlock } from './db';
import { $t } from './i18n';
import { markInfo } from './marks';
import type { Lesson } from './timetable';

const pad = (n: number) => String(n).padStart(2, '0');
/** Local time without a zone (the calendar shows it at that hour wherever the phone is). */
const local = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const dateOnly = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
/** Text escaped as the format wants (commas, semicolons, new lines) and folded at 74 characters. */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ' ' + rest.slice(74); }
  out.push(rest);
  return out.join('\r\n');
}
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export interface CalEvent { uid: string; title: string; start: Date; end?: Date; allDay?: boolean; weekly?: number; where?: string; text?: string; alarmMin?: number }

/** The first date, from `from` on, that falls on the lesson's weekday. */
function firstDay(l: Lesson, from: Date) {
  const d = new Date(from); d.setHours(0, 0, 0, 0);
  while (((d.getDay() + 6) % 7) + 1 !== l.day) d.setDate(d.getDate() + 1);
  return d;
}
export function lessonEvents(lessons: Lesson[], from = new Date(), alarmMin?: number): CalEvent[] {
  return lessons.map((l) => {
    const d = firstDay(l, from);
    const [sh, sm] = l.start.split(':').map(Number), [eh, em] = l.end.split(':').map(Number);
    const start = new Date(d); start.setHours(sh || 0, sm || 0);
    const end = new Date(d); end.setHours(eh || 0, em || 0);
    return { uid: `lesson-${l.id}`, title: l.subject, start, end, weekly: l.day, where: l.room ? $t("aula {0}", [l.room]) : undefined, alarmMin };
  });
}

export function toIcs(events: CalEvent[], now = new Date()): string {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Note//IT', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc($t("Note: lezioni ed esami"))}`];
  for (const e of events) {
    L.push('BEGIN:VEVENT', `UID:${e.uid}@note.ilcosta.it`, `DTSTAMP:${utc(now)}`);
    if (e.allDay) {
      const next = new Date(e.start); next.setDate(next.getDate() + 1);
      L.push(`DTSTART;VALUE=DATE:${dateOnly(e.start)}`, `DTEND;VALUE=DATE:${dateOnly(next)}`);
    } else {
      L.push(`DTSTART:${local(e.start)}`, `DTEND:${local(e.end ?? new Date(e.start.getTime() + 30 * 60_000))}`);
    }
    if (e.weekly) L.push(`RRULE:FREQ=WEEKLY;BYDAY=${DAYS[e.weekly - 1]}`);
    L.push(`SUMMARY:${esc(e.title)}`);
    if (e.where) L.push(`LOCATION:${esc(e.where)}`);
    if (e.text) L.push(`DESCRIPTION:${esc(e.text)}`);
    if (e.alarmMin != null) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${Math.max(0, Math.round(e.alarmMin))}M`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

/** Exams of the decks and reminders with a day and time still to come. */
export async function noteEvents(now = Date.now()): Promise<CalEvent[]> {
  const out: CalEvent[] = [];
  const { deckOf } = await import('./study');
  await scanNotes((n) => {
    if (n.deletedAt || n.purged || n.secure) return null;
    const title = n.title || $t("Senza titolo");
    const d = deckOf(n);
    if (d?.exam && d.exam >= now - 86_400_000) out.push({ uid: `exam-${n.id}`, title: $t("Esame: {0}", [title]), start: new Date(d.exam), allDay: true });
    for (const b of n.blocks) if (b.type === 'ink') for (const pg of (b as InkBlock).pages ?? []) for (const it of pg.items ?? []) {
      if (it.type === 'mark' && it.at && !it.done && it.at > now) out.push({ uid: `mark-${it.id}`, title: it.text?.trim() || markInfo(it.mark).label, start: new Date(it.at), text: title, alarmMin: 0 });
    }
    return null;
  });
  return out;
}

/** Make the file and hand it over (share sheet on Android, download elsewhere). How many events went in. */
export async function exportCalendar(o: { lessons: boolean; exams: boolean; alarmMin?: number }): Promise<number> {
  const { getLessons } = await import('./timetable');
  const ev = [...(o.lessons ? lessonEvents(getLessons(), new Date(), o.alarmMin) : []), ...(o.exams ? await noteEvents() : [])];
  if (!ev.length) return 0;
  const blob = new Blob([toIcs(ev)], { type: 'text/calendar' });
  const name = `${$t("Lezioni ed esami")}.ics`;
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res((r.result as string).split(',')[1]); r.readAsDataURL(blob); });
    const saved = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache });
    await Share.share({ title: name, url: saved.uri, dialogTitle: $t("Apri con il calendario") });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return ev.length;
}
