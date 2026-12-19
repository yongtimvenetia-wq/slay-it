import { useEffect, useMemo, useRef, useState } from 'react';
import { useNav } from '../lib/hooks';
import { Sheet, Stepper } from '../components/ui';
import { logBoxing } from '../lib/actions';
import {
  FOCUSES, LENGTHS, PACES, REST_SEC, WORK_SEC, buildSegments, comboGapSec, moveLabel, moveName, pickCombo,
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
  const [running, setRunning] = useState(false);
  useEffect(() => { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }, [prefs]);
  if (running) return <BoxingPlayer prefs={prefs} onExit={() => setRunning(false)} />;
  return <BoxingSetup prefs={prefs} setPrefs={setPrefs} onStart={() => setRunning(true)} />;
}

function BoxingSetup({ prefs, setPrefs, onStart }: { prefs: Prefs; setPrefs: (p: Prefs) => void; onStart: () => void }) {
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
        <h1>Let's hit the bag 🥊</h1>
        <p className="small muted mt">Put your headphones in. The app calls out combos and keeps time for you.</p>
      </div>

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
        <button className="btn sm ghost" onClick={async () => { unlockAudio(); await loadClips(); cue(comboClips([1, 2, 3, 'SL']), speakCombo([1, 2, 3, 'SL'])); }}>🔊 Test the voice</button>
      </div>

      <button className="btn primary block big-btn" onClick={async () => { unlockAudio(); await loadClips(); onStart(); }}>Start {prefs.minutes} min workout</button>
      <p className="tiny muted center">Keep Slay It open on screen while you box. The screen stays on by itself.</p>
    </div>
  );
}

const REST_LINES = ['Breathe. Shake out your arms.', 'Nice work. Breathe.', 'Hands down, relax your shoulders.', 'Good job. Get some water if you need it.'];

