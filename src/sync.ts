import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { db, forgetHistory, type Note } from './db';
import { setRemote, uploadPending } from './files';
import { getTools, hasTool, migrateShared, setTools, type PenCase, type PenTool } from './ink';
import { getDefaultSheet, setDefaultSheet, type SheetDefaults } from './paper';
import { markPrefsSynced, prefsDirty, prefsUpdatedAt } from './prefs';
import { getZoomPrefs, setZoomPrefs, type ZoomPrefs } from './zoom';
import { getSecureConfig, setSecureConfig, type SecureConfig } from './secure';
import { getOrgs, setOrgs, type Folder, type TagMeta } from './orgs';
import { getCustomSeqs, setCustomSeqs, type Sequence } from './timer';
import { getSignature, setSignature, type Signature } from './signature';

/** Preferences are stored as one extra row in the notes table, whose id is the user's id. */
interface PrefsData { kind: 'prefs'; cases: PenCase[]; shared?: PenTool[]; recentColors: string[]; sheet: SheetDefaults; zoom: ZoomPrefs; secure?: SecureConfig | null; orgs?: { folders: Folder[]; tags: Record<string, TagMeta> }; timers?: Sequence[]; signature?: Signature | null }

function applyPrefs(d: PrefsData, updatedAt: number) {
  if (updatedAt <= prefsUpdatedAt() && !(prefsUpdatedAt() === 0)) return;
  if (d.cases?.length) {
    const t = getTools();
    // Pen cases saved by an older version still hold eraser, lasso and Shapes: they become shared.
    const m = migrateShared({ ...t, cases: d.cases, shared: d.shared ?? t.shared });
    const pc = m.cases.find((c) => c.id === t.caseId) ?? m.cases[0];
    const next = { ...m, caseId: pc.id };
    setTools({ cases: m.cases, shared: m.shared, recentColors: d.recentColors ?? t.recentColors, caseId: pc.id, toolId: hasTool(t.toolId, next) ? t.toolId : pc.tools[0].id }, true);
  }
  if (d.sheet) setDefaultSheet(d.sheet, true);
  if (d.zoom) setZoomPrefs(d.zoom, true);
  if (d.secure !== undefined) setSecureConfig(d.secure, true);
  if (d.orgs) setOrgs(d.orgs, true);
  if (d.timers) setCustomSeqs(d.timers, true);
  if (d.signature !== undefined) setSignature(d.signature, true);
  markPrefsSynced(updatedAt);
}

// The sync library is big (about a quarter of the code read at every start) and keeps timers running: it is loaded
// only for someone who signed in (a saved session) or when they sign in, not by everyone at every start.
let supabase: SupabaseClient;
let loading: Promise<SupabaseClient> | null = null;
function client(): Promise<SupabaseClient> {
  return (loading ??= import('@supabase/supabase-js').then(({ createClient }) => {
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    supabase.auth.onAuthStateChange((_e, s) => {
      const changed = s?.user.id !== session?.user.id;
      session = s;
      setRemote(s ? { supabase, uid: s.user.id } : null);
      if (!s) emit('off');
      else if (changed) syncNow();
    });
    return supabase;
  }).catch((e) => { loading = null; throw e; }));
}
/** A session saved by an earlier sign-in (the library keeps it as "sb-<project>-auth-token"). */
function savedSession() {
  try { for (let i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i) ?? '')) return true; } catch { /* ignore */ }
  return false;
}

export type SyncState = 'off' | 'syncing' | 'ok' | 'offline' | 'error';

let state: SyncState = 'off';
let lastError = '';
let session: Session | null = null;
const listeners = new Set<() => void>();
const emit = (s: SyncState, err = '') => { state = s; lastError = err; listeners.forEach((l) => l()); };

export function useSync() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return { state, lastError, email: session?.user.email ?? null };
}

const cursorKey = () => `syncCursor:${session?.user.id}`;
const getCursor = () => { try { return localStorage.getItem(cursorKey()) ?? '1970-01-01T00:00:00Z'; } catch { return '1970-01-01T00:00:00Z'; } };
const setCursor = (c: string) => { try { localStorage.setItem(cursorKey(), c); } catch { /* ignore */ } };

const strip = ({ dirty: _d, ...rest }: Note) => rest;

let running: Promise<void> | null = null;
let again = false;

