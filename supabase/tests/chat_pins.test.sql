-- Location pins in chat (M9b task 1, D83; supabase/migrations/*_chat_pins.sql): who reads a pin's
-- place, for how long, what deletes it, what a report keeps, and the two switches. Runs in CI on
-- every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (61xx, which no other test file uses): A shares; B is A's friend; S is a stranger; F is a
-- friend A removes; G and L are in A's group, and L leaves it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(35);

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
create function pg_temp.n(key text) returns bigint language sql as $$
  select current_setting('t.' || key)::bigint
$$;

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'private.message_pins'::regclass)
  and not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.message_pins', p)
  ),
  'Nobody reads or writes a pin''s place but the functions'
);
select ok(
  not exists (
    select 1 from pg_trigger where tgrelid = 'private.message_pins'::regclass and not tgisinternal
  ),
  'A pin''s place is never audited'
);
select ok(
  (select prosrc ~ 'private\.chat_listeners\(send_pin\.conversation, me\)' from pg_proc
       where oid = 'public.send_pin(uuid, double precision, double precision, double precision)'::regprocedure),
  'A pin signals only the chat''s listeners, with the same empty signal as a message'
);
select ok(
  not has_function_privilege('anon', 'public.send_pin(uuid, double precision, double precision, double precision)', 'execute')
  and not has_function_privilege('anon', 'public.chat_extras(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.expire_chat_pins()', 'execute')
  and not has_function_privilege('authenticated', 'private.check_chat_send(uuid, uuid)', 'execute'),
  'Visitors share nothing; riders don''t reach the inner functions'
);
select results_eq(
  $$ select key, is_on from private.app_switches where key like 'pins_photos_%' order by key $$,
  $$ values ('pins_photos_direct'::text, true), ('pins_photos_groups'::text, false) $$,
  'Pins and photos start on in direct messages and off in groups'
);
select is(
  (select count(*)::integer from cron.job where jobname = 'expire-chat-pins' and schedule = '* * * * *'),
  1, 'Expired places are deleted every minute'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006101', 'pa@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006102', 'pb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006103', 'ps@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-000000006104', 'pf@example.test', '{"full_name": "Frīdis"}'),
  ('00000000-0000-4000-8000-000000006105', 'pg@example.test', '{"full_name": "Gints"}'),
  ('00000000-0000-4000-8000-000000006106', 'pl@example.test', '{"full_name": "Laura"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000061%';
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
select pg_temp.rider('6101'), pg_temp.rider(s), 'accepted', now()
from unnest(array['6102', '6104']) s;

-- ---------- a pin between friends ----------
set local role authenticated;
select pg_temp.act_as('6101');
select set_config('t.ab', public.open_direct_chat(pg_temp.rider('6102'))::text, true);
select set_config('t.af', public.open_direct_chat(pg_temp.rider('6104'))::text, true);
select is(public.chat_extras(pg_temp.v('ab')), true, 'Pins are on in a direct message');
select set_config('t.p1', public.send_pin(pg_temp.v('ab'), 56.949612, 24.105188, 12.4)::text, true);
select results_eq(
  $$ select kind, body, pin_lat, pin_lng, pin_accuracy_m, pin_until = now() + interval '3 hours'
     from public.conversation_messages(pg_temp.v('ab'), null, 50) where id = pg_temp.n('p1') $$,
  $$ values ('pin'::text, null::text, 56.94961::double precision, 24.10519::double precision, 13, true) $$,
  'A shares a pin: kept to about 1 m, for 3 hours, with no text'
);
select pg_temp.act_as('6102');
select results_eq(
  $$ select kind, pin_lat, pin_lng from public.conversation_messages(pg_temp.v('ab'), null, 50)
     where id = pg_temp.n('p1') $$,
  $$ values ('pin'::text, 56.94961::double precision, 24.10519::double precision) $$,
  'B, A''s friend, sees where A is'
);
select results_eq(
  $$ select last_kind, last_body from public.my_conversations() where id = pg_temp.v('ab') $$,
  $$ values ('pin'::text, null::text) $$,
  'The chat list knows the last message is a pin, with no text'
);
select pg_temp.act_as('6103');
select is_empty($$ select id from public.conversation_messages(pg_temp.v('ab'), null, 50) $$,
  'A stranger reads nothing of it');
select throws_ok($$ select public.send_pin(pg_temp.v('ab'), 56.9, 24.1, 10) $$,
  '42501', 'chat.unavailable', '...and shares nothing into it');
select throws_ok($$ select * from private.message_pins $$, '42501', null,
  'Nobody reads the places directly');
select is(public.chat_extras(pg_temp.v('ab')), false, 'Pins aren''t offered in a chat the rider can''t read');

select pg_temp.act_as('6101');
select throws_ok($$ select public.send_pin(pg_temp.v('ab'), 91, 24.1, 10) $$,
  '22023', 'chat.pin', 'No place off the globe');
select throws_ok($$ select public.send_pin(pg_temp.v('ab'), 56.9, 24.1, 0) $$,
  '22023', 'chat.pin', '...nor one without its accuracy');
select throws_ok($$ select public.send_pin(pg_temp.v('ab'), 56.9, 24.1, 6000) $$,
  '22023', 'chat.pin_vague', 'A reading worse than 5 km isn''t shared');

-- ---------- a report keeps only that a location was shared ----------
select pg_temp.act_as('6102');
select is(public.report_message(pg_temp.n('p1'), 'other', null), 'sent', 'B reports the pin');
select pg_temp.act_as(null);
reset role;
select ok(
  (select evidence -> 'messages' -> 0 ->> 'kind' = 'pin'
      -- The stored place, in full: a short part like 56.94 could be in a timestamp's seconds.
      and evidence::text not like '%56.94961%' and evidence::text not like '%24.10519%'
   from public.reports where reporter_id = pg_temp.rider('6102') and context = 'message'),
  'The report says a location was shared, never where'
);
select ok(
  not exists (
    select 1 from public.admin_audit_log a where row_to_json(a)::text like '%56.94961%'
  ) and not exists (
    select 1 from realtime.messages m where row_to_json(m)::text like '%56.94961%'
  ),
  'The place is in no audit entry and no live update'
);

-- ---------- 3 hours ----------
update private.message_pins set expires_at = now() where message_id = pg_temp.n('p1');
set local role authenticated;
select pg_temp.act_as('6102');
select results_eq(
  $$ select kind, pin_lat, pin_lng, pin_until from public.conversation_messages(pg_temp.v('ab'), null, 50)
     where id = pg_temp.n('p1') $$,
  $$ values ('pin'::text, null::double precision, null::double precision, null::timestamptz) $$,
  'At 3 hours the place is gone at once: only that it was shared'
);
select pg_temp.act_as(null);
reset role;
select is(private.expire_chat_pins(), 1, 'The job deletes the expired place');
select is_empty($$ select 1 from private.message_pins where message_id = pg_temp.n('p1') $$,
  '...so it is no longer stored');

-- ---------- deleting the message deletes the place ----------
set local role authenticated;
select pg_temp.act_as('6101');
select set_config('t.p2', public.send_pin(pg_temp.v('ab'), 56.95, 24.11, 20)::text, true);
select is(public.delete_message(pg_temp.n('p2')), 'deleted', 'A takes a pin back');
select pg_temp.act_as(null);
reset role;
select is_empty($$ select 1 from private.message_pins where message_id = pg_temp.n('p2') $$,
  '...and its place is deleted with it');
select throws_ok(
  $$ insert into public.messages (conversation_id, sender_id, body, kind)
     values (pg_temp.v('ab'), pg_temp.rider('6101'), 'teksts', 'pin') $$,
  '23514', null, 'A pin never carries text'
);

-- ---------- an ended chat shows no place ----------
set local role authenticated;
select pg_temp.act_as('6101');
select set_config('t.p3', public.send_pin(pg_temp.v('af'), 56.95, 24.11, 20)::text, true);
select public.remove_kin(pg_temp.rider('6104'));
select results_eq(
  $$ select kind, pin_lat from public.conversation_messages(pg_temp.v('af'), null, 50)
     where id = pg_temp.n('p3') $$,
  $$ values ('pin'::text, null::double precision) $$,
  'A, who ended the friendship, still reads the chat but no place in it'
);
select pg_temp.act_as('6104');
select is_empty($$ select id from public.conversation_messages(pg_temp.v('af'), null, 50) $$,
  'The removed friend reads nothing');

-- ---------- the direct messages switch ----------
select pg_temp.act_as(null);
reset role;
update private.app_switches set is_on = false where key = 'pins_photos_direct';
set local role authenticated;
select pg_temp.act_as('6101');
select is(public.chat_extras(pg_temp.v('ab')), false, 'With its switch off, pins aren''t offered');
select throws_ok($$ select public.send_pin(pg_temp.v('ab'), 56.95, 24.11, 20) $$,
  '42501', 'chat.pins_off', '...and none is sent');
select ok(public.send_message(pg_temp.v('ab'), 'Esmu pie Doma') > 0, 'Text still is');
select pg_temp.act_as(null);
reset role;
update private.app_switches set is_on = true where key = 'pins_photos_direct';

-- ---------- groups ----------
set local role authenticated;
select pg_temp.act_as('6101');
select set_config('t.g', public.create_group('Rīgas pūces', null, 'vidzeme', 'invite')::text, true);
select pg_temp.act_as(null);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
select pg_temp.v('g'), pg_temp.rider(s), 'member', 'member', now() - interval '1 hour'
from unnest(array['6105', '6106']) s;
update public.group_members set joined_at = now() - interval '1 hour' where group_id = pg_temp.v('g');
select set_config('t.gc', (select id from public.conversations where group_id = pg_temp.v('g'))::text, true);

set local role authenticated;
select pg_temp.act_as('6101');
select throws_ok($$ select public.send_pin(pg_temp.v('gc'), 56.95, 24.11, 20) $$,
  '42501', 'chat.pins_off', 'Groups stay off until their switch is turned on');
select pg_temp.act_as(null);
reset role;
update private.app_switches set is_on = true where key = 'pins_photos_groups';
set local role authenticated;
select pg_temp.act_as('6101');
select set_config('t.p4', public.send_pin(pg_temp.v('gc'), 56.96, 24.12, 15)::text, true);
select pg_temp.act_as('6106');
select set_config('t.p5', public.send_pin(pg_temp.v('gc'), 56.97, 24.13, 15)::text, true);
select pg_temp.act_as('6105');
select results_eq(
  $$ select id, pin_lat from public.conversation_messages(pg_temp.v('gc'), null, 50)
     where id in (pg_temp.n('p4'), pg_temp.n('p5')) order by id $$,
  $$ values (pg_temp.n('p4'), 56.96::double precision), (pg_temp.n('p5'), 56.97::double precision) $$,
  'With the switch on, a member sees the members'' pins'
);
select pg_temp.act_as('6106');
select public.leave_group(pg_temp.v('g'));
select pg_temp.act_as('6105');
select results_eq(
  $$ select pin_lat from public.conversation_messages(pg_temp.v('gc'), null, 50)
     where id = pg_temp.n('p5') $$,
  $$ values (null::double precision) $$,
  'Once L leaves the group, L''s pin shows no place'
);
select pg_temp.act_as('6106');
select is_empty($$ select id from public.conversation_messages(pg_temp.v('gc'), null, 50) $$,
  '...and L reads the group''s pins no more');

select * from finish();
rollback;
