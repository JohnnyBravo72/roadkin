-- Chat pushes (M7 task 12, part 2; supabase/migrations/*_chat_push.sql): who is told of a new
-- message, at most once in 10 minutes per chat, what waits for a rider who was just in the chat or
-- is riding, the riding summary's count, and what the function gets. Runs in CI on every push (npm
-- run test:db locally, which needs Docker). One transaction, rolled back, so now() is one moment
-- throughout: pg_temp.later() moves every time in the chat back instead, and nothing is ever sent.
--
-- Riders (45xx, which no other test file uses), all in O's group: A writes; B reads in between; C
-- muted the chat; D turned Groups off; E has no phone that allowed notifications; F blocked A; G
-- was in the chat a minute ago, and leaves later; R is riding; N is riding but lets everything
-- through. O has two phones.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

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

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004501', 'po@example.test', '{"full_name": "Oskars"}'),
  ('00000000-0000-4000-8000-000000004502', 'pa@example.test', '{"full_name": "Agnese"}'),
  ('00000000-0000-4000-8000-000000004503', 'pb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000004504', 'pc@example.test', '{"full_name": "Česlavs"}'),
  ('00000000-0000-4000-8000-000000004505', 'pd@example.test', '{"full_name": "Dace"}'),
  ('00000000-0000-4000-8000-000000004506', 'pe@example.test', '{"full_name": "Edgars"}'),
  ('00000000-0000-4000-8000-000000004507', 'pf@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000004508', 'pg@example.test', '{"full_name": "Gunta"}'),
  ('00000000-0000-4000-8000-000000004509', 'pr@example.test', '{"full_name": "Rūta"}'),
  ('00000000-0000-4000-8000-000000004510', 'pn@example.test', '{"full_name": "Normunds"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000045%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000045%';

set local role authenticated;
select pg_temp.act_as('4501');
select set_config('t.g1', public.create_group('Vidzemes vilki', null, 'vidzeme', 'invite')::text, true);
select pg_temp.act_as('4507');
select public.block_rider(pg_temp.rider('4502'));
select pg_temp.act_as(null);
reset role;

insert into public.group_members (group_id, rider_id, role, status, joined_at)
select pg_temp.v('g1'), pg_temp.rider(s), 'member', 'member', now() - interval '3 hours'
from unnest(array['4502', '4503', '4504', '4505', '4506', '4507', '4508', '4509', '4510']) s;
-- O too: everyone here joined three hours ago.
update public.group_members set joined_at = now() - interval '3 hours' where group_id = pg_temp.v('g1');
select set_config('t.c1', (select id from public.conversations where group_id = pg_temp.v('g1'))::text, true);

-- Every phone but E's; two for O.
insert into public.push_subscriptions (rider_id, endpoint, p256dh, auth, language)
select pg_temp.rider(s), 'https://push.example.test/' || s, repeat('a', 87), repeat('b', 22),
  case when s = '4510' then 'ru' else 'en' end
from unnest(array['4501', '4502', '4503', '4504', '4505', '4507', '4508', '4509', '4510']) s;
insert into public.push_subscriptions (rider_id, endpoint, p256dh, auth, language)
values (pg_temp.rider('4501'), 'https://push.example.test/4501-lv', repeat('a', 87), repeat('b', 22), 'lv');

insert into public.conversation_reads (conversation_id, rider_id, muted, last_read_at) values
  (pg_temp.v('c1'), pg_temp.rider('4504'), true, null),
  (pg_temp.v('c1'), pg_temp.rider('4508'), false, now() - interval '1 minute');
insert into public.notification_prefs (rider_id, groups) values (pg_temp.rider('4505'), false);
insert into public.notification_prefs (rider_id, only_safety_while_riding) values (pg_temp.rider('4510'), false);
insert into public.riding_sessions (rider_id, source, started_at, ends_at)
select pg_temp.rider(s), 'start_ride', now() - interval '1 hour', now() + interval '5 hours'
from unnest(array['4509', '4510']) s;

-- Where each rider stands: told just now, something waiting, waiting for the riding summary.
create function pg_temp.state()
returns table (rider text, pushed boolean, due boolean, held boolean)
language sql as $$
  select right(s.rider_id::text, 4), coalesce(s.pushed_at = now(), false), s.due_since is not null, s.held
  from private.chat_pushes s where s.conversation_id = pg_temp.v('c1')
$$;
-- Minutes pass: every time in the chat moves back.
create function pg_temp.later(minutes integer) returns void language sql as $$
  update private.chat_pushes
  set pushed_at = pushed_at - make_interval(mins => minutes),
      due_since = due_since - make_interval(mins => minutes);
  update public.messages set created_at = created_at - make_interval(mins => minutes)
  where conversation_id = pg_temp.v('c1');
  update public.conversation_reads set last_read_at = last_read_at - make_interval(mins => minutes)
  where conversation_id = pg_temp.v('c1');
$$;
create function pg_temp.say(key text, suffix text, body text) returns void language plpgsql as $$
begin
  set local role authenticated;
  perform pg_temp.act_as(suffix);
  perform set_config('t.' || key, public.send_message(pg_temp.v('c1'), body)::text, true);
  perform pg_temp.act_as(null);
  reset role;
end;
$$;

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'private.chat_pushes'::regclass),
  'Row Level Security is on'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.chat_pushes', p)
  ),
  'Nobody reaches what waits for whom'
);
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'private.reads_chat(uuid, uuid)'::regprocedure,
      'private.chat_push_wanted(uuid, uuid)'::regprocedure,
      'private.chat_unread(uuid, uuid, timestamptz)'::regprocedure,
      'private.holds_pushes(uuid)'::regprocedure,
      'private.send_chat_pushes(uuid)'::regprocedure,
      'private.chat_push_minute()'::regprocedure,
      'public.push_chat_job(uuid)'::regprocedure,
      'public.push_summary_job(uuid)'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  'No rider can ask who is told, or have anything sent'
);
select ok(
  has_function_privilege('service_role', 'public.push_chat_job(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.push_summary_job(uuid)', 'execute'),
  'The function notify can ask what to send'
);
select has_trigger('public', 'messages', 'messages_push', 'A new message starts it');
select results_eq(
  $$ select schedule, command from cron.job where jobname = 'riding-mode' $$,
  $$ values ('* * * * *'::text, 'select private.riding_minute()'::text) $$,
  'What waited goes out from the job that runs every minute'
);

-- ---------- a message ----------
select pg_temp.say('m1', '4502', 'Sveiki visiem!');
select set_eq(
  $$ select rider from pg_temp.state() where pushed $$,
  $$ values ('4501'), ('4503'), ('4510') $$,
  'A message is pushed at once to the members with a phone, also one riding who lets everything through'
);
select is_empty(
  $$ select rider from pg_temp.state() where rider in ('4502', '4504', '4505', '4506', '4507') $$,
  'Never to its writer, a muted chat, a rider with Groups off or without a phone, or one who blocked the writer'
);
select results_eq(
  $$ select pushed, due, held from pg_temp.state() where rider = '4508' $$,
  $$ values (false, true, false) $$,
  'A rider who read the chat in the last 2 minutes is likely still in it: the push waits'
);
select results_eq(
  $$ select pushed, due, held from pg_temp.state() where rider = '4509' $$,
  $$ values (false, true, true) $$,
  'In riding mode it waits for the summary'
);
select is(
  (select count(distinct s.batch)::integer from private.chat_pushes s
   where s.conversation_id = pg_temp.v('c1') and s.pushed_at = now()),
  1,
  'One request to the function for all of them'
);
select set_config('t.b1', (
  select s.batch::text from private.chat_pushes s
  where s.conversation_id = pg_temp.v('c1') and s.rider_id = pg_temp.rider('4501')
), true);

set local role service_role;
select set_eq(
  $$ select endpoint, language, conversation_id, title from public.push_chat_job(pg_temp.v('b1')) $$,
  $$ select 'https://push.example.test/' || s, l, pg_temp.v('c1'), 'Vidzemes vilki'::text
     from (values ('4501', 'en'), ('4501-lv', 'lv'), ('4503', 'en'), ('4510', 'ru')) x (s, l) $$,
  'The function gets a row per phone: the chat to open and the group''s name'
);
select is(
  pg_get_function_result('public.push_chat_job(uuid)'::regprocedure),
  'TABLE(endpoint text, p256dh text, auth text, language text, conversation_id uuid, kind text, title text)',
  '...never what was written or who wrote it'
);
select is_empty(
  $$ select * from public.push_chat_job(gen_random_uuid()) $$,
  'Nothing for a request it doesn''t know'
);
reset role;

-- ---------- 10 minutes ----------
select pg_temp.say('m2', '4502', 'Kas brauc sestdien?');
select results_eq(
  $$ select s.due_since is not null, s.batch = pg_temp.v('b1') from private.chat_pushes s
     where s.conversation_id = pg_temp.v('c1') and s.rider_id = pg_temp.rider('4501') $$,
  $$ values (true, true) $$,
  'At most one push per chat in 10 minutes: the next message waits'
);

set local role authenticated;
select pg_temp.act_as('4501');
select public.mute_conversation(pg_temp.v('c1'), true);
set local role service_role;
select set_eq(
  $$ select endpoint from public.push_chat_job(pg_temp.v('b1')) $$,
  $$ values ('https://push.example.test/4503'), ('https://push.example.test/4510') $$,
  'The function checks again: a chat muted meanwhile is left out'
);
set local role authenticated;
select public.mute_conversation(pg_temp.v('c1'), false);
select pg_temp.act_as(null);
reset role;

select pg_temp.later(11);
select private.riding_minute();
select set_eq(
  $$ select rider from pg_temp.state() where pushed $$,
  $$ values ('4501'), ('4503'), ('4510'), ('4508') $$,
  'When the 10 minutes are up, one push tells what came meanwhile, also to the rider who had been in the chat'
);

-- ---------- read meanwhile ----------
select pg_temp.later(1);
select pg_temp.say('m3', '4502', 'Es braucu.');
set local role authenticated;
select pg_temp.act_as('4503');
select public.mark_read(pg_temp.v('c1'));
select pg_temp.act_as(null);
reset role;
select pg_temp.later(11);
select private.riding_minute();
select is_empty(
  $$ select rider from pg_temp.state() where rider = '4503' $$,
  'Read meanwhile: no push, and nothing is kept once its 10 minutes are up'
);
select set_eq(
  $$ select rider from pg_temp.state() where pushed $$,
  $$ values ('4501'), ('4510'), ('4508') $$,
  'The others are told'
);

-- ---------- the riding summary ----------
set local role authenticated;
select pg_temp.act_as('4502');
select public.delete_message(current_setting('t.m2')::bigint);
select pg_temp.act_as('4509');
select public.end_riding();
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select held_other, held_messages, summary_sent_at is not null from public.riding_sessions
     where rider_id = pg_temp.rider('4509') $$,
  $$ values (0, 2, true) $$,
  'When riding mode ends, the summary counts the messages that waited, not a deleted one'
);
select results_eq(
  $$ select pushed, due, held from pg_temp.state() where rider = '4509' $$,
  $$ values (true, false, false) $$,
  'Told by the summary: no push about them follows'
);
set local role service_role;
select results_eq(
  $$ select endpoint, held_other, held_messages from public.push_summary_job(
       (select id from public.riding_sessions where rider_id = pg_temp.rider('4509'))) $$,
  $$ values ('https://push.example.test/4509'::text, 0, 2) $$,
  'The function gets the count'
);
reset role;

-- ---------- leaving ----------
select pg_temp.say('m4', '4502', 'Tiekamies pie Siguldas.');
set local role authenticated;
select pg_temp.act_as('4508');
select public.leave_group(pg_temp.v('g1'));
select pg_temp.act_as(null);
reset role;
select pg_temp.later(11);
select private.riding_minute();
select is_empty(
  $$ select rider from pg_temp.state() where rider = '4508' $$,
  'A rider who left the group isn''t told, and is forgotten'
);
select is_empty(
  $$ select 1 from private.chat_pushes
     where due_since is null and pushed_at <= now() - interval '10 minutes' $$,
  'Nothing is kept once it no longer waits'
);

select * from finish();
rollback;