/** Pull remote changes, then push local ones. Last edit wins, per note. */
export function syncNow(): Promise<void> {
  if (!session) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      if (!navigator.onLine) { emit('offline'); break; }
      emit('syncing');
      try {
        await pull();
        await push();
        emit('ok');
      } catch (e) {
        emit(navigator.onLine ? 'error' : 'offline', e instanceof Error ? e.message : String(e));
        break;
      }
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

async function pull() {
  // First page starts a little before the cursor, so rows committed slightly out of order are not missed.
  let since = new Date(new Date(getCursor()).getTime() - 5000).toISOString();
  for (;;) {
    const { data, error } = await supabase
      .from('notes')
      .select('id, data, updated_at, modified_at')
      .gt('modified_at', since)
      .order('modified_at')
      .limit(500);
    if (error) throw error;
    if (!data.length) return;
    const changed: string[] = [];
    await db.transaction('rw', db.notes, async () => {
      for (const row of data) {
        if (row.id === session!.user.id) { applyPrefs(row.data as PrefsData, row.updated_at); continue; }
        const local = await db.notes.get(row.id);
        if (!local || row.updated_at > local.updatedAt) { await db.notes.put({ ...(row.data as Note), dirty: 0 }); changed.push(row.id); }
        else if (row.updated_at === local.updatedAt && local.dirty) await db.notes.update(row.id, { dirty: 0 });
      }
    });
    // Deleted for good on another device: its earlier versions go away here too.
    const gone = data.filter((r) => (r.data as Note)?.purged && changed.includes(r.id)).map((r) => r.id as string);
    if (gone.length) await forgetHistory(gone);
    // A note open on this screen shows the newer copy at once (and its next change is made on it,
    // not on the old copy, which would overwrite what was written on the other device).
    for (const nid of changed) dispatchEvent(new CustomEvent('note-updated', { detail: nid }));
    since = data[data.length - 1].modified_at;
    setCursor(since);
    if (data.length < 500) return;
  }
}

async function push() {
  await uploadPending(supabase, session!.user.id);
  if (prefsDirty()) {
    const at = prefsUpdatedAt();
    const t = getTools();
    const data: PrefsData = { kind: 'prefs', cases: t.cases, shared: t.shared, recentColors: t.recentColors, sheet: getDefaultSheet(), zoom: getZoomPrefs(), secure: getSecureConfig(), orgs: getOrgs(), timers: getCustomSeqs(), signature: getSignature() };
    const { error } = await supabase.from('notes').upsert({ id: session!.user.id, user_id: session!.user.id, data, updated_at: at });
    if (error) throw error;
    markPrefsSynced(at, prefsUpdatedAt() !== at);
  }
  const dirty = await db.notes.where('dirty').equals(1).toArray();
  for (let i = 0; i < dirty.length; i += 100) {
    const batch = dirty.slice(i, i + 100);
    const { error } = await supabase
      .from('notes')
      .upsert(batch.map((n) => ({ id: n.id, user_id: session!.user.id, data: strip(n), updated_at: n.updatedAt })));
    if (error) throw error;
    // Only clear the flag if the note was not edited again while uploading.
    await db.transaction('rw', db.notes, async () => {
      for (const n of batch) {
        const cur = await db.notes.get(n.id);
        if (cur && cur.updatedAt === n.updatedAt) await db.notes.update(n.id, { dirty: 0 });
      }
    });
  }
}

let pushTimer: number | undefined;
/** Called after every local save: sync a moment later, batching rapid edits. */
export function scheduleSync() {
  if (!session) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(syncNow, 1500);
}

export function startSync() {
  if (savedSession()) {
    void client().then((c) => c.auth.getSession()).then(({ data }) => {
      session = data.session;
      setRemote(session ? { supabase, uid: session.user.id } : null);
      if (session) syncNow(); else emit('off');
    }).catch(() => emit('off'));
  } else emit('off');
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  window.setInterval(() => { if (!document.hidden) syncNow(); }, 30_000);
}

export async function signIn(email: string, password: string) {
  const { error } = await (await client()).auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signUp(email: string, password: string) {
  const { data, error } = await (await client()).auth.signUp({ email, password });
  if (error) throw error;
  return !!data.session; // false = email confirmation required
}
export async function signOut() {
  await (await client()).auth.signOut();
}
