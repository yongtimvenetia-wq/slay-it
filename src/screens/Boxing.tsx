import { useEffect, useMemo, useRef, useState } from 'react';
import { GloveIcon } from '../components/GloveIcon';
import { useNav } from '../lib/hooks';
import { Sheet, Stepper } from '../components/ui';
import { logBoxing } from '../lib/actions';
import {
  FOCUSES, LENGTHS, PACES, READY_SEC, REST_SEC, WORK_SEC, buildSegments, comboGapSec, moveLabel, pickCombo,
  DRILL_LABEL, QUICK_BLOCKS, QUICK_BLOCK_SEC, buildQuickCardio, drillCombo, quickGapSec, type Drill,
  comboClips, roundsDone, roundsFor, segmentAt, speakCombo, totalSec, workSecDone, type Focus, type Move, type Pace,
} from '../lib/boxing';
import { beep, bell, cue, keepAwake, loadClips, silence, unlockAudio, wakeLockLost, type ClipKey } from '../lib/voice';
import { fmtClock } from '../lib/logic';

interface Prefs { minutes: number; focus: Focus; pace: Pace }
const PREFS_KEY = 'slayit.boxing';
const defaults: Prefs = { minutes: 5, focus: 'cardio', pace: 'easy' };
function loadPrefs(): Prefs {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }; } catch { return defaults; }
}

export function BoxingScreen() {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [running, setRunning] = useState<null | 'guided' | 'quick'>(null);
  useEffect(() => { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }, [prefs]);
  if (running) return <BoxingPlayer prefs={prefs} quick={running === 'quick'} onExit={() => setRunning(null)} />;
  return <BoxingSetup prefs={prefs} setPrefs={setPrefs} onStart={(quick) => setRunning(quick ? 'quick' : 'guided')} />;
}

function BoxingSetup({ prefs, setPrefs, onStart }: { prefs: Prefs; setPrefs: (p: Prefs) => void; onStart: (quick?: boolean) => void }) {
  const nav = useNav();
  // Start downloading the voice clips straight away.
  useEffect(() => { unlockAudio(); }, []);
  const rounds = roundsFor(prefs.minutes);
  const up = (p: Partial<Prefs>) => setPrefs({ ...prefs, ...p });
  return (
    <div className="stack">
      <div className="row between">
        <button className="btn sm ghost" onClick={() => nav.back()}>‹ Back</button>
      </div>
      <div>
        <div className="label">Guided boxing</div>
        <h1 className="row" style={{ gap: 10 }}><GloveIcon size={34} /> Let's hit the bag</h1>
        <p className="small muted mt">Put your headphones in. The app calls out combos and keeps time for you.</p>
      </div>

      <button className="btn block box-quick" onClick={async () => { unlockAudio(); await loadClips(); onStart(true); }}>
        <span className="box-quick-title">⚡ Quick cardio · 5 min</span>
        <span className="tiny muted">30 seconds each of straights, hooks and uppercuts, with a 15 second rest every 2 minutes. Builds stamina.</span>
      </button>

      <div className="card stack">
        <div className="label">How long?</div>
        <div className="box-grid">
          {LENGTHS.map((l) => (
            <button key={l.min} className={`btn box-opt ${prefs.minutes === l.min ? 'on' : ''}`} onClick={() => up({ minutes: l.min })}>
              <span>{l.label}</span><span className="tiny muted">{l.sub}</span>
            </button>
          ))}
        </div>
        <p className="tiny muted">{rounds} rounds of 1 minute, with a 30 second break between rounds.</p>
      </div>

      <div className="card stack">
        <div className="label">Focus</div>
        {FOCUSES.map((f) => (
          <button key={f.v} className={`btn block box-focus ${prefs.focus === f.v ? 'on' : ''}`} onClick={() => up({ focus: f.v })}>
            <span>{f.label}</span><span className="tiny muted">{f.sub}</span>
          </button>
        ))}
      </div>

      <div className="card stack">
        <div className="label">Pace</div>
        <div className="row">
          {PACES.map((p) => (
            <button key={p.v} className={`btn grow sm ${prefs.pace === p.v ? 'on' : ''}`} onClick={() => up({ pace: p.v })}>{p.label}</button>
          ))}
        </div>
      </div>

      <button className="btn primary block big-btn" onClick={async () => { unlockAudio(); await loadClips(); onStart(); }}>Start {prefs.minutes} min workout</button>
      <p className="tiny muted center">Keep Slay It open on screen while you box. The screen stays on by itself.</p>
    </div>
  );
}

const REST_LINES = ['Breathe. Shake out your arms.', 'Nice work. Breathe.', 'Hands down, relax your shoulders.', 'Good job. Get some water if you need it.'];

