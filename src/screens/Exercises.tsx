import { useMemo, useState } from 'react';
import { useData, useNav } from '../lib/hooks';
import { saveExercise } from '../lib/actions';
import { uid, softDelete } from '../lib/db';
import { MUSCLES } from '../lib/seed';
import { Chips, SearchInput, Sheet, TrendChart, Chevron } from '../components/ui';
import {
  cardioSummary, compareSide, describeEntry, findLastSession, fmtWeight, personalBests, sideDone, workingSets,
} from '../lib/logic';
import type { Exercise, ExerciseType, Side, Unit, LoadMode, Workout, WorkoutEntry } from '../lib/types';
import { compare, hasBenchmark } from '../lib/benchmarks';
import { BenchDetail } from './Benchmarks';
import { fmtDate, setupLine } from './Workout';
import { scheduleSync } from '../lib/sync';

const LOAD_MODES: { v: LoadMode; label: string; help: string }[] = [
  { v: 'total', label: 'Total weight', help: 'One number for the whole lift, like a machine stack or a barbell.' },
  { v: 'perHand', label: 'Weight of one dumbbell', help: 'For two dumbbells, enter the weight of one, like 20 lb for a pair of 20s.' },
  { v: 'perSide', label: 'Plates on one side', help: 'For a bar or sled loaded on both sides, enter one side, like 45 lb per side.' },
];

const TYPES: { v: ExerciseType; label: string }[] = [
  { v: 'strength', label: 'Strength' }, { v: 'bodyweight', label: 'Bodyweight' }, { v: 'single', label: 'Single-sided' },
  { v: 'hold', label: 'Timed hold' }, { v: 'cardio', label: 'Cardio' }, { v: 'rounds', label: 'Rounds' },
];

export function ExercisesScreen() {
  const { exercises } = useData();
  const nav = useNav();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const list = exercises.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));
  const groups = [
    { title: 'Favorites', items: list.filter((e) => e.favorite) },
    { title: 'All exercises', items: list.filter((e) => !e.favorite) },
  ];
  return (
    <div className="stack">
      <div className="row between"><h1>Exercises</h1><button className="btn sm primary" onClick={() => setCreating(true)}>+ New</button></div>
      <SearchInput value={q} onChange={setQ} placeholder="Search exercises" />
      {groups.map((g) => g.items.length > 0 && (
        <div key={g.title} className="card">
          <div className="label">{g.title}</div>
          {g.items.map((e) => (
            <div key={e.id} className="list-item" onClick={() => nav.go({ name: 'exercise', id: e.id })}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{e.pinned ? '📌 ' : ''}{e.name}{e.avoid ? <span className="small" style={{ color: 'var(--warn)' }}> · avoid</span> : null}</div>
                <div className="small muted">{TYPES.find((t) => t.v === e.type)?.label} · {e.primaryMuscles.join(', ') || (e.type === 'cardio' || e.type === 'rounds' ? 'Cardio' : 'No muscles')}</div>
              </div>
              <Chevron dir="right" />
            </div>
          ))}
        </div>
      ))}
      {creating && (
        <Sheet title="New exercise" onClose={() => setCreating(false)}>
          <ExerciseForm initial={{}} onSave={async (e) => { await saveExercise(e); setCreating(false); }} />
        </Sheet>
      )}
    </div>
  );
}

