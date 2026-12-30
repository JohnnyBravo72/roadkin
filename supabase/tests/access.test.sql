-- What each role can reach at all, for every table and function at once (the security review of
-- 30 Dec 2026). New tables and functions in public start open to everybody, visitors included,
-- until their migration takes that away: a forgotten one fails here. What a rider sees within a
-- table is tested with each feature. Runs in CI on every push. One transaction, rolled back.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

create function pg_temp.tables(schema_name text) returns setof regclass language sql stable as $$
  select c.oid::regclass from pg_class c
  where c.relnamespace = schema_name::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
$$;

select is_empty(
  $$ select c.oid::regclass from pg_class c
     where c.relnamespace::regnamespace::text in ('public', 'private') and c.relkind in ('r', 'p')
       and not c.relrowsecurity $$,
  'Every table has Row Level Security on');

-- ---------- visitors ----------
select results_eq(
  $$ select distinct p.proname::text from pg_proc p
     where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
     order by 1 collate "C" $$,
  $$ select unnest(array['contact_notice', 'lat', 'lng', 'opt_out_as_contact', 'public_ride_out',
       'route_line', 'route_sketch', 'take_back_opt_out', 'top_quests', 'top_routes']) $$,
  'A visitor calls these functions and no other');
select results_eq(
  $$ select t::text from pg_temp.tables('public') t
     where has_any_column_privilege('anon', t, 'select') order by 1 collate "C" $$,
  $$ select unnest(array['badges', 'official_challenges', 'partner_categories', 'partner_locations',
       'partners', 'quest_checkpoints', 'quest_themes', 'quests', 'routes']) $$,
  'A visitor reads these tables and no other');
select is_empty(
  $$ select t from pg_temp.tables('public') t
     where has_any_column_privilege('anon', t, 'insert') or has_any_column_privilege('anon', t, 'update')
       or has_table_privilege('anon', t, 'delete') or has_table_privilege('anon', t, 'truncate') $$,
  'A visitor writes nothing');

-- ---------- riders ----------
select is_empty(
  $$ select t from pg_temp.tables('private') t cross join unnest(array['anon', 'authenticated']) r
     where has_any_column_privilege(r, t, 'select') or has_any_column_privilege(r, t, 'insert')
       or has_any_column_privilege(r, t, 'update') or has_table_privilege(r, t, 'delete') $$,
  'The private tables are open to neither visitors nor riders');
select results_eq(
  $$ select t::text from pg_temp.tables('public') t
     where has_any_column_privilege('authenticated', t, 'insert')
       or has_any_column_privilege('authenticated', t, 'update')
       or has_table_privilege('authenticated', t, 'delete') order by 1 collate "C" $$,
  $$ select unnest(array['badges', 'bike_photos', 'bike_service_items', 'bikes', 'notification_prefs',
       'odometer_readings', 'official_challenges', 'partner_categories', 'partner_locations', 'partners',
       'profiles', 'quest_checkpoints', 'quest_themes', 'quests', 'routes', 'saved_routes']) $$,
  'Signed-in riders write these tables (within their rules) and no other');
select results_eq(
  $$ select p.proname::text from pg_proc p
     where p.pronamespace = 'public'::regnamespace and not has_function_privilege('authenticated', p.oid, 'execute')
     order by 1 collate "C" $$,
  $$ select unnest(array['chat_photo_files_in_use', 'chat_photo_files_to_delete',
       'checkin_photo_files_in_use', 'checkin_photo_files_to_delete', 'push_chat_job', 'push_job',
       'push_reached', 'push_result', 'push_summary_job', 'rider_storage_objects']) $$,
  'These functions are for the Edge Functions only');
select is_empty(
  $$ select x.t || '.' || x.c
     from (values ('public.reports', 'reporter_id'), ('public.checkins', 'reviewed_by'),
                  ('public.points_ledger', 'created_by'), ('public.kin_invites', 'code_hash'),
                  ('public.profiles', 'last_location'), ('public.profiles', 'findable_by'),
                  ('public.profiles', 'age_confirmed_at')) x (t, c)
     where has_column_privilege('authenticated', x.t, x.c, 'select') $$,
  'Who reported, who reviewed and the rider''s own settings can''t be read from a table');
select is_empty(
  $$ select p.oid::regprocedure from pg_proc p
     where p.pronamespace::regnamespace::text in ('public', 'private') and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) s where s like 'search_path=%') $$,
  'Every function that runs with its owner''s rights fixes its search path');

select * from finish();
rollback;
