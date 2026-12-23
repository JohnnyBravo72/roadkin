-- Groups and privacy (M7 task 6; D53, D71; supabase/migrations/*_groups.sql). The owner allowed
-- members of one group to see each other's private profiles and to ask each other to be friends,
-- and owners and admins to see who asks to join, on three conditions (18 Dec 2026), each tested
-- here:
--   1. Blocks win: across a block, made by either rider, neither sees the other's private profile
--      or place in the group, and no friend request goes through, in either direction.
--   2. Invited riders stay private until they accept; only riders who ask are seen before joining,
--      and only by owners and admins.
--   3. Leaving or being removed ends the wider view at once, for both sides.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled
-- back.
--
-- Riders (36xx, which no other test file uses), all with private profiles found only by link: O
-- owns the group; A is its admin; M, P, L, R and B are members; K asks to join; I is O's friend,
-- whom O invites; S is a stranger.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

-- Groups and chat for the tester list only, as when these checks were written (*_groups_for_everyone.sql).
update private.app_switches set is_on = false;

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', 'aal1')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.g() returns uuid language sql as $$
  select current_setting('t.g')::uuid
$$;
-- What the signed-in rider sees of another: their profile, their place in the member list, their
-- row in group_members.
create function pg_temp.sees(suffix text) returns boolean language sql as $$
  select exists (select 1 from public.profiles where id = pg_temp.rider(suffix))
$$;
create function pg_temp.listed(suffix text) returns boolean language sql as $$
  select exists (select 1 from public.group_member_list(pg_temp.g()) where rider_id = pg_temp.rider(suffix))
$$;
create function pg_temp.row_seen(suffix text) returns boolean language sql as $$
  select exists (
    select 1 from public.group_members where group_id = pg_temp.g() and rider_id = pg_temp.rider(suffix)
  )
$$;
-- Whether a friend request from one rider may reach another (as send_kin_request asks it, with the
-- database owner's rights: run it after reset role).
create function pg_temp.reaches(from_suffix text, to_suffix text) returns boolean language plpgsql as $$
begin
  perform pg_temp.act_as(from_suffix);
  return private.can_reach(pg_temp.rider(to_suffix), null);
end;
$$;

select ok(
  not has_function_privilege('authenticated', 'private.shares_group(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.group_shows_profile(uuid)', 'execute'),
  'Riders can''t ask the group rules about anyone directly'
);

-- ---------- riders and the group ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000003601', 'po@example.test', '{"full_name": "Oskars"}'),
  ('00000000-0000-4000-8000-000000003602', 'pa@example.test', '{"full_name": "Alise"}'),
  ('00000000-0000-4000-8000-000000003603', 'pm@example.test', '{"full_name": "Matiss"}'),
  ('00000000-0000-4000-8000-000000003604', 'pp@example.test', '{"full_name": "Paula"}'),
  ('00000000-0000-4000-8000-000000003605', 'pk@example.test', '{"full_name": "Kaspars"}'),
  ('00000000-0000-4000-8000-000000003606', 'pi@example.test', '{"full_name": "Ieva"}'),
  ('00000000-0000-4000-8000-000000003607', 'pl@example.test', '{"full_name": "Liga"}'),
  ('00000000-0000-4000-8000-000000003608', 'pr@example.test', '{"full_name": "Rolands"}'),
  ('00000000-0000-4000-8000-000000003609', 'pb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000003610', 'ps@example.test', '{"full_name": "Sandis"}');
update public.profiles
set age_confirmed_at = now(), avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
where id::text like '00000000-0000-4000-8000-0000000036%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000036%';
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('3601'), pg_temp.rider('3606'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('3601');
select set_config('t.g', public.create_group('Privātie braucēji', null, 'riga', 'ask')::text, true);
-- The members, set up directly: groups.test.sql tests the ways in.
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
select pg_temp.g(), pg_temp.rider(s), case when s = '3602' then 'admin' else 'member' end, 'member', now()
from unnest(array['3602', '3603', '3604', '3607', '3608', '3609']) s;
set local role authenticated;

-- ---------- what the group shows ----------
select pg_temp.act_as('3610');
select ok(not pg_temp.sees('3603'), 'A stranger doesn''t see a member''s private profile');
select pg_temp.act_as('3603');
select ok(pg_temp.sees('3604') and pg_temp.listed('3604'),
  'Members see each other''s private profiles and places in the group');
select pg_temp.act_as('3604');
select ok(pg_temp.sees('3603'), '...both ways');
reset role;
select ok(pg_temp.reaches('3603', '3604') and pg_temp.reaches('3604', '3603'),
  '...and may ask each other to be friends');
set local role authenticated;

-- ---------- 1. blocks win ----------
select pg_temp.act_as('3604');
select ok(public.block_rider(pg_temp.rider('3603')), 'P blocks M; both stay in the group');
select pg_temp.act_as('3603');
select ok(not pg_temp.sees('3604'), 'M, whom P blocked, no longer sees P''s private profile');
select ok(not pg_temp.listed('3604') and not pg_temp.row_seen('3604'), '...nor P''s place in the group');
select results_eq($$ select result from public.send_kin_request(pg_temp.rider('3604')) $$,
  $$ values ('unavailable'::text) $$, '...nor can ask P to be friends');
select pg_temp.act_as('3604');
select ok(not pg_temp.sees('3603'), 'P, who blocked M, doesn''t see M''s private profile either');
select ok(not pg_temp.listed('3603') and not pg_temp.row_seen('3603'), '...nor M''s place in the group');
select results_eq($$ select result from public.send_kin_request(pg_temp.rider('3603')) $$,
  $$ values ('unavailable'::text) $$, '...nor can ask M to be friends');
reset role;
select ok(not pg_temp.reaches('3603', '3604') and not pg_temp.reaches('3604', '3603'),
  'The group lets no friend request through a block, either way');
set local role authenticated;
select pg_temp.act_as('3602');
select ok(pg_temp.sees('3603') and pg_temp.sees('3604') and pg_temp.listed('3603') and pg_temp.listed('3604'),
  'Everyone else in the group still sees both');

-- ---------- 2. invited riders stay private until they accept ----------
select pg_temp.act_as('3601');
select is(public.invite_to_group(pg_temp.g(), pg_temp.rider('3606')), 'invited', 'O invites I, a friend');
select ok(pg_temp.listed('3606'), '...and, as I''s friend, sees the invite in the list');
select pg_temp.act_as('3602');
select ok(not pg_temp.sees('3606'), 'An invited rider stays private to the group''s admins');
select ok(not pg_temp.listed('3606') and not pg_temp.row_seen('3606'), '...who don''t see the invite either');
select pg_temp.act_as('3603');
select ok(not pg_temp.sees('3606'), '...and to its members');
select pg_temp.act_as('3606');
select ok(not pg_temp.sees('3602') and not pg_temp.sees('3603'),
  'Before accepting, I sees no member''s private profile');
select is_empty($$ select 1 from public.group_member_list(pg_temp.g()) $$, '...nor the member list');
reset role;
select ok(not pg_temp.reaches('3606', '3603') and not pg_temp.reaches('3602', '3606'),
  '...and no friend request goes through the group, either way');
set local role authenticated;
select pg_temp.act_as('3606');
select is(public.answer_group_invite(pg_temp.g(), true), 'joined', 'I accepts');
select ok(pg_temp.sees('3602') and pg_temp.sees('3603'), '...and now sees the members');
select pg_temp.act_as('3602');
select ok(pg_temp.sees('3606') and pg_temp.listed('3606'), '...who now see I');

-- Asking to join.
select pg_temp.act_as('3605');
select results_eq($$ select result from public.ask_to_join(pg_temp.g()) $$, $$ values ('requested'::text) $$,
  'K asks to join');
select ok(not pg_temp.sees('3601') and not pg_temp.sees('3602') and not pg_temp.sees('3603'),
  '...and sees no member''s private profile while asking');
select pg_temp.act_as('3601');
select ok(pg_temp.sees('3605') and pg_temp.listed('3605'), 'The owner sees who asks');
select pg_temp.act_as('3602');
select ok(pg_temp.sees('3605') and pg_temp.listed('3605'), '...and so do admins');
select pg_temp.act_as('3603');
select ok(not pg_temp.sees('3605') and not pg_temp.listed('3605'), '...but not the other members');
reset role;
select ok(not pg_temp.reaches('3601', '3605') and not pg_temp.reaches('3605', '3601'),
  'Seeing a request doesn''t let a friend request through, either way');
set local role authenticated;
select pg_temp.act_as('3605');
select ok(public.block_rider(pg_temp.rider('3602')), 'K blocks A, an admin');
select pg_temp.act_as('3602');
select ok(not pg_temp.sees('3605') and not pg_temp.listed('3605'), '...who no longer sees K or the request');
select pg_temp.act_as('3601');
select is(public.answer_join_request(pg_temp.g(), pg_temp.rider('3605'), false), 'declined', 'O declines K');
select ok(not pg_temp.sees('3605'), '...and K is private to O again');

-- ---------- 3. leaving or being removed ends it at once ----------
select pg_temp.act_as('3607');
select ok(pg_temp.sees('3603'), 'L sees M while both are members');
select results_eq($$ select result from public.leave_group(pg_temp.g()) $$, $$ values ('left'::text) $$,
  'L leaves');
select ok(not pg_temp.sees('3603'), '...and at once no longer sees M''s private profile');
select pg_temp.act_as('3603');
select ok(not pg_temp.sees('3607') and not pg_temp.listed('3607'), '...nor M L''s');
select pg_temp.act_as('3601');
select is(public.remove_from_group(pg_temp.g(), pg_temp.rider('3608')), 'removed', 'O removes R');
select is(public.remove_from_group(pg_temp.g(), pg_temp.rider('3609'), true), 'banned', '...and bans B');
select pg_temp.act_as('3608');
select ok(not pg_temp.sees('3603') and not pg_temp.sees('3601'), 'R no longer sees the members'' private profiles');
select pg_temp.act_as('3609');
select ok(not pg_temp.sees('3603') and not pg_temp.sees('3601'), '...nor does B');
select pg_temp.act_as('3603');
select ok(not pg_temp.sees('3608') and not pg_temp.sees('3609'), '...nor the members theirs');
select pg_temp.act_as('3601');
select ok(not pg_temp.sees('3608') and not pg_temp.sees('3609') and not pg_temp.listed('3608')
          and not pg_temp.listed('3609'), '...the owner included');
reset role;
select ok(
  not pg_temp.reaches('3607', '3603') and not pg_temp.reaches('3603', '3607')
  and not pg_temp.reaches('3608', '3603') and not pg_temp.reaches('3603', '3608')
  and not pg_temp.reaches('3609', '3603') and not pg_temp.reaches('3603', '3609'),
  'After leaving or removal no friend request goes through the group, either way'
);

-- A group a moderator closes (task 9) shows nobody either.
select pg_temp.act_as(null);
update public.groups set status = 'closed' where id = pg_temp.g();
set local role authenticated;
select pg_temp.act_as('3603');
select ok(not pg_temp.sees('3602') and not pg_temp.sees('3606'), 'A closed group shows nobody''s private profile');

select * from finish();
rollback;
