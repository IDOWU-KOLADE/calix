// CALIX reminders sender (Supabase Edge Function, Deno). Runs every few minutes from a schedule (see docs/OWNER_SETUP.md).
// 1) asks the database (push_due) which reminders are due now, already claimed so none is sent twice,
// 2) sends each one as a Web Push message, 3) removes subscriptions that the push service says no longer exist.
// Secrets (set in the Supabase dashboard, never in the repo): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically. The service-role key stays on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const env = (k: string) => Deno.env.get(k) ?? '';
const same = (a: string, b: string) => { if (!a || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

Deno.serve(async (req) => {
  if (!same(req.headers.get('x-cron-secret') ?? '', env('CRON_SECRET'))) return new Response('Forbidden', { status: 403 });
  if (!env('VAPID_PUBLIC_KEY') || !env('VAPID_PRIVATE_KEY') || !env('VAPID_SUBJECT')) return Response.json({ ok: false, error: 'VAPID secrets are missing.' }, { status: 500 });
  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  const { data, error } = await db.rpc('push_due');
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  const due = (data ?? []) as any[];
  let sent = 0, failed = 0; const gone: string[] = [];

  for (const d of due) {
    const payload = JSON.stringify({ title: d.title, body: d.body, url: d.url, tag: d.tag, sound: d.sound, vibrate: d.vibrate, kind: d.kind });
    for (const s of d.subs as { endpoint: string; p256dh: string; auth: string }[]) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'normal' });
        sent++;
      } catch (e: any) {
        failed++;
        if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(s.endpoint);
      }
    }
  }
  if (gone.length) await db.rpc('push_drop_subscriptions', { p_endpoints: gone });
  return Response.json({ ok: true, due: due.length, sent, failed, removed: gone.length });
});
