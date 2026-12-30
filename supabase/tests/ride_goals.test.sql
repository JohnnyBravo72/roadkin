-- Goals, pauses and ride days (M8 task 6, RK-227, RK-228, RK-245; D47, D50;
-- supabase/migrations/*_ride_goals.sql). Runs in CI on every push (npm run test:db locally, which
-- needs Docker). One transaction, rolled back, so now() stands still.
--
-- Riders (81xx, which no other test file uses): R Roberts; F Fricis, his friend.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.rider(suffix), 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
create function pg_temp.today() returns date language sql stable as $$
  select (now() at time zone 'Europe/Riga')::date
$$;
create function pg_temp.rode(rider text, started timestamptz, metres integer) returns void language sql as $$
  insert into public.rides (id, rider_id, status, started_at, ended_at, ended_by, distance_m, moving_s, unrecorded_s)
  values (gen_random_uuid(), pg_temp.rider(rider), 'done', started, started + interval '1 hour', 'rider',
    metres, 3000, 0)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.rider('8101'), 'gr@example.test', '{"full_name": "Roberts"}'),
  (pg_temp.rider('8102'), 'gf@example.test', '{"full_name": "Fricis"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('8101'), pg_temp.rider('8102'), 'accepted', now());

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.ride_goals'::regclass, 'public.goal_pauses'::regclass)),
  'Row Level Security is on');
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['insert', 'update', 'delete', 'truncate']) p
    cross join unnest(array['public.ride_goals', 'public.goal_pauses']) t
    where has_table_privilege(r, t, p)
  ) and not has_table_privilege('anon', 'public.ride_goals', 'select'),
  'Nobody writes them directly, and a visitor reads none');
select ok(
  not exists (
    select 1 from unnest(array[
      'public.my_goals()', 'public.set_my_goals(integer, integer, integer, boolean, date)',
      'public.my_ride_days(date, date)']) f
    where has_function_privilege('anon', f, 'execute')
  ), 'A visitor can call none of it');
select columns_are('public', 'ride_goals', array['rider_id', 'week_km', 'week_days', 'day_km', 'updated_at'],
  'Km and days: no goal for time or speed');

-- ---------- goals ----------
set local role authenticated;
select pg_temp.act_as('8101');
select results_eq('select * from public.my_goals()',
  $$ values (null::integer, null::smallint, null::integer, false, null::date) $$, 'No goals at first');
select lives_ok($$ select public.set_my_goals(200, 3, null, false) $$, 'A rider sets some');
select results_eq('select * from public.my_goals()',
  $$ values (200, 3::smallint, null::integer, false, null::date) $$, '...and has them, without one for the day');
select throws_ok($$ select public.set_my_goals(0, 3, null, false) $$, '22023', 'goals.invalid', 'Not 0 km');
select throws_ok($$ select public.set_my_goals(200, 8, null, false) $$, '22023', 'goals.invalid', 'Not 8 days a week');
select throws_ok($$ select public.set_my_goals(200, 3, 301, false) $$, '22023', 'goals.invalid', 'Not over 300 km a day');

-- ---------- the off-season pause ----------
select lives_ok($$ select public.set_my_goals(200, 3, null, true) $$, 'Paused, with no end');
select results_eq('select paused, paused_until from public.my_goals()', $$ values (true, null::date) $$, '...it says so');
select throws_ok($$ select public.set_my_goals(200, 3, null, true, pg_temp.today() - 1) $$,
  '22023', 'goals.invalid', 'It can''t end in the past');
select public.set_my_goals(200, 3, null, true, pg_temp.today() + 60);
select results_eq('select from_on, until_on from public.goal_pauses',
  $$ values (pg_temp.today(), pg_temp.today() + 60) $$, 'Given an end, it is still one pause');
select public.set_my_goals(200, 3, null, false);
select is_empty('select * from public.goal_pauses', 'Turned on and off the same day, it never was');
reset role;
insert into public.goal_pauses (rider_id, from_on) values (pg_temp.rider('8101'), pg_temp.today() - 30);
set local role authenticated;
select public.set_my_goals(200, 3, null, false);
select results_eq('select from_on, until_on from public.goal_pauses',
  $$ values (pg_temp.today() - 30, pg_temp.today() - 1) $$, 'One that ran is kept, and ended yesterday');
select is((select paused from public.my_goals()), false, '...so the goals are back');

-- ---------- ride days ----------
reset role;
-- By Riga's clock: two rides on 5 May, the first at 00:30 (still 4 May in UTC), one on 6 May.
select pg_temp.rode('8101', '2026-05-04 21:30+00', 40000);
select pg_temp.rode('8101', '2026-05-05 10:00+00', 60000);
select pg_temp.rode('8101', '2026-05-06 10:00+00', 25000);
select pg_temp.rode('8102', '2026-05-05 10:00+00', 99000);
insert into public.rides (id, rider_id, started_at)
values (gen_random_uuid(), pg_temp.rider('8101'), '2026-05-07 10:00+00');
set local role authenticated;
select results_eq(
  $$ select rode_on, distance_m, cardinality(rides) from public.my_ride_days('2026-05-01', '2026-05-31') $$,
  $$ values ('2026-05-05'::date, 100000, 2), ('2026-05-06'::date, 25000, 1) $$,
  'Days by the rider''s clock, with their km; not a friend''s, nor a ride not sent yet');
select is((select count(*)::int from public.my_ride_days('2026-05-06', '2026-05-06')), 1, 'One day alone');
select lives_ok($$ select public.my_ride_days('2028-01-01', '2028-12-31') $$, 'A leap year fits');
select throws_ok($$ select public.my_ride_days('2026-01-01', '2027-01-02') $$, '22023', 'goals.days', 'More doesn''t');

-- ---------- nobody else ----------
select pg_temp.act_as('8102');
select is_empty('select 1 from public.ride_goals union all select 1 from public.goal_pauses',
  'A friend sees neither the goals nor the pauses');
select is((select week_km from public.my_goals()), null, '...and has their own');
reset role;
delete from auth.users where id = pg_temp.rider('8101');
select is_empty('select 1 from public.ride_goals union all select 1 from public.goal_pauses',
  'They go with the account');

select * from finish();
rollback;
