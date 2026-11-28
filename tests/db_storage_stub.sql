-- Minimal stand-in for Supabase Storage's database side, so the avatar policies can be tested in plain Postgres.
-- Mirrors Supabase: storage.objects has Row Level Security on, storage.foldername(name) returns the folders of a path, and
-- the signed-in role may use the table (the policies decide which rows).
create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language plpgsql as $$ declare p text[]; begin p := string_to_array(name, '/'); return p[1:array_length(p,1)-1]; end $$;
grant usage on schema storage to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated;
