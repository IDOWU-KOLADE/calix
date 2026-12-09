'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import Avatar from '@/components/Avatar';
import AvatarCropper from '@/components/AvatarCropper';
import AudioSettings from '@/components/AudioSettings';
import NotificationSettings from '@/components/NotificationSettings';
import { NameCard, WorkoutDefaults, InstallCard, DataCard, DeleteCard } from '@/components/ProfileExtras';
import { Theme } from '@/lib/routine';
import { useApp } from '@/components/AppProvider';
const MAX_BYTES = 25 * 1024 * 1024;   // phone photos are big; they are resized to ~50 KB before upload
export default function Profile() {
  const { units, setUnits, email, theme, setTheme, sync, retrySync, signOut, syncIssue, avatarUrl, avatarLoading, saveAvatar, removeAvatar } = useApp();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState(''); const [error, setError] = useState(''); const [confirmRemove, setConfirmRemove] = useState(false); const [busy, setBusy] = useState(false);
  function chosen(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';   // so choosing the same file again still works
    setNote(''); setError(''); if (!f) return;
    if (!f.type.startsWith('image/')) { setError('Please choose an image file (JPG, PNG or WebP).'); return; }
    if (f.size > MAX_BYTES) { setError('That photo is too large. Choose one under 25 MB.'); return; }
    setFile(f);
  }
  async function save(blob: Blob) { await saveAvatar(blob); setFile(null); setNote('Profile picture updated.'); }
  async function remove() { setBusy(true); setError(''); try { await removeAvatar(); setConfirmRemove(false); setNote('Profile picture removed.'); } catch (e: any) { setError(e?.message || 'Could not remove the picture.'); } finally { setBusy(false); } }
  return (<Shell>
    <h1>Profile and settings</h1>
    <div className="sec card stack"><h2>Profile picture</h2>
      <div className="row" style={{ gap: 16 }}>
        <Avatar url={avatarUrl} loading={avatarLoading} size={96} />
        <div className="stack grow">
          <button className="btn" onClick={() => pick.current?.click()} disabled={busy}>{avatarUrl ? 'Change picture' : 'Upload picture'}</button>
          {avatarUrl && !confirmRemove && <button className="btn danger" onClick={() => { setConfirmRemove(true); setNote(''); setError(''); }}>Remove picture</button>}
        </div></div>
      <input ref={pick} type="file" accept="image/*" hidden onChange={chosen} aria-label="Choose a profile picture" />
      {confirmRemove && <div className="stack"><p className="muted">Remove your picture? The default avatar will show instead.</p>
        <button className="btn danger" disabled={busy} onClick={remove}>{busy ? 'Removing…' : 'Remove picture'}</button>
        <button className="btn" disabled={busy} onClick={() => setConfirmRemove(false)}>Keep it</button></div>}
      {error && <p role="alert" className="err">{error}</p>}
      {note && <p role="status" className="muted">{note}</p>}
    </div>
    <NameCard />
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
    <InstallCard />
    <AudioSettings />
    <NotificationSettings />
    <WorkoutDefaults />
    <div className="sec card stack"><h2>Units</h2><div className="seg2" role="group" aria-label="Units">{(['metric', 'imperial'] as const).map(x => <button key={x} aria-pressed={units === x} onClick={() => setUnits(x)}>{x === 'metric' ? 'Metric (kg, cm)' : 'Imperial (lb, in)'}</button>)}</div><p className="muted" style={{ fontSize: 13 }}>Used for body measurements. Values are always stored in kg and cm.</p></div>
    <div className="sec card stack"><h2>Weekly routine</h2>
      <p className="muted">Change which days you train. This updates every future week.</p>
      <Link className="btn" href="/onboarding">Edit weekly structure</Link>
      <Link className="btn" href="/workouts">Manage workouts and exercises</Link></div>
    <div className="sec card stack"><h2>Skills</h2>
      <p className="muted">Your skills, stages, drills, skill sessions and skill schedule. Separate from your physique routine.</p>
      <Link className="btn" href="/skills">Manage skills and skill sessions</Link></div>
    <DataCard />
    <DeleteCard />
    {file && <AvatarCropper file={file} onCancel={() => setFile(null)} onSave={save} />}
  </Shell>);
}
