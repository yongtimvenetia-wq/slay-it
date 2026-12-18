import { db } from './db';
import type { Exercise, ExerciseType, Settings, Unit, LoadMode } from './types';

// Seed records use fixed ids and updatedAt 0. That means a copy already in the
// account always wins over a fresh seed, and a new phone never creates
// duplicates or overwrites synced data. Starting values are estimates only:
// they never create workout history or records.

type SeedEx = {
  name: string; type: ExerciseType; primary: string[]; secondary?: string[];
  unit?: Unit; loadMode?: LoadMode; start?: string; favorite?: boolean; pinned?: boolean;
  description?: string; cardioKind?: Exercise['cardioKind']; machine?: string;
};

const MINE: SeedEx[] = [
  { name: 'High step-up', type: 'strength', primary: ['Glutes', 'Quadriceps'], unit: 'setting', start: 'Setting 14', favorite: true },
  { name: 'Cable glute kickback', type: 'single', primary: ['Glutes'], unit: 'setting', start: 'Setting 12', favorite: true },
  { name: 'Banded leg extension', type: 'strength', primary: ['Quadriceps'], unit: 'setting', start: 'Setting 11', favorite: true },
  { name: 'Machine deadlift', type: 'strength', primary: ['Glutes', 'Hamstrings'], unit: 'setting', start: 'Setting 16', favorite: true, machine: 'Deadlift machine' },
  { name: 'Hip thrust', type: 'strength', primary: ['Glutes'], unit: 'lb', loadMode: 'perSide', start: 'About 45 lb per side (90 lb in plates)', favorite: true, description: 'Counts added plates only unless you enter a starting resistance.' },
  { name: 'Lat pulldown', type: 'strength', primary: ['Lats'], secondary: ['Biceps'], unit: 'lb', start: 'About 30 lb', favorite: true },
  { name: 'Overhead cable triceps extension with rope', type: 'strength', primary: ['Triceps'], unit: 'lb', start: 'About 20 lb', favorite: true, description: 'Face away from the cable machine and bring the rope from behind your head forward and overhead with both hands.' },
  { name: 'Lying single-leg hip abduction', type: 'single', primary: ['Hip abductors'], unit: 'lb', start: '15 lb, one leg at a time', favorite: true, pinned: true, description: 'Recline the machine flat, keep one leg straight and move the other out to the side and back.' },
  { name: 'Single-leg press', type: 'single', primary: ['Quadriceps', 'Glutes'], unit: 'lb', start: 'About 85 lb on one leg', favorite: true, pinned: true },
];

const LIBRARY: SeedEx[] = [
  { name: 'Pull-ups', type: 'bodyweight', primary: ['Lats'], secondary: ['Biceps'] },
  { name: 'Chin-ups', type: 'bodyweight', primary: ['Lats', 'Biceps'] },
  { name: 'Push-ups', type: 'bodyweight', primary: ['Chest'], secondary: ['Triceps', 'Shoulders'] },
  { name: 'Knee push-ups', type: 'bodyweight', primary: ['Chest'], secondary: ['Triceps', 'Shoulders'] },
  { name: 'Assisted pull-up machine', type: 'bodyweight', primary: ['Lats'], secondary: ['Biceps'] },
  { name: 'Deadlift', type: 'strength', primary: ['Glutes', 'Hamstrings'], secondary: ['Lower back'] },
  { name: 'Back squat', type: 'strength', primary: ['Quadriceps', 'Glutes'] },
  { name: 'Romanian deadlift', type: 'strength', primary: ['Hamstrings', 'Glutes'] },
  { name: 'Leg press', type: 'strength', primary: ['Quadriceps', 'Glutes'] },
  { name: 'Bench press', type: 'strength', primary: ['Chest'], secondary: ['Triceps', 'Shoulders'] },
  { name: 'Chest press machine', type: 'strength', primary: ['Chest'], secondary: ['Triceps'] },
  { name: 'Shoulder press machine', type: 'strength', primary: ['Shoulders'], secondary: ['Triceps'] },
  { name: 'Dumbbell shoulder press', type: 'strength', primary: ['Shoulders'], loadMode: 'perHand' },
  { name: 'Seated cable row', type: 'strength', primary: ['Upper back', 'Lats'], secondary: ['Biceps'] },
  { name: 'Dumbbell curl', type: 'strength', primary: ['Biceps'], loadMode: 'perHand' },
  { name: 'Hamstring curl machine', type: 'strength', primary: ['Hamstrings'] },
  { name: 'Hip abduction machine', type: 'strength', primary: ['Hip abductors'] },
  { name: 'Plank', type: 'hold', primary: ['Core'] },
  { name: 'Weighted plank', type: 'hold', primary: ['Core'] },
  { name: 'Side plank', type: 'single', primary: ['Core'] },
  { name: 'Treadmill', type: 'cardio', primary: [], cardioKind: 'walk' },
  { name: 'Outdoor run', type: 'cardio', primary: [], cardioKind: 'run' },
  { name: 'Ski machine', type: 'cardio', primary: [], cardioKind: 'ski' },
  { name: 'Stationary bike', type: 'cardio', primary: [], cardioKind: 'cycle' },
  { name: 'Stair climber', type: 'cardio', primary: [], cardioKind: 'stairs' },
  { name: 'Boxing bag', type: 'rounds', primary: [] },
  { name: 'Jump rope', type: 'rounds', primary: [] },
];

export const slug = (s: string) => 'seed-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export function seedExercises(): Exercise[] {
  return [...MINE, ...LIBRARY].map((s) => ({
    id: slug(s.name),
    name: s.name,
    type: s.type,
    primaryMuscles: s.primary,
    secondaryMuscles: s.secondary ?? [],
    unit: s.unit ?? 'lb',
    loadMode: s.loadMode ?? 'total',
    favorite: s.favorite,
    pinned: s.pinned,
    description: s.description,
    startingValue: s.start,
    cardioKind: s.cardioKind,
    setup: s.machine ? { machine: s.machine } : undefined,
    createdAt: 0,
    updatedAt: 0,
  }));
}

export const defaultSettings = (): Settings => ({
  id: 'settings',
  updatedAt: 0,
  daysPerWeek: 4,
  sessionMinutes: 90,
  cardioMinutes: 15,
  restSeconds: 90,
  cardioIdeas: '15 min boxing, then about 10 min walking or running. Ski machine as another option.',
  defaultUnit: 'lb',
  distanceUnit: 'mi',
});

/** Adds any missing seed records without touching existing ones. */
export async function ensureSeed() {
  const d = db();
  await d.transaction('rw', d.exercises, d.settings, async () => {
    const seeds = seedExercises();
    const existing = new Set((await d.exercises.bulkGet(seeds.map((s) => s.id))).filter(Boolean).map((e) => e!.id));
    const missing = seeds.filter((s) => !existing.has(s.id));
    if (missing.length) await d.exercises.bulkAdd(missing);
    if (!(await d.settings.get('settings'))) await d.settings.add(defaultSettings());
  });
}

export const MUSCLES = [
  'Glutes', 'Quadriceps', 'Hamstrings', 'Hip abductors', 'Hip adductors', 'Calves',
  'Lats', 'Upper back', 'Lower back', 'Chest', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Core',
];

export const MY_EXERCISE_IDS = MINE.map((s) => slug(s.name));
