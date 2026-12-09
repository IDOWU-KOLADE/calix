'use client';
// Last-resort screen if a page crashes: the person can retry or go Home. Saved data is never touched by this screen.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (<main className="shell"><div className="card stack sec"><h2>Something went wrong</h2>
    <p className="muted">Your saved workouts and data are safe. Try again, or go back to Home.</p>
    <button className="btn primary" onClick={reset}>Try again</button><a className="btn" href="/">Go to Home</a></div></main>);
}
