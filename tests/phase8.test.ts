// Phase 8 unit tests (no browser, no database). Run: npx tsx tests/phase8.test.ts
import { makeZip, crc32, utf8 } from '../lib/zip';
import { toCsv, trainingLog } from '../lib/exportData';
import { cleanNotif, DEFAULT_NOTIF } from '../lib/push';
import { cleanPrefs, DEFAULT_PREFS, effectiveGain, soundOn } from '../lib/alerts';
import { Pdf, clean, width } from '../lib/pdf';
import { physiquePdf } from '../lib/routinePdf';
import { writeFileSync } from 'fs';
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

ok(crc32(utf8('123456789')) === 0xCBF43926, 'CRC32 matches the standard check value');
writeFileSync('/tmp/phase8.zip', makeZip([{ name: 'a.txt', data: utf8('hello') }, { name: 'csv/é ü.csv', data: utf8('x,y\r\n1,2\r\n') }]));
ok(toCsv([{ a: 'x,y', b: 'say "hi"', c: null, d: { k: 1 } }]).includes('"x,y","say ""hi""",,"{""k"":1}"'), 'CSV escapes commas, quotes, nulls and JSON');
ok(toCsv([]).startsWith('\uFEFF'), 'CSV starts with a BOM so Excel reads UTF-8');
const log = trainingLog({ workout_sessions: [{ id: 's', started_at: '2026-12-01T10:00:00Z', system: 'physique', name: 'Push', status: 'completed', active_seconds: 100 }],
  session_exercises: [{ id: 'e', session_id: 's', name: 'Push-ups', measurement_type: 'reps', status: 'completed' }], session_sets: [{ session_exercise_id: 'e', set_number: 1, target: 10, actual: null, completed: true, edited: false }, { session_exercise_id: 'orphan', set_number: 1 }] });
ok(log.length === 1 && log[0].actual === null && log[0].exercise === 'Push-ups', 'training log: one row per set, quick-mode actual stays empty, orphans skipped');

const n = cleanNotif({ enabled: true, daily: { on: false, time: '25:99' }, max_per_day: 99, sound: 'x' });
ok(n.enabled && !n.daily.on && n.daily.time === '08:00' && n.max_per_day === 6 && n.sound === true, 'notification settings: bad time, huge limit and junk are repaired');
ok(JSON.stringify(cleanNotif(null)) === JSON.stringify(DEFAULT_NOTIF) && DEFAULT_NOTIF.enabled === false, 'new users: reminders off by default');

const p = cleanPrefs({ doneSound: false, done: 40 });
ok(effectiveGain(p, 'done') === 0 && !soundOn(p, 'done') && effectiveGain(p, 'rest') === 1, 'completion sound switches off alone; rest unaffected');
ok(effectiveGain({ ...DEFAULT_PREFS, done: 50 }, 'done') < 1 && effectiveGain({ ...DEFAULT_PREFS, sound: false }, 'done') === 0, 'completion volume scales; global mute silences it');
ok(cleanPrefs({ sound: false, vibrate: true, master: 80 }).restSound === true, 'old saved audio settings gain the new switches (on)');

ok(clean('Café “x” – y → z') === 'Café "x" - y -> z' && clean('日本') === '??', 'PDF text: smart quotes mapped, unsupported characters become ?');
ok(Math.abs(width('Hello', 10) - 22.78) < 0.01, 'PDF text width uses real Helvetica metrics');
const bytes = physiquePdf(null, [], 'all'); const head = new TextDecoder('latin1').decode(bytes.slice(0, 8));
ok(head.startsWith('%PDF-1.4') && bytes.length > 500, 'PDF is produced even with no data (empty routine)');
const d = new Pdf('t', 'f'); for (let i = 0; i < 120; i++) d.para('line ' + i); ok(d.build().length > 1000 && d.pages.length >= 3, 'long content flows onto several pages');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
