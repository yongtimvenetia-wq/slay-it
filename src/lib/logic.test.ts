import { describe, expect, it } from 'vitest';
import {
  addOneRep, cardioSummary, compareAssisted, compareSide, describeEntry, findLastSession,
  isStale, muscleBreakdown, personalBests, suggestTarget, workoutDurationMs,
} from './logic';
import type { Exercise, Workout, WorkoutEntry } from './types';

const ex = (p: Partial<Exercise>): Exercise => ({
  id: p.id ?? p.name!, name: 'x', type: 'strength', primaryMuscles: [], secondaryMuscles: [],
  unit: 'lb', loadMode: 'total', createdAt: 0, updatedAt: 0, ...p,
});
const wk = (p: Partial<Workout>): Workout => ({
  id: 'w', startedAt: 0, status: 'finished', pauses: [], entries: [], lastActivityAt: 0, updatedAt: 0, ...p,
});
const t = (h: number, m = 0) => new Date(2026, 11, 14, h, m).getTime();

describe('pause and resume', () => {
  it('4:00 to 5:00 with a 5 minute pause is 55 minutes', () => {
    const w = wk({ startedAt: t(16), endedAt: t(17), pauses: [{ start: t(16, 20), end: t(16, 25) }] });
    expect(workoutDurationMs(w) / 60000).toBe(55);
  });
  it('asks if still training after hours of no activity, never ends it', () => {
    const w = wk({ status: 'active', startedAt: t(9), lastActivityAt: t(9, 30) });
    expect(isStale(w, t(10))).toBe(false);
    expect(isStale(w, t(13))).toBe(true);
    expect(isStale({ ...w, staleAnswered: t(12, 50) }, t(13))).toBe(false);
  });
});

describe('pull-ups: last time and target', () => {
  const pull = ex({ id: 'pull', name: 'Pull-ups', type: 'bodyweight' });
  const entry: WorkoutEntry = {
    id: 'e', exerciseId: 'pull', effort: 'easy',
    sets: [
      { id: '0', warmup: true, done: true, reps: 2 },
      { id: '1', done: true, reps: 4 }, { id: '2', done: true, reps: 3 }, { id: '3', done: true, reps: 3 },
    ],
  };
  const w = wk({ id: 'mon', startedAt: t(10), entries: [entry] });

  it('describes last time without warm-ups', () => {
    expect(describeEntry(entry, pull)).toBe('4, 3 and 3 reps across three sets for 10 total');
  });
  it('suggests 4, 4, 3 for 11 total when marked easy', () => {
    const s = suggestTarget(pull, entry)!;
    expect(s.kind).toBe('progress');
    expect(s.plan.reps).toEqual([4, 4, 3]);
    expect(s.plan.reason).toBe('Try 4, 4 and 3 for 11 total. You did 10 reps last time.');
  });
  it('offers repeat when the plan was missed', () => {
    expect(suggestTarget(pull, { ...entry, effort: undefined })!.kind).toBe('progress');
    expect(suggestTarget(pull, { ...entry, target: { reps: [5, 5, 5], reason: '' } })!.kind).toBe('repeat');
  });
  it('finds the latest finished session, ignoring unfinished and other exercises', () => {
    const chin = wk({ id: 'chin', startedAt: t(12), entries: [{ id: 'c', exerciseId: 'chin', sets: [{ id: '1', done: true, reps: 5 }] }] });
    const active = wk({ id: 'act', status: 'active', startedAt: t(13), entries: [{ ...entry }] });
    expect(findLastSession('pull', [w, chin, active])!.workout.id).toBe('mon');
    expect(findLastSession('nope', [w])).toBeNull();
  });
  it('best single set and best three-set total are separate', () => {
    const w2 = wk({ id: 'thu', startedAt: t(11), entries: [{ id: 'e2', exerciseId: 'pull', sets: [
      { id: '1', done: true, reps: 6 }, { id: '2', done: true, reps: 2 }, { id: '3', done: true, reps: 1 },
    ] }] });
    const pb = personalBests(pull, [w, w2]);
    expect(pb.find((r) => r.label === 'Best single set')).toMatchObject({ value: '6 reps', workoutId: 'thu' });
    expect(pb.find((r) => r.label === 'Best total for three sets')).toMatchObject({ value: '10 reps', workoutId: 'mon' });
  });
  it('addOneRep', () => {
    expect(addOneRep([5, 5, 5])).toEqual([6, 5, 5]);
  });
});

describe('treadmill intervals', () => {
  it('5 min flat walk + 3 x (2 min run, 3 min incline walk) = 20 min', () => {
    const s = cardioSummary([
      { id: 'a', repeat: 1, segments: [{ id: '1', activity: 'walk', minutes: 5, speed: 3, incline: 0 }] },
      { id: 'b', repeat: 3, segments: [
        { id: '2', activity: 'run', minutes: 2, speed: 5 },
        { id: '3', activity: 'walk', minutes: 3, speed: 3, incline: 6 },
      ] },
    ]);
    expect(s.totalMinutes).toBe(20);
    expect(s.byActivity).toEqual({ walk: 14, run: 6 });
    expect(s.uphillByActivity.walk).toBe(9);
    expect(s.parts).toEqual(['14 min walking, including 9 uphill', '6 min running']);
    expect(s.distanceEstimated).toBe(true);
  });
  it('final interval can be shortened', () => {
    const s = cardioSummary([{ id: 'b', repeat: 2, finalSegmentMinutes: 1, segments: [
      { id: '2', activity: 'run', minutes: 2 }, { id: '3', activity: 'walk', minutes: 3 },
    ] }]);
    expect(s.totalMinutes).toBe(8);
  });
  it('unknown values stay blank, no distance invented', () => {
    expect(cardioSummary([{ id: 'a', repeat: 1, segments: [{ id: '1', activity: 'walk', minutes: 10 }] }]).distance).toBeUndefined();
  });
});

