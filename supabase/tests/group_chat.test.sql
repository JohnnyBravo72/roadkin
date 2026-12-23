-- Group chat (M7 task 11; supabase/migrations/*_group_chat.sql): members read their group's chat
-- from the moment they joined and never across a block, either way; strangers, former members,
-- a closed group and staff read nothing; limits, deleting, a suspension, reporting a message with
-- the five before it, and the 12-month job. Runs in CI on every push (npm run test:db locally,
-- which needs Docker). One transaction, rolled back.
--
-- Riders (43xx, which no other test file uses): O owns both groups; A is an admin of the first and
-- a member of the second; M, B, X, Y and Z are members of the first; B blocks M; X is suspended; Y
-- runs into the limits; Z isn't on the tester list; L joins later and leaves; S is a stranger; K is
-- a moderator.
begin;

create extension if not exists pgtap with schema extensions;

select plan(67);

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
create function pg_temp.n(key text) returns bigint language sql as $$
  select current_setting('t.' || key)::bigint
$$;
-- Send as the signed-in rider and keep the new message's id under key.
create function pg_temp.say(key text, chat text, body text) returns void language sql as $$
  select set_config('t.' || key, public.send_message(pg_temp.v(chat), body)::text, true)
$$;
-- The ids of the messages the signed-in rider may read in a chat.
create function pg_temp.reads(chat text) returns setof bigint language sql as $$
  select id from public.conversation_messages(pg_temp.v(chat), null, 100)
$$;
create function pg_temp.unread(chat text) returns integer language sql as $$
  select unread from public.my_conversations() where id = pg_temp.v(chat)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004301', 'co@example.test', '{"full_name": "Oskars"}'),
  ('00000000-0000-4000-8000-000000004302', 'ca@example.test', '{"full_name": "Agnese"}'),
  ('00000000-0000-4000-8000-000000004303', 'cm@example.test', '{"full_name": "Māris"}'),
  ('00000000-0000-4000-8000-000000004304', 'cl@example.test', '{"full_name": "Liene"}'),
  ('00000000-0000-4000-8000-000000004305', 'cs@example.test', '{"full_name": "Sergejs"}'),
  ('00000000-0000-4000-8000-000000004306', 'cb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000004307', 'ck@example.test', '{"full_name": "Kristaps"}'),
  ('00000000-0000-4000-8000-000000004308', 'cx@example.test', '{"full_name": "Ksenija"}'),
  ('00000000-0000-4000-8000-000000004309', 'cy@example.test', '{"full_name": "Jānis"}'),
  ('00000000-0000-4000-8000-000000004310', 'cz@example.test', '{"full_name": "Zane"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000043%';
insert into private.testers (rider_id)
select id from public.profiles
where id::text like '00000000-0000-4000-8000-0000000043%' and id <> pg_temp.rider('4310');
insert into private.staff (user_id, role) values (pg_temp.rider('4307'), 'moderator');

set local role authenticated;
select pg_temp.act_as('4301');
select set_config('t.g1', public.create_group('Vidzemes vilki', null, 'vidzeme', 'invite')::text, true);
select set_config('t.g2', public.create_group('Kurzemes kaijas', null, 'kurzeme', 'invite')::text, true);
select pg_temp.act_as(null);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
select pg_temp.v('g1'), pg_temp.rider(s), case when s = '4302' then 'admin' else 'member' end, 'member', now()
from unnest(array['4302', '4303', '4306', '4308', '4309', '4310']) s;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
values (pg_temp.v('g2'), pg_temp.rider('4302'), 'member', 'member', now());
-- Everyone here joined three hours ago.
update public.group_members set joined_at = now() - interval '3 hours'
where group_id in (pg_temp.v('g1'), pg_temp.v('g2'));
select set_config('t.c1', (select id from public.conversations where group_id = pg_temp.v('g1'))::text, true);
select set_config('t.c2', (select id from public.conversations where group_id = pg_temp.v('g2'))::text, true);

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.conversations'::regclass, 'public.messages'::regclass,
                 'public.conversation_reads'::regclass)),
  'Row Level Security is on for the three chat tables'
);
select ok(
  not exists (
    select 1 from unnest(array['public.conversations', 'public.messages', 'public.conversation_reads']) t,
      unnest(array['insert', 'update', 'delete']) p
    where has_table_privilege('authenticated', t, p) or has_table_privilege('anon', t, p)
  ),
  'Nobody writes to them but the functions'
);
select is_empty(
  $$ select tablename from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public'
       and tablename in ('conversations', 'messages', 'conversation_reads') $$,
  'No chat table is in Realtime''s publication: no message text goes through Realtime'
);
select is(
  (select count(*)::integer from public.conversations
   where kind = 'group' and group_id in (pg_temp.v('g1'), pg_temp.v('g2'))),
  2,
  'Each group gets its chat when it is made'
);
select set_eq(
  $$ select confdeltype::text from pg_constraint
     where contype = 'f' and conrelid in ('public.messages'::regclass, 'public.conversation_reads'::regclass) $$,
  $$ values ('c') $$,
  'Messages and reading go with the sender''s or reader''s account and with the chat'
);
select results_eq(
  $$ select schedule, command, active from cron.job where jobname = 'delete-old-messages' $$,
  $$ values ('27 4 * * *'::text, 'select private.delete_old_messages()'::text, true) $$,
  'One job, every night, deletes messages after 12 months'
);
select ok(
  not (select prosecdef from pg_proc where oid = 'private.delete_old_messages()'::regprocedure)
  and not has_function_privilege('authenticated', 'private.delete_old_messages()', 'execute')
  and not has_function_privilege('authenticated', 'private.chat_listeners(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.chat_signal(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.send_message(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.conversation_messages(uuid, bigint, integer)', 'execute'),
  'Riders can''t run the job or signal anyone; visitors can''t read or write'
);
select ok(
  (select prosrc from pg_proc where oid = 'private.chat_signal(uuid)'::regprocedure)
    ~ 'realtime\.send\(''\{\}''::jsonb, ''chat'', private\.rider_topic\(chat_signal\.rider\), true\)',
  'The live signal is an empty private broadcast on the rider''s own topic'
);
select ok(
  (select bool_and(prosrc ~ 'chat_listeners') from pg_proc
   where oid in ('public.send_message(uuid, text)'::regprocedure, 'public.delete_message(bigint)'::regprocedure)),
  'Sending and deleting signal only the listeners'
);

-- ---------- members write and read ----------
set local role authenticated;
select pg_temp.act_as('4301');
select lives_ok($$ select pg_temp.say('m1', 'c1', '  Sveiki, braucēji!  ') $$, 'O writes in the group''s chat');
select pg_temp.act_as(null);
reset role;
update public.messages set created_at = now() - interval '2 hours' where id = pg_temp.n('m1');
set local role authenticated;

select pg_temp.act_as('4303');
select results_eq(
  $$ select body, deleted_by, mine from public.conversation_messages(pg_temp.v('c1')) $$,
  $$ values ('Sveiki, braucēji!'::text, null::text, false) $$,
  'M reads it, trimmed'
);
select results_eq(
  $$ select kind, group_id, title, unread, muted from public.my_conversations() $$,
  $$ values ('group'::text, pg_temp.v('g1'), 'Vidzemes vilki'::text, 1, false) $$,
  'M''s chats: the group''s, with one unread'
);
select lives_ok($$ select public.mark_read(pg_temp.v('c1')) $$, 'M reads up to now');
select is(pg_temp.unread('c1'), 0, '...and nothing is unread');

-- ---------- strangers ----------
select pg_temp.act_as('4305');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), 'Hi') $$, '42501', 'chat.unavailable',
  'A stranger can''t write in a group''s chat');
select is_empty($$ select pg_temp.reads('c1') $$, '...nor read it');
select is_empty(
  $$ select id from public.messages union all select null from public.conversations $$,
  '...nor see its messages or the chat itself in the tables');
select is_empty($$ select id from public.my_conversations() $$, '...nor list it');

-- ---------- what a message may be ----------
select pg_temp.act_as('4301');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), E'  \n ') $$, '22023', 'chat.body',
  'An empty message is refused');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), repeat('a', 1001)) $$, '22023', 'chat.body',
  '...and one over 1 000 characters');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), E'a\007b') $$, '22023', 'chat.body',
  '...and one with control characters');
select lives_ok($$ select pg_temp.say('m2', 'c1', E'Rīt 9:00\r\npie Ulbrokas') $$,
  'Line breaks are fine');
select pg_temp.act_as('4310');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), 'Sveiki') $$, '42501', 'group.testers_only',
  'Until M13 task 3, only riders on the tester list write');

-- ---------- since joining ----------
select pg_temp.act_as(null);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
values (pg_temp.v('g1'), pg_temp.rider('4304'), 'member', 'member', now() - interval '1 hour');
set local role authenticated;
select pg_temp.act_as('4304');
select set_eq($$ select pg_temp.reads('c1') $$, $$ select pg_temp.n('m2') $$,
  'L, who joined an hour ago, reads only what came after');
select is_empty($$ select id from public.messages where id = pg_temp.n('m1') $$,
  '...also in the table');
select is(pg_temp.unread('c1'), 1, '...and only that counts as unread');

-- ---------- a block, either way ----------
select pg_temp.act_as('4306');
select ok(public.block_rider(pg_temp.rider('4303')), 'B blocks M');
select pg_temp.act_as('4303');
select lives_ok($$ select pg_temp.say('m3', 'c1', 'Kur brauksim?') $$, 'M writes');
select pg_temp.act_as('4306');
-- Before B writes: writing marks the chat read.
select is(pg_temp.unread('c1'), 2, 'B''s unread counts O''s two messages, not M''s');
select lives_ok($$ select pg_temp.say('m4', 'c1', 'Uz Siguldu') $$, 'B writes');
select ok(
  pg_temp.n('m3') not in (select pg_temp.reads('c1'))
  and not exists (select 1 from public.messages where id = pg_temp.n('m3')),
  'B, who blocked M, doesn''t read M''s message'
);
select is(pg_temp.unread('c1'), 0, '...and writing marked the chat read');
select pg_temp.act_as('4303');
select ok(
  pg_temp.n('m4') not in (select pg_temp.reads('c1'))
  and not exists (select 1 from public.messages where id = pg_temp.n('m4')),
  'M, who was blocked, doesn''t read B''s either'
);
select pg_temp.act_as(null);
reset role;
select set_eq(
  $$ select private.chat_listeners(pg_temp.v('c1'), pg_temp.rider('4303')) $$,
  $$ select pg_temp.rider(s) from unnest(array['4301', '4302', '4304', '4308', '4309', '4310']) s $$,
  'M''s message signals every other member but B'
);
set local role authenticated;

-- ---------- deleting ----------
select pg_temp.act_as('4303');
select is(public.delete_message(pg_temp.n('m1')), 'not_found', 'A member can''t delete another''s message');
select is(public.delete_message(pg_temp.n('m3')), 'deleted', 'M deletes their own');
select pg_temp.act_as('4301');
select results_eq(
  $$ select body, deleted_by from public.conversation_messages(pg_temp.v('c1')) where id = pg_temp.n('m3') $$,
  $$ values (null::text, 'sender'::text) $$,
  'It keeps its place, without its text'
);
select pg_temp.act_as('4302');
select is(public.delete_message(pg_temp.n('m4')), 'deleted', 'The admin deletes B''s message');
select is(public.delete_message(pg_temp.n('m4')), 'not_found', '...once');
select is(
  (select deleted_by from public.conversation_messages(pg_temp.v('c1')) where id = pg_temp.n('m4')),
  'group_admin', '...and it says by whom');
select pg_temp.act_as('4305');
select is(public.delete_message(pg_temp.n('m2')), 'not_found', 'A stranger deletes nothing');

-- ---------- a suspended rider ----------
select pg_temp.act_as('4308');
select lives_ok($$ select pg_temp.say('mx', 'c1', 'Būšu') $$, 'X writes');
select pg_temp.act_as(null);
reset role;
insert into private.suspensions (rider_id, reason) values (pg_temp.rider('4308'), 'Test');
set local role authenticated;
select pg_temp.act_as('4308');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), 'Vēl') $$, '42501', 'account.suspended',
  'Suspended, X can''t write');
select is(public.delete_message(pg_temp.n('mx')), 'deleted', '...but deletes their own message');

-- ---------- limits ----------
select pg_temp.act_as('4309');
select lives_ok(
  $$ select public.send_message(pg_temp.v('c1'), 'Ziņa ' || g) from generate_series(1, 10) g $$,
  'Y writes 10 messages in a minute');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), 'Vienpadsmitā') $$, '22023', 'chat.too_fast',
  '...but not an 11th');
select pg_temp.act_as(null);
reset role;
update public.messages set created_at = now() - interval '5 minutes' where sender_id = pg_temp.rider('4309');
insert into public.messages (conversation_id, sender_id, body, created_at)
select pg_temp.v('c1'), pg_temp.rider('4309'), 'Vecāka ' || g, now() - interval '1 hour'
from generate_series(1, 290) g;
set local role authenticated;
select pg_temp.act_as('4309');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), 'Vēl viena') $$, '22023', 'chat.daily_limit',
  'Nor a 301st in a day');

-- ---------- muting, and reading is one's own ----------
select pg_temp.act_as('4303');
select is(public.mute_conversation(pg_temp.v('c1'), true), true, 'M mutes the chat');
select is((select muted from public.my_conversations() where id = pg_temp.v('c1')), true, '...and it says so');
select is_empty(
  $$ select 1 from public.conversation_reads where rider_id <> pg_temp.rider('4303') $$,
  'M sees only their own reading: no read receipts');
select pg_temp.act_as('4305');
select is(public.mute_conversation(pg_temp.v('c1'), true), false, 'A stranger mutes nothing');

-- ---------- leaving ----------
select pg_temp.act_as('4304');
select lives_ok($$ select public.leave_group(pg_temp.v('g1')) $$, 'L leaves');
select is_empty($$ select pg_temp.reads('c1') $$, '...and reads the chat no more, at once');
select throws_ok($$ select public.send_message(pg_temp.v('c1'), 'Atā') $$, '42501', 'chat.unavailable',
  '...nor writes in it');

-- ---------- reporting ----------
select pg_temp.act_as('4302');
select lives_ok(
  $$ select public.send_message(pg_temp.v('c2'), 'Ziņa ' || g) from generate_series(1, 7) g $$,
  'A writes seven messages in the second group');
select pg_temp.act_as(null);
reset role;
select set_config('t.r7', (select max(id) from public.messages where conversation_id = pg_temp.v('c2'))::text, true);
select set_config('t.r6', (select id from public.messages where conversation_id = pg_temp.v('c2')
                           order by id desc offset 1 limit 1)::text, true);
set local role authenticated;
select pg_temp.act_as('4301');
select is(public.report_message(pg_temp.n('r7'), 'harassment'), 'sent', 'O reports the seventh');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select target_rider_id, context_id, (evidence ->> 'message_id')::bigint,
            jsonb_array_length(evidence -> 'messages'),
            (evidence -> 'messages' -> 5 ->> 'id')::bigint, evidence ->> 'group_name'
     from public.reports where reporter_id = pg_temp.rider('4301') and context = 'message' $$,
  $$ values (pg_temp.rider('4302'), pg_temp.v('c2'), pg_temp.n('r7'), 6, pg_temp.n('r7'),
             'Kurzemes kaijas'::text) $$,
  'The report is about A and copies the message and the five before it'
);
set local role authenticated;
select pg_temp.act_as('4301');
select is(public.report_message(pg_temp.n('r7'), 'harassment'), 'sent', 'The same report again...');
select is(public.report_message(pg_temp.n('r6'), 'spam'), 'sent', '...and another message of A''s');
select pg_temp.act_as(null);
reset role;
select is(
  (select count(*)::integer from public.reports where reporter_id = pg_temp.rider('4301') and context = 'message'),
  2, '...make two reports: each message is its own');
set local role authenticated;
select pg_temp.act_as('4302');
select is(public.report_message(pg_temp.n('r7'), 'spam'), 'not_found', 'Nobody reports their own message');
select pg_temp.act_as('4305');
select is(public.report_message(pg_temp.n('r7'), 'spam'), 'not_found', '...nor one they can''t read');

-- ---------- staff ----------
select pg_temp.act_as('4307', 'aal2');
select is_empty(
  $$ select id from public.messages union all select null from public.conversations
     union all select id from public.conversation_messages(pg_temp.v('c2')) $$,
  'A moderator reads no chat');
select is((select count(*)::integer from public.reports where context = 'message'), 2,
  '...only the reports, with their copies');

-- ---------- a closed group ----------
select pg_temp.act_as(null);
reset role;
update public.groups set status = 'closed' where id = pg_temp.v('g2');
set local role authenticated;
select pg_temp.act_as('4302');
select is_empty($$ select pg_temp.reads('c2') $$, 'A closed group''s chat is read by nobody');

-- ---------- 12 months ----------
select pg_temp.act_as(null);
reset role;
update public.messages set created_at = now() - interval '12 months 1 day' where id = pg_temp.n('m2');
update public.messages set created_at = now() - interval '12 months' + interval '1 hour' where id = pg_temp.n('m1');
select is(private.delete_old_messages(), 1, 'The job deletes a message older than 12 months');
select ok(
  not exists (select 1 from public.messages where id = pg_temp.n('m2'))
  and exists (select 1 from public.messages where id = pg_temp.n('m1')),
  '...that one only: one an hour short of 12 months stays');

select * from finish();
rollback;
