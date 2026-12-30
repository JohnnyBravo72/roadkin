-- Short and long ride-outs, their planned end, and the bike for the ride (M5 task 2, RK-133,
-- RK-170; D18, D38, D63): migration *_ride_out_kinds.sql.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout.
--
-- Riders (ids 0dxx, which no other test file uses): L leads and has a Honda (main) and a
-- Yamaha; M has a KTM (main) and a BMW; N has no bikes; O has a Suzuki. Ride ids are kept with
-- set_config('k.<name>', …).
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

-- ---------- structure ----------
select col_not_null('public', 'ride_outs', 'kind', 'ride_outs.kind is never empty');
select col_default_is('public', 'ride_outs', 'kind', 'short', '...and short unless given');
select col_is_null('public', 'ride_outs', 'returns_at', 'ride_outs.returns_at is optional');
select col_type_is('public', 'ride_outs', 'returns_at', 'timestamp with time zone',
  '...and a point in time');
select is(
  (select count(*)::int from pg_constraint c
   where c.contype = 'f'
     and c.confdeltype = 'n'
     and c.conrelid in ('public.ride_outs'::regclass, 'public.ride_members'::regclass)
     and c.confrelid = 'public.bikes'::regclass),
  2,
  'The ride''s bikes (ride_outs and ride_members) point at bikes and become null when the bike is deleted'
);
select hasnt_function('private', 'check_departure', array['timestamp with time zone'],
  'check_departure, which knew only short rides, is gone');
select hasnt_function('public', 'post_ride_out',
  array['text', 'timestamp with time zone', 'text', 'double precision', 'double precision', 'text',
        'text', 'integer', 'boolean', 'text'],
  'post_ride_out has no second, older signature');
select hasnt_function('public', 'request_to_join', array['uuid'],
  '...nor request_to_join');
select ok(
  (select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
   from pg_proc
   where oid in (
     'public.post_ride_out(text, timestamptz, text, double precision, double precision, text, text, integer, boolean, text, text, timestamptz, uuid, text, uuid)'::regprocedure,
     'public.update_ride_out(uuid, text, timestamptz, text, text, integer, boolean, text, text, timestamptz, uuid)'::regprocedure,
     'public.request_to_join(uuid, uuid)'::regprocedure
   )),
  'The three changed functions are SECURITY DEFINER with an empty search_path'
);
select ok(
  not exists (
    select 1
    from unnest(array[
      'private.check_ride_times(text, timestamptz, timestamptz)',
      'private.ride_bike(uuid, uuid)'
    ]) f,
    unnest(array['anon', 'authenticated']) r
    where has_function_privilege(r, f, 'execute')
  ),
  'Riders can''t call the new checks directly'
);

