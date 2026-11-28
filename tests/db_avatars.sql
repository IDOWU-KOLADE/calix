-- Profile picture security tests (run after db_stub.sql, db_storage_stub.sql and migrations 001, 003, 004, 005).
\set ON_ERROR_STOP off
insert into auth.users(id,email) values ('aaaaaaaa-0000-0000-0000-00000000000a','a@x'),('bbbbbbbb-0000-0000-0000-00000000000b','b@x');
insert into storage.buckets(id,name,public) values ('docs','docs',false);
\echo '--- as user A'
set role authenticated; select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}',false) \gset
insert into storage.objects(bucket_id,name) values ('avatars','aaaaaaaa-0000-0000-0000-00000000000a/1.jpg');
select 'A uploads into own folder: '||count(*) from storage.objects;
\echo 'EXPECT DENIED (other user folder):'
insert into storage.objects(bucket_id,name) values ('avatars','bbbbbbbb-0000-0000-0000-00000000000b/1.jpg');
\echo 'EXPECT DENIED (no folder):'
insert into storage.objects(bucket_id,name) values ('avatars','loose.jpg');
\echo 'EXPECT DENIED (other bucket):'
insert into storage.objects(bucket_id,name) values ('docs','aaaaaaaa-0000-0000-0000-00000000000a/1.jpg');
\echo 'EXPECT DENIED (path trick):'
insert into storage.objects(bucket_id,name) values ('avatars','x/../bbbbbbbb-0000-0000-0000-00000000000b/1.jpg');
update public.profiles set avatar_path='aaaaaaaa-0000-0000-0000-00000000000a/1.jpg' where id='aaaaaaaa-0000-0000-0000-00000000000a';
select 'A sets avatar_path to own file: '||avatar_path from public.profiles;
\echo 'EXPECT CHECK VIOLATION (points at B folder):'
update public.profiles set avatar_path='bbbbbbbb-0000-0000-0000-00000000000b/1.jpg' where id='aaaaaaaa-0000-0000-0000-00000000000a';
\echo '--- as user B (A has a picture)'
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}',false) \gset
select 'B sees A files (expect 0): '||count(*) from storage.objects;
update storage.objects set name='bbbbbbbb-0000-0000-0000-00000000000b/stolen.jpg'; select 'B updated rows (expect 0)' ;
delete from storage.objects; 
update public.profiles set avatar_path=null; select 'B profile rows visible (expect 1 = only own): '||count(*) from public.profiles;
reset role;
select 'A file still there after B delete attempt (expect 1): '||count(*) from storage.objects where name like 'aaaaaaaa%';
select 'A avatar_path unchanged by B (expect set): '||coalesce(avatar_path,'NULL') from public.profiles where id='aaaaaaaa-0000-0000-0000-00000000000a';
\echo '--- signed out'
set role anon; \echo 'EXPECT DENIED:'
select count(*) from storage.objects;
select count(*) from public.profiles;
reset role;
\echo '--- A removes own picture'
set role authenticated; select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}',false) \gset
update public.profiles set avatar_path=null where id='aaaaaaaa-0000-0000-0000-00000000000a';
delete from storage.objects where name like 'aaaaaaaa%'; select 'A objects after delete (expect 0): '||count(*) from storage.objects;
