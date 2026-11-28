-- CALIX: profile pictures. Run ONCE in the Supabase SQL Editor, after 001 to 004.
-- Creates a PRIVATE storage bucket ("avatars") and policies so each user can only read, write and delete files inside their OWN folder
-- (the first folder of every file path is the user's id). The app stores one cropped 512x512 JPEG per user.

-- 1. The profile remembers which file is the current picture. The check stops a user pointing it at anyone else's folder.
alter table public.profiles add column avatar_path text;
alter table public.profiles add constraint profiles_avatar_path_own_folder
  check (avatar_path is null or avatar_path like id::text || '/%');

-- 2. Private bucket. Only small images are accepted (the app uploads ~50 KB; 1 MB is a generous ceiling).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 3. Storage Row Level Security: only the signed-in owner, only inside "<their user id>/".
drop policy if exists "avatars select own" on storage.objects;
drop policy if exists "avatars insert own" on storage.objects;
drop policy if exists "avatars update own" on storage.objects;
drop policy if exists "avatars delete own" on storage.objects;
create policy "avatars select own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

notify pgrst, 'reload schema';
