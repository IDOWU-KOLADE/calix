'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, CalendarDays, TrendingUp, History, User } from 'lucide-react';
const TABS = [
  { href: '/', label: 'Home', Icon: Home }, { href: '/schedule', label: 'Schedule', Icon: CalendarDays },
  { href: '/progress', label: 'Progress', Icon: TrendingUp }, { href: '/history', label: 'History', Icon: History },
  { href: '/profile', label: 'Profile', Icon: User },
];
export function Brand() { return <div className="brand">CALI<i>X</i></div>; }
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (<div className="appframe">
    <main className="shell">{children}</main>
    <nav className="nav" aria-label="Main"><div className="navbrand"><Brand /></div><div className="navlinks">
      {TABS.map(({ href, label, Icon }) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          <Icon size={22} strokeWidth={1.5} />{label}</Link>))}
    </div></nav></div>);
}
