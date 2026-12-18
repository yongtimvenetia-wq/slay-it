import { useEffect, useState } from 'react';

// Rest timer kept in memory and localStorage so it survives reopening the app.
type Rest = { endsAt: number; total: number } | null;
let rest: Rest = load();
const subs = new Set<(r: Rest) => void>();
let alarm: ReturnType<typeof setTimeout> | undefined;

function load(): Rest {
  try {
    const r = JSON.parse(localStorage.getItem('slay-rest') || 'null');
    return r && r.endsAt > Date.now() ? r : null;
  } catch { return null; }
}
function set(r: Rest) {
  rest = r;
  localStorage.setItem('slay-rest', JSON.stringify(r));
  clearTimeout(alarm);
  if (r) alarm = setTimeout(done, Math.max(0, r.endsAt - Date.now()));
  subs.forEach((f) => f(r));
}
function done() {
  try { navigator.vibrate?.([300, 150, 300, 150, 300]); } catch { /* ignore */ }
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.6);
  } catch { /* ignore */ }
  set(null);
}
if (rest) set(rest);

export const startRest = (seconds: number) => set({ endsAt: Date.now() + seconds * 1000, total: seconds });
export const addRest = (seconds: number) => rest && set({ endsAt: rest.endsAt + seconds * 1000, total: rest.total + seconds });
export const skipRest = () => set(null);

export function useRest() {
  const [r, setR] = useState(rest);
  useEffect(() => { subs.add(setR); return () => { subs.delete(setR); }; }, []);
  return r;
}
