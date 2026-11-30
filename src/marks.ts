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
