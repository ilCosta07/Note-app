import Dexie, { type Table } from 'dexie';
import { defaultLayers, type Layer, type Stroke } from './ink';
import { open, seal, type Sealed } from './secure';
import { getDefaultSheet, pageSize, toSpec, type PageFormat, type PaperSpec } from './paper';
import type { CardsBlock } from './study';

export type TextBlock = { id: string; type: 'text'; text: string; /** Formatted text (bold, colours, alignment…); `text` keeps the plain version for search and export. */ html?: string; font?: string; size?: number };
export type CheckItem = { id: string; text: string; done: boolean };
export type ChecklistBlock = { id: string; type: 'checklist'; items: CheckItem[] };
export interface InkPage {
  id: string; strokes: Stroke[];
  /** Only for the infinite page, in page units. */ height?: number;
  /** Page of an imported PDF shown under the writing (file id + page number from 1). */ bg?: { file: string; page: number };
  /** Own size in page units (pages of an imported PDF can differ). */ w?: number; h?: number;
  /** Extra writing space added to the right / bottom of the page, in page units. */ ext?: { r?: number; b?: number };
  /** Objects placed on the page: sticky notes, images, stickers. */ items?: PageItem[];
  /** Page drawn by the planner (year / month / week) instead of the note's paper. */ tpl?: import('./agenda').AgendaTpl;
  /** Searchable text: of the imported PDF page, and of the handwriting (recognised on Android). */ text?: string; hw?: string; hwSig?: string;
  /** A name given to the page (shown in the note's index). */ title?: string;
  /** Its own kind of sheet (blank, lines, squares…), when it differs from the note's (pages inserted later). */
  paper?: import('./paper').PaperSpec;
}
export interface PageItem {
  id: string;
  type: 'sticky' | 'image' | 'sticker' | 'link' | 'plane' | 'table' | 'mark';
  /** Reminder marks: what kind, and whether it was dealt with (the text is in `text`). */
  mark?: 'todo' | 'important' | 'question' | 'missing' | 'word';
  /** A word written in a hurry: what was read, the word probably meant, where it is, how it was found. */
  word?: { written: string; suggested: string; box: [number, number, number, number]; source: 'audio' | 'ia' };
  done?: boolean;
  /** Reminder marks: when to be reminded (ms), with a notification (Impostazioni → Funzioni → Promemoria e avvisi). */
  at?: number;
  /** Table on a handwritten page: rows of cells (the first row can be the header). */
  rows?: string[][];
  x: number; y: number; w: number; h: number; rot?: number;
  text?: string; color?: string;   // sticky notes
  /** Sticky notes used as plain writing on the page (the guide): font (see textfmt FONTS), size and weight in page units,
   *  text colour, phrases shown highlighted, and `plain` = no paper, no shadow, no padding. */
  font?: string; fs?: number; fw?: number; tc?: string; hl?: string[]; plain?: boolean;
  /** Text boxes (`plain`, 1.9.08): italic, alignment, colour behind the text (none = the page shows through). */
  ital?: boolean; al?: 'left' | 'center' | 'right'; fill?: string;
  file?: string;                   // images (file id)
  sticker?: string;                // built-in sticker name
  url?: string;                    // web / video links
  target?: LinkTarget;             // links to a note, page or part of a page
  /** How a link looks: whole address, button, short text, or a preview card (title, summary, picture). */
  linkStyle?: 'full' | 'button' | 'short' | 'card';
  desc?: string; thumb?: string;   // preview card: summary and small picture (data URL)
  plane?: import('./plane').PlaneSpec; // cartesian plane
}
export interface LinkTarget { note: string; page?: string; x?: number; y?: number }
export type LinkBlock = { id: string; type: 'link'; url?: string; target?: LinkTarget; label: string };
export interface StoredFile { hash: string; blob: Blob; type: string; size: number; uploaded: 0 | 1 }
export type InkBlock = {
  id: string; type: 'ink'; paper: PaperSpec; format: PageFormat; landscape?: boolean; pages: InkPage[];
  /** Size in mm for the 'custom' format. */ custom?: { w: number; h: number };
  layers?: Layer[]; activeLayer?: string;
  /** Audio recorded in the note; strokes written meanwhile point to it (Stroke.rec / Stroke.t). */
  audio?: import('./recorder').Recording[];
  /** Older notes: a single sheet. */ strokes?: Stroke[]; height?: number;
};