function BoxingPlayer({ prefs, quick, onExit }: { prefs: Prefs; quick: boolean; onExit: () => void }) {
  const nav = useNav();
  const rounds = quick ? QUICK_BLOCKS : roundsFor(prefs.minutes);
  const segs = useMemo(() => (quick ? buildQuickCardio() : buildSegments(rounds)), [rounds, quick]);
  const total = totalSec(segs);
  const warmup = prefs.minutes <= 5;
  const focusLabel = quick ? 'Quick cardio' : FOCUSES.find((f) => f.v === prefs.focus)!.label;

  const eng = useRef({ startWall: Date.now(), pausedAt: 0, pausedTotal: 0, fired: new Set<string>(), nextComboAt: 0, last: undefined as Move[] | undefined, burstUntil: 0, wallStart: Date.now() });
  const [t, setT] = useState(0);
  const [paused, setPaused] = useState(false);
  const [combo, setCombo] = useState<Move[] | null>(null);
  const [burst, setBurst] = useState(false);
  const [finished, setFinished] = useState<null | 'done' | 'early'>(null);
  const [stopAsk, setStopAsk] = useState(false);
  const stoppedAt = useRef(0);

  const elapsed = () => {
    const e = eng.current;
    const now = e.pausedAt || Date.now();
    return (now - e.startWall - e.pausedTotal) / 1000;
  };

  // Start: voice, keep screen awake, and stop talking when leaving.
  useEffect(() => {
    cue(['stance'], 'Get in your stance. Starting soon.');
    void keepAwake(true);
    const onVis = () => { if (document.visibilityState === 'visible') { wakeLockLost(); void keepAwake(true); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { silence(); void keepAwake(false); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => {
      const e = eng.current;
      if (e.pausedAt) return;
      const now = elapsed();
      setT(now);
      const once = (k: string, fn: () => void) => { if (!e.fired.has(k)) { e.fired.add(k); fn(); } };

      if (now >= total) {
        once('end', () => {
          bell();
          cue(['done'], 'Time! Workout complete. Amazing job. You slayed it!');
          setCombo(null);
          stoppedAt.current = total;
          setFinished('done');
          void keepAwake(false);
        });
        return;
      }
      const cur = segmentAt(segs, now)!;
      const { seg, index: i, left } = cur;
      const lastRound = seg.round === rounds;

      if (seg.kind === 'ready') {
        [3, 2, 1].forEach((n) => { if (left <= n) once(`rb${n}`, () => beep(false)); });
      }
      if (seg.kind === 'rest' && quick) {
        once(`in${i}`, () => { beep(true); setCombo(null); cue(['rest15'], 'Rest 15 seconds. Breathe.'); });
        if (left <= 5) once(`r5${i}`, () => cue(['getReady'], 'Get ready.'));
        [3, 2, 1].forEach((n) => { if (left <= n) once(`b${n}-${i}`, () => beep(false)); });
      } else if (seg.kind === 'rest') {
        once(`in${i}`, () => { bell(); setCombo(null); setBurst(false); const n = (seg.round - 2) % REST_LINES.length; cue(['rest', `rest${n + 1}` as ClipKey], `Time! Rest 30 seconds. ${REST_LINES[n]}`, { gap: 0.4 }); });
        if (left <= 6) once(`r5${i}`, () => cue(lastRound ? ['getReady', 'lastRound'] : ['getReady', `round${seg.round}` as ClipKey], lastRound ? 'Get ready. Last round!' : `Get ready. Round ${seg.round}.`, { gap: 0.25 }));
        [3, 2, 1].forEach((n) => { if (left <= n) once(`b${n}-${i}`, () => beep(false)); });
      }
      if (seg.kind === 'work' && seg.drill) {
        // Quick cardio: name the punches at the start of each block, then
        // keep the rhythm with quick calls until the block ends.
        const d: Drill = seg.drill;
        once(`in${i}`, () => {
          if (seg.round === 1) bell(); else beep(true);
          const clip: ClipKey = d === 'straight' ? 'drillStraight' : d === 'hook' ? 'drillHook' : 'drillUpper';
          cue([clip], `${DRILL_LABEL[d]}!`);
          setCombo(drillCombo(d));
          e.nextComboAt = seg.start + 2;
        });
        if (lastRound && left <= 10) once(`w10${i}`, () => { cue(['lastTen'], 'Last 10 seconds! Empty the tank!'); e.nextComboAt = now + 2.6; });
        if (now >= e.nextComboAt && left > 1.5) {
          cue(comboClips(drillCombo(d)), speakCombo(drillCombo(d)), { gap: 0.08 });
          e.nextComboAt = now + quickGapSec(prefs.pace);
        }
      } else if (seg.kind === 'work') {
        once(`in${i}`, () => {
          bell();
          cue(lastRound ? ['lastRound', 'go'] : [`round${seg.round}` as ClipKey, 'go'], lastRound ? 'Last round! Go!' : `Round ${seg.round}. Go!`, { gap: 0.2 });
          e.nextComboAt = seg.start + 2.4;
        });
        // Cardio speed bursts in every other round (not in the warm-up).
        const burstRound = prefs.focus === 'cardio' && !warmup && seg.round % 2 === 0;
        const into = now - seg.start;
        if (burstRound && into >= 28 && into < 30) {
          once(`burst${i}`, () => { cue(['speed'], 'Speed punches! 1, 2, 1, 2. Go go go!'); setBurst(true); setCombo(null); e.burstUntil = seg.start + 40; });
        }
        if (e.burstUntil && now >= e.burstUntil) {
          e.burstUntil = 0; setBurst(false);
          cue(['stop'], 'Stop. Back to combos.');
          e.nextComboAt = now + 2;
        }
        if (left <= 10) {
          once(`w10${i}`, () => {
            cue([lastRound ? 'lastTen' : 'ten'], lastRound ? 'Last 10 seconds! Empty the tank!' : '10 seconds! Keep going!');
            e.nextComboAt = Math.max(e.nextComboAt, now + 2.6);
          });
        }
        if (!e.burstUntil && now >= e.nextComboAt && left > 3 && !(left > 10 && left < 12.5)) {
          const c = pickCombo(prefs.focus, { warmup, round: seg.round, rounds, last: e.last }, Math.random);
          e.last = c;
          setCombo(c);
          cue(comboClips(c), speakCombo(c));
          e.nextComboAt = now + comboGapSec(c, prefs.pace, prefs.focus);
        }
      }
    }, 200);
    return () => clearInterval(id);
  }, [finished, segs]);

  const togglePause = () => {
    const e = eng.current;
    if (e.pausedAt) {
      e.pausedTotal += Date.now() - e.pausedAt;
      e.pausedAt = 0;
      setPaused(false);
      e.nextComboAt = elapsed() + 1.5;
      cue(['resume'], 'Back to it!');
      void keepAwake(true);
    } else {
      e.pausedAt = Date.now();
      setPaused(true);
      cue(['paused'], 'Paused.');
    }
  };

  const askStop = () => {
    const e = eng.current;
    if (!e.pausedAt) { e.pausedAt = Date.now(); setPaused(true); silence(); }
    setStopAsk(true);
  };
  const keepGoing = () => { setStopAsk(false); togglePause(); };

  const cur = segmentAt(segs, Math.min(t, total - 0.001));
  const seg = cur?.seg;
  const left = cur ? Math.ceil(cur.left) : 0;
  const pct = Math.min(100, (t / total) * 100);
  const phase = finished ? 'Done' : !seg ? '' : seg.kind === 'ready' ? 'Get ready' : seg.kind === 'rest' ? 'Rest' : seg.drill ? `${DRILL_LABEL[seg.drill]} · ${seg.round} of ${rounds}` : `Round ${seg.round} of ${rounds}`;

  if (finished) {
    const e = eng.current;
    const activeMs = Math.max(0, (e.pausedAt || Date.now()) - e.startWall - e.pausedTotal - READY_SEC * 1000);
    return (
      <FinishView
        early={finished === 'early'}
        rounds={rounds}
        doneRounds={finished === 'done' ? rounds : partialRounds(segs, stoppedAt.current)}
        activeMs={finished === 'done' ? (total - READY_SEC) * 1000 : activeMs}
        focusLabel={focusLabel}
        onSave={async (n) => {
          const endedAt = Date.now();
          const complete = n >= rounds;
          const note = quick
            ? `Quick cardio boxing · 5 min${complete ? '' : ' · stopped early'}`
            : `Guided boxing · ${focusLabel} · ${prefs.minutes} min · ${PACES.find((p) => p.v === prefs.pace)!.label} pace${complete ? '' : ' · stopped early'}`;
          const r = await logBoxing({ startedAt: endedAt - Math.max(activeMs, 60000), endedAt, rounds: n, workSec: quick ? QUICK_BLOCK_SEC : WORK_SEC, restSec: quick ? 0 : REST_SEC, note });
          return { workoutId: r.workout.id, addedToActive: r.addedToActive };
        }}
        onDone={() => { onExit(); nav.go({ name: 'home' }); }}
        onOpen={(id, active) => { onExit(); nav.go(active ? { name: 'workout', id } : { name: 'summary', id }); }}
        onDiscard={() => { onExit(); }}
      />
    );
  }

  return (
    <div className="stack box-player">
      <div className="row between">
        <div>
          <div className="label">{quick ? 'Quick cardio · 5 min' : `${focusLabel} · ${prefs.minutes} min · ${PACES.find((p) => p.v === prefs.pace)!.label}`}</div>
        </div>
        {!finished && <button className="btn xs danger" onClick={askStop}>End</button>}
      </div>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      <div className={`box-stage ${seg?.kind ?? ''} ${paused ? 'paused' : ''}`}>
        <div className="box-phase">{paused && !finished ? 'Paused' : phase}</div>
        <div className="box-clock">{finished ? <GloveIcon size={84} /> : fmtClock(left * 1000)}</div>
        {seg?.kind === 'work' && !finished && (
          burst ? <div className="box-combo"><div className="box-moves">SPEED PUNCHES</div><div className="small muted">1, 2, 1, 2 as fast as you can</div></div>
          : combo ? (
            <div className="box-combo">
              <div className="box-moves">{combo.map((m, j) => <span key={j} className={typeof m === 'string' ? 'def' : ''}>{moveLabel(m)}</span>)}</div>
            </div>
          ) : <div className="box-combo small muted">Get those hands up</div>
        )}
        {seg?.kind === 'rest' && !finished && <div className="box-combo small muted">Next: {quick ? DRILL_LABEL[segs.find((x) => x.kind === 'work' && x.round === seg.round)?.drill ?? 'straight'] : seg.round === rounds ? 'last round' : `round ${seg.round}`}</div>}
      </div>

      {!finished && (
        <button className="btn block big-btn" onClick={togglePause}>{paused ? '▶ Resume' : '❚❚ Pause'}</button>
      )}

      {stopAsk && (
        <Sheet title="End this workout?" onClose={keepGoing}>
          <div className="stack">
            <button className="btn primary block" onClick={keepGoing}>Keep going</button>
            <button className="btn block" onClick={() => { stoppedAt.current = elapsed(); setStopAsk(false); setFinished('early'); silence(); void keepAwake(false); }}>Stop now</button>
          </div>
        </Sheet>
      )}

    </div>
  );
}

/** Full rounds done, plus the current one if you got at least halfway. */
function partialRounds(segs: ReturnType<typeof buildSegments>, t: number) {
  const full = roundsDone(segs, t);
  const cur = segs.find((s) => s.kind === 'work' && t >= s.start && t < s.start + s.dur);
  return full + (cur && t - cur.start >= cur.dur / 2 ? 1 : 0);
}

function FinishView({ early, rounds, doneRounds, activeMs, focusLabel, onSave, onDone, onOpen, onDiscard }: {
  early: boolean; rounds: number; doneRounds: number; activeMs: number; focusLabel: string;
  onSave: (rounds: number) => Promise<{ workoutId: string; addedToActive: boolean }>;
  onDone: () => void; onOpen: (id: string, active: boolean) => void; onDiscard: () => void;
}) {
  const [n, setN] = useState<number | undefined>(doneRounds);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<null | { workoutId: string; addedToActive: boolean }>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const count = Math.min(n ?? 0, rounds);

  if (saved) {
    return (
      <div className="stack box-finish">
        <div className="box-done-icon good">✓</div>
        <h1 className="center">Saved!</h1>
        <p className="center muted">Your {count} round{count === 1 ? '' : 's'} of boxing {saved.addedToActive ? "went into today's workout" : 'went into your History'}. You slayed it! 💜</p>
        <button className="btn primary block big-btn" onClick={onDone}>Done</button>
        <button className="btn block" onClick={() => onOpen(saved.workoutId, saved.addedToActive)}>{saved.addedToActive ? 'Back to my workout' : 'See it in History'}</button>
      </div>
    );
  }

  return (
    <div className="stack box-finish">
      <div className="box-done-icon">{early ? '💪' : '🎉'}</div>
      <h1 className="center">{early ? 'Good effort!' : 'Workout complete!'}</h1>
      <p className="center muted">{early ? 'You stopped early. Every round counts, so save what you did.' : 'Nice work. Save it to your workout history.'}</p>

      <div className="box-stats">
        <div className="card center"><div className="label">Time</div><div className="box-stat">{fmtClock(activeMs)}</div></div>
        <div className="card center"><div className="label">Focus</div><div className="box-stat sm">{focusLabel}</div></div>
      </div>

      <div className="card stack">
        <div className="label">Rounds you finished</div>
        <Stepper value={n} onChange={(v) => setN(v === undefined ? v : Math.min(v, rounds))} label={`of ${rounds} rounds`} min={0} />
      </div>

      <button className="btn primary block big-btn" disabled={busy || !count} onClick={async () => { setBusy(true); setSaved(await onSave(count)); }}>
        {busy ? 'Saving…' : 'Save workout'}
      </button>
      {confirmDiscard
        ? <button className="btn block danger" onClick={onDiscard}>Tap again to delete this session</button>
        : <button className="btn ghost block danger" onClick={() => setConfirmDiscard(true)}>Don't save</button>}
    </div>
  );
}