-- ---------- riders and bikes ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000da1', 'kl@example.test', '{"full_name": "Laura"}'),
  ('00000000-0000-4000-8000-000000000db1', 'km@example.test', '{"full_name": "Mārtiņš"}'),
  ('00000000-0000-4000-8000-000000000dc1', 'kn@example.test', '{"full_name": "Nils"}'),
  ('00000000-0000-4000-8000-000000000dd1', 'ko@example.test', '{"full_name": "Olga"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- The first bike of each rider becomes their main bike.
insert into public.bikes (id, owner_id, manufacturer, model, type) values
  ('00000000-0000-4000-8000-000000000de1', '00000000-0000-4000-8000-000000000da1', 'Honda', 'Africa Twin', 'adventure'),
  ('00000000-0000-4000-8000-000000000de2', '00000000-0000-4000-8000-000000000da1', 'Yamaha', 'MT-07', 'naked'),
  ('00000000-0000-4000-8000-000000000de3', '00000000-0000-4000-8000-000000000db1', 'KTM', '390 Adventure', 'adventure'),
  ('00000000-0000-4000-8000-000000000de4', '00000000-0000-4000-8000-000000000db1', 'BMW', 'R 1250 GS', 'adventure'),
  ('00000000-0000-4000-8000-000000000de5', '00000000-0000-4000-8000-000000000dd1', 'Suzuki', 'SV650', 'naked');
-- L and M show their bikes (Privacy › My bikes), which rides follow since M5 task 3.
update public.profiles set bikes_visibility = 'everyone'
where id in ('00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000db1');

-- ---------- posting ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000da1", "role": "authenticated"}';

select ok(
  set_config('k.r1', public.post_ride_out(
    'Sigulda', now() + interval '1 day', 'Ulbroka fuel', 56.9365, 24.2853
  )::text, true) is not null,
  'L posts a ride without kind or bike'
);
select results_eq(
  $$ select kind, returns_at, leader_bike_id from public.ride_outs where id = current_setting('k.r1')::uuid $$,
  $$ values ('short'::text, null::timestamptz, '00000000-0000-4000-8000-000000000de1'::uuid) $$,
  '...a short ride, no planned end, on L''s main bike'
);
select ok(
  set_config('k.r2', public.post_ride_out(
    'Nordkapp', now() + interval '30 days', 'Ādaži fuel', 57.0745, 24.3237, 'nearby', 'steady', 4,
    false, null, 'long', now() + interval '40 days', '00000000-0000-4000-8000-000000000de2'
  )::text, true) is not null,
  'L posts a long ride 30 days ahead, back 10 days later, on the Yamaha'
);
select results_eq(
  $$ select kind, returns_at, leader_bike_id from public.ride_outs where id = current_setting('k.r2')::uuid $$,
  $$ values ('long'::text, now() + interval '40 days', '00000000-0000-4000-8000-000000000de2'::uuid) $$,
  '...stored with its kind, return and bike'
);

select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '15 days', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.departs_at', 'A short ride departs within 14 days'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '61 days', 'Babīte', 56.958, 23.905,
       kind => 'long') $$,
  '22023', 'ride_out.departs_at', 'A long ride departs within 60 days (D18)'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       kind => 'medium') $$,
  '22023', 'ride_out.kind', 'A ride is short or long'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       returns_at => now() + interval '1 day') $$,
  '22023', 'ride_out.returns_at', 'The planned end comes after the departure'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       returns_at => now() + interval '2 days 1 hour') $$,
  '22023', 'ride_out.returns_at', 'A short ride ends within 24 hours of its departure'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       kind => 'long', returns_at => now() + interval '17 days') $$,
  '22023', 'ride_out.returns_at', 'A long ride is back within 14 days of its departure day'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       bike_id => '00000000-0000-4000-8000-000000000de5') $$,
  '22023', 'ride_out.bike', 'L can''t ride out on another rider''s bike'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '1 day', 'Babīte', 56.958, 23.905,
       bike_id => '00000000-0000-4000-8000-0000000000ff') $$,
  '22023', 'ride_out.bike', '...nor on a bike that doesn''t exist (deleted meanwhile)'
);
select ok(
  set_config('k.r3', public.post_ride_out(
    'Kuldīga', now() + interval '2 days', 'Babīte fuel', 56.958, 23.905,
    returns_at => now() + interval '2 days 6 hours'
  )::text, true) is not null,
  'L posts a short ride, back 6 hours after it leaves'
);
select throws_ok(
  $$ select public.post_ride_out('Talsi', now() + interval '3 days', 'Babīte', 56.958, 23.905) $$,
  '22023', 'ride_out.too_many_upcoming', 'Short and long rides both count toward the 3 upcoming (D18)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000dc1", "role": "authenticated"}';
select ok(
  set_config('k.r4', public.post_ride_out(
    'Cēsis', now() + interval '1 day', 'Inčukalns', 57.1, 24.68
  )::text, true) is not null,
  'N, without bikes, posts a ride'
);
select is(
  (select leader_bike_id from public.ride_outs where id = current_setting('k.r4')::uuid),
  null::uuid,
  '...with no bike'
);

-- ---------- what others see ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000db1", "role": "authenticated"}';
select results_eq(
  $$ select kind, returns_at, leader_bike_model from public.ride_out(current_setting('k.r2')::uuid) $$,
  $$ values ('long'::text, now() + interval '40 days', 'Yamaha MT-07'::text) $$,
  'M sees the long ride''s kind, return and the bike picked for it, not L''s main bike'
);
select results_eq(
  $$ select kind, leader_bike_model from public.ride_out(current_setting('k.r1')::uuid) $$,
  $$ values ('short'::text, 'Honda Africa Twin'::text) $$,
  '...and the main bike on a ride posted without one'
);
select results_eq(
  $$ select kind, leader_bike_model from public.ride_out(current_setting('k.r4')::uuid) $$,
  $$ values ('short'::text, null::text) $$,
  '...and no bike for a leader without bikes'
);
select results_eq(
  $$ select count(*)::int from public.nearby_ride_outs(56.95, 24.1) where kind is not null $$,
  $$ values (4) $$,
  'The feed carries the kind on every card'
);

-- ---------- joining with a bike ----------
select is(
  public.request_to_join(current_setting('k.r1')::uuid, '00000000-0000-4000-8000-000000000de4'),
  'requested', 'M asks to join r1 on the BMW'
);
select is(
  public.request_to_join(current_setting('k.r2')::uuid), 'requested',
  'M asks to join r2 without picking a bike'
);
select results_eq(
  $$ select ride_out_id::text, bike_id from public.ride_members
     where user_id = '00000000-0000-4000-8000-000000000db1' order by ride_out_id::text = current_setting('k.r1') desc $$,
  $$ values (current_setting('k.r1'), '00000000-0000-4000-8000-000000000de4'::uuid),
            (current_setting('k.r2'), '00000000-0000-4000-8000-000000000de3'::uuid) $$,
  '...so r1 has the BMW and r2 M''s main bike, the KTM'
);
select throws_ok(
  $$ select public.request_to_join(current_setting('k.r4')::uuid, '00000000-0000-4000-8000-000000000de2') $$,
  '22023', 'ride_out.bike', 'M can''t join on L''s bike'
);
select is(
  public.request_to_join(current_setting('k.r1')::uuid, '00000000-0000-4000-8000-000000000de3'),
  'already', 'Asking again answers already...'
);
select is(
  (select bike_id from public.ride_members
   where ride_out_id = current_setting('k.r1')::uuid and user_id = '00000000-0000-4000-8000-000000000db1'),
  '00000000-0000-4000-8000-000000000de4'::uuid,
  '...and keeps the bike M picked first'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000da1", "role": "authenticated"}';
select results_eq(
  $$ select bike_model from public.ride_out_members(current_setting('k.r1')::uuid) $$,
  $$ values ('BMW R 1250 GS'::text) $$,
  'The leader sees M''s bike for this ride'
);

-- ---------- editing ----------
select lives_ok(
  $$ select public.update_ride_out(current_setting('k.r2')::uuid, 'Nordkapp', now() + interval '31 days',
       'nearby', 'steady', 4, false, null, 'long', now() + interval '41 days',
       '00000000-0000-4000-8000-000000000de2') $$,
  'L edits the long ride 31 days ahead: the 14-day limit of short rides doesn''t apply'
);
select throws_ok(
  $$ select public.update_ride_out(current_setting('k.r2')::uuid, 'Nordkapp', now() + interval '31 days',
       'nearby', 'steady', 4, false, null, 'short', null, null) $$,
  '22023', 'ride_out.departs_at', 'Turning it short keeps the short rides'' 14 days'
);
select throws_ok(
  $$ select public.update_ride_out(current_setting('k.r2')::uuid, 'Nordkapp', now() + interval '31 days',
       'nearby', 'steady', 4, false, null, 'long', now() + interval '30 days', null) $$,
  '22023', 'ride_out.returns_at', 'An edit keeps the planned end after the departure'
);
select throws_ok(
  $$ select public.update_ride_out(current_setting('k.r1')::uuid, 'Sigulda', now() + interval '1 day',
       'nearby', 'steady', 6, false, null, 'short', null, '00000000-0000-4000-8000-000000000de4') $$,
  '22023', 'ride_out.bike', '...and the leader''s own bike'
);
select lives_ok(
  $$ select public.update_ride_out(current_setting('k.r1')::uuid, 'Sigulda', now() + interval '1 day',
       'nearby', 'steady', 6, false, null, 'short', now() + interval '1 day 5 hours',
       '00000000-0000-4000-8000-000000000de2') $$,
  'L adds a planned end to r1 and picks the Yamaha'
);
select results_eq(
  $$ select returns_at, leader_bike_id, plan_changed_at from public.ride_outs
     where id = current_setting('k.r1')::uuid $$,
  $$ values (now() + interval '1 day 5 hours', '00000000-0000-4000-8000-000000000de2'::uuid,
             null::timestamptz) $$,
  '...stored, and a new planned end is no plan change'
);

-- ---------- a deleted bike ----------
delete from public.bikes where id = '00000000-0000-4000-8000-000000000de2';
select results_eq(
  $$ select leader_bike_id from public.ride_outs
     where id in (current_setting('k.r1')::uuid, current_setting('k.r2')::uuid) $$,
  $$ values (null::uuid), (null::uuid) $$,
  'Deleting the Yamaha clears it from L''s rides'
);
select results_eq(
  $$ select leader_bike_model from public.ride_out(current_setting('k.r2')::uuid) $$,
  $$ values ('Honda Africa Twin'::text) $$,
  '...which then show L''s main bike, as before M5'
);

-- ---------- the table's own checks ----------
reset role;
select throws_ok(
  $$ insert into public.ride_outs (leader_id, destination_name, departs_at, kind)
     values ('00000000-0000-4000-8000-000000000dc1', 'Valka', now() + interval '1 day', 'medium') $$,
  '23514', null, 'The table refuses a kind other than short or long'
);
select throws_ok(
  $$ insert into public.ride_outs (leader_id, destination_name, departs_at, returns_at)
     values ('00000000-0000-4000-8000-000000000dc1', 'Valka', now() + interval '1 day', now()) $$,
  '23514', null, '...and a planned end before the departure'
);

select * from finish();
rollback;
