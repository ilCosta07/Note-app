import Dexie, { type Table } from 'dexie';

export type TextBlock = { id: string; type: 'text'; text: string };
export type CheckItem = { id: string; text: string; done: boolean };
export type ChecklistBlock = { id: string; type: 'checklist'; items: CheckItem[] };
export type Block = TextBlock | ChecklistBlock;

export type NoteColor = 'none' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink';

export interface Note {
  id: string;
  title: string;
  blocks: Block[];
  tags: string[];
  color: NoteColor;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  /** Soft delete: notes go to the trash first. Kept as a field so deletions can sync. */
  deletedAt: number | null;
  /** Deleted for good: kept only as a marker so the deletion reaches the other devices. */
  purged?: boolean;
  /** 1 = changed locally and not yet sent to the server (used by sync). */
  dirty: 0 | 1;
}

class NotesDB extends Dexie {
  notes!: Table<Note, string>;
  constructor() {
    super('note-app');
    this.version(1).stores({ notes: 'id, updatedAt, deletedAt, dirty, *tags' });
  }
}

export const db = new NotesDB();

export const uid = () => crypto.randomUUID();

export function newNote(): Note {
  const now = Date.now();
  return {
    id: uid(),
    title: '',
    blocks: [{ id: uid(), type: 'text', text: '' }],
    tags: [],
    color: 'none',
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    dirty: 1,
  };
}

export async function saveNote(note: Note) {
  await db.notes.put({ ...note, updatedAt: Date.now(), dirty: 1 });
  onLocalChange();
}

/** Delete for good, leaving a small marker so other devices delete it too. */
export async function purgeNotes(notes: Note[]) {
  const now = Date.now();
  await db.notes.bulkPut(notes.map((n) => ({ ...n, title: '', blocks: [], tags: [], purged: true, deletedAt: n.deletedAt ?? now, updatedAt: now, dirty: 1 as const })));
  onLocalChange();
}

let onLocalChange = () => {};
export const setLocalChangeHandler = (f: () => void) => { onLocalChange = f; };

export function noteText(n: Note): string {
  return n.blocks
    .map((b) => (b.type === 'text' ? b.text : b.items.map((i) => i.text).join('\n')))
    .join('\n');
}

export function matches(n: Note, q: string): boolean {
  if (!q) return true;
  const hay = (n.title + '\n' + noteText(n) + '\n' + n.tags.join(' ')).toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}
