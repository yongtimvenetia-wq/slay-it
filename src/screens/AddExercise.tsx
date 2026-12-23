import { useMemo, useState } from 'react';
import { GloveIcon } from '../components/GloveIcon';
import { useData } from '../lib/hooks';
import { Chips, SearchInput, Sheet } from '../components/ui';
import type { Exercise } from '../lib/types';
import { MUSCLES } from '../lib/seed';
import { ExerciseForm } from './Exercises';
import { BOXING_ID, saveExercise } from '../lib/actions';
import { ScanMachine } from './ScanMachine';

export function AddExerciseSheet({ onClose, onPick, onGuidedBoxing }: { onClose: () => void; onPick: (e: Exercise) => void; onGuidedBoxing?: () => void }) {
  const { exercises, workouts } = useData();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'top' | 'recent' | 'muscle' | 'all'>('top');
  const [muscle, setMuscle] = useState<string>('Glutes');
  const [creating, setCreating] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [boxing, setBoxing] = useState<Exercise | null>(null);
  // Picking the boxing bag asks whether you want the voice-guided workout.
  const pick = (e: Exercise) => { if (onGuidedBoxing && e.id === BOXING_ID) setBoxing(e); else onPick(e); };

  const recentIds = useMemo(() => {
    const ids: string[] = [];
    for (const w of [...workouts].sort((a, b) => b.startedAt - a.startedAt)) {
      for (const e of w.entries) if (!ids.includes(e.exerciseId)) ids.push(e.exerciseId);
      if (ids.length > 15) break;
    }
    return ids;
  }, [workouts]);

  const visible = exercises.filter((e) => !e.deleted);
  let list: Exercise[];
  if (q.trim()) {
    const t = q.toLowerCase();
    list = visible.filter((e) => e.name.toLowerCase().includes(t) || e.primaryMuscles.some((m) => m.toLowerCase().includes(t)) || e.setup?.machine?.toLowerCase().includes(t));
  } else if (tab === 'recent') {
    list = recentIds.map((id) => visible.find((e) => e.id === id)).filter(Boolean) as Exercise[];
  } else if (tab === 'muscle') {
    list = visible.filter((e) => e.primaryMuscles.includes(muscle) || e.secondaryMuscles.includes(muscle));
  } else if (tab === 'top') {
    const favs = visible.filter((e) => e.favorite);
    const rec = recentIds.map((id) => visible.find((e) => e.id === id)).filter((e) => e && !e.favorite) as Exercise[];
    list = [...favs, ...rec.slice(0, 6)];
  } else list = visible;
  list = [...list.filter((e) => !e.avoid), ...list.filter((e) => e.avoid)];

  if (creating) {
    return (
      <Sheet title="New exercise" onClose={() => setCreating(false)}>
        <ExerciseForm initial={{ name: q }} onSave={async (e) => { const s = await saveExercise(e); onPick(s); }} />
      </Sheet>
    );
  }

  if (boxing && onGuidedBoxing) {
    return (
      <Sheet title="Boxing" onClose={() => setBoxing(null)}>
        <div className="stack">
          <button className="btn primary block big-btn box-choice" onClick={onGuidedBoxing}>
            <span className="row" style={{ gap: 8 }}><GloveIcon size={24} /> Guided boxing</span><span className="tiny">The voice calls combos and keeps time. Saves here when you finish.</span>
          </button>
          <button className="btn block box-choice" onClick={() => onPick(boxing)}>
            <span>Just log rounds</span><span className="tiny muted">Type in rounds you already did.</span>
          </button>
        </div>
      </Sheet>
    );
  }

  if (scanning) {
    return (
      <Sheet title="Scan machine" onClose={() => setScanning(false)}>
        <ScanMachine onPick={pick} onSearch={() => setScanning(false)} onCreate={() => { setScanning(false); setCreating(true); }} />
      </Sheet>
    );
  }

  return (
    <Sheet title="Add exercise" onClose={onClose} full header={
      <>
        <SearchInput value={q} onChange={setQ} placeholder="Search by name, muscle or machine" />
        {!q && (
          <>
            {onGuidedBoxing && <button className="btn block box-cta" onClick={onGuidedBoxing}><GloveIcon size={24} /> Guided boxing</button>}
            <div className="row">
              <button className="btn sm grow" onClick={() => setScanning(true)}>📷 Scan machine</button>
              <button className="btn sm grow" onClick={() => setCreating(true)}>+ Custom exercise</button>
            </div>
            <Chips value={tab} onChange={setTab} options={[{ v: 'top', label: '★ Favorites' }, { v: 'recent', label: 'Recent' }, { v: 'muscle', label: 'Muscle' }, { v: 'all', label: 'All' }]} />
            {tab === 'muscle' && <Chips value={muscle} onChange={setMuscle} options={[...MUSCLES, 'Cardio'].map((m) => ({ v: m, label: m }))} />}
          </>
        )}
        {q && <div className="small muted">{list.length} match{list.length === 1 ? '' : 'es'}</div>}
      </>
    }>
      <div>
        {tab === 'muscle' && muscle === 'Cardio' && !q
          ? visible.filter((e) => e.type === 'cardio' || e.type === 'rounds').map((e) => <Item key={e.id} e={e} onPick={pick} />)
          : list.map((e) => <Item key={e.id} e={e} onPick={pick} />)}
        {!list.length && <p className="muted small mt">Nothing here yet. {q && <a onClick={() => setCreating(true)} style={{ cursor: 'pointer' }}>Create “{q}”</a>}</p>}
      </div>
    </Sheet>
  );
}

function Item({ e, onPick }: { e: Exercise; onPick: (e: Exercise) => void }) {
  return (
    <div className="list-item" onClick={() => onPick(e)}>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{e.favorite ? '★ ' : ''}{e.name}{e.avoid ? <span className="small" style={{ color: 'var(--warn)' }}> · avoid</span> : null}</div>
        <div className="small muted">{e.type === 'cardio' ? 'Cardio' : e.type === 'rounds' ? 'Rounds' : e.primaryMuscles.join(', ') || 'No muscles set'}{e.setup?.machine ? ` · ${e.setup.machine}` : ''}</div>
      </div>
      <span className="muted">+</span>
    </div>
  );
}
