-- Staff, the second factor and the audit log (M7 task 1, RK-190, D24; supabase/migrations/*_staff.sql):
-- a rider, a moderator and an admin, each with and without MFA. Runs in CI on every push (npm run
-- test:db locally, which needs Docker). One transaction, rolled back. The staff here are made up.
--
-- Riders (21xx, which no other test file uses): R Roberts rides; M Maija moderates; A Artis is admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(45);

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('private.staff'::regclass, 'private.testers'::regclass,
                 'public.admin_audit_log'::regclass)),
  'Row Level Security is on'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['private.staff', 'private.testers']) t
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, t, p)
  ),
  'Nobody reads or writes who is staff or a tester, not even the Edge Functions'
);
select is(
  (select string_agg(r || ' ' || p, ', ')
   from unnest(array['anon', 'authenticated', 'service_role']) r
   cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
   where has_table_privilege(r, 'public.admin_audit_log', p)),
  'authenticated select', 'The log can only be read, and the rule below decides by whom'
);
select is_empty(
  $$ select p.oid::regprocedure from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
       and p.prosrc ~* '(insert into|update|delete from)\s+private\.(staff|testers)' $$,
  'No function grants a role or adds a tester'
);
select is_empty('select 1 from private.staff', 'No migration made anyone staff');
select is_empty('select 1 from private.testers', '...or a tester');
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'private.audit()'::regprocedure,
      'private.keep_audit_log()'::regprocedure,
      'private.is_tester(uuid)'::regprocedure,
      'private.has_second_factor()'::regprocedure,
      'private.delete_old_audit_log()'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  'Riders can''t call the inner functions, nor ask who is a tester'
);
select ok(
  not has_function_privilege('anon', 'public.my_staff_role()', 'execute'),
  'Visitors can''t ask for a role'
);
select results_eq(
  $$ select schedule, command, active from cron.job where jobname = 'delete-old-audit-log' $$,
  $$ values ('57 3 * * *'::text, 'select private.delete_old_audit_log()'::text, true) $$,
  'One job, every night, clears old entries'
);

-- ---------- people ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000002101', 'sr@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000002102', 'sm@example.test', '{"full_name": "Maija"}'),
  ('00000000-0000-4000-8000-000000002103', 'sa@example.test', '{"full_name": "Artis"}');
-- As on the dashboard.
insert into private.staff (user_id, role) values
  ('00000000-0000-4000-8000-000000002102', 'moderator'),
  ('00000000-0000-4000-8000-000000002103', 'admin');

create function pg_temp.act_as(suffix text, level text default null) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else jsonb_strip_nulls(jsonb_build_object(
        'sub', '00000000-0000-4000-8000-00000000' || suffix,
        'role', 'authenticated', 'aal', level,
        -- When the code was typed, as a real token says (D80: it counts for 12 hours).
        'amr', case when level = 'aal2' then jsonb_build_array(jsonb_build_object(
          'method', 'totp', 'timestamp', floor(extract(epoch from now()))::bigint)) end))::text end, true);
$$;
-- 'role admin? moderator?' as the rules see the caller.
create function pg_temp.standing() returns text language sql as $$
  select coalesce(public.my_staff_role(), '-') || ' ' || private.is_admin() || ' ' || private.is_moderator();
$$;

set local role authenticated;
select pg_temp.act_as('2101', 'aal1');
select is(pg_temp.standing(), '- false false', 'A rider is nobody');
select pg_temp.act_as('2101', 'aal2');
select is(pg_temp.standing(), '- false false', '...also with a second factor');
select pg_temp.act_as('2102', 'aal1');
select is(pg_temp.standing(), 'moderator false false', 'A moderator without the code can do nothing');
select pg_temp.act_as('2102', 'aal2');
select is(pg_temp.standing(), 'moderator false true', '...with it moderates, and is no admin');
select pg_temp.act_as('2103', 'aal1');
select is(pg_temp.standing(), 'admin false false', 'An admin without the code can do nothing');
select pg_temp.act_as('2103');
select is(pg_temp.standing(), 'admin false false', '...nor with a session that doesn''t say');
select pg_temp.act_as('2103', 'aal2');
select is(pg_temp.standing(), 'admin true true', '...with it may do both');

-- ---------- nobody makes themself staff ----------
select pg_temp.act_as('2101', 'aal2');
select throws_ok(
  $$ insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000002101', 'admin') $$,
  '42501', null, 'A rider can''t make themself staff'
);
select pg_temp.act_as('2103', 'aal2');
select throws_ok(
  $$ insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000002101', 'moderator') $$,
  '42501', null, '...and neither can an admin make anyone'
);
select throws_ok(
  $$ update private.staff set role = 'admin' $$, '42501', null, '...or change a role'
);
select throws_ok('select 1 from private.staff', '42501', null, '...or list who is staff');
reset role;

-- ---------- the log: who reads it ----------
set local role authenticated;
select pg_temp.act_as('2101', 'aal2');
select is_empty('select 1 from public.admin_audit_log', 'A rider reads nothing of the log');
select pg_temp.act_as('2102', 'aal2');
select is_empty('select 1 from public.admin_audit_log', 'Nor does a moderator');
select pg_temp.act_as('2103', 'aal1');
select is_empty('select 1 from public.admin_audit_log', 'Nor an admin without the code');
select pg_temp.act_as('2103', 'aal2');
select is((select count(*)::int from public.admin_audit_log), 2, 'An admin with it does');
select throws_ok(
  $$ insert into public.admin_audit_log (action, table_name, row_id) values ('insert', 'x', 'y') $$,
  '42501', null, 'An admin can''t add to it'
);
select throws_ok('delete from public.admin_audit_log', '42501', null, '...or delete from it');
reset role;
select pg_temp.act_as(null);

-- ---------- the log: what is in it ----------
select results_eq(
  $$ select action, table_name, row_id, actor_id, before, after ->> 'role'
     from public.admin_audit_log order by id $$,
  $$ values
     ('insert'::text, 'staff'::text, '00000000-0000-4000-8000-000000002102'::text, null::uuid, null::jsonb, 'moderator'::text),
     ('insert', 'staff', '00000000-0000-4000-8000-000000002103', null, null, 'admin') $$,
  'Granting a role on the dashboard is logged'
);

-- A table as later tasks make them: admins write it, and it logs.
create table public.staff_test_items (id integer primary key, title text, note text);
alter table public.staff_test_items enable row level security;
grant select, insert, update, delete on public.staff_test_items to authenticated;
create policy "Admins write" on public.staff_test_items for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create trigger staff_test_items_audit after insert or update or delete on public.staff_test_items
  for each row execute function private.audit('id');

set local role authenticated;
select pg_temp.act_as('2101', 'aal2');
select throws_ok($$ insert into public.staff_test_items values (1, 'A', null) $$, '42501', null,
  'A rider can''t write an admin-managed table');
select pg_temp.act_as('2102', 'aal2');
select throws_ok($$ insert into public.staff_test_items values (1, 'A', null) $$, '42501', null,
  'Nor can a moderator');
select pg_temp.act_as('2103', 'aal1');
select throws_ok($$ insert into public.staff_test_items values (1, 'A', null) $$, '42501', null,
  'Nor an admin without the code');
select pg_temp.act_as('2103', 'aal2');
select lives_ok($$ insert into public.staff_test_items values (1, 'A', 'same') $$, 'An admin with it can');
update public.staff_test_items set title = 'B';
update public.staff_test_items set title = 'B';
delete from public.staff_test_items;
reset role;
select pg_temp.act_as(null);

select results_eq(
  $$ select action, row_id, actor_id, before, after from public.admin_audit_log
     where table_name = 'staff_test_items' order by id $$,
  $$ values
     ('insert'::text, '1'::text, '00000000-0000-4000-8000-000000002103'::uuid, null::jsonb,
      '{"id": 1, "title": "A", "note": "same"}'::jsonb),
     ('update', '1', '00000000-0000-4000-8000-000000002103', '{"title": "A"}', '{"title": "B"}'),
     ('delete', '1', '00000000-0000-4000-8000-000000002103',
      '{"id": 1, "title": "B", "note": "same"}', null) $$,
  'Who did what: the whole row made or deleted, only what changed, and nothing for no change'
);

-- ---------- the log stays as it is ----------
select throws_ok(
  $$ update public.admin_audit_log set action = 'insert' $$, '42501', 'audit.append_only',
  'Not even the database owner changes an entry'
);
select throws_ok(
  $$ update public.admin_audit_log set actor_id = null, row_id = 'x' $$, '42501', 'audit.append_only',
  '...also not under cover of a deleted account'
);
select throws_ok('delete from public.admin_audit_log', '42501', 'audit.append_only', '...or deletes one');
select throws_ok('truncate public.admin_audit_log', '42501', 'audit.append_only', '...or all of them');

-- ---------- an account goes ----------
insert into private.testers (rider_id) values ('00000000-0000-4000-8000-000000002103');
select ok(private.is_tester('00000000-0000-4000-8000-000000002103'), 'A is a tester');
select ok(not private.is_tester('00000000-0000-4000-8000-000000002101'), '...R isn''t');
-- A second admin first: the last one can't go (who_may_change.test.sql).
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000002101', 'admin');
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-4000-8000-000000002103' $$,
  'An admin can still delete their account'
);
select is_empty(
  $$ select 1 from private.staff where user_id = '00000000-0000-4000-8000-000000002103' $$,
  'Their role goes with it'
);
select ok(not private.is_tester('00000000-0000-4000-8000-000000002103'), '...and their place on the tester list');
select is(
  (select count(*)::int from public.admin_audit_log
   where table_name = 'staff_test_items' and actor_id is null),
  3, 'What they did stays in the log, without who'
);

-- ---------- retention ----------
insert into public.admin_audit_log (at, action, table_name, row_id) values
  (now() - interval '24 months', 'insert', 'old', '1'),
  (now() - interval '24 months' + interval '1 minute', 'insert', 'old', '2');
select is(private.delete_old_audit_log(), 1, 'The job deletes what is 24 months old');
select results_eq(
  $$ select row_id from public.admin_audit_log where table_name = 'old' $$,
  $$ values ('2'::text) $$, '...and nothing younger'
);
select is(private.delete_old_audit_log(), 0, 'Run again, there is nothing left to delete');

select * from finish();
rollback;
