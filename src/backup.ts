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

type Desktop = { saveBackup(n: string, t: string): Promise<string>; listBackups(): Promise<string[]>; removeBackup(n: string): Promise<boolean> };
const desktop = () => (window as unknown as { desktop?: Desktop }).desktop;
export const backupSupported = () => Capacitor.isNativePlatform() || !!desktop();

export async function backupNow(): Promise<string> {
  const notes = (await db.notes.toArray()).filter((n) => !n.secure && !n.purged);
  const text = JSON.stringify({ app: 'note-app', version: 2, at: new Date().toISOString(), orgs: getOrgs(), notes });
  const name = `note-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  const p = getBackupPrefs();
  let where = '';
  if (desktop()) {
    where = await desktop()!.saveBackup(name, text);
    const list = await desktop()!.listBackups();
    for (const old of list.slice(0, Math.max(0, list.length - p.keep))) await desktop()!.removeBackup(old);
  } else if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    // Documents/Note/Backup when allowed, otherwise the app's own folder on the device.
    let dir = Directory.Documents;
    try { await Filesystem.writeFile({ path: `Note/Backup/${name}`, data: text, directory: dir, encoding: Encoding.UTF8, recursive: true }); where = 'Documenti/Note/Backup'; }
    catch { dir = Directory.External; await Filesystem.writeFile({ path: `Backup/${name}`, data: text, directory: dir, encoding: Encoding.UTF8, recursive: true }); where = 'Android/data/it.ilcosta.note/files/Backup'; }
    // (The folder name is not translated: it must be the one just written.)
    const folder = dir === Directory.Documents ? 'Note/Backup' : 'Backup';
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

/**
 * All notes (not the secure folder) with folders and tags; withFiles: also the recordings, PDFs and pictures
 * they use, in one .zip (otherwise a .json with the notes only).
 */
export async function exportBackupFile(withFiles: boolean): Promise<{ blob: Blob; name: string }> {
  const notes = (await db.notes.toArray()).filter((n) => !n.secure && !n.purged);
  const json = JSON.stringify({ app: 'note-app', version: 2, at: new Date().toISOString(), orgs: getOrgs(), notes }, null, 1);
  const day = new Date().toISOString().slice(0, 10);
  if (!withFiles) return { blob: new Blob([json], { type: 'application/json' }), name: `note-backup-${day}.json` };
  // The files are referred to by their SHA-256 (64 hex digits) in the notes and in the folder covers.
  const hashes = [...new Set(json.match(/[0-9a-f]{64}/g) ?? [])];
  const files = (await db.files.bulkGet(hashes)).filter((f): f is StoredFile => !!f);
  const { zipSync, strToU8 } = await import('fflate');
  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    'note-backup.json': strToU8(json),
    'files.json': strToU8(JSON.stringify(files.map((f) => ({ hash: f.hash, type: f.type })))),
  };
  // Audio, PDF and pictures are already compressed: stored as they are (faster).
  for (const f of files) entries[`files/${f.hash}`] = [new Uint8Array(await f.blob.arrayBuffer()), { level: 0 }];
  return { blob: new Blob([zipSync(entries)], { type: 'application/zip' }), name: `note-backup-${day}.zip` };
}

/** Puts back a backup (.json, automatic backups too, or .zip): the newer copy of each note wins; folders, tags and files are added. */
export async function importBackupFile(f: File): Promise<{ notes: number; files: number }> {
  const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  let text: string;
  let files: StoredFile[] = [];
  if (head[0] === 0x50 && head[1] === 0x4b) { // "PK": a zip
    const { unzipSync, strFromU8 } = await import('fflate');
    const z = unzipSync(new Uint8Array(await f.arrayBuffer()));
    if (!z['note-backup.json']) throw new Error('not a backup');
    text = strFromU8(z['note-backup.json']);
    const types = new Map<string, string>((JSON.parse(z['files.json'] ? strFromU8(z['files.json']) : '[]') as { hash: string; type: string }[]).map((x) => [x.hash, x.type]));
    files = Object.keys(z).filter((k) => k.startsWith('files/') && k.length > 6).map((k) => {
      const hash = k.slice(6), type = types.get(hash) ?? 'application/octet-stream', data = z[k];
      return { hash, blob: new Blob([data], { type }), type, size: data.length, uploaded: 0 as const };
    });
  } else text = await f.text();
  const data = JSON.parse(text) as { notes?: Note[]; orgs?: { folders?: Folder[]; tags?: Record<string, TagMeta> } };
  if (!Array.isArray(data.notes)) throw new Error('not a backup');
  // Keep whichever copy of a note is newer.
  const existing = new Map((await db.notes.toArray()).map((n) => [n.id, n]));
  const toPut = data.notes.filter((n) => n && n.id && (!existing.has(n.id) || existing.get(n.id)!.updatedAt < n.updatedAt)).map((n) => ({ ...n, dirty: 1 as const }));
  await db.notes.bulkPut(toPut);
  // Files: only the missing ones (the same hash is the same content).
  const have = new Set((await db.files.bulkGet(files.map((x) => x.hash))).filter(Boolean).map((x) => x!.hash));
  const newFiles = files.filter((x) => !have.has(x.hash));
  if (newFiles.length) await db.files.bulkPut(newFiles);
  // Folders and tags of the backup that are not here (what is here stays as it is).
  if (data.orgs) {
    const cur = getOrgs();
    const ids = new Set(cur.folders.map((x) => x.id));
    const folders = [...cur.folders, ...(data.orgs.folders ?? []).filter((x) => x && x.id && !ids.has(x.id))];
    const tags = { ...(data.orgs.tags ?? {}), ...cur.tags };
    if (folders.length !== cur.folders.length || Object.keys(tags).length !== Object.keys(cur.tags).length) setOrgs({ folders, tags });
  }
  return { notes: toPut.length, files: newFiles.length };
}
