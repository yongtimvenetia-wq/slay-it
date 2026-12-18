import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail,
  signOut as fbSignOut, type Auth, type User, getRedirectResult,
} from 'firebase/auth';
import {
  getFirestore, collection, getDocs, query, where, doc, writeBatch, type Firestore,
} from 'firebase/firestore';
import Dexie from 'dexie';
import { firebaseConfig } from '../firebase-config';
import { db, switchDb, userDbName, GUEST_DB, SYNC_TABLES, getMeta, setMeta, WorkoutDB } from './db';
import { ensureSeed } from './seed';

// ---- How sync works ----
// Every record has a unique id and an updatedAt time. Sync only ever merges:
//  1. Pull: download account records changed since the last pull. A record
//     replaces the phone's copy only if it is newer.
//  2. Push: upload records changed on this phone (the "dirty" queue).
// Nothing is ever replaced by an empty copy, so a fresh install cannot wipe the
// account, an interrupted restore can be retried, and syncing twice never
// creates duplicates.

export type SyncState = {
  enabled: boolean; // Firebase configured
  user: { uid: string; email: string | null; name: string | null } | null;
  status: 'guest' | 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncAt?: number;
  pending: number;
  message?: string;
  restoring?: { done: number; total: number };
};

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let fs: Firestore | null = null;
let state: SyncState = { enabled: !!firebaseConfig, user: null, status: 'guest', pending: 0 };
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

export async function initSync(onReady: () => void) {
  if (!firebaseConfig) {
    switchDb(GUEST_DB);
    await ensureSeed();
    await refreshPending();
    onReady();
    return;
  }
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  fs = getFirestore(app);
  getRedirectResult(auth).catch(() => {});
  let first = true;
  onAuthStateChanged(auth, async (u: User | null) => {
    if (u) {
      switchDb(userDbName(u.uid));
      set({ user: { uid: u.uid, email: u.email, name: u.displayName }, status: 'idle' });
    } else {
      switchDb(GUEST_DB);
      set({ user: null, status: 'guest' });
    }
    await ensureSeed();
    await refreshPending();
    if (first) { first = false; onReady(); }
    if (u) syncNow();
  });
  window.addEventListener('online', () => syncNow());
  setInterval(() => { if (state.user && state.pending) syncNow(); }, 60_000);
}

let syncing: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (!state.user || !fs) return Promise.resolve();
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

async function runSync() {
  const user = state.user!;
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
    let total = 0;
    const snaps = [];
    for (const t of SYNC_TABLES) {
      const col = collection(fs!, 'users', user.uid, t);
      // Small overlap so clock differences between phones never skip a change.
      const q = lastPull ? query(col, where('updatedAt', '>', lastPull - 5 * 60_000)) : col;
      const snap = await getDocs(q);
      total += snap.size;
      snaps.push({ t, snap });
    }
    if (firstRestore && total) set({ restoring: { done: 0, total } });
    let done = 0;
    for (const { t, snap } of snaps) {
      const table = d.table(t);
      for (const docSnap of snap.docs) {
        const remote = docSnap.data() as { id: string; updatedAt: number };
        const local = await table.get(remote.id);
        const isDirty = !!(await d.dirty.get(`${t}:${remote.id}`));
        if (!local || remote.updatedAt > local.updatedAt || (!isDirty && remote.updatedAt >= local.updatedAt)) {
          await table.put(remote);
          if (isDirty && local && remote.updatedAt > local.updatedAt) await d.dirty.delete(`${t}:${remote.id}`);
        }
        done++;
        if (firstRestore && done % 20 === 0) set({ restoring: { done, total } });
      }
    }
    await setMeta('lastPullAt', started);
    set({ restoring: undefined });

    // ---- Push ----
    const dirty = await d.dirty.toArray();
    for (let i = 0; i < dirty.length; i += 400) {
      const chunk = dirty.slice(i, i + 400);
      const batch = writeBatch(fs!);
      const sentAt = new Map<string, number>();
      for (const item of chunk) {
        const rec = await d.table(item.table).get(item.id);
        if (rec) {
          batch.set(doc(fs!, 'users', user.uid, item.table, item.id), stripUndefined(rec));
          sentAt.set(item.key, rec.updatedAt);
        }
      }
      await batch.commit();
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
    const msg = e instanceof Error ? e.message : String(e);
    const offline = !navigator.onLine || /offline|network|unavailable/i.test(msg);
    set({
      status: offline ? 'offline' : 'error',
      message: offline ? 'Saved on this phone only' : `Sync problem: ${msg}. Your data is safe on this phone.`,
      restoring: undefined,
    });
  } finally {
    await refreshPending();
  }
}

function stripUndefined<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

// ---- Account actions ----

export async function signInGoogle() {
  const provider = new GoogleAuthProvider();
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  try {
    if (standalone) await signInWithRedirect(auth!, provider);
    else await signInWithPopup(auth!, provider);
  } catch (e) {
    await signInWithRedirect(auth!, provider);
    throw e;
  }
}
export const signUpEmail = (email: string, pw: string) => createUserWithEmailAndPassword(auth!, email, pw);
export const signInEmail = (email: string, pw: string) => signInWithEmailAndPassword(auth!, email, pw);
export const resetPassword = (email: string) => sendPasswordResetEmail(auth!, email);

/** Sign out hides this account's history on the phone; the synced copy stays in the account. */
export async function signOut() {
  const name = db().name;
  await fbSignOut(auth!);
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
        if (r.updatedAt === 0) continue; // untouched seed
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
