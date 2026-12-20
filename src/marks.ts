// Reminder marks on handwritten pages: small icons with a short note ("manca slide 13"), to come back to later.
// They are page items of type 'mark'; the note's list and the home page show which ones are still open.
import { $t } from './i18n';
import type { Note, PageItem } from './db';

export type MarkKind = 'todo' | 'important' | 'question' | 'missing' | 'word';
export const MARK_KINDS: { id: MarkKind; label: string; color: string }[] = [
  { id: 'todo', label: $t("Da completare"), color: '#f57c00' },
  { id: 'important', label: $t("Importante"), color: '#e53935' },
  { id: 'question', label: $t("Domanda"), color: '#1e88e5' },
  { id: 'missing', label: $t("Manca qualcosa"), color: '#8e24aa' },
];
/** Marks the app adds by itself: a word to check (not offered when making a mark). */
export const WORD_MARK = { id: 'word' as MarkKind, label: $t("Parola da controllare"), color: '#00897b' };
export const markInfo = (k?: string) => (k === 'word' ? WORD_MARK : MARK_KINDS.find((m) => m.id === k) ?? MARK_KINDS[0]);
/** Size of a mark on the page (page units): it is drawn the same size on screen at every zoom. */
export const MARK_SIZE = 28;

export interface MarkRef { pageId: string; page: number; item: PageItem }
/** All marks of a note, in page order. */
export function noteMarks(n: Note): MarkRef[] {
  const out: MarkRef[] = [];
  for (const b of n.blocks) {
    if (b.type !== 'ink') continue;
    b.pages.forEach((p, i) => (p.items ?? []).forEach((it) => { if (it.type === 'mark') out.push({ pageId: p.id, page: i, item: it }); }));
  }
  return out;
}
export const openMarks = (n: Note) => noteMarks(n).filter((m) => !m.item.done).length;

/** When a reminder is due, in words: "Oggi 20:00", "Domani 09:00", "Lun 18 dic 09:00". */
export function whenLabel(at: number, now = Date.now()): string {
  const d = new Date(at), t = new Date(now);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(t)) / 86_400_000);
  const hm = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return `${$t("Oggi")} ${hm}`;
  if (diff === 1) return `${$t("Domani")} ${hm}`;
  if (diff === -1) return `${$t("Ieri")} ${hm}`;
  return `${d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })} ${hm}`;
}
export const isLate = (m: PageItem, now = Date.now()) => !m.done && !!m.at && m.at < now;
/** Ready-made times for a reminder: in one hour, tonight, tomorrow morning, next Monday. */
export function quickTimes(now = Date.now()): { label: string; at: number }[] {
  const at = (days: number, h: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const out = [{ label: $t("Tra un’ora"), at: Math.ceil((now + 3_600_000) / 300_000) * 300_000 }];
  if (at(0, 20) > now + 600_000) out.push({ label: $t("Stasera alle 20"), at: at(0, 20) });
  out.push({ label: $t("Domani alle 9"), at: at(1, 9) });
  const mon = (8 - new Date(now).getDay()) % 7 || 7;
  out.push({ label: $t("Lunedì alle 9"), at: at(mon, 9) });
  return out;
}
