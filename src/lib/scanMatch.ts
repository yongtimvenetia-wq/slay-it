// Turns text read from a photo of a gym machine (its name plate or label)
// into exercise suggestions. Pure logic, no camera or OCR here, so it can be
// tested on its own. Suggestions prefer exercises you already have, and only
// describe a new exercise; nothing is saved until you confirm.

import type { Exercise, ExerciseType, Unit } from './types';

export interface NewExerciseTemplate {
  name: string;
  type: ExerciseType;
  primary: string[];
  secondary?: string[];
  unit?: Unit;
  cardioKind?: Exercise['cardioKind'];
}

export interface Choice {
  label: string;
  /** Which existing exercises count as this choice. */
  match: (name: string) => boolean;
  template: NewExerciseTemplate;
}

export interface MachineKind {
  id: string;
  title: string;
  description: string;
  /** Words printed on the machine. Each phrase is a set of words that must all appear. */
  phrases: string[];
  /** Asked when more than one choice fits, e.g. one leg or both. */
  question?: string;
  choices: Choice[];
}

const has = (...res: RegExp[]) => (n: string) => res.every((r) => r.test(n));
const hasNot = (yes: RegExp, no: RegExp) => (n: string) => yes.test(n) && !no.test(n);
const S = (name: string, primary: string[], secondary?: string[]): NewExerciseTemplate => ({ name, type: 'strength', primary, secondary });
const ONE = (name: string, primary: string[]): NewExerciseTemplate => ({ name, type: 'single', primary });
const CARDIO = (name: string, cardioKind: Exercise['cardioKind']): NewExerciseTemplate => ({ name, type: 'cardio', primary: [], cardioKind });

