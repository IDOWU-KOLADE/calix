// Inline SVG charts in the CALIX design system: 1.5 px lines, lime for Physique, ice-blue for Skill, no gradients, no glow. Real data only.
import { fmtDate, parse } from '@/lib/stats';
export type Series = { date: string; value: number }[];
const W = 320, PAD = { l: 10, r: 14, t: 22, b: 24 };
const nice = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

export function LineChart({ points, color = 'var(--accent-text)', unit = '', height = 150, label, lowerIsBetter = false }: { points: Series; color?: string; unit?: string; height?: number; label: string; lowerIsBetter?: boolean }) {
  if (!points.length) return <p className="muted" style={{ fontSize: 13 }}>No data to chart yet.</p>;
  const H = height, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const ts = points.map(p => parse(p.date).getTime()), t0 = ts[0], t1 = ts[ts.length - 1];
  const vs = points.map(p => p.value); let lo = Math.min(...vs), hi = Math.max(...vs); if (lo === hi) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const x = (i: number) => PAD.l + (points.length === 1 ? iw / 2 : t1 === t0 ? (iw * i) / (points.length - 1) : (iw * (ts[i] - t0)) / (t1 - t0));
  const y = (v: number) => PAD.t + ih - (ih * (v - lo)) / (hi - lo);
  const bestV = lowerIsBetter ? Math.min(...vs) : Math.max(...vs), bi = vs.lastIndexOf(bestV), li = points.length - 1;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const t = (anchor: 'start' | 'middle' | 'end', xx: number, yy: number, s: string, strong = false) => <text x={xx} y={yy} textAnchor={anchor} fontSize="11" style={{ fill: strong ? 'var(--text)' : 'var(--muted)', fontFamily: 'ui-monospace, Menlo, monospace' }}>{s}</text>;
  const edge = (xx: number) => (xx < 40 ? 'start' : xx > W - 40 ? 'end' : 'middle') as 'start' | 'middle' | 'end';
  return (<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} style={{ display: 'block', maxWidth: '100%' }}>
    {[0, 0.5, 1].map(f => <line key={f} x1={PAD.l} x2={W - PAD.r} y1={PAD.t + ih * f} y2={PAD.t + ih * f} stroke="var(--border)" strokeWidth="1" />)}
    {points.length > 1 && <path d={path} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />}
    {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r={i === li ? 4 : 2.5} fill={i === li ? color : 'var(--bg)'} stroke={color} strokeWidth="1.5" />)}
    {bi !== li && <circle cx={x(bi)} cy={y(bestV)} r="6" fill="none" stroke={color} strokeWidth="1" opacity="0.6" />}
    {t(edge(x(li)), x(li) + (edge(x(li)) === 'start' ? -2 : edge(x(li)) === 'end' ? 2 : 0), Math.max(12, y(points[li].value) - 9), `${nice(points[li].value)}${unit}`, true)}
    {bi !== li && t(edge(x(bi)), x(bi), Math.max(12, y(bestV) - 11), `best ${nice(bestV)}${unit}`)}
    {t('start', PAD.l, H - 6, fmtDate(points[0].date))}{points.length > 1 && t('end', W - PAD.r, H - 6, fmtDate(points[li].date))}
  </svg>);
}

export function BarChart({ data, color = 'var(--accent-text)', height = 130, label }: { data: { label: string; planned: number; completed: number }[]; color?: string; height?: number; label: string }) {
  const H = height, iw = W - PAD.l - PAD.r, ih = H - 22 - 20, max = Math.max(1, ...data.map(d => Math.max(d.planned, d.completed)));
  const slot = iw / data.length, bw = Math.min(26, slot * 0.58);
  return (<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} style={{ display: 'block', maxWidth: '100%' }}>
    <line x1={PAD.l} x2={W - PAD.r} y1={20 + ih} y2={20 + ih} stroke="var(--border)" strokeWidth="1" />
    {data.map((d, i) => { const cx = PAD.l + slot * i + slot / 2, hp = (ih * d.planned) / max, hc = (ih * d.completed) / max;
      return (<g key={i}>
        {d.planned > 0 && <rect x={cx - bw / 2} y={20 + ih - hp} width={bw} height={hp} rx="3" fill="none" stroke={color} strokeWidth="1" opacity="0.55" />}
        {d.completed > 0 && <rect x={cx - bw / 2 + 3} y={20 + ih - hc} width={bw - 6} height={hc} rx="2" fill={color} />}
        {d.planned > 0 && <text x={cx} y={20 + ih - Math.max(hp, hc) - 4} textAnchor="middle" fontSize="10" style={{ fill: 'var(--muted)', fontFamily: 'ui-monospace, Menlo, monospace' }}>{d.completed}/{d.planned}</text>}
        <text x={cx} y={H - 6} textAnchor="middle" fontSize="9" style={{ fill: 'var(--muted)' }}>{d.label}</text></g>); })}
  </svg>);
}
