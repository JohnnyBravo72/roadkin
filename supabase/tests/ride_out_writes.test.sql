-- Writing ride-outs (M2.3): posting and its limits, joining and capacity, answering requests,
-- removing a rider, leaving, plan changes and "Got it", editing and cancelling.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout. The races (two riders
-- taking the last place, two posts at the same moment) need two connections: see
-- ride_outs_races.test.sql.
--
-- Riders (profiles private): L Liene leads; K Kristīne and K2 Kaspars are L's Kin; S Sergejs,
-- T Toms and U Una are strangers. Ride ids are kept with set_config('w.<name>', …).
--   r1 Sigulda: kin, 2 riders (the leader + 1)      r2 Cēsis: nearby, 3 riders
--   r3 Kolka: everyone, 15 riders
-- Rides inserted directly (already left): Tukums 1 h ago (K joined), Kuldīga 13 h ago, Jūrmala
-- 10 min ago.
begin;

create extension if not exists pgtap with schema extensions;

select plan(91);

-- ---------- structure ----------
select ok(
  (
    select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'public.post_ride_out(text, timestamptz, text, double precision, double precision, text, text, integer, boolean, text, text, timestamptz, uuid, text, uuid)'::regprocedure,
      'public.update_ride_out(uuid, text, timestamptz, text, text, integer, boolean, text, text, timestamptz, uuid)'::regprocedure,
      'public.move_meeting_point(uuid, text, double precision, double precision, text)'::regprocedure,
      'public.cancel_ride_out(uuid)'::regprocedure,
      'public.answer_request(uuid, uuid, boolean)'::regprocedure,
      'public.remove_rider(uuid, uuid)'::regprocedure,
      'public.request_to_join(uuid, uuid)'::regprocedure,
      'public.leave_ride_out(uuid)'::regprocedure,
      'public.confirm_plan(uuid)'::regprocedure
    )
  ),
  'The write functions are SECURITY DEFINER with an empty search_path'
);
select ok(
  not exists (
    select 1
    from unnest(array[
      'public.post_ride_out(text, timestamptz, text, double precision, double precision, text, text, integer, boolean, text, text, timestamptz, uuid, text, uuid)',
      'public.update_ride_out(uuid, text, timestamptz, text, text, integer, boolean, text, text, timestamptz, uuid)',
      'public.move_meeting_point(uuid, text, double precision, double precision, text)',
      'public.cancel_ride_out(uuid)',
      'public.answer_request(uuid, uuid, boolean)',
      'public.remove_rider(uuid, uuid)',
      'public.request_to_join(uuid, uuid)',
      'public.leave_ride_out(uuid)',
      'public.confirm_plan(uuid)'
    ]) f
    where has_function_privilege('anon', f, 'execute')
       or not has_function_privilege('authenticated', f, 'execute')
  ),
  'Signed-in riders can call the write functions; visitors cannot'
);
select ok(
  not exists (
    select 1
    from unnest(array['public.ride_outs', 'public.ride_meeting_points', 'public.ride_members']) t,
         unnest(array['insert', 'update', 'delete', 'truncate']) priv,
         unnest(array['anon', 'authenticated']) r
    where has_table_privilege(r, t, priv)
  ),
  'Still no direct insert, update or delete on the ride-out tables'
);

-- ---------- riders and rides that have left ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000005a1', 'l@example.test', '{"full_name": "Liene Lapa"}'),
  ('00000000-0000-4000-8000-0000000005b1', 'k@example.test', '{"full_name": "Kristīne"}'),
  ('00000000-0000-4000-8000-0000000005b2', 'k2@example.test', '{"full_name": "Kaspars"}'),
  ('00000000-0000-4000-8000-0000000005c1', 's@example.test', '{"full_name": "Sergejs"}'),
  ('00000000-0000-4000-8000-0000000005c2', 't@example.test', '{"full_name": "Toms"}'),
  ('00000000-0000-4000-8000-0000000005c3', 'u@example.test', '{"full_name": "Una"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005b1', 'accepted', now()),
  ('00000000-0000-4000-8000-0000000005b2', '00000000-0000-4000-8000-0000000005a1', 'accepted', now());

insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility) values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-0000000005a1',
   'Tukums', now() - interval '1 hour', 'nearby'),
  ('00000000-0000-4000-8000-000000000602', '00000000-0000-4000-8000-0000000005a1',
   'Kuldīga', now() - interval '13 hours', 'nearby'),
  ('00000000-0000-4000-8000-000000000603', '00000000-0000-4000-8000-0000000005a1',
   'Jūrmala', now() - interval '10 minutes', 'nearby');
insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select r.id, 'Old meeting point',
       extensions.st_setsrid(extensions.st_makepoint(24.05, 56.906), 4326)::extensions.geography
from public.ride_outs r
where r.id in ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000602',
               '00000000-0000-4000-8000-000000000603');
insert into public.ride_members (ride_out_id, user_id, status, decided_at) values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-0000000005b1', 'joined', now());

-- ---------- not signed in ----------
set local role anon;
select throws_ok(
  $$ select public.post_ride_out('Sigulda', now() + interval '1 day', 'Ulbroka', 56.9, 24.3) $$,
  '42501', null, 'Visitors who are not signed in cannot post'
);
reset role;

-- ---------- posting ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';

select ok(
  set_config('w.r1', public.post_ride_out(
    'Sigulda', now() + interval '1 day', E'  Ulbroka \t  fuel ', 56.9365, 24.2853,
    'kin', 'chill', 2, true, E'  Bring  rain gear\n\n'
  )::text, true) is not null,
  'L posts a Kin ride'
);
select results_eq(
  $$ select r.destination_name, r.visibility, r.pace, r.max_riders::int, r.learners_welcome, r.note,
            mp.meeting_name, r.meeting_area is not null, r.plan_changed_at
     from public.ride_outs r join public.ride_meeting_points mp on mp.ride_out_id = r.id
     where r.id = current_setting('w.r1')::uuid $$,
  $$ values ('Sigulda'::text, 'kin'::text, 'chill'::text, 2, true, 'Bring  rain gear'::text,
             'Ulbroka fuel'::text, true, null::timestamptz) $$,
  'The ride is stored tidied: names on one line, the note trimmed, the area set by the database'
);
select ok(
  set_config('w.r2', public.post_ride_out(
    'Cēsis', now() + interval '2 days', 'Ādaži fuel', 57.0745, 24.3237, 'nearby', 'steady', 3,
    false, '   '
  )::text, true) is not null,
  'L posts a nearby ride'
);
select is(
  (select note from public.ride_outs where id = current_setting('w.r2')::uuid),
  null,
  'A blank note is stored as no note'
);
select ok(
  set_config('w.r3', public.post_ride_out(
    'Kolka', now() + interval '3 days', 'Ķekava fuel', 56.8285, 24.2300, 'everyone', 'steady', 15
  )::text, true) is not null,
  'L posts an everyone ride: 3 upcoming'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '4 days', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.too_many_upcoming',
  'A 4th upcoming ride is refused (rides that have left don''t count)'
);

select throws_ok(
  $$ select public.post_ride_out('Talsi', now() - interval '1 minute', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.departs_at', 'Departure must be later than now'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '14 days 1 minute', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.departs_at', '...and at most 14 days ahead'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       'nearby', 'steady', 1) $$,
  '22023', 'ride_out.max_riders', 'At least 2 riders, the leader included'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       'nearby', 'steady', 16) $$,
  '22023', 'ride_out.max_riders', '...and at most 15'
);
select throws_ok(
  $$ select public.post_ride_out(E' \t ', now() + interval '1 day', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.destination', 'A destination is needed'
);
select throws_ok(
  $$ select public.post_ride_out(repeat('a', 81), now() + interval '1 day', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.destination', '...of at most 80 characters'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', '', 56.958, 23.905) $$,
  '22023', 'ride_out.meeting_name', 'A meeting place name is needed'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 91, 23.905) $$,
  '22023', 'ride_out.meeting_point', 'The meeting point must be a real position'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       'nearby', 'steady', 6, false, repeat('n', 281)) $$,
  '22023', 'ride_out.note', 'A note has at most 280 characters'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       'nearby', 'fast') $$,
  '22023', 'ride_out.pace', 'Pace is chill, steady or spirited (never a speed, RK-150)'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       'public') $$,
  '22023', 'ride_out.visibility', 'Visibility is kin, nearby or everyone'
);

-- ---------- joining ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005b1", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r1')::uuid), 'joined',
  'The leader''s Kin joins a Kin ride at once (decision E)');
