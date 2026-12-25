-- Photos in group chats (M9b task 5, D83; supabase/migrations/*_chat_photos.sql): with the groups
-- switch on, a member's photo is read by the members who were in the group when it was sent, and
-- by nobody else: not a rider who joined later, not a stranger, not a member who left. Runs in CI on
-- every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (65xx, which no other test file uses): A owns the group and sends; B is a member from
-- before; C joins after the photo; S is a stranger.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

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
create function pg_temp.seen() returns integer language sql as $$
  select count(*)::integer from storage.objects where bucket_id = 'chat-photos'
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006501', 'ga@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006502', 'gb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006503', 'gc@example.test', '{"full_name": "Cilda"}'),
  ('00000000-0000-4000-8000-000000006504', 'gs@example.test', '{"full_name": "Sandis"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000065%';
update private.app_switches set is_on = true where key = 'pins_photos_groups';

set local role authenticated;
select pg_temp.act_as('6501');
select set_config('t.g', public.create_group('Foto brauciens', null, 'vidzeme', 'invite')::text, true);
select pg_temp.act_as(null);
reset role;
select set_config('t.gc', (select id from public.conversations where group_id = pg_temp.v('g'))::text, true);
insert into public.group_members (group_id, rider_id, role, status, joined_at) values
  (pg_temp.v('g'), pg_temp.rider('6502'), 'member', 'member', now() - interval '1 hour'),
  (pg_temp.v('g'), pg_temp.rider('6503'), 'member', 'member', now() + interval '1 minute');

-- ---------- a member sends a photo ----------
set local role authenticated;
select pg_temp.act_as('6501');
select set_config('t.s', public.start_photo(pg_temp.v('gc'))::text, true);
insert into storage.objects (bucket_id, name) values
  ('chat-photos', '00000000-0000-4000-8000-000000006501/' || current_setting('t.s') || '.webp'),
  ('chat-photos', '00000000-0000-4000-8000-000000006501/' || current_setting('t.s') || '-preview.webp');
select set_config('t.m', public.send_photo(pg_temp.v('s'), 800, 600)::text, true);
select ok(current_setting('t.m')::bigint > 0, 'With the groups switch on, a member sends a photo');

select pg_temp.act_as('6502');
select is(pg_temp.seen(), 2, 'A member from before sees both files');
select results_eq(
  $$ select kind, photo_width from public.conversation_messages(pg_temp.v('gc'), null, 50)
     where id = current_setting('t.m')::bigint $$,
  $$ values ('photo'::text, 800) $$,
  '...and the photo in the chat'
);
select pg_temp.act_as('6503');
select is(pg_temp.seen(), 0, 'A rider who joined after it sees nothing of it');
select pg_temp.act_as('6504');
select is(pg_temp.seen(), 0, '...nor does a stranger');
select pg_temp.act_as('6502');
select public.leave_group(pg_temp.v('g'));
select is(pg_temp.seen(), 0, 'Once B leaves the group, B sees it no more');

select * from finish();
rollback;
