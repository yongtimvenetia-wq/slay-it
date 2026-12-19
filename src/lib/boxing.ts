// Guided boxing: plans, combos and the words the voice says. Pure functions,
// so the timing and combo rules can be tested without a phone.

export type Focus = 'cardio' | 'technique' | 'power' | 'defense';
export type Pace = 'easy' | 'medium' | 'fast';
export type Move = 1 | 2 | 3 | 4 | 5 | 6 | 'SL' | 'SR' | 'RL' | 'RR' | 'D';

export const WORK_SEC = 60;
export const REST_SEC = 30;
export const READY_SEC = 6;

export const LENGTHS: { min: number; label: string; sub: string }[] = [
  { min: 5, label: '5 min', sub: 'Warm-up' },
  { min: 7, label: '7 min', sub: 'Intense' },
  { min: 10, label: '10 min', sub: 'Longer' },
  { min: 15, label: '15 min', sub: 'Endurance' },
];

export const FOCUSES: { v: Focus; label: string; sub: string }[] = [
  { v: 'cardio', label: 'Cardio', sub: 'Quick, simple combos and speed bursts' },
  { v: 'technique', label: 'Technique', sub: 'Slower, longer combos to practise form' },
  { v: 'power', label: 'Power', sub: 'Short, hard combos with more time between' },
  { v: 'defense', label: 'Defense', sub: 'Slips, rolls and ducks mixed with punches' },
];

export const PACES: { v: Pace; label: string }[] = [
  { v: 'easy', label: 'Easy' },
  { v: 'medium', label: 'Medium' },
  { v: 'fast', label: 'Fast' },
];

/** Rounds of 1 min work + 30 s rest that best fit the chosen length. */
export function roundsFor(minutes: number): number {
  return Math.max(1, Math.round((minutes * 60 + REST_SEC) / (WORK_SEC + REST_SEC)));
}

export interface Segment {
  kind: 'ready' | 'work' | 'rest';
  round: number; // the round this belongs to (rest = rest before `round`)
  start: number; // seconds from the beginning
  dur: number;
}

export function buildSegments(rounds: number): Segment[] {
  const out: Segment[] = [{ kind: 'ready', round: 1, start: 0, dur: READY_SEC }];
  let t = READY_SEC;
  for (let r = 1; r <= rounds; r++) {
    if (r > 1) { out.push({ kind: 'rest', round: r, start: t, dur: REST_SEC }); t += REST_SEC; }
    out.push({ kind: 'work', round: r, start: t, dur: WORK_SEC });
    t += WORK_SEC;
  }
  return out;
}

export const totalSec = (segs: Segment[]) => { const l = segs[segs.length - 1]; return l.start + l.dur; };

export function segmentAt(segs: Segment[], t: number): { seg: Segment; index: number; left: number } | null {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (t < s.start + s.dur) return { seg: s, index: i, left: s.start + s.dur - t };
  }
  return null;
}

/** Work rounds finished by time t (a round counts once it is over). */
export function roundsDone(segs: Segment[], t: number): number {
  return segs.filter((s) => s.kind === 'work' && t >= s.start + s.dur).length;
}
/** Seconds of punching done by time t. */
export function workSecDone(segs: Segment[], t: number): number {
  return segs.filter((s) => s.kind === 'work').reduce((a, s) => a + Math.max(0, Math.min(s.dur, t - s.start)), 0);
}

// ---------- Combos ----------
// Defense moves are said in full so you always know which way to go.

const C = (s: string): Move[] => s.split(' ').map((x) => (/^\d$/.test(x) ? (Number(x) as Move) : (x as Move)));

