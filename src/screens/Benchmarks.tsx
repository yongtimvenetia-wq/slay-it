import { useState } from 'react';
import { uid } from '../lib/db';
import { useNav } from '../lib/hooks';
import type { BenchResult, WorkoutBench } from '../lib/benchmarks';
import type { Profile, Settings } from '../lib/types';

/** Five-step bar with the user's band lit up. */
function LevelBar({ index, levels }: { index: number; levels: string[] }) {
  return (
    <div className="lvl" aria-label={`Level ${index + 1} of ${levels.length}`}>
      {levels.map((l, i) => <span key={l} className={i <= index ? 'on' : ''} />)}
    </div>
  );
}

export function BenchDetail({ r }: { r: BenchResult }) {
  const [open, setOpen] = useState(false);
  const nav = useNav();
  if (!r.ok) {
    return (
      <div className="small muted">
        {r.reason}
        {r.fix && <> <button className="btn xs" style={{ marginLeft: 6 }} onClick={() => nav.go({ name: 'settings' })}>Open Settings</button></>}
      </div>
    );
  }
  return (
    <div>
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <div style={{ fontWeight: 800, fontSize: 18, color: 'var(--lilac)' }}>{r.level}</div>
        {r.next && <div className="tiny muted">Next: {r.next}</div>}
      </div>
      <LevelBar index={r.levelIndex} levels={r.levels} />
      <div className="small muted" style={{ marginTop: 6 }}>{r.basis}</div>
      <button className="btn xs ghost" style={{ paddingLeft: 0 }} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Where this comes from'}</button>
      {open && (
        <div className="info tiny stack" style={{ gap: 6 }}>
          <div><b>Source:</b> <a href={r.sourceUrl} target="_blank" rel="noreferrer">{r.source}</a></div>
          <div><b>Who was measured:</b> {r.measured}</div>
          <div><b>Your details used:</b> {r.fields}</div>
          <div><b>How it's worked out:</b> {r.how}</div>
          {r.caveat && <div className="muted">{r.caveat}</div>}
        </div>
      )}
    </div>
  );
}