describe('muscle breakdown', () => {
  const exercises = {
    step: ex({ id: 'step', name: 'High step-up', primaryMuscles: ['Glutes', 'Quadriceps'] }),
    kick: ex({ id: 'kick', name: 'Cable glute kickback', primaryMuscles: ['Glutes'] }),
    ext: ex({ id: 'ext', name: 'Banded leg extension', primaryMuscles: ['Quadriceps'] }),
  };
  const sets = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), done: true, reps: 10 }));
  const entries: WorkoutEntry[] = [
    { id: '1', exerciseId: 'step', sets: [{ id: 'w', warmup: true, done: true }, ...sets(4)] },
    { id: '2', exerciseId: 'kick', sets: sets(3) },
    { id: '3', exerciseId: 'ext', sets: sets(3) },
  ];
  it('50% glutes, 50% quads; glutes = 2 from step-ups + 3 from kickbacks', () => {
    const b = muscleBreakdown(entries, exercises);
    expect(b.totalSets).toBe(10);
    const g = b.primary.find((p) => p.muscle === 'Glutes')!;
    expect(g.share).toBe(0.5);
    expect(g.from).toEqual([
      { exerciseId: 'step', name: 'High step-up', sets: 2 },
      { exerciseId: 'kick', name: 'Cable glute kickback', sets: 3 },
    ]);
    expect(b.primary.find((p) => p.muscle === 'Quadriceps')!.share).toBe(0.5);
  });
  it('changing step-ups to glutes only gives 70/30', () => {
    const fixed = entries.map((e) => (e.exerciseId === 'step' ? { ...e, primaryMuscles: ['Glutes'] } : e));
    const b = muscleBreakdown(fixed, exercises);
    expect(b.primary.find((p) => p.muscle === 'Glutes')!.share).toBeCloseTo(0.7);
    expect(b.primary.find((p) => p.muscle === 'Quadriceps')!.share).toBeCloseTo(0.3);
  });
  it('left/right pair logged together counts once; unassigned shown', () => {
    const b = muscleBreakdown([
      { id: '1', exerciseId: 'none', sets: [{ id: 'a', left: { reps: 8, weight: 15, done: true }, right: { reps: 10, weight: 15, done: true } }] },
    ], {});
    expect(b.totalSets).toBe(1);
    expect(b.unassigned).toBe(1);
  });
});

describe('left side tracking', () => {
  const last: WorkoutEntry = { id: 'l', exerciseId: 'abd', sets: [{ id: '1', unit: 'lb', left: { reps: 8, weight: 15, done: true }, right: { reps: 10, weight: 15, done: true } }] };
  const today: WorkoutEntry = { id: 't', exerciseId: 'abd', sets: [{ id: '1', unit: 'lb', left: { reps: 9, weight: 15, done: true } }] };
  it('shows "Left +1 rep at 15 lb." and leaves right empty', () => {
    expect(compareSide('left', today, last)).toBe('Left +1 rep at 15 lb.');
    expect(compareSide('right', today, last)).toBeNull();
  });
  it('an unlogged side is never counted as zero', () => {
    const abd = ex({ id: 'abd', type: 'single' });
    const w = wk({ entries: [today] });
    expect(findLastSession('abd', [w], { side: 'right' })).toBeNull();
    const pb = personalBests(abd, [w]);
    expect(pb.map((r) => r.label)).toEqual(['Left side best']);
  });
  it('targets per side use that side only', () => {
    const abd = ex({ id: 'abd', type: 'single' });
    const easy = { ...last, sets: [{ ...last.sets[0], left: { ...last.sets[0].left!, effort: 'easy' as const } }] };
    expect(suggestTarget(abd, easy, 'left')!.plan.reps).toEqual([9]);
    expect(suggestTarget(abd, easy, 'right')!.plan.reps).toEqual([11]);
  });
});

describe('machine settings', () => {
  it('are never ranked as weight', () => {
    const dl = ex({ id: 'dl', name: 'Machine deadlift', unit: 'setting' });
    const w = wk({ entries: [{ id: 'e', exerciseId: 'dl', setup: { machine: 'Deadlift machine' }, sets: [
      { id: '1', done: true, unit: 'setting', weight: 16, reps: 10 },
      { id: '2', done: true, unit: 'lb', weight: 115, reps: 5 },
    ] }] });
    const pb = personalBests(dl, [w]);
    expect(pb.map((r) => r.value).sort()).toEqual(['10 reps at setting 16 (Deadlift machine)', '115 lb × 5']);
  });
});

describe('assisted exercises', () => {
  it('less assistance for same reps is progress; both changing shows side by side', () => {
    const last = { id: '1', reps: 5, weight: 20, unit: 'lb' as const, bwMode: 'assisted' as const };
    expect(compareAssisted({ ...last, weight: 15 }, last)).toBe('Progress: 5 reps with 5 lb less assistance.');
    expect(compareAssisted({ ...last, weight: 15, reps: 4 }, last)).toContain('Today 4 reps');
  });
});
