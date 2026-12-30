-- Races on Kin requests (M2.4): two requests at the same moment against the daily limit of 20,
-- and two riders asking each other at the same moment.
--
-- As in ride_outs_races.test.sql: dblink opens real connections to the same (throwaway CI)
-- database; connection a acts without committing, connection b makes its call, which must wait;
-- a commits; b's answer must then take a's change into account. dblink is created only here,
-- inside the test's own transaction, never by a migration.
--
-- What the connections write is committed, so this file deletes it at the start (left over from
-- an earlier failed run) and at the end. Its riders use ids b01–b03 and bb01–bb21, which no other
-- test file uses.
begin;

create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(11);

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

-- ---------- riders, committed ----------
-- S has sent 19 requests today; A and B are strangers findable by everyone.
select dblink_exec('setup', $sql$
  delete from auth.users
  where id in ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000b02',
               '00000000-0000-4000-8000-000000000b03')
     or id::text like '00000000-0000-4000-8000-00000000bb%';

  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-4000-8000-000000000b01', 'race-s@example.test', '{"full_name": "Race Sender"}'),
    ('00000000-0000-4000-8000-000000000b02', 'race-ka@example.test', '{"full_name": "Race A"}'),
    ('00000000-0000-4000-8000-000000000b03', 'race-kb@example.test', '{"full_name": "Race B"}');

  insert into auth.users (id, email, raw_user_meta_data)
  select ('00000000-0000-4000-8000-00000000bb' || lpad(g::text, 2, '0'))::uuid,
         'race-r' || g || '@example.test',
         jsonb_build_object('full_name', 'Race rider ' || g)
  from generate_series(1, 21) g;
  -- They have said they are 16 or older (age_16.test.sql tests those who haven't).
  update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

  update public.profiles set findable_by = 'everyone'
  where id in ('00000000-0000-4000-8000-000000000b02', '00000000-0000-4000-8000-000000000b03')
     or id::text like '00000000-0000-4000-8000-00000000bb%';

  insert into public.kin_requests (sender_id, recipient_id)
  select '00000000-0000-4000-8000-000000000b01',
         ('00000000-0000-4000-8000-00000000bb' || lpad(g::text, 2, '0'))::uuid
  from generate_series(1, 19) g;
$sql$);

select dblink_connect('a', current_setting('race.conn'));
select dblink_connect('b', current_setting('race.conn'));

-- ---------- race 1: two requests at the same moment, one place left under the limit ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select result from public.send_kin_request('00000000-0000-4000-8000-00000000bb20') $$)
     as t (r text)),
  'requested',
  'Race 1: S sends a 20th request (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select result from public.send_kin_request('00000000-0000-4000-8000-00000000bb21') $$),
  1,
  '...and a 21st from a second phone at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...which waits for the first (one request at a time per sender)');
select dblink_exec('a', 'commit');
select is(
  (select r from dblink_get_result('b') as t (r text)),
  'daily_limit',
  '...once the first commits, the 21st is refused: daily limit'
);
select * from dblink_get_result('b') as t (r text);
select dblink_exec('b', 'commit');
select is(
  (select count(*)::int from public.kin_requests
   where sender_id = '00000000-0000-4000-8000-000000000b01'),
  20,
  '...and S has sent exactly 20'
);

-- ---------- race 2: two riders ask each other at the same moment ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b02", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b03", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select result from public.send_kin_request('00000000-0000-4000-8000-000000000b03') $$)
     as t (r text)),
  'requested',
  'Race 2: A asks B (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select result from public.send_kin_request('00000000-0000-4000-8000-000000000b02') $$),
  1,
  '...and B asks A at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...which waits for A (one change at a time per pair)');
select dblink_exec('a', 'commit');
select is(
  (select r from dblink_get_result('b') as t (r text)),
  'kin',
  '...once A commits, B''s request finds A''s: they are Kin'
);
select * from dblink_get_result('b') as t (r text);
select dblink_exec('b', 'commit');
select ok(
  (select count(*) from public.kin_links
   where '00000000-0000-4000-8000-000000000b02' in (requester_id, addressee_id)
     and '00000000-0000-4000-8000-000000000b03' in (requester_id, addressee_id)) = 1
  and not exists (
    select 1 from public.kin_requests
    where sender_id in ('00000000-0000-4000-8000-000000000b02', '00000000-0000-4000-8000-000000000b03')
  ),
  '...exactly one Kin link, and no request left over'
);

-- ---------- clean up what the connections committed ----------
select dblink_disconnect('a');
select dblink_disconnect('b');
select dblink_exec('setup', $sql$
  delete from auth.users
  where id in ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000b02',
               '00000000-0000-4000-8000-000000000b03')
     or id::text like '00000000-0000-4000-8000-00000000bb%';
$sql$);
select dblink_disconnect('setup');

select * from finish();
rollback;
