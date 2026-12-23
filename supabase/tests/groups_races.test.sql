-- Races on groups (M7 task 6, D53, D71): two riders taking the last of 100 places at the same
-- moment, and the owner and the last member leaving at the same moment.
--
-- As in ride_outs_races.test.sql: dblink opens real connections to the same (throwaway CI)
-- database; connection a acts without committing, connection b makes its call, which must wait;
-- a commits; b must then get the right answer. dblink is created only here, inside the test's own
-- transaction, never by a migration.
--
-- What the connections write is committed, so this file deletes it at the start (left over from
-- an earlier failed run) and at the end. Its riders use ids 32xx and 33xx and its groups 34xx,
-- which no other test file uses.
begin;

create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(12);

-- Groups and chat for the tester list only, as when these checks were written (*_groups_for_everyone.sql).
update private.app_switches set is_on = false;

select set_config('race.conn', format(
  'host=%s port=%s dbname=%s user=postgres password=postgres',
  coalesce(host(inet_server_addr()), '127.0.0.1'),
  current_setting('port'),
  current_database()
), true);

select is(dblink_connect('setup', current_setting('race.conn')), 'OK',
  'A second connection to the database (dblink)');

-- ---------- riders and groups, committed ----------
select dblink_exec('setup', $sql$
  delete from public.groups where id in (
    '00000000-0000-4000-8000-000000003401', '00000000-0000-4000-8000-000000003402');
  delete from auth.users
  where id::text like '00000000-0000-4000-8000-0000000032%'
     or id::text like '00000000-0000-4000-8000-0000000033%';

  -- G the owner, J and K who race for the last place, P and Q who race to leave.
  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-4000-8000-000000003201', 'race-g@example.test', '{"full_name": "Race G"}'),
    ('00000000-0000-4000-8000-000000003202', 'race-j@example.test', '{"full_name": "Race J"}'),
    ('00000000-0000-4000-8000-000000003203', 'race-k@example.test', '{"full_name": "Race K"}'),
    ('00000000-0000-4000-8000-000000003204', 'race-p@example.test', '{"full_name": "Race P"}'),
    ('00000000-0000-4000-8000-000000003205', 'race-q@example.test', '{"full_name": "Race Q"}');
  -- 98 more members, so the group has 99.
  insert into auth.users (id, email, raw_user_meta_data)
  select ('00000000-0000-4000-8000-0000000033' || lpad(n::text, 2, '0'))::uuid,
    'race-m' || n || '@example.test', jsonb_build_object('full_name', 'Member ' || n)
  from generate_series(1, 98) n;

  update public.profiles
  set age_confirmed_at = now(), avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
  where id::text like '00000000-0000-4000-8000-0000000032%';
  insert into private.testers (rider_id)
  select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000032%';

  insert into public.groups (id, name, region, join_mode) values
    ('00000000-0000-4000-8000-000000003401', 'Race for places', 'riga', 'anyone'),
    ('00000000-0000-4000-8000-000000003402', 'Race to leave', 'riga', 'invite');
  insert into public.group_members (group_id, rider_id, role, status, joined_at) values
    ('00000000-0000-4000-8000-000000003401', '00000000-0000-4000-8000-000000003201', 'owner', 'member', now()),
    ('00000000-0000-4000-8000-000000003402', '00000000-0000-4000-8000-000000003204', 'owner', 'member', now()),
    ('00000000-0000-4000-8000-000000003402', '00000000-0000-4000-8000-000000003205', 'member', 'member', now());
  insert into public.group_members (group_id, rider_id, role, status, joined_at)
  select '00000000-0000-4000-8000-000000003401',
    ('00000000-0000-4000-8000-0000000033' || lpad(n::text, 2, '0'))::uuid, 'member', 'member', now()
  from generate_series(1, 98) n;
$sql$);

select is(
  (select n from dblink('setup', $$ select count(*)::integer from public.group_members
     where group_id = '00000000-0000-4000-8000-000000003401' and status = 'member' $$) as t (n integer)),
  99,
  'The group has 99 members: one place left'
);

select dblink_connect('a', current_setting('race.conn'));
select dblink_connect('b', current_setting('race.conn'));

-- ---------- race 1: two riders take the last place at the same moment ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000003202", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000003203", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select public.join_group('00000000-0000-4000-8000-000000003401') $$) as t (r text)),
  'joined',
  'Race 1: J takes the last place (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select public.join_group('00000000-0000-4000-8000-000000003401') $$),
  1,
  '...K joins at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...and waits while J holds the group');
select dblink_exec('a', 'commit');
select is((select r from dblink_get_result('b') as t (r text)), 'full', '...once J commits, K is told it is full');
select * from dblink_get_result('b') as t (r text);
select dblink_exec('b', 'commit');
select is(
  (select n from dblink('setup', $$ select count(*)::integer from public.group_members
     where group_id = '00000000-0000-4000-8000-000000003401' and status = 'member' $$) as t (n integer)),
  100,
  '...and the group has exactly 100 members'
);

-- ---------- race 2: the owner and the last member leave at the same moment ----------
select dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000003204", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);
select dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000003205", "role": "authenticated"}';
  set local lock_timeout = '20s';
$sql$);

select is(
  (select r from dblink('a', $$ select result from public.leave_group('00000000-0000-4000-8000-000000003402') $$)
     as t (r text)),
  'left',
  'Race 2: P, the owner, leaves and hands the group to Q (not committed yet)'
);
select is(
  dblink_send_query('b', $$ select result from public.leave_group('00000000-0000-4000-8000-000000003402') $$),
  1,
  '...Q leaves at the same moment'
);
select pg_sleep(0.5);
select is(dblink_is_busy('b'), 1, '...and waits while P holds the group');
select dblink_exec('a', 'commit');
select is((select r from dblink_get_result('b') as t (r text)), 'left', '...then Q, its owner now, leaves');
select * from dblink_get_result('b') as t (r text);
select dblink_exec('b', 'commit');
select is(
  (select n from dblink('setup', $$ select count(*)::integer from public.groups
     where id = '00000000-0000-4000-8000-000000003402' $$) as t (n integer)),
  0,
  '...and, the last one out, deletes it: no group is left without an owner'
);

-- ---------- clean up ----------
select dblink_exec('setup', $sql$
  delete from public.groups where id in (
    '00000000-0000-4000-8000-000000003401', '00000000-0000-4000-8000-000000003402');
  delete from auth.users
  where id::text like '00000000-0000-4000-8000-0000000032%'
     or id::text like '00000000-0000-4000-8000-0000000033%';
$sql$);
select dblink_disconnect('a');
select dblink_disconnect('b');
select dblink_disconnect('setup');

select * from finish();
rollback;
