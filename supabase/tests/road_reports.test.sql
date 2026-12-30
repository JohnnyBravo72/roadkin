-- Road reports (supabase/migrations/*_road_reports.sql; M12 task 6): reporting, Still there and
-- Gone, how long one lasts, the limits, who may do what, and that nobody learns who reported.
-- Runs in CI on every push. One transaction, rolled back.
--
-- Riders (79xx, which no other test file uses): A to E ride, M is a moderator, S is suspended.
begin;

create extension if not exists pgtap with schema extensions;

select plan(34);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.report(what text) returns uuid language sql security definer as $$
  select r.id from public.road_reports r where coalesce(r.subtype, r.kind) = what order by r.created_at desc limit 1
$$;
create function pg_temp.lasts(what text) returns interval language sql security definer as $$
  select r.expires_at - now() from public.road_reports r where r.id = pg_temp.report(what)
$$;
create function pg_temp.status(what text) returns text language sql security definer as $$
  select r.status from public.road_reports r where r.id = pg_temp.report(what)
$$;

insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-4000-8000-00000000790' || n)::uuid, 'road' || n || '@example.test', '{"full_name": "Rider"}'
from generate_series(1, 7) n;
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000007906', 'moderator');
insert into private.suspensions (rider_id, from_at, until, reason) values
  ('00000000-0000-4000-8000-000000007907', now() - interval '1 hour', now() + interval '1 day', 'Test');

-- ---------- no way round the functions ----------
select ok(not exists (
  select 1 from unnest(array['public.road_reports', 'public.road_report_votes']) t,
    unnest(array['select', 'insert', 'update', 'delete']) p, unnest(array['anon', 'authenticated']) r
  where has_table_privilege(r, t, p)), 'No API role reads or writes the tables');
select ok(not exists (
  select 1 from unnest(array['public.report_road(text,text,double precision,double precision,double precision)',
    'public.vote_road_report(uuid,boolean)', 'public.road_reports_now()', 'public.hide_road_report(uuid)']) f
  where has_function_privilege('anon', f, 'execute')), 'Visitors can call none of the functions');
select is((select proargnames from pg_proc where oid = 'public.road_reports_now()'::regprocedure),
  array['id', 'kind', 'subtype', 'lat', 'lng', 'created_at', 'confirmed_at', 'mine', 'my_vote'],
  'What riders read has no reporter, no voter and no count');

-- ---------- reporting ----------
set local role authenticated;
select pg_temp.act_as('7901');
select is(public.report_road('observation', 'gravel', 57.0000432, 24.1000432, 12), 'reported', 'A reports gravel');
select is(public.report_road('accident', null, 57.1, 24.1, 12), 'reported', '...and an accident');
select is(public.report_road('accident', null, 57.2, 24.1, 101), 'poor_accuracy', 'Not with a position worse than 100 m');
select throws_ok($$ select public.report_road('radar', null, 57, 24, 10) $$, '22023', 'road_report.kind', 'There is no radar kind (D30)');
select throws_ok($$ select public.report_road('observation', 'police', 57, 24, 10) $$, '22023', 'road_report.kind', '...nor a police one');
select throws_ok($$ select public.report_road('observation', null, 57, 24, 10) $$, '22023', 'road_report.kind', 'An observation says what');
select is(pg_temp.lasts('gravel'), interval '7 days', 'Gravel lasts 7 days');
select is(pg_temp.lasts('accident'), interval '2 hours', 'An accident 2 hours');
select pg_temp.act_as('7902');
select results_eq(
  $$ select kind, subtype, lat, lng, mine, my_vote from public.road_reports_now() where kind = 'observation' $$,
  $$ values ('observation'::text, 'gravel'::text, 57.0::float8, 24.1::float8, false, null::boolean) $$,
  'B sees it, rounded to about 10 m, and that it isn''t B''s own');

-- ---------- the same again ----------
select is(public.report_road('observation', 'gravel', 57.001, 24.1, 10), 'confirmed', 'B reports gravel 110 m away: the same');
select is(public.report_road('observation', 'oil', 57.001, 24.1, 10), 'reported', '...but oil there is another');
select is((select count(*)::int from public.road_reports_now()), 3, 'Three reports in all');
select is((select my_vote from public.road_reports_now() where subtype = 'gravel'), true, 'B''s report counted as Still there');

-- ---------- Still there makes it last, within bounds ----------
reset role;
update public.road_reports set created_at = now() - interval '110 minutes', expires_at = now() + interval '10 minutes' where kind = 'accident';
set local role authenticated;
select pg_temp.act_as('7902');
select is(public.vote_road_report(pg_temp.report('accident'), true), 'voted', 'B: the accident is still there');
select is(pg_temp.lasts('accident'), interval '2 hours', '...so it lasts 2 hours again');
reset role;
update public.road_reports set expires_at = now() + interval '10 minutes' where kind = 'accident';
set local role authenticated;
select public.vote_road_report(pg_temp.report('accident'), true);
select is(pg_temp.lasts('accident'), interval '10 minutes', 'B saying it again adds nothing');
reset role;
update public.road_reports set created_at = now() - interval '7 hours 30 minutes' where kind = 'accident';
set local role authenticated;
select pg_temp.act_as('7903');
select public.vote_road_report(pg_temp.report('accident'), true);
select is(pg_temp.lasts('accident'), interval '30 minutes', 'Never more than four times its length in all');

-- ---------- Gone ----------
select public.vote_road_report(pg_temp.report('oil'), false);
select pg_temp.act_as('7904');
select public.vote_road_report(pg_temp.report('oil'), false);
select is(pg_temp.status('oil'), 'active', 'Two Gone: still on the map');
select pg_temp.act_as('7901');
select public.vote_road_report(pg_temp.report('oil'), true);
select pg_temp.act_as('7905');
select public.vote_road_report(pg_temp.report('oil'), false);
select is(pg_temp.status('oil'), 'active', 'A Still there between starts the count again');
select pg_temp.act_as('7903');
select public.vote_road_report(pg_temp.report('oil'), false);
select pg_temp.act_as('7904');
select public.vote_road_report(pg_temp.report('oil'), false);
select is(pg_temp.status('oil'), 'gone', 'Three Gone since: it goes');
select is(public.vote_road_report(pg_temp.report('oil'), true), 'ended', '...and takes no more votes');
select pg_temp.act_as('7901');
select public.vote_road_report(pg_temp.report('gravel'), false);
select is(pg_temp.status('gravel'), 'gone', 'The reporter''s own Gone is enough');

-- ---------- limits and suspension ----------
select pg_temp.act_as('7905');
select is((select string_agg(public.report_road('observation', 'pothole', 55 + n, 22, 10), ',' order by n) from generate_series(1, 11) n),
  repeat('reported,', 10) || 'too_many', 'Ten reports an hour');
select pg_temp.act_as('7907');
select throws_ok($$ select public.report_road('accident', null, 57.3, 24.1, 10) $$, '42501', 'account.suspended', 'A suspended rider can''t report');
select throws_ok($$ select public.vote_road_report(pg_temp.report('accident'), false) $$, '42501', 'account.suspended', '...nor vote');

-- ---------- moderators ----------
select pg_temp.act_as('7901');
select throws_ok($$ select public.hide_road_report(pg_temp.report('accident')) $$, '42501', 'moderation.forbidden', 'A rider can''t take one off the map');
reset role;
-- From the dashboard: only an admin suspends a moderator (who_may_change.test.sql).
select pg_temp.act_as(null);
insert into private.suspensions (rider_id, from_at, until, reason) values
  ('00000000-0000-4000-8000-000000007906', now() - interval '1 hour', now() + interval '1 day', 'Test');
set local role authenticated;
select pg_temp.act_as('7906', 'aal2');
select throws_ok($$ select public.hide_road_report(pg_temp.report('accident')) $$, '42501', 'moderation.forbidden', '...nor can a suspended moderator');
reset role;
delete from private.suspensions where rider_id = '00000000-0000-4000-8000-000000007906';
set local role authenticated;
select pg_temp.act_as('7906', 'aal2');
select ok(public.hide_road_report(pg_temp.report('accident')), 'A moderator with the code can');
reset role;
select is((select after::text from public.admin_audit_log where table_name = 'road_reports'), '{"status": "hidden"}',
  '...and the audit log says so, without where it was');

-- ---------- kept short ----------
delete from auth.users where id = '00000000-0000-4000-8000-000000007905';
select is((select count(*)::int from public.road_reports where subtype = 'pothole' and reporter_id is null), 10,
  'A deleted account leaves its reports, without the rider');
update public.road_reports set expires_at = now() - interval '25 hours' where subtype in ('gravel', 'oil');
select is((select private.delete_old_road_reports()), 2, 'What ended over a day ago is deleted');

select * from finish();
rollback;
