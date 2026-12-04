// In-memory fake of the Supabase client: enough of the query builder for Phase 7 screens. Fixtures live on window.__db.
const w: any = window;
const net = () => { if (w.__offline) { const e: any = new Error('Failed to fetch'); throw e; } };
function builder(table: string) {
  const st: any = { f: [], op: 'select', order: null, limit: 1e9, row: null };
  const b: any = {
    select() { return b; }, eq(c: string, v: any) { st.f.push(['eq', c, v]); return b; }, gte(c: string, v: any) { st.f.push(['gte', c, v]); return b; },
    order(c: string, o: any) { st.order = [c, o?.ascending !== false]; return b; }, limit(n: number) { st.limit = n; return b; },
    insert(r: any) { st.op = 'insert'; st.row = r; return b; }, update(r: any) { st.op = 'update'; st.row = r; return b; }, delete() { st.op = 'delete'; return b; },
    maybeSingle() { st.single = true; return b; },
    then(res: any, rej: any) { return Promise.resolve().then(run).then(res, rej); } };
  async function run() {
    net(); const db = w.__db; const rows: any[] = db[table] ?? (db[table] = []);
    const ok = (r: any) => st.f.every(([k, c, v]: any) => (k === 'eq' ? r[c] === v : r[c] >= v));
    w.__calls.push({ table, op: st.op, row: st.row, f: st.f });
    if (st.op === 'insert') { rows.push({ id: 'n' + rows.length + Math.random().toString(36).slice(2, 6), created_at: new Date().toISOString(), ...st.row }); return { data: null, error: null }; }
    if (st.op === 'update') { rows.filter(ok).forEach(r => Object.assign(r, st.row)); return { data: null, error: null }; }
    if (st.op === 'delete') { db[table] = rows.filter(r => !ok(r)); return { data: null, error: null }; }
    let out = rows.filter(ok); if (st.order) { const [c, asc] = st.order; out = [...out].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1)); }
    out = out.slice(0, st.limit); return st.single ? { data: out[0] ?? null, error: null } : { data: JSON.parse(JSON.stringify(out)), error: null };
  }
  return b;
}
export const supabase: any = { from: builder, rpc: async (fn: string, args: any) => { net(); w.__calls.push({ rpc: fn, args }); return w.__rpc(fn, args); } };
