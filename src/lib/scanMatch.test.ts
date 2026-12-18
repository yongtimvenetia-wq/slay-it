import { describe, expect, it } from 'vitest';
import { suggestFromText, words } from './scanMatch';
import { seedExercises } from './seed';

const mine = seedExercises();
const top = (text: string) => suggestFromText(text, mine)[0];
const names = (s: ReturnType<typeof top>, i = 0) => s.options[i].candidates.map((c) => c.existing?.name ?? `new:${c.template?.name}`);

describe('machine label matching', () => {
  it('reads a leg press plate and asks one leg or both, reusing your exercises', () => {
    const s = top('LIFE FITNESS\nSEATED LEG PRESS\n1. Adjust seat');
    expect(s.key).toBe('leg-press');
    expect(s.question).toBe('One leg or both?');
    expect(names(s, 0)).toEqual(['Leg press']);
    expect(names(s, 1)).toEqual(['Single-leg press']);
  });

  it('copes with OCR typos and words run together', () => {
    expect(top('HlP ABDUCT0R').key).toBe('hip-abduction');
    expect(top('LATPULLDOWN').key).toBe('lat-pulldown');
    expect(top('Leg Extensi0n').key).toBe('leg-extension');
  });

  it('offers your lying single-leg abduction for one leg', () => {
    const s = top('Hip Abduction');
    expect(names(s, 1)).toEqual(['Lying single-leg hip abduction']);
    expect(names(s, 0)).toEqual(['Hip abduction machine']);
  });

  it('asks which movement at a cable station', () => {
    const s = top('Dual Adjustable Pulley');
    expect(s.key).toBe('cable');
    expect(s.options.map((o) => o.label)).toContain('Glute kickback');
    expect(names(s, 0)).toEqual(['Cable glute kickback']);
    expect(names(s, 1)).toEqual(['Overhead cable triceps extension with rope']);
  });

  it('suggests a new exercise when you have none for that machine', () => {
    const s = top('CALF RAISE');
    expect(names(s)).toEqual(['new:Calf raise machine']);
  });

  it('chest press ranks above shoulder press for a chest press label, and shoulder press is offered as another possibility only if read', () => {
    const r = suggestFromText('CHEST PRESS', mine);
    expect(r[0].key).toBe('chest-press');
    expect(r.find((x) => x.key === 'shoulder-press')).toBeUndefined();
  });

  it('matches a machine nickname you gave', () => {
    const custom = [...mine, { ...mine[0], id: 'c1', name: 'Kickstand RDL', setup: { machine: 'Panatta glute station' } }];
    const r = suggestFromText('PANATTA', custom);
    expect(r[0].title).toBe('Kickstand RDL');
  });

  it('returns nothing for unreadable text', () => {
    expect(suggestFromText('~~ |! ..', mine)).toEqual([]);
    expect(suggestFromText('qzx vbn wqp', mine)).toEqual([]);
    expect(words('A |b')).toEqual([]);
  });
});
