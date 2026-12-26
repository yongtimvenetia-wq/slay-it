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

export type Drill = 'straight' | 'hook' | 'upper';

export interface Segment {
  kind: 'ready' | 'work' | 'rest';
  drill?: Drill; // Quick cardio: which punches this block uses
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

// ---------- Quick cardio ----------
// 5 minutes: 30 seconds each of straights, hooks and uppercuts on repeat
// (three times through), with a 15 second rest after every 2 minutes.

export const QUICK_BLOCK_SEC = 30;
export const QUICK_BLOCKS = 9;
export const QUICK_REST_SEC = 15;
const QUICK_REST_AFTER = 4; // blocks between rests (2 minutes)
const QUICK_ORDER: Drill[] = ['straight', 'hook', 'upper'];
export const DRILL_LABEL: Record<Drill, string> = { straight: 'Straights', hook: 'Hooks', upper: 'Uppercuts' };
export const drillCombo = (d: Drill): Move[] => (d === 'straight' ? [1, 2] : d === 'hook' ? [3, 4] : [5, 6]);

export function buildQuickCardio(): Segment[] {
  const out: Segment[] = [{ kind: 'ready', round: 1, start: 0, dur: READY_SEC }];
  let t = READY_SEC;
  for (let i = 0; i < QUICK_BLOCKS; i++) {
    if (i > 0 && i % QUICK_REST_AFTER === 0) { out.push({ kind: 'rest', round: i + 1, start: t, dur: QUICK_REST_SEC }); t += QUICK_REST_SEC; }
    out.push({ kind: 'work', round: i + 1, start: t, dur: QUICK_BLOCK_SEC, drill: QUICK_ORDER[i % QUICK_ORDER.length] });
    t += QUICK_BLOCK_SEC;
  }
  return out;
}

/** Seconds between "1, 2" style calls during a Quick cardio block. */
export const quickGapSec = (pace: Pace) => ({ easy: 2.2, medium: 1.7, fast: 1.3 })[pace];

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

// Combos are built fresh each time from simple boxing rules, so no two
// workouts are the same: punches mostly alternate lead and rear hands, slips
// and rolls set up a punch from the loaded side, and combos grow longer as
// the workout goes on.

type Punch = 1 | 2 | 3 | 4 | 5 | 6;
type Defense = 'SL' | 'SR' | 'RL' | 'RR' | 'D';
const isLead = (p: Punch) => p % 2 === 1;

// How likely each punch is for each focus.
const PUNCH_WEIGHTS: Record<Focus, Record<Punch, number>> = {
  cardio: { 1: 5, 2: 5, 3: 3, 4: 2, 5: 1, 6: 1 },
  technique: { 1: 4, 2: 4, 3: 3, 4: 2, 5: 2, 6: 2 },
  power: { 1: 2, 2: 5, 3: 4, 4: 3, 5: 2, 6: 3 },
  defense: { 1: 4, 2: 4, 3: 3, 4: 2, 5: 1, 6: 1 },
};
// Chance that a step is a slip, roll or duck instead of a punch.
const DEFENSE_CHANCE: Record<Focus, number> = { cardio: 0.04, technique: 0.12, power: 0.04, defense: 0.32 };
// After a defensive move, the punch that naturally follows.
const AFTER_DEFENSE: Record<Defense, Punch[]> = {
  SL: [3, 2, 5], SR: [2, 1, 6], RL: [3, 4], RR: [4, 3], D: [3, 4, 5, 6],
};
const DEFENSES: Defense[] = ['SL', 'SR', 'RL', 'RR', 'D'];

function weighted<T>(items: [T, number][], rand: () => number): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let r = rand() * total;
  for (const [v, w] of items) { r -= w; if (r <= 0) return v; }
  return items[items.length - 1][0];
}

