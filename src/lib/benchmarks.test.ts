import { describe, expect, it } from 'vitest';
import { ageMultiple, ageOn, compare, weightOn } from './benchmarks';
import type { Exercise, Profile, Workout, WorkoutEntry } from './types';

const ex = (p: Partial<Exercise>): Exercise => ({
  id: 'e', name: 'x', type: 'strength', primaryMuscles: [], secondaryMuscles: [], unit: 'lb', loadMode: 'total', createdAt: 0, updatedAt: 0, ...p,
});
const day = new Date(2026, 11, 18, 10).getTime();
const wk: Workout = { id: 'w', startedAt: day, status: 'finished', pauses: [], entries: [], lastActivityAt: 0, updatedAt: 0 };
const entry = (sets: WorkoutEntry['sets']): WorkoutEntry => ({ id: 'n', exerciseId: 'e', sets });
const prof = (p: Partial<Profile> = {}): Profile => ({
  compare: true, birth: '1991-03', sex: 'female',
  weights: [{ id: 'a', date: new Date(2026, 10, 1).getTime(), value: 130, unit: 'lb' }], ...p,
});

describe('profile', () => {
  it('works out age from birth month', () => {
    expect(ageOn({ birth: '1991-03' }, day)).toBe(35);
    expect(ageOn({ birth: '1991-12' }, new Date(2026, 10, 1).getTime())).toBe(34);
  });
  it('uses the weight logged on or before the workout', () => {
    const p = prof({ weights: [
      { id: 'a', date: new Date(2026, 10, 1).getTime(), value: 130, unit: 'lb' },
      { id: 'b', date: new Date(2026, 11, 20).getTime(), value: 140, unit: 'lb' },
    ] });
    expect(weightOn(p, day)?.lb).toBe(130);
  });
  it('age multiple starts at 40', () => {
    expect(ageMultiple(35)).toBe(1);
    expect(ageMultiple(50)).toBeCloseTo(1.13);
  });
});

describe('benchmarks', () => {
  it('rates knee push-ups for women by age band', () => {
    const r = compare(entry([{ id: 's', done: true, reps: 21 }]), ex({ name: 'Knee push-ups', type: 'bodyweight' }), wk, prof());
    expect(r.ok && r.level).toBe('Very good'); // women 30-39: 20-26
  });
  it('does not rate full push-ups against the women\'s knee push-up norms', () => {
    const r = compare(entry([{ id: 's', done: true, reps: 21 }]), ex({ name: 'Push-ups', type: 'bodyweight' }), wk, prof());
    expect(r.ok).toBe(false);
  });
  it('rates bench press from the best set without counting warm-ups', () => {
    // 130 lb woman: Intermediate from 102. 85 x 6 -> ~102 estimated.
    const r = compare(entry([
      { id: 'w', warmup: true, done: true, reps: 5, weight: 120, unit: 'lb' },
      { id: 's', done: true, reps: 6, weight: 85, unit: 'lb' },
    ]), ex({ name: 'Bench press' }), wk, prof());
    expect(r.ok && r.level).toBe('Intermediate');
  });
  it('says no matching benchmark for machines', () => {
    const r = compare(entry([{ id: 's', done: true, reps: 10, weight: 100, unit: 'lb' }]), ex({ name: 'Hip abduction machine' }), wk, prof());
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/No matching benchmark yet/);
  });
  it('asks for a weigh-in when none is logged', () => {
    const r = compare(entry([{ id: 's', done: true, reps: 5, weight: 100, unit: 'lb' }]), ex({ name: 'Deadlift' }), wk, prof({ weights: [] }));
    expect(!r.ok && r.fix).toBe('weight');
  });
  it('halves a total for the per-dumbbell chart', () => {
    // 130 lb woman: Intermediate from 32 per hand. 60 total x 1 = 30 per hand -> Novice.
    const r = compare(entry([{ id: 's', done: true, reps: 1, weight: 60, unit: 'lb' }]), ex({ name: 'Dumbbell shoulder press', loadMode: 'total' }), wk, prof());
    expect(r.ok && r.level).toBe('Novice');
  });
});
