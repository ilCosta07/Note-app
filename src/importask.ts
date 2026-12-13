import type { Note } from './db';

/** Details asked right after a file is imported: where to put it and how to mark it. */
export interface ImportAsk { note: Note; fileName: string; folder?: string; tag?: string; /** Files still to come after this one (several imported together). */ rest?: number }
type Req = ImportAsk & { resolve: (n: Note, same?: boolean) => void };

let push: ((r: Req) => void) | null = null;
const queue: Req[] = [];

/** Shows the "Dettagli del file importato" sheet; always gives back the note (changed, or as it was if skipped). */
export const askImportDetails = (a: ImportAsk) => askImport(a).then((r) => r.note);
/** The same, and whether the choices (folder, tags, favourite) go to the other files imported with it too. */
export const askImport = (a: ImportAsk) => new Promise<{ note: Note; same: boolean }>((resolve) => {
  if (localStorage.getItem('importAsk') === '0') return resolve({ note: a.note, same: false });
  const r: Req = { ...a, resolve: (note, same) => resolve({ note, same: !!same }) };
  if (push) push(r); else queue.push(r);
});
export const hookImportAsk = (f: ((r: Req) => void) | null) => { push = f; if (f && queue.length) queue.splice(0).forEach(f); };
export type { Req as ImportReq };
