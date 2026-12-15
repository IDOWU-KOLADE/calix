# Reads /tmp/routine_pdf/all.pdf back (after tests/pdf_routine.test.ts) and checks every day lists its exercises, in order, under the right headings.
import json, re, sys
from pypdf import PdfReader
exp = json.load(open('/tmp/routine_pdf/expected.json'))
r = PdfReader('/tmp/routine_pdf/all.pdf'); pages = [p.extract_text() for p in r.pages]
full = '\n'.join(pages); bad = 0
def ok(c, m):
    global bad; print(('PASS ' if c else 'FAIL ') + m); bad += (not c)
print('pages:', len(pages))
# the part after the overview: each day starts at its dark bar, e.g. "MONDAY TRAINING DAY"/"THURSDAY REST DAY"
starts = [(d['day'], full.find(d['day'] + ' TRAINING DAY') if not d['rest'] else full.find(d['day'] + ' REST DAY')) for d in exp]
ok(all(p >= 0 for _, p in starts) and [p for _, p in starts] == sorted(p for _, p in starts), 'all 7 day headings present, in Monday-to-Sunday order')
for i, d in enumerate(exp):
    a = starts[i][1]; b = starts[i + 1][1] if i + 1 < len(exp) else len(full); seg = full[a:b]
    if d['rest']:
        ok('REST' in seg and 'Rest day. No exercises.' in seg and not re.search(r'\d\. ', seg), f"{d['day']}: REST day marked, no exercise list")
        continue
    ok(d['title'] in seg, f"{d['day']}: heading shows {d['title']}")
    pos = -1; good = True
    for si, s in enumerate(d['sections']):
        if len(d['sections']) > 1:
            m = seg.find(f"SECTION {si + 1}: {s['name']}"); good &= m > pos; pos = max(pos, m)
        for ei, e in enumerate(s['exercises']):
            m = seg.find(f"{ei + 1}. {e}"); good &= m > pos; pos = max(pos, m)
    ok(good, f"{d['day']}: {len(d['sections'])} section(s), {sum(len(s['exercises']) for s in d['sections'])} exercises, all present in the right order")
# details are real data: a few spot checks of what must appear (sets, hold, rest, notes)
for needle in ['Set 1: 12 reps', 'Set 1: 20 s', 'default rest', '90 s rest', 'Keep legs straight', 'Slow tempo', 'Warm up shoulders']:
    ok(needle in full, f'detail present: {needle}')
# no exercise block is split across a page break: each "N. name" line must be followed on the SAME page by its "Targets" line
split = 0
for t in pages:
    lines = [l for l in t.split('\n')]
    for i, l in enumerate(lines):
        if re.match(r'^\d+\. ', l) and not any('Targets' in x for x in lines[i:i + 4]): split += 1
ok(split == 0, 'no exercise is cut off at a page end (every exercise title has its Targets line on the same page)')
# a day that runs onto another page says which day it is
ok('SATURDAY: LEG A + CORE A + PUSH B + PULL B (continued)' in full, 'a day continued on a later page is labelled (continued)')
ok('MONDAY: PUSH A (continued)' not in full, 'a day that fits on one page has no continued label')
# the library listing must be gone: a workout block appears only under the days that use it
ok(full.count('Push accessory 1') == 1 and full.count('Pull accessory 1') == 1, 'a block used once is listed once (no separate library section)')
ok(full.count('Squats') == 2 and full.count('Hanging Leg Raises') == 3, 'reused blocks are repeated in full under each day (LEG A on 2 days, CORE A on 3 days)')
print('FAILED' if bad else 'ALL PASSED'); sys.exit(1 if bad else 0)
