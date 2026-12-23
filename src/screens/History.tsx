import { Chevron, Sheet } from '../components/ui';
import { startWorkout } from '../lib/actions';
import { toLocalInput } from './Workout';
import { useState } from 'react';
import { useData, useNav } from '../lib/hooks';
import { dayKey, fmtDuration, muscleBreakdown, startOfWeek, workoutDurationMs } from '../lib/logic';

export function HistoryScreen() {
  const { workouts, exMap } = useData();
  const nav = useNav();
  const [backdating, setBackdating] = useState(false);
  const [backdate, setBackdate] = useState(() => toLocalInput(Date.now() - 86400000));
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); });
  const finished = workouts.filter((w) => w.status === 'finished');
  const byDay: Record<string, typeof finished> = {};
  for (const w of finished) (byDay[dayKey(w.startedAt)] ??= []).push(w);

  const m = new Date(month);
  const gridStart = startOfWeek(month);
  const weeks: number[][] = [];
  let d = gridStart;
  while (true) {
    const wk: number[] = [];
    for (let i = 0; i < 7; i++) { wk.push(d); const n = new Date(d); n.setDate(n.getDate() + 1); d = n.getTime(); }
    weeks.push(wk);
    if (new Date(d).getMonth() !== m.getMonth() || weeks.length >= 6) break;
  }
  const weekMinutes = (start: number) => {
    const end = new Date(start); end.setDate(end.getDate() + 7);
    return Math.round(finished.filter((w) => w.startedAt >= start && w.startedAt < end.getTime()).reduce((a, w) => a + workoutDurationMs(w), 0) / 60000);
  };
  const inMonth = finished.filter((w) => { const d = new Date(w.startedAt); return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear(); });
  const monthStats = { days: new Set(inMonth.map((w) => dayKey(w.startedAt))).size, minutes: Math.round(inMonth.reduce((a, w) => a + workoutDurationMs(w), 0) / 60000) };
  const shift = (n: number) => { const x = new Date(month); x.setMonth(x.getMonth() + n); setMonth(x.getTime()); };
  const today = dayKey(Date.now());

  return (
    <div className="stack">
      <div className="row between">
        <h1>History</h1>
        <button className="btn sm" onClick={() => setBackdating(true)}>+ Log a past workout</button>
      </div>
      {backdating && (
        <Sheet title="Log a past workout" onClose={() => setBackdating(false)}>
          <label className="f">When did it start?<input className="field" autoComplete="off" type="datetime-local" value={backdate} onChange={(e) => setBackdate(e.target.value)} /></label>
          <button className="btn primary block mt" onClick={async () => { const w = await startWorkout({ at: new Date(backdate).getTime(), exercises: exMap }); setBackdating(false); nav.go({ name: 'workout', id: w.id }); }}>Start logging</button>
          <p className="tiny muted mt">You can fix the end time on the summary when you finish.</p>
        </Sheet>
      )}
      <div className="card">
        <div className="row between mb">
          <button className="btn sm" aria-label="Previous month" onClick={() => shift(-1)}><Chevron dir="left" circle={false} /></button>
          <h3>{m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
          <button className="btn sm" aria-label="Next month" onClick={() => shift(1)}><Chevron dir="right" circle={false} /></button>
        </div>
        <div className="cal">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x, i) => <div key={i} className="h">{x}</div>)}
          {weeks.map((wk) => (
            <Week key={wk[0]} days={wk} month={m.getMonth()} byDay={byDay} today={today} onDay={(k) => nav.go({ name: 'day', key: k })} />
          ))}
        </div>
        <div className="row mt" style={{ gap: 10 }}>
          <div className="info grow center"><div className="label">This week</div><div style={{ fontWeight: 800, fontSize: 20, marginTop: 2 }}>{weekMinutes(startOfWeek(Date.now()))} min</div></div>
          <div className="info grow center"><div className="label">{m.toLocaleDateString(undefined, { month: 'long' })}</div><div style={{ fontWeight: 800, fontSize: 20, marginTop: 2 }}>{monthStats.days} day{monthStats.days === 1 ? "" : "s"} · {monthStats.minutes} min</div></div>
        </div>
      </div>
      <div className="card">
        <div className="label">Recent workouts</div>
        {[...finished].sort((a, b) => b.startedAt - a.startedAt).slice(0, 20).map((w) => <WorkoutRow key={w.id} id={w.id} />)}
        {!finished.length && <p className="muted small mt">Your finished workouts will show up here.</p>}
      </div>
    </div>
  );
}

function Week({ days, month, byDay, today, onDay }: { days: number[]; month: number; byDay: Record<string, unknown[]>; today: string; onDay: (k: string) => void }) {
  return (
    <>
      {days.map((ts) => {
        const k = dayKey(ts);
        const dt = new Date(ts);
        return (
          <button key={k} className={`d ${dt.getMonth() !== month ? 'out' : ''} ${byDay[k] ? 'trained' : ''} ${k === today ? 'today' : ''}`} onClick={() => onDay(k)}>
            {dt.getDate()}
          </button>
        );
      })}
    </>
  );
}

export function WorkoutRow({ id }: { id: string }) {
  const { workouts, exMap } = useData();
  const nav = useNav();
  const w = workouts.find((x) => x.id === id);
  if (!w) return null;
  const b = muscleBreakdown(w.entries, exMap);
  const names = w.entries.map((e) => exMap[e.exerciseId]?.name).filter(Boolean);
  return (
    <div className="list-item" onClick={() => nav.go({ name: 'summary', id: w.id })}>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>
          {new Date(w.startedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {new Date(w.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </div>
        <div className="small muted">{fmtDuration(workoutDurationMs(w))} · {names.length} exercise{names.length === 1 ? '' : 's'}{b.cardioMinutes ? ` · ${b.cardioMinutes} min cardio` : ''}</div>
        <div className="tiny muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names.join(', ')}</div>
      </div>
      <Chevron dir="right" />
    </div>
  );
}

export function DayScreen({ dayKey: k }: { dayKey: string }) {
  const { workouts } = useData();
  const nav = useNav();
  const list = workouts.filter((w) => w.status === 'finished' && dayKey(w.startedAt) === k).sort((a, b) => a.startedAt - b.startedAt);
  const [y, mo, d] = k.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  return (
    <div className="stack">
      <button className="btn sm ghost" onClick={nav.back}><Chevron dir="left" circle={false} /> Back</button>
      <h1>{date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>
      <div className="card">
        {list.map((w) => <WorkoutRow key={w.id} id={w.id} />)}
        {!list.length && <p className="muted small">No workouts this day. Rest days are part of training.</p>}
      </div>
    </div>
  );
}
