-- The feed, a ride's page, the rider list and the link preview as M5 task 3 left them (RK-146,
-- RK-147; D38 and decision H changed on 11 Dec 2026, D68): migration *_ride_out_feed.sql.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout.
--
-- Riders (ids 0exx, which no other test file uses): L (Līga) leads two `everyone` rides whose
-- pins sit in the same ~2 km cell, about 2.5 km apart, each about 1.3 km from the cell's middle;
-- S is a stranger; K is L's friend and joined ride A; J joined ride A on his Triumph.
begin;

create extension if not exists pgtap with schema extensions;

select plan(25);

-- ---------- structure ----------
select col_default_is('public', 'ride_outs', 'id', 'gen_random_uuid()',
  'Ride ids are random UUIDs, never a sequence (share links can''t be guessed by counting)');
select ok(
  (select not prosecdef and array_to_string(proconfig, ',') like '%search_path=""%'
   from pg_proc where oid = 'public.ride_out_members(uuid)'::regprocedure),
  'The rider list runs with the reader''s own rights (the read rules decide), empty search_path'
);
select ok(
  (select prosecdef and array_to_string(proconfig, ',') like '%search_path=""%'
   from pg_proc where oid = 'public.public_ride_out(uuid)'::regprocedure),
  'The link preview is SECURITY DEFINER with an empty search_path'
);
select ok(
  not has_function_privilege('anon', 'public.ride_out_members(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.ride_out_members(uuid)', 'execute')
  and has_function_privilege('anon', 'public.public_ride_out(uuid)', 'execute'),
  'Visitors may open the link preview, never the rider list'
);

-- ---------- riders, rides and the cell ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000ea1', 'fl@example.test', '{"full_name": "Līga Ozola"}'),
  ('00000000-0000-4000-8000-000000000eb1', 'fs@example.test', '{"full_name": "Sandra"}'),
  ('00000000-0000-4000-8000-000000000ec1', 'fk@example.test', '{"full_name": "Kaspars"}'),
  ('00000000-0000-4000-8000-000000000ed1', 'fj@example.test', '{"full_name": "Jēkabs"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

insert into public.bikes (owner_id, manufacturer, model) values
  ('00000000-0000-4000-8000-000000000ea1', 'Honda', 'Africa Twin'),
  ('00000000-0000-4000-8000-000000000ed1', 'Triumph', 'Tiger 900');

insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  ('00000000-0000-4000-8000-000000000ea1', '00000000-0000-4000-8000-000000000ec1', 'accepted', now());

insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, returns_at) values
  ('00000000-0000-4000-8000-000000000ef1', '00000000-0000-4000-8000-000000000ea1', 'Kolka',
   now() + interval '1 day', 'everyone', now() + interval '1 day 8 hours'),
  ('00000000-0000-4000-8000-000000000ef2', '00000000-0000-4000-8000-000000000ea1', 'Ventspils',
   now() + interval '2 days', 'everyone', null);

-- The middle of one cell, and two pins in it: A to the north-east, B to the south-west.
select set_config('f.cell', private.meeting_area(
  extensions.st_setsrid(extensions.st_makepoint(24.4, 56.9), 4326)::extensions.geography
)::text, true);

insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select v.id::uuid, v.name,
       extensions.st_setsrid(extensions.st_makepoint(
         extensions.st_x(cell.c::extensions.geometry) + v.dlng,
         extensions.st_y(cell.c::extensions.geometry) + v.dlat
       ), 4326)::extensions.geography
from (select current_setting('f.cell')::extensions.geography as c) cell,
     (values ('00000000-0000-4000-8000-000000000ef1', 'North-east corner', 0.008, 0.015),
             ('00000000-0000-4000-8000-000000000ef2', 'South-west corner', -0.008, -0.015))
       as v (id, name, dlat, dlng);

insert into public.ride_members (ride_out_id, user_id, status, decided_at, bike_id) values
  ('00000000-0000-4000-8000-000000000ef1', '00000000-0000-4000-8000-000000000ec1', 'joined', now(), null),
  ('00000000-0000-4000-8000-000000000ef1', '00000000-0000-4000-8000-000000000ed1', 'joined', now(),
   (select b.id from public.bikes b where b.model = 'Tiger 900'));

