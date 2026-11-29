import type { NoteColor } from '../db';
import { $t } from '../i18n';
export const COLORS: { id: NoteColor; label: string }[] = [
  { id: 'none', label: $t("Nessuno") },
  { id: 'red', label: $t("Rosso") },
  { id: 'orange', label: $t("Arancione") },
  { id: 'yellow', label: $t("Giallo") },
  { id: 'green', label: $t("Verde") },
  { id: 'teal', label: $t("Turchese") },
  { id: 'blue', label: $t("Blu") },
  { id: 'purple', label: $t("Viola") },
  { id: 'pink', label: $t("Rosa") },
];
