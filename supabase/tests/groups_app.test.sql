-- Groups in the app for members (M7 task 7; supabase/migrations/*_groups_app.sql): who may use
-- groups yet (Home's row), who sent an invite, and Report group. Runs in CI on every push
-- (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (37xx, which no other test file uses): O owns two groups, one listed (Ask to join) and one
-- invite-only; A is their admin and I's friend; I is invited; S is a stranger on the tester list;
-- N isn't on it; Y hasn't said they are 16 or older; X is blocked by O.
begin;

create extension if not exists pgtap with schema extensions;

select plan(19);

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
create function pg_temp.g(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;

select ok(
  not has_function_privilege('anon', 'public.groups_open_to_me()', 'execute')
  and not has_function_privilege('anon', 'public.my_groups()', 'execute')
  and not has_function_privilege('anon', 'public.report_group(uuid, text, text, text)', 'execute'),
  'Visitors reach none of it'
);

-- ---------- riders and groups ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000003701', 'ao@example.test', '{"full_name": "Oskars"}'),
  ('00000000-0000-4000-8000-000000003702', 'aa@example.test', '{"full_name": "Alise"}'),
  ('00000000-0000-4000-8000-000000003703', 'ai@example.test', '{"full_name": "Ieva"}'),
  ('00000000-0000-4000-8000-000000003704', 'as@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-000000003705', 'an@example.test', '{"full_name": "Nils"}'),
  ('00000000-0000-4000-8000-000000003706', 'ay@example.test', '{"full_name": "Young"}'),
  ('00000000-0000-4000-8000-000000003707', 'ax@example.test', '{"full_name": "Xenija"}');
update public.profiles
set age_confirmed_at = now(), avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
where id::text like '00000000-0000-4000-8000-0000000037%' and id <> pg_temp.rider('3706');
insert into private.testers (rider_id)
select id from public.profiles
where id::text like '00000000-0000-4000-8000-0000000037%' and id <> pg_temp.rider('3705');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('3702'), pg_temp.rider('3703'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('3701');
select set_config('t.listed', public.create_group('Gaujas līkumi', 'Sunday rides', 'vidzeme', 'ask')::text, true);
select set_config('t.closed', public.create_group('Tuvākie', null, 'riga', 'invite')::text, true);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at) values
  (pg_temp.g('listed'), pg_temp.rider('3702'), 'admin', 'member', now()),
  (pg_temp.g('closed'), pg_temp.rider('3702'), 'admin', 'member', now());
set local role authenticated;

-- ---------- who may use groups yet ----------
select pg_temp.act_as('3705');
select ok(not public.groups_open_to_me(), 'Groups aren''t open to a rider who isn''t on the tester list');
select pg_temp.act_as('3706');
select ok(not public.groups_open_to_me(), '...nor to one who hasn''t said they are 16 or older');
select pg_temp.act_as('3704');
select ok(public.groups_open_to_me(), '...and are to a tester who has');

-- ---------- who sent an invite ----------
select pg_temp.act_as('3702');
select is(public.invite_to_group(pg_temp.g('listed'), pg_temp.rider('3703')), 'invited', 'A invites I');
select is(public.invite_to_group(pg_temp.g('closed'), pg_temp.rider('3703')), 'invited', '...to both groups');
select pg_temp.act_as('3703');
select results_eq(
  $$ select my_status, invited_by, invited_by_name from public.my_groups() where id = pg_temp.g('listed') $$,
  $$ values ('invited'::text, '00000000-0000-4000-8000-000000003702'::uuid, 'Alise'::text) $$,
  'I sees who invited them'
);
select pg_temp.act_as('3701');
select results_eq(
  $$ select my_status, invited_by, invited_by_name from public.my_groups() where id = pg_temp.g('listed') $$,
  $$ values ('member'::text, null::uuid, null::text) $$,
  'A member''s own group names nobody'
);

-- ---------- Report group ----------
select pg_temp.act_as('3704');
select is(public.report_group(pg_temp.g('listed'), 'spam', 'A rude name'), 'sent',
  'A stranger reports a listed group');
reset role;
select results_eq(
  $$ select target_rider_id, context, context_id, evidence ->> 'group_name', evidence ->> 'group_description'
     from public.reports where reporter_id = pg_temp.rider('3704') $$,
  $$ values ('00000000-0000-4000-8000-000000003701'::uuid, 'group'::text, pg_temp.g('listed'),
            'Gaujas līkumi'::text, 'Sunday rides'::text) $$,
  '...about its owner, with its name and description as they were'
);
set local role authenticated;
select throws_ok($$ select public.report_group(pg_temp.g('listed'), 'nonsense') $$,
  '22023', 'report.reason', 'A reason from the list');
select is(public.report_group(pg_temp.g('closed'), 'spam'), 'not_found',
  'An invite-only group a rider isn''t in can''t be reported, nor found out about');
select is(public.report_group(gen_random_uuid(), 'spam'), 'not_found', '...nor one that isn''t there');
select pg_temp.act_as('3703');
select is(public.report_group(pg_temp.g('closed'), 'unsafe'), 'sent', 'A rider it invited can report it');
select pg_temp.act_as('3701');
select is(public.report_group(pg_temp.g('listed'), 'spam'), 'not_found', 'Nobody reports their own group');
select ok(public.block_rider(pg_temp.rider('3707')), 'O blocks X');
select pg_temp.act_as('3707');
select is(public.report_group(pg_temp.g('listed'), 'spam'), 'not_found',
  'A group whose owner and the rider blocked each other isn''t there to report');

-- Last, as it ends I's friendship with A: the invite stays (A isn't the owner), without A.
select pg_temp.act_as('3703');
select ok(public.block_rider(pg_temp.rider('3702')), 'I blocks A');
select results_eq(
  $$ select my_status, invited_by, invited_by_name from public.my_groups() where id = pg_temp.g('listed') $$,
  $$ values ('invited'::text, null::uuid, null::text) $$,
  '...and the invite no longer says who sent it'
);

select * from finish();
rollback;
