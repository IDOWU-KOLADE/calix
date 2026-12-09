// deleteAccount order: files first, then the server function, then the device is cleared. Run: npx tsx tests/account.test.ts
import { deleteAccount } from '../lib/account';
const store: Record<string, string> = { 'calix:theme': 'dark', 'calix:cache:u1': '{}', 'sb-x-auth-token': 't', other: '1' };
(globalThis as any).localStorage = { get length() { return Object.keys(store).length; }, key: (i: number) => Object.keys(store)[i], removeItem: (k: string) => { delete store[k]; }, getItem: (k: string) => store[k] ?? null, setItem() {} };
(globalThis as any).sessionStorage = { clear() {} };
const log: string[] = [];
const db: any = { storage: { from: () => ({ list: async () => ({ data: [{ name: 'a.jpg' }], error: null }), remove: async (p: string[]) => { log.push('remove ' + p.join()); return { error: null }; } }) },
  rpc: async (n: string, a: any) => { log.push(`rpc ${n} ${a.p_confirm}`); return { error: null }; }, auth: { signOut: async (o: any) => { log.push('signOut ' + o.scope); } } };
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
(async () => {
  let threw = false; try { await deleteAccount(db, 'u1', 'delete'); } catch { threw = true; } ok(threw && log.length === 0, 'wrong confirmation word: nothing happens');
  await deleteAccount(db, 'u1', 'DELETE');
  ok(log.join('|') === 'remove u1/a.jpg|rpc delete_my_account DELETE|signOut local', 'order: avatar files, then account, then local sign-out');
  ok(!('calix:theme' in store) && !('calix:cache:u1' in store) && 'other' in store, 'all calix: keys cleared from the device, other keys untouched');
  log.length = 0; db.rpc = async () => ({ error: { message: 'boom' } }); store['calix:x'] = '1';
  let msg = ''; try { await deleteAccount(db, 'u1', 'DELETE'); } catch (e: any) { msg = e.message; }
  ok(msg === 'boom' && 'calix:x' in store && !log.includes('signOut local'), 'server failure: error shown, device data and session kept');
  console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
})();
