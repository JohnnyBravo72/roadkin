-- Ride privacy (M8 task 5, RK-207, RK-208; D38, D50, D95; supabase/migrations/*_ride_privacy.sql, *_hidden_circle_shift.sql): a
-- friend gets the shortened route and never a time, a stranger nothing. Runs in CI on every push
-- (npm run test:db locally, which needs Docker). One transaction, rolled back, so now() stands still.
--
-- Riders (80xx, which no other test file uses): R Roberts rides; F Fricis is his friend; S Sanita is
-- a stranger; A Aiga is an admin. The tracks are made up: due east along one parallel, 0.001° of
-- longitude (about 61 m) a step.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                      'role', 'authenticated', 'aal', level,
                      'amr', json_build_array(json_build_object(
                        'method', case when level = 'aal2' then 'totp' else 'password' end,
                        'timestamp', floor(extract(epoch from now()))::bigint)))::text, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.ride(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-9000-0000000080' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.point(step numeric) returns extensions.geometry language sql immutable as $$
  select extensions.st_setsrid(extensions.st_makepoint(24 + step * 0.001, 56.95), 4326)
$$;
-- A recorded piece from step a to step b. Every other point is a little to the north, far enough for
-- the simplifying to keep it.
create function pg_temp.piece(a integer, b integer) returns extensions.geometry language sql immutable as $$
  select extensions.st_makeline(
    extensions.st_translate(pg_temp.point(n), 0, (n % 2) * 0.0002) order by n)
  from generate_series(a, b) n
$$;
create function pg_temp.saved(n integer, days integer, track extensions.geometry, bike uuid default null)
returns void language sql as $$
  insert into public.rides (id, rider_id, bike_id, status, started_at, ended_at, ended_by,
    distance_m, moving_s, unrecorded_s, track, gaps, track_until)
  select pg_temp.ride(n), pg_temp.rider('8001'), bike, 'done',
    now() - make_interval(days => days, mins => 5), now() - make_interval(days => days), 'rider',
    round(extensions.st_length(track::extensions.geography)), 240, 0,
    extensions.st_multi(track)::extensions.geography, '[]',
    now() - make_interval(days => days) + interval '30 days'
$$;
-- How far, in metres, the route a friend gets stays from this point.
create function pg_temp.nearest(n integer, step integer) returns double precision language sql as $$
  select extensions.st_distance(
    extensions.st_setsrid(extensions.st_geomfromgeojson(
      jsonb_build_object('type', 'MultiLineString', 'coordinates', f.track)::text), 4326)::extensions.geography,
    pg_temp.point(step)::extensions.geography)
  from public.rider_ride(pg_temp.ride(n)) f
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.rider('8001'), 'pr@example.test', '{"full_name": "Roberts"}'),
  (pg_temp.rider('8002'), 'pf@example.test', '{"full_name": "Fricis"}'),
  (pg_temp.rider('8003'), 'ps@example.test', '{"full_name": "Sanita"}'),
  (pg_temp.rider('8004'), 'pa@example.test', '{"full_name": "Aiga"}');
insert into private.staff (user_id, role) values (pg_temp.rider('8004'), 'admin');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('8001'), pg_temp.rider('8002'), 'accepted', now());
insert into public.bikes (id, owner_id, model) values
  ('00000000-0000-4000-a000-000000008001', pg_temp.rider('8001'), 'Test bike');

-- The hidden circle's shift is random: here 100 m north, so the distances below are known. The last
-- part tries it in every direction, and as large as it gets.
create temp table drawn as select * from private.ride_circle_shifts where rider_id = pg_temp.rider('8001');
update private.ride_circle_shifts set metres = 100, direction = 0 where rider_id = pg_temp.rider('8001');

-- 1: 60 steps in one piece. 2: two pieces with a gap, the first one shorter than 500 m. 3: under
-- 1.5 km. 4: its map is past its 30 days. 5: ended just now. 6: being recorded.
select pg_temp.saved(1, 3, pg_temp.piece(0, 60), '00000000-0000-4000-a000-000000008001');
select pg_temp.saved(2, 4, extensions.st_collect(pg_temp.piece(0, 4), pg_temp.piece(100, 140)));
select pg_temp.saved(3, 5, pg_temp.piece(0, 15));
select pg_temp.saved(4, 31, pg_temp.piece(0, 60));
select pg_temp.saved(5, 0, pg_temp.piece(0, 60));
insert into public.rides (id, rider_id, started_at)
values (pg_temp.ride(6), pg_temp.rider('8001'), now() - interval '2 days');

-- ---------- structure ----------
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'rides_visibility', 'select')
  and not has_column_privilege('authenticated', 'public.profiles', 'hide_ride_ends', 'select')
  and has_column_privilege('authenticated', 'public.profiles', 'rides_visibility', 'update')
  and has_column_privilege('authenticated', 'public.profiles', 'hide_ride_ends', 'update'),
  'Both settings are private, and the rider changes them');
select results_eq(
  $$ select rides_visibility, hide_ride_ends from public.profiles where id = pg_temp.rider('8001') $$,
  $$ values ('nobody'::text, true) $$, 'At first: only me, and the ends hidden');
select ok(
  not has_function_privilege('anon', 'public.rider_rides(uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.rider_ride(uuid)', 'execute'),
  'A visitor can call neither');
select ok(
  not has_function_privilege('authenticated', 'private.shared_track(extensions.geography, boolean, double precision, double precision)', 'execute')
  and not has_function_privilege('authenticated', 'private.can_see_rides(uuid)', 'execute'),
  '...and a rider none of what they are made of');
select is(
  pg_get_function_result('public.rider_rides(uuid, integer)'::regprocedure)
    || ' ' || pg_get_function_result('public.rider_ride(uuid)'::regprocedure),
  'TABLE(ride_id uuid, rode_on date, distance_m integer, bike text) '
    || 'TABLE(rider_id uuid, rode_on date, distance_m integer, bike text, track jsonb)',
  'A day, km, bike and route: no time of any kind (D50)');

-- ---------- only me ----------
set local role authenticated;
select pg_temp.act_as('8002');
select is_empty($$ select * from public.rider_rides(pg_temp.rider('8001')) $$, 'Only me: a friend gets no rides');
select is_empty($$ select * from public.rider_ride(pg_temp.ride(1)) $$, '...nor one by its id');
select throws_ok(
  $$ update public.profiles set rides_visibility = 'everyone' where id = pg_temp.rider('8002') $$,
  '23514', null, 'There is no "everyone"');

-- ---------- friends ----------
select pg_temp.act_as('8001');
update public.profiles set rides_visibility = 'kin' where id = pg_temp.rider('8001');
select pg_temp.act_as('8002');
select results_eq(
  $$ select ride_id from public.rider_rides(pg_temp.rider('8001')) $$,
  $$ values (pg_temp.ride(1)), (pg_temp.ride(2)), (pg_temp.ride(3)), (pg_temp.ride(4)) $$,
  'Friends: the finished rides, newest first, not the one of today nor the one being recorded');
select is_empty($$ select * from public.rider_ride(pg_temp.ride(5)) $$, 'Today''s ride doesn''t open by its id either');
select is_empty($$ select * from public.rider_ride(pg_temp.ride(6)) $$, '...nor the one being recorded');
select is((select count(*)::int from public.rider_rides(pg_temp.rider('8001'), 3)), 1, 'The next page goes on');
select is((select count(*)::int from public.rides), 0, 'The table itself stays closed to a friend');
select is(public.ride_track(pg_temp.ride(1)), null, '...and so does the whole track');

-- ---------- the bike follows My bikes ----------
select is((select bike from public.rider_ride(pg_temp.ride(1))), null, 'My bikes says only me: no bike');
select pg_temp.act_as('8001');
update public.profiles set bikes_visibility = 'kin' where id = pg_temp.rider('8001');
select pg_temp.act_as('8002');
select is((select bike from public.rider_rides(pg_temp.rider('8001')) limit 1), 'Test bike',
  'Friends may see the bikes: the ride has its bike');
select is((select bike from public.rider_ride(pg_temp.ride(2))), null,
  '...and one without a bike doesn''t borrow the main bike');

-- ---------- at least 500 m around the start and the end ----------
reset role;
-- 7: home, 30 steps east, home again halfway, 30 steps west, home. 8: three times around the
-- neighbourhood, never over 480 m from the start. 9: comes back past home with one long step whose
-- two points are both outside the circle.
select pg_temp.saved(7, 6, (select extensions.st_makeline(pg_temp.point(x) order by n) from (
  select n, case when n <= 30 then n when n <= 90 then 60 - n else n - 120 end as x
  from generate_series(0, 120) n) p));
select pg_temp.saved(8, 7, (select extensions.st_makeline(extensions.st_project(
    pg_temp.point(0)::extensions.geography, 240, radians(n * 10))::extensions.geometry order by n)
  from generate_series(0, 108) n));
select pg_temp.saved(9, 8, (select extensions.st_makeline(
    extensions.st_translate(pg_temp.point(x), 0, north) order by n)
  from (values (1, 0, 0), (2, 10, 0), (3, 20, 0), (4, 20, 0.003), (5, 13, 0.003), (6, -13, 0.003),
    (7, -20, 0.003), (8, -30, 0.003)) p(n, x, north)));
set local role authenticated;
select ok(pg_temp.nearest(1, 0) between 500 and 900, 'The route starts over 500 m on');
select ok(pg_temp.nearest(1, 60) between 500 and 900, '...and ends as far before the end');
select ok(pg_temp.nearest(1, 30) < 30, '...and is there in between');
select ok(
  (select jsonb_array_length(track) from public.rider_ride(pg_temp.ride(2))) = 1
  and pg_temp.nearest(2, 0) > 5000,
  'A first piece under 500 m goes as a whole, and the rest is taken from the next one');
select ok(pg_temp.nearest(7, 0) between 500 and 900,
  'A ride that passes home halfway: nothing within 500 m of home, there either');
select is((select jsonb_array_length(track) from public.rider_ride(pg_temp.ride(7))), 2,
  '...and the two halves aren''t joined past it');
select ok(pg_temp.nearest(7, 25) < 10 and pg_temp.nearest(7, -25) < 10, '...while both show further away');
select ok(
  exists (select 1 from public.rider_ride(pg_temp.ride(8)) where track is null and distance_m > 4000),
  'A loop around the neighbourhood, however long: the km, no route');
select ok(pg_temp.nearest(9, 0) >= 500, 'A long step that cuts past home isn''t drawn');
select ok(pg_temp.nearest(9, 15) < 400, '...the rest is');
select ok(
  exists (select 1 from public.rider_ride(pg_temp.ride(3)) where track is null and distance_m > 0),
  'Under 1.5 km: the km, no route');
select ok(
  exists (select 1 from public.rider_ride(pg_temp.ride(4)) where track is null and distance_m > 0),
  'After 30 days: the same, even before the night''s job');

select pg_temp.act_as('8001');
update public.profiles set hide_ride_ends = false where id = pg_temp.rider('8001');
select pg_temp.act_as('8002');
select ok(pg_temp.nearest(1, 0) < 5 and pg_temp.nearest(1, 60) < 5, 'Turned off, the whole route shows');
select is((select jsonb_array_length(track) from public.rider_ride(pg_temp.ride(2))), 2,
  '...in its pieces, with nothing across the gap');
select ok(pg_temp.nearest(7, 0) < 5, '...the way past home too');
select ok((select track is not null from public.rider_ride(pg_temp.ride(8))), '...and the loop');

-- ---------- the circle's middle isn't home ----------
reset role;
select ok(
  (select metres between 100 and 250 and direction >= 0 and direction < 2 * pi() from drawn),
  'Every new rider gets a shift of 100 to 250 m');
select is(
  (select count(distinct (metres, direction))::int from private.ride_circle_shifts
   where rider_id::text like '00000000-0000-4000-8000-00000000800%'), 4, '...each their own');
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r,
      unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.ride_circle_shifts', p))
  and (select relrowsecurity from pg_class where oid = 'private.ride_circle_shifts'::regclass),
  'Nobody can read or change it');
select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text) from pg_proc p
   where p.prosrc ilike '%ride_circle_shifts%'),
  array['private.add_ride_circle_shift()', 'rider_ride(uuid)'],
  '...and only the shared route is made with it: no other function, the export included');

-- What a friend gets of a track with this shift, and how far it stays from a point.
create function pg_temp.shared(track extensions.geometry, metres double precision, degrees integer)
returns extensions.geography language sql as $$
  select extensions.st_setsrid(extensions.st_geomfromgeojson(jsonb_build_object(
    'type', 'MultiLineString', 'coordinates', private.shared_track(
      extensions.st_multi(shared.track)::extensions.geography, true, shared.metres, radians(shared.degrees)
    ))::text), 4326)::extensions.geography
$$;
-- A ride of 3 km from home towards this compass direction, a point every 20 m.
create function pg_temp.away(degrees integer) returns extensions.geometry language sql as $$
  select extensions.st_makeline(extensions.st_project(
    pg_temp.point(0)::extensions.geography, n * 20, radians(away.degrees))::extensions.geometry order by n)
  from generate_series(0, 150) n
$$;
create temp table tried as
  select shift, way, metres,
    extensions.st_distance(pg_temp.shared(pg_temp.away(way), metres, shift), pg_temp.point(0)::extensions.geography) as home,
    extensions.st_distance(pg_temp.shared(pg_temp.away(way), metres, shift),
      extensions.st_project(pg_temp.point(0)::extensions.geography, 3000, radians(way))) as far_end
  from generate_series(0, 315, 45) shift, generate_series(0, 315, 45) way, unnest(array[100, 250]) metres;
select is((select count(*)::int from tried where home >= 505 and far_end >= 505), 128,
  'Whichever way the circle moved and the ride went, both ends stay over 500 m inside');
select ok((select max(home) - min(home) > 400 from tried where metres = 250 and shift = 90),
  '...but not the same distance on every side: the middle of what is hidden isn''t home');
select ok(
  extensions.st_distance(
    extensions.st_centroid(extensions.st_collect(p.spot::extensions.geometry))::extensions.geography,
    pg_temp.point(0)::extensions.geography) > 100,
  'Someone who takes the middle of where eight rides begin to show misses home by over 100 m')
from (select extensions.st_project(pg_temp.point(0)::extensions.geography, home, radians(way)) as spot
  from tried where metres = 250 and shift = 90) p;
select is(
  private.shared_track(extensions.st_multi(pg_temp.away(0))::extensions.geography, true, null, null), null,
  'Without a shift: no route at all');

set local role authenticated;
select pg_temp.act_as('8001');
update public.profiles set hide_ride_ends = true where id = pg_temp.rider('8001');
select pg_temp.act_as('8002');
select set_config('test.first_look', (select track::text from public.rider_ride(pg_temp.ride(1))), true);
select is((select track::text from public.rider_ride(pg_temp.ride(1))), current_setting('test.first_look'),
  'Opened again, the same part is hidden: nothing to average');
select throws_ok($$ select * from private.ride_circle_shifts $$, '42501', null, 'A friend can''t read the shift');

-- ---------- nobody else ----------
select pg_temp.act_as('8003');
select is_empty(
  $$ select 1 from public.rider_rides(pg_temp.rider('8001'))
     union all select 1 from public.rider_ride(pg_temp.ride(1)) $$, 'A stranger gets nothing');
select pg_temp.act_as('8004', 'aal2');
select is_empty(
  $$ select 1 from public.rider_rides(pg_temp.rider('8001'))
     union all select 1 from public.rider_ride(pg_temp.ride(1)) $$, 'Nor does an admin');
reset role;
insert into public.rider_blocks (blocker_id, blocked_id) values (pg_temp.rider('8002'), pg_temp.rider('8001'));
set local role authenticated;
select pg_temp.act_as('8002');
select is_empty(
  $$ select 1 from public.rider_rides(pg_temp.rider('8001'))
     union all select 1 from public.rider_ride(pg_temp.ride(1)) $$, 'Nor anyone across a block');
reset role;
delete from public.rider_blocks where blocker_id = pg_temp.rider('8002');
delete from public.kin_links where requester_id = pg_temp.rider('8001');
set local role authenticated;
select is_empty(
  $$ select 1 from public.rider_rides(pg_temp.rider('8001'))
     union all select 1 from public.rider_ride(pg_temp.ride(1)) $$, 'Nor a former friend');

select * from finish();
rollback;
