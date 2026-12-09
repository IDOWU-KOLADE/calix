// Alerts while the app is open. Browsers limit sound/vibration when the screen is locked or the tab is in the background;
// the wake lock below keeps the screen on during a workout so alerts can play.
// Preferences. sound=false means MUTED (the Active screen button and Profile -> Audio settings share this one flag).
// Volumes are slider positions 0..100. Effective gain = master x per-alert, mapped to decibels (see volumeToGain). Defaults = today's approved loudness.
// Phase 8: one system for all workout sounds. sound = the global mute (false = muted). restSound / holdSound / doneSound switch each sound on or off on its own.
export type AlertPrefs = { sound: boolean; vibrate: boolean; master: number; rest: number; hold: number; done: number; restSound: boolean; holdSound: boolean; doneSound: boolean };
export const DEFAULT_PREFS: AlertPrefs = { sound: true, vibrate: true, master: 100, rest: 100, hold: 100, done: 100, restSound: true, holdSound: true, doneSound: true };
const pct = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : d);
export const cleanPrefs = (x: any): AlertPrefs => ({ sound: x?.sound !== false, vibrate: x?.vibrate !== false, master: pct(x?.master, 100), rest: pct(x?.rest, 100), hold: pct(x?.hold, 100), done: pct(x?.done, 100),
  restSound: x?.restSound !== false, holdSound: x?.holdSound !== false, doneSound: x?.doneSound !== false });
