import type { Note } from './db';

/** Details asked right after a file is imported: where to put it and how to mark it. */
export interface ImportAsk { note: Note; fileName: string; folder?: string; tag?: string }
type Req = ImportAsk & { resolve: (n: Note) => void };

let push: ((r: Req) => void) | null = null;
const queue: Req[] = [];

/** Shows the "Dettagli del file importato" sheet; always gives back the note (changed, or as it was if skipped). */
export const askImportDetails = (a: ImportAsk) => new Promise<Note>((resolve) => {
  if (localStorage.getItem('importAsk') === '0') return resolve(a.note);
  const r = { ...a, resolve };
  if (push) push(r); else queue.push(r);
});
export const hookImportAsk = (f: ((r: Req) => void) | null) => { push = f; if (f && queue.length) queue.splice(0).forEach(f); };
export type { Req as ImportReq };
