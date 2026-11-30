// Planning rules for moves, swaps, shifts and suggestions. Run: npx tsx tests/schedule_logic.test.ts   (adjust the import path if needed)
import * as S from '../lib/schedule';
let fails = 0; const ok = (n: string, c: boolean, x: any = '') => { console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); if (!c) fails++; };
// week Mon 2026-12-07 .. Sun 12-13. today = Wed 12-09
const d = (n: number) => `2026-12-${String(7 + n).padStart(2, '0')}`;
const slot = (n: number, name: string | null, o: Partial<S.Slot> = {}): S.Slot => ({ date: d(n), kind: name ? 'template' : 'rest', status: name ? 'scheduled' : null, name, ref: name ? 'ref-' + name : null, rowId: null, movedFrom: null, movable: !!name, locked: false, overridden: false, ...o });
const wk = (o: (S.Slot)[]) => o;
const TODAY = d(2);
// Mon Chest (done), Tue Pull (missed), Wed rest, Thu Legs, Fri Push, Sat rest, Sun rest
const base = () => wk([slot(0, 'Chest', { kind: 'row', status: 'completed', movable: false }), slot(1, 'Pull', { kind: 'row', status: 'skipped' }), slot(2, null), slot(3, 'Legs'), slot(4, 'Push'), slot(5, null), slot(6, null)]);
const names = (days: S.Day[]) => days.map(x => x.content?.name ?? '-').join(',');
const week = base();

let p = S.planMove(week, d(3), d(5), TODAY); ok('move Thu Legs to rest Sat', p.ok && p.kind === 'move' && p.changes.length === 2);
if (p.ok) { ok('  result: Thu rest, Sat Legs', names(S.applyPlan(week, p.changes)) === 'Chest,Pull,-,-,Push,Legs,-'); ok('  remembers it was moved from Thu', p.changes[1].content?.movedFrom === d(3)); ok('  an update-routine option exists for a move', S.canUpdateRoutine(p)); }
p = S.planMove(week, d(3), d(4), TODAY); ok('move onto an occupied day is refused (use swap or shift)', !p.ok && /already has a session/.test((p as any).reason), p);
p = S.planMove(week, d(3), d(1), TODAY); ok('cannot move onto a day that has passed', !p.ok && /passed/.test((p as any).reason), p);
p = S.planMove(week, d(0), d(5), TODAY); ok('finished session cannot be moved', !p.ok && /Finished/.test((p as any).reason), p);
p = S.planMove(week, d(1), d(2), TODAY); ok('missed Tue Pull can be moved to today (a rest day)', p.ok && S.applyPlan(week, (p as any).changes).map(x => x.content?.name ?? '-').join() === 'Chest,-,Pull,Legs,Push,-,-', p);
if (p.ok) ok('  missed session remembers Tue as its original day', p.changes.find(c => c.content)!.content!.movedFrom === d(1));
p = S.planMove(week, d(3), d(3), TODAY); ok('same day refused', !p.ok);
ok('moving a session to a day with a workout in progress is refused', !S.planMove([...week.slice(0, 5), slot(5, null, { locked: true }), week[6]], d(3), d(5), TODAY).ok);
ok('moving a session whose day has a workout in progress is refused', !S.planMove(week.map(s => s.date === d(3) ? { ...s, locked: true, movable: false } : s), d(3), d(5), TODAY).ok);

p = S.planSwap(week, d(3), d(4), TODAY); ok('swap Thu Legs with Fri Push', p.ok && names(S.applyPlan(week, (p as any).changes)) === 'Chest,Pull,-,Push,Legs,-,-', p);
if (p.ok) { ok('  both remember their original day', p.changes.find(c => c.date === d(4))!.content!.movedFrom === d(3) && p.changes.find(c => c.date === d(3))!.content!.movedFrom === d(4)); ok('  update-routine offered for a swap', S.canUpdateRoutine(p)); }
p = S.planSwap(week, d(1), d(4), TODAY); ok('swap that would put a session on a past day is refused (missed Tue with Fri)', !p.ok && /passed/.test((p as any).reason), p);
p = S.planSwap(week, d(0), d(4), TODAY); ok('cannot swap with a finished session', !p.ok);
p = S.planSwap(week, d(3), d(5), TODAY); ok('swap with a rest day is refused (that is a move)', !p.ok);
// moving a session back to its original day clears "moved"
const moved = wk([slot(0, null), slot(1, null), slot(2, null), slot(3, null), slot(4, 'Push', { kind: 'override', movedFrom: d(3) }), slot(5, null), slot(6, null)]);
p = S.planMove(moved, d(4), d(3), TODAY); ok('moving back to the original day clears the moved note', p.ok && p.changes.find(c => c.content)!.content!.movedFrom === null, p);
// double move keeps the FIRST origin
p = S.planMove(moved, d(4), d(5), TODAY); ok('moving twice keeps the original planned day', p.ok && p.changes.find(c => c.content)!.content!.movedFrom === d(3), p);

