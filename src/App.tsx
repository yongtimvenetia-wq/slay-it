import { useEffect, useMemo, useRef, useState } from 'react';
import { DataCtx, NavCtx, useDataSource, useSync, type Route } from './lib/hooks';
import { initSync, getSyncState } from './lib/sync';
import { haptic } from './lib/haptics';
import { HomeScreen } from './screens/Home';
import { WorkoutScreen } from './screens/Workout';
import { SummaryScreen } from './screens/Summary';
import { HistoryScreen, DayScreen } from './screens/History';
import { ExercisesScreen, ExerciseDetail } from './screens/Exercises';
import { BoxingScreen } from './screens/Boxing';
import { SettingsScreen, AccountScreen, SetupScreen } from './screens/Settings';

const TABS: { r: Route['name']; label: string; ico: string }[] = [
  { r: 'home', label: 'Home', ico: '⌂' },
  { r: 'history', label: 'History', ico: '▦' },
  { r: 'exercises', label: 'Exercises', ico: '☰' },
  { r: 'settings', label: 'Settings', ico: '⚙' },
];

export function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => { initSync(() => setReady(true)); }, []);
  if (!ready) return <div className="app"><div className="brand mt">Slay It</div></div>;
  return <Main />;
}

function Main() {
  const data = useDataSource();
  const sync = useSync();
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const route = stack[stack.length - 1];

  // Android back button / gesture goes back inside the app.
  useEffect(() => {
    const onPop = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const nav = useMemo(() => ({
    route,
    go: (r: Route) => {
      const isTab = TABS.some((t) => t.r === r.name);
      setStack((s) => (isTab ? [r] : [...s, r]));
      if (!isTab) history.pushState(null, '');
      window.scrollTo(0, 0);
    },
    back: () => { if (stack.length > 1) history.back(); else setStack([{ name: 'home' }]); },
    toast: (m: string) => {
      setToastMsg(m);
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToastMsg(null), 2600);
    },
  }), [route, stack.length]);

  // Reset navigation when the account changes (sign in / out).
  const uidRef = useRef(sync.user?.uid);
  useEffect(() => {
    if (uidRef.current !== sync.user?.uid) { uidRef.current = sync.user?.uid; setStack([{ name: 'home' }]); }
  }, [sync.user?.uid]);

  if (!data.loaded) return <div className="app"><div className="brand mt">Slay It</div></div>;

  // On a new phone, wait for the first restore before showing first-run setup,
  // so setup can never overwrite synced preferences.
  const waitingForRestore = !!sync.user && !sync.lastSyncAt && getSyncState().status !== 'offline';
  const needsSetup = !data.settings.setupDone && !waitingForRestore;

  let screen;
  if (sync.recovering) screen = <AccountScreen />;
  else if (needsSetup && route.name === 'home') screen = <SetupScreen />;
  else switch (route.name) {
    case 'home': screen = waitingForRestore && !data.settings.setupDone ? <Restoring /> : <HomeScreen />; break;
    case 'history': screen = <HistoryScreen />; break;
    case 'exercises': screen = <ExercisesScreen />; break;
    case 'settings': screen = <SettingsScreen />; break;
    case 'account': screen = <AccountScreen />; break;
    case 'setup': screen = <SetupScreen />; break;
    case 'boxing': screen = <BoxingScreen />; break;
    case 'workout': screen = <WorkoutScreen id={route.id} />; break;
    case 'summary': screen = <SummaryScreen id={route.id} />; break;
    case 'exercise': screen = <ExerciseDetail id={route.id} />; break;
    case 'day': screen = <DayScreen dayKey={route.key} />; break;
  }
  // Sub-pages light up the tab they belong to.
  const parentTab: Record<string, Route['name']> = { account: 'settings', setup: 'settings', exercise: 'exercises', day: 'history', summary: 'history' };
  const tabRoute = TABS.some((t) => t.r === route.name) ? route.name : parentTab[route.name] ?? null;

  return (
    <DataCtx.Provider value={data}>
      <NavCtx.Provider value={nav}>
        <div className="app">{screen}</div>
        {route.name !== 'workout' && route.name !== 'boxing' && (
          <nav className="tabs"><div className="tabs-inner">
            {TABS.map((t) => (
              <button key={t.r} className={`tab ${tabRoute === t.r ? 'on' : ''}`} onClick={() => { haptic(); nav.go({ name: t.r } as Route); }}>
                <span className="ico">{t.ico}</span>{t.label}
              </button>
            ))}
          </div></nav>
        )}
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </NavCtx.Provider>
    </DataCtx.Provider>
  );
}

function Restoring() {
  const sync = useSync();
  return (
    <div className="stack">
      <div className="brand">Slay It</div>
      <div className="card stack">
        <h2>Restoring your data…</h2>
        {sync.restoring
          ? <><p className="small muted">{sync.restoring.done} of {sync.restoring.total} items</p><div className="progress"><div style={{ width: `${(sync.restoring.done / Math.max(1, sync.restoring.total)) * 100}%` }} /></div></>
          : <p className="small muted">Connecting to your account.</p>}
        {sync.status === 'error' && <p className="small" style={{ color: 'var(--bad)' }}>{sync.message}</p>}
      </div>
    </div>
  );
}
