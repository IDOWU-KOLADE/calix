# Measures the REAL alertUser() code (old vs new bundle) by rendering it offline in Chromium. Usage: python3 tests/alerts_loudness.py old.js new.js
import sys, math, json
from playwright.sync_api import sync_playwright
JS = """async ([src, kind]) => {
  const OFF = new OfflineAudioContext(1, 44100 * 8, 44100);
  window.AudioContext = function () { return OFF; };
  const Alerts = new Function(src + ';return Alerts;')();
  Alerts.unlockAudio(); Alerts.alertUser(kind);
  const buf = await OFF.startRendering(); const d = buf.getChannelData(0);
  let first = -1, last = -1, peak = 0;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; if (a > 0.01) { if (first < 0) first = i; last = i; } }
  let sum = 0, n = 0, hot = 0; for (let i = first; i <= last; i++) { sum += d[i] * d[i]; n++; if (Math.abs(d[i]) > 0.98) hot++; }
  return { peak, rmsActive: Math.sqrt(sum / n), seconds: (last - first) / 44100, start: first / 44100, clippedPct: 100 * hot / n };
}"""
db = lambda x: 20 * math.log10(max(x, 1e-9))
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page()
    for label, f in (('old', sys.argv[1]), ('new', sys.argv[2])):
        src = open(f).read()
        for kind in ('rest', 'hold'):
            pg.goto('about:blank'); r = pg.evaluate(JS, [src, kind]); out[(label, kind)] = r
            print(f"{label:3} {kind:4} peak {db(r['peak']):6.1f} dBFS | average level while sounding {db(r['rmsActive']):6.1f} dBFS | audible {r['seconds']:.2f}s | samples at ceiling {r['clippedPct']:.1f}%")
    b.close()
for k in ('rest', 'hold'):
    o, n = out[('old', k)], out[('new', k)]
    print(f"{k}: new is {db(n['rmsActive']) - db(o['rmsActive']):+.1f} dB louder on average (x{n['rmsActive'] / o['rmsActive']:.1f} signal amplitude)")
r, h = out[('new', 'rest')], out[('new', 'hold')]
print(f"hold vs rest (new): {db(h['rmsActive']) - db(r['rmsActive']):+.1f} dB on average; hold lasts {h['seconds']:.2f}s")
