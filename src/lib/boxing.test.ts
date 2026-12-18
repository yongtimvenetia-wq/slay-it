import { describe, expect, it } from 'vitest';
import { buildSegments, comboGapSec, pickCombo, roundsDone, roundsFor, segmentAt, speakCombo, totalSec, workSecDone } from './boxing';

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
  it('says defense moves in full and names punches when asked', () => {
    expect(speakCombo([1, 2, 3, 'SL', 'RR'], true)).toBe('1, 2, 3 hook, slip left, roll right');
    expect(speakCombo([1, 2, 3], false)).toBe('1, 2, 3');
  });
  it('keeps warm-ups short and avoids repeating the same combo', () => {
    let r = 0.1;
    const rand = () => { r = (r * 9301 + 0.49297) % 1; return r; };
    for (let i = 0; i < 200; i++) {
      const c = pickCombo('cardio', { warmup: true, round: 1, rounds: 4 }, rand);
      expect(c.length).toBeLessThanOrEqual(3);
      expect(c.some((m) => typeof m === 'string')).toBe(false);
    }
    const last = pickCombo('power', { warmup: false, round: 2, rounds: 5 }, rand);
    for (let i = 0; i < 50; i++) expect(pickCombo('power', { warmup: false, round: 2, rounds: 5, last }, rand).join()).not.toBe(last.join());
  });
  it('easy pace calls a short combo about every 4 to 5 seconds', () => {
    const g = comboGapSec([1, 2], 'easy', 'cardio', true);
    expect(g).toBeGreaterThan(3.5);
    expect(g).toBeLessThan(5.5);
    expect(comboGapSec([1, 2], 'fast', 'cardio', true)).toBeLessThan(g);
  });
});