/** Brings older handwritten blocks to the current shape (pages + format). */
export function normInk(b: InkBlock): InkBlock {
  const layers = b.layers?.length ? b.layers : defaultLayers();
  const activeLayer = layers.some((l) => l.id === b.activeLayer) ? b.activeLayer : layers[0].id;
  if (b.pages?.length) return { ...b, paper: toSpec(b.paper), layers, activeLayer };
  return { id: b.id, type: 'ink', paper: toSpec(b.paper), format: 'infinite', layers, activeLayer, pages: [{ id: b.id + '-p1', strokes: b.strokes ?? [], height: b.height ?? 1100 }] };
}
/** Change page format, moving the writing between pages so nothing is lost. */
export function convertFormat(raw: InkBlock, format: PageFormat, landscape: boolean, custom?: { w: number; h: number }): InkBlock {
  const b = normInk(raw);
  const shift = (s: Stroke, dy: number): Stroke => ({ ...s, pts: s.pts.map((v, i) => (i % 3 === 1 ? Math.round((v + dy) * 10) / 10 : v)) });
  // Lay all pages out one under the other...
  const oldH = (p: InkPage) => (b.format === 'infinite' ? p.height ?? 1100 : pageSize(b.format, b.landscape, b.custom).h);
  let y = 0;
  const all: Stroke[] = [];
  for (const p of b.pages) { all.push(...p.strokes.map((s) => shift(s, y))); y += oldH(p); }
  if (format === 'infinite') return { ...b, format, landscape: false, pages: [{ id: b.pages[0].id, strokes: all, height: Math.max(1100, y) }] };
  // ...then cut them into pages of the new size.
  const h = pageSize(format, landscape, custom).h;
  // Enough pages for the writing (and never fewer than before).
  let maxY = 0;
  for (const s of all) for (let i = 1; i < s.pts.length; i += 3) maxY = Math.max(maxY, s.pts[i]);
  const count = Math.max(b.format === 'infinite' ? 1 : b.pages.length, Math.floor(maxY / h) + 1);
  const pages: InkPage[] = Array.from({ length: count }, (_, i) => ({ id: b.pages[i]?.id ?? uid(), strokes: [] }));
  for (const s of all) {
    const i = Math.min(count - 1, Math.max(0, Math.floor(s.pts[1] / h)));
    pages[i].strokes.push(shift(s, -i * h));
  }
  return { ...b, format, landscape, custom, pages };
}

export const inkStrokes = (b: InkBlock) => normInk(b).pages.flatMap((p) => p.strokes);
export type TableBlock = { id: string; type: 'table'; rows: string[][]; header?: boolean };
export type CodeBlock = { id: string; type: 'code'; lang: string; code: string };
/** Mind map: ideas linked to the one they come from (the first, without parent, is the centre). */
export type MindNode = { id: string; text: string; parent: string | null; color?: string };
export type MindBlock = { id: string; type: 'mind'; nodes: MindNode[] };
/** The map as an outline: each idea with how deep it is (for search, export, the assistant). */
export function mindLines(b: MindBlock): { depth: number; text: string }[] {
  const out: { depth: number; text: string }[] = [];
  const walk = (parent: string | null, depth: number) => { for (const n of b.nodes.filter((x) => x.parent === parent)) { out.push({ depth, text: n.text }); walk(n.id, depth + 1); } };
  walk(null, 0);
  return out;
}
export type WebBlock = { id: string; type: 'web'; url: string; title: string; file: string; savedAt: number };
/** `at`: typed blocks placed between the pages of a handwritten block or of a PDF (see between.ts). */
export type Block = (TextBlock | ChecklistBlock | InkBlock | LinkBlock | TableBlock | CodeBlock | WebBlock | CardsBlock | MindBlock) & { at?: import('./between').Between };

export type NoteColor = 'none' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink';

export interface Note {
  id: string;
  title: string;
  blocks: Block[];
  tags: string[];
  color: NoteColor;
  pinned: boolean;
  /** Favourite: starred, listed together under "Preferite" from every folder. */
  fav?: boolean;
  createdAt: number;
  updatedAt: number;
  /** Soft delete: notes go to the trash first. Kept as a field so deletions can sync. */
  deletedAt: number | null;
  /** Folder it belongs to (none = top level). */
  folder?: string;
  /** In the secure folder: hidden from the normal list and search. */
  secure?: boolean;
  /** Encrypted with the secure folder's secret (only for secure notes). */
  encrypt?: boolean;
  /** Encrypted title, blocks and tags; the plain fields are then empty. */
  enc?: Sealed;
  /** Deleted for good: kept only as a marker so the deletion reaches the other devices. */
  purged?: boolean;
  /** Imported from a file: its fingerprint and name (to notice the same file imported again). */
  src?: { hash: string; name: string };
  /** 1 = changed locally and not yet sent to the server (used by sync). */
  dirty: 0 | 1;
  /** Light copy made for the list (pages without their strokes): never stored as it is. */
  slim?: boolean;
}

