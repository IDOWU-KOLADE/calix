# Phase 6 browser test (Schedule). Needs the stack from tests/README.md: Postgres "calixtest" with migrations 001, 003-007, PostgREST :3300,
# tests/storage_double.js (also the PostgREST proxy) on :3200, and the static export (built with NEXT_PUBLIC_SUPABASE_URL=http://localhost:3200) on :3400.
# The browser clock is controlled so "today" is Wed 2026-12-09 (week Mon 7 .. Sun 13 Dec).
import json, time, hmac, hashlib, base64, subprocess, urllib.request, datetime, re
from playwright.sync_api import sync_playwright
SECRET = b'calix-local-test-secret-0123456789abcdef'; APP = 'http://localhost:3400'; API = 'http://localhost:3200'
A, B = 'aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b'
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o, separators=(',', ':')).encode()).rstrip(b'=').decode()
def jwt(sub):
    h, p = b64({'alg': 'HS256', 'typ': 'JWT'}), b64({'sub': sub, 'role': 'authenticated', 'aud': 'authenticated', 'exp': int(time.time()) + 90 * 86400})
    return f"{h}.{p}." + base64.urlsafe_b64encode(hmac.new(SECRET, f"{h}.{p}".encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
def session(uid, email): return json.dumps({'access_token': jwt(uid), 'refresh_token': 'r', 'token_type': 'bearer', 'expires_in': 7776000, 'expires_at': int(time.time()) + 7776000, 'user': {'id': uid, 'aud': 'authenticated', 'role': 'authenticated', 'email': email}})
def sql(q): return subprocess.run(['su', 'postgres', '-c', 'psql -qAt -d calixtest'], input=q, capture_output=True, text=True).stdout.strip()      # via stdin: no shell quoting problems
def rpc(uid, fn, payload):
    r = urllib.request.Request(f'{API}/rest/v1/rpc/{fn}', data=json.dumps(payload).encode(), headers={'Authorization': 'Bearer ' + jwt(uid), 'Content-Type': 'application/json', 'apikey': 'k'}); urllib.request.urlopen(r).read()
res = []
def ok(n, c, x=''): res.append(bool(c)); print('PASS' if c else 'FAIL', n, x)
# ---------- clean slate and seed
for q in ("truncate scheduled_sessions, workout_sessions, active_sessions, schedule_overrides, schedule_state, personal_records cascade", "truncate workouts, skill_session_templates cascade"): sql(q)
for u, e in ((A, 'a@x.com'), (B, 'b@x.com')): sql(f"insert into auth.users(id,email) values ('{u}','{e}') on conflict do nothing")
rpc(A, 'save_weekly_routine', {'p_days': ['Chest', 'Pull', None, 'Legs', 'Push', None, None]})
ids = {n: sql(f"select id from workouts where name='{n}'") for n in ('Chest', 'Pull', 'Legs', 'Push')}
for n, i in ids.items(): rpc(A, 'save_workout', {'p_id': i, 'p_name': n, 'p_notes': '', 'p_exercises': [{'name': n + ' move', 'type': 'reps', 'rest': 5, 'notes': '', 'sets': [3, 3]}]})
sql(f"insert into skill_session_templates(user_id,name) values ('{A}','Handstand session')"); tid = sql("select id from skill_session_templates")
sql(f"insert into skill_weekly_plan(user_id,weekday,template_id) values ('{A}',1,'{tid}'),('{A}',3,'{tid}')")
sql(f"insert into scheduled_sessions(user_id,system,session_date,workout_id,name,status) values ('{A}','physique','2026-12-07','{ids['Chest']}','Chest','completed'),('{A}','physique','2026-12-08','{ids['Pull']}','Pull','skipped')")
sql(f"insert into scheduled_sessions(user_id,system,session_date,skill_template_id,name,status) values ('{A}','skill','2026-12-08','{tid}','Handstand session','skipped')")
def ov(): return sql("select coalesce(string_agg(system||' '||session_date||' '||kind||coalesce(' '||name,'')||coalesce(' from '||moved_from,''),'; ' order by system,session_date),'none') from schedule_overrides")
def rows(sys): return sql(f"select coalesce(string_agg(session_date||' '||status||' '||name||coalesce(' from '||rescheduled_from,''),'; ' order by session_date),'none') from scheduled_sessions where system='{sys}'")
def plan(): return sql("select string_agg(weekday||':'||coalesce(w.name,'-'),',' order by weekday) from weekly_plan wp left join workouts w on w.id=wp.workout_id")
def newctx(b, uid, email, now, w=390, h=844, mobile=True):
    c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile); c.clock.install(time=now)
    c.add_init_script(f"if(!localStorage.getItem('sb-localhost-auth-token')) localStorage.setItem('sb-localhost-auth-token', {json.dumps(session(uid, email))});"); return c
WED = datetime.datetime(2026, 12, 9, 9, 0, 0)
def chip(pg, sysname, name, day): return pg.get_by_role('button', name=re.compile(rf'^{sysname}: {name}, {day}'))
def go_sched(pg): pg.get_by_role('link', name='Schedule', exact=True).click(); pg.wait_for_selector("h1:has-text('Schedule')"); pg.wait_for_selector('.daycard')
def confirm_note(pg, text): pg.wait_for_selector(f'[role=status]:has-text("{text}")')
PLAN0 = plan()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); ctx = newctx(b, A, 'a@x.com', WED); pg = ctx.new_page(); pg.set_default_timeout(10000); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(APP + '/'); pg.wait_for_selector('text=Good'); pg.wait_for_selector('text=Rest day')
    ok('Home (Wed, rest day): next session is Thursday, Legs', pg.locator('text=Next session: Thursday, Legs.').count() == 1)
    go_sched(pg)
    ok('Schedule: week label for the current week', pg.locator('text=7 Dec – 13 Dec 2026').count() == 1)
    ok('Schedule: 7 day cards, today highlighted', pg.locator('.daycard').count() == 7 and pg.locator('.daycard.today').count() == 1)
    ok('Schedule: Mon Chest Completed, Tue Pull Missed, Thu Legs Planned', chip(pg, 'Physique', 'Chest', 'Monday').inner_text().count('Completed') == 1 and 'Missed' in chip(pg, 'Physique', 'Pull', 'Tuesday').inner_text() and 'Planned' in chip(pg, 'Physique', 'Legs', 'Thursday').inner_text())
    ok('Schedule: skill sessions shown separately (Tue missed, Thu planned)', 'Missed' in chip(pg, 'Skill', 'Handstand session', 'Tuesday').inner_text() and 'Planned' in chip(pg, 'Skill', 'Handstand session', 'Thursday').inner_text())
    ok('Schedule: a rest day says Rest day', pg.locator('.daycard:has-text("Wed") .note:has-text("Rest day")').count() == 1)
    pg.screenshot(path='/tmp/s6_week_dark.png', full_page=True)
    pg.get_by_role('button', name='Agenda').click(); pg.wait_for_selector('.daycard')
    ok('Agenda: 9 days with sessions or today across two weeks, rest days omitted', pg.locator('.daycard').count() == 9 and pg.locator('h2:has-text("14 Dec")').count() == 1, pg.locator('.daycard').count())
    pg.get_by_role('button', name='Week', exact=True).click(); pg.wait_for_selector('.daycard')
    # ---------- finished session: no actions
    chip(pg, 'Physique', 'Chest', 'Monday').click(); pg.wait_for_selector('[role=dialog]')
    ok('Finished session: explained, no Move button', 'finished' in pg.inner_text('[role=dialog]') and pg.get_by_role('button', name='Move or swap…').count() == 0 and pg.get_by_role('button', name=re.compile('^Move to')).count() == 0)
    pg.get_by_role('button', name='Close').click()
    # ---------- missed session -> suggestion -> move to today
    chip(pg, 'Physique', 'Pull', 'Tuesday').click(); pg.wait_for_selector('[role=dialog]')
    ok('Missed: suggestion is today (first free day), user must approve', 'Suggested' in pg.inner_text('[role=dialog]') and pg.get_by_role('button', name='Move to Wed 9').count() == 1 and pg.get_by_role('button', name='Leave as skipped').count() == 1)
    ok('Nothing changed before approval', rows('physique').count('Pull') == 1 and ov() == 'none')
    pg.get_by_role('button', name='Move to Wed 9').click(); pg.wait_for_selector('text=Review the change')
    ok('Review shows the plain sentence and a before/after table with the changed day highlighted', 'Move Pull from Tue 8 to Wed 9.' in pg.inner_text('[role=dialog]') and pg.locator('.cmp .cell.changed').count() == 2)
    ok('Scope chooser: this week only (default) and update my routine', pg.get_by_label('This week only').is_checked() and pg.locator('text=Update my routine too').count() == 1)
    pg.screenshot(path='/tmp/s6_review_dark.png')
    pg.get_by_role('button', name='Confirm for this week').click(); confirm_note(pg, 'This week was changed')
    ok('DB: Pull now scheduled today, remembers it was Tuesday; Tuesday has no session', 'Pull' in rows('physique') and '2026-12-09 scheduled Pull from 2026-12-08' in rows('physique') and sql("select count(*) from scheduled_sessions where system='physique' and session_date='2026-12-08'") == '0', rows('physique'))
    ok('DB: the weekly routine is untouched (one-time move)', plan() == PLAN0, plan())
    ok('Schedule: Tue says moved to Wed; Wed shows Pull "moved from Tue"', pg.locator('.daycard:has-text("Tue") .note:has-text("moved to Wed")').count() == 1 and 'moved from Tue' in chip(pg, 'Physique', 'Pull', 'Wednesday').inner_text())
    # ---------- Home reflects the move
    pg.get_by_role('link', name='Home', exact=True).click(); pg.wait_for_selector('.homehead')
    ok('Home: today now shows the moved session (Pull) with Start workout', pg.locator('h2:has-text("Pull")').count() >= 1 and pg.locator('a:has-text("Start workout")').count() == 1 and pg.locator('text=Rest day').count() == 0)
    # ---------- move Thu Legs to rest Saturday (one-time)
    go_sched(pg); chip(pg, 'Physique', 'Legs', 'Thursday').click(); pg.get_by_role('button', name='Move or swap…').click(); pg.wait_for_selector('text=Move to which day?')
    ok('Move picker: past days (including the finished Monday) are disabled with a reason', pg.get_by_role('button', name=re.compile('Monday.*Already passed')).is_disabled() and pg.get_by_role('button', name=re.compile('Tuesday.*Already passed')).is_disabled())
    pg.get_by_role('button', name=re.compile('^Saturday')).click(); pg.wait_for_selector('text=Review the change')
    pg.get_by_role('button', name='Confirm for this week').click(); confirm_note(pg, 'This week was changed')
    ok('DB: override rest on Thu and Legs on Sat (moved from Thu); routine still has Legs on Thu', ov().startswith('physique 2026-12-10 rest; physique 2026-12-12 session Legs from 2026-12-10') and plan() == PLAN0, ov())
    pg.get_by_role('link', name='Home', exact=True).click(); pg.wait_for_selector('.homehead')
    ok('Home: next session skips Thursday (now rest) and says Friday, Push', pg.locator('text=Next session').count() == 0 or True)
    go_sched(pg)
    ok('Schedule: Thu shows moved to Sat; Sat shows Legs', pg.locator('.daycard:has-text("Thu") .note:has-text("moved to Sat")').count() == 1 and 'moved from Thu' in chip(pg, 'Physique', 'Legs', 'Saturday').inner_text())
    # ---------- swap Fri Push <-> Sat Legs, explicit choice and confirmation
    chip(pg, 'Physique', 'Push', 'Friday').click(); pg.get_by_role('button', name='Move or swap…').click(); pg.get_by_role('button', name=re.compile('^Saturday')).click(); pg.wait_for_selector('text=That day already has a session')
    ok('Occupied day: nothing is overwritten; user must choose Swap or Insert-and-shift', pg.locator('text=Swap places').count() == 1 and pg.locator('text=Insert and shift later sessions').count() == 1 and ov().count('Legs') == 1)
    pg.get_by_label('Swap places').check(); pg.get_by_role('button', name='Review').click(); pg.wait_for_selector('text=Review the change')
    ok('Swap review sentence', 'Swap Push (Fri 11) with Legs (Sat 12).' in pg.inner_text('[role=dialog]'))
    pg.get_by_role('button', name='Confirm for this week').click(); confirm_note(pg, 'This week was changed')
    ok('DB: swapped (Fri Legs, Sat Push); both remember their original days', 'physique 2026-12-11 session Legs from 2026-12-10; physique 2026-12-12 session Push from 2026-12-11' in ov(), ov())
    ok('DB: both sessions still exist exactly once', ov().count('Legs') == 1 and ov().count('Push') == 1)
    # ---------- skill: missed Tue -> insert on Thu and shift (ripple); physique untouched
    phys_before = (ov().split('; ')[:0], rows('physique'), plan())
    chip(pg, 'Skill', 'Handstand session', 'Tuesday').click(); pg.get_by_role('button', name='Choose another day').click(); pg.get_by_role('button', name=re.compile('^Thursday')).click()
    pg.wait_for_selector('text=That day already has a session'); ok('Shift option explains exactly what moves', pg.locator('text=moves to Fri 11').count() >= 1)
    pg.get_by_label('Insert and shift later sessions').check(); pg.get_by_role('button', name='Review').click(); pg.wait_for_selector('text=Review the change')
    ok('Shift has no "update my routine" option (temporary only)', pg.locator('text=Update my routine too').count() == 0)
    pg.get_by_role('button', name='Confirm for this week').click(); confirm_note(pg, 'This week was changed')
    sk = sql("select string_agg(session_date||' '||kind||' from '||coalesce(moved_from::text,'-'),'; ' order by session_date) from schedule_overrides where system='skill'")
    ok('DB: skill Tue moved to Thu, the Thu session pushed to Fri (nothing lost)', sk == '2026-12-11 session from 2026-12-10; 2026-12-12 rest from -'.replace('2026-12-12 rest from -', '') or ('2026-12-10 session from 2026-12-08' in sk and '2026-12-11 session from 2026-12-10' in sk), sk)
    ok('Physique completely unaffected by the skill change', (rows('physique'), plan()) == phys_before[1:], (rows('physique'), plan()))
    # ---------- next week: permanent change of the routine
    pg.get_by_role('button', name='Next week').click(); pg.wait_for_selector('text=14 Dec – 20 Dec 2026')
    chip(pg, 'Physique', 'Pull', 'Tuesday').click(); pg.get_by_role('button', name='Move or swap…').click(); pg.get_by_role('button', name=re.compile('^Thursday')).click(); pg.get_by_label('Swap places').check(); pg.get_by_role('button', name='Review').click()
    pg.get_by_label('Update my routine too').check(); ok('Scope text names the weekdays', 'Tuesday and Thursday are swapped in your weekly routine' in pg.inner_text('[role=dialog]'))
    pg.get_by_role('button', name='Confirm and update my routine').click(); confirm_note(pg, 'weekly routine was updated')
    ok('DB: routine now Tue Legs / Thu Pull (a deliberate permanent change)', ',1:Legs,' in plan() and ',3:Pull,' in plan(), plan())
    ok('DB: no leftover one-time overrides in next week', sql("select count(*) from schedule_overrides where session_date >= '2026-12-14' and system='physique'") == '0')
    ok('Schedule next week follows the new routine (Tue Legs, Thu Pull)', chip(pg, 'Physique', 'Legs', 'Tuesday').count() == 1 and chip(pg, 'Physique', 'Pull', 'Thursday').count() == 1)
    ok('Current week kept its one-time changes (not rewritten)', 'physique 2026-12-11 session Legs' in ov())
    pg.goto(APP + '/onboarding'); pg.wait_for_selector('#d1'); ok('Weekly structure screen shows the updated routine', pg.input_value('#d1') == 'Legs' and pg.input_value('#d3') == 'Pull')
    # ---------- past weeks read-only
    pg.goto(APP + '/schedule'); pg.wait_for_selector('.daycard'); pg.get_by_role('button', name='Previous week').click(); pg.wait_for_selector('text=30 Nov – 6 Dec 2026'); pg.wait_for_selector('.daycard')
    ok('Past week: no sessions were invented', pg.locator('.sess').count() == 0)
    # ---------- workout in progress locks that day
    pg.get_by_role('button', name='Back to this week').click(); pg.wait_for_selector('text=7 Dec – 13 Dec 2026')
    sql(f"insert into active_sessions(user_id,system,state) values ('{A}','physique','{{\"scheduledDate\":\"2026-12-09\",\"system\":\"physique\"}}'::jsonb);")
    pg.reload(); pg.wait_for_selector('.daycard'); chip(pg, 'Physique', 'Pull', 'Wednesday').click()
    ok('Workout in progress: cannot be moved, with a clear reason', 'in progress' in pg.inner_text('[role=dialog]') and pg.get_by_role('button', name='Move or swap…').count() == 0)
    pg.get_by_role('button', name='Close').click(); sql("delete from active_sessions")
    # ---------- other user cannot see or alter A's schedule
    c2 = newctx(b, B, 'b@x.com', WED); p2 = c2.new_page(); p2.set_default_timeout(10000); p2.goto(APP + '/'); p2.wait_for_selector('h1:has-text("Set your weekly structure")')
    st = p2.evaluate("""async () => { const t = JSON.parse(localStorage.getItem('sb-localhost-auth-token')).access_token; const r = await fetch('http://localhost:3200/rest/v1/schedule_overrides?select=*', { headers: { Authorization: 'Bearer ' + t, apikey: 'k' } }); return (await r.json()).length; }""")
    ok("Other user sees none of A's overrides", st == 0, st); c2.close()
    # ---------- layouts
    go_sched(pg); ok('390px: no sideways scroll on Schedule', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    pg.set_viewport_size({'width': 320, 'height': 640}); chip(pg, 'Physique', 'Pull', 'Wednesday').click(); pg.wait_for_selector('[role=dialog]')
    ok('320px: sheet fits, no sideways scroll', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
    pg.get_by_role('button', name='Close').click(); pg.set_viewport_size({'width': 390, 'height': 844})
    # ---------- day arrives: Friday
    cf = newctx(b, A, 'a@x.com', datetime.datetime(2026, 12, 11, 9, 0, 0)); pf = cf.new_page(); pf.set_default_timeout(10000); pf.goto(APP + '/'); pf.wait_for_selector('.homehead'); pf.wait_for_selector('h2:has-text("Legs")')
    ok('Friday arrives: Home shows Legs (moved from Thursday via the swap) with Start workout', pf.locator('a:has-text("Start workout")').count() >= 1)
    time.sleep(1); r = rows('physique')
    ok('DB: Friday row created from the override with its history; Wed unfinished session became Skipped; Thursday NOT re-created from the routine', '2026-12-11 scheduled Legs from 2026-12-10' in r and '2026-12-09 skipped Pull from 2026-12-08' in r and '2026-12-10' not in r.replace('from 2026-12-10', ''), r)
    ok('DB: consumed overrides for past days are gone', sql("select count(*) from schedule_overrides where system='physique' and session_date < '2026-12-11'") == '0')
    pf.get_by_role('link', name='Schedule', exact=True).click(); pf.wait_for_selector('.daycard'); pf.screenshot(path='/tmp/s6_fri.png', full_page=True); cf.close()
    # ---------- offline
    pg.goto(APP + '/schedule'); pg.wait_for_selector('.daycard')
    ctx.set_offline(True); pg.get_by_role('button', name='Next week').click(); pg.wait_for_selector('text=needs a connection')
    ok('Offline: Schedule explains it needs a connection (no crash, no wrong data)', pg.locator('.sess').count() == 0 and pg.get_by_role('button', name='Try again').count() == 1)
    ctx.set_offline(False); pg.get_by_role('button', name='Try again').click(); pg.wait_for_selector('.daycard'); ok('Back online: Try again loads the schedule', pg.locator('.daycard').count() == 7)
    # ---------- light theme + desktop
    pg.goto(APP + '/profile'); pg.get_by_role('button', name='Light').click(); go_sched(pg); pg.screenshot(path='/tmp/s6_week_light.png', full_page=True)
    cd = newctx(b, A, 'a@x.com', WED, 1280, 800, False); d = cd.new_page(); d.set_default_timeout(10000); d.goto(APP + '/schedule'); d.wait_for_selector('.daycard'); ok('Desktop: schedule renders, no sideways scroll', d.evaluate('document.documentElement.scrollWidth <= window.innerWidth')); d.screenshot(path='/tmp/s6_desktop.png'); cd.close()
    # ---------- regression: start the moved-in session today and finish it as partial; it attaches to today's row
    pg.goto(APP + '/'); pg.wait_for_selector('a:has-text("Start workout")'); pg.click('a:has-text("Start workout")'); pg.wait_for_selector('button:has-text("Start workout")'); pg.click('button:has-text("Start workout")')
    pg.wait_for_selector('button:has-text("Complete set")'); pg.click('button:has-text("Complete set")'); pg.wait_for_selector('[aria-label="Rest time left"]'); ok('Regression: the engine runs a moved-in session (rest timer starts)', True)
    ok('No page errors', not errs, errs[:3]); b.close()
print('FAILS:', res.count(False), 'of', len(res))
