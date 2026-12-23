-- Group rides (M7 task 10; supabase/migrations/*_group_rides.sql): only the group's members see
-- them and join at once, never the leader's friends outside it; members are told; the group's
-- page and the feed list them; leaving, removal and a block with the owner end them. Runs in CI on
-- every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (42xx, which no other test file uses): O owns the group; M, L and R are members; F is O's
-- friend outside it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(21);

-- Groups and chat for the tester list only, as when these checks were written (*_groups_for_everyone.sql).
update private.app_switches set is_on = false;

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', 'aal1')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
-- Whether the signed-in rider sees the ride at all.
create function pg_temp.sees(key text) returns boolean language sql as $$
  select exists (select 1 from public.ride_outs where id = pg_temp.v(key))
$$;
-- A group ride from Ogre, a day from now.
create function pg_temp.post(key text) returns void language sql as $$
  select set_config('t.' || key, public.post_ride_out(
    'Koknese', now() + interval '1 day', 'Ogres tilts', 56.8162, 24.6047,
    'group', 'steady', 6, false, null, 'short', null, null, null, pg_temp.v('g')
  )::text, true)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004201', 'fo@example.test', '{"full_name": "Oļegs"}'),
  ('00000000-0000-4000-8000-000000004202', 'fm@example.test', '{"full_name": "Marta"}'),
  ('00000000-0000-4000-8000-000000004203', 'ff@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000004204', 'fl@example.test', '{"full_name": "Laila"}'),
  ('00000000-0000-4000-8000-000000004205', 'fr@example.test', '{"full_name": "Raimonds"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000042%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000042%';
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('4201'), pg_temp.rider('4203'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('4201');
select set_config('t.g', public.create_group('Ogres braucēji', null, 'vidzeme', 'invite')::text, true);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at) values
  (pg_temp.v('g'), pg_temp.rider('4202'), 'member', 'member', now()),
  (pg_temp.v('g'), pg_temp.rider('4204'), 'member', 'member', now()),
  (pg_temp.v('g'), pg_temp.rider('4205'), 'member', 'member', now());
set local role authenticated;

-- ---------- posting ----------
select pg_temp.act_as('4201');
select throws_ok(
  $$ select public.post_ride_out('Koknese', now() + interval '1 day', 'Ogres tilts', 56.8162, 24.6047, 'group') $$,
  '22023', 'ride_out.visibility', 'A group ride needs its group');
select pg_temp.act_as('4203');
select throws_ok($$ select pg_temp.post('nope') $$, '42501', 'ride_out.group',
  'Only a member posts a ride for the group');
select pg_temp.act_as('4201');
select lives_ok($$ select pg_temp.post('r1') $$, 'O posts a group ride');
reset role;
select is((select count(*)::integer from public.notifications
           where kind = 'group_ride' and ride_out_id = pg_temp.v('r1')), 3, 'Each other member is told');
select is((select count(*)::integer from public.notifications
           where rider_id = pg_temp.rider('4203') and ride_out_id = pg_temp.v('r1')), 0,
  '...O''s friend outside the group isn''t');
set local role authenticated;

-- ---------- who sees it, and joining ----------
select pg_temp.act_as('4202');
select ok(pg_temp.sees('r1'), 'A member sees the ride');
select is(public.request_to_join(pg_temp.v('r1')), 'joined', '...and joins at once');
select is((select count(*)::integer from public.group_ride_outs(pg_temp.v('g')) where id = pg_temp.v('r1')), 1,
  '...and finds it on the group''s page');
select is((select count(*)::integer from public.nearby_ride_outs(57.0, 25.0, 1) where id = pg_temp.v('r1')), 1,
  '...and among Ride-outs near you, far from where it starts');
select pg_temp.act_as('4203');
select ok(not pg_temp.sees('r1'), 'The leader''s friend outside the group sees nothing of it');

-- ---------- leaving ends it ----------
select pg_temp.act_as('4204');
select is(public.request_to_join(pg_temp.v('r1')), 'joined', 'L joins the ride');
select results_eq($$ select result from public.leave_group(pg_temp.v('g')) $$, $$ values ('left'::text) $$, 'L leaves the group');
select ok(not pg_temp.sees('r1'), '...and sees nothing of its rides any more');
reset role;
select is((select count(*)::integer from public.ride_members
           where ride_out_id = pg_temp.v('r1') and user_id = pg_temp.rider('4204')), 0, '...nor keeps a place on them');

-- ---------- removal cancels the rides a rider leads ----------
set local role authenticated;
select pg_temp.act_as('4205');
select pg_temp.post('r2');
select pg_temp.act_as('4202');
select is(public.request_to_join(pg_temp.v('r2')), 'joined', 'M joins R''s group ride');
select pg_temp.act_as('4201');
select is(public.remove_from_group(pg_temp.v('g'), pg_temp.rider('4205')), 'removed', 'O removes R');
reset role;
select is((select status from public.ride_outs where id = pg_temp.v('r2')), 'cancelled',
  'R''s group ride is cancelled');
select is((select count(*)::integer from public.notifications
           where rider_id = pg_temp.rider('4202') and kind = 'ride_cancelled' and ride_out_id = pg_temp.v('r2')), 1,
  '...and M, on it, is told');

-- ---------- a block with the owner ----------
set local role authenticated;
select pg_temp.act_as('4201');
select ok(public.block_rider(pg_temp.rider('4202')), 'O blocks M');
select pg_temp.act_as('4202');
select ok(not pg_temp.sees('r1'), '...and M sees nothing of the group''s rides');
reset role;
select is((select count(*)::integer from public.ride_members
           where ride_out_id = pg_temp.v('r1') and user_id = pg_temp.rider('4202')), 0, '...nor keeps a place');

select * from finish();
rollback;