export const MACHINE_KINDS: MachineKind[] = [
  {
    id: 'leg-press', title: 'Leg press', description: 'Seated sled you push away with your feet.',
    phrases: ['leg press', 'seated leg press', 'horizontal leg press', 'incline leg press'],
    question: 'One leg or both?',
    choices: [
      { label: 'Both legs', match: hasNot(/leg press/, /single|one/), template: S('Leg press', ['Quadriceps', 'Glutes']) },
      { label: 'One leg', match: has(/(single|one).?leg press/), template: ONE('Single-leg press', ['Quadriceps', 'Glutes']) },
    ],
  },
  {
    id: 'hip-abduction', title: 'Hip abduction', description: 'Pads on the outside of your legs; push your legs out to the side.',
    phrases: ['abduction', 'abductor', 'hip abduction', 'outer thigh'],
    question: 'One leg or both?',
    choices: [
      { label: 'Both legs', match: hasNot(/abduct/, /single|one/), template: S('Hip abduction machine', ['Hip abductors']) },
      { label: 'One leg', match: has(/(single|one).?leg/, /abduct/), template: ONE('Lying single-leg hip abduction', ['Hip abductors']) },
    ],
  },
  {
    id: 'hip-adduction', title: 'Hip adduction', description: 'Pads on the inside of your legs; squeeze your legs together.',
    phrases: ['adduction', 'adductor', 'hip adduction', 'inner thigh'],
    choices: [{ label: 'Hip adduction', match: has(/adduct/), template: S('Hip adduction machine', ['Hip adductors']) }],
  },
  {
    id: 'leg-extension', title: 'Leg extension', description: 'Seated; straighten your knees against a pad at your shins.',
    phrases: ['leg extension', 'knee extension', 'leg ext'],
    choices: [{ label: 'Leg extension', match: has(/leg extension/), template: S('Leg extension machine', ['Quadriceps']) }],
  },
  {
    id: 'leg-curl', title: 'Leg curl', description: 'Bend your knees against a pad at your heels.',
    phrases: ['leg curl', 'hamstring curl', 'seated leg curl', 'prone leg curl', 'lying leg curl', 'hamstring'],
    choices: [{ label: 'Leg curl', match: has(/(leg|hamstring) curl/), template: S('Hamstring curl machine', ['Hamstrings']) }],
  },
  {
    id: 'chest-press', title: 'Chest press', description: 'Seated; push handles forward from your chest.',
    phrases: ['chest press', 'incline press', 'decline press', 'converging chest', 'bench press', 'pectoral press'],
    choices: [{ label: 'Chest press', match: has(/chest press/), template: S('Chest press machine', ['Chest'], ['Triceps']) }],
  },
  {
    id: 'shoulder-press', title: 'Shoulder press', description: 'Seated; push handles up overhead.',
    phrases: ['shoulder press', 'overhead press', 'military press', 'converging shoulder'],
    choices: [{ label: 'Shoulder press', match: has(/shoulder press/), template: S('Shoulder press machine', ['Shoulders'], ['Triceps']) }],
  },
  {
    id: 'lat-pulldown', title: 'Lat pulldown', description: 'Seated; pull a bar or handles down toward your chest.',
    phrases: ['pulldown', 'pull down', 'lat pull', 'lat pulldown', 'latissimus', 'front pulldown'],
    choices: [{ label: 'Lat pulldown', match: has(/pull.?down/), template: S('Lat pulldown', ['Lats'], ['Biceps']) }],
  },
  {
    id: 'row', title: 'Seated row', description: 'Seated; pull handles toward your stomach.',
    phrases: ['seated row', 'low row', 'high row', 'mid row', 'row', 'iso row'],
    choices: [{ label: 'Seated row', match: hasNot(/\brow\b/, /rower|rowing/), template: S('Seated cable row', ['Upper back', 'Lats'], ['Biceps']) }],
  },
  {
    id: 'pec-fly', title: 'Pec fly / rear delt', description: 'Arms swing together in front (fly) or apart behind (rear delt).',
    phrases: ['pec fly', 'pectoral fly', 'chest fly', 'pec deck', 'rear delt', 'rear deltoid', 'fly', 'flye'],
    question: 'Which way are you facing?',
    choices: [
      { label: 'Back to the pad (chest fly)', match: has(/(chest|pec).*fl(y|ye)\b/), template: S('Chest fly machine', ['Chest']) },
      { label: 'Facing the pad (rear delt)', match: has(/rear delt/), template: S('Rear delt fly machine', ['Shoulders'], ['Upper back']) },
    ],
  },
  {
    id: 'cable', title: 'Cable station', description: 'Adjustable pulley with handles or a rope.',
    phrases: ['cable', 'crossover', 'cable cross', 'functional trainer', 'dual adjustable pulley', 'pulley', 'cable column', 'adjustable pulley'],
    question: 'Which movement do you plan to do?',
    choices: [
      { label: 'Glute kickback', match: has(/kickback/), template: ONE('Cable glute kickback', ['Glutes']) },
      { label: 'Overhead triceps (rope)', match: has(/tricep/, /overhead|rope/), template: S('Overhead cable triceps extension with rope', ['Triceps']) },
      { label: 'Triceps pushdown', match: has(/tricep/, /push.?down/), template: S('Cable triceps pushdown', ['Triceps']) },
      { label: 'Lat pulldown', match: has(/pull.?down/), template: S('Lat pulldown', ['Lats'], ['Biceps']) },
      { label: 'Row', match: has(/cable row/), template: S('Seated cable row', ['Upper back', 'Lats'], ['Biceps']) },
      { label: 'Biceps curl', match: has(/cable.*curl|curl.*cable/), template: S('Cable biceps curl', ['Biceps']) },
    ],
  },
  {
    id: 'assisted', title: 'Assisted pull-up / dip', description: 'Kneel or stand on a pad that helps lift you.',
    phrases: ['assisted', 'assist', 'chin dip', 'dip chin', 'gravitron', 'chin assist', 'assisted chin', 'assisted dip'],
    question: 'Pull-ups or dips?',
    choices: [
      { label: 'Pull-ups', match: has(/assist/, /pull|chin/), template: { name: 'Assisted pull-up machine', type: 'bodyweight', primary: ['Lats'], secondary: ['Biceps'] } },
      { label: 'Dips', match: has(/assist/, /dip/), template: { name: 'Assisted dip machine', type: 'bodyweight', primary: ['Triceps', 'Chest'] } },
    ],
  },
  {
    id: 'glute', title: 'Glute machine', description: 'Hip thrust or kickback machine for the glutes.',
    phrases: ['glute', 'hip thrust', 'glute drive', 'glute bridge', 'kickback', 'glute kickback', 'glute ham'],
    question: 'Which movement?',
    choices: [
      { label: 'Hip thrust', match: has(/hip thrust|glute (drive|bridge)/), template: S('Hip thrust', ['Glutes']) },
      { label: 'Kickback', match: has(/kickback/), template: ONE('Glute kickback machine', ['Glutes']) },
    ],
  },
  {
    id: 'deadlift', title: 'Deadlift machine', description: 'Lift handles from the floor by standing up tall.',
    phrases: ['deadlift', 'dead lift', 'ground base'],
    choices: [{ label: 'Deadlift', match: has(/dead.?lift/), template: S('Machine deadlift', ['Glutes', 'Hamstrings']) }],
  },
  {
    id: 'hack-squat', title: 'Squat machine', description: 'Hack squat, pendulum or V-squat with shoulder pads.',
    phrases: ['hack squat', 'hack', 'pendulum', 'v squat', 'belt squat', 'squat'],
    choices: [{ label: 'Squat machine', match: has(/squat/), template: S('Hack squat machine', ['Quadriceps', 'Glutes']) }],
  },
  {
    id: 'smith', title: 'Smith machine', description: 'Barbell that runs on fixed rails.',
    phrases: ['smith', 'smith machine'],
    choices: [{ label: 'Smith machine squat', match: has(/smith/), template: S('Smith machine squat', ['Quadriceps', 'Glutes']) }],
  },
  {
    id: 'calf', title: 'Calf raise', description: 'Rise up onto your toes against resistance.',
    phrases: ['calf', 'calf raise', 'calf extension', 'standing calf', 'seated calf'],
    choices: [{ label: 'Calf raise', match: has(/calf/), template: S('Calf raise machine', ['Calves']) }],
  },
  {
    id: 'triceps', title: 'Triceps machine', description: 'Seated triceps press or extension.',
    phrases: ['triceps', 'tricep', 'triceps press', 'triceps extension', 'seated dip', 'dip press'],
    choices: [{ label: 'Triceps machine', match: has(/tricep/), template: S('Triceps press machine', ['Triceps']) }],
  },
  {
    id: 'biceps', title: 'Biceps curl machine', description: 'Seated arm curl over a pad.',
    phrases: ['biceps', 'bicep', 'biceps curl', 'arm curl', 'preacher'],
    choices: [{ label: 'Biceps curl', match: has(/bicep|arm curl|preacher/), template: S('Biceps curl machine', ['Biceps']) }],
  },
  {
    id: 'back-extension', title: 'Back extension', description: 'Hinge forward and lift your upper body back up.',
    phrases: ['back extension', 'lower back', 'hyperextension', 'roman chair'],
    choices: [{ label: 'Back extension', match: has(/back extension|hyperext/), template: S('Back extension', ['Lower back'], ['Glutes', 'Hamstrings']) }],
  },
  {
    id: 'abs', title: 'Ab machine', description: 'Crunch or torso rotation machine.',
    phrases: ['abdominal', 'ab crunch', 'crunch', 'rotary torso', 'torso rotation', 'abdominals'],
    choices: [{ label: 'Ab crunch', match: has(/crunch|abdominal/), template: S('Ab crunch machine', ['Core']) }],
  },
  { id: 'treadmill', title: 'Treadmill', description: 'Walking or running belt.', phrases: ['treadmill'], choices: [{ label: 'Treadmill', match: has(/treadmill/), template: CARDIO('Treadmill', 'walk') }] },
  { id: 'bike', title: 'Bike', description: 'Upright, recumbent or spin bike.', phrases: ['bike', 'cycle', 'recumbent', 'spin', 'upright'], choices: [{ label: 'Bike', match: has(/bike|cycl/), template: CARDIO('Stationary bike', 'cycle') }] },
  { id: 'stairs', title: 'Stair climber', description: 'Revolving steps.', phrases: ['stair', 'stairmaster', 'stepmill', 'climber', 'stairclimber'], choices: [{ label: 'Stair climber', match: has(/stair|climb/), template: CARDIO('Stair climber', 'stairs') }] },
  { id: 'ski', title: 'Ski machine', description: 'Pull two handles down from overhead.', phrases: ['ski', 'skierg', 'ski erg'], choices: [{ label: 'Ski machine', match: has(/\bski/), template: CARDIO('Ski machine', 'ski') }] },
  { id: 'rower', title: 'Rowing machine', description: 'Sliding seat and a pull handle.', phrases: ['rower', 'rowing', 'rowing machine', 'erg', 'concept'], choices: [{ label: 'Rowing machine', match: has(/rower|rowing/), template: CARDIO('Rowing machine', 'other') }] },
  { id: 'elliptical', title: 'Elliptical', description: 'Gliding foot pedals with moving handles.', phrases: ['elliptical', 'cross trainer', 'crosstrainer'], choices: [{ label: 'Elliptical', match: has(/elliptical|cross.?trainer/), template: CARDIO('Elliptical', 'other') }] },
];

