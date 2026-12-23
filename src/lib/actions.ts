import { db, save, uid } from './db';
import { scheduleSync } from './sync';
import type { Exercise, Routine, SetEntry, Settings, Workout, WorkoutEntry } from './types';
import { isWorkingDone } from './logic';

export async function saveWorkout(w: Workout, touch = true): Promise<Workout> {
  const next = touch ? { ...w, lastActivityAt: Date.now() } : w;
  const saved = await save('workouts', next);
  scheduleSync();
  return saved;
}
export async function saveExercise(e: Exercise) {
  const s = await save('exercises', e);
  scheduleSync();
  return s;
}
export async function saveRoutine(r: Routine) {
  const s = await save('routines', r);
  scheduleSync();
  return s;
}
export async function saveSettings(s: Settings) {
  const r = await save('settings', s);
  scheduleSync();
  return r;
}

export function newEntry(exerciseId: string, ex?: Exercise): WorkoutEntry {
  return {
    id: uid(),
    exerciseId,
    sets: ex?.type === 'cardio' ? [] : [],
    setup: ex?.setup ? { ...ex.setup } : undefined,
    cardio: ex?.type === 'cardio'
      ? { location: 'indoor', blocks: [{ id: uid(), repeat: 1, segments: [{ id: uid(), activity: ex.cardioKind ?? 'walk' }] }] }
      : undefined,
  };
}

export async function startWorkout(opts: { from?: Workout; routine?: Routine; at?: number; exercises?: Record<string, Exercise> } = {}) {
  const now = Date.now();
  const startedAt = opts.at ?? now;
  let entries: WorkoutEntry[] = [];
  if (opts.routine) {
    entries = opts.routine.exerciseIds.map((id) => newEntry(id, opts.exercises?.[id]));
  } else if (opts.from) {
    // Copy the plan, never the completed state: copied sets are unconfirmed.
    entries = opts.from.entries.map((e) => ({
      ...e,
      id: uid(),
      effort: undefined,
      target: undefined,
      sets: e.sets.map((s) => copySet(s)),
      cardio: e.cardio ? JSON.parse(JSON.stringify(e.cardio)) : undefined,
    }));
  }
  const w: Workout = {
    id: uid(),
    startedAt,
    status: 'active',
    pauses: [],
    entries,
    lastActivityAt: startedAt,
    routineId: opts.routine?.id,
    updatedAt: now,
  };
  return saveWorkout(w, false);
}

export function copySet(s: SetEntry): SetEntry {
  return {
    ...s,
    id: uid(),
    done: false,
    doneAt: undefined,
    left: s.left ? { ...s.left, done: false, effort: undefined } : undefined,
    right: s.right ? { ...s.right, done: false, effort: undefined } : undefined,
  };
}

export async function activeWorkout(): Promise<Workout | undefined> {
  return (await db().workouts.where('status').equals('active').toArray()).filter((w) => !w.deleted)
    .sort((a, b) => b.startedAt - a.startedAt)[0];
}

export async function finishWorkout(w: Workout, endedAt = Date.now(), exercises: Record<string, Exercise> = {}) {
  const pauses = w.pauses.map((p) => (p.end === undefined ? { ...p, end: Math.min(p.start > endedAt ? p.start : endedAt, endedAt) } : p));
  // Drop exercises that were added but never logged. Snapshot muscles so later
  // corrections to an exercise never change this finished workout.
  const entries = w.entries.map((e) => ({
    ...e,
    primaryMuscles: e.primaryMuscles ?? exercises[e.exerciseId]?.primaryMuscles,
    secondaryMuscles: e.secondaryMuscles ?? exercises[e.exerciseId]?.secondaryMuscles,
  })).filter((e) => e.sets.some(isWorkingDone) || e.sets.some((s) => s.warmup && s.done) || (e.cardio && e.cardio.blocks.some((b) => b.segments.some((s) => s.minutes))));
  return saveWorkout({ ...w, pauses, entries, status: 'finished', endedAt }, false);
}

