// Reminders (Web Push), browser side: permission, subscription and the per-system settings. The server side is migration 009 + the send-reminders Edge Function.
// The public VAPID key is public by design (NEXT_PUBLIC_VAPID_PUBLIC_KEY). The private key lives only in the Edge Function's secrets.
import type { SupabaseClient } from '@supabase/supabase-js';
import { isIOS, isStandalone } from './pwa';

export type Sys = 'physique' | 'skill';
export type TimedOpt = { on: boolean; time: string };
export type NotifCfg = { enabled: boolean; daily: TimedOpt; upcoming: TimedOpt; missed: TimedOpt; rest: TimedOpt; completed: { on: boolean }; rescheduled: { on: boolean }; max_per_day: number; sound: boolean; vibrate: boolean };
export const DEFAULT_NOTIF: NotifCfg = { enabled: false, daily: { on: true, time: '08:00' }, upcoming: { on: false, time: '20:00' }, missed: { on: true, time: '09:00' }, rest: { on: false, time: '09:00' },
  completed: { on: false }, rescheduled: { on: true }, max_per_day: 3, sound: true, vibrate: true };
const t = (v: any, d: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
const b = (v: any, d: boolean) => (typeof v === 'boolean' ? v : d);
export const cleanNotif = (x: any): NotifCfg => {
  const D = DEFAULT_NOTIF, o = (k: 'daily' | 'upcoming' | 'missed' | 'rest'): TimedOpt => ({ on: b(x?.[k]?.on, D[k].on), time: t(x?.[k]?.time, D[k].time) });
  const m = Number(x?.max_per_day);
  return { enabled: b(x?.enabled, false), daily: o('daily'), upcoming: o('upcoming'), missed: o('missed'), rest: o('rest'), completed: { on: b(x?.completed?.on, D.completed.on) }, rescheduled: { on: b(x?.rescheduled?.on, D.rescheduled.on) },
    max_per_day: Number.isFinite(m) ? Math.min(6, Math.max(1, Math.round(m))) : D.max_per_day, sound: b(x?.sound, true), vibrate: b(x?.vibrate, true) };
};
export async function fetchNotif(db: SupabaseClient): Promise<Record<Sys, NotifCfg>> {
  const r = await db.from('notification_settings').select('system,settings'); if (r.error) throw r.error;
  const out = { physique: cleanNotif(null), skill: cleanNotif(null) };
  for (const row of (r.data ?? []) as any[]) if (row.system === 'physique' || row.system === 'skill') out[row.system as Sys] = cleanNotif(row.settings);
  return out;
}
export async function saveNotif(db: SupabaseClient, system: Sys, cfg: NotifCfg) {
  const { error } = await db.from('notification_settings').upsert({ system, settings: cleanNotif(cfg) }, { onConflict: 'user_id,system' }); if (error) throw error;
}

export const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
export type PushSupport = { ok: boolean; why: '' | 'no-key' | 'no-browser' | 'ios-install' | 'denied'; permission: NotificationPermission | 'unsupported' };
export function pushSupport(): PushSupport {
  const hasApi = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const permission: PushSupport['permission'] = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  if (!hasApi) return { ok: false, why: isIOS() && !isStandalone() ? 'ios-install' : 'no-browser', permission };
  if (isIOS() && !isStandalone()) return { ok: false, why: 'ios-install', permission };
  if (!VAPID_KEY) return { ok: false, why: 'no-key', permission };
  if (permission === 'denied') return { ok: false, why: 'denied', permission };
  return { ok: true, why: '', permission };
}
const key64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
async function registration(): Promise<ServiceWorkerRegistration> {
  const r = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('The app is not ready for reminders yet. Use the installed or deployed app, then try again.')), 5000))]);
  return r as ServiceWorkerRegistration;
}
export async function currentSubscription(): Promise<PushSubscription | null> { try { return await (await registration()).pushManager.getSubscription(); } catch { return null; } }
// Must be called from a tap (browsers only show the permission prompt for a user action).
export async function enablePush(db: SupabaseClient): Promise<void> {
  const sup = pushSupport(); if (!sup.ok) throw new Error('Reminders are not available here.');
  const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('Notifications were not allowed. You can allow them in your browser or phone settings and try again.');
  const reg = await registration(); let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key64(VAPID_KEY) as BufferSource });
  const j = sub.toJSON(); if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error('This browser returned an incomplete subscription.');
  const { error } = await db.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: 'user_id,endpoint' });
  if (error) throw error;
}
export async function disablePush(db: SupabaseClient): Promise<void> {
  const sub = await currentSubscription(); if (!sub) return;
  const ep = sub.endpoint; await sub.unsubscribe();
  await db.from('push_subscriptions').delete().eq('endpoint', ep);
}
// Shows a local notification: proves permission and display work on this device. It does NOT prove the server can reach you (that needs the scheduled sender).
export async function localTest(): Promise<void> {
  const reg = await registration(); await reg.showNotification('CALIX test', { body: 'Notifications work on this device.', icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', tag: 'calix-test' });
}
