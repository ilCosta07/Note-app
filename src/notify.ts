// Reminders and notices (Impostazioni → Funzioni → Promemoria e avvisi), all made on the device, no internet:
// - a reminder mark on a page with a day and time ("manca la slide 13", tomorrow 17:00);
// - the cards to review, once a day at the chosen hour;
// - an exam getting close (a week and a day before the date set in a deck);
// - the next lesson of the timetable, a few minutes before it starts.
// Android: real notifications, also with the app closed (@capacitor/local-notifications). Windows and the browser:
// system notifications while the app is open, even in the background or minimised.
// Touching a notification opens the note (and the page) it is about.
import { Capacitor } from '@capacitor/core';
import { scanNotes, type InkBlock } from './db';
import { $t } from './i18n';
import { markInfo } from './marks';

export interface NotifyPrefs { on: boolean; marks: boolean; review: boolean; reviewHour: number; exam: boolean; lessons: boolean; lessonMin: number }
const DEF: NotifyPrefs = { on: false, marks: true, review: true, reviewHour: 18, exam: true, lessons: true, lessonMin: 10 };
export const getNotifyPrefs = (): NotifyPrefs => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('notifyPrefs') || '{}') }; } catch { return DEF; } };
export function setNotifyPrefs(p: Partial<NotifyPrefs>) {
  try { localStorage.setItem('notifyPrefs', JSON.stringify({ ...getNotifyPrefs(), ...p })); } catch { /* ignore */ }
  scheduleNotify(0);
}

export interface Notice { id: number; at: number; title: string; body: string; note?: string; page?: string }
const DAY = 86_400_000, BASE = 70000, SPAN = 9999, MAX = 64;
const android = () => Capacitor.getPlatform() === 'android';
const at = (day: number, hour: number, min = 0) => { const d = new Date(day); d.setHours(hour, min, 0, 0); return d.getTime(); };
const midnight = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Stable number for a notice (the same reminder keeps its id when the plan is made again). */
const idOf = (key: string) => { let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0; return BASE + (Math.abs(h) % SPAN); };

