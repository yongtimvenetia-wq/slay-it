// Spoken callouts and bell sounds for guided boxing. Uses the phone's built-in
// voice (free, no setup) and the Web Audio API for beeps.

let voice: SpeechSynthesisVoice | null = null;
let ctx: AudioContext | null = null;

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function pickVoice() {
  if (!canSpeak()) return null;
  const vs = speechSynthesis.getVoices();
  const en = vs.filter((v) => v.lang?.toLowerCase().startsWith('en'));
  return en.find((v) => /google/i.test(v.name) && /us/i.test(v.lang)) ?? en.find((v) => v.localService) ?? en[0] ?? vs[0] ?? null;
}

/** Call from a tap, so Android allows sound and speech for the session. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctx && AC) ctx = new AC();
    void ctx?.resume();
  } catch { /* no audio */ }
  if (canSpeak()) {
    voice = pickVoice();
    speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); };
  }
}

export function say(text: string, opts: { interrupt?: boolean; rate?: number } = {}) {
  if (!canSpeak()) return;
  try {
    if (opts.interrupt !== false) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US';
    u.rate = opts.rate ?? 1.05;
    u.volume = 1;
    speechSynthesis.speak(u);
  } catch { /* never let the voice stop the timer */ }
}

export function hush() { if (canSpeak()) speechSynthesis.cancel(); }

function tone(freq: number, start: number, dur: number, vol = 0.25) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  const t = ctx.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Boxing-style bell: three quick rings. */
export function bell() { [0, 0.28, 0.56].forEach((s) => tone(1320, s, 0.25, 0.3)); }
export function beep(high = false) { tone(high ? 1200 : 800, 0, 0.15); }

// Keep the screen on while a guided workout runs.
let lock: { release: () => Promise<void> } | null = null;
export async function keepAwake(on: boolean) {
  const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
  try {
    if (on && nav.wakeLock && !lock) lock = await nav.wakeLock.request('screen');
    if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
export function wakeLockLost() { lock = null; }