-- Where A's pin and the cell's middle are, and how far apart in whole km, for the riders below
-- (who can't read the pin themselves).
select set_config('f.pin_lat', (extensions.st_y(c::extensions.geometry) + 0.008)::text, true),
       set_config('f.pin_lng', (extensions.st_x(c::extensions.geometry) + 0.015)::text, true),
       set_config('f.mid_lat', extensions.st_y(c::extensions.geometry)::text, true),
       set_config('f.mid_lng', extensions.st_x(c::extensions.geometry)::text, true)
from (select current_setting('f.cell')::extensions.geography as c) cell;
select set_config('f.pin_km', (
  select round(extensions.st_distance(mp.meeting_point, r.meeting_area) / 1000)::integer::text
  from public.ride_outs r join public.ride_meeting_points mp on mp.ride_out_id = r.id
  where r.id = '00000000-0000-4000-8000-000000000ef1'
), true);

select ok(
  (select a.meeting_area::text = b.meeting_area::text
          and extensions.st_distance(pa.meeting_point, pb.meeting_point) > 2400
   from public.ride_outs a
   join public.ride_meeting_points pa on pa.ride_out_id = a.id
   cross join public.ride_outs b
   join public.ride_meeting_points pb on pb.ride_out_id = b.id
   where a.id = '00000000-0000-4000-8000-000000000ef1'
     and b.id = '00000000-0000-4000-8000-000000000ef2'),
  'The two pins are about 2.5 km apart in one cell, so both rides share one approximate area'
);
select cmp_ok(
  (select extensions.st_distance(mp.meeting_point, r.meeting_area)
   from public.ride_outs r join public.ride_meeting_points mp on mp.ride_out_id = r.id
   where r.id = '00000000-0000-4000-8000-000000000ef1'),
  '>', 1100::double precision,
  '...which is more than 1.1 km from A''s pin'
);

-- ---------- a non-member's distances never depend on the pin ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000eb1", "role": "authenticated"}';

-- 81 positions over about 90 × 70 km around the cell.
select is(
  (select count(*)::int
   from generate_series(-4, 4) i
   cross join generate_series(-4, 4) j
   cross join lateral (select 56.9 + i * 0.1 as lat, 24.4 + j * 0.15 as lng) pos
   where (select f.distance_km from public.nearby_ride_outs(pos.lat, pos.lng, 100) f
          where f.id = '00000000-0000-4000-8000-000000000ef1')
       = (select f.distance_km from public.nearby_ride_outs(pos.lat, pos.lng, 100) f
          where f.id = '00000000-0000-4000-8000-000000000ef2')),
  81,
  'From 81 positions around them, the feed gives a non-member the same distance to both rides'
);
select is(
  (select count(*)::int
   from generate_series(-4, 4) i
   cross join generate_series(-4, 4) j
   cross join (values (1), (2), (5), (10), (25), (50)) radius (km)
   cross join lateral (select 56.9 + i * 0.1 as lat, 24.4 + j * 0.15 as lng) pos
   where exists (select 1 from public.nearby_ride_outs(pos.lat, pos.lng, radius.km) f
                 where f.id = '00000000-0000-4000-8000-000000000ef1')
      <> exists (select 1 from public.nearby_ride_outs(pos.lat, pos.lng, radius.km) f
                 where f.id = '00000000-0000-4000-8000-000000000ef2')),
  0,
  '...and at every radius from 1 to 50 km finds both rides or neither'
);
select is_empty(
  $$ select 1 from public.nearby_ride_outs(
       current_setting('f.pin_lat')::double precision, current_setting('f.pin_lng')::double precision, 1) $$,
  'Standing on A''s exact pin, a non-member finds neither ride within 1 km: the radius counts from the area'
);
select is(
  (select count(*)::int from public.nearby_ride_outs(
     current_setting('f.mid_lat')::double precision, current_setting('f.mid_lng')::double precision, 1)),
  2,
  '...while from the middle of the cell both are within 1 km'
);
select is(
  (select count(*)::int
   from generate_series(-4, 4) i
   cross join generate_series(-4, 4) j
   cross join lateral (select 56.9 + i * 0.1 as lat, 24.4 + j * 0.15 as lng) pos
   where (select p.distance_km from public.ride_out('00000000-0000-4000-8000-000000000ef1', pos.lat, pos.lng) p)
       = (select p.distance_km from public.ride_out('00000000-0000-4000-8000-000000000ef2', pos.lat, pos.lng) p)),
  81,
  'A ride''s page gives a non-member the same distances to both rides too'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000ed1", "role": "authenticated"}';
select results_eq(
  $$ select distance_km::text, meeting_name
     from public.ride_out('00000000-0000-4000-8000-000000000ef1',
       current_setting('f.pin_lat')::double precision, current_setting('f.pin_lng')::double precision) $$,
  $$ values (current_setting('f.pin_km'), 'North-east corner'::text) $$,
  'A member gets the exact meeting point, and the distance from the area like everyone'
);

-- ---------- bikes follow Privacy › My bikes ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000eb1", "role": "authenticated"}';
select is(
  (select leader_bike_model from public.ride_out('00000000-0000-4000-8000-000000000ef1')),
  null::text,
  'With My bikes on only me (the default), L''s bike isn''t on her ride''s card for a stranger'
);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000ec1", "role": "authenticated"}';
select is(
  (select leader_bike_model from public.ride_out('00000000-0000-4000-8000-000000000ef1')),
  null::text,
  '...nor for her friend'
);

reset role;
update public.profiles set bikes_visibility = 'kin' where id = '00000000-0000-4000-8000-000000000ea1';
set local role authenticated;

select is(
  (select leader_bike_model from public.ride_out('00000000-0000-4000-8000-000000000ef1')),
  'Honda Africa Twin',
  'With friends, her friend sees it'
);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000eb1", "role": "authenticated"}';
select is(
  (select leader_bike_model from public.ride_out('00000000-0000-4000-8000-000000000ef1')),
  null::text,
  '...and a stranger still doesn''t'
);

reset role;
update public.profiles set bikes_visibility = 'everyone' where id = '00000000-0000-4000-8000-000000000ea1';
set local role authenticated;

select is(
  (select leader_bike_model from public.ride_out('00000000-0000-4000-8000-000000000ef1')),
  'Honda Africa Twin',
  'With everyone, a rider who sees the ride sees it'
);
select is(
  (select f.leader_bike_model from public.nearby_ride_outs(56.9, 24.4) f
   where f.id = '00000000-0000-4000-8000-000000000ef2'),
  'Honda Africa Twin',
  '...in the feed too'
);

-- ---------- the rider list ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000ea1", "role": "authenticated"}';
select results_eq(
  $$ select display_name, bike_model, is_kin
     from public.ride_out_members('00000000-0000-4000-8000-000000000ef1') order by display_name $$,
  $$ values ('Jēkabs'::text, null::text, false), ('Kaspars'::text, null::text, true) $$,
  'The leader''s list: J''s bike hidden by his My bikes; K marked as her friend'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000ed1", "role": "authenticated"}';
select is(
  (select bike_model from public.ride_out_members('00000000-0000-4000-8000-000000000ef1')
   where rider_id = '00000000-0000-4000-8000-000000000ed1'),
  'Triumph Tiger 900',
  'J sees his own bike for the ride'
);

reset role;
update public.profiles set bikes_visibility = 'everyone' where id = '00000000-0000-4000-8000-000000000ed1';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000ea1", "role": "authenticated"}';
select is(
  (select bike_model from public.ride_out_members('00000000-0000-4000-8000-000000000ef1')
   where rider_id = '00000000-0000-4000-8000-000000000ed1'),
  'Triumph Tiger 900',
  'Once J shows his bikes to everyone, the leader sees it too'
);

-- ---------- random ids ----------
select ok(
  set_config('f.posted', public.post_ride_out(
    'Talsi', now() + interval '3 days', 'Babīte fuel', 56.958, 23.905, 'everyone'
  )::text, true) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  'A posted ride gets a random (version 4) UUID'
);

-- ---------- the link preview ----------
reset role;
set local role anon;
select results_eq(
  $$ select leader_first_name, kind, returns_at
     from public.public_ride_out('00000000-0000-4000-8000-000000000ef1') $$,
  $$ values (null::text, 'short'::text, now() + interval '1 day 8 hours') $$,
  'The preview has no name while L is findable only by @handle or link (the default); kind and planned end'
);

reset role;
update public.profiles set findable_by = 'everyone' where id = '00000000-0000-4000-8000-000000000ea1';
set local role anon;
select is(
  (select leader_first_name from public.public_ride_out('00000000-0000-4000-8000-000000000ef1')),
  'Līga',
  '...her first name once she is findable by name'
);

reset role;
update public.profiles set findable_by = 'nobody' where id = '00000000-0000-4000-8000-000000000ea1';
set local role anon;
select is(
  (select leader_first_name from public.public_ride_out('00000000-0000-4000-8000-000000000ef1')),
  null::text,
  '...and none when nobody may find her'
);

reset role;
select * from finish();
rollback;