/** Everything to announce in the next 7 days, soonest first. */
export async function planNotices(now = Date.now(), p = getNotifyPrefs()): Promise<Notice[]> {
  if (!p.on) return [];
  const until = now + 7 * DAY;
  const out: Notice[] = [];
  const { deckOf, dueList, isNew } = await import('./study');
  const decks: { id: string; title: string; exam?: number; due: number; byDay: number[] }[] = [];
  await scanNotes((n) => {
    if (n.deletedAt || n.purged || n.secure) return null;
    const title = n.title || $t("Senza titolo");
    if (p.marks) for (const b of n.blocks) if (b.type === 'ink') for (const pg of (b as InkBlock).pages ?? []) for (const it of pg.items ?? []) {
      if (it.type !== 'mark' || it.done || !it.at || it.at <= now || it.at > until) continue;
      out.push({ id: idOf('m' + it.id), at: it.at, title: it.text?.trim() || markInfo(it.mark).label, body: title, note: n.id, page: pg.id });
    }
    const d = deckOf(n);
    if (d) {
      const live = d.cards.filter((c) => !c.off);
      // Cards already studied coming back on each of the next days (new cards only count today).
      const byDay = Array.from({ length: 7 }, (_, i) => live.filter((c) => !isNew(c) && c.sched!.due < midnight(now) + (i + 1) * DAY && (i === 0 || c.sched!.due >= midnight(now) + i * DAY)).length);
      decks.push({ id: n.id, title, exam: d.exam, due: dueList(d, now).length, byDay });
    }
    return null;
  });
  if (p.review) for (let i = 0; i < 7; i++) {
    const t = at(midnight(now) + i * DAY + DAY / 2, p.reviewHour);
    if (t <= now) continue;
    const n = decks.reduce((a, d) => a + (i === 0 ? d.due : d.byDay[i]), 0);
    if (!n) continue;
    const top = decks.filter((d) => (i === 0 ? d.due : d.byDay[i])).sort((a, b) => (i === 0 ? b.due - a.due : b.byDay[i] - a.byDay[i]))[0];
    out.push({ id: idOf('r' + i), at: t, title: n === 1 ? $t("Da ripassare oggi: una carta") : $t("Da ripassare oggi: {0} {0|carta|carte}", [n]), body: $t("Bastano pochi minuti. Inizia da «{0}».", [top.title]), note: top.id });
  }
  if (p.exam) for (const d of decks) if (d.exam) for (const before of [7, 1]) {
    const t = at(d.exam - before * DAY + DAY / 2, p.reviewHour);
    if (t <= now || t > until) continue;
    out.push({ id: idOf('e' + d.id + before), at: t, title: before === 1 ? $t("Domani l’esame: {0}", [d.title]) : $t("Tra una settimana l’esame: {0}", [d.title]), body: before === 1 ? $t("Ripasso generale: apri il mazzo e rivedi tutto una volta.") : $t("Apri il piano verso l’esame per vedere cosa fare ogni giorno."), note: d.id });
  }
  if (p.lessons) {
    const { getLessons } = await import('./timetable');
    for (const l of getLessons()) for (let i = 0; i < 8; i++) {
      const day = midnight(now) + i * DAY + DAY / 2;
      if (((new Date(day).getDay() + 6) % 7) + 1 !== l.day) continue;
      const [h, m] = l.start.split(':').map(Number);
      const t = at(day, h || 0, m || 0) - p.lessonMin * 60_000;
      if (t <= now || t > until) continue;
      out.push({ id: idOf('l' + l.id + i), at: t, title: $t("Tra {0} {0|minuto|minuti}: {1}", [p.lessonMin, l.subject]), body: l.room ? $t("Aula {0} · {1}–{2}", [l.room, l.start, l.end]) : `${l.start}–${l.end}` });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX);
}

// ---- delivery ----
let timers: number[] = [];
async function deliver(list: Notice[]) {
  if (android()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] as { id: number }[] }));
    const ours = pending.notifications.filter((n) => n.id >= BASE && n.id <= BASE + SPAN);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) }).catch(() => {});
    if (!list.length) return;
    await LocalNotifications.schedule({ notifications: list.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: new Date(n.at), allowWhileIdle: true }, channelId: 'promemoria', smallIcon: 'ic_stat_note', extra: { note: n.note, page: n.page } })) }).catch(() => {});
    return;
  }
  // Windows and the browser: timers while the app is open (the plan is made again every hour).
  for (const t of timers) clearTimeout(t);
  timers = [];
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  for (const n of list) {
    const wait = n.at - Date.now();
    if (wait > 2 * 3_600_000) break;
    timers.push(window.setTimeout(() => {
      try {
        const x = new Notification(n.title, { body: n.body, tag: String(n.id) });
        x.onclick = () => { window.focus(); if (n.note) open(n.note, n.page); x.close(); };
      } catch { /* not allowed */ }
    }, Math.max(0, wait)));
  }
}
const open = (note: string, page?: string) => dispatchEvent(new CustomEvent('open-link', { detail: { note, ...(page ? { page } : {}) } }));

let timer = 0;
/** Make the plan again shortly (after changes to notes, timetable or settings). */
export function scheduleNotify(delay = 3000) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void planNotices().then(deliver).catch(() => {}), delay);
}

/** Ask for the permission to show notifications (when the user turns them on). True when granted. */
export async function askNotifyPermission(): Promise<boolean> {
  if (android()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const r = await LocalNotifications.requestPermissions().catch(() => ({ display: 'denied' }));
    if (r.display !== 'granted') return false;
    await LocalNotifications.createChannel({ id: 'promemoria', name: $t("Promemoria e avvisi"), description: $t("Promemoria delle note, ripasso, esami e lezioni"), importance: 4, visibility: 1 }).catch(() => {});
    return true;
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission().catch(() => 'denied')) === 'granted';
}
/** Android 12+: exact alarms can be turned off for the app (the notice may then come a few minutes late). */
export async function exactAlarmsOff(): Promise<boolean> {
  if (!android()) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const r = await LocalNotifications.checkExactNotificationSetting().catch(() => ({ exact_alarm: 'granted' }));
  return r.exact_alarm !== 'granted';
}
export async function openExactAlarmSetting() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.changeExactNotificationSetting().catch(() => {});
}

let started = false;
/** Once, at start: plan, listen for taps, follow the timetable and plan again every hour. */
export function startNotify() {
  if (started) return;
  started = true;
  scheduleNotify(6000);
  addEventListener('timetable', () => scheduleNotify());
  setInterval(() => scheduleNotify(0), 3_600_000);
  if (android()) void import('@capacitor/local-notifications').then(({ LocalNotifications }) => {
    void LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
      const x = e.notification.extra as { note?: string; page?: string } | undefined;
      if (x?.note) setTimeout(() => open(x.note!, x.page), 300);
    });
  });
}
