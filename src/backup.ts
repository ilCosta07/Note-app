// Automatic backups on the device: a file with all notes (not the secure folder) every day or week.
import { Capacitor } from '@capacitor/core';
import { db } from './db';
import { getOrgs, setOrgs, type Folder, type TagMeta } from './orgs';
import type { Note, StoredFile } from './db';
import { $t } from './i18n';

export interface BackupPrefs { on: boolean; every: 'day' | 'week'; keep: number; last: number; where?: string }
const DEF: BackupPrefs = { on: false, every: 'day', keep: 7, last: 0 };
export const getBackupPrefs = (): BackupPrefs => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('autoBackup') || '{}') }; } catch { return DEF; } };
export const setBackupPrefs = (p: BackupPrefs) => { try { localStorage.setItem('autoBackup', JSON.stringify(p)); } catch { /* ignore */ } };

/**
 * The backup text, a piece at a time: a first line with the folders and tags, then one note per line. The whole
 * text is never held at once (with thousands of handwritten notes it was hundreds of MB), and the notes are read
 * from the database fifty at a time. It is ordinary JSON, read by older versions too.
 */
export async function* backupPieces(): AsyncGenerator<string> {
  yield `{"app":"note-app","version":2,"at":${JSON.stringify(new Date().toISOString())},"orgs":${JSON.stringify(getOrgs())},"notes":[\n`;
  const ids = (await db.notes.toCollection().primaryKeys()) as string[];
  let first = true;
  for (let i = 0; i < ids.length; i += 50) {
    for (const n of await db.notes.bulkGet(ids.slice(i, i + 50))) {
      if (!n || n.secure || n.purged) continue;
      yield (first ? '' : ',\n') + JSON.stringify(n);
      first = false;
    }
  }
  yield '\n]}\n';
}
/** Pieces joined up to about `size` characters (fewer writes to the file). */
async function* joined(src: AsyncGenerator<string>, size = 1_000_000): AsyncGenerator<string> {
  let buf = '';
  for await (const p of src) { buf += p; if (buf.length >= size) { yield buf; buf = ''; } }
  if (buf) yield buf;
}

type Desktop = { saveBackup(n: string, t: string): Promise<string>; appendBackup?(n: string, t: string): Promise<void>; listBackups(): Promise<string[]>; removeBackup(n: string): Promise<boolean> };
const desktop = () => (window as unknown as { desktop?: Desktop }).desktop;
/**
 * The backups' folder in Documenti: «Note» for the app, «Note-prova» for the test app installed next to it
 * (it.ilcosta.note.prova), so the test app never writes, lists or deletes the real app's backups.
 */
let rootP: Promise<string> | null = null;
export function backupRoot(): Promise<string> {
  return rootP ??= (async () => {
    if (!Capacitor.isNativePlatform()) return 'Note';
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const { uri } = await Filesystem.getUri({ path: '', directory: Directory.Data });
      return /\.prova\//.test(uri + '/') ? 'Note-prova' : 'Note';
    } catch { return 'Note'; }
  })();
}
export const backupSupported = () => Capacitor.isNativePlatform() || !!desktop();

