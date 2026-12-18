// Peer comparisons. A level is shown only when a published source covers the
// exact exercise, test method and comparison group. Everything else says
// "No matching benchmark yet". Labels are the source's own.
import type { Exercise, Profile, SetEntry, Workout, WorkoutEntry } from './types';
import { workingSets } from './logic';

export interface BenchOk {
  ok: true;
  level: string;
  levelIndex: number; // 0 = lowest band
  levels: string[];
  next?: string;
  basis: string; // what from the workout was used, in plain words
  source: string;
  sourceUrl: string;
  measured: string;
  fields: string;
  how: string;
  caveat?: string;
}
export interface BenchNone {
  ok: false;
  reason: string;
  fix?: 'profile' | 'weight';
}
export type BenchResult = BenchOk | BenchNone;

// ---------- profile helpers ----------

export function ageOn(profile: Profile | undefined, at: number): number | undefined {
  if (!profile?.birth) return undefined;
  const [y, m] = profile.birth.split('-').map(Number);
  if (!y || !m) return undefined;
  const d = new Date(at);
  let age = d.getFullYear() - y;
  if (d.getMonth() + 1 < m) age -= 1; // birthday month not reached yet
  return age;
}

/** Body weight in lb recorded for that day: the latest entry on or before it,
 *  otherwise the earliest entry after it (flagged as not dated for that day). */
export function weightOn(profile: Profile | undefined, at: number): { lb: number; date: number; exact: boolean } | undefined {
  const ws = (profile?.weights ?? []).filter((w) => w.value > 0).sort((a, b) => a.date - b.date);
  if (!ws.length) return undefined;
  const endOfDay = new Date(at); endOfDay.setHours(23, 59, 59, 999);
  const before = ws.filter((w) => w.date <= endOfDay.getTime());
  const w = before.length ? before[before.length - 1] : ws[0];
  return { lb: w.unit === 'kg' ? w.value * 2.20462 : w.value, date: w.date, exact: before.length > 0 };
}

// ---------- sources ----------

const CSEP = {
  source: 'Canadian Society for Exercise Physiology, CSEP-PATH Resource Manual (2nd ed., 2019)',
  sourceUrl: 'https://csep.ca/',
  levels: ['Needs improvement', 'Fair', 'Good', 'Very good', 'Excellent'],
};
// Minimum reps for Fair, Good, Very good, Excellent by age band.
const CSEP_PUSHUPS: Record<'male' | 'female', [number, number, [number, number, number, number]][]> = {
  male: [
    [20, 29, [17, 22, 29, 36]],
    [30, 39, [12, 17, 22, 30]],
    [40, 49, [10, 13, 17, 25]],
    [50, 59, [7, 10, 13, 21]],
    [60, 69, [5, 8, 11, 18]],
  ],
  female: [
    [20, 29, [10, 15, 21, 30]],
    [30, 39, [8, 13, 20, 27]],
    [40, 49, [5, 11, 15, 24]],
    [50, 59, [2, 7, 11, 21]],
    [60, 69, [2, 5, 12, 17]],
  ],
};

const SL = {
  source: 'Strength Level strength standards (strengthlevel.com)',
  levels: ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'],
  measured: 'About 10.9 million one-rep-max lifts logged by Strength Level users, 2015 to 2026. Levels mean stronger than about 5%, 20%, 50%, 80% and 95% of those lifters.',
};
type Row = [number, number, number, number, number, number]; // bw, then the 5 level thresholds (lb)
interface LiftTable { name: string; url: string; perHand?: boolean; male: Row[]; female: Row[] }

const rows = (s: string): Row[] => s.trim().split(/\s*\n\s*/).map((l) => l.split(',').map(Number) as Row);

