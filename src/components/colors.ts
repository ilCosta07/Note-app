import type { NoteColor } from '../db';
export const COLORS: { id: NoteColor; label: string }[] = [
  { id: 'none', label: 'Nessuno' },
  { id: 'red', label: 'Rosso' },
  { id: 'orange', label: 'Arancione' },
  { id: 'yellow', label: 'Giallo' },
  { id: 'green', label: 'Verde' },
  { id: 'teal', label: 'Turchese' },
  { id: 'blue', label: 'Blu' },
  { id: 'purple', label: 'Viola' },
  { id: 'pink', label: 'Rosa' },
];