// Slider position -> amplitude gain. 0 = silent; 1..100 maps evenly in decibels from -40 dB to 0 dB, so equal slider steps sound like equal loudness steps.
export const volumeToGain = (pos: number) => (pos <= 0 ? 0 : Math.pow(10, (-40 * (1 - Math.min(100, pos) / 100)) / 20));
export const soundOn = (p: AlertPrefs, kind: AlertKind) => (kind === 'rest' ? p.restSound : kind === 'hold' ? p.holdSound : p.doneSound);
export const effectiveGain = (p: AlertPrefs, kind: AlertKind) => (p.sound && soundOn(p, kind) ? volumeToGain(p.master) * volumeToGain(kind === 'rest' ? p.rest : kind === 'hold' ? p.hold : p.done) : 0);
export const readAlertPrefs = (): AlertPrefs => { try { return cleanPrefs(JSON.parse(localStorage.getItem('calix:alerts') || '{}')); } catch { return { ...DEFAULT_PREFS }; } };
const listeners = new Set<(p: AlertPrefs) => void>();
export const onAlertPrefsChange = (f: (p: AlertPrefs) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
// fromCloud=true: the account copy was just applied on this device, so it must not be pushed straight back.
export const writeAlertPrefs = (p: AlertPrefs, fromCloud = false) => { const c = cleanPrefs(p); try { localStorage.setItem('calix:alerts', JSON.stringify(c)); } catch {} if (!fromCloud) listeners.forEach(f => f(c)); else { try { window.dispatchEvent(new Event('calix:alerts-synced')); } catch {} } };

let ctx: AudioContext | null = null;
export function unlockAudio() {          // call from a tap: browsers only allow sound after a user gesture
  try { const AC = window.AudioContext || (window as any).webkitAudioContext; if (!AC) return; ctx = ctx ?? new AC(); if (ctx.state === 'suspended') void ctx.resume(); } catch {}
}

// ---- Alert sounds -------------------------------------------------------------------------------------------------------------------------
// Why these sounds are loud: (1) square waves carry far more energy than sine waves at the same peak level, (2) the tones sit around 2 to 3 kHz,
// where human hearing is most sensitive and phone speakers are strongest (low tones are weak on phones), (3) full-scale level through a limiter
// (so layers add power instead of distorting), and (4) a pattern of sharp, separated beeps that the ear picks out of background noise.
// A web page can never change the device volume: the result is as loud as the phone's media volume allows.
export type AlertKind = 'rest' | 'hold' | 'done';
function tone(c: BaseAudioContext, out: AudioNode, at: number, dur: number, freq: number, type: OscillatorType, peak: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + 0.004);      // 4 ms attack: punchy but no click
  g.gain.setValueAtTime(peak, at + Math.max(0.005, dur - 0.012)); g.gain.linearRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.02);
}
// Schedules one alert on any audio context (also used by tests with an offline context). Returns when it ends (seconds from t0).
// gain (optional, default 1 = the approved level) scales the signal BEFORE the limiter. Backward compatible with the old 3-argument call.
export function renderAlertHandle(c: BaseAudioContext, kind: AlertKind, t0: number, gain = 1): { end: number; stop: () => void } {
  const limiter = c.createDynamicsCompressor();           // acts as a limiter: lets us run hot without harsh clipping
  limiter.threshold.value = -0.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.04;
  limiter.connect(c.destination);
  const vol = c.createGain(); vol.gain.value = Math.max(0, gain); vol.connect(limiter);
  let end: number;
  if (kind === 'rest') {
    // rest finished: three bursts of a rising two-beep chirp (about 1.8 s)
    [0, 0.7, 1.4].forEach(d => { tone(c, vol, t0 + d, 0.2, 1760, 'square', 0.95); tone(c, vol, t0 + d + 0.24, 0.2, 2349, 'square', 0.95); });
    end = 1.4 + 0.24 + 0.2;
  } else if (kind === 'done') {
    // workout finished: a rising three-note chime and one long final note (about 1.2 s). Same square wave and limiter as the other alerts.
    [[1568, 0], [2093, 0.17], [2637, 0.34]].forEach(([f, d]) => tone(c, vol, t0 + d, 0.15, f, 'square', 0.9));
    tone(c, vol, t0 + 0.55, 0.6, 3136, 'square', 0.9);
    end = 1.15;
  } else {
    // hold target reached: ten pulses, 0.5 s apart (5 s in total), nearly back to back so it is louder overall than the rest alert.
    // Alternating high tones. A single full-scale square wave: layering more waves was measured and made it QUIETER on average.
    for (let i = 0; i < 10; i++) tone(c, vol, t0 + i * 0.5, 0.47, i % 2 ? 2794 : 2093, 'square', 1);
    end = 4.5 + 0.47;
  }
  return { end, stop: () => { try { vol.gain.cancelScheduledValues(0); vol.gain.value = 0; vol.disconnect(); } catch {} } };
}
export const renderAlert = (c: BaseAudioContext, kind: AlertKind, t0: number, gain = 1): number => renderAlertHandle(c, kind, t0, gain).end;
const SOUND_SECONDS: Record<AlertKind, number> = { rest: 1.9, hold: 5, done: 1.3 };
function playSound(kind: AlertKind, gain: number): { stop: () => void } | null {
  const nav: any = navigator;
  if (!ctx || gain <= 0) return null;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    try { if (nav.audioSession) nav.audioSession.type = 'transient'; } catch {}       // Safari: short alert, lets other audio (music) duck instead of stopping
    const h = renderAlertHandle(ctx, kind, ctx.currentTime + 0.05, gain);
    setTimeout(() => { try { if (nav.audioSession) nav.audioSession.type = 'auto'; } catch {} }, (SOUND_SECONDS[kind] + 0.4) * 1000);
    return { stop: h.stop };
  } catch { return null; }
}
// rest finished: strong double-beeps. hold target reached: a pulse every 0.5 s for 5 s (played once by the caller).
// Preferences are read at call time, so a change in Profile applies to the very next alert with no refresh.
export function alertUser(kind: AlertKind) {
  const p = readAlertPrefs();
  if (p.vibrate && 'vibrate' in navigator) { try { navigator.vibrate(kind === 'rest' ? [250, 100, 250, 100, 250] : kind === 'done' ? [150, 80, 150, 80, 400] : Array.from({ length: 10 }, () => [400, 100]).flat()); } catch {} }
  playSound(kind, effectiveGain(p, kind));
}
// "Test" button in Profile. Call from a tap. Plays the real alert at the current effective volume (no vibration). Returns what happened.
export function previewAlert(kind: AlertKind): { played: boolean; muted: boolean; stop: () => void } {
  unlockAudio();
  const p = readAlertPrefs(), g = effectiveGain(p, kind);
  if (!p.sound || g <= 0) return { played: false, muted: true, stop() {} };      // muted, this sound switched off, or its volume at 0
  const h = playSound(kind, g);
  return { played: !!h, muted: false, stop: () => h?.stop() };
}
export const ALERT_SECONDS = SOUND_SECONDS;

export async function keepAwake(): Promise<() => void> {
  let lock: any = null, dead = false;
  const grab = async () => { try { if (!dead && 'wakeLock' in navigator && document.visibilityState === 'visible') lock = await (navigator as any).wakeLock.request('screen'); } catch {} };
  const onVis = () => { void grab(); };
  document.addEventListener('visibilitychange', onVis); await grab();
  return () => { dead = true; document.removeEventListener('visibilitychange', onVis); try { lock?.release(); } catch {} };
}
