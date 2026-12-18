import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, softDelete, uid } from '../lib/db';
import { useData, useDbKey, useNav } from '../lib/hooks';
import { saveExercise, saveRoutine, saveWorkout, startWorkout } from '../lib/actions';
import { describeEntry, fmtDuration, muscleBreakdown, recordsIn, workoutDurationMs, cardioSummary } from '../lib/logic';
import { MuscleChart, Sheet, Chevron } from '../components/ui';
import { MuscleEditor } from './Exercises';
import { fmtDate, toLocalInput } from './Workout';
import { scheduleSync } from '../lib/sync';
import type { Workout } from '../lib/types';
import { compareWorkout } from '../lib/benchmarks';
import { WorkoutBenchCard } from './Benchmarks';

export function SummaryScreen({ id }: { id: string }) {
  const k = useDbKey();
  const w = useLiveQuery(() => db().workouts.get(id), [id, k]);
  const { exMap, workouts, settings } = useData();
  const nav = useNav();
  const [sel, setSel] = useState<string | null>(null);
  const [musclesFor, setMusclesFor] = useState<string | null>(null);
  const [routineName, setRoutineName] = useState<string | null>(null);
  if (!w) return <p className="muted">Loading…</p>;

  const b = muscleBreakdown(w.entries, exMap);
  const records = w.status === 'finished' ? recordsIn(w, exMap, workouts) : [];
  const dur = workoutDurationMs(w);
  const pausedMin = Math.round(w.pauses.reduce((a, p) => a + ((p.end ?? w.endedAt ?? Date.now()) - p.start), 0) / 60000);
  const update = (fn: (x: Workout) => void) => { const c: Workout = JSON.parse(JSON.stringify(w)); fn(c); return saveWorkout(c, false); };
  const entryFor = musclesFor ? w.entries.find((e) => e.id === musclesFor) : null;

  return (
    <div className="stack">
      <div className="row between">
        <button className="btn sm ghost" onClick={() => nav.go({ name: 'home' })}><Chevron dir="left" circle={false} /> Home</button>
        <button className="btn sm" onClick={() => nav.go({ name: 'workout', id: w.id })}>Edit sets</button>
      </div>
      <div>
        <div className="label">{w.status === 'finished' ? 'Workout summary' : 'In progress'}</div>
        <h1>{fmtDate(w.startedAt)}</h1>
      </div>

      <div className="card">
        <div className="row between">
          <div><div className="label">Duration</div><div style={{ fontSize: 28, fontWeight: 800 }}>{fmtDuration(dur)}</div></div>
          <div style={{ textAlign: 'right' }}>
            <div className="label">Cardio</div><div style={{ fontSize: 28, fontWeight: 800 }}>{b.cardioMinutes} min</div>
          </div>
        </div>
        {pausedMin > 0 && <p className="small muted">Excludes {pausedMin} min paused. Rests between sets count.</p>}
        <div className="col mt">
          <label className="f grow">Started<input className="field" autoComplete="off" type="datetime-local" value={toLocalInput(w.startedAt)} onChange={(e) => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) update((x) => { x.startedAt = t; }); }} /></label>
          {w.endedAt && <label className="f grow">Ended<input className="field" autoComplete="off" type="datetime-local" value={toLocalInput(w.endedAt)} onChange={(e) => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) update((x) => { x.endedAt = t; }); }} /></label>}
        </div>
      </div>

      {records.length > 0 && (
        <div className="card accent">
          <div className="label">Records</div>
          {records.map((r) => <p key={r} style={{ marginTop: 6 }}>🏆 {r}</p>)}
        </div>
      )}

      {w.status === 'finished' && <WorkoutBenchCard items={compareWorkout(w, exMap, settings.profile)} compareOn={!!settings.profile?.compare} />}

      <div className="card">
        <div className="label">Exercises</div>
        {w.entries.map((e) => {
          const ex = exMap[e.exerciseId];
          if (!ex) return null;
          return (
            <div key={e.id} className="list-item" style={{ cursor: 'default' }}>
              <div className="grow">
                <div style={{ fontWeight: 600 }} onClick={() => nav.go({ name: 'exercise', id: ex.id })}>{ex.name}</div>
                <div className="small muted">{describeEntry(e, ex)}{e.setup?.machine ? ` · ${e.setup.machine}` : ''}</div>
                {ex.type === 'cardio' && e.cardio && cardioSummary(e.cardio.blocks).distanceEstimated && <div className="tiny muted">Distance estimated from speed and time</div>}
              </div>
              {ex.type !== 'cardio' && ex.type !== 'rounds' && <button className="btn xs" onClick={() => setMusclesFor(e.id)}>Muscles</button>}
            </div>
          );
        })}
        {!w.entries.length && <p className="muted small mt">No exercises logged.</p>}
      </div>

      {b.totalSets > 0 && (
        <div className="card"><MuscleChart b={b} selected={sel} onTap={(m) => setSel(sel === m ? null : m)} /></div>
      )}

      <div className="card">
        <label className="f">Workout note<textarea className="field" value={w.note ?? ''} placeholder="How did it go?" onChange={(e) => update((x) => { x.note = e.target.value || undefined; })} /></label>
      </div>

      <div className="col">
        {routineName === null
          ? <button className="btn block" onClick={() => setRoutineName(fmtDate(w.startedAt).split(',')[0] + ' routine')}>Save as routine</button>
          : (
            <div className="row">
              <input className="field grow" value={routineName} onChange={(e) => setRoutineName(e.target.value)} />
              <button className="btn primary" onClick={async () => {
                await saveRoutine({ id: uid(), name: routineName || 'Routine', exerciseIds: w.entries.map((e) => e.exerciseId), createdAt: Date.now(), updatedAt: Date.now(), favorite: true });
                setRoutineName(null);
                nav.toast('Routine saved');
              }}>Save</button>
            </div>
          )}
        <button className="btn block" onClick={async () => { const nw = await startWorkout({ from: w }); nav.go({ name: 'workout', id: nw.id }); }}>Do this workout again</button>
        <button className="btn block ghost danger" onClick={async () => {
          if (confirm('Delete this workout? This cannot be undone.')) { await softDelete('workouts', w.id); scheduleSync(); nav.go({ name: 'home' }); }
        }}>Delete workout</button>
      </div>

      {entryFor && (
        <Sheet title={`Muscles: ${exMap[entryFor.exerciseId]?.name}`} onClose={() => setMusclesFor(null)}>
          <MuscleEditor
            primary={entryFor.primaryMuscles ?? exMap[entryFor.exerciseId]?.primaryMuscles ?? []}
            secondary={entryFor.secondaryMuscles ?? exMap[entryFor.exerciseId]?.secondaryMuscles ?? []}
            onSave={async (p, s) => {
              await update((x) => { const e = x.entries.find((y) => y.id === entryFor.id); if (e) { e.primaryMuscles = p; e.secondaryMuscles = s; } });
              const ex = exMap[entryFor.exerciseId];
              if (ex) await saveExercise({ ...ex, primaryMuscles: p, secondaryMuscles: s });
              setMusclesFor(null);
            }}
          />
          <p className="tiny muted mt">Updates this session's chart and is saved for this exercise from now on. Other past workouts stay unchanged.</p>
        </Sheet>
      )}
    </div>
  );
}
