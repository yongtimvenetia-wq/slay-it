import { describe, expect, it } from 'vitest';
import { buildSegments, comboGapSec, comboLength, pickCombo, roundsDone, roundsFor, segmentAt, speakCombo, totalSec, workSecDone } from './boxing';

describe('guided boxing', () => {
  it('fits 1 min on / 30 s off rounds to each length', () => {
    expect([5, 7, 10, 15].map(roundsFor)).toEqual([4, 5, 7, 10]);
  });
  it('builds ready, work and rest segments in order', () => {
    const s = buildSegments(3);
    expect(s.map((x) => x.kind)).toEqual(['ready', 'work', 'rest', 'work', 'rest', 'work']);
    expect(totalSec(s)).toBe(6 + 60 * 3 + 30 * 2);
    expect(segmentAt(s, 70)!.seg.kind).toBe('rest');
    expect(segmentAt(s, 1000)).toBeNull();
  });
  it('counts finished rounds and punching time', () => {
    const s = buildSegments(3);
    expect(roundsDone(s, 66)).toBe(1);
    expect(roundsDone(s, 100)).toBe(1);
    expect(workSecDone(s, 100 + 40)).toBe(60 + 44);
  });
  it('says punches by number and defense moves in full', () => {
    expect(speakCombo([1, 2, 3, 'SL', 'RR'])).toBe('1, 2, 3, slip left, roll right');
  });
  it('starts shorter and builds to longer combos, with long ones mixed in', () => {
    const lens = (round: number, rounds = 5, focus: 'cardio' | 'technique' | 'power' | 'defense' = 'cardio') =>
      Array.from({ length: 400 }, () => pickCombo(focus, { warmup: false, round, rounds }).length);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(Math.min(...lens(1))).toBeGreaterThanOrEqual(2);
    expect(Math.max(...lens(1))).toBeLessThanOrEqual(4);
    expect(Math.min(...lens(5))).toBeGreaterThanOrEqual(4);
    expect(Math.max(...lens(5))).toBe(7);
    expect(avg(lens(5))).toBeGreaterThan(avg(lens(3)));
    expect(avg(lens(3))).toBeGreaterThan(avg(lens(1)));
    expect(lens(3).filter((n) => n >= 4).length).toBeGreaterThan(100);
  });
  it('makes different combos every time', () => {
    const seen = new Set(Array.from({ length: 200 }, () => pickCombo('cardio', { warmup: false, round: 4, rounds: 5 }).join(' ')));
    expect(seen.size).toBeGreaterThan(60);
    const last = pickCombo('power', { warmup: false, round: 2, rounds: 5 });
    for (let i = 0; i < 50; i++) expect(pickCombo('power', { warmup: false, round: 2, rounds: 5, last }).join()).not.toBe(last.join());
  });
  it('keeps defense rare outside Defense focus, and none in a cardio warm-up', () => {
    const share = (focus: 'cardio' | 'defense') => {
      const cs = Array.from({ length: 500 }, () => pickCombo(focus, { warmup: false, round: 3, rounds: 5 }));
      return cs.filter((c) => c.some((m) => typeof m === 'string')).length / cs.length;
    };
    expect(share('cardio')).toBeLessThan(0.25);
    expect(share('defense')).toBeGreaterThan(0.5);
    for (let i = 0; i < 200; i++) expect(pickCombo('cardio', { warmup: true, round: 1, rounds: 4 }).some((m) => typeof m === 'string')).toBe(false);
  });
  it('never puts two defensive moves in a row', () => {
    for (let i = 0; i < 500; i++) {
      const c = pickCombo('defense', { warmup: false, round: 5, rounds: 5 });
      for (let j = 1; j < c.length; j++) expect(typeof c[j] === 'string' && typeof c[j - 1] === 'string').toBe(false);
    }
  });
  it('easy pace calls a short combo about every 4 to 5 seconds', () => {
    const g = comboGapSec([1, 2], 'easy', 'cardio');
    expect(g).toBeGreaterThan(3.5);
    expect(g).toBeLessThan(5.5);
    expect(comboGapSec([1, 2], 'fast', 'cardio')).toBeLessThan(g);
  });
});

import clips from './voice-clips.json';
import { comboClips } from './boxing';
describe('voice clips', () => {
  it('has a recorded clip for every move and round', () => {
    for (const k of comboClips([1, 2, 3, 4, 5, 6, 'SL', 'SR', 'RL', 'RR', 'D'])) expect(clips).toHaveProperty(k);
    for (let r = 1; r <= roundsFor(15); r++) expect(clips).toHaveProperty(`round${r}`);
  });
});

import { buildQuickCardio, drillCombo } from './boxing';
describe('quick cardio', () => {
  it('is 5 minutes: three cycles of 30 second blocks with a 15 second rest every 2 minutes', () => {
    const s = buildQuickCardio();
    expect(totalSec(s) - s[0].dur).toBe(300);
    expect(s.filter((x) => x.kind === 'rest').map((x) => [x.start - s[0].dur, x.dur])).toEqual([[120, 15], [255, 15]]);
    expect(s.filter((x) => x.kind === 'work').map((x) => x.drill)).toEqual(['straight', 'hook', 'upper', 'straight', 'hook', 'upper', 'straight', 'hook', 'upper']);
    expect(drillCombo('hook')).toEqual([3, 4]);
  });
});
