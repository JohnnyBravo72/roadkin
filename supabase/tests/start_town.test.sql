-- The town a ride-out starts in or near (D73, RK-249): migration *_ride_out_start_town.sql.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout.
--
-- Riders (ids 0fxx, which no other test file uses): L and M lead rides, S is a stranger.
begin;

create extension if not exists pgtap with schema extensions;

select plan(30);

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'private.towns'::regclass)
  and not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.towns', p)
  ),
  'The town list has RLS on, and no rider or visitor can read or write it'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'private.start_town_at(extensions.geography, text)'::regprocedure,
      'private.pick_start_town(uuid, text)'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  '...nor call its functions'
);
select results_eq(
  $$ select country, count(*)::int from private.towns group by country order by country $$,
  $$ values ('EE'::text, 52), ('LT'::text, 79), ('LV'::text, 65) $$,
  '196 towns in three countries'
);

-- ---------- in or near ----------
-- src/features/rideOut/startTown.test.ts reads these places from this file and checks that the
-- app says the same: keep one place per line, as (place, lat, lng, town, near).
create temporary table places (place text, lat double precision, lng double precision, town text, near boolean);
insert into places values
  ('Ogre, the middle', 56.8162, 24.6140, 'Ogre', false),
  ('Ogre, the eastern edge', 56.8050, 24.6500, 'Ogre', false),
  ('Ikšķile', 56.8340, 24.4967, 'Ikšķile', false),
  ('Ulbroka', 56.9365, 24.2853, 'Ulbroka', false),
  ('Rīga, Teika', 56.9750, 24.1900, 'Rīga', false),
  ('Rīga, the airport', 56.9236, 23.9710, 'Rīga', false),
  ('Mārupe, inside Rīga''s circle', 56.9050, 24.0500, 'Mārupe', false),
  ('Baloži, inside Rīga''s circle', 56.8760, 24.1170, 'Baloži', false),
  ('Jūrmala, Bulduri', 56.9800, 23.8550, 'Jūrmala', false),
  ('Jūrmala, Ķemeri', 56.9400, 23.4900, 'Jūrmala', true),
  ('Roja', 57.5010, 22.8010, 'Talsi', true),
  ('Kolka, not Kuressaare across the sea', 57.7480, 22.5890, 'Talsi', true),
  ('Mazsalaca', 57.8630, 25.0540, 'Rūjiena', true),
  ('Aglona', 56.1330, 27.0100, 'Preiļi', true),
  ('Zilupe', 56.3860, 28.1200, 'Ludza', true),
  ('Valka, not Valga', 57.7750, 26.0100, 'Valka', false),
  ('Vilnius', 54.6870, 25.2800, 'Vilnius', false),
  ('Tallinn', 59.4370, 24.7540, 'Tallinn', false);

select is_empty(
  $$ select p.place, p.town, p.near, s.town, s.near
     from places p
     left join lateral private.start_town_at(private.meeting_area(
       extensions.st_setsrid(extensions.st_makepoint(p.lng, p.lat), 4326)::extensions.geography
     )) s on true
     where s.town is distinct from p.town or s.near is distinct from p.near $$,
  'Each of these places starts in or near the town it should'
);
select is_empty(
  $$ select s.town
     from (values (52.52, 13.405), (-56.9, -155.9), (0, 0)) v (lat, lng)
     cross join lateral private.start_town_at(
       extensions.st_setsrid(extensions.st_makepoint(v.lng, v.lat), 4326)::extensions.geography
     ) s $$,
  'No town within 80 km: none (Berlin, the other side of the world, the Gulf of Guinea)'
);

