import { useEffect, useRef, useState } from 'react';
import Dexie from 'dexie';
import { useData, useNav, useSync } from '../lib/hooks';
import { csvExport, exportAll, importAll, saveExercise, saveSettings } from '../lib/actions';
import { db } from '../lib/db';
import {
  guestDataCount, importGuestData, resetPassword, setNewPassword, signInEmail, signOut, signUpEmail, syncNow,
} from '../lib/sync';
import { Stepper, Chevron } from '../components/ui';
import type { Settings } from '../lib/types';
import { useInstall } from '../lib/install';
import { MY_EXERCISE_IDS } from '../lib/seed';

export function SettingsScreen() {
  const { settings, workouts, exMap } = useData();
  const nav = useNav();
  const sync = useSync();
  const file = useRef<HTMLInputElement>(null);
  const upd = (p: Partial<Settings>) => saveSettings({ ...settings, ...p });
  const install = useInstall();

  return (
    <div className="stack">
      <h1>Settings</h1>

      <div className="card" onClick={() => nav.go({ name: 'account' })} style={{ cursor: 'pointer' }}>
        <div className="row between">
          <div>
            <div className="label">Account</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{sync.user ? (sync.user.email ?? sync.user.name ?? 'Signed in') : 'Guest on this phone'}</div>
            <div className="small muted">{sync.user ? (sync.lastSyncAt ? `Last synced ${new Date(sync.lastSyncAt).toLocaleString()}` : 'Not synced yet') : 'Sign in to back up and switch phones'}</div>
          </div>
          <Chevron dir="right" />
        </div>
      </div>

      <div className="card stack">
        <div className="label">App on your phone</div>
        {install.installed
          ? <p className="small">Slay It is installed. You're using the app version right now.</p>
          : install.canPrompt
            ? <button className="btn primary block" onClick={install.prompt}>Install Slay It on this phone</button>
            : <p className="small muted">To install: open this page in Chrome, tap ⋮, then Add to Home screen. If Chrome shows "Open in app" instead, Slay It is already installed; look for its icon on your home screen or in your app list.</p>}
      </div>

      <div className="card stack">
        <div className="label">My routine</div>
        <div className="row">
          <div className="grow"><Stepper value={settings.daysPerWeek} min={1} label="days a week" onChange={(v) => upd({ daysPerWeek: Math.min(7, Math.max(1, v ?? 4)) })} /></div>
          <div className="grow"><Stepper value={settings.sessionMinutes} step={15} label="usual minutes" onChange={(v) => upd({ sessionMinutes: v ?? 90 })} /></div>
        </div>
        <div className="row">
          <div className="grow"><Stepper value={settings.cardioMinutes} step={5} label="cardio minutes" onChange={(v) => upd({ cardioMinutes: v ?? 15 })} /></div>
          <div className="grow"><Stepper value={settings.restSeconds} step={15} label="rest seconds" onChange={(v) => upd({ restSeconds: v ?? 90 })} /></div>
        </div>
        <label className="f">Cardio ideas<textarea className="field" value={settings.cardioIdeas} onChange={(e) => upd({ cardioIdeas: e.target.value })} /></label>
        <div className="row">
          <label className="f grow">Default weight unit
            <select className="field" value={settings.defaultUnit} onChange={(e) => upd({ defaultUnit: e.target.value as 'lb' | 'kg' })}><option value="lb">Pounds</option><option value="kg">Kilograms</option></select>
          </label>
          <label className="f grow">Distance
            <select className="field" value={settings.distanceUnit} onChange={(e) => upd({ distanceUnit: e.target.value as 'mi' | 'km' })}><option value="mi">Miles</option><option value="km">Kilometres</option></select>
          </label>
        </div>
        <button className="btn sm" onClick={() => nav.go({ name: 'setup' })}>Review my starting setup</button>
      </div>

      <div className="card stack">
        <div className="label">Backup and export</div>
        <button className="btn block" onClick={exportAll}>Download a backup file</button>
        <button className="btn block" onClick={() => file.current?.click()}>Restore from a backup file</button>
        <button className="btn block" onClick={() => csvExport(workouts, exMap)}>Export workouts as a spreadsheet (CSV)</button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { const n = await importAll(await f.text()); nav.toast(`Restored ${n} items. Nothing was duplicated.`); }
          catch (err) { alert(err instanceof Error ? err.message : 'Could not read that file.'); }
          e.target.value = '';
        }} />
        <p className="tiny muted">Restoring merges with what's here. Newer copies win and nothing is duplicated.</p>
      </div>

      <div className="card stack">
        <div className="label">Coming in phase two</div>
        <p className="small muted">Scan a machine with your camera, and opt-in comparisons with published benchmarks.</p>
      </div>

      <div className="card stack">
        <div className="label">Danger zone</div>
        <button className="btn block danger" onClick={async () => {
          if (!confirm(sync.user ? 'Delete all workout data on this phone? Your synced copy in your account is kept, and will download again next time you sync.' : 'Delete all workout data on this phone? Guest data is not backed up anywhere, so this cannot be undone.')) return;
          if (!confirm('Are you sure? This cannot be undone.')) return;
          const name = db().name;
          db().close();
          await Dexie.delete(name);
          location.reload();
        }}>Delete data on this phone</button>
      </div>
      <p className="tiny muted center">Slay It · version 1.0</p>
    </div>
  );
}