const LIFTS: Record<string, LiftTable> = {
  bench: {
    name: 'Bench press', url: 'https://strengthlevel.com/strength-standards/bench-press/lb',
    male: rows(`110,60,90,128,172,221
120,70,102,142,189,240
130,80,114,156,205,258
140,89,125,170,221,276
150,99,137,183,236,292
160,108,148,196,250,308
170,118,158,208,264,324
180,127,169,220,277,339
190,136,179,231,290,353
200,144,189,243,303,367
210,153,199,254,315,380
220,161,208,265,327,394
230,169,218,275,339,406
240,177,227,285,350,419
250,185,236,295,361,431
260,193,244,305,372,442
270,200,253,314,383,454
280,208,261,324,393,465
290,215,269,333,403,476
300,222,278,342,413,487
310,229,285,351,422,497`),
    female: rows(`90,23,44,73,110,152
100,27,50,81,119,163
110,32,56,88,128,173
120,36,61,95,137,183
130,40,67,102,145,192
140,44,72,108,152,201
150,48,77,114,159,209
160,52,82,120,166,217
170,55,86,126,173,224
180,59,91,131,179,232
190,63,95,136,185,238
200,66,99,141,191,245
210,69,103,146,197,251
220,73,107,151,202,258
230,76,111,156,207,264
240,79,115,160,212,269
250,82,119,164,217,275
260,85,122,168,222,280`),
  },
  squat: {
    name: 'Squat', url: 'https://strengthlevel.com/strength-standards/squat/lb',
    male: rows(`110,79,120,172,234,301
120,92,136,192,257,327
130,106,153,211,279,352
140,119,168,229,300,376
150,132,184,247,320,399
160,145,199,265,340,421
170,157,213,282,359,442
180,169,228,298,377,462
190,182,242,314,395,482
200,193,255,329,413,501
210,205,269,344,430,520
220,216,281,359,446,538
230,227,294,373,462,555
240,238,307,387,477,572
250,249,319,401,493,589
260,260,331,414,507,605
270,270,342,427,522,621
280,280,354,440,536,636
290,290,365,452,550,651
300,300,376,465,563,666
310,309,387,477,576,680`),
    female: rows(`90,44,76,118,170,228
100,50,84,129,183,243
110,57,92,139,194,256
120,63,100,148,206,269
130,69,107,157,216,281
140,74,114,165,226,292
150,80,121,174,235,303
160,85,128,181,244,313
170,90,134,189,253,323
180,95,140,196,261,332
190,100,146,203,269,341
200,105,151,209,277,350
210,109,157,216,284,358
220,114,162,222,291,366
230,118,167,228,298,374
240,122,172,234,305,381
250,126,177,239,311,389
260,130,182,245,318,396`),
  },
  deadlift: {
    name: 'Deadlift', url: 'https://strengthlevel.com/strength-standards/deadlift/lb',
    male: rows(`110,101,150,211,283,361
120,116,168,233,308,389
130,131,186,254,332,416
140,146,203,274,355,442
150,160,220,293,377,466
160,174,236,312,398,490
170,188,252,330,419,513
180,201,268,348,438,535
190,214,283,365,458,556
200,227,297,382,476,576
210,239,312,398,494,596
220,252,326,413,512,615
230,263,339,429,529,634
240,275,352,443,545,652
250,287,365,458,561,669
260,298,378,472,577,686
270,309,390,486,592,703
280,320,402,499,607,719
290,330,414,513,622,735
300,341,426,526,636,751
310,351,437,538,650,766`),
    female: rows(`90,59,97,146,205,270
100,67,106,157,218,286
110,74,115,168,231,300
120,80,123,178,242,313
130,87,131,187,253,326
140,93,139,196,264,338
150,99,146,205,274,349
160,105,153,213,283,359
170,110,159,221,292,370
180,115,166,228,301,379
190,121,172,236,309,389
200,126,178,242,317,397
210,130,184,249,325,406
220,135,189,256,332,414
230,140,195,262,339,422
240,144,200,268,346,430
250,148,205,274,353,437
260,153,210,280,359,445`),
  },
  dbShoulder: {
    name: 'Dumbbell shoulder press', url: 'https://strengthlevel.com/strength-standards/dumbbell-shoulder-press/lb', perHand: true,
    male: rows(`110,15,26,41,59,80
120,18,30,46,65,87
130,20,33,50,70,93
140,23,37,54,75,99
150,26,40,59,80,104
160,29,44,63,85,110
170,31,47,67,90,115
180,34,50,71,94,120
190,37,53,74,99,125
200,39,57,78,103,130
210,42,60,82,107,134
220,44,63,85,111,139
230,47,65,88,115,143
240,49,68,92,118,147
250,52,71,95,122,151
260,54,74,98,126,155
270,56,76,101,129,159
280,58,79,104,132,163
290,61,82,107,136,166
300,63,84,110,139,170
310,65,87,113,142,174`),
    female: rows(`90,9,15,25,36,49
100,10,17,27,38,52
110,11,18,28,41,54
120,12,20,30,43,57
130,13,21,32,45,59
140,14,22,33,46,61
150,15,24,35,48,63
160,16,25,36,50,65
170,17,26,38,51,67
180,18,27,39,53,68
190,18,28,40,54,70
200,19,29,41,56,72
210,20,30,43,57,73
220,21,31,44,59,75
230,22,32,45,60,76
240,22,33,46,61,78
250,23,34,47,62,79
260,24,34,48,63,80`),
  },
};

