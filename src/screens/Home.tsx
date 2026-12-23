import { GloveIcon } from '../components/GloveIcon';
import { useData, useNav, useSync } from '../lib/hooks';
import { startWorkout } from '../lib/actions';
import { fmtDuration, weekStats, workoutDurationMs } from '../lib/logic';
import { SideProgress } from './Exercises';
import { WorkoutRow } from './History';

export function HomeScreen() {
  const { workouts, exercises, exMap, settings } = useData();
  const nav = useNav();
  const sync = useSync();
  const active = workouts.filter((w) => w.status === 'active').sort((a, b) => b.startedAt - a.startedAt)[0];
  const week = weekStats(workouts);
  const pinned = exercises.filter((e) => e.pinned);
  const recent = workouts.filter((w) => w.status === 'finished').sort((a, b) => b.startedAt - a.startedAt);

  const go = async (p: Parameters<typeof startWorkout>[0]) => {
    const w = await startWorkout({ ...p, exercises: exMap });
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

    </div>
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
