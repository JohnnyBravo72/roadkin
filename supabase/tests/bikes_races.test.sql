-- Races on the main bike (M4.1, D41): two bikes added at the same moment by a rider who has none,
-- and two "set as main" at the same moment. Each must end with exactly one main bike.
--
-- As in kin_requests_races.test.sql: dblink opens real connections to the same (throwaway CI)
-- database; connection a acts without committing, connection b makes its call, which must wait;
-- a commits; b's answer must then take a's change into account. dblink is created only here,
-- inside the test's own transaction, never by a migration.
--
-- What the connections write is committed, so this file deletes it at the start (left over from
-- an earlier failed run) and at the end. Its rider uses id c71, which no other test file uses.
begin;

create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(9);

select set_config('race.conn', format(
  'host=%s port=%s dbname=%s user=postgres password=postgres',
  coalesce(host(inet_server_addr()), '127.0.0.1'),
  current_setting('port'),
  current_database()
), true);

select is(dblink_connect('setup', current_setting('race.conn')), 'OK',
  'A second connection to the database (dblink)');

select dblink_exec('setup', $sql$
  delete from auth.users where id = '00000000-0000-4000-8000-000000000c71';
  insert into auth.users (id, email, raw_user_meta_data)
  values ('00000000-0000-4000-8000-000000000c71', 'race-bikes@example.test', '{"full_name": "Race Bikes"}');
  -- They have said they are 16 or older (age_16.test.sql tests those who haven't).
  update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
$sql$);

select dblink_connect('a', current_setting('race.conn'));
select dblink_connect('b', current_setting('race.conn'));

-- ---------- race 1: two first bikes at the same moment ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000c71", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000c71", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select m from dblink('a', $$ insert into public.bikes (model) values ('Phone bike') returning is_main $$)
     as t (m boolean)),
  true,
  'Race 1: the rider adds a first bike on one phone (not committed yet): Main'
);
select is(
  dblink_send_query('b', $$ insert into public.bikes (model) values ('Laptop bike') returning is_main $$),
  1,
  '...and another on a second device at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...which waits for the first (one change at a time per rider)');
select dblink_exec('a', 'commit');
select is(
  (select m from dblink_get_result('b') as t (m boolean)),
  false,
  '...and once the first commits, it is not Main'
);
select * from dblink_get_result('b') as t (m boolean);
select dblink_exec('b', 'commit');

-- ---------- race 2: two "set as main" at the same moment ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000c71", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000c71", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select public.set_main_bike(id) from public.bikes where model = 'Laptop bike' $$)
     as t (r boolean)),
  true,
  'Race 2: one device makes the second bike Main (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select public.set_main_bike(id) from public.bikes where model = 'Phone bike' $$),
  1,
  '...while the other makes the first Main again'
);
select pg_sleep(0.5);
select dblink_exec('a', 'commit');
select is(
  (select r from dblink_get_result('b') as t (r boolean)),
  true,
  '...which waits, then moves Main back'
);
select * from dblink_get_result('b') as t (r boolean);
select dblink_exec('b', 'commit');

select results_eq(
  $$ select model, is_main from public.bikes
     where owner_id = '00000000-0000-4000-8000-000000000c71' order by model $$,
  $$ values ('Laptop bike'::text, false), ('Phone bike'::text, true) $$,
  'Both bikes are there, and exactly one is Main: the one set last'
);

-- ---------- clean up what the connections committed ----------
select dblink_disconnect('a');
select dblink_disconnect('b');
select dblink_exec('setup', $sql$
  delete from auth.users where id = '00000000-0000-4000-8000-000000000c71';
$sql$);
select dblink_disconnect('setup');

select * from finish();
rollback;