select results_eq(
  $$ select status, decided_at is not null, plan_confirmed_at is not null from public.ride_members
     where ride_out_id = current_setting('w.r1')::uuid
       and user_id = '00000000-0000-4000-8000-0000000005b1' $$,
  $$ values ('joined'::text, true, true) $$,
  '...joined, with the current plan already seen'
);
select is(public.request_to_join(current_setting('w.r1')::uuid), 'already', 'Joining twice: already');
select is(public.request_to_join(current_setting('w.r2')::uuid), 'requested',
  'On a nearby ride, Kin ask like everyone else');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r1')::uuid), 'own',
  'The leader cannot join their own ride');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005b2", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r1')::uuid), 'full',
  'The Kin ride''s only place is taken: full');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r1')::uuid), 'closed',
  'A stranger cannot ask to join a Kin ride they can''t see');
select is(public.request_to_join(current_setting('w.r2')::uuid), 'requested', 'S asks to join r2');
select is(public.request_to_join('00000000-0000-4000-8000-000000000603'), 'closed',
  'A ride that has left takes no requests');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r2')::uuid), 'requested', 'T asks to join r2');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c3", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r2')::uuid), 'requested', 'U asks to join r2');

-- ---------- answering requests ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select throws_ok(
  $$ select public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005c2', true) $$,
  'P0002', 'ride_out.not_found', 'Only the leader answers requests'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select is(public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005c1', true),
  'joined', 'The leader accepts S');
select is(public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005c2', true),
  'joined', '...and T: the ride is now full (3 riders)');
select is(public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005c3', true),
  'full', 'Accepting U when no place is left: full');
select is(
  (select status from public.ride_members
   where ride_out_id = current_setting('w.r2')::uuid and user_id = '00000000-0000-4000-8000-0000000005c3'),
  'requested',
  '...and U''s request stays open'
);
select is(public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005b1', false),
  'declined', 'The leader declines K');
select is(public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005b1', true),
  'not_pending', 'A request already answered can''t be answered again');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005b1", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r2')::uuid), 'closed',
  'A declined rider cannot ask again: the same answer as after a block (D74)');
select is(
  (select status from public.ride_members
   where ride_out_id = current_setting('w.r2')::uuid and user_id = '00000000-0000-4000-8000-0000000005b1'),
  'declined',
  '...and stays declined'
);

-- ---------- leaving ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.leave_ride_out(current_setting('w.r2')::uuid), true, 'T leaves r2');
select is(
  (select status from public.ride_members
   where ride_out_id = current_setting('w.r2')::uuid and user_id = '00000000-0000-4000-8000-0000000005c2'),
  'left',
  '...and the row stays as left, for the leader to see'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select is(public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005c3', true),
  'joined', 'The place T left goes to U');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r2')::uuid), 'full',
  'A rider who left may ask again, but the ride is full again');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005b1", "role": "authenticated"}';
select is(public.leave_ride_out(current_setting('w.r1')::uuid), true, 'K leaves the Kin ride');
select is(public.request_to_join(current_setting('w.r1')::uuid), 'joined',
  '...and may come back: a rider who left can ask (here: join) again');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select is(public.leave_ride_out(current_setting('w.r1')::uuid), false,
  'Leaving a ride you''re not on changes nothing');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005b1", "role": "authenticated"}';
select is(public.leave_ride_out('00000000-0000-4000-8000-000000000601'), false,
  'A ride that has left can''t be left any more');

