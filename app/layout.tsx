import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/components/AppProvider';
import { SkillsProvider } from '@/components/SkillsProvider';
import { ScheduleProvider } from '@/components/ScheduleProvider';
import Pwa from '@/components/Pwa';
export const metadata: Metadata = { title: 'CALIX', description: 'Workout planner and calisthenics tracker', manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon-192.png', apple: '/apple-touch-icon.png' }, appleWebApp: { capable: true, title: 'CALIX', statusBarStyle: 'black-translucent' } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0C0D0F' };
const themeScript = `try{var t=localStorage.getItem('calix:theme')||'dark';if(t==='system')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t}catch(e){}`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en" data-theme="dark" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} />
      <link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700;800&display=swap" /></head>
    <body><Pwa /><AppProvider><SkillsProvider><ScheduleProvider>{children}</ScheduleProvider></SkillsProvider></AppProvider></body></html>);
}
