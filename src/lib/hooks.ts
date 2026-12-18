import { useEffect, useState, createContext, useContext } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, onDbSwitch } from './db';
import { getSyncState, subscribeSync, type SyncState } from './sync';
import type { Exercise, Routine, Settings, Workout } from './types';
import { defaultSettings } from './seed';

export function useDbKey() {
  const [k, setK] = useState(0);
  useEffect(() => onDbSwitch(() => setK((x) => x + 1)) as () => void, []);
  return k;
}

export interface Data {
  exercises: Exercise[];
  exMap: Record<string, Exercise>;
  workouts: Workout[];
  routines: Routine[];
  settings: Settings;
  loaded: boolean;
}

export function useDataSource(): Data {
  const k = useDbKey();
  const exercises = useLiveQuery(() => db().exercises.toArray(), [k]);
  const workouts = useLiveQuery(() => db().workouts.toArray(), [k]);
  const routines = useLiveQuery(() => db().routines.toArray(), [k]);
  const settings = useLiveQuery(() => db().settings.get('settings'), [k]);
  const all = exercises ?? [];
  const exMap: Record<string, Exercise> = {};
  for (const e of all) exMap[e.id] = e;
  return {
    exercises: all.filter((e) => !e.deleted).sort((a, b) => a.name.localeCompare(b.name)),
    exMap,
    workouts: (workouts ?? []).filter((w) => !w.deleted),
    routines: (routines ?? []).filter((r) => !r.deleted),
    settings: settings ?? defaultSettings(),
    loaded: exercises !== undefined && workouts !== undefined && settings !== undefined,
  };
}

export const DataCtx = createContext<Data | null>(null);
export const useData = () => useContext(DataCtx)!;

export function useSync(): SyncState {
  const [s, setS] = useState(getSyncState());
  useEffect(() => subscribeSync(setS), []);
  return s;
}

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return n;
}

// ---- Navigation ----
export type Route =
  | { name: 'home' } | { name: 'history' } | { name: 'exercises' } | { name: 'settings' }
  | { name: 'workout'; id: string }
  | { name: 'summary'; id: string }
  | { name: 'exercise'; id: string }
  | { name: 'day'; key: string }
  | { name: 'setup' }
  | { name: 'boxing' }
  | { name: 'account' };

export interface Nav {
  route: Route;
  go: (r: Route) => void;
  back: () => void;
  toast: (msg: string) => void;
}
export const NavCtx = createContext<Nav | null>(null);
export const useNav = () => useContext(NavCtx)!;