export function WorkoutBenchCard({ items, compareOn }: { items: WorkoutBench[]; compareOn: boolean }) {
  const nav = useNav();
  if (!items.length) return null;
  if (!compareOn) {
    return (
      <div className="card">
        <div className="label">How you compare</div>
        <p className="small muted" style={{ marginTop: 6 }}>See how you stack up against people your age and size. Add your details in Settings.</p>
        <button className="btn sm mt" onClick={() => nav.go({ name: 'settings' })}>Set up comparisons</button>
      </div>
    );
  }
  const rated = items.filter((i) => i.result.ok || i.result.fix);
  const none = items.filter((i) => !i.result.ok && !i.result.fix);
  return (
    <div className="card">
      <div className="label">How you compare</div>
      {rated.map(({ entry, ex, result }) => (
        <div key={entry.id} className="list-item" style={{ cursor: 'default', display: 'block' }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{ex.name}</div>
          <BenchDetail r={result} />
        </div>
      ))}
      {none.map(({ entry, ex, result }) => (
        <div key={entry.id} className="list-item" style={{ cursor: 'default', display: 'block' }}>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{ex.name}</div>
          <div className="small muted">{result.ok ? '' : result.reason}</div>
        </div>
      ))}
      <p className="tiny muted mt">Your own progress is in Records above and on each exercise's page.</p>
    </div>
  );
}

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayInput = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function ProfileCard({ settings, upd }: { settings: Settings; upd: (p: Partial<Settings>) => void }) {
  const p: Profile = settings.profile ?? {};
  const set = (q: Partial<Profile>) => upd({ profile: { ...p, ...q } });
  const [wVal, setWVal] = useState('');
  const [wDay, setWDay] = useState(dayInput(Date.now()));
  const [showAll, setShowAll] = useState(false);
  const weights = [...(p.weights ?? [])].sort((a, b) => b.date - a.date);
  const ft = p.heightCm ? Math.floor(p.heightCm / 2.54 / 12) : undefined;
  const inch = p.heightCm ? Math.round(p.heightCm / 2.54 - (ft ?? 0) * 12) : undefined;

  return (
    <div className="card stack">
      <div className="label">About me</div>
      <label className="row between" style={{ cursor: 'pointer' }}>
        <span className="small">Compare me with people my age and size</span>
        <input type="checkbox" checked={!!p.compare} onChange={(e) => set({ compare: e.target.checked })} style={{ width: 22, height: 22 }} />
      </label>
      <p className="tiny muted" style={{ marginTop: -6 }}>Private to your account, like the rest of your data. Only used to pick the right comparison group.</p>
      <div className="row">
        <label className="f grow">Birth month
          <input className="field" type="month" value={p.birth ?? ''} max={dayInput(Date.now()).slice(0, 7)} onChange={(e) => set({ birth: e.target.value || undefined })} />
        </label>
        <label className="f grow">Sex
          <select className="field" value={p.sex ?? ''} onChange={(e) => set({ sex: (e.target.value || undefined) as Profile['sex'] })}>
            <option value="">Choose</option><option value="female">Female</option><option value="male">Male</option>
          </select>
        </label>
      </div>
      <p className="tiny muted" style={{ marginTop: -6 }}>The published charts are split by female and male, so this picks which chart to use.</p>
      <div className="row">
        <label className="f grow">Height in feet and inches (optional)
          <div className="row">
            <input className="field" type="number" inputMode="numeric" placeholder="ft" value={ft ?? ''} onChange={(e) => { const f = Number(e.target.value); set({ heightCm: f || inch ? Math.round(((f || 0) * 12 + (inch ?? 0)) * 2.54) : undefined }); }} />
            <input className="field" type="number" inputMode="numeric" placeholder="in" value={inch ?? ''} onChange={(e) => { const i = Number(e.target.value); set({ heightCm: (ft ?? 0) || i ? Math.round(((ft ?? 0) * 12 + (i || 0)) * 2.54) : undefined }); }} />
          </div>
        </label>
      </div>
      <div>
        <div className="small" style={{ fontWeight: 600 }}>Body weight</div>
        <p className="tiny muted">Each workout is compared using the weight you logged closest before it.</p>
        <div className="row mt">
          <input className="field grow" type="number" inputMode="decimal" placeholder={settings.defaultUnit} value={wVal} onChange={(e) => setWVal(e.target.value)} />
          <input className="field grow" type="date" value={wDay} max={dayInput(Date.now())} onChange={(e) => setWDay(e.target.value)} />
          <button className="btn primary" disabled={!(Number(wVal) > 0) || !wDay} onClick={() => {
            const [y, m, d] = wDay.split('-').map(Number);
            const date = startOfDay(new Date(y, m - 1, d).getTime());
            const rest = (p.weights ?? []).filter((x) => x.date !== date);
            set({ weights: [...rest, { id: uid(), date, value: Number(wVal), unit: settings.defaultUnit }] });
            setWVal('');
          }}>Add</button>
        </div>
        {(showAll ? weights : weights.slice(0, 3)).map((x) => (
          <div key={x.id} className="row between small" style={{ marginTop: 6 }}>
            <span>{new Date(x.date).toLocaleDateString()}</span>
            <span><b>{x.value} {x.unit}</b> <button className="btn xs ghost" onClick={() => set({ weights: (p.weights ?? []).filter((y) => y.id !== x.id) })}>Remove</button></span>
          </div>
        ))}
        {weights.length > 3 && <button className="btn xs ghost" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${weights.length}`}</button>}
      </div>
      <p className="tiny muted">Compared today: push-ups (by age and sex), and bench press, squat, deadlift and dumbbell shoulder press (by sex, body weight and age). Other exercises say "No matching benchmark yet".</p>
    </div>
  );
}
