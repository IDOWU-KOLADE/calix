from playwright.sync_api import sync_playwright
import pathlib
html='<!doctype html><html data-theme=dark><body><div id=r></div><script src="bundle.js"></script></body></html>'
pathlib.Path('/tmp/ui/index.html').write_text(html)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(accept_downloads=True); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('file:///tmp/ui/index.html'); pg.wait_for_timeout(500)
    t=pg.inner_text('#r'); print('renders:', all(s in t for s in ['Workout completion sound','Reminders','Workout defaults','Export my data','Delete account','Install CALIX']))
    print('reminders message (no key):', 'not switched on' in t or 'cannot show' in t or 'Add to Home' in t)
    # completion sound switch + test
    pg.click('button[aria-label="Workout completion sound: on"]'); print('completion off ->', pg.is_visible('button[aria-label="Workout completion sound: off"]'), '| slider disabled:', pg.is_disabled('#vol-done'))
    pg.click('button[aria-label="Test the workout completion sound"]'); pg.wait_for_timeout(200); print('test while off says:', 'Nothing to play' in pg.inner_text('#r'))
    pg.click('button[aria-label="Workout completion sound: off"]'); pg.click('button[aria-label="Test the workout completion sound"]'); print('stop button shown while playing:', pg.is_visible('button[aria-label="Stop the workout completion test sound"]'))
    # rest defaults
    pg.click('button[aria-label="Rest between sets: 5 seconds more"]'); print('rest +5 ->', pg.evaluate('window.__rest'))
    pg.fill('#re','9999'); pg.press('#re','Enter'); print('rest clamped ->', pg.evaluate('window.__rest'))
    # delete gating
    pg.click('text=Delete my account…'); dis=pg.is_disabled('button:has-text("Delete everything")'); pg.fill('#delw','delete'); d2=pg.is_disabled('button:has-text("Delete everything")'); pg.fill('#delw','DELETE'); d3=pg.is_disabled('button:has-text("Delete everything")')
    print('delete button disabled (empty, lowercase, exact):', dis, d2, d3)
    # export
    with pg.expect_download() as dl: pg.click('text=Export my data (ZIP)')
    f=dl.value; f.save_as('/tmp/ui/export.zip'); print('export file:', f.suggested_filename)
    # pdf
    with pg.expect_download() as dl2: pg.click('text=Download PDF')
    dl2.value.save_as('/tmp/ui/r.pdf'); print('pdf file:', dl2.value.suggested_filename)
    print('page errors:', errs)
    pg.screenshot(path='/tmp/ui/shot.png',full_page=True); b.close()
