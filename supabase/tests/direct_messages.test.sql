-- Direct messages between friends (M7 task 13, RK-105, RK-247; supabase/migrations/
-- *_direct_messages.sql): a stranger, a former friend, a blocked rider and a rider with Direct
-- messages off can't be written to, whatever the app sends; a friend can; the chat stays readable
-- when either turns them off, and goes with the friendship, except that the rider who ended it
-- reads it 30 days more to report it (*_direct_chat_reports.sql); messages go after 12 months and
-- with an account; staff read them only when reported. Runs in CI on every push (npm run test:db
-- locally, which needs Docker). One transaction, rolled back.
--
-- Riders (47xx, which no other test file uses): A writes; B is A's friend; S is a stranger; F was a
-- friend A removes, who blocks A afterwards; K is a friend A blocks; O is a friend with Direct
-- messages off; N is a friend not on the tester list; M is a moderator.
begin;

create extension if not exists pgtap with schema extensions;

select plan(38);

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
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
create function pg_temp.reads(chat text) returns integer language sql as $$
  select count(*)::integer from public.conversation_messages(pg_temp.v(chat), null, 50)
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
  ('00000000-0000-4000-8000-000000004707', 'dn@example.test', '{"full_name": "Nora"}'),
  ('00000000-0000-4000-8000-000000004708', 'dm@example.test', '{"full_name": "Mareks"}');
select is(
  (select direct_messages from public.profiles where id = pg_temp.rider('4701')), true,
  'On unless the rider turns it off'
);
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000047%';
insert into private.testers (rider_id)
select id from public.profiles
where id::text like '00000000-0000-4000-8000-0000000047%' and id <> pg_temp.rider('4707');
insert into private.staff (user_id, role) values (pg_temp.rider('4708'), 'moderator');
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
select pg_temp.act_as('4704');
select public.send_message(pg_temp.v('af'), 'Sveika, Anna!');
select pg_temp.act_as('4705');
select set_config('t.mk', public.send_message(pg_temp.v('ak'), 'Tu esi muļķe')::text, true);

-- ---------- a former friend, a block ----------
select pg_temp.act_as('4701');
select public.remove_kin(pg_temp.rider('4704'));
select public.block_rider(pg_temp.rider('4705'));
select throws_ok($$ select public.send_message(pg_temp.v('af'), 'Vēl esi?') $$,
  '42501', 'chat.unavailable', 'A former friend can''t be written to');
select throws_ok($$ select public.send_message(pg_temp.v('ak'), 'Vēl esi?') $$,
  '42501', 'chat.unavailable', '...nor a blocked rider');
select pg_temp.act_as('4705');
select throws_ok($$ select public.send_message(pg_temp.v('ak'), 'Kāpēc?') $$,
  '42501', 'chat.unavailable', '...nor by them');
select is_empty($$ select id from public.my_conversations() where id = pg_temp.v('ak') $$,
  'The chat is gone for the blocked rider');
select pg_temp.act_as('4704');
select is_empty($$ select id from public.conversation_messages(pg_temp.v('af'), null, 50) $$,
  '...and for the friend who was removed');

-- ---------- the rider who ended it may still report (condition 1) ----------
select pg_temp.act_as('4701');
select results_eq(
  $$ select pg_temp.reads('ak'), (select can_write from public.my_conversations() where id = pg_temp.v('ak')) $$,
  $$ values (2, false) $$,
  'The blocker still reads the chat, the blocked rider''s message too, read-only'
);
select is(public.report_message(current_setting('t.mk')::bigint, 'harassment', null), 'sent',
  '...and reports it');
select is(pg_temp.reads('af'), 2, 'So does the rider who removed a friend');
select pg_temp.act_as('4704');
select public.block_rider(pg_temp.rider('4701'));
select is(pg_temp.reads('af'), 2, 'A friend who was removed, and then blocks, may report too');
select pg_temp.act_as('4701');
select is(pg_temp.reads('af'), 0, '...and the rider they blocked reads it no more');
select pg_temp.act_as(null);
reset role;
update private.direct_chat_ends set ended_at = now() - interval '31 days';
set local role authenticated;
select pg_temp.act_as('4701');
select is(pg_temp.reads('ak'), 0, 'For 30 days');
select pg_temp.act_as(null);
reset role;
select private.delete_old_messages();
select is_empty($$ select 1 from private.direct_chat_ends $$, 'Then the nightly job forgets who ended it');
set local role authenticated;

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

-- ---------- staff read only what is reported (condition 3) ----------
select pg_temp.act_as('4708', 'aal2');
select is(pg_temp.reads('ab'), 0, 'A moderator reads no direct message');
select is((select count(*)::integer from public.messages where conversation_id = pg_temp.v('ab')), 0,
  '...not even through the table');
select pg_temp.act_as('4701');
select is(
  public.report_message(
    (select id from public.conversation_messages(pg_temp.v('ab'), null, 50) where body = 'Jā!'),
    'harassment', 'Test'
  ),
  'sent', 'A reports B''s message'
);
select pg_temp.act_as('4708', 'aal2');
select ok(
  (select evidence -> 'messages' @> '[{"body": "Jā!"}]' from public.moderation_queue()
   where rider_id = pg_temp.rider('4702') and context = 'message'),
  'The moderator reads it in the report, and only there'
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

-- ---------- 12 months, and a deleted account (condition 2) ----------
update public.messages set created_at = now() - interval '12 months 1 day'
where conversation_id = pg_temp.v('ab') and body = 'Brauksim rīt?';
update public.messages set created_at = now() - interval '12 months' + interval '1 hour'
where conversation_id = pg_temp.v('ab') and body = 'Jā!';
select is(private.delete_old_messages(), 1, 'A direct message older than 12 months goes');
select set_eq(
  $$ select body from public.messages where conversation_id = pg_temp.v('ab') $$,
  $$ values ('Jā!'::text) $$,
  '...one an hour short of it stays'
);
delete from auth.users where id = pg_temp.rider('4702');
select ok(
  not exists (select 1 from public.conversations where id = pg_temp.v('ab'))
  and not exists (select 1 from public.messages where conversation_id = pg_temp.v('ab')),
  'An account''s deletion takes its direct messages, and the chat'
);

select * from finish();
rollback;
