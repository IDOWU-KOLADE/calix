import type { SupabaseClient } from '@supabase/supabase-js';
// Profile picture helpers. The picture lives in the PRIVATE Storage bucket "avatars" at "<user id>/<timestamp>.jpg";
// profiles.avatar_path says which file is current. A copy is cached on this device so Home shows it instantly and offline.
export const AVATAR_BUCKET = 'avatars';
export type AvatarCache = { path: string; dataUrl: string };
const key = (uid: string) => `calix:avatar:${uid}`;
export const readAvatar = (uid: string): AvatarCache | null => { try { const c = JSON.parse(localStorage.getItem(key(uid)) || 'null'); return c && c.path && c.dataUrl ? c : null; } catch { return null; } };
export const writeAvatar = (uid: string, c: AvatarCache) => { try { localStorage.setItem(key(uid), JSON.stringify(c)); } catch { /* storage full: the cloud copy still works */ } };
export const clearAvatar = (uid: string) => { try { localStorage.removeItem(key(uid)); } catch {} };

export const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

// undefined = could not read (for example the migration has not been run yet): the rest of the app must keep working.
export async function fetchAvatarPath(db: SupabaseClient, uid: string): Promise<string | null | undefined> {
  const { data, error } = await db.from('profiles').select('avatar_path').eq('id', uid).maybeSingle();
  if (error) return undefined; return (data as any)?.avatar_path ?? null;
}
export async function uploadAvatar(db: SupabaseClient, uid: string, blob: Blob): Promise<string> {
  const path = `${uid}/${Date.now()}.jpg`;
  const { error } = await db.storage.from(AVATAR_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
  if (error) throw error; return path;
}
export async function downloadAvatar(db: SupabaseClient, path: string): Promise<string> {
  const { data, error } = await db.storage.from(AVATAR_BUCKET).download(path);
  if (error) throw error; return blobToDataUrl(data);
}
export async function deleteAvatarObject(db: SupabaseClient, path: string) {
  const { error } = await db.storage.from(AVATAR_BUCKET).remove([path]); if (error) throw error;
}
export async function setAvatarPath(db: SupabaseClient, uid: string, path: string | null) {
  const { error } = await db.from('profiles').update({ avatar_path: path }).eq('id', uid); if (error) throw error;
}
export function friendlyStorageError(e: any): string {
  const m = String(e?.message || e || '');
  if ((typeof navigator !== 'undefined' && !navigator.onLine) || /failed to fetch|networkerror|network request|load failed/i.test(m)) return 'You seem to be offline. Check your connection and try again.';
  if (/bucket not found|avatar_path|schema cache/i.test(m)) return 'Profile pictures aren’t set up on the server yet. Run the 005_avatars.sql migration in Supabase.';
  if (/row-level security|policy|unauthorized|not allowed/i.test(m)) return 'You don’t have permission to change this picture. Try logging out and back in.';
  if (/mime|invalid.*type|not supported/i.test(m)) return 'That image type isn’t allowed. Use a JPG, PNG or WebP photo.';
  if (/too large|exceeds|size/i.test(m)) return 'That image is too large.';
  return 'Couldn’t save the picture: ' + m;
}
// Which part of the photo is inside the circle. Image centre sits at (view/2 + pos) in view pixels at the given scale.
export function sourceRect(nw: number, nh: number, view: number, scale: number, pos: { x: number; y: number }) {
  return { sx: nw / 2 - (view / 2 + pos.x) / scale, sy: nh / 2 - (view / 2 + pos.y) / scale, size: view / scale };
}
// Keep the photo covering the whole circle: it can be moved, but never dragged so far that an empty edge shows.
export function clampPos(nw: number, nh: number, view: number, scale: number, pos: { x: number; y: number }) {
  const mx = Math.max(0, (nw * scale - view) / 2), my = Math.max(0, (nh * scale - view) / 2);
  return { x: Math.min(mx, Math.max(-mx, pos.x)), y: Math.min(my, Math.max(-my, pos.y)) };
}