-- ---------- nothing the app on riders' phones reads or sends has gone ----------
select is(
  (select array_agg(a.attname::text order by a.attnum)
   from pg_attribute a
   where a.attrelid = (select typrelid from pg_type where oid = 'public.ride_out_card'::regtype)
     and not a.attisdropped),
  array['id', 'leader_id', 'leader_name', 'leader_avatar_path', 'leader_bike_model', 'leader_is_kin',
    'destination_name', 'departs_at', 'pace', 'max_riders', 'rider_count', 'learners_welcome', 'note',
    'visibility', 'status', 'cancelled_at', 'plan_changed_at', 'area_lat', 'area_lng', 'distance_km',
    'my_role', 'my_plan_confirmed_at', 'meeting_name', 'meeting_lat', 'meeting_lng', 'kind',
    'returns_at', 'start_town', 'start_town_near'],
  'A ride''s card has every field 0.5.10 reads, in the same order, and the town after them'
);
select is(
  (select proargnames from pg_proc where oid = 'public.public_ride_out(uuid)'::regprocedure),
  array['ride_id', 'id', 'leader_first_name', 'destination_name', 'departs_at', 'pace', 'max_riders',
    'rider_count', 'learners_welcome', 'note', 'area_lat', 'area_lng', 'kind', 'returns_at',
    'start_town', 'start_town_near'],
  '...and so has the link preview'
);
select is(
  (select array_agg(proname || ' ' || pronargs || ' ' || pronargdefaults order by proname)
   from pg_proc
   where pronamespace = 'public'::regnamespace
     and proname in ('post_ride_out', 'move_meeting_point', 'public_ride_out')),
  -- post_ride_out: 15 since group rides (task 10) added the group, also one that can be left out.
  array['move_meeting_point 5 1', 'post_ride_out 15 10', 'public_ride_out 1 0'],
  'One version of each function, and only the town was added, as an argument that can be left out'
);
select ok(
  has_function_privilege('anon', 'public.public_ride_out(uuid)', 'execute')
  and not has_function_privilege('anon',
    'public.post_ride_out(text, timestamptz, text, double precision, double precision, text, text, integer, boolean, text, text, timestamptz, uuid, text, uuid)', 'execute')
  and not has_function_privilege('anon',
    'public.move_meeting_point(uuid, text, double precision, double precision, text)', 'execute'),
  'Visitors can still open the link preview, and neither post nor move'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000fa1', 'tl@example.test', '{"full_name": "Līga"}'),
  ('00000000-0000-4000-8000-000000000fb1', 'tm@example.test', '{"full_name": "Mārtiņš"}'),
  ('00000000-0000-4000-8000-000000000fc1', 'ts@example.test', '{"full_name": "Sandra"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- ---------- 0.5.10 posts a ride ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000fa1", "role": "authenticated"}';

-- The arguments exactly as 0.5.10 names and sends them.
select lives_ok(
  $$ select set_config('t.old', public.post_ride_out(
       destination_name => 'Kolka', departs_at => now() + interval '1 day',
       meeting_name => 'Circle K', meeting_lat => 56.8162, meeting_lng => 24.6140,
       visibility => 'everyone', pace => 'steady', max_riders => 6, learners_welcome => false,
       note => null, kind => 'short', returns_at => null, bike_id => null)::text, true) $$,
  'The app without the town still posts a ride'
);
select results_eq(
  $$ select start_town, start_town_near, meeting_name
     from public.ride_out(current_setting('t.old')::uuid) $$,
  $$ values ('Ogre'::text, false, 'Circle K'::text) $$,
  '...and the ride starts in the town worked out for it'
);

-- ---------- who sees what ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000fc1", "role": "authenticated"}';
select results_eq(
  $$ select start_town, start_town_near, meeting_name, meeting_lat, meeting_lng
     from public.ride_out(current_setting('t.old')::uuid) $$,
  $$ values ('Ogre'::text, false, null::text, null::double precision, null::double precision) $$,
  'A stranger who sees the ride sees its town, and neither the place''s name nor the pin'
);
select results_eq(
  $$ select f.start_town, f.meeting_name from public.nearby_ride_outs(56.8, 24.6) f
     where f.id = current_setting('t.old')::uuid $$,
  $$ values ('Ogre'::text, null::text) $$,
  '...in the feed too'
);
select is_empty(
  $$ select 1 from public.ride_meeting_points where ride_out_id = current_setting('t.old')::uuid $$,
  '...and the meeting point''s own table still gives them nothing'
);
select lives_ok(
  $$ select public.request_to_join(current_setting('t.old')::uuid) $$,
  'She asks to join'
);
select results_eq(
  $$ select my_role, start_town, meeting_name from public.ride_out(current_setting('t.old')::uuid) $$,
  $$ values ('requested'::text, 'Ogre'::text, null::text) $$,
  '...and while she waits still sees only the town'
);

reset role;
set local role anon;
select results_eq(
  $$ select start_town, start_town_near from public.public_ride_out(current_setting('t.old')::uuid) $$,
  $$ values ('Ogre'::text, false) $$,
  'A visitor with the link sees the town'
);

-- ---------- the leader's pick ----------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000fb1", "role": "authenticated"}';
select lives_ok(
  $$ select
       set_config('t.pick', public.post_ride_out('Cēsis', now() + interval '1 day', 'Circle K',
         56.8162, 24.6140, start_town => 'Ikšķile')::text, true),
       set_config('t.text', public.post_ride_out('Cēsis', now() + interval '2 days', 'Circle K',
         56.8162, 24.6140, start_town => 'Circle K, Brīvības 1')::text, true),
       set_config('t.far', public.post_ride_out('Cēsis', now() + interval '3 days', 'Circle K',
         56.8162, 24.6140, start_town => 'Vilnius')::text, true) $$,
  'A leader posts three rides from Ogre, each with a town of their own'
);
select results_eq(
  $$ select start_town, start_town_near from public.ride_out(current_setting('t.pick')::uuid) $$,
  $$ values ('Ikšķile'::text, true) $$,
  'Another town nearby: near it, which is worked out here'
);
select results_eq(
  $$ select start_town, start_town_near from public.ride_out(current_setting('t.text')::uuid)
     union all
     select start_town, start_town_near from public.ride_out(current_setting('t.far')::uuid) $$,
  $$ values ('Ogre'::text, false), ('Ogre'::text, false) $$,
  'A text that isn''t a town, or a town too far away, is ignored'
);

select lives_ok(
  $$ select public.move_meeting_point(ride_id => current_setting('t.pick')::uuid,
       meeting_name => 'Circle K, the car park', meeting_lat => 56.8162, meeting_lng => 24.6140) $$,
  'The app without the town renames the place'
);
select results_eq(
  $$ select meeting_name, start_town, plan_changed_at from public.ride_out(current_setting('t.pick')::uuid) $$,
  $$ values ('Circle K, the car park'::text, 'Ikšķile'::text, null::timestamptz) $$,
  '...and the leader''s pick stays'
);
select lives_ok(
  $$ select public.move_meeting_point(current_setting('t.pick')::uuid, 'Circle K, the car park',
       56.8162, 24.6140, 'Ķegums') $$,
  'The leader picks another town without moving the pin'
);
select results_eq(
  $$ select start_town, start_town_near, plan_changed_at
     from public.ride_out(current_setting('t.pick')::uuid) $$,
  $$ values ('Ķegums'::text, true, null::timestamptz) $$,
  '...which is no plan change: nobody has to tap Got it'
);
select lives_ok(
  $$ select public.move_meeting_point(ride_id => current_setting('t.pick')::uuid,
       meeting_name => 'Talsi fuel', meeting_lat => 57.2447, meeting_lng => 22.5867) $$,
  'The app without the town moves the pin to Talsi'
);
select results_eq(
  $$ select start_town, start_town_near, plan_changed_at is not null
     from public.ride_out(current_setting('t.pick')::uuid) $$,
  $$ values ('Talsi'::text, false, true) $$,
  '...and the town follows it, with a plan change as before'
);
select throws_ok(
  $$ update public.ride_outs set start_town = 'Rīga' where id = current_setting('t.pick')::uuid $$,
  '42501',
  null,
  'Nobody writes the town into the table directly'
);

-- ---------- far from every town ----------
select lives_ok(
  $$ select public.move_meeting_point(current_setting('t.pick')::uuid, 'Berlin fuel', 52.52, 13.405, 'Rīga') $$,
  'A meeting point far from every town in the list can still be saved'
);
select results_eq(
  $$ select start_town, start_town_near from public.ride_out(current_setting('t.pick')::uuid) $$,
  $$ values (null::text, null::boolean) $$,
  '...without a town'
);

-- ---------- rides from before the migration ----------
reset role;
update public.ride_outs set start_town = null, start_town_near = null
where id = current_setting('t.old')::uuid;
-- The migration's own statement.
update public.ride_outs r
set (start_town, start_town_near) = (
  select s.town, s.near from private.start_town_at(r.meeting_area) s
)
where r.meeting_area is not null;
select results_eq(
  $$ select start_town, start_town_near from public.ride_outs where id = current_setting('t.old')::uuid $$,
  $$ values ('Ogre'::text, false) $$,
  'A ride posted before the migration gets its town'
);

select * from finish();
rollback;