// Masters' Age Multiples ("McCullough numbers"), ages 40 to 80, as published by
// the World Powerlifting Congress. Index 0 = age 40.
const MAM = [1.000, 1.010, 1.020, 1.031, 1.043, 1.055, 1.068, 1.082, 1.097, 1.113, 1.130, 1.147, 1.165, 1.184, 1.204,
  1.225, 1.246, 1.268, 1.291, 1.315, 1.340, 1.366, 1.393, 1.421, 1.450, 1.480, 1.511, 1.543, 1.576, 1.610, 1.645,
  1.681, 1.718, 1.756, 1.795, 1.835, 1.876, 1.918, 1.961, 2.005, 2.050];
export const ageMultiple = (age: number) => (age < 40 ? 1 : MAM[Math.min(age, 80) - 40]);

// ---------- which exercise uses which benchmark ----------

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const KIND: Record<string, string> = {
  'push ups': 'pushups', 'push up': 'pushups', pushups: 'pushups',
  'knee push ups': 'kneePushups', 'knee push up': 'kneePushups',
  'bench press': 'bench', 'barbell bench press': 'bench',
  'back squat': 'squat', squat: 'squat', 'barbell squat': 'squat', 'barbell back squat': 'squat',
  deadlift: 'deadlift', 'barbell deadlift': 'deadlift', 'conventional deadlift': 'deadlift',
  'dumbbell shoulder press': 'dbShoulder',
};
export const benchmarkKind = (ex: Exercise): string | undefined => KIND[norm(ex.name)];
export const hasBenchmark = (ex: Exercise) => !!benchmarkKind(ex);

// ---------- the comparison ----------

const toLb = (s: SetEntry) => (s.weight ?? 0) * (s.unit === 'kg' ? 2.20462 : 1);
const epley = (lb: number, reps: number) => (reps === 1 ? lb : lb * (1 + reps / 30));

function interp(table: Row[], bw: number): number[] | undefined {
  if (bw < table[0][0] || bw > table[table.length - 1][0]) return undefined;
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i], b = table[i + 1];
    if (bw >= a[0] && bw <= b[0]) {
      const t = (bw - a[0]) / (b[0] - a[0] || 1);
      return a.slice(1).map((v, k) => v + (b[k + 1] - v) * t);
    }
  }
  return table[table.length - 1].slice(1);
}

function band(value: number, mins: number[]) {
  let i = 0;
  mins.forEach((m, k) => { if (value >= m) i = k + 1; });
  return i;
}

