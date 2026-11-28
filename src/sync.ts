import { createClient, type Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { db, type Note } from './db';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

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
    await db.transaction('rw', db.notes, async () => {
      for (const row of data) {
        const local = await db.notes.get(row.id);
        if (!local || row.updated_at > local.updatedAt) await db.notes.put({ ...(row.data as Note), dirty: 0 });
        else if (row.updated_at === local.updatedAt && local.dirty) await db.notes.update(row.id, { dirty: 0 });
      }
    });
    since = data[data.length - 1].modified_at;
    setCursor(since);
    if (data.length < 500) return;
  }
}

async function push() {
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
  supabase.auth.getSession().then(({ data }) => {
    session = data.session;
    if (session) syncNow(); else emit('off');
  });
  supabase.auth.onAuthStateChange((_e, s) => {
    const changed = s?.user.id !== session?.user.id;
    session = s;
    if (!s) emit('off');
    else if (changed) syncNow();
  });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  window.setInterval(() => { if (!document.hidden) syncNow(); }, 30_000);
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  return !!data.session; // false = email confirmation required
}
export async function signOut() {
  await supabase.auth.signOut();
}