function BoxingPlayer({ prefs, onExit }: { prefs: Prefs; onExit: () => void }) {
  const nav = useNav();
  const rounds = roundsFor(prefs.minutes);
  const segs = useMemo(() => buildSegments(rounds), [rounds]);
  const total = totalSec(segs);
  const warmup = prefs.minutes <= 5;
  const focusLabel = FOCUSES.find((f) => f.v === prefs.focus)!.label;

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
      if (seg.kind === 'rest') {
        once(`in${i}`, () => { bell(); setCombo(null); setBurst(false); const n = (seg.round - 2) % REST_LINES.length; cue(['rest', `rest${n + 1}` as ClipKey], `Time! Rest 30 seconds. ${REST_LINES[n]}`, { gap: 0.4 }); });
        if (left <= 6) once(`r5${i}`, () => cue(lastRound ? ['getReady', 'lastRound'] : ['getReady', `round${seg.round}` as ClipKey], lastRound ? 'Get ready. Last round!' : `Get ready. Round ${seg.round}.`, { gap: 0.25 }));
        [3, 2, 1].forEach((n) => { if (left <= n) once(`b${n}-${i}`, () => beep(false)); });
      }
      if (seg.kind === 'work') {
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
  const phase = finished ? 'Done' : !seg ? '' : seg.kind === 'ready' ? 'Get ready' : seg.kind === 'rest' ? 'Rest' : `Round ${seg.round} of ${rounds}`;

  return (
    <div className="stack box-player">
      <div className="row between">
        <div>
          <div className="label">{focusLabel} · {prefs.minutes} min · {PACES.find((p) => p.v === prefs.pace)!.label}</div>
        </div>
        {!finished && <button className="btn xs danger" onClick={askStop}>End</button>}
      </div>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      <div className={`box-stage ${seg?.kind ?? ''} ${paused ? 'paused' : ''}`}>
        <div className="box-phase">{paused && !finished ? 'Paused' : phase}</div>
        <div className="box-clock">{finished ? '🥊' : fmtClock(left * 1000)}</div>
        {seg?.kind === 'work' && !finished && (
          burst ? <div className="box-combo"><div className="box-moves">SPEED PUNCHES</div><div className="small muted">1, 2, 1, 2 as fast as you can</div></div>
          : combo ? (
            <div className="box-combo">
              <div className="box-moves">{combo.map((m, j) => <span key={j} className={typeof m === 'string' ? 'def' : ''}>{moveLabel(m)}</span>)}</div>
              <div className="small muted">{combo.map(moveName).join(' · ')}</div>
            </div>
          ) : <div className="box-combo small muted">Get those hands up</div>
        )}
        {seg?.kind === 'rest' && !finished && <div className="box-combo small muted">Next: {seg.round === rounds ? 'last round' : `round ${seg.round}`}</div>}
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

      {finished && (
        <FinishSheet
          early={finished === 'early'}
          rounds={rounds}
          doneRounds={finished === 'done' ? rounds : partialRounds(segs, stoppedAt.current)}
          onLog={async (n, complete) => {
            const endedAt = Date.now();
            const e = eng.current;
            const activeMs = (e.pausedAt || endedAt) - e.startWall - e.pausedTotal;
            const note = `Guided boxing · ${focusLabel} · ${prefs.minutes} min · ${PACES.find((p) => p.v === prefs.pace)!.label} pace${complete ? '' : ' · stopped early'}`;
            const r = await logBoxing({ startedAt: endedAt - Math.max(activeMs, 60000), endedAt, rounds: n, workSec: WORK_SEC, restSec: REST_SEC, note });
            nav.toast(complete ? 'Workout logged. You slayed it! 💜' : 'Saved what you did. Nice work! 💜');
            onExit();
            nav.go(r.addedToActive ? { name: 'workout', id: r.workout.id } : { name: 'summary', id: r.workout.id });
          }}
          onDiscard={() => { onExit(); }}
        />
      )}
    </div>
  );
}

/** Full rounds done, plus the current one if you got at least halfway. */
function partialRounds(segs: ReturnType<typeof buildSegments>, t: number) {
  const full = roundsDone(segs, t);
  return full + (workSecDone(segs, t) - full * WORK_SEC >= 30 ? 1 : 0);
}

function FinishSheet({ early, rounds, doneRounds, onLog, onDiscard }: {
  early: boolean; rounds: number; doneRounds: number; onLog: (rounds: number, complete: boolean) => void; onDiscard: () => void;
}) {
  const [partial, setPartial] = useState(early);
  const [n, setN] = useState<number | undefined>(doneRounds);
  const [busy, setBusy] = useState(false);
  const log = (r: number, complete: boolean) => { if (busy) return; setBusy(true); onLog(r, complete); };
  return (
    <Sheet onClose={() => {}}>
      <h2 className="mb">{partial ? 'Save the part you did?' : 'Did you complete the workout?'}</h2>
      {!partial ? (
        <div className="stack">
          <p className="small muted">{rounds} rounds of boxing. Tap Yes and it goes in your workout log.</p>
          <button className="btn primary block big-btn" disabled={busy} onClick={() => log(rounds, true)}>Yes, I completed it! 💪</button>
          <button className="btn block" onClick={() => setPartial(true)}>I didn't finish all of it</button>
          <button className="btn ghost block danger" onClick={onDiscard}>Don't log this</button>
        </div>
      ) : (
        <div className="stack">
          <p className="small muted">How many rounds did you get through? Every round counts.</p>
          <Stepper value={n} onChange={setN} label="rounds" min={0} />
          <button className="btn primary block" disabled={busy || !n} onClick={() => log(Math.min(n ?? 0, rounds), (n ?? 0) >= rounds)}>Save {n ?? 0} round{n === 1 ? '' : 's'}</button>
          <button className="btn ghost block danger" onClick={onDiscard}>Don't save</button>
        </div>
      )}
    </Sheet>
  );
}
