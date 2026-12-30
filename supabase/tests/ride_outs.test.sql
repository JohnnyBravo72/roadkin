-- Ride-out tables and read rules (M2.2): who sees which ride, the exact meeting point and which
-- members; the approximate area; the feed, ride page, my rides and the public preview.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout.
--
-- Riders (profiles private unless said):
--   L  Laura Liepa, leads every ride below except M's      K  Kārlis, L's Kin
--   J  Jānis, joined L's rides                              Jp Pēteris, public (findable by
--                                                            everyone), joined Kolka
--   Jk Ilze, joined Kolka, Kin of S                         Rq Rūta, requested L's base rides
--   De Dace, declined on them                               Le Edgars, left them
--   S  Sandis, a stranger                                   M  Māris, leads two rides of his own
-- L's base rides: Sigulda (kin), Cēsis (nearby), Kolka (everyone), all meeting near Riga.
-- L's other rides: Talsi (cancelled), Tukums (left 1 h ago), Kuldīga (left 13 h ago).
-- M's rides: Jūrmala (nearby, left 20 min ago, near Riga), Pāvilosta (nearby, Liepāja, far).
begin;

create extension if not exists pgtap with schema extensions;

select plan(93);

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.ride_outs'::regclass),
  'Row Level Security is on for ride_outs'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.ride_meeting_points'::regclass),
  'Row Level Security is on for ride_meeting_points'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.ride_members'::regclass),
  'Row Level Security is on for ride_members'
);
select ok(
  (
    select bool_and(not prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'public.nearby_ride_outs(double precision, double precision, integer)'::regprocedure,
      'public.ride_out(uuid, double precision, double precision)'::regprocedure,
      'public.my_ride_outs()'::regprocedure,
      'public.ride_out_members(uuid)'::regprocedure,
      'private.ride_out_cards(uuid[], double precision, double precision)'::regprocedure
    )
  ),
  'The read functions run with the rider''s own rights (the read rules decide), empty search_path'
);
select ok(
  (
    select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'public.public_ride_out(uuid)'::regprocedure,
      'private.can_see_ride_out(uuid)'::regprocedure,
      'private.leads_ride_out(uuid)'::regprocedure,
      'private.joined_ride_out(uuid)'::regprocedure,
      'private.sees_meeting_point(uuid)'::regprocedure,
      'private.ride_joined_count(uuid)'::regprocedure,
      'private.ride_shows_profile(uuid)'::regprocedure
    )
  ),
  'The public preview and the visibility helpers are SECURITY DEFINER with an empty search_path'
);
select ok(
  not exists (
    select 1
    from unnest(array['public.ride_outs', 'public.ride_meeting_points', 'public.ride_members']) t,
         unnest(array['insert', 'update', 'delete', 'truncate']) priv,
         unnest(array['anon', 'authenticated']) r
    where has_table_privilege(r, t, priv)
  ),
  'No rider or visitor may insert, update or delete ride-out rows directly'
);
select ok(
  not has_table_privilege('anon', 'public.ride_outs', 'select')
  and not has_table_privilege('anon', 'public.ride_meeting_points', 'select')
  and not has_table_privilege('anon', 'public.ride_members', 'select'),
  'Visitors who are not signed in cannot read the ride-out tables'
);
select is(
  (
    select count(*)::int
    from pg_proc, unnest(proargnames) n
    where oid = 'public.public_ride_out(uuid)'::regprocedure and n like 'meeting%'
  ),
  0,
  'The public preview has no meeting point columns'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000002a1', 'l@example.test', '{"full_name": "Laura Liepa"}'),
  ('00000000-0000-4000-8000-0000000002b1', 'k@example.test', '{"full_name": "Kārlis Kalniņš"}'),
  ('00000000-0000-4000-8000-0000000002c1', 'j@example.test', '{"full_name": "Jānis Bērziņš"}'),
  ('00000000-0000-4000-8000-0000000002c2', 'jp@example.test', '{"full_name": "Pēteris Ozols"}'),
  ('00000000-0000-4000-8000-0000000002c3', 'jk@example.test', '{"full_name": "Ilze Kalna"}'),
  ('00000000-0000-4000-8000-0000000002d1', 'rq@example.test', '{"full_name": "Rūta"}'),
  ('00000000-0000-4000-8000-0000000002d2', 'de@example.test', '{"full_name": "Dace"}'),
  ('00000000-0000-4000-8000-0000000002d3', 'le@example.test', '{"full_name": "Edgars"}'),
  ('00000000-0000-4000-8000-0000000002e1', 's@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-0000000002f1', 'm@example.test', '{"full_name": "Māris Vītols"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

insert into public.bikes (owner_id, model) values ('00000000-0000-4000-8000-0000000002a1', 'Ténéré 700');
-- Public and findable by everyone, so listed to every rider (M2.4).
update public.profiles set profile_visibility = 'public', findable_by = 'everyone'
where id = '00000000-0000-4000-8000-0000000002c2';

insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  ('00000000-0000-4000-8000-0000000002a1', '00000000-0000-4000-8000-0000000002b1', 'accepted', now()),
  ('00000000-0000-4000-8000-0000000002e1', '00000000-0000-4000-8000-0000000002c3', 'accepted', now());

insert into public.ride_outs
  (id, leader_id, destination_name, departs_at, visibility, status, cancelled_at)
values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-0000000002a1',
   'Sigulda', now() + interval '1 day', 'kin', 'open', null),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-0000000002a1',
   'Cēsis', now() + interval '2 days', 'nearby', 'open', null),
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-0000000002a1',
   'Kolka', now() + interval '3 days', 'everyone', 'open', null),
  ('00000000-0000-4000-8000-000000000304', '00000000-0000-4000-8000-0000000002a1',
   'Talsi', now() + interval '1 day 1 hour', 'everyone', 'cancelled', now()),
  ('00000000-0000-4000-8000-000000000305', '00000000-0000-4000-8000-0000000002a1',
   'Tukums', now() - interval '1 hour', 'everyone', 'open', null),
  ('00000000-0000-4000-8000-000000000306', '00000000-0000-4000-8000-0000000002a1',
   'Kuldīga', now() - interval '13 hours', 'everyone', 'open', null),
  ('00000000-0000-4000-8000-000000000307', '00000000-0000-4000-8000-0000000002f1',
   'Jūrmala', now() - interval '20 minutes', 'nearby', 'open', null),
  ('00000000-0000-4000-8000-000000000308', '00000000-0000-4000-8000-0000000002f1',
   'Pāvilosta', now() + interval '1 day', 'nearby', 'open', null);

insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select v.id::uuid, v.name,
       extensions.st_setsrid(extensions.st_makepoint(v.lng, v.lat), 4326)::extensions.geography
from (values
  ('00000000-0000-4000-8000-000000000301', 'Ulbroka fuel', 56.9365, 24.2853),
  ('00000000-0000-4000-8000-000000000302', 'Ādaži fuel', 57.0745, 24.3237),
  ('00000000-0000-4000-8000-000000000303', 'Ķekava fuel', 56.8285, 24.2300),
  ('00000000-0000-4000-8000-000000000304', 'Babīte fuel', 56.9580, 23.9050),
  ('00000000-0000-4000-8000-000000000305', 'Mārupe fuel', 56.9060, 24.0500),
  ('00000000-0000-4000-8000-000000000306', 'Olaine fuel', 56.7850, 23.9380),
  ('00000000-0000-4000-8000-000000000307', 'Salaspils fuel', 56.8610, 24.3490),
  ('00000000-0000-4000-8000-000000000308', 'Liepāja fuel', 56.5110, 21.0136)
) as v (id, name, lat, lng);

-- J joined all of L's rides; Rq, De and Le asked to join the base rides; Jp and Jk joined Kolka.
insert into public.ride_members (ride_out_id, user_id, status, decided_at)
select r.id, '00000000-0000-4000-8000-0000000002c1', 'joined', now()
from public.ride_outs r where r.leader_id = '00000000-0000-4000-8000-0000000002a1';