// ---------- text helpers ----------

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length >= 2);
}

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** OCR often swaps a letter or two; short words must match exactly. */
function wordMatches(want: string, got: string): boolean {
  if (want === got) return true;
  const allowed = want.length <= 3 ? 0 : want.length <= 6 ? 1 : 2;
  if (allowed && editDistance(want, got, allowed) <= allowed) return true;
  // Words printed together, e.g. "LEGPRESS" or "PULLDOWN"
  return want.length >= 4 && got.length > want.length && got.includes(want);
}

/** Score of a phrase: letters matched, or 0 unless every word was found. */
function phraseScore(phrase: string, tokens: string[]): number {
  const ws = phrase.split(' ');
  const joined = tokens.join('');
  if (ws.length > 1 && joined.includes(ws.join(''))) return ws.join('').length + ws.length;
  let score = 0;
  for (const w of ws) {
    if (!tokens.some((t) => wordMatches(w, t))) return 0;
    score += w.length;
  }
  return score + (ws.length - 1); // longer phrases are more specific
}

// Generic words that say little about which exercise it is.
const FILLER = new Set(['machine', 'seated', 'single', 'leg', 'with', 'the', 'and', 'one', 'side', 'lying', 'standing', 'cable', 'banded', 'overhead', 'press', 'curl']);

