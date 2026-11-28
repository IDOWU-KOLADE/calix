// Alerts while the app is open. Browsers limit sound/vibration when the screen is locked or the tab is in the background;
// the wake lock below keeps the screen on during a workout so alerts can play.
export type AlertPrefs = { sound: boolean; vibrate: boolean };
export const readAlertPrefs = (): AlertPrefs => { try { return { sound: true, vibrate: true, ...JSON.parse(localStorage.getItem('calix:alerts') || '{}') }; } catch { return { sound: true, vibrate: true }; } };
export const writeAlertPrefs = (p: AlertPrefs) => { try { localStorage.setItem('calix:alerts', JSON.stringify(p)); } catch {} };

let ctx: AudioContext | null = null;
export function unlockAudio() {          // call from a tap: browsers only allow sound after a user gesture
  try { const AC = window.AudioContext || (window as any).webkitAudioContext; if (!AC) return; ctx = ctx ?? new AC(); if (ctx.state === 'suspended') void ctx.resume(); } catch {}
}
function beep(at: number, dur: number, freq: number) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + dur + 0.02);
}
// rest finished: three short beeps. hold target reached: a pulse every 0.6 s for about 5 s (played once by the caller).
export function alertUser(kind: 'rest' | 'hold') {
  const p = readAlertPrefs();
  if (p.vibrate && 'vibrate' in navigator) { try { navigator.vibrate(kind === 'rest' ? [200, 100, 200, 100, 200] : Array.from({ length: 8 }, () => [300, 300]).flat()); } catch {} }
  if (p.sound && ctx) { try { const t = ctx.currentTime + 0.05; if (kind === 'rest') [0, 0.25, 0.5].forEach(d => beep(t + d, 0.15, 880)); else for (let i = 0; i < 8; i++) beep(t + i * 0.6, 0.3, 988); } catch {} }
}

export async function keepAwake(): Promise<() => void> {
  let lock: any = null, dead = false;
  const grab = async () => { try { if (!dead && 'wakeLock' in navigator && document.visibilityState === 'visible') lock = await (navigator as any).wakeLock.request('screen'); } catch {} };
  const onVis = () => { void grab(); };
  document.addEventListener('visibilitychange', onVis); await grab();
  return () => { dead = true; document.removeEventListener('visibilitychange', onVis); try { lock?.release(); } catch {} };
}