insert into public.ride_members (ride_out_id, user_id, status, decided_at)
select r.id, s.user_id::uuid, s.status, case when s.status = 'requested' then null else now() end
from public.ride_outs r
cross join (values
  ('00000000-0000-4000-8000-0000000002d1', 'requested'),
  ('00000000-0000-4000-8000-0000000002d2', 'declined'),
  ('00000000-0000-4000-8000-0000000002d3', 'left')
) as s (user_id, status)
where r.destination_name in ('Sigulda', 'Cēsis', 'Kolka');

insert into public.ride_members (ride_out_id, user_id, status, decided_at) values
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-0000000002c2', 'joined', now()),
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-0000000002c3', 'joined', now());

-- What the feed should say about Kolka to a reader in Riga, worked out from the area.
select set_config('ride.kolka_km', (
  select round(extensions.st_distance(
    r.meeting_area,
    extensions.st_setsrid(extensions.st_makepoint(24.1052, 56.9496), 4326)::extensions.geography
  ) / 1000)::integer::text
  from public.ride_outs r where r.destination_name = 'Kolka'
), true);
select set_config('ride.kolka_area', (
  select round(extensions.st_y(r.meeting_area::extensions.geometry)::numeric, 6)::text || ','
      || round(extensions.st_x(r.meeting_area::extensions.geometry)::numeric, 6)::text
  from public.ride_outs r where r.destination_name = 'Kolka'
), true);

-- ---------- the approximate area ----------
select is(
  (
    select count(*)::int
    from public.ride_outs r
    join public.ride_meeting_points mp on mp.ride_out_id = r.id
    where r.meeting_area::text = private.meeting_area(mp.meeting_point)::text
  ),
  8,
  'Every ride''s meeting_area is its meeting point snapped by the database'
);
select cmp_ok(
  (
    select max(extensions.st_distance(p.point, private.meeting_area(p.point)))
    from generate_series(0, 50) i
    cross join generate_series(0, 50) j
    cross join lateral (
      select extensions.st_setsrid(
        extensions.st_makepoint(21.0 + j * 0.1, 55.7 + i * 0.04), 4326
      )::extensions.geography as point
    ) p
  ),
  '<',
  1500::double precision,
  'Across Latvia, the area is never more than 1.5 km from the exact point'
);

-- The centre of Ķekava's cell, and points around it in the same cell.
select set_config('ride.cell', (
  select private.meeting_area(meeting_point)::text
  from public.ride_meeting_points where meeting_name = 'Ķekava fuel'
), true);
select is(
  (
    select count(distinct private.meeting_area(
      extensions.st_setsrid(extensions.st_makepoint(
        extensions.st_x(c::extensions.geometry) + d.lng,
        extensions.st_y(c::extensions.geometry) + d.lat
      ), 4326)::extensions.geography
    )::text)::int
    from (select current_setting('ride.cell')::extensions.geography as c) cell,
         (values (0.0, 0.0), (0.005, 0.008), (-0.005, -0.008), (0.008, -0.015)) as d (lat, lng)
  ),
  1,
  'Points in the same cell all get the same area'
);
select ok(
  (
    select extensions.st_distance(c, private.meeting_area(
             extensions.st_setsrid(extensions.st_makepoint(
               extensions.st_x(c::extensions.geometry),
               extensions.st_y(c::extensions.geometry) + 0.018
             ), 4326)::extensions.geography)) between 1950 and 2050
       and extensions.st_distance(c, private.meeting_area(
             extensions.st_setsrid(extensions.st_makepoint(
               extensions.st_x(c::extensions.geometry) + 0.033,
               extensions.st_y(c::extensions.geometry)
             ), 4326)::extensions.geography)) between 1950 and 2050
    from (select current_setting('ride.cell')::extensions.geography as c) cell
  ),
  'Cells are about 2 km: the next cell north and the next cell east are 2 km away'
);

update public.ride_meeting_points
set meeting_point = extensions.st_setsrid(extensions.st_makepoint(24.1052, 56.9496), 4326)
where meeting_name = 'Ķekava fuel';
select is(
  (select meeting_area::text from public.ride_outs where destination_name = 'Kolka'),
  private.meeting_area(
    extensions.st_setsrid(extensions.st_makepoint(24.1052, 56.9496), 4326)::extensions.geography
  )::text,
  'Moving the meeting point moves the area'
);
update public.ride_meeting_points
set meeting_point = extensions.st_setsrid(extensions.st_makepoint(24.2300, 56.8285), 4326)
where meeting_name = 'Ķekava fuel';

