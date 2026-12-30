-- Report (M7 task 3, RK-106, RK-223, D74; supabase/migrations/*_reports.sql): who can report what,
-- that a removed and a blocked rider report the same way, the limit, and that nobody but a moderator
-- with MFA reads a report. Runs in CI on every push (npm run test:db locally, which needs Docker).
-- One transaction, rolled back.
--
-- Riders (22xx, which no other test file uses; private profiles): L Lelde leads; R Raitis is
-- removed; B Baiba is blocked by L; S Sanita reports a lot; X Xenija is a stranger; M Mārcis moderates.
begin;

create extension if not exists pgtap with schema extensions;

select plan(34);

-- ---------- structure ----------
select ok((select relrowsecurity from pg_class where oid = 'public.reports'::regclass), 'Row Level Security is on');
select is(
  (select string_agg(r || ' ' || p, ', ')
   from unnest(array['anon', 'authenticated', 'service_role']) r
   cross join unnest(array['select', 'insert', 'update', 'delete']) p
   where case when p = 'delete' then has_table_privilege(r, 'public.reports', p)
     else has_any_column_privilege(r, 'public.reports', p) end),
  'authenticated select', 'Reports are written only by the functions; the rule says who reads'
);
select ok(
  not exists (
    select 1 from unnest(array[
      'public.report_rider(uuid, text, text, text)'::regprocedure,
      'public.report_ride_out(uuid, text, text)'::regprocedure,
      'public.report_from_inbox(uuid, text, text)'::regprocedure
    ]) f
    where has_function_privilege('anon', f, 'execute') or not has_function_privilege('authenticated', f, 'execute')
  ),
  'Reporting is for signed-in riders'
);
select is_empty(
  $$ select 1 from pg_proc p
     where p.oid in ('public.report_rider(uuid, text, text, text)'::regprocedure,
                     'public.report_ride_out(uuid, text, text)'::regprocedure,
                     'private.file_report(uuid, text, uuid, text, text, jsonb)'::regprocedure)
       and p.prosrc ~ 'may_post' $$,
  'Reporting never checks a suspension'
);
select results_eq(
  $$ select schedule, command from cron.job where jobname = 'delete-old-reports' $$,
  $$ values ('7 4 * * *'::text, 'select private.delete_old_reports()'::text) $$,
  'One job, every night, clears handled reports after 12 months'
);

-- ---------- riders and a ride ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000002201', 'rl@example.test', '{"full_name": "Lelde"}'),
  ('00000000-0000-4000-8000-000000002202', 'rr@example.test', '{"full_name": "Raitis"}'),
  ('00000000-0000-4000-8000-000000002203', 'rb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000002204', 'rs@example.test', '{"full_name": "Sanita"}'),
  ('00000000-0000-4000-8000-000000002205', 'rx@example.test', '{"full_name": "Xenija"}'),
  ('00000000-0000-4000-8000-000000002206', 'rm@example.test', '{"full_name": "Mārcis"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000002206', 'moderator');

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
      -- When the code was typed, as a real token says (D80: it counts for 12 hours).
      'amr', json_build_array(json_build_object(
        'method', case when level = 'aal2' then 'totp' else 'password' end,
        'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;

insert into public.ride_outs (id, leader_id, destination_name, note, departs_at, visibility, max_riders) values
  ('00000000-0000-4000-8000-000000002301', '00000000-0000-4000-8000-000000002201',
   'Sigulda', 'Bring cash for fuel', now() + interval '2 days', 'everyone', 8);
insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
values ('00000000-0000-4000-8000-000000002301', 'Ulbroka fuel',
  extensions.st_setsrid(extensions.st_makepoint(24.2853, 56.9365), 4326)::extensions.geography);

set local role authenticated;
select pg_temp.act_as('2202');
select is(public.request_to_join('00000000-0000-4000-8000-000000002301'), 'requested', 'R asks to join');
select pg_temp.act_as('2203');
select is(public.request_to_join('00000000-0000-4000-8000-000000002301'), 'requested', 'B asks to join');
select pg_temp.act_as('2201');
select public.answer_request('00000000-0000-4000-8000-000000002301', ('00000000-0000-4000-8000-00000000' || s)::uuid, true)
from unnest(array['2202', '2203']) s;
select ok(public.remove_rider('00000000-0000-4000-8000-000000002301', '00000000-0000-4000-8000-000000002202'), 'L removes R');
select ok(public.block_rider('00000000-0000-4000-8000-000000002203'), 'L blocks B');

-- ---------- D74: removed and blocked report alike ----------
select pg_temp.act_as('2202');
select is_empty($$ select 1 from public.ride_outs $$, 'R can''t open the ride any more');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002301', 'unsafe', 'Left me at the fuel station'), 'sent',
  '...but can report it');
select pg_temp.act_as('2203');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002301', 'unsafe'), 'sent',
  'B, who was blocked, reports it the same way, with the same answer');
select is(
  public.report_from_inbox((select n.id from public.my_notifications() n where n.kind = 'ride_removed'), 'harassment'),
  'sent', '...also from the inbox entry that names nobody'
);
select pg_temp.act_as('2205');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002301', 'spam'), 'sent',
  'A stranger who can see a ride for everyone can report it');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002399', 'spam'), 'not_found',
  'A ride that doesn''t exist can''t be reported');
select pg_temp.act_as('2201');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002301', 'spam'), 'not_found',
  'Nor can the leader report their own');

-- ---------- riders ----------
select is(public.report_rider('00000000-0000-4000-8000-000000002203', 'harassment', 'Kept messaging'), 'sent',
  'L reports B, whom L blocked');
select pg_temp.act_as('2205');
select is(public.report_rider('00000000-0000-4000-8000-000000002202', 'fake'), 'not_found',
  'X can''t report R, a private rider X has never come across...');
select is(public.report_rider('00000000-0000-4000-8000-000000002299', 'fake'), 'not_found',
  '...the same answer as for a rider who doesn''t exist');
select throws_ok($$ select public.report_rider('00000000-0000-4000-8000-000000002201', 'rude') $$,
  '22023', 'report.reason', 'Only the listed reasons');
select throws_ok($$ select public.report_rider('00000000-0000-4000-8000-000000002201', 'other', repeat('x', 501)) $$,
  '22023', 'report.note', 'A note of up to 500');

-- ---------- the limit ----------
select pg_temp.act_as(null);
reset role;
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders)
select ('00000000-0000-4000-8000-0000000024' || lpad(n::text, 2, '0'))::uuid,
  '00000000-0000-4000-8000-000000002201', 'Ride ' || n, now() + interval '3 days', 'everyone', 8
from generate_series(1, 11) n;
set local role authenticated;
select pg_temp.act_as('2204');
select is(
  (select string_agg(public.report_ride_out(('00000000-0000-4000-8000-0000000024' || lpad(n::text, 2, '0'))::uuid, 'spam'), ',')
   from generate_series(1, 10) n),
  'sent,sent,sent,sent,sent,sent,sent,sent,sent,sent', 'Ten a day...'
);
select is(public.report_ride_out('00000000-0000-4000-8000-000000002411', 'spam'), 'daily_limit', '...not eleven');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002401', 'other'), 'sent',
  'The same one again is taken as sent, and adds nothing');

-- ---------- who reads them ----------
select is_empty('select 1 from public.reports', 'The reporter reads nothing back');
select pg_temp.act_as('2201', 'aal2');
select is_empty('select 1 from public.reports', 'The rider reported doesn''t learn who did');
select pg_temp.act_as('2206', 'aal1');
select is_empty('select 1 from public.reports', 'A moderator without the code reads nothing');
select pg_temp.act_as('2206', 'aal2');
select is((select count(*)::int from public.reports), 14,
  'A moderator with it reads them all: B''s second report of the same ride counted once');
select results_eq(
  $$ select reason, note, evidence ->> 'destination_name', evidence ? 'meeting_name'
     from public.reports
     where note = 'Left me at the fuel station' $$,
  $$ values ('unsafe'::text, 'Left me at the fuel station'::text, 'Sigulda'::text, false) $$,
  'Each keeps what was reported as it was, and never the meeting point'
);
select throws_ok('select reporter_id from public.reports', '42501', null,
  'Not even a moderator with the code reads who reported');
reset role;
select pg_temp.act_as(null);

-- ---------- accounts go ----------
delete from auth.users where id = '00000000-0000-4000-8000-000000002202';
select is((select count(*)::int from public.reports where reporter_id is null), 1,
  'A reporter''s account goes, the report stays without them');
select is_empty($$ select 1 from public.admin_audit_log
    where table_name = 'reports' and coalesce(before, '{}') || coalesce(after, '{}') ? 'reporter_id' $$,
  '...and the audit log doesn''t say whose it was');
update public.reports set status = 'dismissed', handled_at = now() where reporter_id is null;
select is((select count(*)::int from public.admin_audit_log where table_name = 'reports' and action = 'update'), 1,
  'A decision still goes into the audit log');
delete from auth.users where id = '00000000-0000-4000-8000-000000002201';
select is_empty($$ select 1 from public.reports where target_rider_id = '00000000-0000-4000-8000-000000002201' $$,
  'A reported rider''s account goes, and the reports about them with it');

select * from finish();
rollback;
