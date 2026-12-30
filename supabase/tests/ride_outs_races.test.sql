-- Races on ride-outs (M2.3): two riders taking the last place at the same moment, and two posts
-- at the same moment against the limit of 3 upcoming rides.
--
-- A race needs two sessions, which one pgTAP transaction can't be. The test opens real
-- connections to the same (throwaway CI) database with dblink: connection a starts a
-- transaction and takes the place (or posts) without committing; connection b makes the same
-- call, which must wait; a commits; b must then be refused. dblink is created only here, inside
-- the test's own transaction, never by a migration.
--
-- What the connections write is committed, so this file deletes it at the start (left over from
-- an earlier failed run) and at the end. Its riders and rides use ids 7xx and 8xx, which no
-- other test file uses.
begin;

create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(16);

-- The server's own address (not the loopback, where the local image may not ask for a password,
-- and dblink refuses password-less connections for non-superusers).
select set_config('race.conn', format(
  'host=%s port=%s dbname=%s user=postgres password=postgres',
  coalesce(host(inet_server_addr()), '127.0.0.1'),
  current_setting('port'),
  current_database()
), true);

select is(dblink_connect('setup', current_setting('race.conn')), 'OK',
  'A second connection to the database (dblink)');

-- ---------- riders and rides, committed ----------
select dblink_exec('setup', $sql$
  delete from auth.users where id in (
    '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007b1',
    '00000000-0000-4000-8000-0000000007b2', '00000000-0000-4000-8000-0000000007c1',
    '00000000-0000-4000-8000-0000000007d1');

  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-4000-8000-0000000007a1', 'race-l@example.test', '{"full_name": "Race Leader"}'),
    ('00000000-0000-4000-8000-0000000007b1', 'race-a@example.test', '{"full_name": "Kin A"}'),
    ('00000000-0000-4000-8000-0000000007b2', 'race-b@example.test', '{"full_name": "Kin B"}'),
    ('00000000-0000-4000-8000-0000000007c1', 'race-r@example.test', '{"full_name": "Requester R"}'),
    ('00000000-0000-4000-8000-0000000007d1', 'race-p@example.test', '{"full_name": "Poster P"}');
  -- They have said they are 16 or older (age_16.test.sql tests those who haven't).
  update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

  insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
    ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007b1', 'accepted', now()),
    ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007b2', 'accepted', now());

  -- Two Kin rides with one place each (the leader + 1); P already has 2 upcoming rides.
  insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders) values
    ('00000000-0000-4000-8000-000000000801', '00000000-0000-4000-8000-0000000007a1',
     'Race one', now() + interval '1 day', 'kin', 2),
    ('00000000-0000-4000-8000-000000000802', '00000000-0000-4000-8000-0000000007a1',
     'Race two', now() + interval '1 day', 'kin', 2),
    ('00000000-0000-4000-8000-000000000803', '00000000-0000-4000-8000-0000000007d1',
     'Posted one', now() + interval '1 day', 'nearby', 6),
    ('00000000-0000-4000-8000-000000000804', '00000000-0000-4000-8000-0000000007d1',
     'Posted two', now() + interval '2 days', 'nearby', 6);

  insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
  select r.id, 'Race meeting point',
         extensions.st_setsrid(extensions.st_makepoint(26.72, 58.38), 4326)::extensions.geography
  from public.ride_outs r
  where r.leader_id in ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007d1');

  -- R has asked to join Race two.
  insert into public.ride_members (ride_out_id, user_id, status) values
    ('00000000-0000-4000-8000-000000000802', '00000000-0000-4000-8000-0000000007c1', 'requested');
$sql$);

select dblink_connect('a', current_setting('race.conn'));
select dblink_connect('b', current_setting('race.conn'));

-- ---------- race 1: two Kin take the last place at the same moment ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007b1", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007b2", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select public.request_to_join('00000000-0000-4000-8000-000000000801') $$)
     as t (r text)),
  'joined',
  'Race 1: A takes the last place (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select public.request_to_join('00000000-0000-4000-8000-000000000801') $$),
  1,
  '...B asks for the same place at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...and waits while A holds the ride');
select dblink_exec('a', 'commit');
select is(
  (select r from dblink_get_result('b') as t (r text)),
  'full',
  '...once A commits, B is told the ride is full'
);
select * from dblink_get_result('b') as t (r text);
select dblink_exec('b', 'commit');
select results_eq(
  $$ select user_id from public.ride_members
     where ride_out_id = '00000000-0000-4000-8000-000000000801' and status = 'joined' $$,
  $$ values ('00000000-0000-4000-8000-0000000007b1'::uuid) $$,
  '...and exactly one rider has the place'
);

-- ---------- race 2: the leader accepts a request while a Kin joins at once ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007a1", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007b1", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select public.answer_request('00000000-0000-4000-8000-000000000802',
                                  '00000000-0000-4000-8000-0000000007c1', true) $$) as t (r text)),
  'joined',
  'Race 2: the leader accepts R into the last place (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select public.request_to_join('00000000-0000-4000-8000-000000000802') $$),
  1,
  '...Kin A joins at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...and waits while the leader holds the ride');
select dblink_exec('a', 'commit');
select is(
  (select r from dblink_get_result('b') as t (r text)),
  'full',
  '...once the leader commits, A is told the ride is full'
);
select * from dblink_get_result('b') as t (r text);
select dblink_exec('b', 'commit');
select results_eq(
  $$ select user_id, status from public.ride_members
     where ride_out_id = '00000000-0000-4000-8000-000000000802' $$,
  $$ values ('00000000-0000-4000-8000-0000000007c1'::uuid, 'joined'::text) $$,
  '...and only R is on the ride'
);

-- ---------- race 3: two posts at the same moment against the limit of 3 ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007d1", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007d1", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select isnt(
  (select id from dblink('a', $$ select public.post_ride_out('Posted three', now() + interval '3 days',
                               'Race meeting point', 58.38, 26.72) $$) as t (id uuid)),
  null,
  'Race 3: P posts a 3rd upcoming ride (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select public.post_ride_out('Posted four', now() + interval '4 days',
                          'Race meeting point', 58.38, 26.72) $$),
  1,
  '...and posts a 4th at the same moment (a second phone)'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...which waits for the first post (one post at a time per leader)');
select dblink_exec('a', 'commit');
select ok(
  (select count(*) = 0 from dblink_get_result('b', false) as t (id uuid))
  and dblink_error_message('b') like '%ride_out.too_many_upcoming%',
  '...once the first commits, the 4th is refused: too many upcoming rides'
);
select * from dblink_get_result('b', false) as t (id uuid);
select dblink_exec('b', 'rollback');
select is(
  (select count(*)::int from public.ride_outs
   where leader_id = '00000000-0000-4000-8000-0000000007d1' and status = 'open' and departs_at > now()),
  3,
  '...and P has exactly 3 upcoming rides'
);

-- ---------- clean up what the connections committed ----------
select dblink_disconnect('a');
select dblink_disconnect('b');
select dblink_exec('setup', $sql$
  delete from auth.users where id in (
    '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007b1',
    '00000000-0000-4000-8000-0000000007b2', '00000000-0000-4000-8000-0000000007c1',
    '00000000-0000-4000-8000-0000000007d1');
$sql$);
select dblink_disconnect('setup');

select * from finish();
rollback;
