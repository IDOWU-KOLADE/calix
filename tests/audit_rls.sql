-- Security audit (read-only). Run after all migrations on the real project or a test database. EVERY query should return zero rows.
select 'table without ROW LEVEL SECURITY or FORCE' as problem, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not (c.relrowsecurity and c.relforcerowsecurity);
select 'anon has privileges on table' as problem, table_name from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon';
select 'function executable by anon/public' as problem, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'));
select 'authenticated can run a server-only function' as problem, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('push_due','push_slot','push_minutes','push_drop_subscriptions') and has_function_privilege('authenticated', p.oid, 'execute');
select 'SECURITY DEFINER function outside the approved list' as problem, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
 and p.proname not in ('handle_new_user','push_due','push_slot','push_drop_subscriptions','delete_my_account');
select 'table without any policy' as problem, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname);
