// TEST DOUBLE for Supabase Storage + a proxy to PostgREST. NOT part of the app and not a substitute for the real Storage service.
// It speaks the same HTTP endpoints supabase-js uses (upload, download, remove) and applies the REAL storage.objects Row Level Security
// policies from migration 005 (it runs every query as the signed-in database role). File bytes are kept in memory.
// Usage: node tests/storage_double.js   (listens on :3200, expects PostgREST on :3300 and Postgres "calixtest"; the double's own connection role needs: grant usage on schema storage, select on storage.buckets)
const http = require('http'), crypto = require('crypto'), { Pool } = require('pg');
const SECRET = 'calix-local-test-secret-0123456789abcdef';
const pool = new Pool({ host: 'localhost', user: 'authenticator', database: 'calixtest', max: 4 });
const store = new Map();                                   // "bucket/name" -> { buf, type }
let forceFail = 0;                                         // test hook: next N storage calls answer 500
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const send = (res, code, body, extra = {}) => { res.writeHead(code, { ...CORS, 'content-type': 'application/json', ...extra }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const err = (res, code, error, message) => send(res, code, { statusCode: String(code), error, message });
function claims(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, ''); const [h, p, s] = t.split('.'); if (!s) return null;
  const ok = crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url') === s; if (!ok) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString()); return c.exp * 1000 > Date.now() ? c : null;
}
async function asUser(c, fn) {                             // run SQL as the signed-in user, so Row Level Security really applies
  const k = await pool.connect();
  try { await k.query('begin'); await k.query('set local role authenticated'); await k.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(c)]); const r = await fn(k); await k.query('commit'); return r; }
  catch (e) { await k.query('rollback').catch(() => {}); throw e; } finally { k.release(); }
}
const body = req => new Promise(r => { const a = []; req.on('data', d => a.push(d)); req.on('end', () => r(Buffer.concat(a))); });
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const path = url.pathname;
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (path === '/__test/objects') return send(res, 200, [...store].map(([k, v]) => ({ key: k, bytes: v.buf.length })));
  if (path === '/__test/reset') { store.clear(); forceFail = 0; return send(res, 200, { ok: true }); }
  if (path === '/__test/fail') { forceFail = Number(url.searchParams.get('n') || 1); return send(res, 200, { forceFail }); }
  if (path.startsWith('/rest/v1')) {                       // PostgREST passthrough
    const b = await body(req);
    const p = http.request({ host: 'localhost', port: 3300, path: req.url.replace(/^\/rest\/v1/, ''), method: req.method, headers: { ...req.headers, host: 'localhost:3300' } }, r => { res.writeHead(r.statusCode, { ...r.headers, ...CORS }); r.pipe(res); });
    return p.end(b);
  }
  const m = path.match(/^\/storage\/v1\/object\/(?:authenticated\/)?([^/]+)(?:\/(.+))?$/);
  if (!m) return err(res, 404, 'not_found', 'No such route');
  if (forceFail > 0) { forceFail--; return err(res, 500, 'Internal', 'Simulated storage outage'); }
  const c = claims(req); if (!c) return err(res, 401, 'Unauthorized', 'Invalid JWT');
  const bucket = decodeURIComponent(m[1]), name = m[2] ? decodeURIComponent(m[2]) : '';
  try {
    if (req.method === 'POST') {
      const raw = await body(req); const fd = await new Request('http://x', { method: 'POST', headers: { 'content-type': req.headers['content-type'] }, body: raw }).formData();
      let file = null; for (const [, v] of fd.entries()) if (typeof v !== 'string') file = v;
      const buf = Buffer.from(await file.arrayBuffer()); const type = file.type;
      const b = (await pool.query('select file_size_limit, allowed_mime_types from storage.buckets where id=$1', [bucket])).rows[0];
      if (b?.file_size_limit && buf.length > b.file_size_limit) return err(res, 413, 'Payload too large', 'The object exceeded the maximum allowed size');
      if (b?.allowed_mime_types && !b.allowed_mime_types.includes(type)) return err(res, 415, 'invalid_mime_type', 'mime type ' + type + ' is not supported');
      await asUser(c, k => k.query('insert into storage.objects(bucket_id,name,owner) values ($1,$2,$3)', [bucket, name, c.sub]));
      store.set(bucket + '/' + name, { buf, type }); return send(res, 200, { Key: bucket + '/' + name, Id: crypto.randomUUID() });
    }
    if (req.method === 'GET') {
      const r = await asUser(c, k => k.query('select name from storage.objects where bucket_id=$1 and name=$2', [bucket, name]));
      const f = r.rows.length ? store.get(bucket + '/' + name) : null; if (!f) return err(res, 400, 'not_found', 'Object not found');
      res.writeHead(200, { ...CORS, 'content-type': f.type, 'content-length': f.buf.length }); return res.end(f.buf);
    }
    if (req.method === 'DELETE') {
      const prefixes = JSON.parse((await body(req)).toString()).prefixes;
      const r = await asUser(c, k => k.query('delete from storage.objects where bucket_id=$1 and name = any($2) returning name', [bucket, prefixes]));
      r.rows.forEach(x => store.delete(bucket + '/' + x.name)); return send(res, 200, r.rows.map(x => ({ name: x.name, bucket_id: bucket })));
    }
  } catch (e) {
    console.error('double error', req.method, path, e.code, e.message);
    if (e.code === '42501') return err(res, 403, 'Unauthorized', 'new row violates row-level security policy');
    return err(res, 500, 'Internal', String(e.message));
  }
  err(res, 405, 'method', 'Unsupported');
}).listen(3200, () => console.log('storage double + proxy on :3200'));
