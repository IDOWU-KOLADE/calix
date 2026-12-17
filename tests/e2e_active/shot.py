import sys, pathlib
from playwright.sync_api import sync_playwright
tag = sys.argv[1]; scen = sys.argv[2].split(','); sizes = {'m': (390, 844), 's': (360, 640)}
css = open('/home/claude/calix8/app/globals.css').read()
pathlib.Path('/tmp/act/index.html').write_text('<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div id="r"></div><script src="bundle.js"></script></body></html>')
with sync_playwright() as p:
    b = p.chromium.launch()
    for sz in sys.argv[3].split(','):
        w, h = sizes[sz]
        for sc in scen:
            pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(f'file:///tmp/act/index.html#{sc}'); pg.reload(); pg.wait_for_timeout(250)
            pg.screenshot(path=f'/tmp/act/{tag}_{sc}_{sz}.png', full_page=False)
            if errs: print('ERR', sc, errs[:2])
            pg.close()
    b.close()
