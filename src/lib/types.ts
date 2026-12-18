// Core data types. Every stored record has a UUID id and updatedAt so sync can
// merge by id without ever creating duplicates, and a `deleted` flag so a
// deletion syncs instead of silently reappearing.

export type ExerciseType = 'strength' | 'bodyweight' | 'single' | 'hold' | 'cardio' | 'rounds';
export type Unit = 'lb' | 'kg' | 'setting';
export type LoadMode = 'total' | 'perHand' | 'perSide';
export type BodyweightMode = 'bodyweight' | 'added' | 'assisted';
export type Effort = 'easy' | 'right' | 'hard';
export type Side = 'left' | 'right';

export interface Synced {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface MachineSetup {
  gym?: string;
  machine?: string; // nickname, e.g. "Hammer deadlift"
  seat?: string;
  pin?: string;
  handle?: string;
  variation?: string;
}

export interface Exercise extends Synced {
  name: string;
  type: ExerciseType;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  unit: Unit; // preferred unit for this exercise
  loadMode: LoadMode;
  favorite?: boolean;
  avoid?: boolean;
  pinned?: boolean; // shows on the progress view (left-side priority)
  description?: string;
  startingValue?: string; // an estimate only; never history or a record
  setup?: MachineSetup;
  goal?: string;
  cardioKind?: 'walk' | 'run' | 'cycle' | 'stairs' | 'ski' | 'other';
  createdAt: number;
}

export interface SideValues {
  reps?: number;
  weight?: number;
  effort?: Effort;
  done?: boolean;
}

export interface CardioSegment {
  id: string;
  activity: 'walk' | 'run' | 'cycle' | 'stairs' | 'ski' | 'other';
  minutes?: number;
  speed?: number; // mph or km/h, per distanceUnit
  incline?: number; // percent
  resistance?: number;
  distance?: number; // entered by the user
}

export interface CardioBlock {
  id: string;
  repeat: number;
  segments: CardioSegment[];
  // Optional actual minutes for the very last segment of the last repeat,
  // when the final interval was cut short.
  finalSegmentMinutes?: number;
}

export interface SetEntry {
  id: string;
  warmup?: boolean;
  done?: boolean;
  doneAt?: number;
  // strength / bodyweight
  reps?: number;
  weight?: number; // in the set's unit; for bodyweight "added" or "assisted" load
  unit?: Unit;
  bwMode?: BodyweightMode;
  assistType?: string; // band colour or machine
  // single-sided
  left?: SideValues;
  right?: SideValues;
  // holds
  seconds?: number;
  // rounds
  rounds?: number;
  workSec?: number;
  restSec?: number;
  durationMin?: number;
  note?: string;
}

export interface WorkoutEntry {
  id: string;
  exerciseId: string;
  sets: SetEntry[];
  cardio?: { location?: 'indoor' | 'outdoor'; blocks: CardioBlock[]; distanceUnit?: 'mi' | 'km' };
  setup?: MachineSetup; // machine used this time
  effort?: Effort;
  note?: string;
  target?: TargetPlan | null; // target shown, kept separate from the result
  // Muscle correction made in this session (also saved to the exercise).
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  supersetGroup?: string;
}

export interface TargetPlan {
  reps?: number[];
  seconds?: number[];
  minutes?: number;
  weight?: number;
  reason: string;
  side?: Side;
}

export interface Pause {
  start: number;
  end?: number;
}

export interface Workout extends Synced {
  startedAt: number;
  endedAt?: number;
  status: 'active' | 'finished';
  pauses: Pause[];
  entries: WorkoutEntry[];
  note?: string;
  lastActivityAt: number;
  routineId?: string;
  staleAnswered?: number; // last time the user said "keep going"
}

export interface Routine extends Synced {
  name: string;
  exerciseIds: string[];
  favorite?: boolean;
  createdAt: number;
}

export interface Settings extends Synced {
  // id is always 'settings'
  daysPerWeek: number;
  sessionMinutes: number;
  cardioMinutes: number;
  restSeconds: number;
  cardioIdeas: string;
  setupDone?: boolean;
  defaultUnit: 'lb' | 'kg';
  distanceUnit: 'mi' | 'km';
  profile?: Profile;
}

export interface WeightEntry {
  id: string;
  date: number; // the day it was weighed (local midnight)
  value: number;
  unit: 'lb' | 'kg';
}

// Optional, opt-in details used only for peer comparisons. Private to the
// account like everything else.
export interface Profile {
  compare?: boolean; // opted in to peer comparisons
  birth?: string; // 'YYYY-MM' so age stays right as time passes
  sex?: 'female' | 'male';
  heightCm?: number;
  weights?: WeightEntry[];
}
