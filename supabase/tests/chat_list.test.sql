-- The chat list's rows (M7 task 12, part 1; supabase/migrations/*_chat_list.sql): the group's
-- photo, the last line the rider may read (never across a block, nothing from before they
-- joined), the rider's role, and the order by that line. Runs in CI on every push (npm run test:db
-- locally, which needs Docker). One transaction, rolled back.
--
-- Riders (44xx, which no other test file uses): O owns both groups; A is an admin of the first;
-- M and B are members of the first, and B blocks M; L joins the second after its last message.
begin;

create extension if not exists pgtap with schema extensions;

select plan(8);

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
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
-- The signed-in rider's row for a chat.
create function pg_temp.row_of(chat text)
returns table (last_body text, last_sender text, last_mine boolean, my_role text, last_at timestamptz)
language sql as $$
  select last_body, last_sender, last_mine, my_role, last_at
  from public.my_conversations() where id = pg_temp.v(chat)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004401', 'lo@example.test', '{"full_name": "Oskars"}'),
  ('00000000-0000-4000-8000-000000004402', 'la@example.test', '{"full_name": "Agnese"}'),
  ('00000000-0000-4000-8000-000000004403', 'lm@example.test', '{"full_name": "Māris"}'),
  ('00000000-0000-4000-8000-000000004404', 'lb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000004405', 'll@example.test', '{"full_name": "Liene"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000044%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000044%';

set local role authenticated;
select pg_temp.act_as('4401');
select set_config('t.g1', public.create_group('Latgales lāči', null, 'latgale', 'invite')::text, true);
select set_config('t.g2', public.create_group('Zemgales zirgi', null, 'zemgale', 'invite')::text, true);
select pg_temp.act_as(null);
reset role;
update public.groups set photo_path = '00000000-0000-4000-8000-000000004401/' || id::text || '/1.webp'
where id = pg_temp.v('g1');
insert into public.group_members (group_id, rider_id, role, status, joined_at)
select pg_temp.v('g1'), pg_temp.rider(s), case when s = '4402' then 'admin' else 'member' end, 'member', now()
from unnest(array['4402', '4403', '4404']) s;
update public.group_members set joined_at = now() - interval '3 hours'
where group_id in (pg_temp.v('g1'), pg_temp.v('g2'));
select set_config('t.c1', (select id from public.conversations where group_id = pg_temp.v('g1'))::text, true);
select set_config('t.c2', (select id from public.conversations where group_id = pg_temp.v('g2'))::text, true);
set local role authenticated;

-- O writes in both; the second group's message is older.
select pg_temp.act_as('4401');
select public.send_message(pg_temp.v('c1'), 'Sveiki');
select public.send_message(pg_temp.v('c2'), 'Vecā ziņa');
select pg_temp.act_as('4404');
select public.block_rider(pg_temp.rider('4403'));
select pg_temp.act_as(null);
reset role;
update public.messages set created_at = now() - interval '2 hours' where conversation_id = pg_temp.v('c1');
update public.messages set created_at = now() - interval '150 minutes' where conversation_id = pg_temp.v('c2');
-- L joins the second group after its only message.
insert into public.group_members (group_id, rider_id, role, status, joined_at)
values (pg_temp.v('g2'), pg_temp.rider('4405'), 'member', 'member', now() - interval '1 hour');
set local role authenticated;

select pg_temp.act_as('4403');
select public.send_message(pg_temp.v('c1'), 'Kur brauksim?');

select results_eq(
  $$ select last_body, last_sender, last_mine, my_role from pg_temp.row_of('c1') $$,
  $$ values ('Kur brauksim?'::text, 'Māris'::text, true, 'member'::text) $$,
  'M''s row: their own last line, and their role'
);
select pg_temp.act_as('4404');
select results_eq(
  $$ select last_body, last_sender, last_mine from pg_temp.row_of('c1') $$,
  $$ values ('Sveiki'::text, 'Oskars'::text, false) $$,
  'B, who blocked M, sees O''s line as the last, never M''s'
);
select pg_temp.act_as('4402');
select is((select my_role from pg_temp.row_of('c1')), 'admin', 'A is an admin there');
select pg_temp.act_as('4401');
select results_eq(
  $$ select id, photo_path, my_role from public.my_conversations() $$,
  $$ values (pg_temp.v('c1'), '00000000-0000-4000-8000-000000004401/' || pg_temp.v('g1') || '/1.webp', 'owner'::text),
            (pg_temp.v('c2'), null::text, 'owner'::text) $$,
  'O''s chats: the latest line first, with the group''s photo, as its owner'
);
select pg_temp.act_as('4405');
select results_eq(
  $$ select last_body, last_at from pg_temp.row_of('c2') $$,
  $$ values (null::text, null::timestamptz) $$,
  'L, who joined after the last message, has no last line'
);

-- A deleted last line says so: no text, but its time.
select pg_temp.act_as('4403');
select public.delete_message((select max(id) from public.messages where conversation_id = pg_temp.v('c1')));
select results_eq(
  $$ select last_body, last_mine, last_at is not null from pg_temp.row_of('c1') $$,
  $$ values (null::text, true, true) $$,
  'A deleted last line keeps its place, without its text'
);
select pg_temp.act_as('4401');
select is((select count(*)::integer from public.my_conversations()), 2, 'Both chats are O''s');
select pg_temp.act_as('4404');
select ok(
  not exists (select 1 from public.my_conversations() where id = pg_temp.v('c2')),
  'A rider outside a group doesn''t list its chat'
);

select * from finish();
rollback;