export function download(name: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function exportAll() {
  const d = db();
  const data = {
    app: 'slay-it',
    version: 1,
    exportedAt: new Date().toISOString(),
    exercises: await d.exercises.toArray(),
    workouts: await d.workouts.toArray(),
    routines: await d.routines.toArray(),
    settings: await d.settings.toArray(),
  };
  download(`slay-it-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
}

/** Restore merges by id: newer copies win and nothing is duplicated. */
export async function importAll(text: string): Promise<number> {
  const data = JSON.parse(text);
  if (data.app !== 'slay-it') throw new Error('This file is not a Slay It backup.');
  const d = db();
  let n = 0;
  for (const t of ['exercises', 'workouts', 'routines', 'settings'] as const) {
    for (const r of data[t] ?? []) {
      if (!r?.id) continue;
      const local = await d.table(t).get(r.id);
      if (!local || r.updatedAt > local.updatedAt) {
        await d.table(t).put(r);
        await d.dirty.put({ key: `${t}:${r.id}`, table: t, id: r.id });
        n++;
      }
    }
  }
  scheduleSync();
  return n;
}

export function csvExport(workouts: Workout[], exercises: Record<string, Exercise>) {
  const rows = [['date', 'exercise', 'set', 'warmup', 'reps', 'weight', 'unit', 'left_reps', 'left_weight', 'right_reps', 'right_weight', 'seconds', 'note']];
  for (const w of workouts.filter((x) => x.status === 'finished' && !x.deleted).sort((a, b) => a.startedAt - b.startedAt)) {
    for (const e of w.entries) {
      e.sets.forEach((s, i) => {
        rows.push([
          new Date(w.startedAt).toISOString(), exercises[e.exerciseId]?.name ?? '', String(i + 1), s.warmup ? 'yes' : '',
          str(s.reps), str(s.weight), s.unit ?? '', str(s.left?.reps), str(s.left?.weight), str(s.right?.reps), str(s.right?.weight),
          str(s.seconds), s.note ?? '',
        ]);
      });
    }
  }
  const text = rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  const blob = new Blob([text], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `slay-it-workouts-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

export const BOXING_ID = 'seed-boxing-bag';

/**
 * Log a guided boxing session as a "Boxing bag" entry. Adds it to the workout
 * in progress if there is one, otherwise saves it as its own finished workout.
 */
export async function logBoxing(p: { startedAt: number; endedAt: number; rounds: number; workSec: number; restSec: number; note: string }) {
  const ex = await db().exercises.get(BOXING_ID);
  if (!ex || ex.deleted) {
    const { seedExercises } = await import('./seed');
    const seedEx = seedExercises().find((e) => e.id === BOXING_ID)!;
    await save('exercises', { ...(ex ?? seedEx), deleted: false });
  }
  const set: SetEntry = {
    id: uid(), done: true, doneAt: p.endedAt,
    rounds: p.rounds, workSec: p.workSec, restSec: p.restSec, note: p.note,
  };
  const entry: WorkoutEntry = { id: uid(), exerciseId: BOXING_ID, sets: [set], note: p.note };
  const active = await activeWorkout();
  if (active) {
    // If you added "Boxing bag" first and then started guided boxing, fill that
    // empty entry instead of adding a second one.
    const empty = active.entries.findIndex((e) => e.exerciseId === BOXING_ID && !e.sets.some((x) => x.done));
    const entries = [...active.entries];
    if (empty >= 0) entries[empty] = { ...entries[empty], sets: [set], note: p.note };
    else entries.push(entry);
    const saved = await saveWorkout({ ...active, entries });
    return { workout: saved, addedToActive: true };
  }
  const w: Workout = {
    id: uid(), startedAt: p.startedAt, endedAt: p.endedAt, status: 'finished', pauses: [],
    entries: [entry], lastActivityAt: p.endedAt, updatedAt: Date.now(), note: p.note,
  };
  return { workout: await saveWorkout(w, false), addedToActive: false };
}