const BASIC = ['1', '1 1', '1 2', '2', '1 2 1', '1 1 2', '3', '1 2 3'].map(C);
const LISTS: Record<Focus, Move[][]> = {
  cardio: ['1 2', '1 2 3', '1 1 2', '1 2 1 2', '2 3 2', '3 4', '1 2 3 2', '5 6', '1 2 5 6', '1 2 3 4', '1 6 3 2', '1 1 2 3'].map(C),
  technique: ['1 2 3 2', '1 2 SL', '1 2 SR 2', '1 2 3 RR', 'SL 3 2', '1 6 3 2', '1 2 5 2', '3 2 3', '1 1 2 3 2', '2 3 2 RL 2', '1 2 3 4 5 6', 'SR 2 3 2'].map(C),
  power: ['2', '3', '1 2', '2 3', '3 2', '6 3', '2 3 2', '5 2', '1 6', '3 3', '2 5 2', '1 2 3'].map(C),
  defense: ['1 2 SL', '1 2 SR', 'SL SR 1 2', '1 D 1 2', '1 2 3 RR', 'RL 3 2', '2 RR 2 3', 'SR 2 3', 'D 3 2', '1 2 SL 2', 'RL RR 1 2', '1 SR 2 SL 3'].map(C),
};

const hasDefense = (c: Move[]) => c.some((m) => typeof m === 'string');

/**
 * Pick the next combo. Warm-ups stay simple. Combos get a bit longer as the
 * rounds go on. Outside Defense focus, slips and rolls come up only now and then.
 */
export function pickCombo(focus: Focus, opts: { warmup: boolean; round: number; rounds: number; last?: Move[] }, rand: () => number = Math.random): Move[] {
  let pool = opts.warmup ? [...(focus === 'defense' ? BASIC.slice(2, 5) : BASIC), ...LISTS[focus].filter((c) => c.length <= 3 && (!hasDefense(c) || focus === 'defense'))] : LISTS[focus];
  if (!opts.warmup) {
    // Unlock longer combos as the workout goes on.
    const progress = opts.rounds <= 1 ? 1 : (opts.round - 1) / (opts.rounds - 1);
    const maxLen = 3 + Math.round(progress * 3);
    pool = pool.filter((c) => c.length <= maxLen);
  }
  if (focus !== 'defense' && focus !== 'technique' && !opts.warmup) {
    // Keep defense rare outside Defense and Technique.
    if (rand() > 0.15) pool = pool.filter((c) => !hasDefense(c));
  }
  if (opts.last) {
    const key = opts.last.join(' ');
    const others = pool.filter((c) => c.join(' ') !== key);
    if (others.length) pool = others;
  }
  return pool[Math.floor(rand() * pool.length)] ?? [1, 2];
}

const NAMES: Record<string, string> = {
  1: 'Jab', 2: 'Cross', 3: 'Lead hook', 4: 'Rear hook', 5: 'Lead uppercut', 6: 'Rear uppercut',
  SL: 'Slip left', SR: 'Slip right', RL: 'Roll left', RR: 'Roll right', D: 'Duck',
};

export const moveName = (m: Move) => NAMES[String(m)];
export const moveLabel = (m: Move) => (typeof m === 'number' ? String(m) : NAMES[m]);

/** What the voice says: punches by number, defense in full, e.g. "1, 2, 3, slip left". */
export function speakCombo(c: Move[]): string {
  return c.map((m) => (typeof m === 'string' ? NAMES[m].toLowerCase() : String(m))).join(', ');
}

/** Seconds from one call to the next: time to hear it, throw it, and reset. */
export function comboGapSec(c: Move[], pace: Pace, focus: Focus): number {
  const words = speakCombo(c).split(/[ ,]+/).filter(Boolean).length;
  const hear = 0.35 * words + 0.3;
  const perMove = { easy: 0.75, medium: 0.55, fast: 0.4 }[pace];
  const reset = { easy: 1.8, medium: 1.1, fast: 0.5 }[pace] + (focus === 'power' ? 1 : 0);
  return hear + perMove * c.length + reset;
}

/** Recorded clip names for a combo: "n1", "n2", "SL"… */
export const comboClips = (c: Move[]) => c.map((m) => (typeof m === 'number' ? `n${m}` : m)) as ('n1' | 'n2' | 'n3' | 'n4' | 'n5' | 'n6' | 'SL' | 'SR' | 'RL' | 'RR' | 'D')[];
