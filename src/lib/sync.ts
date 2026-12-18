import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Dexie from 'dexie';
import { supabaseConfig } from '../supabase-config';
import { db, switchDb, userDbName, GUEST_DB, SYNC_TABLES, getMeta, setMeta, WorkoutDB, type SyncTable } from './db';
import { ensureSeed } from './seed';

// ---- How sync works ----
// Every record has a unique id and an updatedAt time. Sync only ever merges:
//  1. Pull: download account records changed since the last pull. A record
//     replaces the phone's copy only if it is newer.
//  2. Push: upload records changed on this phone (the "dirty" queue).
// Nothing is ever replaced by an empty copy, so a fresh install cannot wipe the
// account, an interrupted restore can be retried, and syncing twice never
// creates duplicates (rows are keyed by user + table + id).

export type SyncState = {
  enabled: boolean; // Supabase configured
  user: { uid: string; email: string | null; name: string | null } | null;
  status: 'guest' | 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncAt?: number;
  pending: number;
  message?: string;
  restoring?: { done: number; total: number };
  recovering?: boolean; // opened from a password reset email
};

let sb: SupabaseClient | null = null;
let state: SyncState = { enabled: !!supabaseConfig, user: null, status: 'guest', pending: 0 };
const subs = new Set<(s: SyncState) => void>();

function set(p: Partial<SyncState>) {
  state = { ...state, ...p };
  subs.forEach((f) => f(state));
}
export const getSyncState = () => state;
export function subscribeSync(f: (s: SyncState) => void) {
  subs.add(f);
  f(state);
  return () => { subs.delete(f); };
}

export async function refreshPending() {
  set({ pending: await db().dirty.count(), lastSyncAt: await getMeta<number>('lastSyncAt') });
}

const appUrl = () => location.origin + location.pathname;

export async function initSync(onReady: () => void) {
  if (!supabaseConfig) {
    switchDb(GUEST_DB);
    await ensureSeed();
    await refreshPending();
    onReady();
    return;
  }
  // Show the app straight away using the account last used on this phone, so
  // the screen never waits on the network or a stuck sign-in.
  const lastUid = localStorage.getItem('slay-uid');
  let currentUid: string | undefined = lastUid ?? undefined;
  let readyCalled = false;
  const ready = () => { if (!readyCalled) { readyCalled = true; onReady(); } };
  try {
    switchDb(lastUid ? userDbName(lastUid) : GUEST_DB);
    if (lastUid) set({ user: { uid: lastUid, email: localStorage.getItem('slay-email'), name: null }, status: 'idle' });
    await ensureSeed();
    await refreshPending();
  } finally {
    ready();
  }

  sb = createClient(supabaseConfig.url, supabaseConfig.key, {
    auth: {
      persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce',
      // A simple lock: the browser's shared lock can hang an installed app when another tab holds it.
      lock: async (_name, _timeout, fn) => fn(),
    },
  });
  sb.auth.onAuthStateChange((event, session) => {
    // Supabase advises not awaiting inside this callback.
    setTimeout(async () => {
      try {
        if (event === 'PASSWORD_RECOVERY') set({ recovering: true });
        // INITIAL_SESSION with no session while offline must not sign anyone out.
        if (!session && event === 'INITIAL_SESSION' && lastUid && !navigator.onLine) return;
        const u = session?.user;
        if (u) {
          localStorage.setItem('slay-uid', u.id);
          if (u.email) localStorage.setItem('slay-email', u.email);
        } else if (event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') {
          localStorage.removeItem('slay-uid');
          localStorage.removeItem('slay-email');
        }
        if (u?.id !== currentUid) {
          currentUid = u?.id;
          if (u) {
            switchDb(userDbName(u.id));
            set({ user: { uid: u.id, email: u.email ?? null, name: null }, status: 'idle' });
          } else {
            switchDb(GUEST_DB);
            set({ user: null, status: 'guest' });
          }
          await ensureSeed();
          await refreshPending();
        } else if (u && state.user?.email !== u.email) {
          set({ user: { uid: u.id, email: u.email ?? null, name: null } });
        }
        if (u) syncNow();
      } catch (e) {
        console.error(e);
      }
    }, 0);
  });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  setInterval(() => { if (state.user && state.pending) syncNow(); }, 60_000);
}

let syncing: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (!state.user || !sb) return Promise.resolve();
  if (syncing) { again = true; return syncing; }
  syncing = (async () => {
    do {
      again = false;
      await runSync();
    } while (again);
  })().finally(() => { syncing = null; });
  return syncing;
}

let debounce: ReturnType<typeof setTimeout> | undefined;
/** Called after each local save. */
export function scheduleSync() {
  refreshPending();
  if (!state.user) return;
  clearTimeout(debounce);
  debounce = setTimeout(() => syncNow(), 1500);
}

type Row = { tbl: SyncTable; id: string; updated_at: number; data: { id: string; updatedAt: number } };

