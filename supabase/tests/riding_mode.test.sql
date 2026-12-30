-- Riding mode (M6 task 4, RK-123, RK-248, D44, D63; supabase/migrations/*_riding_mode.sql): when it
-- starts and ends, what waits meanwhile, the one summary at the end, and that nobody else can tell.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled
-- back, so now() is the same moment throughout and nothing is ever sent.
--
-- Riders (1dxx, which no other test file uses): L Linda leads; J Jānis joined; A Agnese asked; G
-- Gatis left; R Rūta joined and is taken off; S Santa asks to be friends, and looks around.
begin;

create extension if not exists pgtap with schema extensions;

select plan(43);

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.riding_sessions'::regclass),
  'Row Level Security is on'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'public.riding_sessions', p)
  ),
  'Nobody reaches the sessions themselves'
);
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'private.is_riding(uuid)'::regprocedure,
      'private.riding_minute()'::regprocedure,
      'private.send_riding_summary(uuid)'::regprocedure,
      'private.call_notify(jsonb)'::regprocedure,
      'public.push_summary_job(uuid)'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  'No rider can ask whether another one is riding, or have anything sent'
);
select results_eq(
  $$ select schedule, command, active from cron.job where jobname = 'riding-mode' $$,
  $$ values ('* * * * *'::text, 'select private.riding_minute()'::text, true) $$,
  'One job, every minute'
);

-- ---------- when it ends by itself ----------
select is(
  private.riding_until('2026-12-17 08:00+02', 'Europe/Riga'), '2026-12-17 18:00+02'::timestamptz,
  'After 10 hours'
);
select is(
  private.riding_until('2026-12-17 17:30+02', 'Europe/Riga'), '2026-12-18 00:00+02'::timestamptz,
  '...or at midnight, if that comes first'
);
select is(
  private.riding_until('2026-12-17 17:30+02', 'Europe/Vilnius', '2026-12-17 20:00+02'),
  '2026-12-17 20:00+02'::timestamptz, '...or at the ride-out''s planned end'
);
select is(
  private.riding_until('2026-07-01 08:00+03', 'Europe/Riga', '2026-07-05 23:00+03'),
  '2026-07-01 18:00+03'::timestamptz, 'A long ride is capped like any other'
);
select is(
  private.riding_until('2026-12-17 20:00+00', 'Europe/London'), '2026-12-18 00:00+00'::timestamptz,
  'Midnight is the rider''s own'
);
select is(
  private.riding_until('2027-03-27 20:00+02', 'Europe/Riga'), '2027-03-28 00:00+02'::timestamptz,
  'Also on the night the clocks change'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000001d01', 'rl@example.test', '{"full_name": "Linda"}'),
  ('00000000-0000-4000-8000-000000001d02', 'rj@example.test', '{"full_name": "Jānis"}'),
  ('00000000-0000-4000-8000-000000001d03', 'ra@example.test', '{"full_name": "Agnese"}'),
  ('00000000-0000-4000-8000-000000001d04', 'rg@example.test', '{"full_name": "Gatis"}'),
  ('00000000-0000-4000-8000-000000001d05', 'rr@example.test', '{"full_name": "Rūta"}'),
  ('00000000-0000-4000-8000-000000001d06', 'rs@example.test', '{"full_name": "Santa"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set findable_by = 'everyone', profile_visibility = 'public'
where id::text like '00000000-0000-4000-8000-000000001d0%';

create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-000000001' || suffix)::uuid
$$;
create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', pg_temp.rider(suffix), 'role', 'authenticated')::text end, true);
$$;

select pg_temp.act_as('d02');
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/janis',
  repeat('A', 87), repeat('B', 22), 'lv');
select pg_temp.act_as(null);
select vault.create_secret('https://functions.example.test/notify', 'notify_url');
select vault.create_secret('test-only', 'notify_secret');

-- ---------- Start ride ----------
select ok(not private.is_riding(pg_temp.rider('d02')), 'J isn''t riding');
select pg_temp.act_as('d02');
select is_empty('select * from public.my_riding()', '...and the app says so');
select public.start_riding();
select public.start_riding();
select ok(private.is_riding(pg_temp.rider('d02')), 'Start ride turns riding mode on');
select is((select count(*)::int from public.riding_sessions), 1, 'Tapped twice, it is one ride');
select results_eq(
  $$ select started_at, ends_at, destination_name from public.my_riding() $$,
  $$ select now(), private.riding_until(now(), 'Europe/Riga'), null::text $$,
  'The app gets since when and until when'
);

-- ---------- what waits ----------
select pg_temp.act_as('d06');
select is((select result from public.send_kin_request(pg_temp.rider('d02'))), 'requested',
  'S asks J to be friends');
select is_empty('select 1 from net.http_request_queue', 'Nothing is pushed while J rides');
select ok((select held from public.notifications where rider_id = pg_temp.rider('d02')),
  '...the entry is held');
select pg_temp.act_as('d02');
select is(public.my_unread_notifications(), 1, '...and already in the inbox');
select ok(not private.is_safety_kind('friend_request') and private.is_safety_kind('sos_request'),
  'Only safety alerts don''t wait');

-- ---------- nobody else can tell ----------
set local role authenticated;
select pg_temp.act_as('d06');
select is_empty('select * from public.my_riding()', 'S can''t see that J rides');
select throws_ok('select 1 from public.riding_sessions', '42501', null, '...not in the table either');
select ok(
  not exists (
    select 1
    from information_schema.routines r
    join information_schema.parameters p on p.specific_name = r.specific_name
    where r.routine_schema = 'public'
      and r.routine_name not in ('my_riding')
      and p.parameter_mode in ('OUT', 'TABLE')
      and p.parameter_name ~ 'riding'
  ),
  'No other answer has a field about riding'
);
reset role;

-- ---------- End ride: one summary ----------
select pg_temp.act_as('d02');
select public.end_riding();
select ok(not private.is_riding(pg_temp.rider('d02')), 'End ride turns it off');
select results_eq(
  $$ select convert_from(body, 'utf8')::jsonb from net.http_request_queue $$,
  $$ select jsonb_build_object('summary', s.id) from public.riding_sessions s $$,
  'One summary leaves, with the session''s id and nothing else'
);
select results_eq(
  $$ select endpoint, language, held_other
     from public.push_summary_job((select id from public.riding_sessions)) $$,
  $$ values ('https://fcm.googleapis.com/fcm/send/janis'::text, 'lv'::text, 1) $$,
  'It says that one notification waited'
);
select public.end_riding();
select is((select count(*)::int from net.http_request_queue), 1, 'Ended again, nothing more is sent');

-- ---------- what is no longer news isn't counted ----------
select public.start_riding();
select pg_temp.act_as('d03');
select public.send_kin_request(pg_temp.rider('d02'));
select public.withdraw_kin_request(pg_temp.rider('d02'));
select pg_temp.act_as('d02');
select public.end_riding();
select is((select count(*)::int from net.http_request_queue), 1,
  'A request withdrawn meanwhile needs no summary');

-- ---------- switched off ----------
insert into public.notification_prefs (rider_id, only_safety_while_riding)
values (pg_temp.rider('d02'), false);
select public.start_riding();
select pg_temp.act_as('d04');
select public.send_kin_request(pg_temp.rider('d02'));
select is((select count(*)::int from net.http_request_queue), 2,
  'With "Only safety alerts" off, pushes come also while riding');
select pg_temp.act_as('d02');
select public.end_riding();
update public.notification_prefs set only_safety_while_riding = true;
select throws_ok(
  $$ update public.notification_prefs set time_zone = 'Mars/Olympus' $$, '22023', 'prefs.time_zone',
  'A time zone that doesn''t exist is refused, so it can''t stop the job for everyone'
);

-- ---------- ride-outs ----------
select pg_temp.act_as(null);
delete from public.riding_sessions;
insert into public.ride_outs
  (id, leader_id, destination_name, departs_at, returns_at, visibility, max_riders, status, cancelled_at)
values
  ('00000000-0000-4000-8000-000000001e01', pg_temp.rider('d01'), 'Sigulda',
   now(), now() + interval '1 minute', 'everyone', 8, 'open', null),
  ('00000000-0000-4000-8000-000000001e02', pg_temp.rider('d06'), 'Talsi',
   now(), now() + interval '1 minute', 'everyone', 8, 'cancelled', now()),
  ('00000000-0000-4000-8000-000000001e03', pg_temp.rider('d06'), 'Kolka',
   now() + interval '1 hour', null, 'everyone', 8, 'open', null),
  ('00000000-0000-4000-8000-000000001e04', pg_temp.rider('d06'), 'Cēsis',
   now() - interval '11 hours', null, 'everyone', 8, 'open', null);
insert into public.ride_members (ride_out_id, user_id, status, decided_at)
select r.id, pg_temp.rider(m.suffix), m.status, case when m.status <> 'requested' then now() end
from public.ride_outs r
cross join (values ('d02', 'joined'), ('d03', 'requested'), ('d04', 'left'), ('d05', 'joined'))
  as m (suffix, status)
where r.id::text like '00000000-0000-4000-8000-000000001e0%';

select lives_ok((select command from cron.job where jobname = 'riding-mode'), 'The job runs');
select set_eq(
  $$ select s.rider_id, s.ride_out_id, s.started_at, s.ends_at from public.riding_sessions s $$,
  $$ select pg_temp.rider(v.suffix), '00000000-0000-4000-8000-000000001e01'::uuid, now(),
            now() + interval '1 minute'
     from (values ('d01'), ('d02'), ('d05')) v (suffix) $$,
  'The leader and the joined riders ride from the departure to the planned end; nobody who only asked or left, and no ride that is cancelled, yet to leave or long over'
);
select pg_temp.act_as('d02');
select is((select destination_name from public.my_riding()), 'Sigulda', 'The app says which ride');

-- Ended by the rider: not again for that ride.
select public.end_riding();
select private.riding_minute();
select ok(not private.is_riding(pg_temp.rider('d02')), 'A rider who ended it isn''t put back into it');

-- Taken off the ride: out of its riding mode, and told at once (D76).
select pg_temp.act_as('d05');
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/ruta',
  repeat('A', 87), repeat('B', 22), 'en');
select pg_temp.act_as('d01');
select ok(public.remove_rider('00000000-0000-4000-8000-000000001e01', pg_temp.rider('d05')),
  'L takes R off the ride');
select ok(not private.is_riding(pg_temp.rider('d05')), 'R is out of its riding mode');
select results_eq(
  $$ select kind, held from public.notifications where rider_id = pg_temp.rider('d05') $$,
  $$ values ('ride_removed'::text, false) $$, '...and the push about it doesn''t wait'
);

-- Start ride before a ride-out: its end doesn't cut the rider's own ride short.
select pg_temp.act_as(null);
delete from public.riding_sessions;
select pg_temp.act_as('d02');
select public.start_riding();
select private.riding_minute();
select is((select count(*)::int from public.riding_sessions where rider_id = pg_temp.rider('d02')), 2,
  'The ride-out joins the ride that already runs');
select is((select ends_at from public.my_riding()), private.riding_until(now(), 'Europe/Riga'),
  '...which still ends when it would have');

-- ---------- it ends by itself ----------
select pg_temp.act_as('d06');
select public.withdraw_kin_request(pg_temp.rider('d02'));
select pg_temp.act_as(null);
delete from public.kin_requests;
delete from public.notifications;
select set_config('t.sent', (select count(*) from net.http_request_queue)::text, true);
select pg_temp.act_as('d06');
select public.send_kin_request(pg_temp.rider('d02'));
select pg_temp.act_as(null);
select private.riding_minute();
select is(
  (select count(*)::int from net.http_request_queue), current_setting('t.sent')::int,
  'While it runs, the job sends no summary'
);
update public.riding_sessions
set started_at = now() - interval '2 hours', ends_at = now() - interval '1 second';
select ok(not private.is_riding(pg_temp.rider('d02')), 'Its time is up');
select private.riding_minute();
select private.riding_minute();
select is(
  (select count(*)::int from net.http_request_queue), current_setting('t.sent')::int + 1,
  'The next minute sends the summary, once, with the app closed too'
);

-- ---------- no history ----------
update public.riding_sessions
set started_at = now() - interval '3 days', ends_at = now() - interval '2 days';
select private.riding_minute();
select is_empty(
  $$ select 1 from public.riding_sessions where ends_at < now() - interval '1 day' $$,
  'Nothing keeps a history of when a rider rode'
);

select * from finish();
rollback;
