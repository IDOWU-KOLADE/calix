# Renders the REAL lib/alerts.ts offline in Chromium at several settings. Usage: python3 tests/audio_settings.py old_bundle.js new_bundle.js
# Build bundles: npx esbuild lib/alerts.ts --bundle --format=iife --global-name=Alerts --outfile=new.js (old = Phase 6 lib/alerts.ts)
import sys, math
from playwright.sync_api import sync_playwright
JS = """async ([src, kind, prefs]) => {
  const OFF = new OfflineAudioContext(1, 44100 * 8, 44100);
  window.AudioContext = function () { return OFF; };
  const store = prefs ? { 'calix:alerts': JSON.stringify(prefs) } : {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
  const Alerts = new Function(src + ';return Alerts;')();
  Alerts.unlockAudio(); Alerts.alertUser(kind);
  const d = (await OFF.startRendering()).getChannelData(0);
  let peak = 0, sum = 0, n = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; if (a > 0.0005) { sum += d[i] * d[i]; n++; } }
  return { peak, rms: n ? Math.sqrt(sum / n) : 0, n };
}"""
db = lambda x: 20 * math.log10(max(x, 1e-9)); fails = 0
def check(c, m):
    global fails; print(('PASS ' if c else 'FAIL ') + m); fails += (not c)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); old = open(sys.argv[1]).read(); new = open(sys.argv[2]).read()
    def run(src, kind, prefs=None): pg.goto('about:blank'); return pg.evaluate(JS, [src, kind, prefs])
    for k in ('rest', 'hold'):
        o, n = run(old, k), run(new, k)
        check(abs(db(o['rms']) - db(n['rms'])) < 0.05 and abs(db(o['peak']) - db(n['peak'])) < 0.05, f"{k}: defaults sound exactly like Phase 6 (rms {db(n['rms']):.2f} vs {db(o['rms']):.2f} dBFS, peak {db(n['peak']):.2f} vs {db(o['peak']):.2f})")
        base = db(n['rms']); lv = [run(new, k, {'sound': True, 'vibrate': True, 'master': 100, 'rest': v, 'hold': v}) for v in (100, 75, 50, 25, 10)]
        levels = [db(x['rms']) for x in lv]
        check(all(levels[i] > levels[i + 1] for i in range(4)), f"{k}: quieter at every lower slider step ({', '.join(f'{x:.1f}' for x in levels)} dBFS)")
        check(abs((levels[0] - levels[2]) - 20) < 1.0, f"{k}: 50% is about 20 dB below 100% (measured {levels[0] - levels[2]:.1f} dB)")
        m = run(new, k, {'sound': True, 'vibrate': True, 'master': 50, 'rest': 100, 'hold': 100})
        check(abs((base - db(m['rms'])) - 20) < 1.0, f"{k}: master 50% lowers it by about 20 dB (measured {base - db(m['rms']):.1f} dB)")
        mm = run(new, k, {'sound': True, 'vibrate': True, 'master': 50, 'rest': 50, 'hold': 50})
        check(abs((base - db(mm['rms'])) - 40) < 1.5, f"{k}: master x alert multiply (50% x 50% about 40 dB down, measured {base - db(mm['rms']):.1f})")
        check(run(new, k, {'sound': False, 'vibrate': True, 'master': 100, 'rest': 100, 'hold': 100})['peak'] == 0, f"{k}: muted renders silence")
        check(run(new, k, {'sound': True, 'vibrate': True, 'master': 0, 'rest': 100, 'hold': 100})['peak'] == 0, f"{k}: master 0 renders silence")
        check(run(new, k, {'sound': True, 'vibrate': True, 'master': 100, 'rest': 100, 'hold': 100})['peak'] > 0.9, f"{k}: default peak stays near full scale")
    r = run(new, 'rest', {'sound': True, 'vibrate': True, 'master': 100, 'rest': 20, 'hold': 100}); h = run(new, 'hold', {'sound': True, 'vibrate': True, 'master': 100, 'rest': 20, 'hold': 100})
    check(db(h['rms']) - db(r['rms']) > 25, f"rest 20% / hold 100% are independent (hold is {db(h['rms']) - db(r['rms']):.1f} dB louder)")
    b.close()
print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(1 if fails else 0)