async function runSync() {
  const d = db();
  if (!navigator.onLine) {
    set({ status: 'offline', message: 'Saved on this phone only' });
    return;
  }
  set({ status: 'syncing', message: undefined });
  try {
    // ---- Pull ----
    const lastPull = (await getMeta<number>('lastPullAt')) ?? 0;
    const firstRestore = lastPull === 0;
    const started = Date.now();
    const since = lastPull ? lastPull - 5 * 60_000 : -1; // overlap covers clock differences between phones
    const rows: Row[] = [];
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb!.from('records').select('tbl,id,updated_at,data')
        .gt('updated_at', since).order('updated_at', { ascending: true }).order('id').range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...(data as Row[]));
      if (firstRestore) set({ restoring: { done: 0, total: rows.length } });
      if (!data || data.length < PAGE) break;
    }
    let done = 0;
    for (const r of rows) {
      if (!SYNC_TABLES.includes(r.tbl)) continue;
      const table = d.table(r.tbl);
      const local = await table.get(r.id);
      const key = `${r.tbl}:${r.id}`;
      const isDirty = !!(await d.dirty.get(key));
      if (!local || r.data.updatedAt > local.updatedAt || (!isDirty && r.data.updatedAt >= local.updatedAt)) {
        await table.put(r.data);
        if (isDirty && local && r.data.updatedAt > local.updatedAt) await d.dirty.delete(key);
      }
      done++;
      if (firstRestore && done % 25 === 0) set({ restoring: { done, total: rows.length } });
    }
    await setMeta('lastPullAt', started);
    set({ restoring: undefined });

    // ---- Push ----
    const dirty = await d.dirty.toArray();
    for (let i = 0; i < dirty.length; i += 200) {
      const chunk = dirty.slice(i, i + 200);
      const sentAt = new Map<string, number>();
      const payload = [];
      for (const item of chunk) {
        const rec = await d.table(item.table).get(item.id);
        if (!rec) continue;
        sentAt.set(item.key, rec.updatedAt);
        payload.push({ tbl: item.table, id: item.id, updated_at: rec.updatedAt, data: JSON.parse(JSON.stringify(rec)) });
      }
      if (payload.length) {
        const { error } = await sb!.from('records').upsert(payload, { onConflict: 'user_id,tbl,id' });
        if (error) throw error;
      }
      // Only clear entries that were not changed again while uploading.
      for (const item of chunk) {
        const rec = await d.table(item.table).get(item.id);
        if (!rec || rec.updatedAt === sentAt.get(item.key)) await d.dirty.delete(item.key);
      }
    }
    const now = Date.now();
    await setMeta('lastSyncAt', now);
    set({ status: 'idle', lastSyncAt: now, message: undefined });
  } catch (e) {
    const msg = e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e);
    const offline = !navigator.onLine || /fetch|network|offline|failed to/i.test(msg);
    set({
      status: offline ? 'offline' : 'error',
      message: offline ? 'Saved on this phone only' : `Sync problem: ${msg}. Your data is safe on this phone.`,
      restoring: undefined,
    });
  } finally {
    await refreshPending();
  }
}

// ---- Account actions ----

const check = <T extends { error: unknown }>(r: T) => { if (r.error) throw r.error; return r; };

/** Returns true if the account needs email confirmation before signing in. */
export async function signUpEmail(email: string, pw: string): Promise<boolean> {
  const r = check(await sb!.auth.signUp({ email, password: pw, options: { emailRedirectTo: appUrl() } }));
  return !r.data.session;
}
export async function signInEmail(email: string, pw: string) {
  check(await sb!.auth.signInWithPassword({ email, password: pw }));
}
export async function resetPassword(email: string) {
  check(await sb!.auth.resetPasswordForEmail(email, { redirectTo: appUrl() }));
}
export async function setNewPassword(pw: string) {
  check(await sb!.auth.updateUser({ password: pw }));
  set({ recovering: false });
}

/** Sign out hides this account's history on the phone; the synced copy stays in the account. */
export async function signOut() {
  const name = db().name;
  await sb!.auth.signOut();
  switchDb(GUEST_DB);
  await Dexie.delete(name);
}

/** Counts guest records that could be added to the account. */
export async function guestDataCount(): Promise<number> {
  const g = new WorkoutDB(GUEST_DB);
  try {
    const w = await g.workouts.filter((x) => !x.deleted).count();
    const r = await g.routines.count();
    const ex = await g.exercises.filter((x) => x.updatedAt > 0).count();
    return w + r + ex;
  } finally {
    g.close();
  }
}

/** Copy guest data into the signed-in account (only when the user chooses to). */
export async function importGuestData() {
  const g = new WorkoutDB(GUEST_DB);
  const d = db();
  try {
    for (const t of SYNC_TABLES) {
      const rows = await g.table(t).toArray();
      for (const r of rows) {
        if (r.updatedAt === 0) continue; // untouched starting data
        const local = await d.table(t).get(r.id);
        if (!local || r.updatedAt > local.updatedAt) {
          await d.table(t).put(r);
          await d.dirty.put({ key: `${t}:${r.id}`, table: t, id: r.id });
        }
      }
    }
  } finally {
    g.close();
  }
  await Dexie.delete(GUEST_DB);
  scheduleSync();
}