const GYM_WORDS = new Set(MACHINE_KINDS.flatMap((k) => k.phrases.flatMap((p) => p.split(' '))));

// ---------- matching ----------

export interface Resolved {
  /** An exercise you already have. */
  existing?: Exercise;
  /** Or a new exercise to create, only once you confirm. */
  template?: NewExerciseTemplate;
}

export interface Suggestion {
  key: string;
  title: string;
  description: string;
  score: number;
  question?: string;
  /** Choices for the question; when there is no question there is one. */
  options: { label: string; candidates: Resolved[] }[];
}

function resolveChoice(choice: Choice, exercises: Exercise[]): Resolved[] {
  const hits = exercises
    .filter((e) => choice.match(e.name.toLowerCase()) || (!!e.setup?.machine && choice.match(e.setup.machine.toLowerCase())))
    // Favorites and ones you made yourself first
    .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || Number(!b.id.startsWith('seed-')) - Number(!a.id.startsWith('seed-')));
  if (hits.length) return hits.map((existing) => ({ existing }));
  // Reuse an exercise with the template's name if it exists under another spelling
  const same = exercises.find((e) => e.name.toLowerCase() === choice.template.name.toLowerCase());
  return [same ? { existing: same } : { template: choice.template }];
}

/**
 * Ranks what the machine probably is from the text read off it.
 * `exercises` should be the visible (not deleted) exercises.
 */
export function suggestFromText(text: string, exercises: Exercise[]): Suggestion[] {
  const tokens = words(text);
  if (!tokens.length) return [];
  const out: Suggestion[] = [];

  for (const k of MACHINE_KINDS) {
    const score = Math.max(0, ...k.phrases.map((p) => phraseScore(p, tokens)));
    if (!score) continue;
    out.push({
      key: k.id,
      title: k.title,
      description: k.description,
      score,
      question: k.choices.length > 1 ? k.question : undefined,
      options: k.choices.map((c) => ({ label: c.label, candidates: resolveChoice(c, exercises) })),
    });
  }

  // Your own exercises and machine nicknames, e.g. "Hammer deadlift"
  for (const e of exercises) {
    const sources = [e.name, e.setup?.machine ?? ''].map((s) => words(s).filter((w) => w.length >= 4 && !FILLER.has(w)));
    let best = 0;
    for (const sig of sources) {
      if (!sig.length) continue;
      const found = sig.filter((w) => tokens.some((t) => wordMatches(w, t)));
      if (found.length === sig.length) best = Math.max(best, found.join('').length + found.length);
      // A distinctive word such as a brand or nickname ("Panatta") is enough
      else if (found.some((w) => w.length >= 6 && !GYM_WORDS.has(w))) best = Math.max(best, found.join('').length);
    }
    if (!best) continue;
    // Skip it if a machine suggestion already offers this exact exercise
    if (out.some((s) => s.options.some((o) => o.candidates.some((c) => c.existing?.id === e.id)))) continue;
    out.push({
      key: 'ex-' + e.id,
      title: e.name,
      description: e.description || (e.setup?.machine ? `Your ${e.setup.machine}` : 'One of your exercises'),
      score: best - 0.5,
      options: [{ label: e.name, candidates: [{ existing: e }] }],
    });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

/** Builds a new exercise from a template; the caller saves it on confirm. */
export function exerciseFromTemplate(t: NewExerciseTemplate, id: string, defaultUnit: Unit): Exercise {
  const now = Date.now();
  return {
    id,
    name: t.name,
    type: t.type,
    primaryMuscles: t.primary,
    secondaryMuscles: t.secondary ?? [],
    unit: t.unit ?? defaultUnit,
    loadMode: 'total',
    cardioKind: t.cardioKind,
    createdAt: now,
    updatedAt: now,
  };
}
