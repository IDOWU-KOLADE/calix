'use client';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { supabase } from '@/lib/supabase';
import { DEFAULT_NOTIF, NotifCfg, Sys, cleanNotif, currentSubscription, disablePush, enablePush, fetchNotif, localTest, pushSupport, saveNotif } from '@/lib/push';
import { writeError } from '@/lib/tables';

const WHY: Record<string, string> = {
  'no-key': 'Reminders are not switched on for this copy of CALIX yet (the owner setup in docs/OWNER_SETUP.md is not finished).',
  'no-browser': 'This browser cannot show reminders. Try Chrome on Android, or install CALIX to your home screen.',
  'ios-install': 'On iPhone and iPad, reminders only work after you add CALIX to your Home Screen (Share, then Add to Home Screen) and open it from there. It also needs iOS 16.4 or newer.',
  denied: 'Notifications are blocked for CALIX. Allow them in your browser or phone settings, then come back here.' };
const Sw = ({ label, on, set, id }: { label: string; on: boolean; set: (v: boolean) => void; id: string }) => (
  <div className="switch"><span id={id}>{label}</span><button aria-pressed={on} aria-labelledby={id} onClick={() => set(!on)}>{on ? 'On' : 'Off'}</button></div>);

export default function NotificationSettings() {
  const { uid } = useApp();
  const [cfg, setCfg] = useState<Record<Sys, NotifCfg>>({ physique: DEFAULT_NOTIF, skill: DEFAULT_NOTIF });
  const [loaded, setLoaded] = useState(false); const [subscribed, setSubscribed] = useState(false); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [sup, setSup] = useState(pushSupport());
  const timers = useRef<Partial<Record<Sys, ReturnType<typeof setTimeout>>>>({});
  useEffect(() => {
    setSup(pushSupport()); if (!supabase || !uid) return; let dead = false;
    fetchNotif(supabase).then(c => { if (!dead) { setCfg(c); setLoaded(true); } }).catch(e => { if (!dead) setErr(writeError(e, 'Reading reminder settings')); });
    currentSubscription().then(s => { if (!dead) setSubscribed(!!s); });
    return () => { dead = true; Object.values(timers.current).forEach(t => t && clearTimeout(t)); };
  }, [uid]);
  const update = (sys: Sys, patch: Partial<NotifCfg>) => {
    const n = cleanNotif({ ...cfg[sys], ...patch }); setCfg(c => ({ ...c, [sys]: n })); setMsg(''); setErr('');
    clearTimeout(timers.current[sys]);
    timers.current[sys] = setTimeout(() => { if (supabase) saveNotif(supabase, sys, n).then(() => setMsg('Saved.')).catch(e => setErr(writeError(e, 'Saving reminder settings'))); }, 600);
  };
  async function turnOn() {
    if (!supabase) return; setBusy(true); setErr(''); setMsg('');
    try { await enablePush(supabase); setSubscribed(true); setSup(pushSupport()); setMsg('Reminders are on for this device. Pick what you want below.'); }
    catch (e: any) { setErr(e?.message || 'Could not turn reminders on.'); setSup(pushSupport()); } finally { setBusy(false); }
  }
  async function turnOff() { if (!supabase) return; setBusy(true); setErr(''); try { await disablePush(supabase); setSubscribed(false); setMsg('Reminders are off on this device.'); } catch (e: any) { setErr(writeError(e, 'Turning reminders off')); } finally { setBusy(false); } }
  async function test() { setErr(''); try { await localTest(); setMsg('A test notification was shown on this device.'); } catch (e: any) { setErr(e?.message || 'Could not show a notification.'); } }

  const timed = (sys: Sys, k: 'daily' | 'upcoming' | 'missed' | 'rest', label: string) => (
    <div className="stack" style={{ gap: 6 }} key={k}>
      <Sw id={`${sys}-${k}`} label={label} on={cfg[sys][k].on} set={v => update(sys, { [k]: { ...cfg[sys][k], on: v } } as any)} />
      {cfg[sys][k].on && <div className="row"><label className="muted" htmlFor={`${sys}-${k}-t`}>Time</label><input id={`${sys}-${k}-t`} className="timeinp" type="time" value={cfg[sys][k].time} onChange={e => e.target.value && update(sys, { [k]: { ...cfg[sys][k], time: e.target.value } } as any)} /></div>}
    </div>);
  const section = (sys: Sys) => (
    <div className={'card stack ' + (sys === 'skill' ? 'skill' : 'physique')} key={sys}>
      <h3 style={{ margin: 0 }}>{sys === 'skill' ? 'Skill training reminders' : 'Physique training reminders'}</h3>
      <Sw id={`${sys}-en`} label="Reminders for this part" on={cfg[sys].enabled} set={v => update(sys, { enabled: v })} />
      {cfg[sys].enabled && (<>
        {timed(sys, 'daily', 'Today’s session')}
        {timed(sys, 'upcoming', 'Tomorrow’s session (evening before)')}
        {timed(sys, 'missed', 'Missed session (the next morning)')}
        {sys === 'physique' && timed(sys, 'rest', 'Rest day')}
        <Sw id={`${sys}-co`} label="Workout saved confirmation" on={cfg[sys].completed.on} set={v => update(sys, { completed: { on: v } })} />
        <Sw id={`${sys}-re`} label="Schedule changed" on={cfg[sys].rescheduled.on} set={v => update(sys, { rescheduled: { on: v } })} />
        <div className="row" style={{ justifyContent: 'space-between' }}><label htmlFor={`${sys}-max`}>At most per day</label>
          <select id={`${sys}-max`} className="timeinp" value={cfg[sys].max_per_day} onChange={e => update(sys, { max_per_day: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select></div>
        <Sw id={`${sys}-so`} label="Sound" on={cfg[sys].sound} set={v => update(sys, { sound: v })} />
        <Sw id={`${sys}-vi`} label="Vibration" on={cfg[sys].vibrate} set={v => update(sys, { vibrate: v })} />
      </>)}
    </div>);
  return (<div className="sec card stack"><h2>Reminders</h2>
    {!sup.ok && <p className="muted" role="status">{WHY[sup.why]}</p>}
    {sup.ok && !subscribed && <><p className="muted">Get a reminder on this device for your planned sessions. Times use this phone’s time zone, and reminders always follow your current schedule, including sessions you moved.</p>
      <button className="btn primary" disabled={busy} onClick={turnOn}>{busy ? 'Turning on…' : 'Turn on reminders'}</button></>}
    {sup.ok && subscribed && loaded && (<>{section('physique')}{section('skill')}
      <p className="muted" style={{ fontSize: 13 }}>Reminders are sent at most a few minutes after the time you pick. Sound and vibration follow your phone’s notification settings for CALIX. If you do not allow sound here, the notification is silent.</p>
      <div className="row"><button className="btn grow" onClick={test}>Show a test notification</button><button className="btn grow" disabled={busy} onClick={turnOff}>Turn off here</button></div></>)}
    {sup.ok && subscribed && !loaded && !err && <p className="muted" role="status">Loading your reminder settings…</p>}
    {msg && <p role="status" className="muted">{msg}</p>}{err && <p role="alert" className="err">{err}</p>}
  </div>);
}
