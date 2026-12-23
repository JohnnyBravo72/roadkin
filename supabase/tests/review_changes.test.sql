-- The project owner's three changes after reviewing the pending decisions (18 Dec 2026;
-- supabase/migrations/*_review_changes.sql): the Groups push switch; the reporter hears the outcome
-- and may ask once for another look, without the audit log naming them; what a block ends in
-- groups, as the block sheet says it. Runs in CI on every push (npm run test:db locally, which
-- needs Docker). One transaction, rolled back.
--
-- Riders (38xx, which no other test file uses): R reports T; M is a moderator; X is anyone else;
-- O owns a group that G is in and I is invited to.
begin;

create extension if not exists pgtap with schema extensions;

select plan(28);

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
-- The reporter's entries about reports, as kinds.
create function pg_temp.told(suffix text) returns text[] language sql as $$
  select coalesce(array_agg(n.kind order by n.kind), '{}') from public.notifications n
  where n.rider_id = pg_temp.rider(suffix) and n.kind like 'report\_%'
$$;

select ok(
  not has_function_privilege('anon', 'public.ask_report_review(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.groups_a_block_ends(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.reports_tell_reporter()', 'execute')
  and not has_table_privilege('authenticated', 'private.report_reviews', 'select'),
  'Visitors reach none of it; riders can''t read the requests for another look'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000003801', 'rr@example.test', '{"full_name": "Rūta"}'),
  ('00000000-0000-4000-8000-000000003802', 'rt@example.test', '{"full_name": "Toms"}'),
  ('00000000-0000-4000-8000-000000003803', 'rm@example.test', '{"full_name": "Mārīte"}'),
  ('00000000-0000-4000-8000-000000003804', 'rx@example.test', '{"full_name": "Xenija"}'),
  ('00000000-0000-4000-8000-000000003805', 'ro@example.test', '{"full_name": "Oto"}'),
  ('00000000-0000-4000-8000-000000003806', 'rg@example.test', '{"full_name": "Gints"}'),
  ('00000000-0000-4000-8000-000000003807', 'ri@example.test', '{"full_name": "Ilze"}');
update public.profiles set findable_by = 'everyone', profile_visibility = 'public', age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000038%';
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000003803', 'moderator');
insert into private.testers (rider_id) values ('00000000-0000-4000-8000-000000003805');

-- ---------- 3. the Groups switch ----------
select ok(private.wants_push(pg_temp.rider('3804'), 'group_invite'),
  'Group pushes are on until the rider turns them off');
insert into public.notification_prefs (rider_id, groups) values (pg_temp.rider('3804'), false);
select ok(not private.wants_push(pg_temp.rider('3804'), 'group_invite'), 'The Groups switch turns them off');
select ok(private.wants_push(pg_temp.rider('3804'), 'group_opening'),
  '...but a group becoming more open is still pushed, so members can leave first');
select ok(private.wants_push(pg_temp.rider('3804'), 'friend_request')
          and private.wants_push(pg_temp.rider('3804'), 'ride_request'),
  '...and Friends and Ride-outs keep their own switches');
select ok(private.wants_push(pg_temp.rider('3804'), 'report_dismissed'),
  'A report''s outcome is always pushed');

-- ---------- 1. the reporter hears the outcome ----------
set local role authenticated;
select pg_temp.act_as('3801');
select is(public.report_rider(pg_temp.rider('3802'), 'harassment', 'Threats after the ride'), 'sent',
  'R reports T');
reset role;
select set_config('t.report', (select id::text from public.reports where reporter_id = pg_temp.rider('3801')), true);
delete from public.notifications where kind = 'staff_report_new';
set local role authenticated;
select pg_temp.act_as('3803', 'aal2');
select is(public.moderate(pg_temp.v('report'), 'dismiss'), 'done', 'M dismisses it');
reset role;
select is(pg_temp.told('3801'), array['report_dismissed'], 'R is told no action was taken');
select is((select report_id from public.notifications where rider_id = pg_temp.rider('3801') and kind like 'report\_%'),
  pg_temp.v('report'), '...about that report');
select is(pg_temp.told('3802'), '{}'::text[], 'T isn''t told about the report');
select set_config('t.entry',
  (select id::text from public.notifications where rider_id = pg_temp.rider('3801') and kind = 'report_dismissed'), true);

set local role authenticated;
select pg_temp.act_as('3801');
select ok(exists (select 1 from public.my_notifications() where id = pg_temp.v('entry')),
  'R sees it in the inbox');
select pg_temp.act_as('3804');
select is(public.ask_report_review(pg_temp.v('entry'), 'Me too'), 'none',
  'Nobody else asks for another look on R''s behalf');
select pg_temp.act_as('3801');
select is(public.ask_report_review(pg_temp.v('entry'), 'They kept on in messages'), 'sent',
  'R asks for another look');
select is(public.ask_report_review(pg_temp.v('entry')), 'already', '...once');
reset role;
select is((select count(*)::integer from public.notifications
           where rider_id = pg_temp.rider('3803') and kind = 'staff_report_new'), 1,
  'Moderators are told there is something to look at');
select is((select count(*)::integer from public.admin_audit_log where actor_id = pg_temp.rider('3801')), 0,
  'The audit log never names the reporter');

set local role authenticated;
select pg_temp.act_as('3803', 'aal2');
select results_eq(
  $$ select review_note, earlier_status, decided_by_me from public.moderation_queue()
     where id = pg_temp.v('report') $$,
  $$ values ('They kept on in messages'::text, 'dismissed'::text, true) $$,
  'The report is back in the queue with R''s words, what was decided and by whom'
);
select is(public.moderate(pg_temp.v('report'), 'suspend', 'Threats', 7), 'done', 'M suspends T this time');
select is_empty($$ select 1 from public.moderation_queue() where id = pg_temp.v('report') $$,
  '...and the report leaves the queue');
select is(public.moderate(pg_temp.v('report'), 'dismiss'), 'not_open', '...for good');
reset role;
select is(pg_temp.told('3801'), array['report_actioned'], 'R is told action was taken, instead of before');
set local role authenticated;
select pg_temp.act_as('3801');
select is(public.ask_report_review(pg_temp.v('entry')), 'none', 'The earlier entry is gone');

-- ---------- 2. what a block ends in groups ----------
select pg_temp.act_as('3805');
select set_config('t.group', public.create_group('Kopā', null, 'riga', 'invite')::text, true);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at, invited_by) values
  (pg_temp.v('group'), pg_temp.rider('3806'), 'member', 'member', now(), null),
  (pg_temp.v('group'), pg_temp.rider('3807'), 'member', 'invited', null, pg_temp.rider('3805'));
set local role authenticated;
select pg_temp.act_as('3806');
select results_eq($$ select name, who_leaves from public.groups_a_block_ends(pg_temp.rider('3805')) $$,
  $$ values ('Kopā'::text, 'me'::text) $$, 'Blocking the owner: G is told they leave Kopā');
select pg_temp.act_as('3805');
select results_eq($$ select name, who_leaves from public.groups_a_block_ends(pg_temp.rider('3806')) $$,
  $$ values ('Kopā'::text, 'them'::text) $$, 'Blocking a member: O is told they leave O''s group');
select pg_temp.act_as('3807');
select is_empty($$ select 1 from public.groups_a_block_ends(pg_temp.rider('3805')) $$,
  'An invited rider doesn''t learn who owns the group this way');
select pg_temp.act_as('3806');
select ok(public.block_rider(pg_temp.rider('3805')), 'G blocks O');
reset role;
select is((select count(*)::integer from public.group_members
           where group_id = pg_temp.v('group') and rider_id = pg_temp.rider('3806')), 0,
  '...and leaves Kopā, as the sheet said');

select * from finish();
rollback;
