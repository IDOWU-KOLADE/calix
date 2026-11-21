'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Brand } from './Shell';
type Mode = 'signin' | 'signup' | 'reset';
export default function AuthScreen({ recovery = false }: { recovery?: boolean }) {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [info, setInfo] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!supabase) return; setError(''); setInfo('');
    if (mode !== 'reset' && password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    setBusy(true);
    try {
      if (recovery) { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; setInfo('Password updated.'); return; }
      if (mode === 'signin') { const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error; }
      else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
        if (error) throw error;
        if (!data.session) setInfo('Check your email to confirm your account, then log in.');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
        if (error) throw error; setInfo('If that email has an account, a reset link is on its way.');
      }
    } catch (err: any) { setError(err?.message || 'Something went wrong. Try again.'); }
    finally { setBusy(false); }
  }
  const title = recovery ? 'Choose a new password' : mode === 'signin' ? 'Log in' : mode === 'signup' ? 'Create your account' : 'Reset your password';
  return (<main className="shell" style={{ paddingBottom: 32 }}>
    <Brand /><h1 style={{ marginTop: 24 }}>{title}</h1>
    <form className="stack" style={{ marginTop: 20 }} onSubmit={submit}>
      {!recovery && <div className="stack"><label htmlFor="email">Email</label>
        <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>}
      {mode !== 'reset' && <div className="stack"><label htmlFor="pw">{recovery ? 'New password' : 'Password'}</label>
        <input id="pw" className="input" type="password" required minLength={8} autoComplete={mode === 'signup' || recovery ? 'new-password' : 'current-password'}
          value={password} onChange={e => setPassword(e.target.value)} />
        {mode === 'signup' && <span className="muted" style={{ fontSize: 13 }}>At least 8 characters.</span>}</div>}
      {error && <p role="alert" style={{ color: '#E5584F' }}>{error}</p>}
      {info && <p role="status" className="muted">{info}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Please wait…' : recovery ? 'Update password' : mode === 'signin' ? 'Log in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</button>
    </form>
    {!recovery && <div className="stack" style={{ marginTop: 16, alignItems: 'flex-start' }}>
      {mode !== 'signin' && <button className="link" onClick={() => { setMode('signin'); setError(''); setInfo(''); }}>I have an account</button>}
      {mode !== 'signup' && <button className="link" onClick={() => { setMode('signup'); setError(''); setInfo(''); }}>Create an account</button>}
      {mode === 'signin' && <button className="link" onClick={() => { setMode('reset'); setError(''); setInfo(''); }}>Forgot password?</button>}
    </div>}
  </main>);
}
