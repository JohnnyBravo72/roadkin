-- A moderator deletes a reported message, and its writer asks for a review (M7 task 12, part 3;
-- supabase/migrations/*_message_removals.sql). Runs in CI on every push (npm run test:db locally,
-- which needs Docker). One transaction, rolled back.
--
-- Riders (46xx, which no other test file uses), all in O's group but M: W writes; R reports; M is
-- a moderator; K is a moderator too, and writes in the group.
begin;

create extension if not exists pgtap with schema extensions;

select plan(35);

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
create function pg_temp.say(key text, body text) returns void language sql as $$
  select set_config('t.' || key, public.send_message(pg_temp.v('c1'), body)::text, true)
$$;
create function pg_temp.told(suffix text, entry_kind text) returns text[] language sql as $$
  select coalesce(array_agg(n.destination_name), '{}') from public.notifications n
  where n.rider_id = pg_temp.rider(suffix) and n.kind = entry_kind
$$;
-- The report about one message, and the removal of one.
create function pg_temp.report_of(message text) returns uuid language sql as $$
  select id from public.reports where evidence ->> 'message_id' = current_setting('t.' || message)
$$;
create function pg_temp.removal_of(message text) returns uuid language sql as $$
  select id from private.message_removals where message_id = pg_temp.n(message)
$$;

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'private.message_removals'::regclass)
  and not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.message_removals', p)
  ),
  'Nobody reads the removals but the functions'
);
select ok(
  not exists (
    select 1 from unnest(array[
      'public.delete_reported_message(uuid, text)'::regprocedure,
      'public.my_message_removals(uuid)'::regprocedure,
      'public.ask_message_removal_review(uuid, text)'::regprocedure,
      'public.moderation_message_removals()'::regprocedure,
      'public.answer_message_removal_review(uuid, boolean)'::regprocedure
    ]) f
    where has_function_privilege('anon', f, 'execute')
  )
  and not exists (
    select 1 from unnest(array[
      'private.notify_removal(bigint, text)'::regprocedure,
      'private.chat_changed(bigint)'::regprocedure,
      'private.removed_text(uuid)'::regprocedure
    ]) f
    where has_function_privilege('authenticated', f, 'execute')
  ),
  'Visitors reach none of it; riders none of the helpers'
);

-- ---------- riders, a group, a chat ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004601', 'mo@example.test', '{"full_name": "Olga"}'),
  ('00000000-0000-4000-8000-000000004602', 'mw@example.test', '{"full_name": "Vilis"}'),
  ('00000000-0000-4000-8000-000000004603', 'mr@example.test', '{"full_name": "Rita"}'),
  ('00000000-0000-4000-8000-000000004604', 'mm@example.test', '{"full_name": "Mareks"}'),
  ('00000000-0000-4000-8000-000000004605', 'mk@example.test', '{"full_name": "Kārlis"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000046%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000046%';
insert into private.staff (user_id, role) values
  (pg_temp.rider('4604'), 'moderator'), (pg_temp.rider('4605'), 'moderator');

set local role authenticated;
select pg_temp.act_as('4601');
select set_config('t.g1', public.create_group('Vidzemes vilki', null, 'vidzeme', 'invite')::text, true);
select pg_temp.act_as(null);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at)
select pg_temp.v('g1'), pg_temp.rider(s), 'member', 'member', now()
from unnest(array['4602', '4603', '4605']) s;
update public.group_members set joined_at = now() - interval '3 hours' where group_id = pg_temp.v('g1');
select set_config('t.c1', (select id from public.conversations where group_id = pg_temp.v('g1'))::text, true);
-- A report of another kind, about W.
insert into public.reports (reporter_id, target_rider_id, context, reason)
values (pg_temp.rider('4603'), pg_temp.rider('4602'), 'profile', 'spam');
select set_config('t.rp', (select id::text from public.reports where context = 'profile'
  and target_rider_id = pg_temp.rider('4602')), true);

set local role authenticated;
select pg_temp.act_as('4602');
select pg_temp.say('m1', 'Sveiki!');
select pg_temp.say('m2', 'Rupjā ziņa');
select pg_temp.act_as('4605');
select pg_temp.say('m3', 'Kas te notiek?');
select pg_temp.act_as('4603');
select public.report_message(pg_temp.n('m2'), 'harassment', 'Rupji');
select public.report_message(pg_temp.n('m3'), 'spam');
select pg_temp.act_as(null);
reset role;
-- Riders read neither reports nor removals: their ids are kept here.
select set_config('t.r2', pg_temp.report_of('m2')::text, true);
select set_config('t.r3', pg_temp.report_of('m3')::text, true);
set local role authenticated;
select pg_temp.act_as('4603');

-- ---------- deleting ----------
select throws_ok($$ select public.delete_reported_message(pg_temp.v('r2'), 'Rupji') $$,
  '42501', 'moderation.forbidden', 'Only a moderator deletes a reported message');
select pg_temp.act_as('4604', 'aal1');
select throws_ok($$ select public.delete_reported_message(pg_temp.v('r2'), 'Rupji') $$,
  '42501', 'moderation.forbidden', '...with the second factor');
select pg_temp.act_as('4604', 'aal2');
select throws_ok($$ select public.delete_reported_message(pg_temp.v('r2'), '   ') $$,
  '22023', 'moderation.reason', '...and a reason');
select throws_ok($$ select public.delete_reported_message(pg_temp.v('rp'), 'Rupji') $$,
  '22023', 'moderation.not_message', 'Only a message''s report');
select is(public.delete_reported_message(pg_temp.v('r2'), 'Aizskaroši vārdi'), 'done',
  'M deletes the reported message');
select is(public.delete_reported_message(pg_temp.v('r2'), 'Vēlreiz'), 'not_open',
  'Once');
reset role;
select set_config('t.z2', pg_temp.removal_of('m2')::text, true);
select results_eq(
  $$ select body is null, deleted_by from public.messages where id = pg_temp.n('m2') $$,
  $$ values (true, 'moderator'::text) $$,
  'Its text goes, and it shows as removed by a moderator'
);
select results_eq(
  $$ select status, action, handled_by from public.reports where id = pg_temp.v('r2') $$,
  $$ values ('actioned'::text, 'delete message'::text, pg_temp.rider('4604')) $$,
  'The report counts as actioned'
);
select is(pg_temp.told('4602', 'message_removed'), array['Vidzemes vilki'],
  'Its writer is told, with the group''s name');
select is(cardinality(pg_temp.told('4603', 'report_actioned')), 1, 'The reporter hears action was taken');
select ok(
  private.wants_push(pg_temp.rider('4602'), 'message_removed')
  and private.wants_push(pg_temp.rider('4602'), 'message_restored'),
  'Always pushed, like a suspension'
);
select ok(
  exists (select 1 from public.admin_audit_log where table_name = 'message_removals' and action = 'insert')
  and not exists (
    select 1 from public.admin_audit_log
    where table_name = 'message_removals' and coalesce(after::text, '') like '%Rupjā%'
  ),
  'In the audit log, without the text'
);

set local role authenticated;
select pg_temp.act_as('4601');
select results_eq(
  $$ select body, deleted_by from public.conversation_messages(pg_temp.v('c1'), null, 50)
     where id = pg_temp.n('m2') $$,
  $$ values (null::text, 'moderator'::text) $$,
  'The group sees it removed by a moderator, without its text'
);
select is_empty($$ select * from public.my_message_removals(pg_temp.v('c1')) $$,
  'Only its writer sees why');

-- ---------- the writer's review ----------
select pg_temp.act_as('4602');
select results_eq(
  $$ select message_id, reason, review_asked_at is null from public.my_message_removals(pg_temp.v('c1')) $$,
  $$ values (pg_temp.n('m2'), 'Aizskaroši vārdi'::text, true) $$,
  'The writer sees which message went, and why'
);
select pg_temp.act_as('4603');
select is(public.ask_message_removal_review(pg_temp.v('z2'), 'Nav mans'), 'none',
  'Nobody else asks for its review');
select pg_temp.act_as('4602');
select is(public.ask_message_removal_review(pg_temp.v('z2'), 'Tas bija joks'), 'sent',
  'The writer asks for a review');
select is(public.ask_message_removal_review(pg_temp.v('z2'), 'Vēlreiz'), 'already',
  '...once');
select pg_temp.act_as(null);
reset role;
select is(cardinality(pg_temp.told('4604', 'staff_review_asked')), 1, 'The moderators are told');
set local role authenticated;

select pg_temp.act_as('4604', 'aal2');
select results_eq(
  $$ select display_name, body, reason, review_note, group_name, mine
     from public.moderation_message_removals() $$,
  $$ values ('Vilis'::text, 'Rupjā ziņa'::text, 'Aizskaroši vārdi'::text, 'Tas bija joks'::text,
             'Vidzemes vilki'::text, true) $$,
  'Moderators see the message as it was reported, the reason and the writer''s words'
);
select is(public.answer_message_removal_review(pg_temp.v('z2'), true), 'restored',
  'A moderator puts it back');
select is(public.answer_message_removal_review(pg_temp.v('z2'), false), 'not_asked',
  '...once');
reset role;
select results_eq(
  $$ select body, deleted_at is null, deleted_by from public.messages where id = pg_temp.n('m2') $$,
  $$ values ('Rupjā ziņa'::text, true, null::text) $$,
  'The message is back as it was'
);
select is(pg_temp.told('4602', 'message_restored'), array['Vidzemes vilki'], 'Its writer is told');

-- ---------- a moderator's own message ----------
set local role authenticated;
select pg_temp.act_as('4604', 'aal2');
select is(public.delete_reported_message(pg_temp.v('r3'), 'Spams'), 'done',
  'M deletes K''s message');
select pg_temp.act_as(null);
reset role;
select set_config('t.z3', pg_temp.removal_of('m3')::text, true);
set local role authenticated;
select pg_temp.act_as('4605');
select is(public.ask_message_removal_review(pg_temp.v('z3'), null), 'sent', 'K asks for a review');
select pg_temp.act_as('4605', 'aal2');
select is_empty($$ select * from public.moderation_message_removals() $$,
  'A moderator never sees a review of their own message');
select throws_ok($$ select public.answer_message_removal_review(pg_temp.v('z3'), true) $$,
  '42501', 'moderation.own', '...nor answers it');
select pg_temp.act_as('4604', 'aal2');
select is(public.answer_message_removal_review(pg_temp.v('z3'), false), 'kept', 'M keeps it');
reset role;
select is(pg_temp.told('4605', 'message_removed_kept'), array['Vidzemes vilki'], 'K is told');

-- ---------- gone already ----------
set local role authenticated;
select pg_temp.act_as('4602');
select pg_temp.say('m4', 'Atvainojos');
select pg_temp.act_as('4603');
select public.report_message(pg_temp.n('m4'), 'other');
select pg_temp.act_as(null);
reset role;
select set_config('t.r4', pg_temp.report_of('m4')::text, true);
set local role authenticated;
select pg_temp.act_as('4602');
select public.delete_message(pg_temp.n('m4'));
select pg_temp.act_as('4604', 'aal2');
select is(public.delete_reported_message(pg_temp.v('r4'), 'Rupji'), 'gone',
  'A message its writer deleted is gone already');
select pg_temp.act_as(null);
reset role;

-- ---------- a report that goes ----------
delete from public.reports where id = pg_temp.v('r3');
select results_eq(
  $$ select before ? 'evidence', before ? 'note', before ->> 'action', after is null
     from public.admin_audit_log
     where table_name = 'reports' and action = 'delete' and row_id = current_setting('t.r3') $$,
  $$ values (false, false, 'delete message'::text, true) $$,
  'A report that goes leaves what was decided in the audit log, never what was reported'
);
select is(
  (select report_id from private.message_removals where message_id = pg_temp.n('m3')),
  null::uuid,
  'The removal stays without it'
);

select * from finish();
rollback;