-- ---------- who sees which base ride and meeting point ----------
-- Each reader: the visibilities of the base rides they see, then of the meeting points.
set local role authenticated;

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  'The leader sees all three rides'
);
select is(
  (select array_agg(r.visibility order by r.visibility) from public.ride_meeting_points mp
   join public.ride_outs r on r.id = mp.ride_out_id
   where r.destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  '...and all three meeting points'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  'A joined rider sees all three rides'
);
select is(
  (select array_agg(r.visibility order by r.visibility) from public.ride_meeting_points mp
   join public.ride_outs r on r.id = mp.ride_out_id
   where r.destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  '...and all three meeting points'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d1", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  'A rider who asked to join sees all three rides'
);
select is_empty(
  'select 1 from public.ride_meeting_points',
  '...but no meeting point'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d2", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.ride_outs where destination_name in ('Sigulda', 'Cēsis', 'Kolka') $$,
  'A declined rider sees none of the three, as after a block (since M5 task 5, D74)'
);
select is_empty(
  'select 1 from public.ride_meeting_points',
  '...and no meeting point'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d3", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  'A rider who left sees all three rides'
);
select is_empty(
  'select 1 from public.ride_meeting_points',
  '...but no meeting point'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002b1", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'kin', 'nearby'],
  'The leader''s Kin sees all three rides, the Kin ride too'
);
select is_empty(
  'select 1 from public.ride_meeting_points',
  '...but no meeting point until they join (decision F)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'nearby'],
  'Any other signed-in rider sees the nearby and everyone rides, not the Kin ride'
);
select is_empty(
  'select 1 from public.ride_meeting_points',
  '...and no meeting point'
);

reset role;
set local role anon;

select throws_ok('select 1 from public.ride_outs', '42501', null,
  'Visitors who are not signed in cannot read ride_outs');
select throws_ok('select 1 from public.ride_meeting_points', '42501', null,
  '...nor ride_meeting_points');
select throws_ok('select 1 from public.ride_members', '42501', null,
  '...nor ride_members');

reset role;

-- ---------- cancelled and past rides ----------
set local role authenticated;

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select is(
  (select array_agg(destination_name order by departs_at) from public.ride_outs
   where destination_name in ('Talsi', 'Tukums', 'Kuldīga')),
  array['Kuldīga', 'Tukums', 'Talsi'],
  'The leader still sees cancelled and past rides'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select is(
  (select array_agg(destination_name order by departs_at) from public.ride_outs
   where destination_name in ('Talsi', 'Tukums', 'Kuldīga')),
  array['Tukums', 'Talsi'],
  'A joined rider sees a cancelled ride, and a past one until 12 h after departure'
);
select is(
  (select array_agg(r.destination_name order by r.departs_at) from public.ride_meeting_points mp
   join public.ride_outs r on r.id = mp.ride_out_id
   where r.destination_name in ('Talsi', 'Tukums', 'Kuldīga')),
  array['Tukums', 'Talsi'],
  '...with their meeting points'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select is(
  (select array_agg(destination_name order by departs_at) from public.ride_outs
   where destination_name in ('Talsi', 'Tukums', 'Kuldīga', 'Jūrmala', 'Pāvilosta')),
  array['Jūrmala', 'Pāvilosta'],
  'Other riders lose a ride when it is cancelled or 30 min after departure'
);

-- ---------- members before you join (decision J) ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select is(
  (select array_agg(user_id order by user_id) from public.ride_members
   where ride_out_id = '00000000-0000-4000-8000-000000000303'),
  array['00000000-0000-4000-8000-0000000002c2', '00000000-0000-4000-8000-0000000002c3']::uuid[],
  'Before joining, a rider sees only the joined riders whose profiles they can see (public, Kin)'
);
select is_empty(
  $$ select 1 from public.ride_members
     where user_id in ('00000000-0000-4000-8000-0000000002c1', '00000000-0000-4000-8000-0000000002d1',
                       '00000000-0000-4000-8000-0000000002d2', '00000000-0000-4000-8000-0000000002d3') $$,
  '...never a row or id of a private-profile member, nor of requests, declines or leaves'
);
select results_eq(
  $$ select rider_id, display_name, status
     from public.ride_out_members('00000000-0000-4000-8000-000000000303') $$,
  $$ values ('00000000-0000-4000-8000-0000000002c2'::uuid, 'Pēteris Ozols'::text, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002c3'::uuid, 'Ilze Kalna'::text, 'joined'::text) $$,
  'ride_out_members shows them the same two riders'
);
select is(
  (select rider_count from public.ride_out('00000000-0000-4000-8000-000000000303')),
  4,
  '...and rider_count counts everyone (3 joined + the leader), so the app shows "+1 rider"'
);
select is_empty(
  $$ select 1 from public.ride_out_members('00000000-0000-4000-8000-000000000302') $$,
  'On a ride whose only joined rider is private, they see no member at all'
);
select is(
  (select rider_count from public.ride_out('00000000-0000-4000-8000-000000000302')),
  2,
  '...but the count (1 joined + the leader)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002b1", "role": "authenticated"}';
select is(
  (select array_agg(user_id order by user_id) from public.ride_members
   where ride_out_id = '00000000-0000-4000-8000-000000000303'),
  array['00000000-0000-4000-8000-0000000002c2']::uuid[],
  'The leader''s Kin, not joined, sees only the public-profile member'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d1", "role": "authenticated"}';
select results_eq(
  $$ select user_id, status from public.ride_members
     where ride_out_id = '00000000-0000-4000-8000-000000000303' order by user_id $$,
  $$ values ('00000000-0000-4000-8000-0000000002c2'::uuid, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002d1'::uuid, 'requested'::text) $$,
  'A rider who asked to join sees their own request and the public-profile member'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select results_eq(
  $$ select rider_id, display_name, status
     from public.ride_out_members('00000000-0000-4000-8000-000000000303') $$,
  $$ values ('00000000-0000-4000-8000-0000000002c1'::uuid, 'Jānis Bērziņš'::text, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002c2'::uuid, 'Pēteris Ozols'::text, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002c3'::uuid, 'Ilze Kalna'::text, 'joined'::text) $$,
  'A joined rider sees every joined rider by name, private profiles too, but no requests'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select results_eq(
  $$ select rider_id, display_name, status
     from public.ride_out_members('00000000-0000-4000-8000-000000000303') $$,
  $$ values ('00000000-0000-4000-8000-0000000002c1'::uuid, 'Jānis Bērziņš'::text, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002c2'::uuid, 'Pēteris Ozols'::text, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002c3'::uuid, 'Ilze Kalna'::text, 'joined'::text),
            ('00000000-0000-4000-8000-0000000002d1'::uuid, 'Rūta'::text, 'requested'::text),
            ('00000000-0000-4000-8000-0000000002d2'::uuid, 'Dace'::text, 'declined'::text),
            ('00000000-0000-4000-8000-0000000002d3'::uuid, 'Edgars'::text, 'left'::text) $$,
  'The leader sees everyone who asked, by name'
);

-- ---------- profiles that ride-outs show ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select results_eq(
  $$ select display_name from public.profiles
     where id = '00000000-0000-4000-8000-0000000002a1' $$,
  $$ values ('Laura Liepa'::text) $$,
  'A rider who can see a ride sees its leader''s private profile (decision I)'
);
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000002f1' $$,
  '...also of a ride that left less than 30 min ago'
);
select is_empty(
  $$ select 1 from public.profiles
     where id in ('00000000-0000-4000-8000-0000000002c1', '00000000-0000-4000-8000-0000000002d1',
                  '00000000-0000-4000-8000-0000000002d2', '00000000-0000-4000-8000-0000000002d3') $$,
  '...but not the private profiles of its members'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d1", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000002c1' $$,
  'A rider who asked to join doesn''t see a joined rider''s private profile'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000002c3' $$,
  'Joined riders see each other''s private profiles'
);
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000002d1' $$,
  '...but not those of riders who only asked'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select is(
  (select count(*)::int from public.profiles
   where id in ('00000000-0000-4000-8000-0000000002d1', '00000000-0000-4000-8000-0000000002d2',
                '00000000-0000-4000-8000-0000000002d3')),
  3,
  'The leader sees the profiles of riders who asked, were declined or left'
);

-- ---------- the feed ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select results_eq(
  'select destination_name from public.nearby_ride_outs(56.9496, 24.1052)',
  $$ values ('Jūrmala'::text), ('Cēsis'::text), ('Kolka'::text) $$,
  'The feed in Riga: open rides within 50 km, by departure; not Kin-only, cancelled, past or far ones'
);
select is(
  (select count(*)::int from public.nearby_ride_outs(56.9496, 24.1052)
   where meeting_name is not null or meeting_lat is not null or meeting_lng is not null),
  0,
  'The feed never carries a meeting point to riders who haven''t joined'
);
select results_eq(
  $$ select distance_km::text,
            round(area_lat::numeric, 6)::text || ',' || round(area_lng::numeric, 6)::text
     from public.nearby_ride_outs(56.9496, 24.1052) where destination_name = 'Kolka' $$,
  $$ select current_setting('ride.kolka_km'), current_setting('ride.kolka_area') $$,
  'Distance is in whole km from the approximate area, which the card carries'
);
select results_eq(
  $$ select leader_name, leader_bike_model, leader_is_kin, my_role
     from public.nearby_ride_outs(56.9496, 24.1052) where destination_name = 'Cēsis' $$,
  $$ values ('Laura Liepa'::text, null::text, false, null::text) $$,
  'A card shows the leader''s name; their bike only as Privacy › My bikes allows (M5 task 3)'
);
select is_empty(
  'select 1 from public.nearby_ride_outs(56.9496, 24.1052, 5)',
  'A 5 km radius in Riga finds nothing'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002b1", "role": "authenticated"}';
select results_eq(
  'select destination_name, leader_is_kin from public.nearby_ride_outs(56.5110, 21.0136)',
  $$ values ('Sigulda'::text, true), ('Cēsis'::text, true), ('Kolka'::text, true),
            ('Pāvilosta'::text, false) $$,
  'Rides led by the reader''s Kin come first, wherever they meet; then rides within the radius'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select results_eq(
  'select destination_name, my_role from public.nearby_ride_outs(56.9496, 24.1052)',
  $$ values ('Jūrmala'::text, null::text), ('Sigulda'::text, 'joined'::text),
            ('Cēsis'::text, 'joined'::text), ('Kolka'::text, 'joined'::text) $$,
  'A joined rider finds their rides in the feed, marked as joined'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select results_eq(
  'select destination_name from public.nearby_ride_outs(56.9496, 24.1052)',
  $$ values ('Jūrmala'::text) $$,
  'The leader''s own rides are not in their feed'
);
select throws_ok('select * from public.nearby_ride_outs(56.9496, 24.1052, 101)', '22023', null,
  'The radius is at most 100 km');
select throws_ok('select * from public.nearby_ride_outs(56.9496, 24.1052, 0)', '22023', null,
  '...and at least 1 km');
select throws_ok('select * from public.nearby_ride_outs(91, 24.1052)', '22023', null,
  'A position off the globe is refused');

-- ---------- one ride's page ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select results_eq(
  $$ select leader_name, rider_count, meeting_name, meeting_lat, meeting_lng, distance_km
     from public.ride_out('00000000-0000-4000-8000-000000000303') $$,
  $$ values ('Laura Liepa'::text, 4, null::text, null::double precision, null::double precision,
             null::integer) $$,
  'A ride''s page for a rider who hasn''t joined: no meeting point; no distance without a position'
);
select is(
  (select distance_km::text from public.ride_out('00000000-0000-4000-8000-000000000303', 56.9496, 24.1052)),
  current_setting('ride.kolka_km'),
  '...and with a position, the distance from the area'
);
select is_empty(
  $$ select 1 from public.ride_out('00000000-0000-4000-8000-000000000301') $$,
  'A Kin-only ride has no page for riders who aren''t the leader''s Kin'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002b1", "role": "authenticated"}';
select results_eq(
  $$ select destination_name, meeting_name from public.ride_out('00000000-0000-4000-8000-000000000301') $$,
  $$ values ('Sigulda'::text, null::text) $$,
  'The leader''s Kin sees the Kin ride''s page, without the meeting point'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d1", "role": "authenticated"}';
select results_eq(
  $$ select my_role, meeting_name from public.ride_out('00000000-0000-4000-8000-000000000303') $$,
  $$ values ('requested'::text, null::text) $$,
  'A rider who asked sees their request, still without the meeting point'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select results_eq(
  $$ select my_role, meeting_name, round(meeting_lat::numeric, 4), round(meeting_lng::numeric, 4)
     from public.ride_out('00000000-0000-4000-8000-000000000303') $$,
  $$ values ('joined'::text, 'Ķekava fuel'::text, 56.8285, 24.2300) $$,
  'A joined rider gets the meeting name and exact point'
);

-- ---------- my rides ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select results_eq(
  'select destination_name, my_role from public.my_ride_outs()',
  $$ values ('Kuldīga'::text, 'leader'::text), ('Tukums'::text, 'leader'::text),
            ('Sigulda'::text, 'leader'::text), ('Talsi'::text, 'leader'::text),
            ('Cēsis'::text, 'leader'::text), ('Kolka'::text, 'leader'::text) $$,
  'The leader''s rides: all of them, past and cancelled too (for "Ride again")'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002c1", "role": "authenticated"}';
select results_eq(
  'select destination_name, my_role, meeting_name is not null from public.my_ride_outs()',
  $$ values ('Tukums'::text, 'joined'::text, true), ('Sigulda'::text, 'joined'::text, true),
            ('Talsi'::text, 'joined'::text, true), ('Cēsis'::text, 'joined'::text, true),
            ('Kolka'::text, 'joined'::text, true) $$,
  'A joined rider''s rides, with meeting points, until 12 h after departure'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002d1", "role": "authenticated"}';
select results_eq(
  'select destination_name, my_role, meeting_name from public.my_ride_outs()',
  $$ values ('Sigulda'::text, 'requested'::text, null::text),
            ('Cēsis'::text, 'requested'::text, null::text),
            ('Kolka'::text, 'requested'::text, null::text) $$,
  'A rider''s requests, without meeting points'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select is_empty('select 1 from public.my_ride_outs()', 'A stranger has no rides');

-- ---------- writing directly is refused ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002a1", "role": "authenticated"}';
select throws_ok(
  $$ insert into public.ride_outs (leader_id, destination_name, departs_at)
     values ('00000000-0000-4000-8000-0000000002a1', 'Ventspils', now() + interval '1 day') $$,
  '42501', null,
  'A leader cannot insert a ride-out directly (only the M2.3 functions will)'
);
select throws_ok(
  $$ update public.ride_outs set note = 'Changed' where destination_name = 'Kolka' $$,
  '42501', null, '...nor update one'
);
select throws_ok(
  $$ delete from public.ride_outs where destination_name = 'Kolka' $$,
  '42501', null, '...nor delete one'
);
select throws_ok(
  $$ update public.ride_meeting_points set meeting_name = 'Elsewhere' $$,
  '42501', null, '...nor move a meeting point'
);
select throws_ok(
  $$ update public.ride_members set status = 'joined' $$,
  '42501', null, '...nor accept a request directly'
);

reset role;

-- ---------- signed out: the public preview ----------
set local role anon;

select results_eq(
  $$ select leader_first_name, destination_name, rider_count, round(area_lat::numeric, 6)::text
     from public.public_ride_out('00000000-0000-4000-8000-000000000303') $$,
  $$ select null::text, 'Kolka'::text, 4, split_part(current_setting('ride.kolka_area'), ',', 1) $$,
  'A visitor opening an everyone ride''s link sees the approximate card; no name for a leader who isn''t findable by name (M5 task 3)'
);
select is_empty(
  $$ select 1 from public.public_ride_out('00000000-0000-4000-8000-000000000301')
     union all select 1 from public.public_ride_out('00000000-0000-4000-8000-000000000302')
     union all select 1 from public.public_ride_out('00000000-0000-4000-8000-000000000304')
     union all select 1 from public.public_ride_out('00000000-0000-4000-8000-000000000305')
     union all select 1 from public.public_ride_out('00000000-0000-4000-8000-000000000307') $$,
  '...and nothing for Kin or nearby rides, cancelled rides or rides that have left'
);
select throws_ok('select * from public.nearby_ride_outs(56.9496, 24.1052)', '42501', null,
  'Visitors cannot read the feed');
select throws_ok($$ select * from public.ride_out('00000000-0000-4000-8000-000000000303') $$,
  '42501', null, '...nor a ride''s page');
select throws_ok('select * from public.my_ride_outs()', '42501', null, '...nor "my rides"');
select throws_ok($$ select * from public.ride_out_members('00000000-0000-4000-8000-000000000303') $$,
  '42501', null, '...nor a member list');

reset role;

-- ---------- rules the tables keep ----------
select throws_ok(
  $$ insert into public.ride_outs (leader_id, destination_name, departs_at, max_riders)
     values ('00000000-0000-4000-8000-0000000002a1', 'Ventspils', now() + interval '1 day', 16) $$,
  '23514', null, 'A ride-out has at most 15 riders'
);
select throws_ok(
  $$ insert into public.ride_outs (leader_id, destination_name, departs_at, pace)
     values ('00000000-0000-4000-8000-0000000002a1', 'Ventspils', now() + interval '1 day', 'fast') $$,
  '23514', null, 'Pace is chill, steady or spirited (never a speed, RK-150)'
);
select throws_ok(
  $$ insert into public.ride_outs (leader_id, destination_name, departs_at)
     values ('00000000-0000-4000-8000-0000000002a1', ' ', now() + interval '1 day') $$,
  '23514', null, 'A destination is needed'
);
select throws_ok(
  $$ insert into public.ride_members (ride_out_id, user_id, status)
     values ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-0000000002a1', 'joined') $$,
  '23514', null, 'The leader is never a member of their own ride'
);

-- ---------- Kin ended ----------
delete from public.kin_links
where requester_id = '00000000-0000-4000-8000-0000000002a1'
  and addressee_id = '00000000-0000-4000-8000-0000000002b1';

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002b1", "role": "authenticated"}';
select is(
  (select array_agg(visibility order by visibility) from public.ride_outs
   where destination_name in ('Sigulda', 'Cēsis', 'Kolka')),
  array['everyone', 'nearby'],
  'Once no longer Kin, a rider loses the Kin ride'
);
select results_eq(
  'select destination_name from public.nearby_ride_outs(56.5110, 21.0136)',
  $$ values ('Pāvilosta'::text) $$,
  '...and the former Kin''s rides are no longer first in their feed'
);
reset role;

-- ---------- deleted accounts ----------
delete from auth.users where id = '00000000-0000-4000-8000-0000000002e1';

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000002e1", "role": "authenticated"}';
select is_empty('select 1 from public.ride_outs', 'A deleted account''s last token sees no ride-out');
select is_empty('select 1 from public.nearby_ride_outs(56.9496, 24.1052)', '...and an empty feed');
reset role;

insert into public.ride_members (ride_out_id, user_id, status) values
  ('00000000-0000-4000-8000-000000000308', '00000000-0000-4000-8000-0000000002d1', 'requested');
delete from auth.users where id = '00000000-0000-4000-8000-0000000002f1';
select is(
  (select count(*)::int from public.ride_outs where leader_id = '00000000-0000-4000-8000-0000000002f1')
  + (select count(*)::int from public.ride_meeting_points
     where ride_out_id in ('00000000-0000-4000-8000-000000000307', '00000000-0000-4000-8000-000000000308'))
  + (select count(*)::int from public.ride_members
     where ride_out_id in ('00000000-0000-4000-8000-000000000307', '00000000-0000-4000-8000-000000000308')),
  0,
  'Deleting a leader''s account deletes their rides, meeting points and members'
);

delete from auth.users where id = '00000000-0000-4000-8000-0000000002c1';
select is(
  (select count(*)::int from public.ride_members where user_id = '00000000-0000-4000-8000-0000000002c1'),
  0,
  'Deleting a rider''s account deletes their member rows'
);

select * from finish();
rollback;
