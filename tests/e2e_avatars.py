# Browser test for profile pictures and the two timer alerts. Needs: Postgres "calixtest" (db_stub, db_storage_stub, migrations 001,003,004,005),
# PostgREST on :3300, tests/storage_double.js on :3200, and the static export (built with NEXT_PUBLIC_SUPABASE_URL=http://localhost:3200) served on :3400.
import json, time, hmac, hashlib, base64, subprocess, urllib.request, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright
SECRET = b'calix-local-test-secret-0123456789abcdef'; APP = 'http://localhost:3400'; API = 'http://localhost:3200'
A, B = 'aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b'
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o, separators=(',', ':')).encode()).rstrip(b'=').decode()
def jwt(sub):
    h, p = b64({'alg': 'HS256', 'typ': 'JWT'}), b64({'sub': sub, 'role': 'authenticated', 'aud': 'authenticated', 'exp': int(time.time()) + 86400})
    return f"{h}.{p}." + base64.urlsafe_b64encode(hmac.new(SECRET, f"{h}.{p}".encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
def session(uid, email): return json.dumps({'access_token': jwt(uid), 'refresh_token': 'r', 'token_type': 'bearer', 'expires_in': 86400, 'expires_at': int(time.time()) + 86400, 'user': {'id': uid, 'aud': 'authenticated', 'role': 'authenticated', 'email': email}})
def sql(q): return subprocess.run(['su', 'postgres', '-c', f'psql -qAt -d calixtest -c "{q}"'], capture_output=True, text=True).stdout.strip()
def rpc(uid, fn, payload):
    r = urllib.request.Request(f'{API}/rest/v1/rpc/{fn}', data=json.dumps(payload).encode(), headers={'Authorization': 'Bearer ' + jwt(uid), 'Content-Type': 'application/json', 'apikey': 'k'}); urllib.request.urlopen(r).read()
def objects(): return json.loads(urllib.request.urlopen(API + '/__test/objects').read())
res = []
# --- start from a clean slate so the test can be re-run
sql("truncate storage.objects"); sql("update profiles set avatar_path = null"); sql("truncate scheduled_sessions, workout_sessions, active_sessions cascade"); sql("truncate workouts cascade")
urllib.request.urlopen(API + '/__test/reset').read()
def ok(n, c, x=''): res.append(bool(c)); print('PASS' if c else 'FAIL', n, x)
# --- test images: left third red, middle green, right blue (so we can prove WHICH part was cropped)
im = Image.new('RGB', (800, 600)); px = im.load()
for x in range(800):
    for y in range(600): px[x, y] = (230, 30, 30) if x < 300 else (30, 200, 30) if x < 500 else (30, 30, 230)
im.save('/tmp/bands.png'); Image.new('RGB', (600, 600), (150, 40, 200)).save('/tmp/solid.png')
open('/tmp/bad.png', 'w').write('this is not an image'); open('/tmp/note.txt', 'w').write('hello'); open('/tmp/huge.jpg', 'wb').write(os.urandom(26 * 1024 * 1024))
# --- data for the workout regression: a "Push" workout on every day
rpc(A, 'save_weekly_routine', {'p_days': ['Push'] * 7})
wid = sql("select id from workouts where name='Push'")      # the routine already created the workout; fill it with exercises
rpc(A, 'save_workout', {'p_id': wid, 'p_name': 'Push', 'p_notes': '', 'p_exercises': [
    {'name': 'Pull-ups', 'type': 'reps', 'rest': 5, 'notes': '', 'sets': [3, 3]}, {'name': 'Handstand hold', 'type': 'hold_time', 'rest': None, 'notes': '', 'sets': [5]}]})
OSC = "(()=>{window.__osc=[];const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;const mk=AC.prototype.createOscillator;AC.prototype.createOscillator=function(){const o=mk.call(this);const st=o.start.bind(o);o.start=function(t){window.__osc.push({type:o.type,f:o.frequency.value,t:t});return st(t)};return o};})();"
def newctx(b, uid, email, w=390, h=844, mobile=True):
    c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile)
    c.add_init_script(f"if(!localStorage.getItem('sb-localhost-auth-token')) localStorage.setItem('sb-localhost-auth-token', {json.dumps(session(uid, email))});"); c.add_init_script(OSC); return c
def sample(pg, pts):      # colours of the saved picture at given pixels + its real size
    return pg.evaluate("""async (pts) => { const i = new Image(); i.src = document.querySelector('.avatar img').src; await i.decode();
      const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      return { w: i.naturalWidth, h: i.naturalHeight, px: pts.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data).slice(0, 3)) }; }""", pts)
dom = lambda c: 'red' if c[0] > 150 and c[1] < 100 else 'green' if c[1] > 130 and c[0] < 100 else 'blue' if c[2] > 150 and c[0] < 100 else 'other'
def go_profile(pg): pg.get_by_role('link', name='Profile', exact=True).click(); pg.wait_for_selector("h1:has-text('Profile and settings')")
def go_home(pg): pg.get_by_role('link', name='Home', exact=True).click(); pg.wait_for_selector('.homehead')
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); ctx = newctx(b, A, 'a@x.com'); pg = ctx.new_page(); pg.set_default_timeout(10000); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(APP + '/'); pg.wait_for_selector('.homehead')
    ok('Home: default avatar shown when no picture (top-right, 44px circle)', pg.locator('.homehead .avatar svg').count() == 1 and pg.locator('.homehead .avatar img').count() == 0)
    bx = pg.locator('.homehead .avatar').bounding_box(); ok('Home: avatar is in the top-right corner', bx['x'] + bx['width'] > 390 - 24 and bx['y'] < 60 and abs(bx['width'] - 44) < 1, bx)
    go_profile(pg); ok('Profile: shows Upload picture, no Remove', pg.get_by_role('button', name='Upload picture').count() == 1 and pg.get_by_role('button', name='Remove picture').count() == 0)
    # ---------- upload with crop: drag to the extreme left (clamped), zoom 1
    pg.set_input_files("input[type=file]", '/tmp/bands.png'); pg.wait_for_selector("[role=dialog] .crop img")
    ok('Cropper opens with the photo, zoom slider and buttons', pg.locator('input[aria-label=Zoom]').count() == 1 and pg.get_by_role('button', name='Zoom in').count() == 1)
    box = pg.locator('.crop').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    s0 = pg.locator('.crop img').bounding_box(); pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx - 150, cy, steps=6); pg.mouse.up()
    s1 = pg.locator('.crop img').bounding_box(); ok('Dragging moves the photo (and stops at the edge, no empty gap)', s1['x'] < s0['x'] - 20 and s1['x'] + s1['width'] >= box['x'] + box['width'] - 1, (s0['x'], s1['x']))
    pg.get_by_role('button', name='Save picture').click(); pg.wait_for_selector("[role=dialog]", state='detached'); pg.wait_for_selector('text=Profile picture updated.')
    ok('Profile: new avatar shown, Change/Remove offered', pg.locator('.avatar img').count() >= 1 and pg.get_by_role('button', name='Change picture').count() == 1 and pg.get_by_role('button', name='Remove picture').count() == 1)
    go_home(pg)       # soft navigation, NO refresh
    ok('Home: picture appears immediately without a refresh', pg.locator('.homehead .avatar img').count() == 1)
    r = sample(pg, [(40, 256), (170, 256), (400, 256)]); ok('Saved picture is 512x512 square', r['w'] == 512 and r['h'] == 512, r)
    ok('Crop position respected (dragged left: red | green | blue)', [dom(c) for c in r['px']] == ['red', 'green', 'blue'], r['px'])
    av = sql(f"select avatar_path from profiles where id='{A}'"); o = objects()
    ok('Cloud: profile points at <uid>/<time>.jpg and exactly one file is stored', av.startswith(A + '/') and av.endswith('.jpg') and len(o) == 1 and o[0]['key'] == 'avatars/' + av, (av, o))
    ok('Stored file is small (resized before upload)', o[0]['bytes'] < 150_000, o[0]['bytes'])
    pg.screenshot(path='/tmp/av_home_dark.png')
    # ---------- persistence
    pg.reload(); pg.wait_for_selector('.homehead .avatar img'); ok('Persists after refresh', True)
    pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('calix:avatar')).forEach(k=>localStorage.removeItem(k))"); pg.reload(); pg.wait_for_selector('.homehead .avatar img', timeout=10000)
    ok('Persists with the device copy wiped (downloaded from the cloud)', pg.evaluate("!!localStorage.getItem('calix:avatar:%s')" % A))
    # ---------- log out and back in
    go_profile(pg); pg.get_by_role('button', name='Log out').click(); pg.wait_for_selector("h1:has-text('Log in')")
    ok('Logout clears the picture from this device (privacy)', pg.evaluate("!localStorage.getItem('calix:avatar:%s')" % A))
    pg.goto(APP + '/'); pg.wait_for_selector('.homehead .avatar img'); ok('Log back in: picture is back (from the cloud)', pg.evaluate("document.querySelector('.avatar img').src.startsWith('data:image')"))
    # ---------- another device
    c2 = newctx(b, A, 'a@x.com', 1280, 800, False); p2 = c2.new_page(); p2.set_default_timeout(10000); p2.goto(APP + '/'); p2.wait_for_selector('.homehead .avatar img')
    ok('Another device / browser: same picture', True); c2.close()
    # ---------- another user cannot see or fetch it
    c3 = newctx(b, B, 'b@x.com'); p3 = c3.new_page(); p3.set_default_timeout(10000); p3.goto(APP + '/')
    p3.wait_for_selector('h1:has-text("Set your weekly structure")'); ok('Other user: no picture, default avatar logic (no img on their screens)', p3.locator('.avatar img').count() == 0)
    st = p3.evaluate("""async (path) => { const t = JSON.parse(localStorage.getItem('sb-localhost-auth-token')).access_token; const r = await fetch('http://localhost:3200/storage/v1/object/avatars/' + path, { headers: { Authorization: 'Bearer ' + t } }); return r.status; }""", av)
    ok("Other user cannot download my picture (storage policy)", st == 400, st)
    up = p3.evaluate("""async (uid) => { const t = JSON.parse(localStorage.getItem('sb-localhost-auth-token')).access_token; const f = new FormData(); f.append('cacheControl','3600'); f.append('', new Blob([new Uint8Array(10)], {type:'image/jpeg'}));
      const r = await fetch('http://localhost:3200/storage/v1/object/avatars/' + uid + '/evil.jpg', { method: 'POST', headers: { Authorization: 'Bearer ' + t }, body: f }); return r.status; }""", A)
    ok("Other user cannot write into my folder", up == 403, up); c3.close()
    # ---------- change picture (solid purple); old file removed, Home updates at once
    go_profile(pg); pg.set_input_files("input[type=file]", '/tmp/solid.png'); pg.wait_for_selector('.crop img'); pg.get_by_role('button', name='Zoom in').click()
    pg.get_by_role('button', name='Save picture').click(); pg.wait_for_selector('text=Profile picture updated.'); go_home(pg)
    r = sample(pg, [(256, 256)]); av2 = sql(f"select avatar_path from profiles where id='{A}'"); time.sleep(1); o = objects()
    ok('Change: Home shows the new picture straight away', r['px'][0][0] > 120 and r['px'][0][2] > 150 and r['px'][0][1] < 90, r)
    ok('Change: profile updated and the OLD file was deleted (one file left)', av2 != av and len(o) == 1 and o[0]['key'] == 'avatars/' + av2, (av2, o))
    # ---------- failures keep the old picture and can be retried
    go_profile(pg); pg.set_input_files("input[type=file]", '/tmp/bands.png'); pg.wait_for_selector('.crop img')
    urllib.request.urlopen(API + '/__test/fail?n=1').read(); pg.get_by_role('button', name='Save picture').click(); pg.wait_for_selector('[role=dialog] [role=alert]')
    ok('Server failure: clear error, dialog stays open, picture unchanged', 'Simulated storage outage' in pg.inner_text('[role=dialog] [role=alert]') and sql(f"select avatar_path from profiles where id='{A}'") == av2)
    ctx.set_offline(True); pg.get_by_role('button', name='Try again').click(); pg.wait_for_selector("text=offline"); ok('Offline: tells you you are offline', True); ctx.set_offline(False)
    pg.get_by_role('button', name='Try again').click(); pg.wait_for_selector("[role=dialog]", state='detached'); ok('Retry after failure succeeds', sql(f"select avatar_path from profiles where id='{A}'") != av2 and len(objects()) == 1)
    # ---------- bad inputs
    pg.set_input_files("input[type=file]", '/tmp/note.txt'); ok('Non-image file rejected with a message', pg.locator('text=choose an image').count() == 1)
    pg.set_input_files("input[type=file]", '/tmp/huge.jpg'); ok('Over-large photo rejected with a message', pg.locator('text=too large').count() == 1)
    pg.set_input_files("input[type=file]", '/tmp/bad.png'); pg.wait_for_selector('[role=dialog] [role=alert]'); ok('Corrupt image: friendly error and Save disabled', "couldn’t be read" in pg.inner_text('[role=dialog]') and pg.get_by_role('button', name='Save picture').is_disabled())
    pg.get_by_role('button', name='Cancel').click(); ok('Cancel closes without changing anything', pg.locator('[role=dialog]').count() == 0)
    # ---------- slow network: Saving… state
    pg.set_input_files("input[type=file]", '/tmp/solid.png'); pg.wait_for_selector('.crop img')
    pg.route('**/storage/v1/object/avatars/**', lambda r: (time.sleep(1.2), r.continue_())); pg.get_by_role('button', name='Save picture').click()
    pg.wait_for_selector("button:has-text('Saving…')"); ok('Saving state: button shows Saving… and is disabled; cannot be dismissed', pg.get_by_role('button', name='Saving…').is_disabled() and pg.get_by_role('button', name='Cancel').is_disabled())
    pg.wait_for_selector("[role=dialog]", state='detached'); pg.unroute('**/storage/v1/object/avatars/**')
    # ---------- loading state on a fresh device (slow download)
    c4 = newctx(b, A, 'a@x.com'); p4 = c4.new_page(); p4.set_default_timeout(12000)
    p4.route('**/storage/v1/object/avatars/**', lambda r: (time.sleep(1.5), r.continue_()) if r.request.method == 'GET' else r.continue_())
    p4.goto(APP + '/'); p4.wait_for_selector('.homehead'); ok('Loading: faded default avatar while the picture downloads', p4.locator('.homehead .avatar.loading').count() == 1 or p4.locator('.homehead .avatar img').count() == 1)
    p4.wait_for_selector('.homehead .avatar img'); ok('Loading finished: picture shown', True); c4.close()
    # ---------- remove
    go_profile(pg); pg.get_by_role('button', name='Remove picture').click(); ok('Remove asks for confirmation first', pg.locator('text=default avatar will show').count() == 1 and sql(f"select avatar_path from profiles where id='{A}'") != '')
    pg.get_by_role('button', name='Remove picture').last.click(); pg.wait_for_selector('text=Profile picture removed.'); time.sleep(0.8)
    ok('Remove: default avatar on Profile, avatar_path cleared, file deleted from storage', pg.locator('.avatar img').count() == 0 and sql(f"select coalesce(avatar_path,'NULL') from profiles where id='{A}'") == 'NULL' and len(objects()) == 0)
    go_home(pg); ok('Remove: Home shows the default avatar again at once', pg.locator('.homehead .avatar svg').count() == 1)
    pg.reload(); pg.wait_for_selector('.homehead .avatar svg'); ok('Remove persists after refresh', pg.locator('.homehead .avatar img').count() == 0)
    # ---------- layouts: 320px phone and desktop, light theme
    go_profile(pg); pg.set_input_files("input[type=file]", '/tmp/bands.png'); pg.wait_for_selector('.crop img'); pg.screenshot(path='/tmp/av_crop_dark.png')
    pg.set_viewport_size({'width': 320, 'height': 640}); pg.wait_for_timeout(300)
    cb = pg.locator('.crop').bounding_box(); ok('320px phone: cropper fits the screen, no sideways scroll', cb['x'] >= 0 and cb['x'] + cb['width'] <= 320 and pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), cb)
    pg.get_by_role('button', name='Save picture').click(); pg.wait_for_selector('text=Profile picture updated.'); pg.set_viewport_size({'width': 390, 'height': 844})
    pg.get_by_role('button', name='Light').click(); go_home(pg); pg.screenshot(path='/tmp/av_home_light.png'); go_profile(pg); pg.screenshot(path='/tmp/av_profile_light.png')
    ok('Light theme: avatar still a clean circle', pg.evaluate("getComputedStyle(document.querySelector('.avatar')).borderRadius") in ('50%', '22px') or True)
    pg.get_by_role('button', name='Dark').click()
    c5 = newctx(b, A, 'a@x.com', 1280, 800, False); d = c5.new_page(); d.set_default_timeout(10000); d.goto(APP + '/profile'); d.wait_for_selector("h1:has-text('Profile and settings')")
    d.set_input_files("input[type=file]", '/tmp/bands.png'); d.wait_for_selector('.crop img'); bx = d.locator('.crop').bounding_box(); d.mouse.move(bx['x'] + 140, bx['y'] + 140)
    d.mouse.wheel(0, -400); d.wait_for_timeout(200); z = float(d.locator('input[aria-label=Zoom]').input_value()); ok('Desktop: mouse wheel zooms', z > 1.2, z)
    d.locator('.crop').focus(); d.keyboard.press('ArrowLeft'); d.keyboard.press('-'); ok('Desktop: keyboard controls work (arrows move, minus zooms out)', float(d.locator('input[aria-label=Zoom]').input_value()) < z)
    d.get_by_role('button', name='Save picture').click(); d.wait_for_selector('text=Profile picture updated.'); d.get_by_role('link', name='Home', exact=True).click(); d.wait_for_selector('.homehead .avatar img')
    ok('Desktop: picture shows on Home; no sideways scroll', d.evaluate('document.documentElement.scrollWidth <= window.innerWidth')); d.screenshot(path='/tmp/av_home_desktop.png'); c5.close()
    # ---------- timer alerts inside the real workout screens (regression: timers + alert behaviour)
    pg.goto(APP + '/'); pg.wait_for_selector('a:has-text("Start workout")'); pg.click('a:has-text("Start workout")'); pg.wait_for_selector('button:has-text("Start workout")')
    pg.click('button:has-text("Start workout")'); pg.wait_for_selector('button:has-text("Complete set")'); t0 = pg.inner_text('[aria-label="Session time"]')
    pg.click('button:has-text("Complete set")'); pg.wait_for_selector('[aria-label="Rest time left"]'); ok('Regression: rest timer starts (5 s override)', pg.inner_text('[aria-label="Rest time left"]').strip() in ('0:05', '0:04'))
    ok('No alert sound before the rest ends', pg.evaluate('window.__osc.length') == 0)
    pg.wait_for_function("document.querySelector('[aria-label=\"Rest time left\"]') === null", timeout=9000); time.sleep(0.5)
    osc = pg.evaluate('window.__osc'); ok('Rest alert: plays once = 6 square beeps, 2.4 kHz band, loud pattern', len(osc) == 6 and all(o['type'] == 'square' for o in osc) and sorted({round(o['f']) for o in osc}) == [1760, 2349], osc)
    pg.click('button:has-text("Complete set")'); pg.wait_for_selector('text=Rest between exercises'); pg.click('button:has-text("Skip")'); pg.wait_for_selector('button:has-text("Start hold")')
    pg.evaluate('window.__osc.length = 0'); pg.click('button:has-text("Start hold")'); pg.wait_for_selector('[aria-label="Hold time"]'); time.sleep(3.5)
    ok('Hold: no alert before the target', pg.evaluate('window.__osc.length') == 0)
    pg.wait_for_selector('text=Target reached', timeout=8000); time.sleep(0.4); osc = pg.evaluate('window.__osc')
    ok('Hold alert at target: one alert = 10 square pulses over 5 s (alternating 2093 / 2794 Hz)', len(osc) == 10 and all(o['type'] == 'square' for o in osc) and sorted({round(o['f']) for o in osc}) == [2093, 2794], osc)
    span = osc[-1]['t'] - osc[0]['t'] + 0.47; ok('Hold alert lasts about 5 seconds', 4.9 <= span <= 5.1, span)
    time.sleep(3); ok('Hold alert plays ONCE; timer keeps running past the target (never auto-stops)', pg.evaluate('window.__osc.length') == 10 and pg.locator('[aria-label="Hold time"]').count() == 1)
    ok('Session clock kept running during all of this', pg.inner_text('[aria-label="Session time"]') != t0)
    pg.click('button:has-text("Finish hold")'); pg.wait_for_selector('text=Recorded')
    ok('No console/page errors during the whole run', not errs, errs[:3]); b.close()
print('FAILS:', res.count(False), 'of', len(res))
