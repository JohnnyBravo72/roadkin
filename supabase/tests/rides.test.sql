-- Recorded rides (M8 task 2, RK-109, RK-172; D22, D23, D64, D67, D93; supabase/migrations/*_rides.sql):
-- who may record, that a gap is never counted as ridden, that one missed "still recording" call does
-- no harm, that nobody else reads a ride, and what is left after 30 days. Runs in CI on every push
-- (npm run test:db locally, which needs Docker). One transaction, rolled back, so now() stands still.
--
-- Riders (66xx, which no other test file uses): D Dace is an admin; R Roberts is a rider; F Fricis is
-- his friend. The tracks are made up: due east along one parallel, 0.001° of longitude a step.
begin;

create extension if not exists pgtap with schema extensions;

select plan(67);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
-- A ride's id, and unix seconds this many after the ride's start, an hour ago.
create function pg_temp.ride(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-9000-0000000066' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.at(s numeric) returns numeric language sql stable as $$
  select extract(epoch from now() - interval '1 hour') + s
$$;
-- A recorded piece: from step a to step b, one step every 4 seconds, starting at second s.
create function pg_temp.piece(a integer, b integer, s integer) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_array(24 + n * 0.001, 56.95, pg_temp.at(s + (n - a) * 4)) order by n)
  from generate_series(a, b) n
$$;
-- The length of so many steps, in metres.
create function pg_temp.metres(steps integer) returns double precision language sql stable as $$
  select extensions.st_distance(
    extensions.st_setsrid(extensions.st_makepoint(24, 56.95), 4326)::extensions.geography,
    extensions.st_setsrid(extensions.st_makepoint(24.001, 56.95), 4326)::extensions.geography) * steps
$$;
create function pg_temp.finish(n integer, segments jsonb, gaps jsonb default '[]',
  moving integer default 400, how text default 'rider', minutes integer default 30)
returns integer language sql as $$
  select public.finish_ride(pg_temp.ride(n), null, now() - interval '1 hour',
    now() - interval '1 hour' + make_interval(mins => minutes), segments, gaps, moving, how)
$$;
-- 600 m and more, recorded so many days ago.
create function pg_temp.late(n integer, days integer) returns integer language sql as $$
  select public.finish_ride(pg_temp.ride(n), null, now() - make_interval(days => days, hours => 1),
    now() - make_interval(days => days),
    (select jsonb_build_array(jsonb_agg(jsonb_build_array(24 + i * 0.001, 56.95,
       extract(epoch from now() - make_interval(days => days, hours => 1)) + i * 4) order by i))
     from generate_series(0, 20) i),
    '[]', 60, 'rider')
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.rider('6601'), 'rd@example.test', '{"full_name": "Dace"}'),
  (pg_temp.rider('6602'), 'rr@example.test', '{"full_name": "Roberts"}'),
  (pg_temp.rider('6603'), 'rf@example.test', '{"full_name": "Fricis"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into private.staff (user_id, role) values (pg_temp.rider('6601'), 'admin');
insert into private.testers (rider_id) values (pg_temp.rider('6603'));
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('6602'), pg_temp.rider('6603'), 'accepted', now());
insert into public.bikes (id, owner_id, model) values
  ('00000000-0000-4000-a000-000000006602', pg_temp.rider('6602'), 'Test bike'),
  ('00000000-0000-4000-a000-000000006603', pg_temp.rider('6603'), 'Friend''s bike');

-- ---------- structure ----------
select ok((select relrowsecurity from pg_class where oid = 'public.rides'::regclass),
  'Row Level Security is on');
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['insert', 'update', 'delete', 'truncate']) p
    where has_table_privilege(r, 'public.rides', p)
  ) and not has_table_privilege('anon', 'public.rides', 'select'),
  'Nobody writes a ride directly, and a visitor reads none');
select ok(
  not exists (
    select 1 from unnest(array[
      'public.record_open_to_me()', 'public.record_open_in_app()', 'public.record_for_everyone()',
      'public.set_record_for_everyone(boolean)', 'public.start_ride(uuid, uuid, timestamptz)',
      'public.still_recording(uuid)', 'public.discard_ride(uuid)', 'public.ride_track(uuid)',
      'public.finish_ride(uuid, uuid, timestamptz, timestamptz, jsonb, jsonb, integer, text)'
    ]) f
    where has_function_privilege('anon', f, 'execute')
  ), 'A visitor can call none of it');
select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'rides' and column_name ~ 'speed|kmh|pace|avg'
  ), 'No speed column of any kind');

-- ---------- who may record (D93) ----------
set local role authenticated;
select pg_temp.act_as('6602');
select ok(not public.record_open_to_me(), 'Record is closed to a rider at first');
select ok(not public.record_open_in_app(), '...in the Android app too');
select throws_ok($$ select public.start_ride(pg_temp.ride(1), null, now()) $$, '42501', 'ride.not_open',
  '...and refused');
select throws_ok($$ select pg_temp.finish(1, jsonb_build_array(pg_temp.piece(0, 20, 0))) $$,
  '42501', 'ride.not_open', '...also when sent at the end only');
select throws_ok($$ select public.set_record_for_everyone(true) $$, '42501', 'admin.forbidden',
  'A rider doesn''t open it');
select pg_temp.act_as('6603');
select ok(not public.record_open_to_me(), 'The tester list doesn''t open it on the web');
select ok(public.record_open_in_app(), '...but does in the Android app');
select lives_ok($$ select public.start_ride(pg_temp.ride(90), null, now()) $$, '...where a tester starts one');
select ok(public.still_recording(pg_temp.ride(90)), '...and it runs');
select lives_ok($$ select public.discard_ride(pg_temp.ride(90)) $$, '...and goes again');
select pg_temp.act_as('6601');
select ok(public.record_open_to_me(), 'An admin can try it out');
select ok(public.record_open_in_app(), '...in both');
select throws_ok($$ select public.set_record_for_everyone(true) $$, '42501', 'admin.forbidden',
  '...but opens it to everyone only with the second factor');
select pg_temp.act_as('6601', 'aal2');
select is(public.record_for_everyone(), false, 'The switch starts off');
select is(public.set_record_for_everyone(true), true, 'An admin with the code turns it on');
reset role;
select is(
  (select count(*)::int from public.admin_audit_log
   where table_name like '%app_switches' and row_id = 'record_for_everyone'
     and actor_id = pg_temp.rider('6601')), 1, '...which the audit log has');

-- ---------- recording and riding mode (D64, D67) ----------
set local role authenticated;
select pg_temp.act_as('6602');
select throws_ok(
  $$ select public.start_ride(pg_temp.ride(1), '00000000-0000-4000-a000-000000006603', now()) $$,
  '22023', 'ride.bike', 'Not on someone else''s bike');
select throws_ok($$ select public.start_ride(pg_temp.ride(1), null, now() - interval '2 days') $$,
  '22023', 'ride.times', 'Not two days ago');
select ok(not public.still_recording(pg_temp.ride(1)), 'A ride the server doesn''t know: the app sends the start');
select public.start_riding();
select lives_ok(
  $$ select public.start_ride(pg_temp.ride(1), '00000000-0000-4000-a000-000000006602', now()) $$,
  'A rider starts');
select lives_ok(
  $$ select public.start_ride(pg_temp.ride(1), '00000000-0000-4000-a000-000000006602', now()) $$,
  '...sent twice, it changes nothing');
reset role;
select results_eq(
  $$ select source, recording_seen_at from public.riding_sessions where rider_id = pg_temp.rider('6602') $$,
  $$ values ('recording'::text, now()) $$, 'The recording takes over Start ride''s riding mode');

-- One call missed: ten minutes between two. The normal limits have hours to go.
update public.riding_sessions set recording_seen_at = now() - interval '10 minutes'
where rider_id = pg_temp.rider('6602');
select ok(private.is_riding(pg_temp.rider('6602')), 'One missed call: still riding');
-- Hours of silence, the phone locked.
update public.riding_sessions set recording_seen_at = now() - interval '5 hours'
where rider_id = pg_temp.rider('6602');
select ok(private.is_riding(pg_temp.rider('6602')), 'A silent phone never ends riding mode before its limits');
-- Past the limits (it started 11 hours ago).
update public.riding_sessions
set started_at = now() - interval '11 hours', ends_at = now() - interval '1 hour',
    recording_seen_at = now() - interval '4 minutes'
where rider_id = pg_temp.rider('6602');
select ok(private.is_riding(pg_temp.rider('6602')), 'Past the limits, a running recording keeps it on');
update public.riding_sessions set recording_seen_at = now() - interval '10 minutes'
where rider_id = pg_temp.rider('6602');
select ok(private.is_riding(pg_temp.rider('6602')), '...with one missed call too');
select private.riding_minute();
select ok(private.is_riding(pg_temp.rider('6602')), '...and the minute''s job leaves it alone');
update public.riding_sessions set recording_seen_at = now() - interval '31 minutes'
where rider_id = pg_temp.rider('6602');
select ok(not private.is_riding(pg_temp.rider('6602')), '...until 30 minutes of silence');
set local role authenticated;
select ok(public.still_recording(pg_temp.ride(1)), 'The phone is heard again');
select is((select count(*)::int from public.my_riding()), 1, '...and riding mode is back');
select pg_temp.act_as('6603');
select ok(not public.still_recording(pg_temp.ride(1)), 'Nobody else keeps it running');
select throws_ok($$ select public.start_ride(pg_temp.ride(1), null, now()) $$, 'P0002', 'ride.not_found',
  '...nor takes its id');

-- ---------- the distance ----------
select pg_temp.act_as('6602');
-- 20 steps, 5 minutes with the phone locked while the rider went 40 steps on, 20 steps.
select ok(
  abs(pg_temp.finish(1,
        jsonb_build_array(pg_temp.piece(0, 20, 0), pg_temp.piece(60, 80, 380)),
        jsonb_build_array(jsonb_build_array(pg_temp.at(80), pg_temp.at(380))), 3000)
      - pg_temp.metres(40)) <= 1,
  'Only the recorded pieces count: 40 steps, not the 80 a straight line would make');
select results_eq(
  $$ select status, unrecorded_s, flags, ended_by from public.rides where id = pg_temp.ride(1) $$,
  $$ values ('done'::text, 300, '{}'::text[], 'rider'::text) $$, 'The five minutes are kept as not recorded');
select is((select moving_s from public.rides where id = pg_temp.ride(1)), 1500,
  '...and never as riding time (30 minutes less 5)');
select is(jsonb_array_length(public.ride_track(pg_temp.ride(1))), 2, 'The map gets two pieces, with nothing in between');
select is(pg_temp.finish(1, jsonb_build_array(pg_temp.piece(0, 60, 0))),
  (select distance_m from public.rides where id = pg_temp.ride(1)),
  'Sent again, it answers the same and changes nothing');
select is_empty('select * from public.my_riding()', 'Riding mode ended with the recording');

-- A phone that sends the gap as one piece: the server cuts it.
select ok(
  abs(pg_temp.finish(2, jsonb_build_array(pg_temp.piece(0, 20, 0) || pg_temp.piece(60, 80, 380)))
      - pg_temp.metres(40)) <= 1, 'A gap the phone didn''t mark isn''t counted either');
select results_eq(
  $$ select unrecorded_s, flags, jsonb_array_length(public.ride_track(id)) from public.rides
     where id = pg_temp.ride(2) $$,
  $$ values (300, '{gap}'::text[], 2) $$, '...it is cut out, kept as not recorded, and flagged');
-- A GPS jump of 200 steps (12 km) and back.
select ok(
  abs(pg_temp.finish(3, jsonb_build_array(
        pg_temp.piece(0, 20, 0) || pg_temp.piece(220, 220, 84) || pg_temp.piece(21, 41, 88)))
      - pg_temp.metres(40)) <= 1, 'A jump no motorcycle makes isn''t counted');
select is((select flags from public.rides where id = pg_temp.ride(3)), '{jump}'::text[], '...and is flagged');

-- ---------- what is refused ----------
select throws_ok($$ select pg_temp.finish(4, jsonb_build_array(pg_temp.piece(0, 5, 0))) $$,
  '22023', 'ride.too_short', 'Under 500 m');
select throws_ok($$ select pg_temp.finish(4, jsonb_build_array(pg_temp.piece(0, 20, 400), pg_temp.piece(20, 40, 0))) $$,
  '22023', 'ride.track', 'Times out of order');
select throws_ok($$ select pg_temp.finish(4, jsonb_build_array(pg_temp.piece(0, 20, 7200))) $$,
  '22023', 'ride.track', 'Times outside the ride');
select throws_ok($$ select pg_temp.finish(4, '[[["a", 1, 2]]]') $$, '22023', 'ride.track', 'Not a track');
select throws_ok(
  $$ select pg_temp.finish(4, jsonb_build_array(pg_temp.piece(0, 20, 0)),
       jsonb_build_array(jsonb_build_array(pg_temp.at(380), pg_temp.at(80)))) $$,
  '22023', 'ride.track', 'A gap that ends before it starts');
select throws_ok($$ select pg_temp.finish(4, jsonb_build_array(pg_temp.piece(0, 20, 0)), '[]', 1, 'me') $$,
  '22023', 'ride.times', 'An unknown way to end');
select is((select count(*)::int from public.rides), 3, 'Nothing refused was saved');

-- ---------- sent late (D94) ----------
select lives_ok($$ select pg_temp.late(7, 30) $$, 'A ride kept on the phone for 30 days is still taken');
select ok((select track_until <= now() from public.rides where id = pg_temp.ride(7)),
  '...and its track goes 30 days after the ride, not after it arrived');
select throws_ok($$ select pg_temp.late(8, 33) $$, '22023', 'ride.times', 'After that it is too late');
select public.discard_ride(pg_temp.ride(7));

-- ---------- closed again ----------
reset role;
update private.app_switches set is_on = false where key = 'record_for_everyone';
insert into public.rides (id, rider_id, started_at)
values (pg_temp.ride(5), pg_temp.rider('6602'), now() - interval '1 hour');
set local role authenticated;
select lives_ok($$ select pg_temp.finish(5, jsonb_build_array(pg_temp.piece(0, 20, 0))) $$,
  'Turned off during a ride, the ride is still saved');

-- ---------- nobody else ----------
select pg_temp.act_as('6603');
select is((select count(*)::int from public.rides), 0, 'A friend sees none of the rides');
select is(public.ride_track(pg_temp.ride(1)), null, '...nor a track');
select public.discard_ride(pg_temp.ride(1));
select pg_temp.act_as('6601', 'aal2');
select is((select count(*)::int from public.rides), 0, 'Nor does an admin');
select pg_temp.act_as('6602');
select is((select count(*)::int from public.rides), 4, '...and nobody else throws one away');
select public.discard_ride(pg_temp.ride(5));
select is((select count(*)::int from public.rides), 3, 'The rider can');

-- ---------- the km on the bike ----------
reset role;
insert into public.odometer_readings (bike_id, km, read_at)
values ('00000000-0000-4000-a000-000000006602', 10000, now() - interval '2 hours');
insert into public.bike_service_items (bike_id, kind, last_done_km, interval_km)
values ('00000000-0000-4000-a000-000000006602', 'oil', 5000, 5005);
update public.rides set bike_id = '00000000-0000-4000-a000-000000006602', distance_m = 2400
where rider_id = pg_temp.rider('6602');
set local role authenticated;
select results_eq(
  $$ select estimated_km, km_left, due from public.bike_status('00000000-0000-4000-a000-000000006602') $$,
  $$ values (10007, -2, 'due'::text) $$, 'The km recorded since the last reading count towards the service');

-- ---------- after 30 days ----------
reset role;
update public.rides set track_until = now() - interval '1 minute' where id = pg_temp.ride(1);
insert into public.rides (id, rider_id, started_at)
values (pg_temp.ride(6), pg_temp.rider('6602'), now() - interval '33 days'),
  (pg_temp.ride(9), pg_temp.rider('6602'), now() - interval '29 days');
select private.clean_rides();
select results_eq(
  $$ select track is null, gaps is null, distance_m, unrecorded_s from public.rides where id = pg_temp.ride(1) $$,
  $$ values (true, true, 2400, 300) $$, 'The track goes, the totals stay');
select ok((select track is not null from public.rides where id = pg_temp.ride(2)), '...and a newer one is kept');
select is_empty($$ select 1 from public.rides where id = pg_temp.ride(6) $$, 'A recording never sent is forgotten');
select isnt_empty($$ select 1 from public.rides where id = pg_temp.ride(9) $$, '...once it is too late to send it');

select * from finish();
rollback;
