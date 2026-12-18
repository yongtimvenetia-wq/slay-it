import type {
  CardioBlock, Effort, Exercise, SetEntry, Side, SideValues, TargetPlan, Workout, WorkoutEntry,
} from './types';

const MIN = 60_000;
const DAY = 86_400_000;

// ---------- Session time ----------

/** Active time: start to end (or now) minus pauses. Normal rests count. */
export function workoutDurationMs(w: Pick<Workout, 'startedAt' | 'endedAt' | 'pauses'>, now = Date.now()): number {
  const end = w.endedAt ?? now;
  let paused = 0;
  for (const p of w.pauses) {
    const pe = Math.min(p.end ?? end, end);
    if (pe > p.start) paused += pe - p.start;
  }
  return Math.max(0, end - w.startedAt - paused);
}

export const isPaused = (w: Workout) => w.pauses.length > 0 && w.pauses[w.pauses.length - 1].end === undefined;

/** Hours of no logging before we ask "Still training?" */
export const STALE_AFTER_MS = 2 * 60 * MIN;
export function isStale(w: Workout, now = Date.now()): boolean {
  if (w.status !== 'active') return false;
  const since = Math.max(w.lastActivityAt, w.staleAnswered ?? 0);
  return now - since > STALE_AFTER_MS;
}

// ---------- Sets ----------

export function sideDone(s?: SideValues) {
  return !!s && !!s.done && (s.reps !== undefined || s.weight !== undefined);
}

/** A completed working set (warm-ups never count). */
export function isWorkingDone(s: SetEntry): boolean {
  if (s.warmup) return false;
  if (s.left || s.right) return sideDone(s.left) || sideDone(s.right);
  return !!s.done;
}

export function workingSets(e: WorkoutEntry): SetEntry[] {
  return e.sets.filter(isWorkingDone);
}

export function entryHasWork(e: WorkoutEntry): boolean {
  if (workingSets(e).length) return true;
  return !!e.cardio && cardioSummary(e.cardio.blocks).totalMinutes > 0;
}

// ---------- Finding the previous session ----------

export interface LastSession {
  workout: Workout;
  entry: WorkoutEntry;
}

/** Latest finished session with a completed working set or interval for this exercise. */
export function findLastSession(
  exerciseId: string,
  workouts: Workout[],
  opts: { excludeId?: string; machine?: string; side?: Side } = {},
): LastSession | null {
  const sorted = workouts
    .filter((w) => w.status === 'finished' && !w.deleted && w.id !== opts.excludeId)
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const w of sorted) {
    for (const e of [...w.entries].reverse()) {
      if (e.exerciseId !== exerciseId) continue;
      if (opts.machine !== undefined && (e.setup?.machine ?? '') !== opts.machine) continue;
      if (opts.side) {
        if (e.sets.some((s) => !s.warmup && sideDone(s[opts.side!]))) return { workout: w, entry: e };
        continue;
      }
      if (entryHasWork(e)) return { workout: w, entry: e };
    }
  }
  return null;
}

export function daysAgo(ts: number, now = Date.now()): number {
  const a = new Date(ts); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / DAY);
}

