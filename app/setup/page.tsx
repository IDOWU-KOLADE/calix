'use client';
import Link from 'next/link';
import Shell from '@/components/Shell';

// Optional guided setup, shown once after the first weekly structure. Every step is a normal screen of the app; nothing here is required.
const STEPS = [
  { href: '/workouts', t: 'Add exercises to your workouts', d: 'Open a workout and add its exercises with a target for each set. A workout without exercises shows “Setup required”.' },
  { href: '/profile', t: 'Check your rest timers', d: 'Defaults are 90 seconds between sets and 120 between exercises. Change them under Workout defaults.' },
  { href: '/skills', t: 'Add a skill (optional)', d: 'Create a skill like Handstand with your own stages and drills. It stays separate from your physique routine.' },
  { href: '/profile', t: 'Install CALIX and turn on reminders (optional)', d: 'Install it like an app and choose which reminders you want, for physique and skills separately.' },
];
export default function Setup() {
  return (<Shell>
    <h1>Finish setting up</h1>
    <p className="muted" style={{ marginTop: 4 }}>Your week is saved. These steps are optional and can be done any time.</p>
    <div className="sec stack">
      {STEPS.map((s, i) => (<Link key={s.t} href={s.href} className="card steprow" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span className="n" aria-hidden="true">{i + 1}</span><span><b>{s.t}</b><br /><span className="muted" style={{ fontSize: 13 }}>{s.d}</span></span></Link>))}
    </div>
    <Link className="btn primary sec" href="/">Skip for now, go to Home</Link>
  </Shell>);
}
