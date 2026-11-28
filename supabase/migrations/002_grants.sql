-- Fixes "permission denied for table ..." on projects where new tables are not auto-exposed to the Data API.
-- Safe to run more than once. Row Level Security still decides which rows each user can touch.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.save_weekly_routine(jsonb) to authenticated;
revoke all on all tables in schema public from anon;
revoke execute on function public.save_weekly_routine(jsonb) from anon, public;
