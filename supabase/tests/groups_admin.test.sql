-- Groups for owners and admins (M7 task 8; supabase/migrations/*_groups_admin.sql): who is told
-- of an invite, a request and a request let in, and that each entry stands only while it is true;
-- a banned rider's request reaching nobody; joining by oneself telling nobody; the requests an
-- owner or admin sees waiting. Runs in CI on every push (npm run test:db locally, which needs
-- Docker). One transaction, rolled back.
--
-- Riders (39xx, which no other test file uses): O owns the group; A is its admin; M a member; F is
-- O's friend; K asks to join; X joins a group open to anyone.
begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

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
-- A rider's entries of one kind about the group, and who they name.
create function pg_temp.told(suffix text, entry_kind text) returns uuid[] language sql as $$
  select coalesce(array_agg(n.actor_id), '{}') from public.notifications n
  where n.rider_id = pg_temp.rider(suffix) and n.kind = entry_kind
$$;

select ok(
  not has_function_privilege('authenticated', 'private.notify_group_from(uuid, text, uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.group_members_tell()', 'execute'),
  'Riders can''t write group entries themselves'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000003901', 'zo@example.test', '{"full_name": "Olavs"}'),
  ('00000000-0000-4000-8000-000000003902', 'za@example.test', '{"full_name": "Agnese"}'),
  ('00000000-0000-4000-8000-000000003903', 'zm@example.test', '{"full_name": "Mārcis"}'),
  ('00000000-0000-4000-8000-000000003904', 'zf@example.test', '{"full_name": "Frīda"}'),
  ('00000000-0000-4000-8000-000000003905', 'zk@example.test', '{"full_name": "Kārlis"}'),
  ('00000000-0000-4000-8000-000000003906', 'zx@example.test', '{"full_name": "Xavjers"}');
update public.profiles
set age_confirmed_at = now(), avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
where id::text like '00000000-0000-4000-8000-0000000039%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000039%';
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('3901'), pg_temp.rider('3904'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('3901');
select set_config('t.ask', public.create_group('Rīta kafija', null, 'riga', 'ask')::text, true);
select set_config('t.open', public.create_group('Visi kopā', null, 'riga', 'anyone')::text, true);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at) values
  (pg_temp.g('ask'), pg_temp.rider('3902'), 'admin', 'member', now()),
  (pg_temp.g('ask'), pg_temp.rider('3903'), 'member', 'member', now());
set local role authenticated;

-- ---------- an invite ----------
select pg_temp.act_as('3901');
select is(public.invite_to_group(pg_temp.g('ask'), pg_temp.rider('3904')), 'invited', 'O invites F');
reset role;
select is(pg_temp.told('3904', 'group_invite'), array[pg_temp.rider('3901')], 'F is told, by O');
set local role authenticated;
select pg_temp.act_as('3904');
select results_eq(
  $$ select display_name, destination_name, group_id from public.my_notifications() where kind = 'group_invite' $$,
  $$ values ('Olavs'::text, 'Rīta kafija'::text, null::uuid) $$,
  '...which names O and the group, not its id: that is for members (the entry opens Invitations)'
);
select is(public.answer_group_invite(pg_temp.g('ask'), false), 'declined', 'F declines');
select is_empty($$ select 1 from public.my_notifications() where kind = 'group_invite' $$,
  '...and the entry goes');

-- ---------- a request ----------
select pg_temp.act_as('3905');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('ask')) $$, $$ values ('requested'::text) $$,
  'K asks to join');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('ask')) $$, $$ values ('requested'::text) $$,
  '...and asks again');
reset role;
select is(pg_temp.told('3901', 'group_request'), array[pg_temp.rider('3905')], 'O is told once, naming K');
select is(pg_temp.told('3902', 'group_request'), array[pg_temp.rider('3905')], '...and so is A, the admin');
select is(pg_temp.told('3903', 'group_request'), '{}'::uuid[], '...but not M, a member');
set local role authenticated;
select pg_temp.act_as('3901');
select is((select open_requests from public.my_groups() where id = pg_temp.g('ask')), 1,
  'O sees one request waiting');
select pg_temp.act_as('3903');
select is((select open_requests from public.my_groups() where id = pg_temp.g('ask')), null::integer,
  '...a member sees no count');
select pg_temp.act_as('3902');
select is(public.answer_join_request(pg_temp.g('ask'), pg_temp.rider('3905'), true), 'joined', 'A lets K in');
reset role;
select is(pg_temp.told('3905', 'group_joined'), array[null::uuid], 'K is told they are in');
set local role authenticated;
select pg_temp.act_as('3901');
select is_empty($$ select 1 from public.my_notifications() where kind = 'group_request' $$,
  'O''s entry about the request goes once it is answered');
select is((select open_requests from public.my_groups() where id = pg_temp.g('ask')), 0, '...and none waits');

-- ---------- a ban reaches nobody ----------
select is(public.remove_from_group(pg_temp.g('ask'), pg_temp.rider('3903'), true), 'banned', 'O bans M');
select pg_temp.act_as('3903');
select results_eq($$ select result from public.ask_to_join(pg_temp.g('ask')) $$, $$ values ('requested'::text) $$,
  'M asks again, as if it were open');
reset role;
select is(pg_temp.told('3901', 'group_request') || pg_temp.told('3902', 'group_request'),
  array[pg_temp.rider('3905'), pg_temp.rider('3905')],
  '...and nobody is told of it');

-- ---------- joining by oneself ----------
set local role authenticated;
select pg_temp.act_as('3906');
select is(public.join_group(pg_temp.g('open')), 'joined', 'X joins a group open to anyone');
reset role;
select is((select count(*)::integer from public.notifications
           where group_id = pg_temp.g('open') and kind in ('group_joined', 'group_request')), 0,
  '...and nobody is told');

select * from finish();
rollback;
