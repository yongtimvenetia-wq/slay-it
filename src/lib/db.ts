import Dexie, { type Table } from 'dexie';
import type { Exercise, Routine, Settings, Workout } from './types';

// Each account gets its own database on the phone, so one account never sees
// another's workouts. Guest data lives in its own database too.

export interface Dirty {
  key: string; // `${table}:${id}`
  table: SyncTable;
  id: string;
}
export interface Meta {
  key: string;
  value: unknown;
}
export type SyncTable = 'exercises' | 'workouts' | 'routines' | 'settings';
export const SYNC_TABLES: SyncTable[] = ['exercises', 'workouts', 'routines', 'settings'];

export class WorkoutDB extends Dexie {
  exercises!: Table<Exercise, string>;
  workouts!: Table<Workout, string>;
  routines!: Table<Routine, string>;
  settings!: Table<Settings, string>;
  dirty!: Table<Dirty, string>;
  meta!: Table<Meta, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      exercises: 'id, name, updatedAt',
      workouts: 'id, startedAt, status, updatedAt',
      routines: 'id, name, updatedAt',
      settings: 'id',
      dirty: 'key, table',
      meta: 'key',
    });
  }
}

export const GUEST_DB = 'workout-guest';
export const userDbName = (uid: string) => `workout-user-${uid}`;

let current = new WorkoutDB(GUEST_DB);
const listeners = new Set<() => void>();

export function db(): WorkoutDB {
  return current;
}

export function switchDb(name: string) {
  if (current.name === name) return;
  current.close();
  current = new WorkoutDB(name);
  listeners.forEach((l) => l());
}

export function onDbSwitch(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const uid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

// Every write goes through save() so it is timestamped and queued for sync.
export async function save<T extends { id: string; updatedAt: number }>(table: SyncTable, rec: T): Promise<T> {
  const d = db();
  const next = { ...rec, updatedAt: Date.now() };
  await d.transaction('rw', d.table(table), d.dirty, async () => {
    await d.table(table).put(next);
    await d.dirty.put({ key: `${table}:${rec.id}`, table, id: rec.id });
  });
  return next;
}

export async function softDelete(table: SyncTable, id: string) {
  const rec = await db().table(table).get(id);
  if (rec) await save(table, { ...rec, deleted: true });
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db().meta.get(key))?.value as T | undefined;
}
export async function setMeta(key: string, value: unknown) {
  await db().meta.put({ key, value });
}
