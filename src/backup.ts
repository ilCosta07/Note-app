// Automatic backups on the device: a file with all notes (not the secure folder) every day or week.
import { Capacitor } from '@capacitor/core';
import { db } from './db';
import { getOrgs } from './orgs';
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
    const folder = dir === Directory.Documents ? 'Note/Backup' : $t("Backup");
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
