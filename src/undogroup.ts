/** 1.9.08: changes made together on several pages (the lasso moving writing to another page) are undone together. */
let current: string | undefined;
export const undoGroupNow = () => current;
export function withUndoGroup(fn: () => void) {
  const prev = current;
  current = Math.random().toString(36).slice(2, 10);
  try { fn(); } finally { current = prev; }
}
