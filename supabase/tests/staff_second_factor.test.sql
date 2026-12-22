-- Staff need the code from their authenticator app, typed within the last 12 hours, for every staff
-- function and read rule (supabase/migrations/*_staff.sql and *_code_every_12_hours.sql; D24, D80).
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled
-- back.
--
-- The staff functions are found, not listed: every public function that asks private.is_admin(),
-- is_moderator(), may_moderate() or has_second_factor(), so one added later is checked too. Each is
-- called with empty arguments, which a function that asks first refuses before it reads them.
--
-- Riders (51xx, which no other test file uses): M is a moderator, A an admin, R a rider who is
-- reported.
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

-- The session as a token has it: the level, and when the code was typed (null: never).
create function pg_temp.act_as(suffix text, level text, code_at timestamptz default null)
returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-4000-8000-00000000' || suffix,
    'role', 'authenticated',
    'aal', level,
    'amr', case when code_at is null
      then json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now()))::bigint))
      else json_build_array(
        json_build_object('method', 'password', 'timestamp', floor(extract(epoch from code_at))::bigint),
        json_build_object('method', 'totp', 'timestamp', floor(extract(epoch from code_at))::bigint))
    end)::text, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;

-- Public functions that ask for staff; group_page() is a rider's, where moderators also see a
-- closed group (checked below with the read rules).
create function pg_temp.staff_functions() returns setof regprocedure language sql stable as $$
  select p.oid::regprocedure
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosrc ~ 'private\.(is_admin|is_moderator|may_moderate|has_second_factor)\('
    and p.proname <> 'group_page'
$$;

-- What a call with empty arguments answers: 'ran', or the error's code and message.
create function pg_temp.outcome(fn regprocedure) returns text language plpgsql as $$
declare
  name text;
  args text;
begin
  select p.proname,
    coalesce((select string_agg('null::' || format_type(t, null), ', ' order by o)
              from unnest(p.proargtypes) with ordinality u(t, o)), '')
  into name, args
  from pg_proc p
  where p.oid = fn;
  execute format('select 1 from public.%I(%s)', name, args);
  return 'ran';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end;
$$;

-- The staff functions that let the caller in (anything but a refusal for want of a role or code).
create function pg_temp.let_in() returns setof text language sql as $$
  select f::text from pg_temp.staff_functions() f
  where pg_temp.outcome(f) !~ '^42501 [a-z_]+\.forbidden$'
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005101', 'sm@example.test', '{"full_name": "Marta"}'),
  ('00000000-0000-4000-8000-000000005102', 'sa@example.test', '{"full_name": "Andris"}'),
  ('00000000-0000-4000-8000-000000005103', 'sr@example.test', '{"full_name": "Rihards"}');
-- Writes two audit log entries.
insert into private.staff (user_id, role) values
  (pg_temp.rider('5101'), 'moderator'), (pg_temp.rider('5102'), 'admin');
-- About R, so the moderator may read it (never one about themselves).
insert into public.reports (reporter_id, target_rider_id, context, reason)
values (null, pg_temp.rider('5103'), 'profile', 'spam');

select cmp_ok((select count(*)::int from pg_temp.staff_functions()), '>=', 11,
  'The staff functions are found (moderation, reviews, removals, resets)');

set local role authenticated;

-- ---------- without the code ----------
select pg_temp.act_as('5102', 'aal1');
select is_empty('select * from pg_temp.let_in()', 'Without the code, every staff function refuses an admin');
select pg_temp.act_as('5101', 'aal1');
select is_empty('select * from pg_temp.let_in()', '...and a moderator');
select pg_temp.act_as('5102', 'aal1');
select is((select count(*)::int from public.admin_audit_log) + (select count(*)::int from public.reports), 0,
  '...and they read no audit log entry and no report');
-- A token that says aal2 but not when the code was typed counts for nothing.
select pg_temp.act_as('5102', 'aal2');
select is_empty('select * from pg_temp.let_in()', 'A session that doesn''t say when the code was typed gets nothing');

-- ---------- with it ----------
select pg_temp.act_as('5102', 'aal2', now() - interval '1 minute');
select ok(not exists (select 1 from pg_temp.staff_functions() f
                      where pg_temp.outcome(f) ~ '^42501 [a-z_]+\.forbidden$'),
  'With the code, none of them refuses the admin: it was the code they asked for');
select ok((select count(*) from public.admin_audit_log) >= 2 and exists (select 1 from public.reports),
  '...who reads the audit log and the reports');

-- ---------- 12 hours ----------
select pg_temp.act_as('5102', 'aal2', now() - interval '11 hours 59 minutes');
select is((select count(*)::int from pg_temp.let_in()), (select count(*)::int from pg_temp.staff_functions()),
  'A code typed 11 hours 59 minutes ago still counts');
select pg_temp.act_as('5102', 'aal2', now() - interval '12 hours 1 minute');
select is_empty('select * from pg_temp.let_in()', 'One typed more than 12 hours ago doesn''t: every staff function refuses');
select is((select count(*)::int from public.admin_audit_log) + (select count(*)::int from public.reports), 0,
  '...and nothing is read');
select pg_temp.act_as('5101', 'aal2', now() - interval '13 hours');
select is_empty('select * from pg_temp.let_in()', '...also for a moderator');

-- Typing it again counts from then.
select pg_temp.act_as('5101', 'aal2', now());
select ok(exists (select 1 from public.reports), 'Typed again, the moderator reads the reports');

select * from finish();
rollback;