class NotesDB extends Dexie {
  notes!: Table<Note, string>;
  files!: Table<StoredFile, string>;
  versions!: Table<{ id?: number; noteId: string; at: number; note: Note }, number>;
  /** Handwriting of the version history, stored once per page content and shared by the versions that have it. */
  vstrokes!: Table<{ key: string; noteId: string; strokes: Stroke[]; packed?: Packed }, string>;
  constructor() {
    super('note-app');
    this.version(1).stores({ notes: 'id, updatedAt, deletedAt, dirty, *tags' });
    this.version(2).stores({ notes: 'id, updatedAt, deletedAt, dirty, *tags', files: 'hash, uploaded' });
    this.version(3).stores({ notes: 'id, updatedAt, deletedAt, dirty, *tags', files: 'hash, uploaded', versions: '++id, noteId, at' });
    this.version(4).stores({ notes: 'id, updatedAt, deletedAt, dirty, *tags', files: 'hash, uploaded', versions: '++id, noteId, at', vstrokes: 'key, noteId' });
    // A damaged note (from an old backup, a sync error…) must never stop the app: missing fields get safe values when read.
    this.notes.hook('reading', (n) => {
      if (!n || typeof n !== 'object') return n;
      const t = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
      n.updatedAt = t(n.updatedAt, t(n.createdAt, 0));
      n.createdAt = t(n.createdAt, n.updatedAt);
      if (!Array.isArray(n.blocks)) n.blocks = [];
      if (!Array.isArray(n.tags)) n.tags = [];
      if (typeof n.title !== 'string') n.title = String(n.title ?? '');
      if (!n.color) n.color = 'none' as NoteColor;
      if (n.deletedAt === undefined) n.deletedAt = null;
      unpackNote(n);
      return n;
    });
  }
}

export const db = new NotesDB();

/**
 * How handwriting is stored: the points of all the strokes of a page in one block of numbers, the rest of each
 * stroke as text. Saving a note full of writing copied every point as a separate value and blocked the app for
 * seconds at every save (a note of 20 pages × 1,500 strokes: about 3 s on a tablet); one block is copied in one go.
 * Only the pages that changed are prepared again. Notes are read back exactly as before (older notes too).
 */
type Packed = { pts: Float64Array | Float32Array; lens: Uint32Array; meta: string };
const packedOf = new WeakMap<Stroke[], Packed>();
function packStrokes(strokes: Stroke[]): Packed | null {
  let p = packedOf.get(strokes);
  if (p) return p;
  let total = 0;
  for (const s of strokes) { if (!Array.isArray(s.pts)) return null; total += s.pts.length; }
  // 4-byte numbers (1.9.04): a note full of writing is written whole at every save, and the points are most of it
  // (8 full pages: ~10 MB, over 100 ms of the app standing still on a tablet); half the bytes, half the wait.
  // Points are kept to a thousandth of a unit (a page is 800 wide), far finer than any screen; older notes stay as they are.
  const pts = new Float32Array(total), lens = new Uint32Array(strokes.length);
  let o = 0;
  const meta = strokes.map((s, i) => {
    for (let k = 0; k < s.pts.length; k++) { const v = s.pts[k]; if (typeof v !== 'number') return null; pts[o + k] = v; }
    o += s.pts.length; lens[i] = s.pts.length;
    const { pts: _p, ...m } = s;
    return m;
  });
  if (meta.some((m) => m === null)) return null;
  p = { pts, lens, meta: JSON.stringify(meta) };
  packedOf.set(strokes, p);
  return p;
}
/** The packed form of a page's strokes (cached; null when they cannot be packed): also sent as is to the drawing worker. */
export const packedStrokes = (strokes: Stroke[]) => packStrokes(strokes);
/** The stored form of a note: pages with writing packed (the note in memory is not changed). */
function packNote(n: Note): Note {
  if (n.enc || !n.blocks.some((b) => b.type === 'ink')) return n;
  return { ...n, blocks: n.blocks.map((b) => {
    if (b.type !== 'ink') return b;
    const ib = b as InkBlock;
    if (!ib.pages?.some((p) => p.strokes.length > 8)) return b;
    return { ...ib, pages: ib.pages.map((p) => { const k = p.strokes.length > 8 ? packStrokes(p.strokes) : null; return k ? { ...p, strokes: [], packed: k } : p; }) } as Block;
  }) };
}
/** Pages read packed whose strokes have not been needed yet (the list and the previews never unpack them). */
const lazyPages = new WeakSet<object>();
function decode(k: Packed): Stroke[] {
  const meta = JSON.parse(k.meta) as Omit<Stroke, 'pts'>[];
  let o = 0;
  const f32 = k.pts instanceof Float32Array;
  const strokes = meta.map((m, i) => { const len = k.lens[i], a: number[] = new Array(len); for (let j = 0; j < len; j++) { const v = k.pts[o + j]; a[j] = f32 ? Math.round(v * 1000) / 1000 : v; } o += len; return { ...m, pts: a } as Stroke; });
  packedOf.set(strokes, k); // unchanged pages are not prepared again at the next save
  return strokes;
}
/** Back to the usual form when a note is read from the database: each page's strokes are rebuilt the first time
 *  they are used (the list reads every note but needs no strokes; a preview needs only the first page). */
