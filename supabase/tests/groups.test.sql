-- Groups (M7 task 6, RK-204, RK-222, RK-224; D53, D55, D71; supabase/migrations/*_groups.sql): who may
-- create, find, ask, join and invite; the three join modes and the 24 hours before a more open one;
-- declines and bans nobody is told of; roles, handing over and the last one out; blocks; limits;
-- a suspended rider; account deletion. groups_races.test.sql has the races for the last place and
-- the last owner. Runs in CI on every push (npm run test:db locally, which needs Docker). One
-- transaction, rolled back.
--
-- Riders (30xx, which no other test file uses): O Olga owns groups; A Arturs and M Maija are her
-- friends (and each other's); S Sergejs is a stranger; N Nils isn't on the tester list; Y is under
-- 16 (hasn't said otherwise); B Baiba, R Rihards, Z Zane and W Vilis are testers. O, A, M, B and R
-- have accounts 10 days old with a photo; Z and W don't.
begin;

create extension if not exists pgtap with schema extensions;

select plan(92);

-- Groups and chat for the tester list only, as when these checks were written (*_groups_for_everyone.sql).
update private.app_switches set is_on = false;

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
create function pg_temp.g(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;

-- ---------- structure ----------
select ok(
  (select bool_and(c.relrowsecurity) from pg_class c
   where c.oid in ('public.groups'::regclass, 'public.group_members'::regclass,
                   'private.group_open_joins'::regclass)),
  'Row level security is on for every group table'
);
select ok(
  not exists (
    select 1 from unnest(array['public.groups', 'public.group_members']) t
    cross join unnest(array['insert', 'update', 'delete']) p
    where has_table_privilege('authenticated', t, p) or has_table_privilege('anon', t, p)
  ),
  'Riders write groups only through the functions'
);
select ok(
  not has_function_privilege('anon', 'public.create_group(text, text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.find_groups(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'private.pass_group_on(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.notify_group(uuid, text, uuid)', 'execute'),
  'Visitors reach none of it; riders can''t call the inner steps'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000003001', 'go@example.test', '{"full_name": "Olga"}'),
  ('00000000-0000-4000-8000-000000003002', 'ga@example.test', '{"full_name": "Arturs"}'),
  ('00000000-0000-4000-8000-000000003003', 'gm@example.test', '{"full_name": "Maija"}'),
  ('00000000-0000-4000-8000-000000003004', 'gs@example.test', '{"full_name": "Sergejs"}'),
  ('00000000-0000-4000-8000-000000003005', 'gn@example.test', '{"full_name": "Nils"}'),
  ('00000000-0000-4000-8000-000000003006', 'gy@example.test', '{"full_name": "Young"}'),
  ('00000000-0000-4000-8000-000000003007', 'gb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000003008', 'gz@example.test', '{"full_name": "Zane"}'),
  ('00000000-0000-4000-8000-000000003009', 'gr@example.test', '{"full_name": "Rihards"}'),
  ('00000000-0000-4000-8000-000000003010', 'gw@example.test', '{"full_name": "Vilis"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000030%' and id <> pg_temp.rider('3006');
update public.profiles set avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
where id in (pg_temp.rider('3001'), pg_temp.rider('3002'), pg_temp.rider('3003'), pg_temp.rider('3007'),
             pg_temp.rider('3009'));
insert into private.testers (rider_id)
select id from public.profiles
where id::text like '00000000-0000-4000-8000-0000000030%' and id <> pg_temp.rider('3005');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('3001'), pg_temp.rider('3002'), 'accepted', now()),
  (pg_temp.rider('3001'), pg_temp.rider('3003'), 'accepted', now()),
  (pg_temp.rider('3001'), pg_temp.rider('3005'), 'accepted', now()),
  (pg_temp.rider('3003'), pg_temp.rider('3002'), 'accepted', now());

-- ---------- who may ----------
set local role authenticated;
select pg_temp.act_as('3005');
select throws_ok($$ select public.create_group('Night owls', null, 'riga', 'invite') $$,
  '42501', 'group.testers_only', 'Until the beta, only riders on the tester list make groups');
select pg_temp.act_as('3006');
select throws_ok($$ select public.create_group('Night owls', null, 'riga', 'invite') $$,
  '42501', 'group.age', '...who said they are 16 or older');

-- ---------- creating ----------
select pg_temp.act_as('3001');
select set_config('t.g1',
  public.create_group('  Vidzemes   braucēji ', 'Weekend rides', 'vidzeme', 'ask')::text, true);
select is((select name from public.groups where id = pg_temp.g('g1')), 'Vidzemes braucēji',
  'O makes a group; its name is tidied');
select results_eq(
  $$ select role, status from public.group_members where group_id = pg_temp.g('g1') $$,
  $$ values ('owner'::text, 'member'::text) $$,
  '...and owns it'
);
select throws_ok($$ select public.create_group('RoadKin Rīga', null, 'riga', 'invite') $$,
  '22023', 'group.name_reserved', 'A name can''t look like RoadKin itself');
select throws_ok($$ select public.create_group('SOS team', null, 'riga', 'invite') $$,
  '22023', 'group.name_reserved', '...nor like an emergency service or staff');
select throws_ok($$ select public.create_group('ab', null, 'riga', 'invite') $$,
  '22023', 'group.name', 'A name has 3 to 40 characters');
select throws_ok($$ select public.create_group('Kurzemes ceļi', null, 'tallinn', 'ask') $$,
  '22023', 'group.region', 'A region from the list, never a place');
select set_config('t.g2', public.create_group('Ģimenes brauciens', null, 'riga', 'invite')::text, true);
select set_config('t.g3', public.create_group('Solo', null, 'latgale', 'invite')::text, true);
select throws_ok($$ select public.create_group('Fourth', null, 'riga', 'invite') $$,
  '22023', 'group.too_many_owned', 'A rider owns at most 3 groups');
select pg_temp.act_as('3008');
select throws_ok($$ select public.create_group('Zanes grupa', null, 'riga', 'ask') $$,
  '22023', 'group.not_ready', 'A listed group needs an account 7 days old with a photo');
select lives_ok($$ select public.create_group('Zanes draugi', null, 'riga', 'invite') $$,
  '...an invite-only one doesn''t');

-- ---------- finding ----------
select pg_temp.act_as('3004');
select results_eq(
  $$ select name, members, join_mode, coalesce(my_status, 'none') from public.find_groups('BRAUC') $$,
  $$ values ('Vidzemes braucēji'::text, 1, 'ask'::text, 'none'::text) $$,
  'S finds the group by a part of its name, with its member count and mode'
);
select is_empty($$ select 1 from public.find_groups(null, 'kurzeme') $$, '...not in another region');
select ok(
  not exists (select 1 from public.find_groups() where id in (pg_temp.g('g2'), pg_temp.g('g3'))),
  'An invite-only group is never listed'
);
select is((select count(*)::integer from public.groups), 0, 'S reads no group directly');

-- ---------- asking, and a decline nobody is told of ----------
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('requested'::text) $$,
  'S asks to join');
select is((select my_status from public.group_page(pg_temp.g('g1'))), 'requested', '...and sees it waiting');
select pg_temp.act_as('3001');
select results_eq(
  $$ select display_name, role, status from public.group_member_list(pg_temp.g('g1')) $$,
  $$ values ('Olga'::text, 'owner'::text, 'member'::text), ('Sergejs', 'member', 'requested') $$,
  'O sees the request in the member list'
);
select is((select count(*)::integer from public.profiles where id = pg_temp.rider('3004')), 1,
  '...and S''s profile, though it is private');
select is(public.answer_join_request(pg_temp.g('g1'), pg_temp.rider('3004'), false), 'declined', 'O declines');
select is((select count(*)::integer from public.group_member_list(pg_temp.g('g1'))
           where rider_id = pg_temp.rider('3004')), 0, '...and the request leaves her list');
select pg_temp.act_as('3004');
select is((select my_status from public.group_page(pg_temp.g('g1'))), 'requested',
  'S isn''t told: the request still looks open');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('requested'::text) $$,
  '...and asking again changes nothing');
select results_eq(
  $$ select result, ask_again_at > now() + interval '29 days' from public.leave_group(pg_temp.g('g1')) $$,
  $$ values ('withdrawn'::text, true) $$,
  'S takes the request back, and may ask again only 30 days after asking'
);
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('too_soon'::text) $$,
  '...so asking now is too soon');

-- ---------- a request accepted ----------
select pg_temp.act_as('3008');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('requested'::text) $$,
  'Z asks too');
select pg_temp.act_as('3001');
select is(public.answer_join_request(pg_temp.g('g1'), pg_temp.rider('3008'), true), 'joined', 'O lets Z in');
select pg_temp.act_as('3008');
select is((select count(*)::integer from public.profiles where id = pg_temp.rider('3001')), 1,
  'Members see each other''s profiles');
select set_eq($$ select display_name from public.group_member_list(pg_temp.g('g1')) $$,
  $$ values ('Olga'), ('Zane') $$, '...and who is in the group');
reset role;
select ok(private.can_reach(pg_temp.rider('3001'), null), 'Members can ask each other to be friends');
select pg_temp.act_as('3004');
select ok(not private.can_reach(pg_temp.rider('3001'), null), '...a rider who only asked can''t');
set local role authenticated;

-- ---------- invites ----------
select pg_temp.act_as('3001');
select is(public.invite_to_group(pg_temp.g('g1'), pg_temp.rider('3003')), 'invited', 'O invites her friend M');
select is(public.invite_to_group(pg_temp.g('g1'), pg_temp.rider('3004')), 'unavailable', '...not a stranger');
select is(public.invite_to_group(pg_temp.g('g1'), pg_temp.rider('3005')), 'unavailable',
  '...nor a friend who isn''t on the tester list');
select pg_temp.act_as('3003');
select is((select count(*)::integer from public.groups where id = pg_temp.g('g1')), 1, 'M, invited, sees the group');
select is((select my_status from public.my_groups() where id = pg_temp.g('g1')), 'invited', '...among her groups');
select is(public.answer_group_invite(pg_temp.g('g1'), true), 'joined', 'M accepts');
select is(public.invite_to_group(pg_temp.g('g1'), pg_temp.rider('3002')), 'invited',
  'A member invites a friend while the group is listed');
select pg_temp.act_as('3002');
select is(public.answer_group_invite(pg_temp.g('g1'), false), 'declined', 'A declines');
select is_empty($$ select 1 from public.my_groups() where id = pg_temp.g('g1') $$, '...and nothing is left of it');
select pg_temp.act_as('3001');
select is(public.invite_to_group(pg_temp.g('g2'), pg_temp.rider('3003')), 'invited', 'O invites M to her invite-only group');
select pg_temp.act_as('3003');
select is(public.answer_group_invite(pg_temp.g('g2'), true), 'joined', '...M joins');
select throws_ok($$ select public.invite_to_group(pg_temp.g('g2'), pg_temp.rider('3002')) $$,
  '42501', 'group.not_allowed', '...but only the owner and admins invite to an invite-only group');

-- ---------- roles ----------
select pg_temp.act_as('3001');
select is(public.set_group_role(pg_temp.g('g1'), pg_temp.rider('3003'), 'admin'), 'done', 'O makes M an admin');
select pg_temp.act_as('3003');
select throws_ok($$ select public.remove_from_group(pg_temp.g('g1'), pg_temp.rider('3001')) $$,
  '42501', 'group.not_allowed', 'An admin can''t remove the owner');
select throws_ok($$ select * from public.set_join_mode(pg_temp.g('g1'), 'anyone') $$,
  '42501', 'group.not_owner', '...nor change the join mode');

-- ---------- a more open mode waits 24 hours ----------
select pg_temp.act_as('3001');
select results_eq(
  $$ select result, applies_at > now() + interval '23 hours' from public.set_join_mode(pg_temp.g('g1'), 'anyone') $$,
  $$ values ('pending'::text, true) $$,
  'O opens the group to anyone: it applies in 24 hours'
);
reset role;
select pg_temp.act_as(null);
select is((select count(*)::integer from public.notifications
           where kind = 'group_opening' and group_id = pg_temp.g('g1')
             and rider_id in (pg_temp.rider('3003'), pg_temp.rider('3008'))), 2,
  'Every member is told now');
select is((select count(*)::integer from public.notifications
           where kind = 'group_opening' and rider_id = pg_temp.rider('3001')), 0, '...but not O, who did it');
select ok(private.wants_push(pg_temp.rider('3003'), 'group_opening'), '...and it is always pushed');
set local role authenticated;
select pg_temp.act_as('3009');
select results_eq(
  $$ select join_mode, pending_join_mode from public.find_groups('braucēji') $$,
  $$ values ('ask'::text, 'anyone'::text) $$,
  'For now it is still Ask to join, and says what waits'
);
select is(public.join_group(pg_temp.g('g1')), 'unavailable', '...so nobody joins at once yet');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('requested'::text) $$,
  'R asks');
select pg_temp.act_as('3001');
select is(public.answer_join_request(pg_temp.g('g1'), pg_temp.rider('3009'), true), 'joined', '...O lets R in');
select pg_temp.act_as('3009');
select ok(exists (select 1 from public.my_notifications() where kind = 'group_opening' and group_id = pg_temp.g('g1')),
  'A rider who joins while it waits is told too');

reset role;
select pg_temp.act_as(null);
update public.groups set pending_from = now() - interval '1 minute' where id = pg_temp.g('g1');
set local role authenticated;
select pg_temp.act_as('3007');
select results_eq(
  $$ select join_mode, coalesce(pending_join_mode, 'none') from public.find_groups('braucēji') $$,
  $$ values ('anyone'::text, 'none'::text) $$,
  '24 hours later it is Anyone can join, with no job needed'
);
select is(public.join_group(pg_temp.g('g1')), 'joined', '...and B joins at once');
select pg_temp.act_as('3010');
select is(public.join_group(pg_temp.g('g1')), 'not_ready', '...which needs an account 7 days old with a photo');

select pg_temp.act_as('3001');
select results_eq($$ select result from public.set_join_mode(pg_temp.g('g1'), 'ask') $$, $$ values ('applied'::text) $$,
  'A less open mode applies at once');
select results_eq($$ select result from public.set_join_mode(pg_temp.g('g1'), 'anyone') $$, $$ values ('pending'::text) $$,
  'Opened again, it waits again');
select results_eq($$ select result from public.set_join_mode(pg_temp.g('g1'), 'ask') $$, $$ values ('applied'::text) $$,
  '...and going back cancels the change still waiting');
select pg_temp.act_as('3003');
select is((select count(*)::integer from public.my_notifications() where kind = 'group_opening'), 0,
  '...so the notice about it goes');

-- ---------- blocks ----------
select pg_temp.act_as('3008');
select ok(public.block_rider(pg_temp.rider('3003')), 'Z blocks M');
select pg_temp.act_as('3003');
select is((select count(*)::integer from public.group_member_list(pg_temp.g('g1'))
           where rider_id = pg_temp.rider('3008')), 0, 'M no longer sees Z in the group');
select pg_temp.act_as('3008');
select is((select count(*)::integer from public.group_member_list(pg_temp.g('g1'))
           where rider_id = pg_temp.rider('3003')), 0, '...nor does Z, who blocked M, see M');
select pg_temp.act_as('3007');
select ok(public.block_rider(pg_temp.rider('3001')), 'B blocks O, the owner');
select is_empty($$ select 1 from public.group_page(pg_temp.g('g1')) $$,
  'A group whose owner and the rider blocked each other doesn''t exist for the rider');
reset role;
select pg_temp.act_as(null);
select is((select count(*)::integer from public.group_members
           where group_id = pg_temp.g('g1') and rider_id = pg_temp.rider('3007')), 0, '...and B''s place is gone');
set local role authenticated;

-- ---------- a ban nobody is told of ----------
select pg_temp.act_as('3001');
select is(public.remove_from_group(pg_temp.g('g1'), pg_temp.rider('3009'), true), 'banned', 'O bans R');
select pg_temp.act_as('3009');
select is((select coalesce(my_status, 'none') from public.group_page(pg_temp.g('g1'))), 'none',
  'R sees the group like any listed one');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('requested'::text) $$,
  'R asks to join again, and it looks like any request');
select is((select my_status from public.group_page(pg_temp.g('g1'))), 'requested', '...that waits');
select pg_temp.act_as('3001');
select is((select count(*)::integer from public.group_member_list(pg_temp.g('g1'))
           where rider_id = pg_temp.rider('3009')), 0, '...but it never reaches O');

-- ---------- handing over, and the last one out ----------
select is(public.hand_over_group(pg_temp.g('g1'), pg_temp.rider('3008')), 'not_ready',
  'A listed group goes only to an account 7 days old with a photo');
select is(public.hand_over_group(pg_temp.g('g1'), pg_temp.rider('3003')), 'done', 'O hands the group to M');
select results_eq(
  $$ select rider_id, role from public.group_members
     where group_id = pg_temp.g('g1') and role <> 'member' order by role desc $$,
  $$ values ('00000000-0000-4000-8000-000000003003'::uuid, 'owner'::text),
            ('00000000-0000-4000-8000-000000003001'::uuid, 'admin'::text) $$,
  '...and stays on as an admin'
);
select pg_temp.act_as('3003');
select results_eq($$ select result from public.leave_group(pg_temp.g('g1')) $$, $$ values ('left'::text) $$,
  'M leaves');
select pg_temp.act_as('3001');
select is((select rider_id from public.group_members where group_id = pg_temp.g('g1') and role = 'owner'),
  pg_temp.rider('3001'), '...and the longest-serving admin, O, owns it again');
select results_eq($$ select result from public.leave_group(pg_temp.g('g3')) $$, $$ values ('left'::text) $$,
  'O leaves the group only she is in');
reset role;
select pg_temp.act_as(null);
select is((select count(*)::integer from public.groups where id = pg_temp.g('g3')), 0, '...and it is gone');

-- ---------- limits ----------
insert into public.groups (id, name, region, join_mode)
select ('00000000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, 'Filler ' || n, 'riga', 'ask'
from generate_series(1, 21) n;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
select ('00000000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, pg_temp.rider('3010'),
  'member', 'member', now()
from generate_series(1, 20) n;
insert into public.group_members (group_id, rider_id, role, status, asked_at)
select ('00000000-0000-4000-8000-0000000031' || lpad(n::text, 2, '0'))::uuid, pg_temp.rider('3004'),
  'member', 'requested', now()
from generate_series(1, 10) n;
insert into public.groups (id, name, region, join_mode)
values ('00000000-0000-4000-8000-000000003150', 'Atvērtie', 'riga', 'anyone');
insert into public.group_members (group_id, rider_id, role, status, joined_at)
values ('00000000-0000-4000-8000-000000003150', pg_temp.rider('3001'), 'owner', 'member', now());
insert into private.group_open_joins (rider_id, group_id)
select pg_temp.rider('3002'), '00000000-0000-4000-8000-000000003150' from generate_series(1, 5);
set local role authenticated;
select pg_temp.act_as('3010');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('g1')) $$, $$ values ('limit'::text) $$,
  'A rider is in at most 20 groups');
select pg_temp.act_as('3004');
select results_eq($$ select result from public.ask_to_join('00000000-0000-4000-8000-000000003121') $$,
  $$ values ('daily_limit'::text) $$, '...asks to join at most 10 in 24 hours');
select pg_temp.act_as('3002');
select is(public.join_group('00000000-0000-4000-8000-000000003150'), 'daily_limit',
  '...and joins at most 5 at once in a day');

-- ---------- a suspended rider ----------
reset role;
select pg_temp.act_as(null);
insert into private.suspensions (rider_id, until, reason)
values (pg_temp.rider('3002'), now() + interval '1 day', 'Spam');
set local role authenticated;
select pg_temp.act_as('3002');
select throws_ok($$ select public.create_group('Artura grupa', null, 'riga', 'invite') $$,
  '42501', 'account.suspended', 'A suspended rider can''t make a group');
select throws_ok($$ select * from public.ask_to_join(pg_temp.g('g1')) $$,
  '42501', 'account.suspended', '...nor ask to join one');

-- ---------- an account deleted ----------
reset role;
select pg_temp.act_as(null);
delete from auth.users where id = pg_temp.rider('3001');
select is(
  (select count(*)::integer from public.groups g
   where g.id in (pg_temp.g('g1'), pg_temp.g('g2'))
     and not exists (select 1 from public.group_members m where m.group_id = g.id and m.role = 'owner')),
  0, 'When an owner''s account goes, each of their groups passes to someone'
);
select is((select rider_id from public.group_members where group_id = pg_temp.g('g2') and role = 'owner'),
  pg_temp.rider('3003'), '...M takes over O''s invite-only group');

-- ---------- retention ----------
update public.group_members set asked_at = now() - interval '31 days'
where rider_id = pg_temp.rider('3004') and status = 'requested';
select is(private.delete_old_group_requests(), 10, 'Requests 30 days old go at night');
select is((select count(*)::integer from public.group_members
           where group_id = pg_temp.g('g1') and rider_id = pg_temp.rider('3009') and status = 'banned'), 1,
  '...bans stay');

select * from finish();
rollback;
