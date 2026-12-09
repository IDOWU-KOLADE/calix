'use client';
import { useEffect, useRef, useState } from 'react';
import { Play, Square, Volume2, VolumeX } from 'lucide-react';
import { AlertKind, AlertPrefs, ALERT_SECONDS, DEFAULT_PREFS, previewAlert, readAlertPrefs, writeAlertPrefs } from '@/lib/alerts';

// Profile -> Audio. Uses lib/alerts.ts (no second sound system). Every change is saved to the device at once and synced to the account by AppProvider.
export default function AudioSettings() {
  const [p, setP] = useState<AlertPrefs>(DEFAULT_PREFS);
  const [playing, setPlaying] = useState<AlertKind | null>(null);
  const [note, setNote] = useState('');
  const stopRef = useRef<() => void>(() => {}); const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    setP(readAlertPrefs());
    const h = () => setP(readAlertPrefs());                  // the account copy arrived after login / on another device
    window.addEventListener('calix:alerts-synced', h);
    return () => { window.removeEventListener('calix:alerts-synced', h); clearTimeout(timer.current); stopRef.current(); };
  }, []);
  const set = (patch: Partial<AlertPrefs>) => { const n = { ...p, ...patch }; setP(n); writeAlertPrefs(n); setNote(''); };
  const halt = () => { clearTimeout(timer.current); stopRef.current(); stopRef.current = () => {}; setPlaying(null); };
  function test(kind: AlertKind) {
    halt();
    const r = previewAlert(kind);                           // called straight from the tap, so the browser allows sound
    if (r.muted) { setNote('Nothing to play: sounds are muted, this sound is switched off, or its volume is 0.'); return; }
    if (!r.played) { setNote('This browser could not play the sound.'); return; }
    setNote(''); setPlaying(kind); stopRef.current = r.stop; timer.current = setTimeout(halt, (ALERT_SECONDS[kind] + 0.3) * 1000);
  }
  const KEYS = { rest: { vol: 'rest', on: 'restSound', label: 'Rest timer alert', test: 'rest finished' }, hold: { vol: 'hold', on: 'holdSound', label: 'Hold target alert', test: 'hold target' }, done: { vol: 'done', on: 'doneSound', label: 'Workout completion sound', test: 'workout completion' } } as const;
  const slider = (label: string, key: 'master' | 'rest' | 'hold' | 'done', kind?: AlertKind) => {
    const onKey = kind ? KEYS[kind].on : null, off = onKey ? !p[onKey] : false;
    return (<div className="stack" style={{ gap: 4 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><label htmlFor={`vol-${key}`} style={{ fontWeight: 600 }}>{label}</label>
        <span className="row" style={{ gap: 10 }}><span className="num muted" aria-hidden="true">{p[key]}%</span>
          {onKey && <button className="chipbtn" aria-pressed={!off} aria-label={`${label}: ${off ? 'off' : 'on'}`} onClick={() => { if (!off) halt(); set({ [onKey]: off } as Partial<AlertPrefs>); }}>{off ? 'Off' : 'On'}</button>}</span></div>
      <div className="row" style={{ gap: 12 }}>
        <input id={`vol-${key}`} className="vol grow" type="range" min={0} max={100} step={1} value={p[key]} disabled={!p.sound || off}
          aria-valuetext={`${p[key]} percent`} onChange={e => set({ [key]: Number(e.target.value) } as Partial<AlertPrefs>)} />
        {kind && (playing === kind
          ? <button className="iconbtn" aria-label={`Stop the ${KEYS[kind].test} test sound`} onClick={halt}><Square size={18} strokeWidth={1.5} /></button>
          : <button className="iconbtn" aria-label={`Test the ${KEYS[kind].test} sound`} onClick={() => test(kind)}><Play size={18} strokeWidth={1.5} /></button>)}
      </div>
    </div>);
  };
  return (<div className="sec card stack"><h2>Audio</h2>
    <div className="seg2" role="group" aria-label="Workout sounds">
      <button aria-pressed={p.sound} onClick={() => { set({ sound: true }); }}><Volume2 size={16} strokeWidth={1.5} style={{ verticalAlign: -3 }} /> Sound on</button>
      <button aria-pressed={!p.sound} onClick={() => { halt(); set({ sound: false }); }}><VolumeX size={16} strokeWidth={1.5} style={{ verticalAlign: -3 }} /> Muted</button>
    </div>
    {slider('Master volume', 'master')}
    {slider('Rest timer alert', 'rest', 'rest')}
    {slider('Hold target alert', 'hold', 'hold')}
    {slider('Workout completion sound', 'done', 'done')}
    <div className="seg2" role="group" aria-label="Vibration">
      <button aria-pressed={p.vibrate} onClick={() => set({ vibrate: true })}>Vibration on</button>
      <button aria-pressed={!p.vibrate} onClick={() => set({ vibrate: false })}>Vibration off</button>
    </div>
    <button className="btn" onClick={() => { halt(); set({ master: 100, rest: 100, hold: 100, done: 100 }); }}>Reset volumes to default</button>
    {note && <p role="status" className="muted">{note}</p>}
    <p className="muted" style={{ fontSize: 13 }}>CALIX volume works together with your phone’s media volume. It cannot change your phone’s volume. The default is the full alert level; lower a slider to make that alert quieter. Sound is not played if your phone is silenced.</p>
  </div>);
}
