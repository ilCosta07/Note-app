// Android home screen widgets: the app tells them what to show (recent notes, open reminders, cards to study
// today) whenever notes change. The widgets themselves are in android/.../NoteWidget.java and ListWidgets.java.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { scanNotes, type InkBlock, type Note } from './db';
import { $t } from './i18n';

const ShareIn = registerPlugin<{ setWidgets(o: { data: string }): Promise<void> }>('ShareIn');
let timer = 0;

export function scheduleWidgets() {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void pushWidgets(), 3000);
}

export async function pushWidgets() {
  // Only what the widgets show is kept from each note (read one at a time, not all the strokes at once).
  const all = await scanNotes((n) => !n.deletedAt && !n.purged && !n.secure && { id: n.id, title: n.title, updatedAt: n.updatedAt, marks: n.blocks.flatMap((b) => (b.type === 'ink' ? ((b as InkBlock).pages ?? []).flatMap((p) => (p.items ?? []).filter((it) => it.type === 'mark' && it.mark === 'todo' && !it.done).map((it) => it.text)) : [])), cards: n.blocks.filter((b) => b.type === 'cards') });
  const recent = [...all].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5).map((n) => ({ id: n.id, t: n.title || $t("Senza titolo") }));
  // Open reminders ("da fare" marks on the pages), newest notes first.
  const todo: { id: string; t: string }[] = [];
  for (const n of [...all].sort((a, b) => b.updatedAt - a.updatedAt)) {
    for (const m of n.marks) todo.push({ id: n.id, t: `☐ ${m || $t("Da fare")} · ${n.title || $t("Senza titolo")}` });
    if (todo.length >= 5) break;
  }
  // Cards due today, from every deck.
  let due = 0;
  try {
    const { deckOf, dueList } = await import('./study');
    for (const n of all) { const d = deckOf({ blocks: n.cards } as Note); if (d) due += dueList(d).length; }
  } catch { /* no decks */ }
  const data = {
    recentTitle: $t("Note recenti"), recentEmpty: $t("Ancora nessuna nota"), recent,
    todoTitle: $t("Da fare"), todoEmpty: $t("Niente da fare"), todo: todo.slice(0, 5),
    study: due ? $t("🎓 Da studiare oggi: {0} carte", [due]) : '',
  };
  await ShareIn.setWidgets({ data: JSON.stringify(data) }).catch(() => {});
}
