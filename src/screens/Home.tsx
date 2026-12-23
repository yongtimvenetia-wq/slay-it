import { useState } from 'react';
import { GloveIcon } from '../components/GloveIcon';
import { useData, useNav, useSync } from '../lib/hooks';
import { startWorkout, saveRoutine } from '../lib/actions';
import { fmtDuration, weekStats, workoutDurationMs } from '../lib/logic';
import { Sheet } from '../components/ui';
import { SideProgress } from './Exercises';
import { WorkoutRow } from './History';
import { toLocalInput } from './Workout';
import { softDelete } from '../lib/db';
import { scheduleSync } from '../lib/sync';
import { AddExerciseSheet } from './AddExercise';
import type { Routine } from '../lib/types';

export function HomeScreen() {
  const { workouts, routines, exercises, exMap, settings } = useData();
  const nav = useNav();
  const sync = useSync();
  const [sheet, setSheet] = useState<null | 'routine' | 'copy' | 'backdate'>(null);
  const [backdate, setBackdate] = useState(() => toLocalInput(Date.now() - 86400000));
  const [editRoutine, setEditRoutine] = useState<Routine | null>(null);
  const active = workouts.filter((w) => w.status === 'active').sort((a, b) => b.startedAt - a.startedAt)[0];
  const week = weekStats(workouts);
  const pinned = exercises.filter((e) => e.pinned);
  const recent = workouts.filter((w) => w.status === 'finished').sort((a, b) => b.startedAt - a.startedAt);
  const sortedRoutines = [...routines].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.createdAt - a.createdAt);

  const go = async (p: Parameters<typeof startWorkout>[0]) => {
    const w = await startWorkout({ ...p, exercises: exMap });
    setSheet(null);
    nav.go({ name: 'workout', id: w.id });
  };

  return (
    <div className="stack">
      <div className="row between">
        <div className="brand">Slay It</div>
        <SyncChip onClick={() => nav.go({ name: 'account' })} status={sync.status} user={!!sync.user} pending={sync.pending} enabled={sync.enabled} />
      </div>

      <div className="card accent">
        <div className="row between">
          <div>
            <div className="label">This week</div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>{week.days} of {settings.daysPerWeek} days</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="label">Minutes</div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>{week.minutes}</div>
          </div>
        </div>
        <div className="week-dots mt">
          {Array.from({ length: settings.daysPerWeek }, (_, i) => <span key={i} className={i < week.days ? 'on' : ''} />)}
        </div>
        <p className="mt" style={{ fontWeight: 700 }}>{hype(week.days, settings.daysPerWeek)}</p>
      </div>

      {active ? (
        <div className="col">
          <button className="btn primary block big-btn" onClick={() => nav.go({ name: 'workout', id: active.id })}>
            Resume workout · {fmtDuration(workoutDurationMs(active))}
          </button>
          <button className="btn block" onClick={() => nav.go({ name: 'boxing' })}><GloveIcon size={22} /> Guided boxing</button>
        </div>
      ) : (
        <div className="col">
          <button className="btn primary block big-btn home-boxing" onClick={() => nav.go({ name: 'boxing' })}>
            <GloveIcon size={32} /> Guided boxing
          </button>
          <button className="btn block big-btn" onClick={() => go({})}>Start a gym workout</button>
          <div className="row">
            <button className="btn grow" onClick={() => setSheet('routine')}>Repeat a routine</button>
            <button className="btn grow" onClick={() => setSheet('copy')}>Copy a past session</button>
          </div>
          <button className="btn ghost block sm" onClick={() => setSheet('backdate')}>Log a workout I forgot</button>
        </div>
      )}

      {pinned.length > 0 && (
        <div className="stack">
          <div className="label">Left-side priority</div>
          {pinned.map((e) => <div key={e.id} className="card"><SideProgress ex={e} compact /></div>)}
        </div>
      )}

      <div className="card">
        <div className="label">Recent</div>
        {recent.slice(0, 3).map((w) => <WorkoutRow key={w.id} id={w.id} />)}
        {!recent.length && <p className="small muted mt">Your workouts will appear here. Tap Start workout when you get to the gym.</p>}
      </div>

      {sheet === 'routine' && (
        <Sheet title="Repeat a routine" onClose={() => setSheet(null)}>
          {sortedRoutines.map((r) => (
            <div key={r.id} className="list-item">
              <div className="grow" onClick={() => go({ routine: r })}>
                <div style={{ fontWeight: 600 }}>{r.favorite ? '★ ' : ''}{r.name}</div>
                <div className="small muted">{r.exerciseIds.map((id) => exMap[id]?.name).filter(Boolean).join(', ')}</div>
              </div>
              <button className="btn xs" onClick={() => setEditRoutine(r)}>Edit</button>
            </div>
          ))}
          {!routines.length && <p className="muted small">No routines yet. Finish a workout and tap “Save as routine”, or create one below.</p>}
          <button className="btn block mt" onClick={() => setEditRoutine({ id: crypto.randomUUID?.() ?? String(Date.now()), name: 'New routine', exerciseIds: [], createdAt: Date.now(), updatedAt: Date.now(), favorite: true })}>+ New routine</button>
          <p className="tiny muted mt">Starting a routine adds its exercises with empty sets. Nothing counts until you log it. Editing a routine never changes past workouts.</p>
        </Sheet>
      )}
      {sheet === 'copy' && (
        <Sheet title="Copy a past session" onClose={() => setSheet(null)}>
          {recent.slice(0, 20).map((w) => (
            <div key={w.id} className="list-item" onClick={() => go({ from: w })}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{new Date(w.startedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
                <div className="small muted">{w.entries.map((e) => exMap[e.exerciseId]?.name).filter(Boolean).join(', ')}</div>
              </div>
            </div>
          ))}
          {!recent.length && <p className="muted small">No past sessions yet.</p>}
          <p className="tiny muted mt">Copied sets start unticked. Only what you confirm today is saved as done.</p>
        </Sheet>
      )}
      {sheet === 'backdate' && (
        <Sheet title="Log a past workout" onClose={() => setSheet(null)}>
          <label className="f">When did it start?<input className="field" autoComplete="off" type="datetime-local" value={backdate} onChange={(e) => setBackdate(e.target.value)} /></label>
          <button className="btn primary block mt" onClick={() => go({ at: new Date(backdate).getTime() })}>Start logging</button>
          <p className="tiny muted mt">You can fix the end time on the summary when you finish.</p>
        </Sheet>
      )}
      {editRoutine && <RoutineEditor r={editRoutine} onClose={() => setEditRoutine(null)} />}
    </div>
  );
}

function RoutineEditor({ r, onClose }: { r: Routine; onClose: () => void }) {
  const { exMap } = useData();
  const [x, setX] = useState(r);
  const [adding, setAdding] = useState(false);
  const move = (i: number, d: number) => { const ids = [...x.exerciseIds]; const [e] = ids.splice(i, 1); ids.splice(i + d, 0, e); setX({ ...x, exerciseIds: ids }); };
  return (
    <Sheet title="Edit routine" onClose={onClose}>
      <div className="stack">
        <input className="field" autoComplete="off" value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} />
        <button className={`chip ${x.favorite ? 'on' : ''}`} onClick={() => setX({ ...x, favorite: !x.favorite })}>★ Favorite</button>
        <div>
          {x.exerciseIds.map((id, i) => (
            <div key={id + i} className="list-item" style={{ cursor: 'default' }}>
              <div className="grow">{exMap[id]?.name ?? 'Deleted exercise'}</div>
              {i > 0 && <button className="btn xs" onClick={() => move(i, -1)}>↑</button>}
              {i < x.exerciseIds.length - 1 && <button className="btn xs" onClick={() => move(i, 1)}>↓</button>}
              <button className="btn xs danger" onClick={() => setX({ ...x, exerciseIds: x.exerciseIds.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
        </div>
        <button className="btn block" onClick={() => setAdding(true)}>+ Add exercise</button>
        <button className="btn primary block" onClick={async () => { await saveRoutine(x); onClose(); }}>Save routine</button>
        <button className="btn ghost danger block" onClick={async () => { if (confirm('Delete this routine? Past workouts stay.')) { await softDelete('routines', x.id); scheduleSync(); onClose(); } }}>Delete routine</button>
      </div>
      {adding && <AddExerciseSheet onClose={() => setAdding(false)} onPick={(e) => { setX({ ...x, exerciseIds: [...x.exerciseIds, e.id] }); setAdding(false); }} />}
    </Sheet>
  );
}

function SyncChip({ status, user, pending, enabled, onClick }: { status: string; user: boolean; pending: number; enabled: boolean; onClick: () => void }) {
  let dot = 'warn', text = 'Guest';
  if (!enabled) { dot = 'warn'; text = 'On this phone'; }
  else if (!user) { dot = 'warn'; text = 'Sign in'; }
  else if (status === 'syncing') { dot = 'good'; text = 'Syncing…'; }
  else if (status === 'offline' || pending) { dot = 'warn'; text = 'Saved on phone'; }
  else if (status === 'error') { dot = 'bad'; text = 'Sync issue'; }
  else { dot = 'good'; text = 'Synced'; }
  return <button className="chip" onClick={onClick}><span className={`dot ${dot}`} />{text}</button>;
}

// A fresh line each day, matched to where the week stands.
const LINES = {
  start: ['Keep it going, girl. 💜', 'Work it, own it. You got this.', 'New week, same queen energy. 👑', 'Your future self is cheering. Let\'s go!', 'Show up for you today. ✨'],
  going: ['Keep it going, girl! 🔥', 'Look at you go. Work it, own it.', 'Momentum looks good on you. 💜', 'You got this. One more and you\'re cooking.', 'Strong and getting stronger. 💪'],
  almost: ['One more day and you slayed the week! 🔥', 'So close. Finish strong, girl. 💜', 'Almost there. Own it!'],
  done: ['Weekly goal: slayed. 👑', 'You did that! Slayed it. 💜', 'Goal crushed. Anything extra is a bonus. ✨'],
};
function hype(days: number, goal: number) {
  const set = days >= goal ? LINES.done : days === goal - 1 ? LINES.almost : days > 0 ? LINES.going : LINES.start;
  const d = new Date();
  const seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  return set[seed % set.length];
}
