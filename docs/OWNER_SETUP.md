# CALIX Phase 8: what YOU set up (dashboard only, no command line except step 2)

Everything works without these steps EXCEPT reminders (3, 4, 5) and nicer emails (6). Do them in order. Menu names in Supabase and Vercel change now and then; if a label differs slightly, look for the closest one.

## 1. Run migration 009 (2 minutes)
Supabase dashboard > SQL Editor > New query > paste all of `supabase/migrations/009_notifications_and_account.sql` > Run. Expect "Success. No rows returned". Running it twice is harmless. Account deletion needs this; reminders need it too.
Then paste `tests/audit_rls.sql` (it is read-only) and Run: every result should be EMPTY.

## 2. Create the reminder keys (once, on your computer)
In a terminal inside the project folder:

    npx web-push generate-vapid-keys

It prints a Public Key and a Private Key. Keep the private one secret: never paste it in chat, in Git, or into Vercel.

## 3. Vercel: the public key
Vercel > your project > Settings > Environment Variables > add `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the PUBLIC key, for Production AND Preview. Then redeploy (Deployments > the latest > Redeploy), because it is baked in at build time.

## 4. Supabase: deploy the sender
1. Edge Functions > Deploy a new function > "Via Editor". Name it exactly `send-reminders`. Paste all of `supabase/functions/send-reminders/index.ts`. Deploy.
2. Open the function's settings and turn OFF "Verify JWT" (the function checks its own secret instead).
3. Edge Functions > Secrets (Manage secrets) > add four secrets:
   - `VAPID_PUBLIC_KEY` = the public key
   - `VAPID_PRIVATE_KEY` = the private key
   - `VAPID_SUBJECT` = `mailto:` plus your email, e.g. `mailto:you@example.com`
   - `CRON_SECRET` = any long random text you invent (20+ characters)
   You do NOT add the Supabase URL or service key: Supabase supplies them to the function by itself.

## 5. Supabase: run it every 5 minutes
SQL Editor > New query. First turn on the two extensions (Database > Extensions > enable `pg_cron` and `pg_net`, or run `create extension if not exists pg_cron; create extension if not exists pg_net;`). Then run this, replacing the two values in capitals:

    select cron.schedule('calix-reminders', '*/5 * * * *', $$
      select net.http_post(
        url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/send-reminders',
        headers := '{"x-cron-secret": "YOUR-CRON-SECRET"}'::jsonb) $$);

To stop reminders later: `select cron.unschedule('calix-reminders');`.
Check it works: Edge Functions > send-reminders > Logs shows a run every 5 minutes. With nothing due, the answer is `{"ok":true,"due":0,...}`.
If pg_cron is not available on your plan, a free external scheduler (for example cron-job.org) can call the same URL every 5 minutes with the header `x-cron-secret`.

## 6. Better sign-up emails (SMTP). Free, but needs a sender address
Supabase's built-in email sender is very limited (a few emails per hour, and it may only deliver to addresses of your own team). For real users you need your own provider.
- Without a domain: Brevo (free tier, about 300 emails a day) lets you verify one sender email address. Emails from a free Gmail-type sender can land in spam.
- With a domain you own: Resend or Brevo with domain verification gives much better delivery. A domain is a small yearly cost, so this is your decision.
Steps: create the provider account, verify the sender, create SMTP credentials; then Supabase > Authentication > Emails (SMTP Settings) > enable custom SMTP > fill host, port, username, password, sender email and name > Save. Send yourself a password-reset email to test.
Do not paste the SMTP password into chat.

## 7. Check Supabase Auth URLs (for emails and previews)
Authentication > URL Configuration: Site URL = your production address; add your Vercel preview address pattern and `http://localhost:3000` to Redirect URLs.

## What is NOT included
Google sign-in (you chose to skip it).
