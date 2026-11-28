'use client';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { Theme } from '@/lib/routine';
import { useApp } from '@/components/AppProvider';
export default function Profile() {
  const { email, theme, setTheme, sync, retrySync, signOut, syncIssue } = useApp();
  return (<Shell>
    <h1>Profile and settings</h1>
    <div className="sec card stack"><h2>Account</h2><p className="muted" style={{ wordBreak: 'break-all' }}>{email}</p>
      <p className="muted" role="status">{sync === 'synced' ? 'All changes saved to your account.' : 'Changes saved on this device. Waiting to sync.'}</p>
      {syncIssue && <p role="alert" style={{ color: '#E5584F' }}>{syncIssue}</p>}
      {sync === 'pending' && <button className="btn" onClick={retrySync}>Sync now</button>}
      <button className="btn" onClick={signOut}>Log out</button></div>
    <div className="sec card stack"><h2>Appearance</h2>
      <div className="seg" role="group" aria-label="Theme">
        {(['dark', 'light', 'system'] as Theme[]).map(t => (
          <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t[0].toUpperCase() + t.slice(1)}</button>))}
      </div></div>
    <div className="sec card stack"><h2>Weekly routine</h2>
      <p className="muted">Change which days you train. This updates every future week.</p>
      <Link className="btn" href="/onboarding">Edit weekly structure</Link>
      <Link className="btn" href="/workouts">Manage workouts and exercises</Link></div>
  </Shell>);
}
