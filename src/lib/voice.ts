// Spoken callouts and bell sounds for guided boxing. Callouts are recorded
// clips (public/voice) played through Web Audio, the same way as the beeps,
// because the phone's own speaking voice doesn't reach Bluetooth headphones on
// some Android phones. The built-in voice is only a fallback.
import CLIPS from './voice-clips.json';

export type ClipKey = keyof typeof CLIPS;
const buffers = new Map<string, AudioBuffer>();
let loading: Promise<void> | null = null;
let playing: AudioBufferSourceNode[] = [];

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
  void loadClips();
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

/** Fetch and decode every clip once. Safe to call many times. */
export function loadClips(): Promise<void> {
  if (loading) return loading;
  if (!ctx) return Promise.resolve();
  const c = ctx;
  loading = Promise.all(Object.keys(CLIPS).map(async (k) => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}voice/${k}.mp3`);
      buffers.set(k, await c.decodeAudioData(await res.arrayBuffer()));
    } catch { /* falls back to the phone voice */ }
  })).then(() => undefined);
  return loading;
}

export const clipsReady = () => buffers.size >= Object.keys(CLIPS).length;

function stopClips() {
  for (const p of playing) { try { p.stop(); } catch { /* already done */ } }
  playing = [];
}

/**
 * Say a callout from recorded clips, one after another with a short gap.
 * If any clip is missing, the phone's voice says `fallback` instead.
 * Returns roughly how long it takes, in seconds.
 */
export function cue(keys: ClipKey[], fallback: string, opts: { gap?: number; interrupt?: boolean } = {}): number {
  const bufs = keys.map((k) => buffers.get(k));
  if (!ctx || bufs.some((b) => !b)) { say(fallback, { interrupt: opts.interrupt }); return 0.4 * fallback.split(/\s+/).length; }
  if (opts.interrupt !== false) { stopClips(); hush(); }
  void ctx.resume();
  const gap = opts.gap ?? 0.12;
  let t = ctx.currentTime + 0.03;
  for (const b of bufs as AudioBuffer[]) {
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(ctx.destination);
    src.start(t);
    src.onended = () => { playing = playing.filter((p) => p !== src); };
    playing.push(src);
    t += b.duration + gap;
  }
  return t - ctx.currentTime;
}

export function silence() { stopClips(); hush(); }
