-- Groups and chat open to every signed-in rider who is 16 or older, behind an admin's switch
-- (supabase/migrations/*_groups_for_everyone.sql; the project owner's OK of 22 Dec 2026, replacing
-- D55's tester list). Runs in CI on every push (npm run test:db locally, which needs Docker). One
-- transaction, rolled back.
--
-- Riders (50xx, which no other test file uses): P and Q are 16 or older, friends, and not testers;
-- U hasn't said they are 16; T is a tester; M is a moderator; A is an admin; S is 16 or older and
-- nobody's friend.
begin;

create extension if not exists pgtap with schema extensions;

select plan(21);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             -- When the code was typed, as a real token says (D80: it counts for 12 hours).
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'private.app_switches'::regclass)
  and not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.app_switches', p)
  ),
  'Nobody reaches the switch but the functions'
);
select is((select is_on from private.app_switches where key = 'groups_for_everyone'), true,
  'It starts on');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005001', 'gp@example.test', '{"full_name": "Pauls"}'),
  ('00000000-0000-4000-8000-000000005002', 'gu@example.test', '{"full_name": "Uldis"}'),
  ('00000000-0000-4000-8000-000000005003', 'gq@example.test', '{"full_name": "Kvido"}'),
  ('00000000-0000-4000-8000-000000005004', 'gm@example.test', '{"full_name": "Mārtiņš"}'),
  ('00000000-0000-4000-8000-000000005005', 'ga@example.test', '{"full_name": "Alise"}'),
  ('00000000-0000-4000-8000-000000005006', 'gt@example.test', '{"full_name": "Toms"}'),
  ('00000000-0000-4000-8000-000000005007', 'gs@example.test', '{"full_name": "Sandra"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000050%' and id <> pg_temp.rider('5002');
insert into private.testers (rider_id) values (pg_temp.rider('5006'));
insert into private.staff (user_id, role) values
  (pg_temp.rider('5004'), 'moderator'), (pg_temp.rider('5005'), 'admin');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('5001'), pg_temp.rider('5003'), 'accepted', now());

-- ---------- on ----------
set local role authenticated;
select pg_temp.act_as('5001');
select is(public.groups_open_to_me(), true, 'On: groups and chat are open to a rider who is 16 or older, not a tester');
select isnt(public.create_group('Kurzemes ceļš', null, 'kurzeme', 'invite'), null::uuid, '...who makes a group');
select is(public.can_message(pg_temp.rider('5003')), true, '...and may write to a friend');
select set_config('test.chat', public.open_direct_chat(pg_temp.rider('5003'))::text, true);
select isnt(public.send_message(current_setting('test.chat')::uuid, 'Sveiks!'), null::bigint,
  '...and does');
select is(public.can_message(pg_temp.rider('5007')), false,
  'Direct messages still only between friends');
select throws_ok($$ select public.open_direct_chat(pg_temp.rider('5007')) $$, '42501',
  'chat.unavailable', '...whatever the app sends');
select pg_temp.act_as('5002');
select is(public.groups_open_to_me(), false, 'Never to a rider who hasn''t said they are 16 or older');
select throws_ok($$ select public.create_group('Mana grupa', null, 'riga', 'invite') $$,
  '42501', 'group.age', '...who still can''t make a group');

-- ---------- who turns it off ----------
select pg_temp.act_as('5001');
select throws_ok($$ select public.set_groups_for_everyone(false) $$, '42501', 'admin.forbidden',
  'A rider can''t turn it off');
select pg_temp.act_as('5004', 'aal2');
select throws_ok($$ select public.set_groups_for_everyone(false) $$, '42501', 'admin.forbidden',
  '...nor a moderator');
select pg_temp.act_as('5005', 'aal1');
select throws_ok($$ select public.set_groups_for_everyone(false) $$, '42501', 'admin.forbidden',
  '...nor an admin without the second factor');
select pg_temp.act_as('5005', 'aal2');
select is(public.set_groups_for_everyone(false), false, 'An admin with it turns it off');
select is(public.groups_for_everyone(), false, '...and reads it');

-- ---------- off ----------
select pg_temp.act_as('5001');
select is(public.groups_open_to_me(), false, 'Off: closed to a rider who isn''t a tester');
select throws_ok($$ select public.create_group('Vidzemes ceļš', null, 'vidzeme', 'invite') $$,
  '42501', 'group.testers_only', '...who can''t make a group');
select throws_ok($$ select public.send_message(current_setting('test.chat')::uuid, 'Vēl?') $$,
  '42501', 'group.testers_only', '...nor write to a friend');
select pg_temp.act_as('5006');
select is(public.groups_open_to_me(), true, '...and still open to a tester, as before');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select action, actor_id, after ->> 'is_on' from public.admin_audit_log
     where table_name = 'app_switches' $$,
  $$ values ('update'::text, pg_temp.rider('5005'), 'false'::text) $$,
  'Turning it off is in the audit log, with who did it'
);

-- ---------- on again ----------
set local role authenticated;
select pg_temp.act_as('5005', 'aal2');
select public.set_groups_for_everyone(true);
select pg_temp.act_as('5001');
select is(public.groups_open_to_me(), true, 'On again: open to everyone 16 or older');

select * from finish();
rollback;