export function AccountScreen() {
  const sync = useSync();
  const nav = useNav();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [guestCount, setGuestCount] = useState(0);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => { if (sync.user) guestDataCount().then(setGuestCount).catch(() => {}); }, [sync.user]);

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null); setBusy(true);
    try { await fn(); } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  };

  if (!sync.enabled) {
    return (
      <div className="stack">
        <button className="btn sm ghost" onClick={nav.back}><Chevron dir="left" circle={false} /> Back</button>
        <h1>Account</h1>
        <div className="card stack">
          <p>Sign-in isn't switched on yet. Until it is, you're using Slay It as a guest: everything is saved on this phone only.</p>
          <p className="small muted">You can still download a backup file from Settings at any time.</p>
        </div>
      </div>
    );
  }

  if (sync.user && sync.recovering) {
    return (
      <div className="stack">
        <h1>Choose a new password</h1>
        <div className="card stack">
          <input className="field" type="password" autoComplete="new-password" placeholder="New password (6+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn primary block" disabled={busy || pw.length < 6} onClick={() => run(async () => { await setNewPassword(pw); setPw(''); nav.toast('Password updated'); })}>Save new password</button>
          {err && <div className="banner warn">{err}</div>}
        </div>
      </div>
    );
  }

  if (sync.user) {
    return (
      <div className="stack">
        <button className="btn sm ghost" onClick={nav.back}><Chevron dir="left" circle={false} /> Back</button>
        <h1>Account</h1>
        <div className="card stack">
          <div><div className="label">Signed in as</div><div style={{ fontWeight: 700, marginTop: 4 }}>{sync.user.email ?? sync.user.name}</div></div>
          {sync.restoring && (
            <div>
              <p className="small">Restoring your data… {sync.restoring.done} of {sync.restoring.total}</p>
              <div className="progress mt"><div style={{ width: `${(sync.restoring.done / Math.max(1, sync.restoring.total)) * 100}%` }} /></div>
            </div>
          )}
          <div className={`banner ${sync.status === 'idle' && !sync.pending ? 'good' : 'warn'}`}>
            {sync.status === 'syncing' ? 'Syncing…'
              : sync.status === 'offline' ? 'Saved on this phone only. Will sync when you reconnect.'
              : sync.status === 'error' ? sync.message
              : sync.pending ? `${sync.pending} change${sync.pending === 1 ? '' : 's'} waiting to sync.`
              : 'Everything is synced.'}
            <div className="tiny" style={{ marginTop: 4 }}>{sync.lastSyncAt ? `Last successful sync: ${new Date(sync.lastSyncAt).toLocaleString()}` : 'No successful sync yet.'}</div>
          </div>
          <button className="btn block primary" disabled={busy || sync.status === 'syncing'} onClick={() => run(syncNow)}>{sync.restoring ? 'Retry restore' : 'Sync now'}</button>
          {guestCount > 0 && (
            <div className="info">
              <p className="small">This phone also has {guestCount} item{guestCount === 1 ? '' : 's'} you logged as a guest. Add them to your account?</p>
              <button className="btn sm mt" onClick={() => run(async () => { await importGuestData(); setGuestCount(0); nav.toast('Guest data added to your account'); })}>Add guest data to my account</button>
            </div>
          )}
          <button className="btn block ghost" onClick={() => run(async () => {
            if (sync.pending && !confirm(`${sync.pending} change${sync.pending === 1 ? ' has' : 's have'} not synced yet and will be lost if you sign out now. Sign out anyway?`)) return;
            if (!sync.pending && !confirm('Sign out? Your history will be hidden on this phone and stays safe in your account.')) return;
            await signOut();
            nav.go({ name: 'home' });
          })}>Sign out</button>
        </div>
        {err && <div className="banner warn">{err}</div>}
      </div>
    );
  }

  return (
    <div className="stack">
      <button className="btn sm ghost" onClick={nav.back}><Chevron dir="left" circle={false} /> Back</button>
      <h1>{mode === 'in' ? 'Sign in' : 'Create account'}</h1>
      <p className="muted small">Your workouts sync to your account, so a new phone gets everything back after you sign in. Each account's workouts are private.</p>
      <div className="card stack">
        <input className="field" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="field" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} placeholder="Password (6+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn primary block" disabled={busy || !email || pw.length < 6} onClick={() => run(async () => {
          if (mode === 'in') return signInEmail(email, pw);
          const needsConfirm = await signUpEmail(email, pw);
          if (needsConfirm) setInfo(`Almost there! We sent a confirmation link to ${email}. Open it on this phone, then come back and sign in.`);
        })}>
          {mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        <div className="row between">
          <button className="btn xs ghost" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</button>
          {mode === 'in' && <button className="btn xs ghost" disabled={!email} onClick={() => run(async () => { await resetPassword(email); setInfo(`We sent a password reset link to ${email}. Open it on this phone to choose a new password.`); })}>Forgot password?</button>}
        </div>
        {err && <div className="banner warn">{err}</div>}
        {info && <div className="banner good">{info}</div>}
      </div>
      <div className="card small muted">
        Not ready? Keep logging as a guest. Guest data stays on this phone until you sign in and choose to add it to your account.
      </div>
    </div>
  );
}