/** Shortest and longest combo for this point in the workout. */
export function comboLength(focus: Focus, opts: { warmup: boolean; round: number; rounds: number }): [number, number] {
  const p = opts.rounds <= 1 ? 1 : (opts.round - 1) / (opts.rounds - 1);
  let [lo, hi] = p < 0.34 ? [2, 4] : p < 0.67 ? [3, 5] : [4, 6];
  if (opts.warmup) { lo = Math.min(lo, 3); hi = Math.min(hi, 5); }
  if (focus === 'technique' && p >= 0.67 && !opts.warmup) hi = 7;
  if (focus === 'power') { lo = Math.max(2, lo - 1); hi = Math.max(3, hi - 1); }
  return [lo, hi];
}

function buildCombo(focus: Focus, len: number, allowDefense: boolean, rand: () => number): Move[] {
  const out: Move[] = [];
  let prev: Move | undefined;
  for (let i = 0; i < len; i++) {
    const last = i === len - 1;
    // A slip or roll can come anywhere except twice in a row, and can end a combo.
    if (allowDefense && typeof prev !== 'string' && i > 0 && rand() < DEFENSE_CHANCE[focus] * (last ? 1.5 : 1)) {
      const d = DEFENSES[Math.floor(rand() * DEFENSES.length)];
      out.push(d); prev = d; continue;
    }
    let options: [Punch, number][];
    if (typeof prev === 'string') {
      options = AFTER_DEFENSE[prev].map((p, j) => [p, 3 - j * 0.8]);
    } else if (prev === undefined) {
      // Most combos open with the jab.
      options = ([1, 2, 3, 5] as Punch[]).map((p) => [p, p === 1 ? 7 : PUNCH_WEIGHTS[focus][p]]);
    } else {
      // Mostly switch hands. A double jab is fine; other repeats are rare.
      options = ([1, 2, 3, 4, 5, 6] as Punch[]).map((p) => {
        let w = PUNCH_WEIGHTS[focus][p];
        if (isLead(p) === isLead(prev as Punch)) w *= p === 1 && prev === 1 && i === 1 ? 0.6 : 0.12;
        return [p, w];
      });
    }
    const pick = weighted(options, rand);
    out.push(pick); prev = pick;
  }
  return out;
}

/**
 * Make the next combo. Every call builds a new one, so workouts change each
 * time. Combos start short and get longer as the rounds go on. Outside Defense
 * focus, slips and rolls come up only now and then.
 */
export function pickCombo(focus: Focus, opts: { warmup: boolean; round: number; rounds: number; last?: Move[] }, rand: () => number = Math.random): Move[] {
  const [lo, hi] = comboLength(focus, opts);
  const allowDefense = !opts.warmup || focus === 'defense';
  let c: Move[] = [1, 2];
  for (let tries = 0; tries < 6; tries++) {
    // Now and then, throw in an extra-long combo to keep things interesting.
    const long = opts.round > 1 && rand() < 0.15;
    const len = long ? Math.min(hi + 1, 7) : lo + Math.floor(rand() * (hi - lo + 1));
    c = buildCombo(focus, len, allowDefense, rand);
    if (!opts.last || c.join(' ') !== opts.last.join(' ')) break;
  }
  return c;
}

const NAMES: Record<string, string> = {
  1: 'Jab', 2: 'Cross', 3: 'Lead hook', 4: 'Rear hook', 5: 'Lead uppercut', 6: 'Rear uppercut',
  SL: 'Slip left', SR: 'Slip right', RL: 'Roll left', RR: 'Roll right', D: 'Duck',
};

export const moveName = (m: Move) => NAMES[String(m)];
const SHORT: Record<string, string> = { SL: 'Slip ←', SR: 'Slip →', RL: 'Roll ←', RR: 'Roll →', D: 'Duck ↓' };
/** Short on-screen label, so every combo tile can be the same size. */
export const moveLabel = (m: Move) => (typeof m === 'number' ? String(m) : SHORT[m]);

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