-- ---------- removing a rider (safety) ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r3')::uuid), 'requested', 'S asks to join r3');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r3')::uuid), 'requested', 'T asks to join r3');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select is(public.answer_request(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c1', true),
  'joined', 'The leader accepts S on r3');
select is(public.answer_request(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c2', true),
  'joined', '...and T');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select isnt_empty(
  $$ select 1 from public.ride_meeting_points where ride_out_id = current_setting('w.r3')::uuid $$,
  'Joined, S sees the exact meeting point'
);
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000005c2' $$,
  '...and T''s private profile'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select throws_ok(
  $$ select public.remove_rider(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c1') $$,
  'P0002', 'ride_out.not_found', 'Only the leader can remove a rider'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select is(public.remove_rider(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c1'),
  true, 'The leader removes S');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.ride_meeting_points where ride_out_id = current_setting('w.r3')::uuid $$,
  'A removed rider loses the exact meeting point at once'
);
select is_empty(
  $$ select 1 from public.ride_out(current_setting('w.r3')::uuid) $$,
  '...and the whole ride, as after a block (since M5 task 5, D74)'
);
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000005c2' $$,
  '...and the other members'' private profiles'
);
select results_eq(
  $$ select user_id, status from public.ride_members where ride_out_id = current_setting('w.r3')::uuid $$,
  $$ values ('00000000-0000-4000-8000-0000000005c1'::uuid, 'declined'::text) $$,
  '...and every member row but their own'
);
select is(public.request_to_join(current_setting('w.r3')::uuid), 'closed',
  'A removed rider cannot ask again');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select is(
  public.remove_rider(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c1')
  or public.remove_rider(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c3'),
  false,
  'Removing a rider already removed, or one not on the ride, changes nothing'
);

-- ---------- plan changes and "Got it" (RK-100) ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.confirm_plan(current_setting('w.r3')::uuid), true, 'T taps "Got it"');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select public.update_ride_out(current_setting('w.r3')::uuid, 'Kolka', now() + interval '3 days',
  'everyone', 'spirited', 15, true, 'Fuel at Ķekava', 'short', null, null);
select results_eq(
  $$ select r.plan_changed_at, m.plan_confirmed_at is not null, r.pace, r.note
     from public.ride_outs r join public.ride_members m on m.ride_out_id = r.id
     where r.id = current_setting('w.r3')::uuid and m.user_id = '00000000-0000-4000-8000-0000000005c2' $$,
  $$ values (null::timestamptz, true, 'spirited'::text, 'Fuel at Ķekava'::text) $$,
  'Editing pace and note (same time) is no plan change: "Got it" stays'
);
select public.update_ride_out(current_setting('w.r3')::uuid, 'Kolka', now() + interval '4 days',
  'everyone', 'spirited', 15, true, 'Fuel at Ķekava', 'short', null, null);
select results_eq(
  $$ select r.plan_changed_at = now(), m.plan_confirmed_at
     from public.ride_outs r join public.ride_members m on m.ride_out_id = r.id
     where r.id = current_setting('w.r3')::uuid and m.user_id = '00000000-0000-4000-8000-0000000005c2' $$,
  $$ values (true, null::timestamptz) $$,
  'Changing the time sets plan_changed_at and clears every member''s "Got it"'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.confirm_plan(current_setting('w.r3')::uuid), true, 'T taps "Got it" again');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select public.move_meeting_point(current_setting('w.r3')::uuid, 'Ķekava fuel, by the car wash',
  56.8285, 24.2300);
select results_eq(
  $$ select mp.meeting_name, m.plan_confirmed_at is not null
     from public.ride_meeting_points mp join public.ride_members m on m.ride_out_id = mp.ride_out_id
     where mp.ride_out_id = current_setting('w.r3')::uuid
       and m.user_id = '00000000-0000-4000-8000-0000000005c2' $$,
  $$ values ('Ķekava fuel, by the car wash'::text, true) $$,
  'Renaming the meeting place without moving it is no plan change'
);
select set_config('w.area', (select meeting_area::text from public.ride_outs
                             where id = current_setting('w.r3')::uuid), true);
select public.move_meeting_point(current_setting('w.r3')::uuid, 'Baldone fuel', 56.7440, 24.3940);
select results_eq(
  $$ select r.meeting_area::text <> current_setting('w.area'), m.plan_confirmed_at
     from public.ride_outs r join public.ride_members m on m.ride_out_id = r.id
     where r.id = current_setting('w.r3')::uuid and m.user_id = '00000000-0000-4000-8000-0000000005c2' $$,
  $$ values (true, null::timestamptz) $$,
  'Moving the meeting point moves the area and clears "Got it"'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select is(public.confirm_plan(current_setting('w.r3')::uuid), false,
  '"Got it" only for joined riders: not for a removed one');

-- ---------- editing ----------
select throws_ok(
  $$ select public.update_ride_out(current_setting('w.r3')::uuid, 'Kolka', now() + interval '4 days',
       'everyone', 'steady', 15, false, null, 'short', null, null) $$,
  'P0002', 'ride_out.not_found', 'Only the leader edits a ride'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select throws_ok(
  $$ select public.update_ride_out(current_setting('w.r2')::uuid, 'Cēsis', now() + interval '2 days',
       'nearby', 'steady', 2, false, null, 'short', null, null) $$,
  '22023', 'ride_out.max_riders_below_joined',
  'The size can''t go below the riders already joined (2 joined + the leader)'
);
select throws_ok(
  $$ select public.update_ride_out(current_setting('w.r2')::uuid, 'Cēsis', now() + interval '15 days',
       'nearby', 'steady', 3, false, null, 'short', null, null) $$,
  '22023', 'ride_out.departs_at', 'An edit keeps departure within 14 days'
);
select lives_ok(
  $$ select public.update_ride_out(current_setting('w.r2')::uuid, 'Cēsis', now() + interval '2 days',
       'kin', 'steady', 3, false, null, 'short', null, null) $$,
  'The leader narrows r2 to Kin only'
);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c3", "role": "authenticated"}';
select isnt_empty(
  $$ select 1 from public.ride_meeting_points where ride_out_id = current_setting('w.r2')::uuid $$,
  '...which removes no one: U, joined but not Kin, still sees it and its meeting point'
);

-- ---------- rides that have left ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select throws_ok(
  $$ select public.update_ride_out('00000000-0000-4000-8000-000000000601', 'Tukums',
       now() + interval '1 day', 'nearby', 'steady', 6, false, null, 'short', null, null) $$,
  '55000', 'ride_out.closed', 'A ride that has left can''t be edited'
);
select lives_ok(
  $$ select public.move_meeting_point('00000000-0000-4000-8000-000000000601', 'Regroup at Kandava',
       57.0350, 22.7760) $$,
  '...but its meeting point can move until 12 h after departure'
);
select throws_ok(
  $$ select public.move_meeting_point('00000000-0000-4000-8000-000000000602', 'Too late', 56.97, 21.97) $$,
  '55000', 'ride_out.closed', '...and not later'
);
select throws_ok(
  $$ select public.cancel_ride_out('00000000-0000-4000-8000-000000000603') $$,
  '55000', 'ride_out.closed', 'A ride that has left can''t be cancelled'
);

-- ---------- cancelling ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c1", "role": "authenticated"}';
select throws_ok(
  $$ select public.cancel_ride_out(current_setting('w.r2')::uuid) $$,
  'P0002', 'ride_out.not_found', 'Only the leader cancels a ride'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select lives_ok(
  $$ select public.cancel_ride_out(current_setting('w.r2')::uuid) $$,
  'The leader cancels r2'
);
select results_eq(
  $$ select status, cancelled_at is not null from public.ride_outs where id = current_setting('w.r2')::uuid $$,
  $$ values ('cancelled'::text, true) $$,
  '...which is now cancelled'
);
select throws_ok(
  $$ select public.cancel_ride_out(current_setting('w.r2')::uuid) $$,
  '55000', 'ride_out.closed', 'Cancelling is final: no second cancel'
);
select throws_ok(
  $$ select public.update_ride_out(current_setting('w.r2')::uuid, 'Cēsis', now() + interval '2 days',
       'nearby', 'steady', 3, false, null, 'short', null, null) $$,
  '55000', 'ride_out.closed', '...no edits'
);
select throws_ok(
  $$ select public.move_meeting_point(current_setting('w.r2')::uuid, 'Elsewhere', 57.0, 24.3) $$,
  '55000', 'ride_out.closed', '...and no new meeting point'
);
select is(
  public.answer_request(current_setting('w.r2')::uuid, '00000000-0000-4000-8000-0000000005c2', true),
  'closed',
  '...and no answers to requests'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c2", "role": "authenticated"}';
select is(public.request_to_join(current_setting('w.r2')::uuid), 'closed',
  'A cancelled ride takes no requests');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005a1", "role": "authenticated"}';
select ok(
  public.post_ride_out('Talsi', now() + interval '4 days', 'Babīte fuel', 56.958, 23.905) is not null,
  'With one ride cancelled, the leader can post again: cancelled and past rides don''t count'
);
select throws_ok(
  $$ select public.answer_request(current_setting('w.r3')::uuid, '00000000-0000-4000-8000-0000000005c2', null) $$,
  '22023', 'ride_out.accept', 'An answer must say accept or decline'
);

reset role;

-- ---------- deleted accounts ----------
delete from auth.users where id = '00000000-0000-4000-8000-0000000005c3';

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000005c3", "role": "authenticated"}';
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905) $$,
  '42501', null, 'A deleted account''s last token cannot post'
);
select throws_ok(
  $$ select public.request_to_join(current_setting('w.r3')::uuid) $$,
  '42501', null, '...nor ask to join'
);
reset role;

select * from finish();
rollback;