export async function backupNow(): Promise<string> {
  const name = `note-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  const p = getBackupPrefs();
  let where = '';
  const d = desktop();
  if (d) {
    // Written a piece at a time (an older Windows app without "append" gets the whole text in one go).
    if (d.appendBackup) {
      let k = 0;
      for await (const t of joined(backupPieces())) { if (k++ === 0) where = await d.saveBackup(name, t); else await d.appendBackup(name, t); }
    } else { let all = ''; for await (const t of backupPieces()) all += t; where = await d.saveBackup(name, all); }
    const list = await d.listBackups();
    for (const old of list.slice(0, Math.max(0, list.length - p.keep))) await d.removeBackup(old);
  } else if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    // Documents/Note/Backup when allowed, otherwise the app's own folder on the device.
    const write = async (dir: typeof Directory[keyof typeof Directory], path: string) => {
      let k = 0;
      for await (const t of joined(backupPieces())) {
        if (k++ === 0) await Filesystem.writeFile({ path, data: t, directory: dir, encoding: Encoding.UTF8, recursive: true });
        else await Filesystem.appendFile({ path, data: t, directory: dir, encoding: Encoding.UTF8 });
      }
    };
    let dir = Directory.Documents;
    const root = await backupRoot();
    try { await write(dir, `${root}/Backup/${name}`); where = `Documenti/${root}/Backup`; }
    catch { dir = Directory.External; await write(dir, `Backup/${name}`); where = 'Android/data/it.ilcosta.note/files/Backup'; }
    // (The folder name is not translated: it must be the one just written.)
    const folder = dir === Directory.Documents ? `${root}/Backup` : 'Backup';
    const files = (await Filesystem.readdir({ path: folder, directory: dir })).files.map((f) => f.name).filter((n) => n.endsWith('.json')).sort();
    for (const old of files.slice(0, Math.max(0, files.length - p.keep))) await Filesystem.deleteFile({ path: `${folder}/${old}`, directory: dir });
  } else throw new Error($t("i backup automatici funzionano nelle app Android e Windows"));
  setBackupPrefs({ ...getBackupPrefs(), last: Date.now(), where });
  return where;
}
/** Called at start and every hour. */
export async function backupIfDue() {
  const p = getBackupPrefs();
  if (!p.on || !backupSupported()) return;
  const every = p.every === 'day' ? 86_400_000 : 7 * 86_400_000;
  if (Date.now() - p.last >= every) await backupNow().catch(() => {});
}

// ---- "Tutte le note in un file" (Settings → I tuoi dati) ----

/** Bytes gathered into a Blob a few MB at a time: the browser can keep a big Blob on disk, not in memory. */
class BlobAcc {
  private blob = new Blob([]);
  private parts: Uint8Array[] = [];
  private size = 0;
  add(u: Uint8Array) { this.parts.push(u); this.size += u.length; if (this.size >= 8 << 20) this.flush(); }
  private flush() { if (this.parts.length) { this.blob = new Blob([this.blob, ...this.parts]); this.parts = []; this.size = 0; } }
  done(type: string) { this.flush(); return new Blob([this.blob], { type }); }
}
const PIECE = 4 << 20;

/**
 * All notes (not the secure folder) with folders and tags; withFiles: also the recordings, PDFs and pictures
 * they use, in one .zip (otherwise a .json with the notes only). Made as a stream: one note, and one piece of a
 * file, at a time — a backup of several GB no longer needs several GB of memory.
 */
export async function exportBackupFile(withFiles: boolean): Promise<{ blob: Blob; name: string }> {
  const day = new Date().toISOString().slice(0, 10);
  const { Zip, ZipDeflate, ZipPassThrough, strToU8 } = await import('fflate');
  if (!withFiles) {
    const out = new BlobAcc();
    for await (const t of joined(backupPieces())) out.add(strToU8(t));
    return { blob: out.done('application/json'), name: `note-backup-${day}.json` };
  }
  const out = new BlobAcc();
  let failed: Error | null = null;
  const zip = new Zip((err, chunk) => { if (err) failed = err; else out.add(chunk); });
  const json = new ZipDeflate('note-backup.json', { level: 6 });
  zip.add(json);
  // The files are referred to by their SHA-256 (64 hex digits) in the notes and in the folder covers.
  const hashes = new Set<string>();
  for await (const t of joined(backupPieces())) { for (const h of t.match(/[0-9a-f]{64}/g) ?? []) hashes.add(h); json.push(strToU8(t)); }
  json.push(new Uint8Array(0), true);
  const types: { hash: string; type: string }[] = [];
  for (const hash of hashes) {
    const f = await db.files.get(hash);
    if (!f) continue;
    types.push({ hash, type: f.type });
    // Audio, PDF and pictures are already compressed: stored as they are (faster).
    const entry = new ZipPassThrough(`files/${hash}`);
    zip.add(entry);
    if (!f.blob.size) entry.push(new Uint8Array(0), true);
    for (let k = 0; k < f.blob.size; k += PIECE) entry.push(new Uint8Array(await f.blob.slice(k, k + PIECE).arrayBuffer()), k + PIECE >= f.blob.size);
    if (failed) throw failed;
  }
  const list = new ZipDeflate('files.json');
  zip.add(list);
  list.push(strToU8(JSON.stringify(types)), true);
  zip.end();
  if (failed) throw failed;
  return { blob: out.done('application/zip'), name: `note-backup-${day}.zip` };
}

/**
 * Reads the backup text line by line as it arrives: the notes written one per line (backups of this version)
 * are put back fifty at a time; any other layout (older backups) is read whole at the end, as before.
 */
class BackupReader {
  private rest = '';
  private head: string | null = null;
  private whole: string[] = [];
  private lines = true;
  private batch: Note[] = [];
  orgs: { folders?: Folder[]; tags?: Record<string, TagMeta> } | undefined;
  constructor(private put: (notes: Note[]) => Promise<void>) {}
  async feed(text: string, end = false) {
    if (!this.lines) { this.whole.push(text); if (end) await this.finishWhole(); return; }
    const all = this.rest + text;
    const parts = all.split('\n');
    this.rest = end ? '' : parts.pop()!;
    for (const line of parts) {
      if (this.head === null) {
        if (!line.endsWith('"notes":[')) { this.lines = false; this.whole.push(all); if (end) await this.finishWhole(); return; }
        this.head = line;
        this.orgs = (JSON.parse(line + ']}') as { orgs?: BackupReader['orgs'] }).orgs;
        continue;
      }
      const l = line.trim().replace(/^,|,$/g, '');
      if (!l || l === ']}') continue;
      this.batch.push(JSON.parse(l) as Note);
      if (this.batch.length >= 50) { await this.put(this.batch); this.batch = []; }
    }
    if (end) { if (this.head === null) throw new Error('not a backup'); if (this.batch.length) await this.put(this.batch); this.batch = []; }
  }
  private async finishWhole() {
    const data = JSON.parse(this.whole.join('')) as { notes?: Note[]; orgs?: BackupReader['orgs'] };
    this.whole = [];
    if (!Array.isArray(data.notes)) throw new Error('not a backup');
    this.orgs = data.orgs;
    for (let i = 0; i < data.notes.length; i += 50) await this.put(data.notes.slice(i, i + 50));
  }
}

/** Puts back a backup (.json, automatic backups too, or .zip): the newer copy of each note wins; folders, tags and files are added. */
export async function importBackupFile(f: File): Promise<{ notes: number; files: number }> {
  let notes = 0;
  // Keep whichever copy of a note is newer (only the notes of this batch are read from the database).
  const put = async (list: Note[]) => {
    const ok = list.filter((n) => n && n.id);
    const here = await db.notes.bulkGet(ok.map((n) => n.id));
    const toPut = ok.filter((n, i) => !here[i] || here[i]!.updatedAt < n.updatedAt).map((n) => ({ ...n, dirty: 1 as const }));
    if (toPut.length) await db.notes.bulkPut(toPut);
    notes += toPut.length;
  };
  const reader = new BackupReader(put);
  const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  const found: { hash: string; blob: Blob }[] = [];
  let typesText = '';
  let seen = false;
  const dec = new TextDecoder();
  if (head[0] === 0x50 && head[1] === 0x4b) { // "PK": a zip, read as a stream
    const { Unzip, UnzipInflate, strFromU8 } = await import('fflate');
    const uz = new Unzip();
    uz.register(UnzipInflate);
    // The archive's callbacks are synchronous: the database writes are chained in order.
    let chain: Promise<void> = Promise.resolve();
    let failed: unknown = null;
    uz.onfile = (file) => {
      if (file.name === 'note-backup.json') {
        seen = true;
        const td = new TextDecoder();
        file.ondata = (err, data, final) => { if (err) { failed = err; return; } const t = td.decode(data, { stream: !final }); chain = chain.then(() => reader.feed(t, final)).catch((e) => { failed = e; }); };
      } else if (file.name === 'files.json') {
        file.ondata = (err, data) => { if (err) failed = err; else typesText += strFromU8(data); };
      } else if (file.name.startsWith('files/') && file.name.length > 6) {
        const acc = new BlobAcc(), hash = file.name.slice(6);
        file.ondata = (err, data, final) => { if (err) { failed = err; return; } acc.add(data); if (final) found.push({ hash, blob: acc.done('') }); };
      } else return;
      file.start();
    };
    const r = f.stream().getReader();
    for (;;) {
      const { value, done } = await r.read();
      uz.push(value ?? new Uint8Array(0), done);
      if (failed) throw failed;
      await chain;
      if (failed) throw failed;
      if (done) break;
    }
    if (!seen) throw new Error('not a backup');
  } else {
    const r = f.stream().getReader();
    for (;;) {
      const { value, done } = await r.read();
      await reader.feed(dec.decode(value ?? new Uint8Array(0), { stream: !done }), done);
      if (done) break;
    }
  }
  // Files: only the missing ones (the same hash is the same content).
  const types = new Map<string, string>((typesText ? (JSON.parse(typesText) as { hash: string; type: string }[]) : []).map((x) => [x.hash, x.type]));
  let added = 0;
  for (const x of found) {
    if (await db.files.get(x.hash)) continue;
    const type = types.get(x.hash) ?? 'application/octet-stream';
    await db.files.put({ hash: x.hash, blob: new Blob([x.blob], { type }), type, size: x.blob.size, uploaded: 0 } as StoredFile);
    added++;
  }
  // Folders and tags of the backup that are not here (what is here stays as it is).
  const o = reader.orgs;
  if (o) {
    const cur = getOrgs();
    const ids = new Set(cur.folders.map((x) => x.id));
    const folders = [...cur.folders, ...(o.folders ?? []).filter((x) => x && x.id && !ids.has(x.id))];
    const tags = { ...(o.tags ?? {}), ...cur.tags };
    if (folders.length !== cur.folders.length || Object.keys(tags).length !== Object.keys(cur.tags).length) setOrgs({ folders, tags });
  }
  return { notes, files: added };
}