export function compare(entry: WorkoutEntry, ex: Exercise, w: Workout, profile: Profile | undefined): BenchResult {
  const kind = benchmarkKind(ex);
  if (!kind) return { ok: false, reason: 'No matching benchmark yet.' };
  if (!profile?.compare) return { ok: false, reason: 'Turn on comparisons in Settings to see how you stack up.', fix: 'profile' };
  const age = ageOn(profile, w.startedAt);
  const sex = profile.sex;
  if (age === undefined || !sex) return { ok: false, reason: 'Add your birth month and sex in Settings to compare.', fix: 'profile' };
  const sets = workingSets(entry).filter((s) => !s.left && !s.right);

  if (kind === 'pushups' || kind === 'kneePushups') {
    const wantKind = sex === 'female' ? 'kneePushups' : 'pushups';
    if (kind !== wantKind) {
      return { ok: false, reason: sex === 'female'
        ? 'No matching benchmark yet. The published norms for women use knee push-ups, so full push-ups can\'t be rated fairly. Log Knee push-ups to compare.'
        : 'No matching benchmark yet. The published norms for men use full push-ups.' };
    }
    const reps = Math.max(0, ...sets.filter((s) => !s.bwMode || s.bwMode === 'bodyweight').map((s) => s.reps ?? 0));
    if (!reps) return { ok: false, reason: 'No finished bodyweight set to compare.' };
    const row = CSEP_PUSHUPS[sex].find(([lo, hi]) => age >= lo && age <= hi);
    if (!row) return { ok: false, reason: 'No matching benchmark yet. The published push-up norms cover ages 20 to 69.' };
    const i = band(reps, row[2]);
    return {
      ok: true, level: CSEP.levels[i], levelIndex: i, levels: CSEP.levels, next: CSEP.levels[i + 1],
      basis: `Your best set: ${reps} ${kind === 'kneePushups' ? 'knee push-ups' : 'push-ups'} in a row`,
      source: CSEP.source, sourceUrl: CSEP.sourceUrl,
      measured: 'Canadian adults, grouped by age and sex (CSEP national norms).',
      fields: `Age ${age}, ${sex}`,
      how: `Your most reps in one set, compared with the ${sex === 'female' ? 'women' : 'men'}'s ${row[0]} to ${row[1]} age group. The test counts push-ups in a row until you can't keep good form.`,
      caveat: 'If you stopped before you were tired, your real level may be higher.',
    };
  }

  const table = LIFTS[kind];
  const bw = weightOn(profile, w.startedAt);
  if (!bw) return { ok: false, reason: 'Add your body weight in Settings to compare.', fix: 'weight' };
  const t = interp(table[sex], bw.lb);
  if (!t) return { ok: false, reason: 'No matching benchmark yet. Your body weight is outside the published table.' };
  const perHand = ex.loadMode === 'perHand';
  if (ex.loadMode === 'perSide') return { ok: false, reason: 'No matching benchmark yet. This exercise is logged as plates on one side, and the charts need the total weight with the bar. Switch it to Total weight to compare.' };
  if (!table.perHand && perHand) return { ok: false, reason: 'No matching benchmark yet. The chart is for a barbell, and this exercise is logged per dumbbell.' };
  const cands = sets.filter((s) => s.unit !== 'setting' && (s.weight ?? 0) > 0 && (s.reps ?? 0) >= 1 && (s.reps ?? 0) <= 10);
  if (!cands.length) {
    return { ok: false, reason: sets.some((s) => s.unit === 'setting') ? 'No matching benchmark yet. Machine settings can\'t be compared with weights.' : 'No finished set of 1 to 10 reps with a weight to compare.' };
  }
  const best = cands.map((s) => ({ s, est: epley(table.perHand && !perHand ? toLb(s) / 2 : toLb(s), s.reps!) })).sort((a, b) => b.est - a.est)[0];
  const mult = ageMultiple(age);
  const i = Math.max(0, band(best.est * mult, t) - 1); // the table lists where each level starts
  const u = best.s.unit === 'kg' ? 'kg' : 'lb';
  return {
    ok: true, level: SL.levels[i], levelIndex: i, levels: SL.levels, next: SL.levels[i + 1],
    basis: `Your best set: ${best.s.weight} ${u}${table.perHand ? (perHand ? ' per hand' : ' total') : ''} × ${best.s.reps}`,
    source: `${SL.source}: ${table.name}`, sourceUrl: table.url,
    measured: SL.measured,
    fields: `${sex === 'female' ? 'Female' : 'Male'}, ${Math.round(bw.lb)} lb body weight${bw.exact ? '' : ' (your nearest weigh-in)'}, age ${age}`,
    how: `The standards are for a one-rep max, so the app works out yours from your best set of 10 reps or fewer (Epley formula) without showing it. It's compared with the levels for your sex and body weight.${mult > 1 ? ` The source has no age table, so your result is age-adjusted with the masters' age multiple for ${age} (×${mult.toFixed(3)}, World Powerlifting Congress).` : ' Under 40 no age adjustment is applied, matching the masters\' age multiples used in powerlifting.'}`,
    caveat: 'Based on self-reported lifts from people who log their training, not the general public.',
  };
}

export interface WorkoutBench { entry: WorkoutEntry; ex: Exercise; result: BenchResult }
export function compareWorkout(w: Workout, exMap: Record<string, Exercise>, profile: Profile | undefined): WorkoutBench[] {
  return w.entries
    .filter((e) => exMap[e.exerciseId] && exMap[e.exerciseId].type !== 'cardio' && exMap[e.exerciseId].type !== 'rounds' && workingSets(e).length)
    .map((e) => ({ entry: e, ex: exMap[e.exerciseId], result: compare(e, exMap[e.exerciseId], w, profile) }));
}
