export function triggerHaptic(durationMs = 10): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(durationMs);
  } catch {
    // ignore unsupported vibration API
  }
}
