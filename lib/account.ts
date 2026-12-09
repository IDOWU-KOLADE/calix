// Account deletion. Order matters: (1) remove the profile-picture FILES (Storage keeps files even when database rows go), (2) the server function deletes the
// auth user, which cascades to every table (including session_corrections), (3) clear everything CALIX stored on this device, (4) sign out locally.
import type { SupabaseClient } from '@supabase/supabase-js';
import { friendlyStorageError } from './avatar';

export const DELETE_WORD = 'DELETE';
export function clearAllDeviceData() {              // every CALIX key (Appendix A + Phase 7/8 keys); theme goes too: a deleted account leaves nothing behind
  try { const del: string[] = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('calix:')) del.push(k); } del.forEach(k => localStorage.removeItem(k)); } catch {}
  try { sessionStorage.clear(); } catch {}
}
async function dropPush() { try { const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager.getSubscription(); await sub?.unsubscribe(); } catch {} }
export async function deleteAccount(db: SupabaseClient, uid: string, typed: string): Promise<void> {
  if (typed !== DELETE_WORD) throw new Error(`Type ${DELETE_WORD} to confirm.`);
  // 1. avatar files (list the user's own folder, then remove)
  const list = await db.storage.from('avatars').list(uid, { limit: 100 });
  if (list.error) throw new Error(friendlyStorageError(list.error));
  const paths = (list.data ?? []).filter((f: { name: string }) => f.name).map((f: { name: string }) => `${uid}/${f.name}`);
  if (paths.length) { const rm = await db.storage.from('avatars').remove(paths); if (rm.error) throw new Error(friendlyStorageError(rm.error)); }
  await dropPush();
  // 2. the account itself (server side, own account only)
  const r = await db.rpc('delete_my_account', { p_confirm: DELETE_WORD });
  if (r.error) throw new Error(r.error.message?.includes('Could not find') ? 'Account deletion is not set up yet (run migration 009).' : r.error.message || 'Could not delete the account.');
  // 3 + 4. this device
  clearAllDeviceData();
  await db.auth.signOut({ scope: 'local' });
}
