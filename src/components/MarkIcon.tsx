import { CircleAlert, CircleHelp, ListTodo, Star } from 'lucide-react';
import { MARK_KINDS } from '../marks';

/** The icon of a kind of reminder (always a line icon, never an emoji). */
export function MarkIcon({ kind, size = 16, color, strokeWidth }: { kind?: string; size?: number; color?: string; strokeWidth?: number }) {
  const P = { size, color, strokeWidth };
  return kind === 'important' ? <Star {...P} /> : kind === 'question' ? <CircleHelp {...P} /> : kind === 'missing' ? <CircleAlert {...P} /> : <ListTodo {...P} />;
}
export const KIND_IDS = MARK_KINDS.map((k) => k.id);
