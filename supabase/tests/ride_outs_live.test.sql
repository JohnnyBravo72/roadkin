-- Ride-outs arrive live (M5 task 5, D74; supabase/migrations/*_ride_outs_live.sql). Proves that
-- each rider's channel is private, who is told about each change and who isn't, and that a rider
-- the leader removed and one the leader blocked get the same signal and the same answers.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction,
-- rolled back.
--
-- Riders (0axx, which no other test file uses; private profiles, findable by link): L Liene leads;
-- S Signe is removed; T Toms is blocked by L; U Uldis stays; V Vera asks and is declined; W Wilma
-- is L's friend; X Ksenija blocks L; Y Yana has blocked S; Z Zane deletes her account.
begin;

create extension if not exists pgtap with schema extensions;

select plan(61);

-- ---------- structure ----------
select is_empty(
  $$ select tablename from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public'
       and tablename in ('ride_outs', 'ride_members', 'ride_meeting_points') $$,
  'No ride-out table is in Realtime''s publication (its delete events would reach every subscriber)'
);
select ok(
  (
    select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'private.ride_signal(uuid)'::regprocedure,
      'private.ride_members_signal()'::regprocedure,
      'private.ride_outs_signal()'::regprocedure,
      'private.ride_outs_deleted_signal()'::regprocedure,
      'private.ride_meeting_points_signal()'::regprocedure,
      'private.can_see_ride_out(uuid)'::regprocedure
    )
  ),
  'The live-update functions are SECURITY DEFINER with an empty search_path'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'private.ride_signal(uuid)'::regprocedure,
      'private.ride_members_signal()'::regprocedure,
      'private.ride_outs_signal()'::regprocedure,
      'private.ride_outs_deleted_signal()'::regprocedure,
      'private.ride_meeting_points_signal()'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  'No rider or visitor can signal another rider'
);
select ok(
  pg_get_functiondef('private.ride_signal(uuid)'::regprocedure)
    ~ 'realtime\.send\(''\{\}''::jsonb, ''ride'', private\.rider_topic\(ride_signal\.rider\), true\)',
  'ride_signal sends a private broadcast with an empty payload on the rider''s own topic'
);
select ok(
  has_function_privilege('authenticated', 'public.my_ride_states()', 'execute')
  and not has_function_privilege('anon', 'public.my_ride_states()', 'execute')
  and not (select prosecdef from pg_proc where oid = 'public.my_ride_states()'::regprocedure),
  'my_ride_states is for signed-in riders and runs with their own rights'
);
select has_trigger('public', 'ride_members', 'ride_members_signal', 'A rider''s place tells riders');
select has_trigger('public', 'ride_outs', 'ride_outs_signal', 'A changed ride tells riders');
select has_trigger('public', 'ride_outs', 'ride_outs_deleted_signal', 'A deleted ride tells riders');
select has_trigger('public', 'ride_meeting_points', 'ride_meeting_points_signal',
  'A renamed meeting place tells riders');

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000a01', 'll@example.test', '{"full_name": "Liene"}'),
  ('00000000-0000-4000-8000-000000000a02', 'ls@example.test', '{"full_name": "Signe"}'),
  ('00000000-0000-4000-8000-000000000a03', 'lt@example.test', '{"full_name": "Toms"}'),
  ('00000000-0000-4000-8000-000000000a04', 'lu@example.test', '{"full_name": "Uldis"}'),
  ('00000000-0000-4000-8000-000000000a05', 'lv@example.test', '{"full_name": "Vera"}'),
  ('00000000-0000-4000-8000-000000000a06', 'lw@example.test', '{"full_name": "Wilma"}'),
  ('00000000-0000-4000-8000-000000000a07', 'lx@example.test', '{"full_name": "Ksenija"}'),
  ('00000000-0000-4000-8000-000000000a08', 'ly@example.test', '{"full_name": "Yana"}'),
  ('00000000-0000-4000-8000-000000000a09', 'lz@example.test', '{"full_name": "Zane"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  ('00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000a06', 'accepted', now());
insert into public.rider_blocks (blocker_id, blocked_id) values
  ('00000000-0000-4000-8000-000000000a08', '00000000-0000-4000-8000-000000000a02');

-- ---------- each rider's channel is private ----------
-- When a phone joins a channel, Realtime asks the read rules of realtime.messages as that rider,
-- with the channel's topic in realtime.topic; to send, it asks the insert rules. The same here,
-- with real rows. The database CI starts has no Realtime service, whose daily partitions the real
-- table needs to hold a row, so the rows are in a copy that gets every rule of the real table,
-- read from the database as it is now.
create temporary table heard (like realtime.messages including defaults);
alter table heard enable row level security;
do $$
declare
  rule record;
begin
  for rule in
    select * from pg_policies where schemaname = 'realtime' and tablename = 'messages'
  loop
    -- format() leaves out a clause the rule doesn't have (null).
    execute format(
      'create policy %I on pg_temp.heard as %s for %s to %s%s%s',
      rule.policyname,
      rule.permissive,
      rule.cmd,
      (select string_agg(quote_ident(r), ', ') from unnest(rule.roles) r),
      ' using (' || rule.qual || ')',
      ' with check (' || rule.with_check || ')'
    );
  end loop;
end;
$$;
grant select, insert on heard to anon, authenticated;
insert into heard (topic, extension, event, payload, private) values
  ('rider:00000000-0000-4000-8000-000000000a01', 'broadcast', 'ride', '{}', true),
  ('rider:00000000-0000-4000-8000-000000000a01', 'broadcast', 'kin', '{}', true);

set local realtime.topic to 'rider:00000000-0000-4000-8000-000000000a01';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select is((select count(*)::int from pg_temp.heard), 2, 'L hears her own channel');
select throws_ok(
  $$ insert into pg_temp.heard (topic, extension, event, payload, private)
     values ('rider:00000000-0000-4000-8000-000000000a01', 'broadcast', 'ride', '{}', true) $$,
  '42501', null,
  '...but can''t send on it'
);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a02", "role": "authenticated"}';
select is((select count(*)::int from pg_temp.heard), 0, 'S hears nothing on L''s channel');
select throws_ok(
  $$ insert into pg_temp.heard (topic, extension, event, payload, private)
     values ('rider:00000000-0000-4000-8000-000000000a01', 'broadcast', 'ride', '{}', true) $$,
  '42501', null,
  '...and can''t send on it'
);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a06", "role": "authenticated"}';
select is((select count(*)::int from pg_temp.heard), 0, 'Nor does W, L''s friend');
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select is((select count(*)::int from pg_temp.heard), 0, 'Nor does a signed-out visitor');
select throws_ok(
  $$ insert into pg_temp.heard (topic, extension, event, payload, private)
     values ('rider:00000000-0000-4000-8000-000000000a01', 'broadcast', 'ride', '{}', true) $$,
  '42501', null,
  '...who can''t send either'
);
reset role;
set local request.jwt.claims to '';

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
  if ride_signal.rider is not null then
    insert into pg_temp.signals values (ride_signal.rider);
  end if;
end;
$$;

-- Everything a rider can read about one ride, as that rider.
create function public.test_ride_view(ride uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'page', (select jsonb_agg(to_jsonb(c)) from public.ride_out(ride) c),
    'mine', (select jsonb_agg(to_jsonb(c)) from public.my_ride_outs() c where c.id = ride),
    'feed', (select jsonb_agg(to_jsonb(c)) from public.nearby_ride_outs(56.95, 24.28, 100) c
             where c.id = ride),
    'riders', (select jsonb_agg(jsonb_build_object(
                 'own', m.rider_id = (select auth.uid()),
                 'status', m.status,
                 'decided_at', m.decided_at
               )) from public.ride_out_members(ride) m),
    'state', (select jsonb_agg(to_jsonb(s)) from public.my_ride_states() s where s.ride_id = ride),
    'table', (select jsonb_agg(to_jsonb(r)) from public.ride_outs r where r.id = ride),
    'point', (select jsonb_agg(to_jsonb(p)) from public.ride_meeting_points p
              where p.ride_out_id = ride),
    'rows', (select jsonb_agg(jsonb_build_object(
               'own', m.user_id = (select auth.uid()),
               'status', m.status,
               'created_at', m.created_at,
               'decided_at', m.decided_at,
               'plan_confirmed_at', m.plan_confirmed_at,
               'bike_id', m.bike_id
             )) from public.ride_members m where m.ride_out_id = ride),
    'profiles', (select jsonb_agg(p.display_name) from public.profiles p
                 where p.id <> (select auth.uid())),
    'link', (select jsonb_agg(to_jsonb(c)) from public.public_ride_out(ride) c)
  )
$$;
grant execute on function public.test_ride_view(uuid) to authenticated;

-- ---------- L posts; S asks and is accepted ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select set_config('l.ride', public.post_ride_out('Sigulda', now() + interval '1 day', 'Ulbroka fuel',
  56.9365, 24.2853, 'everyone', 'steady', 9)::text, true);
select set_config('l.friends', public.post_ride_out('Cēsis', now() + interval '2 days', 'Ulbroka fuel',
  56.9365, 24.2853, 'kin', 'steady', 5)::text, true);
reset role;
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a02", "role": "authenticated"}';
select is(public.request_to_join(current_setting('l.ride')::uuid), 'requested', 'S asks to join');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a02') $$,
  '...L is told (a new request), and S (her other devices)');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select results_eq(
  $$ select my_status, destination_name, cancelled, asking, joined, declined
     from public.my_ride_states() where ride_id = current_setting('l.ride')::uuid $$,
  $$ values ('leader'::text, 'Sigulda'::text, false,
             array['00000000-0000-4000-8000-000000000a02']::uuid[], '{}'::uuid[], '{}'::uuid[]) $$,
  'L''s state of the ride says who asks'
);
select is(public.answer_request(current_setting('l.ride')::uuid, '00000000-0000-4000-8000-000000000a02', true),
  'joined', 'L accepts S');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a02') $$,
  '...S and L are told');

-- T, U, X, Y and Z ride too.
insert into public.ride_members (ride_out_id, user_id, status, decided_at, plan_confirmed_at)
select current_setting('l.ride')::uuid, v.id::uuid, 'joined', now(), now()
from (values ('00000000-0000-4000-8000-000000000a03'), ('00000000-0000-4000-8000-000000000a04'),
             ('00000000-0000-4000-8000-000000000a07'), ('00000000-0000-4000-8000-000000000a08'),
             ('00000000-0000-4000-8000-000000000a09')) v (id);
delete from pg_temp.signals;

-- ---------- a declined request ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a05", "role": "authenticated"}';
select is(public.request_to_join(current_setting('l.ride')::uuid), 'requested', 'V asks to join');
reset role;
delete from pg_temp.signals;
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select is(public.answer_request(current_setting('l.ride')::uuid, '00000000-0000-4000-8000-000000000a05', false),
  'declined', 'L declines V');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a05') $$,
  '...V and L are told; the riders on the ride are not');
delete from pg_temp.signals;

-- ---------- a friend joins at once ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a06", "role": "authenticated"}';
select is(public.request_to_join(current_setting('l.friends')::uuid), 'joined',
  'W, L''s friend, joins the friends-only ride at once');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a06') $$,
  '...L and W are told');

-- ---------- plan changes, and "Got it" ----------
-- V asks on the friends' ride too (seeded), to have someone there who only asks.
insert into public.ride_members (ride_out_id, user_id, status)
values (current_setting('l.friends')::uuid, '00000000-0000-4000-8000-000000000a05', 'requested');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select lives_ok(
  $$ select public.move_meeting_point(current_setting('l.friends')::uuid, 'Berģi fuel', 56.99, 24.29) $$,
  'L moves the meeting point');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a05'),
            ('00000000-0000-4000-8000-000000000a06') $$,
  '...everyone who joined or asks is told, and L');
delete from pg_temp.signals;

set local role authenticated;
select lives_ok(
  $$ select public.move_meeting_point(current_setting('l.friends')::uuid, 'Berģi, the fuel station',
                                      56.99, 24.29) $$,
  'L only renames the place');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a06') $$,
  '...who sees the place''s name is told: not V, who only asks');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a06", "role": "authenticated"}';
select is(public.confirm_plan(current_setting('l.friends')::uuid), true, 'W taps "Got it"');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a06') $$,
  '...L is told, and W');
delete from pg_temp.signals;

-- ---------- a removal and a block look the same ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a02", "role": "authenticated"}';
select set_config('l.before', public.test_ride_view(current_setting('l.ride')::uuid)::text, true);
select ok(
  current_setting('l.before')::jsonb -> 'page' -> 0 ->> 'meeting_name' = 'Ulbroka fuel'
  and current_setting('l.before')::jsonb -> 'profiles' ? 'Liene'
  and current_setting('l.before')::jsonb -> 'state' -> 0 ->> 'my_status' = 'joined',
  'Before, S sees the ride, its meeting point and who leads it'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select is(public.remove_rider(current_setting('l.ride')::uuid, '00000000-0000-4000-8000-000000000a02'), true,
  'L removes S');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a02'),
            ('00000000-0000-4000-8000-000000000a03'), ('00000000-0000-4000-8000-000000000a04'),
            ('00000000-0000-4000-8000-000000000a07'), ('00000000-0000-4000-8000-000000000a09') $$,
  '...S, L and the riders on the ride are told, but not Y, who has blocked S');
select set_config('l.removed_signals',
  (select count(*) from pg_temp.signals where rider = '00000000-0000-4000-8000-000000000a02')::text, true);
delete from pg_temp.signals;

set local role authenticated;
select is(public.block_rider('00000000-0000-4000-8000-000000000a03'), true, 'L blocks T, who rides with her');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a03'),
            ('00000000-0000-4000-8000-000000000a04'), ('00000000-0000-4000-8000-000000000a07'),
            ('00000000-0000-4000-8000-000000000a08'), ('00000000-0000-4000-8000-000000000a09') $$,
  '...T, L and the riders on the ride are told, as for a removal');
select is(
  (select count(*) from pg_temp.signals where rider = '00000000-0000-4000-8000-000000000a03')::text,
  current_setting('l.removed_signals'),
  '...T as often as S was'
);
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a02", "role": "authenticated"}';
select set_config('l.removed', public.test_ride_view(current_setting('l.ride')::uuid)::text, true);
select is(
  current_setting('l.removed')::jsonb - 'rows' - 'riders' - 'state' - 'link',
  '{"page": null, "mine": null, "feed": null, "table": null, "point": null, "profiles": null}'::jsonb,
  'S no longer sees the ride anywhere, nor the profiles it showed her'
);
select is(
  jsonb_build_array(current_setting('l.removed')::jsonb -> 'rows', current_setting('l.removed')::jsonb -> 'riders'),
  jsonb_build_array(
    jsonb_build_array(jsonb_build_object('own', true, 'status', 'declined', 'created_at', now(),
      'decided_at', now(), 'plan_confirmed_at', null, 'bike_id', null)),
    jsonb_build_array(jsonb_build_object('own', true, 'status', 'declined', 'decided_at', now()))
  ),
  '...only her own place, declined'
);
select results_eq(
  $$ select my_status, destination_name, departs_at, cancelled, plan_changed_at, asking, joined, declined
     from public.my_ride_states() where ride_id = current_setting('l.ride')::uuid $$,
  $$ values ('declined'::text, null::text, null::timestamptz, null::boolean, null::timestamptz,
             '{}'::uuid[], '{}'::uuid[], '{}'::uuid[]) $$,
  '...and her state of the ride says no more than that'
);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a03", "role": "authenticated"}';
select is(
  public.test_ride_view(current_setting('l.ride')::uuid),
  current_setting('l.removed')::jsonb,
  'T, blocked, gets exactly the answers S gets, from every function and table'
);
select is(public.request_to_join(current_setting('l.ride')::uuid), 'closed', 'T can''t ask again: closed');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a02", "role": "authenticated"}';
select is(public.request_to_join(current_setting('l.ride')::uuid), 'closed', '...and S gets the same answer');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a05", "role": "authenticated"}';
-- (V still asks on L's other ride, which shows her who leads it.)
select is(
  public.test_ride_view(current_setting('l.ride')::uuid) - 'profiles',
  current_setting('l.removed')::jsonb - 'profiles',
  'V, whose request was declined, gets them too'
);

-- A decline or a removal is final (D74): the leader can't let the rider back in.
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select is(public.answer_request(current_setting('l.ride')::uuid, '00000000-0000-4000-8000-000000000a02', true),
  'not_pending', 'L can''t accept S after removing her');
select is(public.answer_request(current_setting('l.ride')::uuid, '00000000-0000-4000-8000-000000000a05', true),
  'not_pending', '...nor V after declining her');
select is(
  (select declined from public.my_ride_states() where ride_id = current_setting('l.ride')::uuid),
  array['00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000a03',
        '00000000-0000-4000-8000-000000000a05']::uuid[],
  'L''s state of the ride says whom she took off, so her app doesn''t say they left'
);
reset role;
select is_empty('select 1 from pg_temp.signals', 'None of these answers told anybody anything');

-- ---------- leaving, also by blocking the leader ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a08", "role": "authenticated"}';
select is(public.leave_ride_out(current_setting('l.ride')::uuid), true, 'Y leaves');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a04'),
            ('00000000-0000-4000-8000-000000000a07'), ('00000000-0000-4000-8000-000000000a08'),
            ('00000000-0000-4000-8000-000000000a09') $$,
  '...L, Y and the riders still on the ride are told');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a07", "role": "authenticated"}';
select is(public.block_rider('00000000-0000-4000-8000-000000000a01'), true, 'X, who rides with L, blocks L');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a04'),
            ('00000000-0000-4000-8000-000000000a07'), ('00000000-0000-4000-8000-000000000a09') $$,
  '...L is told as when a rider leaves');
delete from pg_temp.signals;
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select results_eq(
  $$ select joined, '00000000-0000-4000-8000-000000000a07'::uuid = any (declined),
            '00000000-0000-4000-8000-000000000a08'::uuid = any (declined)
     from public.my_ride_states() where ride_id = current_setting('l.ride')::uuid $$,
  $$ values (array['00000000-0000-4000-8000-000000000a04', '00000000-0000-4000-8000-000000000a09']::uuid[],
             false, false) $$,
  'For L, X is gone from the ride the way Y is'
);
reset role;

-- ---------- a deleted account ----------
set local request.jwt.claims to '';
delete from auth.users where id = '00000000-0000-4000-8000-000000000a09';
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a04') $$,
  'Z deletes her account: L and the riders on the ride are told');
delete from pg_temp.signals;

-- ---------- cancelling ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a01", "role": "authenticated"}';
select lives_ok($$ select public.cancel_ride_out(current_setting('l.friends')::uuid) $$, 'L cancels a ride');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a05'),
            ('00000000-0000-4000-8000-000000000a06') $$,
  '...everyone who joined or asked is told, and L');
delete from pg_temp.signals;

-- ---------- nothing about rides that are over ----------
set local request.jwt.claims to '';
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility) values
  ('00000000-0000-4000-8000-000000000af1', '00000000-0000-4000-8000-000000000a04', 'Kolka',
   now() - interval '13 hours', 'nearby'),
  ('00000000-0000-4000-8000-000000000af2', '00000000-0000-4000-8000-000000000a04', 'Ventspils',
   now() + interval '1 day', 'nearby');
insert into public.ride_members (ride_out_id, user_id, status, decided_at) values
  ('00000000-0000-4000-8000-000000000af1', '00000000-0000-4000-8000-000000000a06', 'joined', now());
update public.ride_outs set note = 'Thanks, all' where id = '00000000-0000-4000-8000-000000000af1';
delete from public.ride_outs where id = '00000000-0000-4000-8000-000000000af1';
select is_empty('select 1 from pg_temp.signals',
  'A ride that left over 12 hours ago tells nobody, not even when it is cleaned up');
delete from public.ride_outs where id = current_setting('l.friends')::uuid;
select is_empty('select 1 from pg_temp.signals', 'A cancelled ride that is cleaned up tells nobody either');

-- ---------- the leader deletes their account ----------
insert into public.ride_members (ride_out_id, user_id, status, decided_at) values
  ('00000000-0000-4000-8000-000000000af2', '00000000-0000-4000-8000-000000000a06', 'joined', now()),
  ('00000000-0000-4000-8000-000000000af2', '00000000-0000-4000-8000-000000000a05', 'requested', null),
  ('00000000-0000-4000-8000-000000000af2', '00000000-0000-4000-8000-000000000a02', 'left', now());
delete from pg_temp.signals;
delete from auth.users where id = '00000000-0000-4000-8000-000000000a04';
-- (L is told too: U was on L's ride.)
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000a01'::uuid), ('00000000-0000-4000-8000-000000000a05'),
            ('00000000-0000-4000-8000-000000000a06') $$,
  'U deletes their account: who joined or asked on U''s own ride is told, not S, who had left');
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000a06", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.my_ride_states() where ride_id = '00000000-0000-4000-8000-000000000af2' $$,
  '...and their state of it is gone, which the app shows as cancelled'
);
reset role;

select * from finish();
rollback;
