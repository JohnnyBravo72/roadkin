-- Direct messages between friends (M7 task 13, RK-105, RK-247; supabase/migrations/
-- *_direct_messages.sql): a stranger, a former friend, a blocked rider and a rider with Direct
-- messages off can't be written to, whatever the app sends; a friend can; the chat stays readable
-- when either turns them off, and goes with the friendship. Runs in CI on every push (npm run
-- test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (47xx, which no other test file uses): A writes; B is A's friend; S is a stranger; F was a
-- friend; K is a friend A blocks; O is a friend with Direct messages off; N is a friend not on the
-- tester list.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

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

-- ---------- structure ----------
select ok(
  has_column_privilege('authenticated', 'public.profiles', 'direct_messages', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.profiles', 'direct_messages', 'SELECT'),
  'A rider turns Direct messages on and off; nobody reads anyone else''s'
);
select ok(
  not has_function_privilege('anon', 'public.can_message(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.open_direct_chat(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.may_message(uuid, uuid)', 'execute'),
  'Visitors reach none of it; riders not the rule itself'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004701', 'da@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000004702', 'db@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000004703', 'ds@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-000000004704', 'df@example.test', '{"full_name": "Frīdis"}'),
  ('00000000-0000-4000-8000-000000004705', 'dk@example.test', '{"full_name": "Kārlis"}'),
  ('00000000-0000-4000-8000-000000004706', 'do@example.test', '{"full_name": "Olga"}'),
  ('00000000-0000-4000-8000-000000004707', 'dn@example.test', '{"full_name": "Nora"}');
select is(
  (select direct_messages from public.profiles where id = pg_temp.rider('4701')), true,
  'On unless the rider turns it off'
);
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000047%';
insert into private.testers (rider_id)
select id from public.profiles
where id::text like '00000000-0000-4000-8000-0000000047%' and id <> pg_temp.rider('4707');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
select pg_temp.rider('4701'), pg_temp.rider(s), 'accepted', now()
from unnest(array['4702', '4704', '4705', '4706', '4707']) s;

-- O turns Direct messages off, through the column a rider may change.
set local role authenticated;
select pg_temp.act_as('4706');
update public.profiles set direct_messages = false where id = pg_temp.rider('4706');
select pg_temp.act_as('4701');

-- ---------- who A may write to ----------
select is(public.can_message(pg_temp.rider('4702')), true, 'A friend: Message is offered');
select is(public.can_message(pg_temp.rider('4703')), false, '...a stranger: not');
select is(public.can_message(pg_temp.rider('4706')), false, '...a friend with Direct messages off: not');
select is(public.can_message(pg_temp.rider('4707')), false, '...a friend not on the tester list: not');
select throws_ok($$ select public.open_direct_chat(pg_temp.rider('4703')) $$,
  '42501', 'chat.unavailable', 'No chat with a stranger');
select throws_ok($$ select public.open_direct_chat(pg_temp.rider('4706')) $$,
  '42501', 'chat.unavailable', '...nor with a friend who turned Direct messages off');
select set_config('t.ab', public.open_direct_chat(pg_temp.rider('4702'))::text, true);
select is(public.open_direct_chat(pg_temp.rider('4702')), pg_temp.v('ab'),
  'One chat for the two, whoever opens it');
select ok(public.send_message(pg_temp.v('ab'), 'Brauksim rīt?') > 0, 'A writes to B');
select pg_temp.act_as('4702');
select results_eq(
  $$ select title, kind, rider_id, unread, can_write from public.my_conversations()
     where id = pg_temp.v('ab') $$,
  $$ values ('Anna'::text, 'friend'::text, pg_temp.rider('4701'), 1, true) $$,
  'B finds it in Chat under A''s name, with what is unread'
);
select ok(public.send_message(pg_temp.v('ab'), 'Jā!') > 0, 'B answers');

-- Chats with the others, made while they still could be.
select pg_temp.act_as('4701');
select set_config('t.af', public.open_direct_chat(pg_temp.rider('4704'))::text, true);
select set_config('t.ak', public.open_direct_chat(pg_temp.rider('4705'))::text, true);
select public.send_message(pg_temp.v('af'), 'Sveiks!');
select public.send_message(pg_temp.v('ak'), 'Sveiks!');

-- ---------- a former friend, a block ----------
select pg_temp.act_as(null);
reset role;
delete from public.kin_links
where requester_id = pg_temp.rider('4701') and addressee_id = pg_temp.rider('4704');
set local role authenticated;
select pg_temp.act_as('4701');
select public.block_rider(pg_temp.rider('4705'));
select throws_ok($$ select public.send_message(pg_temp.v('af'), 'Vēl esi?') $$,
  '42501', 'chat.unavailable', 'A former friend can''t be written to');
select throws_ok($$ select public.send_message(pg_temp.v('ak'), 'Vēl esi?') $$,
  '42501', 'chat.unavailable', '...nor a blocked rider');
select pg_temp.act_as('4705');
select throws_ok($$ select public.send_message(pg_temp.v('ak'), 'Kāpēc?') $$,
  '42501', 'chat.unavailable', '...nor by them');
select is_empty($$ select id from public.my_conversations() where id = pg_temp.v('ak') $$,
  'The chat is gone for both');
select pg_temp.act_as('4704');
select is_empty($$ select id from public.conversation_messages(pg_temp.v('af'), null, 50) $$,
  'A former friend reads it no more');

-- ---------- Direct messages off ----------
select pg_temp.act_as('4702');
update public.profiles set direct_messages = false where id = pg_temp.rider('4702');
select throws_ok($$ select public.send_message(pg_temp.v('ab'), 'Vēl kas?') $$,
  '42501', 'chat.unavailable', 'Off: B writes to nobody');
select pg_temp.act_as('4701');
select throws_ok($$ select public.send_message(pg_temp.v('ab'), 'Vēl kas?') $$,
  '42501', 'chat.unavailable', '...and nobody to B');
select results_eq(
  $$ select can_write, (select count(*)::integer from public.conversation_messages(pg_temp.v('ab'), null, 50))
     from public.my_conversations() where id = pg_temp.v('ab') $$,
  $$ values (false, 2) $$,
  'The chat stays readable, closed for writing'
);
select pg_temp.act_as(null);
reset role;

-- ---------- pushes ----------
insert into public.push_subscriptions (rider_id, endpoint, p256dh, auth)
values (pg_temp.rider('4702'), 'https://push.example.test/4702', repeat('a', 87), repeat('b', 22));
select ok(private.chat_push_wanted(pg_temp.v('ab'), pg_temp.rider('4702')),
  'A friend chat''s messages are pushed');
insert into public.notification_prefs (rider_id, friends, groups)
values (pg_temp.rider('4702'), false, true);
select ok(not private.chat_push_wanted(pg_temp.v('ab'), pg_temp.rider('4702')),
  '...under the Friends switch');
select ok(
  private.wants_push(pg_temp.rider('4702'), 'direct_message_removed')
  and private.wants_push(pg_temp.rider('4702'), 'direct_message_restored'),
  'A moderator''s decision about a direct message is always pushed'
);

select * from finish();
rollback;
