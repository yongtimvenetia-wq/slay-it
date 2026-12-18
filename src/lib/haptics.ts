/** A short tap of vibration on Android. Does nothing where vibration isn't supported. */
export function haptic(ms: number | number[] = 12) {
  try { navigator.vibrate?.(ms); } catch { /* ignore */ }
}