export function ExerciseForm({ initial, onSave }: { initial: Partial<Exercise>; onSave: (e: Exercise) => void }) {
  const [e, setE] = useState<Exercise>({
    id: uid(), name: '', type: 'strength', primaryMuscles: [], secondaryMuscles: [], unit: 'lb', loadMode: 'total',
    createdAt: Date.now(), updatedAt: Date.now(), ...initial,
  });
  const [muscles, setMuscles] = useState(false);
  return (
    <div className="stack">
      <label className="f">Name<input className="field" autoComplete="off" name="slay-exercise-name" data-form-type="other" value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} placeholder="e.g. Hack squat" /></label>
      <div><div className="label">Type</div><div className="mt" style={{ marginTop: 6 }}><Chips wrap value={e.type} options={TYPES} onChange={(v) => setE({ ...e, type: v })} /></div></div>
      {(e.type === 'strength' || e.type === 'single' || e.type === 'hold' || e.type === 'bodyweight') && (
        <div>
          <div className="label">{e.type === 'bodyweight' ? 'Unit for added weight or assistance' : 'How do you measure the load?'}</div>
          <div style={{ marginTop: 6 }}>
            <Chips value={e.unit} onChange={(u) => setE({ ...e, unit: u, loadMode: u === 'setting' ? 'total' : e.loadMode })}
              options={[{ v: 'lb', label: 'Pounds' }, { v: 'kg', label: 'Kilograms' }, ...(e.type === 'bodyweight' ? [] : [{ v: 'setting' as Unit, label: 'Machine setting' }])]} />
          </div>
          {e.unit === 'setting' && <p className="tiny muted" style={{ marginTop: 6 }}>Log the number on the machine (like 14). It is never converted to pounds.</p>}
        </div>
      )}
      {e.type === 'strength' && e.unit !== 'setting' && (
        <div>
          <div className="label">What weight will you enter?</div>
          <div className="col" style={{ marginTop: 6 }}>
            {LOAD_MODES.map((m) => (
              <button key={m.v} type="button" className={`btn sm block ${e.loadMode === m.v ? 'on' : ''}`} style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', padding: '10px 14px' }} onClick={() => setE({ ...e, loadMode: m.v })}>
                <span><b>{m.label}</b><br /><span className="tiny muted" style={{ fontWeight: 500 }}>{m.help}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
      {e.type === 'cardio' && (
        <label className="f">Activity
          <select className="field" value={e.cardioKind ?? 'walk'} onChange={(x) => setE({ ...e, cardioKind: x.target.value as Exercise['cardioKind'] })}>
            <option value="walk">Walk</option><option value="run">Run</option><option value="cycle">Cycle</option><option value="stairs">Stairs</option><option value="ski">Ski machine</option><option value="other">Other</option>
          </select>
        </label>
      )}
      {e.type !== 'cardio' && e.type !== 'rounds' && (
        <div className="info" onClick={() => setMuscles(true)} style={{ cursor: 'pointer' }}>
          <div className="label">Muscles (tap to edit)</div>
          <p style={{ marginTop: 4 }}>Primary: {e.primaryMuscles.join(', ') || '—'}</p>
          <p className="small muted">Secondary: {e.secondaryMuscles.join(', ') || '—'}</p>
        </div>
      )}
      <label className="f">Description (optional)<textarea className="field" value={e.description ?? ''} onChange={(x) => setE({ ...e, description: x.target.value || undefined })} /></label>
      <div className="row wrap">
        <button className={`chip ${e.favorite ? 'on' : ''}`} onClick={() => setE({ ...e, favorite: !e.favorite })}>★ Favorite</button>
        <button className={`chip ${e.pinned ? 'on' : ''}`} onClick={() => setE({ ...e, pinned: !e.pinned })}>📌 Pin to progress</button>
        <button className={`chip ${e.avoid ? 'on' : ''}`} onClick={() => setE({ ...e, avoid: !e.avoid })}>Avoid</button>
      </div>
      <button className="btn primary block" disabled={!e.name.trim()} onClick={() => onSave({ ...e, name: e.name.trim() })}>Save</button>
      {muscles && (
        <Sheet title="Muscles" onClose={() => setMuscles(false)}>
          <MuscleEditor primary={e.primaryMuscles} secondary={e.secondaryMuscles} onSave={(p, s) => { setE({ ...e, primaryMuscles: p, secondaryMuscles: s }); setMuscles(false); }} />
        </Sheet>
      )}
    </div>
  );
}

export function MuscleEditor({ primary, secondary, onSave }: { primary: string[]; secondary: string[]; onSave: (p: string[], s: string[]) => void }) {
  const [p, setP] = useState(primary);
  const [s, setS] = useState(secondary);
  const toggle = (m: string) => {
    if (p.includes(m)) { setP(p.filter((x) => x !== m)); setS([...s, m]); }
    else if (s.includes(m)) setS(s.filter((x) => x !== m));
    else setP([...p, m]);
  };
  return (
    <div className="stack">
      <p className="small muted">Tap once for primary, twice for secondary, three times to clear.</p>
      <div className="row wrap">
        {MUSCLES.map((m) => (
          <button key={m} className={`chip ${p.includes(m) ? 'on' : ''}`} style={s.includes(m) ? { borderStyle: 'dashed', borderColor: 'var(--lilac)' } : undefined} onClick={() => toggle(m)}>
            {m}{p.includes(m) ? ' · primary' : s.includes(m) ? ' · secondary' : ''}
          </button>
        ))}
      </div>
      <button className="btn primary block" onClick={() => onSave(p, s)}>Save muscles</button>
    </div>
  );
}

type Metric = 'top' | 'reps' | 'volume' | 'seconds' | 'minutes' | 'left' | 'right';

export function ExerciseDetail({ id }: { id: string }) {
  const { exMap, workouts } = useData();
  const nav = useNav();
  const ex = exMap[id];
  const [editing, setEditing] = useState(false);
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const defaultMetric: Metric = ex?.type === 'cardio' || ex?.type === 'rounds' ? 'minutes' : ex?.type === 'hold' ? 'seconds' : ex?.type === 'single' ? 'left' : ex?.type === 'bodyweight' ? 'reps' : 'top';
  const [metric, setMetric] = useState<Metric>(defaultMetric);

  const sessions = useMemo(() => {
    const out: { w: typeof workouts[number]; e: typeof workouts[number]['entries'][number] }[] = [];
    for (const w of workouts.filter((x) => x.status === 'finished').sort((a, b) => b.startedAt - a.startedAt)) {
      for (const e of w.entries) if (e.exerciseId === id) out.push({ w, e });
    }
    return out;
  }, [workouts, id]);
  if (!ex) return <p className="muted">Exercise not found.</p>;
  const machines = [...new Set(sessions.map((s) => s.e.setup?.machine).filter(Boolean))] as string[];
  const filtered = machineFilter === 'all' ? sessions : sessions.filter((s) => (s.e.setup?.machine ?? '') === machineFilter);
  const pbs = personalBests(ex, workouts);

  const valueOf = (s: (typeof sessions)[number]): number | undefined => {
    const sets = workingSets(s.e);
    const isSetting = sets.some((x) => x.unit === 'setting');
    switch (metric) {
      case 'top': return sets.length ? Math.max(...sets.map((x) => x.weight ?? 0)) : undefined;
      case 'reps': return sets.reduce((a, x) => a + (x.reps ?? 0), 0) || undefined;
      case 'volume': return isSetting ? undefined : sets.reduce((a, x) => a + (x.reps ?? 0) * (x.weight ?? 0), 0) || undefined;
      case 'seconds': return sets.length ? Math.max(...sets.map((x) => x.seconds ?? 0)) : undefined;
      case 'minutes': return s.e.cardio ? cardioSummary(s.e.cardio.blocks).totalMinutes : sets.reduce((a, x) => a + (x.durationMin ?? ((x.rounds ?? 0) * (x.workSec ?? 0)) / 60), 0);
      case 'left': case 'right': {
        const v = sets.filter((x) => sideDone(x[metric])).map((x) => x[metric]!.reps ?? 0);
        return v.length ? Math.max(...v) : undefined;
      }
    }
  };
  const points = filtered.map((s) => ({ x: s.w.startedAt, y: valueOf(s) })).filter((p) => p.y !== undefined).reverse() as { x: number; y: number }[];
  const metricOptions: { v: Metric; label: string }[] =
    ex.type === 'cardio' || ex.type === 'rounds' ? [{ v: 'minutes', label: 'Minutes' }] :
    ex.type === 'hold' ? [{ v: 'seconds', label: 'Longest hold' }] :
    ex.type === 'single' ? [{ v: 'left', label: 'Left reps' }, { v: 'right', label: 'Right reps' }] :
    ex.type === 'bodyweight' ? [{ v: 'reps', label: 'Total reps' }] :
    [{ v: 'top', label: 'Top weight/setting' }, { v: 'reps', label: 'Total reps' }, { v: 'volume', label: 'Volume (lb/kg only)' }];

  return (
    <div className="stack">
      <div className="row between">
        <button className="btn sm ghost" onClick={nav.back}><Chevron dir="left" circle={false} /> Back</button>
        <button className="btn sm" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <h1>{ex.name}</h1>
      {ex.description && <p className="muted small">{ex.description}</p>}
      <div className="small muted">
        {ex.primaryMuscles.length ? `Primary: ${ex.primaryMuscles.join(', ')}` : ''}{ex.secondaryMuscles.length ? ` · Secondary: ${ex.secondaryMuscles.join(', ')}` : ''}
      </div>
      {ex.setup && setupLine(ex.setup) && <div className="info small">Saved setup: {setupLine(ex.setup)}</div>}

      {ex.type === 'single' && <SideProgress ex={ex} />}

      <ExerciseBench ex={ex} sessions={sessions} />

      {pbs.length > 0 && (
        <div className="card">
          <div className="label">Personal bests</div>
          {pbs.map((p) => (
            <div key={p.label + p.value} className="list-item" onClick={() => nav.go({ name: 'summary', id: p.workoutId })}>
              <div className="grow"><div className="small muted">{p.label}</div><div style={{ fontWeight: 700 }}>{p.value}</div></div>
              <span className="small muted">{new Date(p.startedAt).toLocaleDateString()}</span><Chevron dir="right" />
            </div>
          ))}
          <p className="tiny muted mt">Warm-ups and unfinished sets are excluded. Machine settings are compared only on the same machine and never ranked as weight.</p>
        </div>
      )}

      <div className="card">
        <div className="row between"><div className="label">Trend</div></div>
        <div className="mt"><Chips value={metric} onChange={setMetric} options={metricOptions} /></div>
        {machines.length > 0 && (
          <div className="mt"><Chips value={machineFilter} onChange={setMachineFilter} options={[{ v: 'all', label: 'All machines' }, ...machines.map((m) => ({ v: m, label: m }))]} /></div>
        )}
        <div className="mt"><TrendChart points={points} /></div>
      </div>

      <div className="card">
        <div className="label">History</div>
        {!filtered.length && <p className="muted small mt">No sessions yet.</p>}
        {filtered.map(({ w, e }) => (
          <div key={e.id} className="list-item" onClick={() => nav.go({ name: 'summary', id: w.id })}>
            <div className="grow">
              <div className="small muted">{fmtDate(w.startedAt)}{e.setup?.machine ? ` · ${e.setup.machine}` : ''}</div>
              <div>{describeEntry(e, ex)}</div>
              {e.note && <div className="small muted">{e.note}</div>}
            </div>
            <Chevron dir="right" />
          </div>
        ))}
      </div>
      <button className="btn danger block ghost" onClick={async () => {
        if (confirm(`Delete ${ex.name}? Past workouts keep their sets.`)) { await softDelete('exercises', ex.id); scheduleSync(); nav.back(); }
      }}>Delete exercise</button>

      {editing && (
        <Sheet title="Edit exercise" onClose={() => setEditing(false)}>
          <ExerciseForm initial={ex} onSave={async (e) => { await saveExercise(e); setEditing(false); }} />
        </Sheet>
      )}
    </div>
  );
}

/** Left first, right alongside for reference. Each side is compared with its own last session. */
export function SideProgress({ ex, compact }: { ex: Exercise; compact?: boolean }) {
  const { workouts } = useData();
  const nav = useNav();
  const rows = (['left', 'right'] as Side[]).map((side) => {
    const last = findLastSession(ex.id, workouts, { side });
    const prev = last ? findLastSession(ex.id, workouts.filter((w) => w.startedAt < last.workout.startedAt), { side, machine: last.entry.setup?.machine }) : null;
    const top = last?.entry.sets.find((s) => !s.warmup && sideDone(s[side]));
    return { side, last, top, change: last ? compareSide(side, last.entry, prev?.entry ?? null, ex.unit) : null };
  });
  return (
    <div className={compact ? '' : 'card'} onClick={compact ? () => nav.go({ name: 'exercise', id: ex.id }) : undefined} style={compact ? { cursor: 'pointer' } : undefined}>
      {compact ? <h3>{ex.name}</h3> : <div className="label">Left vs right</div>}
      <div className="row mt" style={{ alignItems: 'stretch' }}>
        {rows.map((r) => (
          <div key={r.side} className="info grow" style={r.side === 'left' ? { background: 'var(--lilac-soft)', border: '1px solid rgba(196,167,245,.4)' } : undefined}>
            <div className="label" style={r.side === 'left' ? { color: 'var(--lilac)' } : undefined}>{r.side === 'left' ? 'Left' : 'Right'}</div>
            {r.top ? (
              <>
                <div style={{ fontWeight: 800, fontSize: 18, marginTop: 4 }}>{fmtWeight(r.top[r.side]!.weight, r.top.unit)} × {r.top[r.side]!.reps}</div>
                <div className="tiny muted">{new Date(r.last!.workout.startedAt).toLocaleDateString()}</div>
                {r.change && <div className="small pill-good">{r.change}</div>}
              </>
            ) : <div className="small muted" style={{ marginTop: 4 }}>Not logged yet</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function ExerciseBench({ ex, sessions }: { ex: Exercise; sessions: { w: Workout; e: WorkoutEntry }[] }) {
  const { settings } = useData();
  if (ex.type === 'cardio' || ex.type === 'rounds') return null;
  const last = sessions.find((s) => workingSets(s.e).length);
  return (
    <div className="card">
      <div className="label">How you compare</div>
      <div style={{ marginTop: 6 }}>
        {!hasBenchmark(ex)
          ? <p className="small muted">No matching benchmark yet. There's no published chart for this exercise by age and size, so the app sticks to your own progress below.</p>
          : last
            ? <><div className="tiny muted" style={{ marginBottom: 4 }}>From your last session, {fmtDate(last.w.startedAt)}</div><BenchDetail r={compare(last.e, ex, last.w, settings.profile)} /></>
            : <p className="small muted">Log a session to see how you compare.</p>}
      </div>
    </div>
  );
}