function unpackNote(n: Note) {
  for (const b of n.blocks) {
    if (b.type !== 'ink') continue;
    for (const p of ((b as InkBlock).pages ?? []) as (InkPage & { packed?: Packed })[]) {
      const k = p.packed;
      if (!k) continue;
      delete p.packed;
      let val: Stroke[] | null = null;
      lazyPages.add(p);
      Object.defineProperty(p, 'strokes', {
        configurable: true, enumerable: true,
        get() { if (!val) { try { val = decode(k); } catch { val = []; } lazyPages.delete(p); } return val; },
        set(v: Stroke[]) { val = v; lazyPages.delete(p); },
      });
    }
  }
}

export const uid = () => crypto.randomUUID();

export type NoteKind = 'text' | 'ink' | 'checklist';

export function newInkBlock(paper?: PaperSpec, format?: PageFormat, landscape?: boolean, custom?: { w: number; h: number }): InkBlock {
  const d = getDefaultSheet();
  const f = format ?? d.format;
  return {
    id: uid(), type: 'ink', paper: paper ?? d.paper, format: f, landscape: landscape ?? (format ? false : d.landscape),
    custom: custom ?? (format ? undefined : d.custom), layers: defaultLayers(), activeLayer: 'base',
    pages: [{ id: uid(), strokes: [], ...(f === 'infinite' ? { height: 1100 } : {}) }],
  };
}