export function daysAgoLabel(ts: number, now = Date.now()) {
  const d = daysAgo(ts, now);
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  if (d === 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${words[d] ?? d} days ago`;
}

export function listJoin(parts: (string | number)[]) {
  const p = parts.map(String);
  if (p.length <= 1) return p.join('');
  return p.slice(0, -1).join(', ') + ' and ' + p[p.length - 1];
}

// ---------- Formatting ----------

export function fmtWeight(w: number | undefined, unit: string | undefined) {
  if (w === undefined) return '';
  if (unit === 'setting') return `setting ${w}`;
  return `${w} ${unit ?? 'lb'}`;
}

export function fmtSecs(s?: number) {
  if (s === undefined) return '';
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m}:${String(r).padStart(2, '0')}` : `${r} s`;
}

export function fmtDuration(ms: number) {
  const totalMin = Math.round(ms / MIN);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

export function fmtClock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(sec).padStart(2, '0')}`;
}

export function describeSet(s: SetEntry, ex: Exercise): string {
  const bw =
    s.bwMode === 'assisted' && s.weight ? ` with ${fmtWeight(s.weight, s.unit)} assistance` :
    s.bwMode === 'added' && s.weight ? ` +${fmtWeight(s.weight, s.unit)}` : '';
  switch (ex.type) {
    case 'strength':
      return `${fmtWeight(s.weight, s.unit) || '?'} × ${s.reps ?? '?'}`;
    case 'bodyweight':
      return `${s.reps ?? '?'} reps${bw}${s.assistType ? ` (${s.assistType})` : ''}`;
    case 'hold':
      return `${fmtSecs(s.seconds)}${s.weight ? ` at ${fmtWeight(s.weight, s.unit)}` : ''}`;
    case 'single': {
      const side = (v?: SideValues) =>
        sideDone(v) ? `${fmtWeight(v!.weight, s.unit)} × ${v!.reps ?? '?'}` : '—';
      return `L ${side(s.left)} · R ${side(s.right)}`;
    }
    case 'rounds':
      if (s.durationMin !== undefined && !s.rounds) return `${s.durationMin} min`;
      return `${s.rounds ?? '?'} rounds × ${fmtSecs(s.workSec)}${s.restSec ? `, ${fmtSecs(s.restSec)} rest` : ''}`;
    default:
      return '';
  }
}

/** "4, 3 and 3 reps across three sets for 10 total" */
export function describeEntry(e: WorkoutEntry, ex: Exercise): string {
  const sets = workingSets(e);
  if (ex.type === 'cardio' && e.cardio) {
    const c = cardioSummary(e.cardio.blocks);
    return c.parts.length ? `${c.totalMinutes} min: ${c.parts.join(', ')}` : `${c.totalMinutes} min`;
  }
  if (!sets.length) return 'No completed sets';
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const n = words[sets.length] ?? sets.length;
  if (ex.type === 'bodyweight' && sets.every((s) => !s.weight)) {
    const reps = sets.map((s) => s.reps ?? 0);
    const total = reps.reduce((a, b) => a + b, 0);
    return `${listJoin(reps)} reps across ${n} set${sets.length > 1 ? 's' : ''} for ${total} total`;
  }
  return sets.map((s) => describeSet(s, ex)).join(', ');
}

// ---------- Targets ----------

/** Add one rep to the first set that dropped off; else to the first set. 4,3,3 -> 4,4,3 */
export function addOneRep(reps: number[]): number[] {
  const out = [...reps];
  if (!out.length) return out;
  for (let i = 1; i < out.length; i++) {
    if (out[i] < out[i - 1]) { out[i] += 1; return out; }
  }
  out[0] += 1;
  return out;
}

function plannedMet(entry: WorkoutEntry, reps: number[], secs: number[]): boolean {
  const t = entry.target;
  if (!t) return true;
  if (t.reps) return t.reps.every((r, i) => (reps[i] ?? 0) >= r);
  if (t.seconds) return t.seconds.every((r, i) => (secs[i] ?? 0) >= r);
  if (t.minutes && entry.cardio) return cardioSummary(entry.cardio.blocks).totalMinutes >= t.minutes;
  return true;
}

export interface TargetSuggestion {
  kind: 'progress' | 'repeat';
  plan: TargetPlan;
}

/** One small change when last time's plan was completed (and not marked hard). Effort ratings are optional. */
export function suggestTarget(ex: Exercise, last: WorkoutEntry | null, side?: Side): TargetSuggestion | null {
  if (!last) return null;
  const sets = last.sets.filter((s) => !s.warmup && (side ? sideDone(s[side]) : isWorkingDone(s)));
  const effort: Effort | undefined = side
    ? (sets.map((s) => s[side]?.effort).find(Boolean) ?? last.effort)
    : last.effort;
  const ok = effort !== 'hard';

  if (ex.type === 'cardio') {
    const total = last.cardio ? cardioSummary(last.cardio.blocks).totalMinutes : 0;
    if (!total) return null;
    if (ok && plannedMet(last, [], [])) {
      return { kind: 'progress', plan: { minutes: total + 2, reason: `Try 2 more minutes at the same speed and incline. You did ${total} minutes last time.` } };
    }
    return { kind: 'repeat', plan: { minutes: total, reason: 'Repeat last time.' } };
  }

  if (!sets.length) return null;
  if (ex.type === 'hold') {
    const secs = sets.map((s) => s.seconds ?? 0);
    const load = sets[0].weight;
    if (ok && plannedMet(last, [], secs)) {
      return { kind: 'progress', plan: { seconds: secs.map((x) => x + 5), weight: load, reason: `Try 5 more seconds per hold${load ? ` at the same ${fmtWeight(load, sets[0].unit)}` : ''}. You completed your holds last time.` } };
    }
    return { kind: 'repeat', plan: { seconds: secs, weight: load, reason: 'Repeat last time.' } };
  }

  if (ex.type === 'rounds') return null;

  const reps = sets.map((s) => (side ? s[side]?.reps : s.reps) ?? 0);
  const weight = side ? sets[0][side]?.weight : sets[0].weight;
  const total = reps.reduce((a, b) => a + b, 0);
  if (ok && plannedMet(last, reps, [])) {
    const next = addOneRep(reps);
    const nextTotal = next.reduce((a, b) => a + b, 0);
    const sideLabel = side ? `${side === 'left' ? 'Left' : 'Right'} side: ` : '';
    return {
      kind: 'progress',
      plan: {
        reps: next, weight, side,
        reason: `${sideLabel}Try ${listJoin(next)} for ${nextTotal} total. You did ${total} reps last time.`,
      },
    };
  }
  return { kind: 'repeat', plan: { reps, weight, side, reason: 'Repeat last time.' } };
}

// ---------- Personal bests ----------

export interface Record_ {
  label: string;
  value: string;
  workoutId: string;
  startedAt: number;
}

export function personalBests(ex: Exercise, workouts: Workout[]): Record_[] {
  const finished = workouts.filter((w) => w.status === 'finished' && !w.deleted);
  type Cand = { score: number; tie: number; value: string; w: Workout };
  const best: Record<string, Cand> = {};
  const consider = (key: string, c: Cand) => {
    const b = best[key];
    if (!b || c.score > b.score || (c.score === b.score && c.tie > b.tie)) best[key] = c;
  };

  for (const w of finished) {
    for (const e of w.entries) {
      if (e.exerciseId !== ex.id) continue;
      const sets = workingSets(e);
      const machine = e.setup?.machine ? ` (${e.setup.machine})` : '';
      if (ex.type === 'bodyweight') {
        // Only pure bodyweight sets are ranked together; assisted/added load are listed separately.
        const groups: Record<string, SetEntry[]> = {};
        for (const s of sets) {
          const k = !s.weight || s.bwMode === 'bodyweight' ? 'bw' : `${s.bwMode}:${s.weight}${s.unit}`;
          (groups[k] ??= []).push(s);
        }
        for (const [k, g] of Object.entries(groups)) {
          const suffix = k === 'bw' ? '' : ` ${g[0].bwMode === 'assisted' ? 'with' : '+'} ${fmtWeight(g[0].weight, g[0].unit)}${g[0].bwMode === 'assisted' ? ' assistance' : ''}`;
          const reps = g.map((s) => s.reps ?? 0);
          consider(`single${suffix}`, { score: Math.max(...reps), tie: 0, value: `${Math.max(...reps)} reps${suffix}`, w });
          if (reps.length >= 3) {
            const top3 = [...reps].sort((a, b) => b - a).slice(0, 3);
            const t = top3.reduce((a, b) => a + b, 0);
            consider(`total${suffix}`, { score: t, tie: 0, value: `${t} reps${suffix}`, w });
          }
        }
      } else if (ex.type === 'strength') {
        for (const s of sets) {
          if (s.unit === 'setting') {
            // Settings are never ranked as weight; best reps per setting on that machine.
            consider(`setting${s.weight}${machine}`, { score: s.reps ?? 0, tie: 0, value: `${s.reps} reps at setting ${s.weight}${machine}`, w });
          } else {
            const kg = s.unit === 'kg' ? (s.weight ?? 0) * 2.20462 : (s.weight ?? 0);
            consider('single', { score: kg, tie: s.reps ?? 0, value: `${fmtWeight(s.weight, s.unit)} × ${s.reps}`, w });
          }
        }
      } else if (ex.type === 'hold') {
        for (const s of sets) {
          const key = s.weight ? `hold${s.weight}${s.unit}` : 'hold';
          consider(key, { score: s.seconds ?? 0, tie: 0, value: `${fmtSecs(s.seconds)}${s.weight ? ` at ${fmtWeight(s.weight, s.unit)}` : ''}`, w });
        }
      } else if (ex.type === 'single') {
        for (const side of ['left', 'right'] as Side[]) {
          for (const s of sets) {
            const v = s[side];
            if (!sideDone(v) || s.unit === 'setting') continue;
            consider(`${side}${v!.weight}${s.unit}${machine}`, {
              score: v!.reps ?? 0, tie: 0,
              value: `${v!.reps} reps at ${fmtWeight(v!.weight, s.unit)}${machine}`, w,
            });
          }
        }
      }
    }
  }
  const labelFor = (k: string) =>
    k.startsWith('single') ? 'Best single set' :
    k.startsWith('total') ? 'Best total for three sets' :
    k.startsWith('hold') ? 'Longest hold' :
    k.startsWith('setting') ? 'Best at setting' :
    k.startsWith('left') ? 'Left side best' : k.startsWith('right') ? 'Right side best' : 'Best';
  let out = Object.entries(best).map(([k, c]) => ({ label: labelFor(k), value: c.value, workoutId: c.w.id, startedAt: c.w.startedAt }));
  // Left first (left-side priority)
  out = out.sort((a, b) => (a.label.startsWith('Left') ? -1 : 0) - (b.label.startsWith('Left') ? -1 : 0));
  return out;
}

// ---------- Left / right comparison ----------

/** e.g. "Left +1 rep at 15 lb." Compares each side's top set with that side's last session. */
export function compareSide(side: Side, today: WorkoutEntry, last: WorkoutEntry | null, unit = 'lb'): string | null {
  if (!last) return null;
  const top = (e: WorkoutEntry) => {
    const vals = e.sets.filter((s) => !s.warmup && sideDone(s[side])).map((s) => ({ ...s[side]!, unit: s.unit ?? unit }));
    return vals[0];
  };
  const a = top(today);
  const b = top(last);
  if (!a || !b) return null;
  const name = side === 'left' ? 'Left' : 'Right';
  if (a.weight === b.weight) {
    const d = (a.reps ?? 0) - (b.reps ?? 0);
    const sign = d > 0 ? `+${d}` : `${d}`;
    if (d === 0) return `${name}: same reps at ${fmtWeight(a.weight, a.unit)}.`;
    return `${name} ${sign} rep${Math.abs(d) === 1 ? '' : 's'} at ${fmtWeight(a.weight, a.unit)}.`;
  }
  if (a.reps === b.reps && a.unit !== 'setting') {
    const d = (a.weight ?? 0) - (b.weight ?? 0);
    return `${name} ${d > 0 ? '+' : ''}${d} ${a.unit} at ${a.reps} reps.`;
  }
  return `${name}: ${fmtWeight(a.weight, a.unit)} × ${a.reps} today, ${fmtWeight(b.weight, b.unit)} × ${b.reps} last time.`;
}

/** Assisted: less assistance at the same reps is progress. Both changed: show side by side. */
export function compareAssisted(today: SetEntry, last: SetEntry): string | null {
  if (today.bwMode !== 'assisted' || last.bwMode !== 'assisted') return null;
  if (today.reps === last.reps && (today.weight ?? 0) < (last.weight ?? 0)) {
    return `Progress: ${today.reps} reps with ${(last.weight ?? 0) - (today.weight ?? 0)} ${today.unit} less assistance.`;
  }
  if (today.reps !== last.reps && today.weight !== last.weight) {
    return `Today ${today.reps} reps with ${fmtWeight(today.weight, today.unit)} assistance · Last time ${last.reps} reps with ${fmtWeight(last.weight, last.unit)} assistance`;
  }
  return null;
}

// ---------- Cardio ----------

export interface CardioSummary {
  totalMinutes: number;
  byActivity: Record<string, number>;
  uphillByActivity: Record<string, number>;
  parts: string[];
  distance?: number;
  distanceEstimated: boolean;
}

/** Each minute is counted once. Incline is a property of a segment. */
export function cardioSummary(blocks: CardioBlock[]): CardioSummary {
  const byActivity: Record<string, number> = {};
  const uphill: Record<string, number> = {};
  let total = 0;
  let distance = 0;
  let hasDistance = false;
  let estimated = false;
  for (const b of blocks) {
    const reps = Math.max(1, b.repeat || 1);
    for (let r = 0; r < reps; r++) {
      b.segments.forEach((seg, i) => {
        let m = seg.minutes ?? 0;
        const isFinal = r === reps - 1 && i === b.segments.length - 1;
        if (isFinal && b.finalSegmentMinutes !== undefined) m = b.finalSegmentMinutes;
        if (!m) return;
        total += m;
        byActivity[seg.activity] = (byActivity[seg.activity] ?? 0) + m;
        if ((seg.incline ?? 0) > 0) uphill[seg.activity] = (uphill[seg.activity] ?? 0) + m;
        if (seg.distance !== undefined) { distance += seg.distance; hasDistance = true; }
        else if (seg.speed) { distance += (seg.speed * m) / 60; hasDistance = true; estimated = true; }
      });
    }
  }
  const verb: Record<string, string> = { walk: 'walking', run: 'running', cycle: 'cycling', stairs: 'stairs', ski: 'ski machine', other: 'other' };
  const parts = Object.entries(byActivity).map(([a, m]) => {
    const up = uphill[a];
    return `${m} min ${verb[a] ?? a}${up ? `, including ${up} uphill` : ''}`;
  });
  return {
    totalMinutes: round1(total), byActivity, uphillByActivity: uphill, parts,
    distance: hasDistance ? round1(distance) : undefined, distanceEstimated: estimated,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------- Muscle breakdown ----------

export interface MuscleShare {
  muscle: string;
  sets: number;
  share: number;
  from: { exerciseId: string; name: string; sets: number }[];
}

export interface Breakdown {
  totalSets: number;
  primary: MuscleShare[];
  secondary: { muscle: string; sets: number }[];
  unassigned: number;
  cardioMinutes: number;
}

export function musclesFor(e: WorkoutEntry, ex?: Exercise) {
  return {
    primary: e.primaryMuscles ?? ex?.primaryMuscles ?? [],
    secondary: e.secondaryMuscles ?? ex?.secondaryMuscles ?? [],
  };
}

/** "Share of strength sets": each completed working set counts once, split equally among primaries. */
export function muscleBreakdown(entries: WorkoutEntry[], exercises: Record<string, Exercise>): Breakdown {
  const prim: Record<string, MuscleShare> = {};
  const sec: Record<string, number> = {};
  let total = 0;
  let unassigned = 0;
  let cardio = 0;
  for (const e of entries) {
    const ex = exercises[e.exerciseId];
    if (ex?.type === 'cardio') {
      if (e.cardio) cardio += cardioSummary(e.cardio.blocks).totalMinutes;
      continue;
    }
    if (ex?.type === 'rounds') {
      for (const s of workingSets(e)) {
        cardio += s.durationMin ?? ((s.rounds ?? 0) * ((s.workSec ?? 0) + (s.restSec ?? 0))) / 60;
      }
      continue;
    }
    const n = workingSets(e).length;
    if (!n) continue;
    total += n;
    const { primary, secondary } = musclesFor(e, ex);
    if (!primary.length) unassigned += n;
    for (const m of primary) {
      const share = n / primary.length;
      const p = (prim[m] ??= { muscle: m, sets: 0, share: 0, from: [] });
      p.sets += share;
      p.from.push({ exerciseId: e.exerciseId, name: ex?.name ?? 'Exercise', sets: share });
    }
    for (const m of secondary) sec[m] = (sec[m] ?? 0) + n;
  }
  const primary = Object.values(prim)
    .map((p) => ({ ...p, share: total ? p.sets / total : 0 }))
    .sort((a, b) => b.sets - a.sets);
  return {
    totalSets: total,
    primary,
    secondary: Object.entries(sec).map(([muscle, sets]) => ({ muscle, sets })),
    unassigned,
    cardioMinutes: round1(cardio),
  };
}

// ---------- Weekly rhythm ----------

export function startOfWeek(ts: number) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function dayKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function weekStats(workouts: Workout[], now = Date.now()) {
  const start = startOfWeek(now);
  const ws = workouts.filter((w) => w.status === 'finished' && !w.deleted && w.startedAt >= start && w.startedAt < start + 7 * DAY);
  const days = new Set(ws.map((w) => dayKey(w.startedAt)));
  const minutes = Math.round(ws.reduce((a, w) => a + workoutDurationMs(w), 0) / MIN);
  return { days: days.size, minutes };
}

/** Records on this workout: sets that match an all-time best. */
export function recordsIn(w: Workout, exercises: Record<string, Exercise>, all: Workout[]): string[] {
  const out: string[] = [];
  for (const e of w.entries) {
    const ex = exercises[e.exerciseId];
    if (!ex) continue;
    // The first session is a baseline, not a record.
    const earlier = all.filter((x) => x.status === 'finished' && !x.deleted && x.startedAt < w.startedAt && x.entries.some((y) => y.exerciseId === ex.id && entryHasWork(y)));
    if (!earlier.length) continue;
    for (const r of personalBests(ex, all)) if (r.workoutId === w.id) out.push(`${ex.name}: ${r.label.toLowerCase()}, ${r.value}`);
  }
  return [...new Set(out)];
}
