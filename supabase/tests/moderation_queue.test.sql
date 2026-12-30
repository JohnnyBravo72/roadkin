-- The moderation app's database side (M7 task 5, RK-108, RK-225; supabase/migrations/*_moderation_queue.sql):
-- the queue, the review a suspended rider asks for, staff being told, and nobody moderating their
-- own case. Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction,
-- rolled back.
--
-- Riders (28xx, which no other test file uses): S Sandra gets reported and suspended; O Olafs and
-- I Inga report; M Marta moderates and N Nils is an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(46);

-- ---------- structure ----------
select ok(
  not has_function_privilege('anon', 'public.moderation_queue()', 'execute')
  and not has_function_privilege('anon', 'public.moderation_suspensions()', 'execute')
  and not has_function_privilege('anon', 'public.answer_review(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.ask_review(text)', 'execute')
  and not has_function_privilege('authenticated', 'private.notify_staff(text, uuid)', 'execute'),
  'Visitors reach none of it, and riders can''t notify staff themselves'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000002801', 'qs@example.test', '{"full_name": "Sandra"}'),
  ('00000000-0000-4000-8000-000000002802', 'qo@example.test', '{"full_name": "Olafs"}'),
  ('00000000-0000-4000-8000-000000002803', 'qm@example.test', '{"full_name": "Marta"}'),
  ('00000000-0000-4000-8000-000000002804', 'qn@example.test', '{"full_name": "Nils"}'),
  ('00000000-0000-4000-8000-000000002805', 'qi@example.test', '{"full_name": "Inga"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set findable_by = 'everyone', profile_visibility = 'public'
where id::text like '00000000-0000-4000-8000-00000000280%';
insert into private.staff (user_id, role) values
  ('00000000-0000-4000-8000-000000002803', 'moderator'),
  ('00000000-0000-4000-8000-000000002804', 'admin');
-- N has turned every kind of push off that a rider can turn off.
insert into public.notification_prefs (rider_id, friends, ride_outs)
values ('00000000-0000-4000-8000-000000002804', false, false);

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
create function pg_temp.staff_entries(suffix text, entry_kind text) returns integer language sql as $$
  select count(*)::integer from public.notifications n
  where n.rider_id = pg_temp.rider(suffix) and n.kind = entry_kind
$$;

-- ---------- staff hear of new reports ----------
set local role authenticated;
select pg_temp.act_as('2802');
select is(public.report_rider(pg_temp.rider('2801'), 'harassment', 'Threatened me'), 'sent', 'O reports S');
reset role;
select pg_temp.act_as(null);
select is(pg_temp.staff_entries('2803', 'staff_report_new') + pg_temp.staff_entries('2804', 'staff_report_new'),
  2, 'Each moderator gets one inbox entry');
select is(pg_temp.staff_entries('2801', 'staff_report_new'), 0, '...and the reported rider none');
select ok(private.wants_push(pg_temp.rider('2804'), 'staff_report_new'),
  '...pushed, even to a moderator who turned other pushes off');

set local role authenticated;
select pg_temp.act_as('2805');
select is(public.report_rider(pg_temp.rider('2801'), 'spam'), 'sent', 'I reports S too');
reset role;
select pg_temp.act_as(null);
select is(pg_temp.staff_entries('2803', 'staff_report_new') + pg_temp.staff_entries('2804', 'staff_report_new'),
  2, 'Within the hour, no second entry or push');

-- A report about a moderator: the others hear of it, never the one it is about.
delete from public.notifications where kind = 'staff_report_new';
set local role authenticated;
select pg_temp.act_as('2805');
select is(public.report_rider(pg_temp.rider('2803'), 'fake'), 'sent', 'I reports M');
reset role;
select pg_temp.act_as(null);
select is(pg_temp.staff_entries('2804', 'staff_report_new'), 1, 'N hears of it');
select is(pg_temp.staff_entries('2803', 'staff_report_new'), 0, '...M doesn''t');
-- Inside one transaction every report has the same time: the harassment report came first.
update public.reports set created_at = now() - interval '2 hours' where reason = 'harassment';
update public.reports set created_at = now() - interval '1 hour' where reason = 'spam';
select set_config('t.about_m', (select id::text from public.reports where target_rider_id = pg_temp.rider('2803')), true);
select set_config('t.first', (select id::text from public.reports
  where target_rider_id = pg_temp.rider('2801') and reason = 'harassment'), true);

-- ---------- the queue ----------
set local role authenticated;
select pg_temp.act_as('2805', 'aal2');
select throws_ok($$ select * from public.moderation_queue() $$, '42501', 'moderation.forbidden',
  'A rider can''t read the queue');
select pg_temp.act_as('2803', 'aal1');
select throws_ok($$ select * from public.moderation_queue() $$, '42501', 'moderation.forbidden',
  '...nor a moderator without the code');

select pg_temp.act_as('2803', 'aal2');
select results_eq(
  $$ select display_name, reason, open_reports, handled_reports, suspensions, suspended
     from public.moderation_queue() $$,
  $$ values ('Sandra'::text, 'harassment'::text, 2, 0, 0, false),
            ('Sandra', 'spam', 2, 0, 0, false) $$,
  'M sees the reports about S, oldest first, with S''s history'
);
select is((select count(*)::integer from public.reports), 2, 'M doesn''t see the report about herself');
select throws_ok($$ select public.moderate(current_setting('t.about_m')::uuid, 'dismiss') $$,
  '42501', 'moderation.own', '...nor can she handle it');
select pg_temp.act_as('2804', 'aal2');
select is((select count(*)::integer from public.moderation_queue()), 3, 'N sees all three');

select pg_temp.act_as('2803', 'aal2');
select is(public.moderate(current_setting('t.first')::uuid, 'suspend', 'Threats to another rider', 7),
  'done', 'M suspends S for 7 days');
select results_eq(
  $$ select open_reports, handled_reports, suspensions, suspended, suspended_until > now() + interval '6 days'
     from public.moderation_queue() $$,
  $$ values (1, 1, 1, true, true) $$,
  'The queue shows S''s other report, and that S is suspended now'
);

-- ---------- the review ----------
select pg_temp.act_as('2801');
select results_eq(
  $$ select reason, review_asked_at is null, coalesce(review_answer, 'none') from public.my_suspension() $$,
  $$ values ('Threats to another rider'::text, true, 'none'::text) $$,
  'S sees why, and no review yet'
);
select throws_ok($$ select public.ask_review(repeat('x', 501)) $$, '22023', 'moderation.note',
  'A review note is at most 500 characters');
select is(public.ask_review('  I was defending myself  '), 'sent', 'S asks for a review');
select is(public.ask_review('Please'), 'already', '...once');
select pg_temp.act_as('2805');
select is(public.ask_review(), 'none', 'A rider who isn''t suspended has nothing to ask about');
reset role;
select pg_temp.act_as(null);
select is(pg_temp.staff_entries('2803', 'staff_review_asked') + pg_temp.staff_entries('2804', 'staff_review_asked'),
  2, 'Both moderators are told');

set local role authenticated;
select pg_temp.act_as('2803', 'aal2');
select results_eq(
  $$ select display_name, mine, review_note, coalesce(review_answer, 'none') from public.moderation_suspensions() $$,
  $$ values ('Sandra'::text, true, 'I was defending myself'::text, 'none'::text) $$,
  'M sees the suspension she made, with the note'
);
select pg_temp.act_as('2804', 'aal2');
select is((select mine from public.moderation_suspensions()), false, 'For N it is another moderator''s');
select set_config('t.s', (select id::text from public.moderation_suspensions()), true);
select is(public.answer_review(current_setting('t.s')::uuid, false), 'done', 'N keeps it');
select is(public.answer_review(current_setting('t.s')::uuid, true), 'not_waiting', '...and it can''t be answered twice');

select pg_temp.act_as('2801');
select is((select review_answer from public.my_suspension()), 'kept', 'S sees it was kept');
select ok(exists (select 1 from public.my_notifications() where kind = 'suspension_kept'), '...and was told');
select is(public.ask_review(), 'already', '...and can''t ask again');

-- ---------- nobody moderates their own case ----------
-- Only an admin decides about staff (30 Dec 2026).
reset role;
select pg_temp.act_as(null);
insert into public.reports (reporter_id, target_rider_id, context, reason)
values (pg_temp.rider('2805'), pg_temp.rider('2804'), 'profile', 'fake');
select set_config('t.about_n', (select id::text from public.reports where target_rider_id = pg_temp.rider('2804')), true);
set local role authenticated;
select pg_temp.act_as('2803', 'aal2');
select throws_ok($$ select public.moderate(current_setting('t.about_n')::uuid, 'suspend', 'No', 1) $$,
  '42501', 'moderation.staff', 'M, a moderator, can''t suspend an admin');
select is((select status from public.reports where id = current_setting('t.about_n')::uuid), 'open',
  '...and the report stays open');
select pg_temp.act_as('2804', 'aal2');
select is(public.moderate(current_setting('t.about_m')::uuid, 'suspend', 'Pretending to be someone', 1),
  'done', 'N suspends M for a day');
reset role;
select pg_temp.act_as(null);
select set_config('t.m', (select id::text from private.suspensions where rider_id = pg_temp.rider('2803')), true);
set local role authenticated;
select pg_temp.act_as('2803', 'aal2');
select throws_ok($$ select public.lift_suspension(pg_temp.rider('2803')) $$, '42501', 'moderation.forbidden',
  'A suspended moderator doesn''t moderate: M can''t lift her own suspension');
select throws_ok($$ select public.answer_review(current_setting('t.m')::uuid, true) $$, '42501',
  'moderation.forbidden', '...nor answer a review of it, even knowing its id');
select throws_ok($$ select * from public.moderation_queue() $$, '42501', 'moderation.forbidden',
  '...nor open the queue');
select is((select count(*)::integer from public.reports), 0, '...nor read reports');
select is(public.ask_review(), 'sent', '...but she can ask for a review, like any rider');
reset role;
select pg_temp.act_as(null);
select is(pg_temp.staff_entries('2804', 'staff_review_asked'), 1, 'N is told');

set local role authenticated;
select pg_temp.act_as('2804', 'aal2');
select is(
  public.answer_review(current_setting('t.m')::uuid, true),
  'done', 'N lifts it'
);
select pg_temp.act_as('2803');
select is_empty('select 1 from public.my_suspension()', 'M is no longer suspended');
select ok(exists (select 1 from public.my_notifications() where kind = 'suspension_lifted'), '...and was told');

-- ---------- logged; staff news goes with the role ----------
reset role;
select pg_temp.act_as(null);
select is(
  (select count(*)::integer from public.admin_audit_log
   where table_name = 'suspensions' and action = 'update' and actor_id = pg_temp.rider('2804')),
  2, 'Both of N''s answers are in the audit log'
);
select throws_ok($$ delete from private.staff where user_id = pg_temp.rider('2804') $$,
  '42501', 'staff.last_admin', 'N, the last admin, can''t be removed');
insert into private.staff (user_id, role) values (pg_temp.rider('2802'), 'admin');
delete from private.staff where user_id = pg_temp.rider('2804');
set local role authenticated;
select pg_temp.act_as('2804');
select is((select count(*)::integer from public.my_notifications() where kind like 'staff\_%'), 0,
  'Once N is no longer staff, the staff entries are gone from N''s inbox');

select * from finish();
rollback;