// shift (ripple)
p = S.planShift(week, d(1), d(3), TODAY); // missed Tue Pull inserted on Thu, Legs->Fri, Push->Sat (Sat is rest and absorbs)
ok('shift: Pull inserted Thu, Legs and Push pushed one day each', p.ok && names(S.applyPlan(week, (p as any).changes)) === 'Chest,-,-,Pull,Legs,Push,-', p);
if (p.ok) { ok('  no routine update offered for a shift', !S.canUpdateRoutine(p)); ok('  sessions are conserved', names(S.applyPlan(week, p.changes)).split(',').filter(x => x !== '-').sort().join() === 'Chest,Legs,Pull,Push'); ok('  Legs remembers Thu, Push remembers Fri', p.changes.find(c => c.date === d(4))!.content!.movedFrom === d(3) && p.changes.find(c => c.date === d(5))!.content!.movedFrom === d(4)); }
p = S.planShift(week, d(1), d(2), TODAY); ok('shift onto a rest day is just a move', p.ok && names(S.applyPlan(week, (p as any).changes)) === 'Chest,-,Pull,Legs,Push,-,-', p);
const full = wk([slot(0, 'A', { kind: 'row', status: 'completed', movable: false }), slot(1, 'B', { kind: 'row', status: 'skipped' }), slot(2, 'C'), slot(3, 'D'), slot(4, 'E'), slot(5, 'F'), slot(6, 'G')]);
p = S.planShift(full, d(1), d(2), TODAY); ok('shift with no free day left in the week is refused (nothing dropped)', !p.ok && /enough room/.test((p as any).reason), p);
const tight = wk([slot(0, null), slot(1, null), slot(2, 'C'), slot(3, 'D'), slot(4, null), slot(5, null), slot(6, 'G')]);
p = S.planShift(tight, d(6), d(2), TODAY); ok('shift earlier: Sun session inserted Wed, Wed/Thu pushed until Fri absorbs', p.ok && names(S.applyPlan(tight, (p as any).changes)) === '-,-,G,C,D,-,-', p);
p = S.planShift(week, d(3), d(2), TODAY); ok('shift Thu Legs earlier onto rest today = move', p.ok && names(S.applyPlan(week, (p as any).changes)) === 'Chest,Pull,Legs,-,Push,-,-', p);
const chain = wk([slot(0, null), slot(1, null), slot(2, 'A'), slot(3, 'B'), slot(4, 'C'), slot(5, null), slot(6, 'X')]);
p = S.planShift(chain, d(6), d(2), TODAY); ok('shift chain stops at the first free day', p.ok && names(S.applyPlan(chain, (p as any).changes)) === '-,-,X,A,B,C,-', p);
const blocked = wk([slot(0, null), slot(1, null), slot(2, 'A', { kind: 'row', status: 'completed', movable: false }), slot(3, 'B'), slot(4, null), slot(5, null), slot(6, 'X')]);
p = S.planShift(blocked, d(6), d(2), TODAY); ok('shift onto today when today is already finished is refused', !p.ok, p);
// planner never loses or duplicates sessions (property check across many random moves)
let violations = 0; const pool = ['A', 'B', 'C', 'D'];
for (let t = 0; t < 400; t++) {
  const w = Array.from({ length: 7 }, (_, i) => slot(i, i >= 2 && Math.random() < 0.55 ? pool[Math.floor(Math.random() * 4)] : null));
  const a = Math.floor(Math.random() * 7), b = Math.floor(Math.random() * 7);
  for (const plan of [S.planMove(w, d(a), d(b), TODAY), S.planSwap(w, d(a), d(b), TODAY), S.planShift(w, d(a), d(b), TODAY)]) if (plan.ok) {
    const af = S.applyPlan(w, plan.changes).map(x => x.content?.name).filter(Boolean).sort().join(), bf = w.map(x => x.name).filter(Boolean).sort().join();
    if (af !== bf || S.applyPlan(w, plan.changes).some(x => x.date < TODAY && x.content && !(x.slot.kind === 'row'))) violations++;
  }
}
ok('400 random weeks: no plan ever loses, duplicates or places a session in the past', violations === 0, violations);

// suggestions
ok('missed Tue: suggest today (a free day)', S.suggestDay(week, d(1), TODAY) === d(2));
ok('no free day left: no suggestion (stays Skipped)', S.suggestDay(full, d(1), TODAY) === null);
ok('suggestion skips a day with a workout in progress', S.suggestDay(wk([...week.slice(0, 2), slot(2, null, { locked: true }), week[3], week[4], week[5], week[6]]), d(1), TODAY) === d(5));
ok('weekStartOf / weekdayOf', S.weekStartOf('2026-12-13') === '2026-12-07' && S.weekdayOf('2026-12-07') === 0 && S.weekdayOf('2026-12-13') === 6);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