export function newNote(kind: NoteKind = 'text', paper?: PaperSpec, format?: PageFormat): Note {
  const now = Date.now();
  const first: Block =
    kind === 'ink' ? newInkBlock(paper, format)
    : kind === 'checklist' ? { id: uid(), type: 'checklist', items: [{ id: uid(), text: '', done: false }] }
    : { id: uid(), type: 'text', text: '' };
  return {
    id: uid(),
    title: '',
    blocks: [first],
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
  if (note.slim) {
    // A light copy from the list (pin, colour, folder, restore…): the change is kept, the pages come from the stored note.
    const { slim: _s, ...rest } = note;
    const full = await db.notes.get(note.id);
    note = full ? { ...rest, blocks: full.blocks, ...(full.enc ? { enc: full.enc } : {}) } : rest;
  }
  const stored = await sealNote({ ...note, updatedAt: Date.now(), dirty: 1 });
  if (!lookedAt.has(stored.id)) { lookedAt.add(stored.id); await keepBefore(stored).catch(() => {}); }
  if (!stored.enc) sealedHistory.delete(stored.id);
  else if (!sealedHistory.has(stored.id)) await sealHistory(stored.id).catch(() => {});
  await db.notes.put(packNote(stored));
  await keepVersion(stored);
  onLocalChange();
}

/** Version history (on this device): a copy at most every 10 minutes while editing, the last 30 per note.
 *  Writing a long note is the slow part of saving (a note of 80 pages copied whole takes hundreds of ms), so
 *  the copy is not read back nor rewritten at every save: a new window adds one copy at once, and the copy of
 *  the current window is brought up to date once the writing pauses (20 s).
 *  The handwriting of each page is kept once and shared by all the versions where that page did not change
 *  (before, every version held the whole note again: 30 copies of a note full of writing took hundreds of MB). */
const VERSION_EVERY = 10 * 60_000, VERSIONS_KEPT = 30, VERSION_PAUSE = 20_000;
const lastVer = new Map<string, { id: number; at: number }>();
const verLater = new Map<string, { timer: number; note: Note }>();
/** The strokes of a page (the list is replaced, never changed, when the page changes) → where they are stored. */
const storedStrokes = new WeakMap<Stroke[], string>();
/** Shared copies removed since: a page that comes back to those strokes (Annulla) is stored again, not pointed at nothing. */
const droppedStrokes = new Set<string>();
/** A version as stored: the pages' strokes replaced by a reference to the shared copy. */
async function packVersion(n: Note): Promise<Note> {
  if (n.enc || !n.blocks.some((b) => b.type === 'ink')) return n;
  const add: { key: string; noteId: string; strokes: Stroke[]; packed?: Packed }[] = [];
  const blocks = n.blocks.map((b) => {
    if (b.type !== 'ink') return b;
    const ib = b as InkBlock;
    const pack = (strokes: Stroke[]) => {
      let key = storedStrokes.get(strokes);
      // Shared only between versions of the same note (a copied note may hold the same list in memory).
      if (!key || droppedStrokes.has(key) || !key.startsWith(`${n.id}:`)) {
        key = `${n.id}:${uid()}`; storedStrokes.set(strokes, key);
        // Packed like the note itself (1.9.04): thousands of stroke objects took over 100 ms to store on a tablet.
        const k = strokes.length > 8 ? packStrokes(strokes) : null;
        add.push(k ? { key, noteId: n.id, strokes: [], packed: k } : { key, noteId: n.id, strokes });
      }
      return key;
    };
    return { ...ib, ...(ib.strokes ? { strokes: [], vstrokes: pack(ib.strokes) } : {}), pages: (ib.pages ?? []).map((p) => (p.strokes.length ? { ...p, strokes: [], vstrokes: pack(p.strokes) } : p)) } as Block;
  });
  if (add.length) await db.vstrokes.bulkPut(add);
  return { ...n, blocks };
}
/** A stored version with its handwriting put back (to restore it). Older versions, stored whole, come back as they are. */
export async function fullVersion(n: Note): Promise<Note> {
  const keys = new Set<string>();
  for (const b of n.blocks) if (b.type === 'ink') { const ib = b as InkBlock & { vstrokes?: string }; if (ib.vstrokes) keys.add(ib.vstrokes); for (const p of ib.pages ?? []) { const k = (p as InkPage & { vstrokes?: string }).vstrokes; if (k) keys.add(k); } }
  if (!keys.size) return n;
  const ks = [...keys], rows = await db.vstrokes.bulkGet(ks);
  const got = new Map(ks.map((k, i) => { const r = rows[i]; return [k, r?.packed ? decode(r.packed) : r?.strokes ?? []]; }));
  const blocks = n.blocks.map((b) => {
    if (b.type !== 'ink') return b;
    const { vstrokes: bk, ...ib } = b as InkBlock & { vstrokes?: string };
    return { ...ib, ...(bk ? { strokes: got.get(bk) ?? [] } : {}), pages: (ib.pages ?? []).map((p) => { const { vstrokes: k, ...rest } = p as InkPage & { vstrokes?: string }; return k ? { ...rest, strokes: got.get(k) ?? [] } : p; }) } as Block;
  });
  return { ...n, blocks };
}
/** The shared handwriting no version of this note points to any more is removed. */
async function dropUnusedStrokes(noteId: string) {
  const used = new Set<string>();
  await db.versions.where('noteId').equals(noteId).each((v) => {
    for (const b of v.note.blocks ?? []) if (b.type === 'ink') { const ib = b as InkBlock & { vstrokes?: string }; if (ib.vstrokes) used.add(ib.vstrokes); for (const p of ib.pages ?? []) { const k = (p as InkPage & { vstrokes?: string }).vstrokes; if (k) used.add(k); } }
  });
  const all = await db.vstrokes.where('noteId').equals(noteId).primaryKeys();
  const gone = all.filter((k) => !used.has(k));
  if (gone.length) { for (const k of gone) droppedStrokes.add(k as string); await db.vstrokes.bulkDelete(gone); }
}
const updateVersion = async (id: number, n: Note) => { await db.versions.update(id, { note: await packVersion(n) }); await dropUnusedStrokes(n.id); };
async function keepVersion(n: Note) {
  if (n.purged) return;
  const last = lastVer.get(n.id);
  if (last && n.updatedAt - last.at < VERSION_EVERY) {
    const w = verLater.get(n.id);
    if (w) clearTimeout(w.timer);
    const timer = window.setTimeout(() => { verLater.delete(n.id); void updateVersion(last.id, n).catch(() => {}); }, VERSION_PAUSE);
    verLater.set(n.id, { timer, note: n });
    return;
  }
  const w = verLater.get(n.id);
  if (w) { clearTimeout(w.timer); verLater.delete(n.id); }
  const id = await db.versions.add({ noteId: n.id, at: n.updatedAt, note: await packVersion(n) });
  lastVer.set(n.id, { id, at: n.updatedAt });
  const all = await db.versions.where('noteId').equals(n.id).primaryKeys();
  if (all.length > VERSIONS_KEPT) { await db.versions.bulkDelete(all.slice(0, all.length - VERSIONS_KEPT)); await dropUnusedStrokes(n.id); }
}
/** First change to a note since the app was opened. If the history does not hold it as it was (imported, back from a
 *  backup, changed on another device), it is kept before being written over: otherwise the first change could not be undone
 *  once the note was closed. */
const lookedAt = new Set<string>();
async function keepBefore(next: Note) {
  const last = await db.versions.where('noteId').equals(next.id).last();
  const prev = await db.notes.get(next.id);
  if (!prev || prev.purged || (next.enc && !prev.enc)) return; // never a readable copy of a note that is now encrypted
  if (last && prev.updatedAt - last.at < VERSION_EVERY * 1.5) return;
  if (!prev.enc && !prev.title && !hasInk(prev) && !noteText(prev).trim()) return;
  await db.versions.add({ noteId: prev.id, at: prev.updatedAt, note: await packVersion(prev) });
}
/** Before an old version is put back: the note as it is now is closed in the history, and the next save starts a new
 *  copy (within the same ten minutes the restored version took its place, and the current text was lost). */
export async function closeVersion(noteId: string) {
  const w = verLater.get(noteId), l = lastVer.get(noteId);
  if (w) { clearTimeout(w.timer); verLater.delete(noteId); if (l) await updateVersion(l.id, w.note); }
  lastVer.delete(noteId);
}
/** Notes whose history is already encrypted like them. */
const sealedHistory = new Set<string>();
/** A note that becomes encrypted takes its history with it (1.9.09: the earlier copies stayed readable on the device). */
async function sealHistory(noteId: string) {
  for (const v of await db.versions.where('noteId').equals(noteId).toArray()) {
    if (v.note.enc) continue;
    await db.versions.update(v.id!, { note: await sealNote({ ...(await fullVersion(v.note)), secure: true, encrypt: true }) });
  }
  await dropUnusedStrokes(noteId);
  sealedHistory.add(noteId);
}
/** The history goes away with a note deleted for good (1.9.09: before, its copies stayed on the device for ever). */
export async function forgetHistory(ids: string[]) {
  for (const id of ids) { const w = verLater.get(id); if (w) clearTimeout(w.timer); verLater.delete(id); lastVer.delete(id); sealedHistory.delete(id); lookedAt.delete(id); }
  await db.versions.where('noteId').anyOf(ids).delete();
  await db.vstrokes.where('noteId').anyOf(ids).delete();
}
/** The files (PDF, pictures, recordings) named anywhere in a value: they are known by their 64-digit fingerprint. */
function fileRefs(v: unknown, out: Set<string>) {
  if (typeof v === 'string') { if (v.length >= 64) for (const m of v.match(/\b[0-9a-f]{64}\b/g) ?? []) out.add(m); return; }
  if (!v || typeof v !== 'object') return;
  if (Array.isArray(v)) { if (typeof v[0] !== 'number') for (const x of v) fileRefs(x, out); return; }
  for (const k in v) if (k !== 'strokes' && k !== 'packed') fileRefs((v as Record<string, unknown>)[k], out);
}
/** The files only the deleted notes used are removed from the device. Nothing is touched when it cannot be sure: an
 *  encrypted note that cannot be read now, or a file still named by another note, a version, a cover or a template. */
async function dropFilesOf(refs: Set<string>) {
  if (!refs.size) return;
  const used = await usedFiles();
  if (used) await db.files.bulkDelete([...refs].filter((h) => !used.has(h)));
}
/** Every file named by a note (also in the trash), a version, a cover, a template or a recording in progress;
 *  null when an encrypted note cannot be read now, so nobody can say which files it uses. */
async function usedFiles(history: (noteId: string) => boolean = () => true): Promise<Set<string> | null> {
  const used = new Set<string>();
  for (let i = 0; i < localStorage.length; i++) fileRefs(localStorage.getItem(localStorage.key(i)!), used);
  const locked: Note[] = [];
  await db.notes.each((n) => { if (n.enc) locked.push(n); else fileRefs(slimNote(n), used); });
  await db.versions.each((v) => { if (!history(v.noteId)) return; if (v.note.enc) locked.push(v.note); else fileRefs(v.note, used); });
  try { for (const n of locked) fileRefs(await openNote(n), used); } catch { return null; }
  return used;
}
/** What is left on the device of notes deleted for good before 1.9.09: their history and the files no note uses
 *  any more. Only counted, unless `remove`. Null when it cannot be known for sure (see usedFiles). */
export async function leftovers(remove = false): Promise<{ files: number; bytes: number } | null> {
  const alive = new Set<string>();
  await db.notes.each((n) => { if (!n.purged) alive.add(n.id); });
  const old = [...new Set([...await db.versions.orderBy('noteId').uniqueKeys(), ...await db.vstrokes.orderBy('noteId').uniqueKeys()] as string[])].filter((id) => !alive.has(id));
  // A file named only by the history of a deleted note is left over too.
  const used = await usedFiles((id) => alive.has(id));
  if (!used) return null;
  const gone: string[] = []; let bytes = 0;
  await db.files.each((f) => { if (!used.has(f.hash)) { gone.push(f.hash); bytes += f.size; } });
  if (remove) { await forgetHistory(old); await db.files.bulkDelete(gone); }
  return { files: gone.length, bytes };
}
/** The versions waiting for a pause are written now (leaving the app, closing the window). */
export function flushVersions() {
  for (const [nid, w] of verLater) { clearTimeout(w.timer); const l = lastVer.get(nid); if (l) void updateVersion(l.id, w.note).catch(() => {}); }
  verLater.clear();
}

/** Stored form of a note: encrypted notes keep their content only in `enc`. */
export async function sealNote(n: Note): Promise<Note> {
  if (!(n.secure && n.encrypt)) { const { enc: _e, ...plain } = n; return plain; }
  const enc = await seal({ title: n.title, blocks: n.blocks, tags: n.tags });
  return { ...n, title: '', blocks: [], tags: [], enc };
}
/**
 * A note read from the database keeps every point of the handwriting as a separate number object (about 20 bytes
 * each): copied into a fresh list the same numbers take 8 bytes. Done once when a note is opened to be shown:
 * a note full of writing then takes about 40% less memory. Same values, nothing is saved.
 */
export function compactInk<T extends Note | null | undefined>(n: T): T {
  if (!n) return n;
  const pack = (a: number[]) => { const out: number[] = []; for (let i = 0; i < a.length; i++) out.push(a[i]); return out; };
  for (const b of n.blocks) {
    if (b.type !== 'ink') continue;
    const ib = b as InkBlock;
    for (const st of [...(ib.pages ?? []).map((p) => p.strokes), ib.strokes ?? []]) {
      for (const s of st) if (Array.isArray(s.pts)) s.pts = pack(s.pts);
    }
  }
  return n;
}

/** Readable form of a stored note (needs the secure folder unlocked if it is encrypted). */
export async function openNote(n: Note): Promise<Note> {
  if (!n.enc) return n;
  const c = await open<{ title: string; blocks: Block[]; tags: string[] }>(n.enc);
  const { enc: _e, ...rest } = n;
  return { ...rest, ...c };
}

/** Delete for good, leaving a small marker so other devices delete it too. */
export async function purgeNotes(notes: Note[]) {
  const now = Date.now(), ids = notes.map((n) => n.id), refs = new Set<string>();
  for (const n of await db.notes.bulkGet(ids)) { if (n) try { fileRefs(await openNote(n), refs); } catch { /* encrypted and locked: its files stay */ } }
  // Only an empty marker is kept (so other devices delete the note too): no title, content, tags or encrypted data.
  await db.notes.bulkPut(notes.map((n) => {
    const { enc: _e, secure: _s, encrypt: _c, slim: _l, src: _f, ...rest } = n;
    return { ...rest, title: '', blocks: [], tags: [], color: 'none' as const, pinned: false, purged: true, deletedAt: n.deletedAt ?? now, updatedAt: now, dirty: 1 as const };
  }));
  await forgetHistory(ids);
  await dropFilesOf(refs).catch(() => {});
  onLocalChange();
}

let onLocalChange = () => {};
export const setLocalChangeHandler = (f: () => void) => { onLocalChange = f; };

export function noteText(n: Note): string {
  return n.blocks
    .map((b) => (b.type === 'text' ? b.text : b.type === 'checklist' ? b.items.map((i) => i.text).join('\n') : b.type === 'link' ? b.label
      : b.type === 'table' ? b.rows.map((r) => r.join(' ')).join('\n') : b.type === 'code' ? b.code : b.type === 'mind' ? mindLines(b).map((l) => l.text).join('\n') : b.type === 'cards' ? b.cards.map((c) => c.front + ' ' + c.back).join('\n') : b.type === 'web' ? b.title + ' ' + b.url
      : b.type === 'ink' ? [((b as InkBlock).pages ?? []).map((p) => [p.text, p.hw, ...(p.items ?? []).map((i) => i.text ?? '')].filter(Boolean).join(' ')).join('\n'), ...((b as InkBlock).audio ?? []).map((r) => (r.transcript ?? []).map((x) => x.text).join(' '))].filter(Boolean).join('\n') : ''))
    .join('\n');
}

/** Debug 1.9.06: a note without a title is called by its first written line (tabs, recents), not all "Senza titolo". */
export function firstLine(n: Note): string {
  for (const b of n.blocks) {
    const t = b.type === 'text' ? b.text : b.type === 'checklist' ? b.items.map((i) => i.text).join('\n') : '';
    const l = t.split('\n').map((x) => x.trim()).find(Boolean);
    if (l) return l.length > 40 ? l.slice(0, 38).trimEnd() + '…' : l;
  }
  return '';
}

export const hasInk = (n: Note) => n.blocks.some((b) => b.type === 'ink' && inkStrokes(b).length > 0);

export function matches(n: Note, q: string): boolean {
  if (!q) return true;
  // Accents and capitals do not count: "citta" finds "Città".
  const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const hay = fold(n.title + '\n' + noteText(n) + '\n' + n.tags.join(' '));
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (words.every((w) => hay.includes(w))) return true;
  // 1.9.07: a typo is forgiven: a word of 5+ letters also finds words one letter away (two from 8 letters),
  // e.g. «fotosintsi» finds «fotosintesi».
  let list: string[] | null = null;
  return words.every((w) => {
    if (hay.includes(w)) return true;
    if (w.length < 5) return false;
    list ??= [...new Set(hay.split(/[^\p{L}\p{N}]+/u))];
    const max = w.length >= 8 ? 2 : 1;
    return list.some((h) => Math.abs(h.length - w.length) <= max && near(h, w, max));
  });
}
/** True when a and b are at most `max` edits apart (insert, delete, change a letter). */
function near(a: string, b: string, max: number): boolean {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** Goes through the stored notes one at a time (a cursor), so they are never all in memory together:
 *  with thousands of handwritten notes, reading them all at once can close the app on a phone. */
export async function scanNotes<T>(f: (n: Note) => T | null | undefined | false): Promise<T[]> {
  const out: T[] = [];
  await db.notes.each((n) => { const v = f(n); if (v !== null && v !== undefined && v !== false) out.push(v); });
  return out;
}

/** The list's light copy of a note: every page keeps its text, items and size, but not its strokes (the card's
 *  preview reads the whole note when it comes on screen). Saving it is safe: `saveNote` takes the pages back
 *  from the stored note. */
export function slimNote(n: Note): Note {
  let cut = false;
  const blocks = n.blocks.map((b) => {
    if (b.type !== 'ink') return b;
    const pages = (b as InkBlock).pages ?? [];
    // Pages still packed are cut without rebuilding their strokes.
    const has = (p: InkPage) => lazyPages.has(p) || !!p.strokes?.length;
    const cutPage = (p: InkPage) => { const o = {} as Record<string, unknown>; for (const key of Object.keys(p)) if (key !== 'strokes') o[key] = (p as unknown as Record<string, unknown>)[key]; return { ...o, strokes: [] } as unknown as InkPage; };
    if (!pages.some(has)) return b;
    cut = true;
    return { ...b, pages: pages.map((p) => (has(p) ? cutPage(p) : p)) } as InkBlock;
  });
  return cut ? { ...n, blocks, slim: true } : n;
}
