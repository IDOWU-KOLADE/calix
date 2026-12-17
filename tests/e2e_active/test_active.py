import json, re, sys
from playwright.sync_api import sync_playwright
css = open('/home/claude/calix8/app/globals.css').read()
open('/tmp/act/index.html','w').write('<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div id="r"></div><script src="bundle.js"></script></body></html>')
bad = 0; errs = []
def ok(c, m):
    global bad; print(('PASS ' if c else 'FAIL ') + m); bad += (not c)
def page(b, sc, w=390, h=844):
    pg = b.new_page(viewport={'width': w, 'height': h}); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///tmp/act/index.html#' + sc); pg.reload(); pg.wait_for_timeout(200); return pg
T = lambda pg: pg.inner_text('#r')
with sync_playwright() as p:
    b = p.chromium.launch()
    # ---- repetition exercise, detailed ----
    pg = page(b, 'reps'); t = T(pg)
    ok('YOUR TARGET' in t.upper() and '8 reps' in t and 'HOW MANY REPS DID YOU ACTUALLY DO?' in t.upper(), 'reps: shows YOUR TARGET 8 reps and the question "How many reps did you actually do?"')
    ok(pg.input_value('input[aria-label="Set 1 actual reps"]') == '8', 'reps: the ACTUAL box starts at the target (8)')
    ok('SET 1 OF 3' in t.upper() and 'Complete set 1' in t, 'reps: current set is named (SET 1 OF 3) and the button says Complete set 1')
    pg.click('button[aria-label="Increase Set 1 actual reps"]'); ok(pg.input_value('input[aria-label="Set 1 actual reps"]') == '9', 'reps: + raises the actual to 9; the target stays 8: ' + str('8 reps' in T(pg)))
    pg.click('button[aria-label="Decrease Set 1 actual reps"]'); pg.click('button[aria-label="Decrease Set 1 actual reps"]'); ok(pg.input_value('input[aria-label="Set 1 actual reps"]') == '7', 'reps: − lowers it (7)')
    pg.fill('input[aria-label="Set 1 actual reps"]', '12'); ok(pg.input_value('input[aria-label="Set 1 actual reps"]') == '12', 'reps: the number can be typed')
    pg.click('text=Complete set 1'); t = T(pg)
    ok('You did' in t and '12 reps' in t and 'Target 8 reps' in t, 'completed set shows "Target 8 reps" and "You did 12 reps"')
    ok('REST' in t.upper() and 'Next: set 2 of Push-ups' in t, 'rest card appears and says what is next')
    ok('SET 2 OF 3' in t.upper() and pg.input_value('input[aria-label="Set 2 actual reps"]') == '8', 'set 2 becomes the current set, actual starts at its own target (8)')
    ok('Set 3' in t and 'Up next' not in t.split('SET 2 OF 3')[0], 'upcoming set 3 is listed with its target')
    # correction
    pg.click('button[aria-label="Correct set 1"]'); t = T(pg)
    ok('What you actually did'.upper() in t.upper() and 'Your target'.upper() in t.upper(), 'correction sheet shows YOUR TARGET and WHAT YOU ACTUALLY DID')
    pg.click('button[aria-label="Increase Actual"]'); pg.click('text=Save correction'); ok('13 reps' in T(pg), 'correcting a set updates what you did (13 reps)')
    # rest controls
    # rest controls (their own scenario: 70 s left)
    pr = page(b, 'rest'); ok('1:10' in T(pr), 'rest: 1:10 left'); pr.click('button:has-text("15 s")'); ok('1:25' in T(pr), 'rest: +15 s adds 15 seconds (1:25)')
    pr.click('button[aria-label="Pause workout"]'); pr.click('button[aria-label="Resume workout"]')
    pr.click('button:has-text("Skip")'); ok('Next: set 2 of Push-ups' not in T(pr) and 'SET 2 OF 3' in T(pr).upper(), 'rest: Skip ends the rest and leaves set 2 ready'); pr.close()
    # pause / resume
    pg.click('button[aria-label="Pause workout"]'); t = T(pg); ok('Workout paused' in t and 'Resume workout' in t, 'pause: shows "Workout paused" and a big Resume button')
    pg.click('text=Resume workout'); ok('Workout paused' not in T(pg) and 'SET 2 OF 3' in T(pg).upper(), 'resume: back to the same set')
    # exercise navigation
    pg.click('button[aria-label="Next exercise"]'); ok('Handstand hold' in T(pg), 'Next goes to the next exercise')
    pg.click('button[aria-label="Previous exercise"]'); ok('Push-ups' in T(pg), 'Previous goes back')
    pg.click('button[aria-label="All exercises"]'); ok('All exercises' in T(pg) and '3. Pull-ups' in T(pg), 'All exercises list opens')
    pg.click('text=3. Pull-ups'); ok('Pull-ups' in T(pg).split('SET')[0], 'jump to exercise 3'); pg.close()
    # ---- timed holds ----
    pg = page(b, 'hold'); t = T(pg)
    ok('30 seconds' in t and 'Start hold' in t and 'YOUR TARGET' in t.upper(), 'hold: YOUR TARGET 30 seconds and a Start hold button')
    pg.click('text=Start hold'); t = T(pg); ok('Hold time so far'.upper() in t.upper() and 'Finish hold' in t, 'hold running: "Hold time so far" and Finish hold')
    pg.click('text=Finish hold'); t = T(pg); ok('You did' in t and 'second' in t, 'hold finished: recorded as "You did N second(s)"'); pg.close()
    pg = page(b, 'hold'); pg.click('text=Enter the time manually instead'); t = T(pg)
    ok('HOW MANY SECONDS DID YOU ACTUALLY HOLD?' in t.upper() and pg.input_value('input[aria-label="Set 1 actual seconds"]') == '30', 'hold manual: asks "How many seconds did you actually hold?" starting at 30')
    pg.click('button[aria-label="Increase Set 1 actual seconds"]'); ok(pg.input_value('input[aria-label="Set 1 actual seconds"]') == '35', 'hold manual: steps by 5 seconds')
    ok('Use the hold stopwatch instead' in T(pg), 'hold manual: a way back to the stopwatch'); pg.click('text=Use the hold stopwatch instead'); ok('Start hold' in T(pg), 'back to the stopwatch'); pg.close()
    # ---- other measurement types ----
    pg = page(b, 'types'); t = T(pg).upper()
    ok('HOW MANY ATTEMPTS DID YOU ACTUALLY MAKE?' in t, 'attempts: own question'); pg.click('button[aria-label="Next exercise"]'); t = T(pg).upper()
    ok('WHAT DISTANCE DID YOU ACTUALLY COVER?' in t and 'METRES' in t, 'distance: own question, unit metres'); pg.click('button[aria-label="Next exercise"]'); t = T(pg).upper()
    ok('WHAT DID YOU ACTUALLY RECORD?' in t, 'custom: neutral question, no made-up unit'); pg.close()
    # ---- quick mode ----
    pg = page(b, 'quick'); t = T(pg)
    ok('YOUR TARGET' in t.upper() and '8 / 8 / 6 reps' in t and 'Mark exercise complete' in t and 'not recorded' in t, 'quick: target shown, explains nothing is recorded, one big button')
    pg.click('text=Mark exercise complete'); ok('Completed. Tap to undo' in T(pg), 'quick: marking complete works and can be undone'); pg.close()
    # ---- combined sections ----
    pg = page(b, 'combined'); ok('LEG A' in T(pg), 'combined session: the block (section) is shown on the exercise'); pg.close()
    # ---- last set -> what happens next ----
    pg = page(b, 'alldone'); t = T(pg); ok('All sets recorded' in t and 'Next: Handstand hold' in t and 'Next exercise: Handstand hold' in t, 'all sets done: big "Next: Handstand hold" button, rest says what is next')
    pg.click('button:has-text("Next: Handstand hold")'); ok('Handstand hold' in T(pg).split('SET')[0], 'the Next button moves on'); pg.close()
    # ---- sizes at phone widths: touch targets, overflow, text size ----
    for (w, h) in ((390, 844), (360, 640), (320, 568)):
        for sc in ('reps', 'rest', 'hold', 'quick', 'paused'):
            pg = page(b, sc, w, h)
            r = pg.evaluate('''() => { const small = []; for (const el of document.querySelectorAll('button,input,a,summary')) { const bb = el.getBoundingClientRect(); if (bb.width === 0) continue; if (el.classList.contains('link')) continue; if (bb.height < 44 || bb.width < 44) small.push((el.getAttribute('aria-label') || el.textContent || el.tagName).slice(0, 30) + ' ' + Math.round(bb.width) + 'x' + Math.round(bb.height)); }
              let minFont = 99; for (const el of document.querySelectorAll('#r *')) { if (!el.childNodes.length) continue; const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!own) continue; const f = parseFloat(getComputedStyle(el).fontSize); if (f < minFont) minFont = f; }
              return { small, over: document.documentElement.scrollWidth - innerWidth, minFont }; }''')
            ok(not r['small'] and r['over'] <= 0 and r['minFont'] >= 12, f'{w}x{h} {sc}: every control >= 44 px ({r["small"] or "ok"}), no sideways scroll ({r["over"]}), smallest text {r["minFont"]} px')
            pg.close()
    # current set visible without scrolling
    for (w, h) in ((390, 844), (360, 640)):
        pg = page(b, 'reps', w, h); box = pg.locator('button:has-text("Complete set 1")').bounding_box(); ok(box['y'] + box['height'] <= h, f'{w}x{h}: the Complete set button is on screen without scrolling (bottom at {round(box["y"]+box["height"])} of {h})'); pg.close()
    pg = page(b, 'rest', 360, 640); box = pg.locator('button:has-text("Complete set 2")').bounding_box(); ok(box['y'] < 640, f'360x640 during a rest: the Complete set button starts on screen (top at {round(box["y"])} of 640)'); pg.close()
    b.close()
print('page errors:', errs); print('FAILED' if bad or errs else 'ALL PASSED'); sys.exit(1 if bad or errs else 0)
