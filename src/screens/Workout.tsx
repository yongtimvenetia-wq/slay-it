import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../lib/db';
import { useData, useDbKey, useNav, useNow } from '../lib/hooks';
import { finishWorkout, newEntry, saveExercise, saveWorkout } from '../lib/actions';
import {
  cardioSummary, compareAssisted, compareSide, daysAgoLabel, describeEntry, findLastSession,
  fmtClock, fmtWeight, isPaused, isStale, personalBests, sideDone, suggestTarget, workoutDurationMs, workingSets,
  type TargetSuggestion,
} from '../lib/logic';
import { addRest, skipRest, startRest, useRest } from '../lib/rest';
import type { CardioBlock, CardioSegment, Effort, Exercise, SetEntry, Side, Unit, Workout, WorkoutEntry } from '../lib/types';
import { Chips, Sheet, Stepper } from '../components/ui';
import { AddExerciseSheet } from './AddExercise';
import { MuscleEditor } from './Exercises';

type Mutator = (fn: (w: Workout) => void) => Promise<void>;
let queue: Promise<void> = Promise.resolve();

export function WorkoutScreen({ id }: { id: string }) {
  const k = useDbKey();
  const w = useLiveQuery(() => db().workouts.get(id), [id, k]);
  const { exMap, workouts, settings } = useData();
  const nav = useNav();
  const now = useNow(1000);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [staleTime, setStaleTime] = useState<string | null>(null);

  // Edits are queued so quick taps never overwrite each other.
  const mutate: Mutator = (fn) => {
    queue = queue.then(async () => {
      const cur = await db().workouts.get(id);
      if (!cur) return;
      const copy: Workout = JSON.parse(JSON.stringify(cur));
      fn(copy);
      await saveWorkout(copy);
    }).catch((e) => console.error(e));
    return queue;
  };

  if (!w) return <div className="muted">Loading…</div>;
  const editingPast = w.status === 'finished';
  const paused = isPaused(w);
  const elapsed = workoutDurationMs(w, now);
  const openEntry = openId ?? w.entries[w.entries.length - 1]?.id ?? null;

  const addExercise = async (ex: Exercise) => {
    const e = newEntry(ex.id, ex);
    await mutate((x) => { x.entries.push(e); });
    setOpenId(e.id);
    setAdding(false);
  };

  const finish = async (at?: number) => {
    const done = await finishWorkout(w, at, exMap);
    nav.go({ name: 'summary', id: done.id });
  };

  return (
    <div>
      <div className="timerbar">
        <div className="row between">
          <div className="row">
          <button className="btn xs ghost" aria-label="Home" onClick={() => nav.go({ name: 'home' })}>‹</button>
          <div>
            <div className="label">{editingPast ? 'Editing past workout' : paused ? 'Paused' : 'Workout'}</div>
            <div className="clock">{editingPast ? new Date(w.startedAt).toLocaleDateString() : fmtClock(elapsed)}</div>
          </div>
          </div>
          <div className="row">
            {!editingPast && (
              <button className="btn sm" onClick={() => mutate((x) => {
                if (isPaused(x)) x.pauses[x.pauses.length - 1].end = Date.now();
                else x.pauses.push({ start: Date.now() });
              })}>{paused ? 'Resume' : 'Pause'}</button>
            )}
            {editingPast
              ? <button className="btn sm primary" onClick={() => nav.go({ name: 'summary', id: w.id })}>Done</button>
              : <button className="btn sm primary" onClick={() => finish()}>Finish</button>}
          </div>
        </div>
        {!editingPast && <RestBar />}
      </div>

      {!editingPast && isStale(w, now) && (
        <div className="card accent mb">
          <h3>Still training?</h3>
          <p className="small muted mt">Your last logged activity was at {new Date(w.lastActivityAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Nothing will be discarded.</p>
          <div className="col mt">
            <button className="btn block" onClick={() => mutate((x) => { x.staleAnswered = Date.now(); })}>Keep going</button>
            <button className="btn block" onClick={() => finish(w.lastActivityAt)}>End at my last activity</button>
            {staleTime === null
              ? <button className="btn block ghost" onClick={() => setStaleTime(toLocalInput(w.lastActivityAt))}>Pick another end time</button>
              : (
                <div className="row">
                  <input className="field grow" type="datetime-local" value={staleTime} onChange={(e) => setStaleTime(e.target.value)} />
                  <button className="btn" onClick={() => finish(new Date(staleTime).getTime())}>End</button>
                </div>
              )}
          </div>
        </div>
      )}

      <div className="stack">
        {w.entries.map((e) => (
          <EntryCard
            key={e.id}
            w={w}
            entry={e}
            ex={exMap[e.exerciseId]}
            open={openEntry === e.id}
            onToggle={() => setOpenId(openEntry === e.id ? '' : e.id)}
            mutate={mutate}
            workouts={workouts}
            restSeconds={settings.restSeconds}
            defaultUnit={settings.defaultUnit}
          />
        ))}
      </div>

      {!w.entries.length && (
        <div className="card center mt">
          <p className="muted">Add your first exercise. Favorites and recent ones are at the top.</p>
        </div>
      )}
      <button className="btn primary block big-btn mt" onClick={() => setAdding(true)}>+ Add exercise</button>
      {adding && <AddExerciseSheet onClose={() => setAdding(false)} onPick={addExercise} />}
    </div>
  );
}

export function toLocalInput(ts: number) {
  const d = new Date(ts);
  const off = d.getTimezoneOffset();
  return new Date(ts - off * 60000).toISOString().slice(0, 16);
}

function RestBar() {
  const r = useRest();
  const now = useNow(250);
  if (!r) return null;
  const left = Math.max(0, r.endsAt - now);
  return (
    <div className="rest">
      <div className="row between">
        <div><span className="label">Rest</span> <span className="clock">{fmtClock(left)}</span></div>
        <div className="row">
          <button className="btn xs" onClick={() => addRest(-15)}>−15</button>
          <button className="btn xs" onClick={() => addRest(30)}>+30</button>
          <button className="btn xs" onClick={skipRest}>Skip</button>
        </div>
      </div>
      <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${(left / (r.total * 1000)) * 100}%` }} /></div>
    </div>
  );
}

// ------------------------------------------------------------------

function EntryCard({ w, entry, ex, open, onToggle, mutate, workouts, restSeconds, defaultUnit }: {
  w: Workout; entry: WorkoutEntry; ex?: Exercise; open: boolean; onToggle: () => void; mutate: Mutator;
  workouts: Workout[]; restSeconds: number; defaultUnit: 'lb' | 'kg';
}) {
  const nav = useNav();
  const [showSetup, setShowSetup] = useState(false);
  const [editMuscles, setEditMuscles] = useState(false);
  const [otherMachine, setOtherMachine] = useState(false);
  const machine = entry.setup?.machine ?? '';
  const last = useMemo(
    () => ex ? findLastSession(ex.id, workouts, { excludeId: w.id, machine: otherMachine ? undefined : machine || undefined }) ?? (machine ? null : null) : null,
    [ex, workouts, w.id, machine, otherMachine],
  );
  const lastAnyMachine = useMemo(() => (ex && machine ? findLastSession(ex.id, workouts, { excludeId: w.id }) : null), [ex, workouts, w.id, machine]);
  const lastLeft = useMemo(() => ex?.type === 'single' ? findLastSession(ex.id, workouts, { excludeId: w.id, side: 'left', machine: machine || undefined }) : null, [ex, workouts, w.id, machine]);
  const lastRight = useMemo(() => ex?.type === 'single' ? findLastSession(ex.id, workouts, { excludeId: w.id, side: 'right', machine: machine || undefined }) : null, [ex, workouts, w.id, machine]);

  if (!ex) return <div className="card">Unknown exercise</div>;
  const idx = w.entries.findIndex((x) => x.id === entry.id);
  const upd = (fn: (e: WorkoutEntry) => void) => mutate((x) => { const e = x.entries.find((y) => y.id === entry.id); if (e) fn(e); });
  const doneCount = workingSets(entry).length;
  const lastSets = last ? last.entry.sets.filter((s) => !s.warmup) : [];

  const suggestions: TargetSuggestion[] = [];
  if (ex.type === 'single') {
    const l = suggestTarget(ex, lastLeft?.entry ?? null, 'left');
    const r = suggestTarget(ex, lastRight?.entry ?? null, 'right');
    if (l) suggestions.push(l);
    if (r) suggestions.push(r);
  } else {
    const s = suggestTarget(ex, last?.entry ?? null);
    if (s) suggestions.push(s);
  }

  const applyTarget = (s: TargetSuggestion | null) => upd((e) => {
    if (!s) { e.target = null; return; }
    e.target = s.plan;
    const unit = ex.unit === 'setting' ? 'setting' : (last?.entry.sets.find((x) => !x.warmup)?.unit ?? ex.unit);
    if (ex.type === 'cardio') return;
    const count = s.plan.reps?.length ?? s.plan.seconds?.length ?? 0;
    // Pre-fill empty, unlogged sets with the plan. Nothing counts until you tick it.
    for (let i = 0; i < count; i++) {
      const working = e.sets.filter((x) => !x.warmup);
      let set = working[i];
      if (!set) { set = { id: uid(), unit }; e.sets.push(set); }
      if (ex.type === 'single' && s.plan.side) {
        const sv = set[s.plan.side] ?? {};
        if (!sv.done) set[s.plan.side] = { ...sv, reps: s.plan.reps?.[i], weight: s.plan.weight };
      } else if (!set.done) {
        if (s.plan.reps) set.reps = s.plan.reps[i];
        if (s.plan.seconds) set.seconds = s.plan.seconds[i];
        if (s.plan.weight !== undefined) set.weight = s.plan.weight;
        if (last) {
          const ls = last.entry.sets.filter((x) => !x.warmup)[i] ?? last.entry.sets.filter((x) => !x.warmup).slice(-1)[0];
          if (ls) { set.bwMode = ls.bwMode; set.assistType = ls.assistType; if (s.plan.weight === undefined) set.weight = ls.weight; }
        }
      }
    }
  });

  const repeatLast = () => upd((e) => {
    if (!last) return;
    if (ex.type === 'cardio' && last.entry.cardio) { e.cardio = JSON.parse(JSON.stringify(last.entry.cardio)); return; }
    const copies = last.entry.sets.filter((s) => !s.warmup).map((s) => ({
      ...s, id: uid(), done: false, doneAt: undefined,
      left: s.left ? { ...s.left, done: false, effort: undefined } : undefined,
      right: s.right ? { ...s.right, done: false, effort: undefined } : undefined,
    }));
    e.sets = [...e.sets.filter((s) => s.warmup || isLogged(s)), ...copies];
    e.target = { reason: 'Repeat last time.', reps: copies.map((s) => s.reps ?? 0) };
  });

  const addSet = (warmup = false) => upd((e) => {
    const prev = [...e.sets].reverse().find((s) => !!s.warmup === warmup) ?? e.sets[e.sets.length - 1];
    const unit: Unit = prev?.unit ?? (ex.unit === 'setting' ? 'setting' : lastSets[0]?.unit ?? (ex.unit || defaultUnit));
    e.sets.push({ id: uid(), warmup, unit, bwMode: prev?.bwMode, weight: prev?.weight, assistType: prev?.assistType, seconds: ex.type === 'hold' ? prev?.seconds : undefined });
  });

  const sameAsLast = () => upd((e) => {
    const prev = [...e.sets].reverse().find((s) => !s.warmup && isLogged(s));
    if (!prev) return;
    e.sets.push({ ...prev, id: uid(), done: true, doneAt: Date.now(),
      left: prev.left ? { ...prev.left, done: sideDone(prev.left) } : undefined,
      right: prev.right ? { ...prev.right, done: sideDone(prev.right) } : undefined,
    });
    startRest(restSeconds);
  });

  const onSetDone = () => startRest(restSeconds);
  const pbs = personalBests(ex, workouts);

  return (
    <div className={`ex-card ${open ? 'open' : ''}`}>
      <div className="ex-head" onClick={onToggle}>
        <div className="grow">
          <h3>{ex.name}</h3>
          <div className="small muted">
            {ex.type === 'cardio' && entry.cardio ? `${cardioSummary(entry.cardio.blocks).totalMinutes} min` : `${doneCount} set${doneCount === 1 ? '' : 's'} done`}
            {machine ? ` · ${machine}` : ''}
            {entry.supersetGroup ? ' · superset' : ''}
          </div>
        </div>
        <span className="muted">{open ? '▴' : '▾'}</span>
      </div>
      {open && (
        <div className="ex-body stack">
          {/* Last time */}
          {ex.type === 'single' ? (
            <div className="info">
              <div className="label">Last time</div>
              {(['left', 'right'] as Side[]).map((side) => {
                const ls = side === 'left' ? lastLeft : lastRight;
                return (
                  <div key={side} className="mt" style={{ marginTop: 6 }}>
                    <b style={{ color: side === 'left' ? 'var(--lilac)' : undefined }}>{side === 'left' ? 'Left' : 'Right'}:</b>{' '}
                    {ls ? <>{fmtDate(ls.workout.startedAt)}, {daysAgoLabel(ls.workout.startedAt)}. {ls.entry.sets.filter((s) => !s.warmup && sideDone(s[side])).map((s) => `${fmtWeight(s[side]!.weight, s.unit)} × ${s[side]!.reps}`).join(', ')}</> : <span className="muted">No history yet</span>}
                    {ls && <div className="pill-good small">{compareSide(side, entry, ls.entry, ex.unit) ?? ''}</div>}
                  </div>
                );
              })}
            </div>
          ) : last ? (
            <div className="info">
              <div className="label">Last time{machine && !otherMachine ? ` on ${machine}` : ''}</div>
              <p style={{ marginTop: 6 }}>{fmtDate(last.workout.startedAt)}, {daysAgoLabel(last.workout.startedAt)}. {describeEntry(last.entry, ex)}.</p>
              {last.entry.effort && <p className="small muted">You marked it {effortWord(last.entry.effort)}.</p>}
              {last.entry.note && <p className="small muted">Note: {last.entry.note}</p>}
              {last.entry.setup && setupLine(last.entry.setup) && <p className="small muted">Setup: {setupLine(last.entry.setup)}</p>}
            </div>
          ) : (
            <div className="info">
              <div className="label">Last time</div>
              <p style={{ marginTop: 6 }}>No previous session{machine ? ` on ${machine}` : ''}. Log today to set your baseline.</p>
              {ex.startingValue && <p className="small muted">Starting estimate: {ex.startingValue}</p>}
              {machine && lastAnyMachine && (
                <button className="btn xs mt" onClick={() => setOtherMachine(true)}>See history on other machines</button>
              )}
            </div>
          )}

          {/* Target */}
          {entry.target === undefined && suggestions.length > 0 && (
            <div className="info target">
              <div className="label">Optional target</div>
              {suggestions.map((s, i) => <p key={i} style={{ marginTop: 6 }}>{s.plan.reason}</p>)}
              <div className="row wrap mt" style={{ marginTop: 10 }}>
                {suggestions.map((s, i) => (
                  <button key={i} className="btn sm primary" onClick={() => applyTarget(s)}>
                    {suggestions.length > 1 ? `Use ${s.plan.side}` : s.kind === 'progress' ? 'Accept' : 'Use it'}
                  </button>
                ))}
                {last && <button className="btn sm" onClick={repeatLast}>Repeat last</button>}
                <button className="btn sm ghost" onClick={() => applyTarget(null)}>Skip</button>
              </div>
              <p className="tiny muted" style={{ marginTop: 6 }}>Accepting fills in the sets so you can edit them. The target stays separate from what you log.</p>
            </div>
          )}
          {entry.target && <p className="small muted">Target: {entry.target.reason} <button className="btn xs ghost" onClick={() => upd((e) => { e.target = undefined; })}>Change</button></p>}

          {/* Sets */}
          {ex.type === 'cardio'
            ? <CardioEditor entry={entry} upd={upd} />
            : (
              <div>
                {entry.sets.map((s, i) => (
                  <SetRow key={s.id} ex={ex} set={s} index={entry.sets.slice(0, i + 1).filter((x) => !!x.warmup === !!s.warmup).length}
                    prev={s.warmup ? undefined : lastSets[entry.sets.slice(0, i).filter((x) => !x.warmup).length]}
                    onChange={(fn) => upd((e) => { const t = e.sets.find((x) => x.id === s.id); if (t) fn(t); })}
                    onRemove={() => upd((e) => { e.sets = e.sets.filter((x) => x.id !== s.id); })}
                    onDone={onSetDone}
                  />
                ))}
                <div className="row wrap mt">
                  <button className="btn sm grow" onClick={() => addSet(false)}>+ Set</button>
                  <button className="btn sm grow" onClick={sameAsLast} disabled={!entry.sets.some((s) => !s.warmup && isLogged(s))}>Same as last set</button>
                  <button className="btn sm" onClick={() => addSet(true)}>+ Warm-up</button>
                </div>
              </div>
            )}

          {/* Effort */}
          {(ex.type === 'single' ? null : (
            <div>
              <div className="label">How did it feel? (optional)</div>
              <div className="row mt" style={{ marginTop: 6 }}>
                {(['easy', 'right', 'hard'] as Effort[]).map((ef) => (
                  <button key={ef} className={`btn sm grow ${entry.effort === ef ? 'on' : ''}`} onClick={() => upd((e) => { e.effort = e.effort === ef ? undefined : ef; })}>{effortWord(ef, true)}</button>
                ))}
              </div>
            </div>
          ))}

          {/* More */}
          <div className="row wrap">
            <button className="btn xs" onClick={() => setShowSetup(true)}>Machine setup</button>
            <button className="btn xs" onClick={() => setEditMuscles(true)}>Muscles</button>
            <button className="btn xs" onClick={() => nav.go({ name: 'exercise', id: ex.id })}>History</button>
            {idx > 0 && <button className="btn xs" onClick={() => mutate((x) => {
              const a = x.entries[idx - 1], b = x.entries[idx];
              const g = a.supersetGroup ?? uid();
              if (b.supersetGroup && b.supersetGroup === a.supersetGroup) { delete b.supersetGroup; } else { a.supersetGroup = g; b.supersetGroup = g; }
            })}>{entry.supersetGroup && entry.supersetGroup === w.entries[idx - 1]?.supersetGroup ? 'Unlink superset' : 'Superset with above'}</button>}
            {idx > 0 && <button className="btn xs" onClick={() => mutate((x) => { const [e] = x.entries.splice(idx, 1); x.entries.splice(idx - 1, 0, e); })}>Move up</button>}
            <button className="btn xs danger" onClick={() => { if (!entry.sets.some(isLogged) || confirm(`Remove ${ex.name} and its sets from this workout?`)) mutate((x) => { x.entries = x.entries.filter((y) => y.id !== entry.id); }); }}>Remove</button>
          </div>
          <input className="field" placeholder="Note for this exercise (optional)" value={entry.note ?? ''} onChange={(e) => upd((x) => { x.note = e.target.value || undefined; })} />
          {pbs.length > 0 && (
            <div className="small muted">
              {pbs.slice(0, 3).map((p) => (
                <div key={p.label + p.value}>🏆 {p.label}: <a onClick={() => nav.go({ name: 'summary', id: p.workoutId })} style={{ cursor: 'pointer' }}>{p.value}</a></div>
              ))}
            </div>
          )}
        </div>
      )}
      {showSetup && <SetupSheet entry={entry} ex={ex} onClose={() => setShowSetup(false)} onSave={async (setup, remember) => {
        await upd((e) => { e.setup = setup; });
        if (remember) await saveExercise({ ...ex, setup });
        setShowSetup(false);
      }} />}
      {editMuscles && (
        <Sheet title="Muscles" onClose={() => setEditMuscles(false)}>
          <MuscleEditor
            primary={entry.primaryMuscles ?? ex.primaryMuscles}
            secondary={entry.secondaryMuscles ?? ex.secondaryMuscles}
            onSave={async (p, s) => {
              await upd((e) => { e.primaryMuscles = p; e.secondaryMuscles = s; });
              await saveExercise({ ...ex, primaryMuscles: p, secondaryMuscles: s });
              setEditMuscles(false);
            }}
          />
          <p className="tiny muted mt">Saved for this exercise on all your devices and used from now on. Earlier workouts stay as they were.</p>
        </Sheet>
      )}
    </div>
  );
}

export const isLogged = (s: SetEntry) => !!s.done || sideDone(s.left) || sideDone(s.right);
export const effortWord = (e: Effort, cap = false) => {
  const w = e === 'easy' ? 'easy' : e === 'right' ? 'about right' : 'hard';
  return cap ? w[0].toUpperCase() + w.slice(1) : w;
};
export const fmtDate = (ts: number) => new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
export const setupLine = (s: Exercise['setup']) => s ? [s.gym, s.machine, s.variation, s.seat && `seat ${s.seat}`, s.pin && `pin ${s.pin}`, s.handle].filter(Boolean).join(' · ') : '';

function SetupSheet({ entry, ex, onClose, onSave }: { entry: WorkoutEntry; ex: Exercise; onClose: () => void; onSave: (s: NonNullable<Exercise['setup']>, remember: boolean) => void }) {
  const [s, setS] = useState({ ...(entry.setup ?? ex.setup ?? {}) });
  const f = (k: keyof typeof s, label: string, ph: string) => (
    <label className="f">{label}<input className="field" value={s[k] ?? ''} placeholder={ph} onChange={(e) => setS({ ...s, [k]: e.target.value || undefined })} /></label>
  );
  return (
    <Sheet title="Machine setup" onClose={onClose}>
      <div className="stack">
        {f('gym', 'Gym', 'e.g. Downtown gym')}
        {f('machine', 'Machine nickname', 'e.g. Blue leg press')}
        {f('variation', 'Variation', 'e.g. Rope, one leg')}
        <div className="row">{f('seat', 'Seat position', 'e.g. 4')}{f('pin', 'Pin setting', 'e.g. 7')}</div>
        {f('handle', 'Handle', 'e.g. Rope')}
        <p className="tiny muted">History is compared only on the same machine. Settings are never converted to pounds.</p>
        <button className="btn primary block" onClick={() => onSave(s, true)}>Save and remember</button>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------

function SetRow({ ex, set, index, prev, onChange, onRemove, onDone }: {
  ex: Exercise; set: SetEntry; index: number; prev?: SetEntry; onChange: (fn: (s: SetEntry) => void) => void; onRemove: () => void; onDone: () => void;
}) {
  const unit = set.unit ?? ex.unit;
  const step = unit === 'kg' ? 2.5 : unit === 'setting' ? 1 : 5;
  const num = <div className={`num ${set.warmup ? 'wu' : ''}`} onClick={() => { if (confirm('Remove this set?')) onRemove(); }}>{set.warmup ? 'W' : index}</div>;
  const toggleDone = () => onChange((s) => {
    s.done = !s.done;
    s.doneAt = s.done ? Date.now() : undefined;
    if (s.done && !s.warmup) onDone();
  });
  const unitToggle = (
    <div className="chips" style={{ marginTop: 4 }}>
      {(['lb', 'kg', 'setting'] as Unit[]).map((u) => (
        <button key={u} className={`chip ${unit === u ? 'on' : ''}`} style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => onChange((s) => { s.unit = u; })}>{u === 'setting' ? 'Setting' : u}</button>
      ))}
    </div>
  );

  if (ex.type === 'single') {
    const sideRow = (side: Side) => {
      const v = set[side] ?? {};
      const pv = prev?.[side];
      return (
        <div className="side-row">
          <div className={`side-tag ${side}`}>{side === 'left' ? 'L' : 'R'}</div>
          <div>
            <Stepper value={v.weight} step={step} label={unit === 'setting' ? 'setting' : unit} onChange={(x) => onChange((s) => { s[side] = { ...(s[side] ?? {}), weight: x }; })} />
          </div>
          <div>
            <Stepper value={v.reps} label="reps" onChange={(x) => onChange((s) => { s[side] = { ...(s[side] ?? {}), reps: x }; })} />
          </div>
          <button className={`check ${v.done ? 'done' : ''}`} aria-label={`${side} done`} onClick={() => onChange((s) => {
            const cur = s[side] ?? {};
            s[side] = { ...cur, done: !cur.done };
            if (!cur.done && !s.warmup) onDone();
          })}>✓</button>
          {pv && sideDone(pv) && <div className="prev" style={{ gridColumn: '2 / 4' }}>Last: {fmtWeight(pv.weight, unit)} × {pv.reps}</div>}
        </div>
      );
    };
    return (
      <div style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
        <div className="row between">
          <div className="row">{num}<span className="small muted">{set.warmup ? 'Warm-up' : `Set ${index}`}</span></div>
          <div className="row">
            <button className="btn xs" onClick={() => onChange((s) => { s.right = { ...(s.left ?? {}), done: false, effort: undefined }; })}>Copy L → R</button>
            <button className="btn xs" onClick={() => onChange((s) => { s.left = { ...(s.right ?? {}), done: false, effort: undefined }; })}>Copy R → L</button>
          </div>
        </div>
        {sideRow('left')}
        {sideRow('right')}
        {unitToggle}
        {!set.warmup && (['left', 'right'] as Side[]).map((side) => (
          <div key={side} className="row" style={{ marginTop: 6, gap: 6 }}>
            <span className="tiny muted" style={{ width: 52 }}>{side === 'left' ? 'Left' : 'Right'} felt</span>
            {(['easy', 'right', 'hard'] as Effort[]).map((ef) => (
              <button key={ef} className={`chip ${set[side]?.effort === ef ? 'on' : ''}`} style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => onChange((s) => { const c = s[side] ?? {}; s[side] = { ...c, effort: c.effort === ef ? undefined : ef }; })}>{effortWord(ef, true)}</button>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (ex.type === 'hold') {
    return (
      <div className="set">
        {num}
        <div>
          <HoldInput seconds={set.seconds} onChange={(x) => onChange((s) => { s.seconds = x; })} />
          <div className="prev">{prev?.seconds ? `Last: ${prev.seconds} s` : ''}</div>
        </div>
        <div><Stepper value={set.weight} step={step} label={`added ${unit}`} onChange={(x) => onChange((s) => { s.weight = x; })} /></div>
        <button className={`check ${set.done ? 'done' : ''}`} onClick={toggleDone} aria-label="Done">✓</button>
      </div>
    );
  }

  if (ex.type === 'rounds') {
    const simple = set.durationMin !== undefined && set.rounds === undefined;
    return (
      <div style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
        <div className="row between">
          <div className="row">{num}<span className="small muted">{simple ? 'Duration' : 'Rounds'}</span></div>
          <button className="btn xs" onClick={() => onChange((s) => { if (simple) { s.durationMin = undefined; s.rounds = 5; s.workSec = 180; s.restSec = 60; } else { s.rounds = undefined; s.workSec = undefined; s.restSec = undefined; s.durationMin = 15; } })}>{simple ? 'Use rounds' : 'Just duration'}</button>
        </div>
        {simple ? (
          <div className="row mt" style={{ marginTop: 6 }}>
            <div className="grow"><Stepper value={set.durationMin} label="minutes" onChange={(x) => onChange((s) => { s.durationMin = x ?? 0; })} /></div>
            <button className={`check ${set.done ? 'done' : ''}`} onClick={toggleDone}>✓</button>
          </div>
        ) : (
          <div className="row mt" style={{ marginTop: 6, alignItems: 'flex-start' }}>
            <div className="grow"><Stepper value={set.rounds} label="rounds" onChange={(x) => onChange((s) => { s.rounds = x; })} /></div>
            <div className="grow"><Stepper value={set.workSec !== undefined ? set.workSec / 60 : undefined} step={0.5} label="work min" onChange={(x) => onChange((s) => { s.workSec = x === undefined ? undefined : Math.round(x * 60); })} /></div>
            <div className="grow"><Stepper value={set.restSec !== undefined ? set.restSec / 60 : undefined} step={0.5} label="rest min" onChange={(x) => onChange((s) => { s.restSec = x === undefined ? undefined : Math.round(x * 60); })} /></div>
            <button className={`check ${set.done ? 'done' : ''}`} onClick={toggleDone}>✓</button>
          </div>
        )}
      </div>
    );
  }

  // strength + bodyweight
  const bw = ex.type === 'bodyweight';
  const mode = set.bwMode ?? 'bodyweight';
  const assistedNote = prev && compareAssisted(set, prev);
  return (
    <div style={{ borderTop: '1px solid var(--line)' }}>
      {bw && (
        <div className="row" style={{ paddingTop: 8, gap: 6 }}>
          {num}
          <Chips value={mode} onChange={(m) => onChange((s) => { s.bwMode = m; if (m === 'bodyweight') s.weight = undefined; })}
            options={[{ v: 'bodyweight', label: 'Bodyweight' }, { v: 'added', label: '+ Load' }, { v: 'assisted', label: 'Assisted' }]} />
        </div>
      )}
      <div className="set" style={{ borderTop: 0, gridTemplateColumns: bw && mode === 'bodyweight' ? '28px 1fr 56px' : undefined }}>
        {bw ? <div /> : num}
        {(!bw || mode !== 'bodyweight') && (
          <div>
            <Stepper value={set.weight} step={step} label={bw ? `${mode === 'assisted' ? 'assist' : 'added'} ${unit}` : (unit === 'setting' ? 'setting' : `${unit}${ex.loadMode === 'perSide' ? ' / side' : ex.loadMode === 'perHand' ? ' / hand' : ''}`)} onChange={(x) => onChange((s) => { s.weight = x; })} />
            {!bw && unitToggle}
          </div>
        )}
        <div>
          <Stepper value={set.reps} label="reps" onChange={(x) => onChange((s) => { s.reps = x; })} />
          <div className="prev">{prev ? `Last: ${prev.weight !== undefined && !bw ? fmtWeight(prev.weight, prev.unit) + ' × ' : ''}${prev.reps ?? '—'}${bw && prev.weight ? ` (${prev.bwMode === 'assisted' ? '−' : '+'}${prev.weight})` : ''}` : ''}</div>
        </div>
        <button className={`check ${set.done ? 'done' : ''}`} onClick={toggleDone} aria-label="Done">✓</button>
      </div>
      {bw && mode === 'assisted' && (
        <input className="field" style={{ minHeight: 38, marginBottom: 6 }} placeholder="Band colour or machine (optional)" value={set.assistType ?? ''} onChange={(e) => onChange((s) => { s.assistType = e.target.value || undefined; })} />
      )}
      {assistedNote && <div className="small pill-good" style={{ paddingBottom: 6 }}>{assistedNote}</div>}
    </div>
  );
}

function HoldInput({ seconds, onChange }: { seconds?: number; onChange: (s: number | undefined) => void }) {
  const [start, setStart] = useState<number | null>(null);
  const now = useNow(200);
  if (start !== null) {
    return (
      <button className="btn block primary" onClick={() => { onChange(Math.round((Date.now() - start) / 1000)); setStart(null); }}>
        Stop {Math.floor((now - start) / 1000)} s
      </button>
    );
  }
  return (
    <div className="row" style={{ gap: 4 }}>
      <div className="grow"><Stepper value={seconds} step={5} label="seconds" onChange={onChange} /></div>
      <button className="btn xs" style={{ alignSelf: 'flex-start', minHeight: 50 }} onClick={() => setStart(Date.now())} aria-label="Stopwatch">⏱</button>
    </div>
  );
}

// ------------------------------------------------------------------

const ACTIVITIES: { v: CardioSegment['activity']; label: string }[] = [
  { v: 'walk', label: 'Walk' }, { v: 'run', label: 'Run' }, { v: 'cycle', label: 'Cycle' },
  { v: 'stairs', label: 'Stairs' }, { v: 'ski', label: 'Ski' }, { v: 'other', label: 'Other' },
];

function CardioEditor({ entry, upd }: { entry: WorkoutEntry; upd: (fn: (e: WorkoutEntry) => void) => Promise<void> }) {
  const distanceUnit = useData().settings.distanceUnit;
  const c = entry.cardio ?? { blocks: [] };
  const sum = cardioSummary(c.blocks);
  const updBlock = (bid: string, fn: (b: CardioBlock) => void) => upd((e) => { const b = e.cardio?.blocks.find((x) => x.id === bid); if (b) fn(b); });
  const updSeg = (bid: string, sid: string, fn: (s: CardioSegment) => void) => updBlock(bid, (b) => { const s = b.segments.find((x) => x.id === sid); if (s) fn(s); });
  return (
    <div className="stack">
      <Chips value={c.location ?? 'indoor'} onChange={(v) => upd((e) => { e.cardio = { ...(e.cardio ?? { blocks: [] }), location: v }; })}
        options={[{ v: 'indoor', label: 'Indoors' }, { v: 'outdoor', label: 'Outdoors' }]} />
      {c.blocks.map((b, bi) => (
        <div key={b.id} className="card tight" style={{ background: 'var(--surface-2)' }}>
          <div className="row between">
            <span className="label">{b.segments.length > 1 || b.repeat > 1 ? `Interval block ${bi + 1}` : `Part ${bi + 1}`}</span>
            <div className="row">
              <span className="small muted">Repeat</span>
              <div style={{ width: 120 }}><Stepper value={b.repeat} min={1} onChange={(x) => updBlock(b.id, (bb) => { bb.repeat = Math.max(1, x ?? 1); })} /></div>
            </div>
          </div>
          {b.segments.map((s) => (
            <div key={s.id} className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 8, marginTop: 8 }}>
              <Chips value={s.activity} options={ACTIVITIES} onChange={(v) => updSeg(b.id, s.id, (x) => { x.activity = v; })} />
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div className="grow"><Stepper value={s.minutes} label="minutes" onChange={(x) => updSeg(b.id, s.id, (y) => { y.minutes = x; })} /></div>
                <div className="grow"><Stepper value={s.speed} step={0.5} label="speed (optional)" onChange={(x) => updSeg(b.id, s.id, (y) => { y.speed = x; })} /></div>
              </div>
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div className="grow"><Stepper value={s.incline} step={0.5} label="incline % (optional)" onChange={(x) => updSeg(b.id, s.id, (y) => { y.incline = x; })} /></div>
                <div className="grow"><Stepper value={s.resistance} label="resistance (optional)" onChange={(x) => updSeg(b.id, s.id, (y) => { y.resistance = x; })} /></div>
              </div>
              <div className="row">
                <div className="grow"><Stepper value={s.distance} step={0.1} label="distance (optional)" onChange={(x) => updSeg(b.id, s.id, (y) => { y.distance = x; })} /></div>
                {b.segments.length > 1 && <button className="btn xs danger" onClick={() => updBlock(b.id, (bb) => { bb.segments = bb.segments.filter((x) => x.id !== s.id); })}>Remove</button>}
              </div>
            </div>
          ))}
          <div className="row wrap mt">
            <button className="btn xs" onClick={() => updBlock(b.id, (bb) => { const last = bb.segments[bb.segments.length - 1]; bb.segments.push({ id: uid(), activity: last?.activity ?? 'walk' }); })}>+ Add interval</button>
            {b.repeat > 1 && (
              <div className="row grow">
                <span className="tiny muted">Final interval actually lasted</span>
                <div style={{ width: 130 }}><Stepper value={b.finalSegmentMinutes} label="min (if cut short)" onChange={(x) => updBlock(b.id, (bb) => { bb.finalSegmentMinutes = x; })} /></div>
              </div>
            )}
            {c.blocks.length > 1 && <button className="btn xs danger" onClick={() => upd((e) => { e.cardio!.blocks = e.cardio!.blocks.filter((x) => x.id !== b.id); })}>Remove block</button>}
          </div>
        </div>
      ))}
      <div className="row">
        <button className="btn sm grow" onClick={() => upd((e) => { e.cardio = { ...(e.cardio ?? { blocks: [] }), blocks: [...(e.cardio?.blocks ?? []), { id: uid(), repeat: 1, segments: [{ id: uid(), activity: 'walk' }] }] }; })}>+ Add part</button>
      </div>
      <div className="info">
        <b>{sum.totalMinutes} min total</b>{sum.parts.length ? `: ${sum.parts.join('; ')}` : ''}
        {sum.distance !== undefined && <div className="small muted">{sum.distance} {distanceUnit} {sum.distanceEstimated ? '(estimated from speed and time)' : ''}</div>}
      </div>
    </div>
  );
}
