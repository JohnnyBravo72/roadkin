-- Nightly cleanup of old ride-outs (M5 task 6, decision M; supabase/migrations/*_ride_out_cleanup.sql):
-- which rides the pg_cron job deletes, with everything attached, and which it never touches. Runs in
-- CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled back, so
-- now() is the same moment throughout and the limits are exact.
--
-- Riders (0cxx, which no other test file uses): L Laila leads every ride; J Juris joined, A Anna
-- asked, D Dace was declined and G Guntis left, on every ride.
--
-- Rides (id suffix: what it is):
--   cd1  left exactly 30 days ago                                                  -> deleted
--   cd2  long, left 40 days ago, was back 26 days ago                              -> deleted
--   cd3  cancelled exactly 30 days ago, would have left 20 days ago                -> deleted
--   cd4  cancelled 40 days ago, would have left exactly 12 hours ago               -> deleted
--   ce1  left 30 days less a minute ago                                            -> stays
--   ce2  cancelled 30 days less a minute ago, would have left 29 days ago          -> stays
--   ce3  cancelled 40 days ago, would leave in 10 days                             -> stays
--   ce4  cancelled 40 days ago, would have left 12 hours less a minute ago         -> stays
--   ce5  leaves tomorrow                                                           -> stays
begin;

create extension if not exists pgtap with schema extensions;

select plan(20);

-- ---------- the job ----------
select results_eq(
  $$ select schedule, command, active from cron.job where jobname = 'delete-old-ride-outs' $$,
  $$ values ('37 3 * * *'::text, 'select private.delete_old_ride_outs()'::text, true) $$,
  'One job, every night at 03:37 UTC, runs the cleanup'
);
select has_function(
  'private', 'delete_old_ride_outs', '{}'::name[],
  'The cleanup lives in the private schema, which the Data API doesn''t expose'
);
select is(
  (select prosecdef from pg_proc where oid = 'private.delete_old_ride_outs()'::regprocedure),
  false,
  'It runs with the caller''s rights (the cron job runs as its owner)'
);
select ok(
  (select bool_or(setting like 'search_path=%')
   from pg_proc, unnest(proconfig) as setting
   where oid = 'private.delete_old_ride_outs()'::regprocedure),
  'It sets its own search_path'
);
-- A later table (recorded rides, groups) that points at ride-outs must say what happens to its rows,
-- or one old ride would stop the job every night.
select is_empty(
  $$ select conrelid::regclass from pg_constraint
     where contype = 'f' and confrelid = 'public.ride_outs'::regclass
       and confdeltype not in ('c', 'n') $$,
  'No table that points at ride-outs can stop the cleanup'
);
select lives_ok(
  (select command from cron.job where jobname = 'delete-old-ride-outs'),
  'The scheduled command runs'
);

-- ---------- record who is told ----------
-- From here ride_signal writes down whom it would tell (rolled back with the test).
create temporary table signals (rider uuid not null);
create or replace function private.ride_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into pg_temp.signals values (ride_signal.rider);
end;
$$;

-- ---------- riders and rides ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000c01', 'cl@example.test', '{"full_name": "Laila"}'),
  ('00000000-0000-4000-8000-000000000c02', 'cj@example.test', '{"full_name": "Juris"}'),
  ('00000000-0000-4000-8000-000000000c03', 'ca@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000000c04', 'cd@example.test', '{"full_name": "Dace"}'),
  ('00000000-0000-4000-8000-000000000c05', 'cg@example.test', '{"full_name": "Guntis"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

insert into public.ride_outs
  (id, leader_id, destination_name, kind, departs_at, returns_at, status, cancelled_at, visibility)
select
  ('00000000-0000-4000-8000-000000000' || v.suffix)::uuid,
  '00000000-0000-4000-8000-000000000c01',
  v.destination,
  v.kind,
  v.departs_at,
  v.returns_at,
  case when v.cancelled_at is null then 'open' else 'cancelled' end,
  v.cancelled_at,
  'nearby'
from (
  values
    ('cd1', 'Kolka', 'short', now() - interval '30 days', null::timestamptz, null::timestamptz),
    ('cd2', 'Tartu', 'long', now() - interval '40 days', now() - interval '26 days', null),
    ('cd3', 'Cēsis', 'short', now() - interval '20 days', null, now() - interval '30 days'),
    ('cd4', 'Vilnius', 'long', now() - interval '12 hours', null, now() - interval '40 days'),
    ('ce1', 'Sigulda', 'short', now() - interval '30 days' + interval '1 minute', null, null),
    ('ce2', 'Talsi', 'short', now() - interval '29 days', null,
     now() - interval '30 days' + interval '1 minute'),
    ('ce3', 'Kaunas', 'long', now() + interval '10 days', null, now() - interval '40 days'),
    ('ce4', 'Liepāja', 'long', now() - interval '12 hours' + interval '1 minute', null,
     now() - interval '40 days'),
    ('ce5', 'Madona', 'short', now() + interval '1 day', null, null)
) as v (suffix, destination, kind, departs_at, returns_at, cancelled_at);

insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select r.id, 'Ulbroka fuel',
  extensions.st_setsrid(extensions.st_makepoint(24.2853, 56.9365), 4326)::extensions.geography
from public.ride_outs r where r.leader_id = '00000000-0000-4000-8000-000000000c01';

insert into public.ride_members (ride_out_id, user_id, status, decided_at)
select r.id, m.rider::uuid, m.status, case when m.status <> 'requested' then now() end
from public.ride_outs r
cross join (
  values
    ('00000000-0000-4000-8000-000000000c02', 'joined'),
    ('00000000-0000-4000-8000-000000000c03', 'requested'),
    ('00000000-0000-4000-8000-000000000c04', 'declined'),
    ('00000000-0000-4000-8000-000000000c05', 'left')
) as m (rider, status)
where r.leader_id = '00000000-0000-4000-8000-000000000c01';

-- ---------- nobody else may run it ----------
set local role anon;
select throws_ok(
  $$ select private.delete_old_ride_outs() $$, '42501', null, 'Visitors cannot run the cleanup'
);
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000c01", "role": "authenticated"}';
select throws_ok(
  $$ select private.delete_old_ride_outs() $$, '42501', null,
  'Signed-in riders cannot run it, not even the leader'
);
reset role;

set local role service_role;
select throws_ok(
  $$ select private.delete_old_ride_outs() $$, '42501', null,
  'Nor can the service role (Edge Functions)'
);
reset role;
set local request.jwt.claims to '';

-- ---------- the nightly run ----------
delete from pg_temp.signals;
select is(private.delete_old_ride_outs(), 4, 'The run deletes four rides and says how many');

select is_empty(
  $$ select id from public.ride_outs
     where id in ('00000000-0000-4000-8000-000000000cd1', '00000000-0000-4000-8000-000000000cd2') $$,
  'A ride goes 30 days after departure, also a long one'
);
select is_empty(
  $$ select id from public.ride_outs where id = '00000000-0000-4000-8000-000000000cd3' $$,
  'A cancelled ride goes 30 days after it was cancelled'
);
select is_empty(
  $$ select id from public.ride_outs where id = '00000000-0000-4000-8000-000000000cd4' $$,
  '...one cancelled long before, 12 hours after its planned departure'
);
select is_empty(
  $$ select user_id from public.ride_members
     where ride_out_id::text like '00000000-0000-4000-8000-000000000cd%' $$,
  'Their riders go with them, whether they joined, asked, were declined or left'
);
select is_empty(
  $$ select ride_out_id from public.ride_meeting_points
     where ride_out_id::text like '00000000-0000-4000-8000-000000000cd%' $$,
  '...and so do their exact meeting points'
);

-- ---------- what stays ----------
select set_eq(
  $$ select right(r.id::text, 3) as ride, count(m.user_id)::int as riders,
            count(distinct p.ride_out_id)::int as points
     from public.ride_outs r
     left join public.ride_members m on m.ride_out_id = r.id
     left join public.ride_meeting_points p on p.ride_out_id = r.id
     where r.leader_id = '00000000-0000-4000-8000-000000000c01'
     group by r.id $$,
  $$ values ('ce1', 4, 1), ('ce2', 4, 1), ('ce3', 4, 1), ('ce4', 4, 1), ('ce5', 4, 1) $$,
  'Every other ride stays, with its riders and its meeting point'
);
select is(
  (select count(*)::int from public.profiles
   where id::text like '00000000-0000-4000-8000-000000000c0%'),
  5,
  'The riders themselves stay'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000c02", "role": "authenticated"}';
select set_eq(
  $$ select destination_name, cancelled from public.my_ride_states() $$,
  $$ values ('Kaunas', true), ('Liepāja', true), ('Madona', false) $$,
  'J still finds that a ride they joined was cancelled, however long ago, until it would be over'
);
reset role;
set local request.jwt.claims to '';

-- ---------- nobody is told, and once is enough ----------
select is_empty('select 1 from pg_temp.signals', 'The cleanup tells nobody');
select is(private.delete_old_ride_outs(), 0, 'Run again, there is nothing left to delete');

select * from finish();
rollback;