function friendly(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  const msg = m || (e as { message?: string })?.message || '';
  if (/invalid login credentials/i.test(msg)) return 'That email and password do not match. Try again or reset your password.';
  if (/email not confirmed/i.test(msg)) return 'Please open the confirmation link we emailed you first, then sign in.';
  if (/already registered/i.test(msg)) return 'An account with this email already exists. Sign in instead.';
  if (/fetch|network/i.test(msg)) return 'No connection. Try again when you are online.';
  if (/password/i.test(msg) && /least/i.test(msg)) return 'Please choose a longer password.';
  if (/rate limit/i.test(msg)) return 'Too many emails sent. Please wait a few minutes and try again.';
  return msg;
}

export function SetupScreen({ onDone }: { onDone?: () => void }) {
  const { settings, exercises } = useData();
  const nav = useNav();
  const mine = exercises.filter((e) => MY_EXERCISE_IDS.includes(e.id));
  const [s, setS] = useState(settings);
  return (
    <div className="stack">
      <div className="brand">Slay It</div>
      <h2>Welcome! Here's your routine.</h2>
      <p className="muted small">I set this up from your notes. Change anything that's off, then tap Looks good. You can edit it later in Settings.</p>
      <div className="card stack">
        <div className="label">Weekly rhythm</div>
        <div className="row">
          <div className="grow"><Stepper value={s.daysPerWeek} min={1} label="days a week" onChange={(v) => setS({ ...s, daysPerWeek: Math.min(7, v ?? 4) })} /></div>
          <div className="grow"><Stepper value={s.sessionMinutes} step={15} label="minutes per session" onChange={(v) => setS({ ...s, sessionMinutes: v ?? 90 })} /></div>
        </div>
        <p className="small muted">You choose training and rest days as you go. Progress shows toward {s.daysPerWeek} days without assigning weekdays.</p>
        <div className="label">Cardio</div>
        <div className="row"><div className="grow"><Stepper value={s.cardioMinutes} step={5} label="at least, minutes" onChange={(v) => setS({ ...s, cardioMinutes: v ?? 15 })} /></div></div>
        <textarea className="field" value={s.cardioIdeas} onChange={(e) => setS({ ...s, cardioIdeas: e.target.value })} />
      </div>
      <div className="card">
        <div className="label">Your saved exercises</div>
        <p className="tiny muted" style={{ marginTop: 4 }}>Tap one to edit its name or muscles.</p>
        {mine.map((e) => (
          <div key={e.id} className="list-item" onClick={() => nav.go({ name: 'exercise', id: e.id })}>
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{e.pinned ? '📌 ' : ''}{e.name}</div>
              <div className="small muted">{e.primaryMuscles.join(' and ')}{e.unit === 'setting' ? ' · machine setting' : ''}</div>
            </div>
            <Chevron dir="right" />
          </div>
        ))}
        <p className="small muted mt">📌 Lying single-leg hip abduction and single-leg press are pinned to your progress view, with your left side first.</p>
      </div>
      <button className="btn primary block big-btn" onClick={async () => {
        await saveSettings({ ...s, setupDone: true });
        for (const e of mine) if (e.updatedAt === 0) await saveExercise(e);
        window.scrollTo(0, 0);
        onDone ? onDone() : nav.go({ name: 'home' });
      }}>Looks good</button>
    </div>
  );
}
