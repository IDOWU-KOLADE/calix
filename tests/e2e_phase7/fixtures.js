(() => {
  const w = window; w.__calls = []; w.__offline = localStorage.getItem('__off') === '1';
  const p2 = n => String(n).padStart(2, '0'); const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); };
  const ts = n => { const d = new Date(); d.setHours(10, 0, 0, 0); d.setDate(d.getDate() + n); return d.toISOString(); };
  const sets = (arr, tgt = 10, done = true) => arr.map((v, i) => ({ id: 's' + Math.random().toString(36).slice(2, 8), set_number: i + 1, target: tgt, actual: v, completed: Array.isArray(done) ? done[i] : done, edited: false, rest_seconds: 90 }));
  const ex = (name, type, arr, o = {}) => ({ id: 'e' + Math.random().toString(36).slice(2, 8), position: 0, name, measurement_type: type, status: 'completed', notes: o.notes || '', skill_name: o.skill || null, stage_name: o.stage || null, skill_ref: null, drill_ref: o.drill || null, rest_seconds: 90, session_sets: sets(arr, 10, o.done ?? true) });
  const S = (id, sys, name, status, d, sid, exs, notes = '') => ({ id, system: sys, name, status, started_at: ts(d), ended_at: ts(d), active_seconds: 1800, notes, scheduled_session_id: sid, session_exercises: exs });
  const sc = (id, sys, d, status, from, name) => ({ id, system: sys, session_date: day(d), status, rescheduled_from: from ? day(from) : null, name });
  w.__db = {
    workout_sessions: [
      S('A', 'physique', 'Push', 'completed', -9, 'sA', [ex('Push-ups', 'reps', [12, 10, 8]), ex('Plank', 'hold_time', [30])]),
      S('B', 'physique', 'Pull', 'partial', -8, 'sB', [ex('Rows', 'reps', [8, 6], { done: [true, false] })], 'Shoulder felt tight'),
      S('C', 'skill', 'Handstand day', 'completed', -7, 'sC', [ex('Wall hold', 'hold_time', [20, 25], { skill: 'Handstand', stage: 'Wall', drill: 'dr1' })]),
      S('D', 'skill', 'Handstand day', 'cancelled', -4, 'sD', [ex('Wall hold', 'hold_time', [18], { skill: 'Handstand', stage: 'Wall', drill: 'dr1' })]),
      S('F', 'physique', 'Legs', 'completed', -5, 'sR', [ex('Squats', 'reps', [15, 15])]),
      S('E', 'physique', 'Push', 'completed', -3, 'sE', [ex('Push-ups', 'reps', [null, null, null])])],
    scheduled_sessions: [sc('sA', 'physique', -9, 'completed', null, 'Push'), sc('sB', 'physique', -8, 'partial', null, 'Pull'), sc('sC', 'skill', -7, 'completed', null, 'Handstand day'),
      sc('sX', 'physique', -6, 'skipped', null, 'Legs'), sc('sR', 'physique', -5, 'completed', -6, 'Legs'), sc('sD', 'skill', -4, 'cancelled', null, 'Handstand day'), sc('sE', 'physique', -3, 'completed', null, 'Push'),
      sc('sY', 'skill', -2, 'skipped', null, 'Handstand day'), sc('sF', 'physique', 1, 'scheduled', null, 'Push')],
    personal_records: [{ id: 'r1', system: 'physique', subject_name: 'Push-ups', measurement_type: 'reps', value: 14, achieved_on: day(-3), is_manual: false, note: null, source_set_id: null }],
    milestones: [], journal_entries: [], body_measurements: [], session_corrections: [], profiles: [{ id: 'u1', unit_system: 'metric' }] };
  w.__skills = { skills: [{ id: 'k1', name: 'Handstand', archived: false, currentStageId: 'st1', stages: [{ id: 'st1', name: 'Wall', achievedOn: day(-20) }, { id: 'st2', name: 'Free', achievedOn: null }] }] };
  w.__rpc = async (fn, a) => {
    if (fn !== 'correct_session') return { data: null, error: { code: 'X', message: 'unknown ' + fn } };
    const p = a.p, s = w.__db.workout_sessions.find(x => x.id === p.session_id); let n = 0;
    if ('notes' in p && (p.notes || null) !== (s.notes || null)) { w.__db.session_corrections.push({ id: 'c' + n++ + Math.random(), session_id: s.id, exercise_name: null, set_number: null, field: 'session_notes', old_value: s.notes, new_value: p.notes, corrected_at: new Date().toISOString() }); s.notes = p.notes; }
    for (const e of p.exercises) { const ee = s.session_exercises.find(x => x.id === e.exercise_id); if ('notes' in e) { ee.notes = e.notes; n++; }
      for (const st of e.sets) { const r = ee.session_sets.find(x => x.id === st.set_id);
        if ('actual' in st) { w.__db.session_corrections.push({ id: 'c' + Math.random(), session_id: s.id, exercise_name: ee.name, set_number: r.set_number, field: 'actual', old_value: r.actual === null ? null : String(r.actual), new_value: st.actual === null ? null : String(st.actual), corrected_at: new Date().toISOString() }); r.actual = st.actual; n++; }
        if ('completed' in st) { r.completed = st.completed; n++; } r.edited = true; } }
    return { data: { changes: n, records_rewritten: 0 }, error: null };
  };
})();
