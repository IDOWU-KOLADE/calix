import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/components/AppProvider';
import { SkillsProvider } from '@/components/SkillsProvider';
import { ScheduleProvider } from '@/components/ScheduleProvider';
export const metadata: Metadata = { title: 'CALIX', description: 'Workout planner and calisthenics tracker' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0C0D0F' };
const themeScript = `try{var t=localStorage.getItem('calix:theme')||'dark';if(t==='system')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t}catch(e){}`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en" data-theme="dark" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body><AppProvider><SkillsProvider><ScheduleProvider>{children}</ScheduleProvider></SkillsProvider></AppProvider></body></html>);
}
