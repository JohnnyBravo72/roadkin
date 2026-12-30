-- Moderation (M7 task 4, RK-108, RK-225; supabase/migrations/*_moderation.sql): what a suspended
-- rider can't do, what they always can, who may moderate, and that it is logged and the rider told.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (26xx, which no other test file uses): S Sandis gets suspended; F Fricis is a friend of S;
-- L Liva leads a ride S is on; O Oskars is a stranger; M Mairita moderates.
begin;

create extension if not exists pgtap with schema extensions;

select plan(34);

-- ---------- structure ----------
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.suspensions', p)
  ),
  'Nobody reaches the suspensions themselves'
);
select ok(
  not has_function_privilege('authenticated', 'private.may_post(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.moderate(uuid, text, text, integer)', 'execute'),
  'Riders can''t ask about another rider; visitors can''t moderate'
);
select set_eq(
  $$ select c.relname::text from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where t.tgfoid = 'private.refuse_if_suspended()'::regprocedure $$,
  $$ values ('kin_requests'), ('kin_invites'), ('kin_links'), ('ride_outs'),
            ('ride_meeting_points'), ('ride_members'), ('profiles'), ('groups'),
            ('group_members'), ('messages'), ('chat_photo_slots'), ('challenges'),
            ('challenge_members'), ('bikes'), ('bike_photos') $$,
  'Every table through which one rider reaches another, or shows them something, refuses a suspended rider'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000002601', 'ms@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-000000002602', 'mf@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000002603', 'ml@example.test', '{"full_name": "Liva"}'),
  ('00000000-0000-4000-8000-000000002604', 'mo@example.test', '{"full_name": "Oskars"}'),
  ('00000000-0000-4000-8000-000000002605', 'mm@example.test', '{"full_name": "Mairita"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set findable_by = 'everyone'
where id::text like '00000000-0000-4000-8000-00000000260%';
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000002605', 'moderator');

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

-- Before: S has a friend request waiting from F, joins L's ride, and is reported by O.
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders) values
  ('00000000-0000-4000-8000-000000002701', pg_temp.rider('2603'), 'Sigulda', now() + interval '2 days', 'everyone', 8),
  ('00000000-0000-4000-8000-000000002702', pg_temp.rider('2603'), 'Talsi', now() + interval '3 days', 'everyone', 8),
  ('00000000-0000-4000-8000-000000002703', pg_temp.rider('2601'), 'Kolka', now() + interval '4 days', 'everyone', 8);
insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select r.id, 'Ulbroka fuel',
  extensions.st_setsrid(extensions.st_makepoint(24.2853, 56.9365), 4326)::extensions.geography
from public.ride_outs r where r.id::text like '00000000-0000-4000-8000-00000000270%';

set local role authenticated;
select pg_temp.act_as('2602');
select is((select result from public.send_kin_request(pg_temp.rider('2601'))), 'requested', 'F asks S to be friends');
select pg_temp.act_as('2601');
select is(public.request_to_join('00000000-0000-4000-8000-000000002701'), 'requested', 'S asks to join L''s ride');
select pg_temp.act_as('2604');
select is(public.report_rider(pg_temp.rider('2601'), 'harassment', 'Threatened me'), 'sent', 'O reports S');

-- ---------- who may moderate ----------
select pg_temp.act_as('2604', 'aal2');
select throws_ok(
  $$ select public.moderate((select id from public.reports limit 1), 'suspend', 'x', 7) $$,
  '42501', 'moderation.forbidden', 'A rider can''t moderate'
);
select pg_temp.act_as('2605', 'aal1');
select throws_ok(
  $$ select public.moderate((select id from public.reports limit 1), 'suspend', 'x', 7) $$,
  '42501', 'moderation.forbidden', 'A moderator without the code can''t either'
);
select pg_temp.act_as('2605', 'aal2');
select set_config('t.report', (select id::text from public.reports limit 1), true);
select throws_ok(
  $$ select public.moderate(current_setting('t.report')::uuid, 'suspend', null, 7) $$,
  '22023', 'moderation.reason', 'A suspension needs a reason the rider is shown'
);
select throws_ok(
  $$ select public.moderate(current_setting('t.report')::uuid, 'suspend', 'Threats', 3) $$,
  '22023', 'moderation.days', '...and 1, 7 or 30 days, or for good'
);
select is(
  public.moderate(current_setting('t.report')::uuid, 'suspend', 'Threats to another rider', 7),
  'done', 'A moderator with the code suspends S for 7 days'
);
select is(
  public.moderate(current_setting('t.report')::uuid, 'dismiss'),
  'not_open', 'The same report can''t be handled twice'
);
select results_eq(
  $$ select status, action, handled_by from public.reports where id = current_setting('t.report')::uuid $$,
  $$ values ('actioned'::text, 'suspend 7d'::text, '00000000-0000-4000-8000-000000002605'::uuid) $$,
  'The report says what was done, and by whom'
);

-- ---------- what S can't do ----------
select pg_temp.act_as('2601');
select results_eq(
  $$ select reason, until > now() + interval '6 days' from public.my_suspension() $$,
  $$ values ('Threats to another rider'::text, true) $$,
  'S sees why, and until when'
);
select throws_ok($$ select * from public.send_kin_request(pg_temp.rider('2604')) $$,
  '42501', 'account.suspended', 'S can''t ask anyone to be friends');
select throws_ok($$ select * from public.create_kin_invite() $$,
  '42501', 'account.suspended', '...or make an invite');
select throws_ok($$ select public.answer_kin_request(pg_temp.rider('2602'), true) $$,
  '42501', 'account.suspended', '...or accept a request');
select throws_ok($$ select public.request_to_join('00000000-0000-4000-8000-000000002702') $$,
  '42501', 'account.suspended', '...or ask to join a ride');
select throws_ok(
  $$ select * from public.post_ride_out('Cēsis', now() + interval '2 days', 'Lidl Cēsis', 57.31, 25.27,
       'everyone', 'steady', 6, false, null) $$,
  '42501', 'account.suspended', '...or post one'
);
select throws_ok(
  $$ update public.profiles set display_name = 'Someone else' where id = '00000000-0000-4000-8000-000000002601' $$,
  '42501', 'account.suspended', '...or change the name others see'
);

-- ---------- what S always can ----------
select is(public.answer_kin_request(pg_temp.rider('2602'), false), 'declined', 'S can decline');
select lives_ok($$ select public.leave_ride_out('00000000-0000-4000-8000-000000002701') $$, '...leave a ride');
select lives_ok($$ select public.cancel_ride_out('00000000-0000-4000-8000-000000002703') $$, '...cancel their own');
select ok(public.block_rider(pg_temp.rider('2604')), '...block someone');
select is(public.report_ride_out('00000000-0000-4000-8000-000000002702', 'spam'), 'sent', '...report');
select is((select result from public.add_emergency_contact('Mamma', '+37126000009')), 'added',
  '...add an emergency contact');
select lives_ok($$ select public.start_riding() $$, '...ride');

-- ---------- told, logged, lifted ----------
select set_eq(
  $$ select kind from public.my_notifications() $$,
  $$ values ('account_suspended') $$,
  'S got an inbox entry about it'
);
reset role;
select pg_temp.act_as(null);
select ok(private.wants_push(pg_temp.rider('2601'), 'account_suspended'), '...which is always pushed');
select results_eq(
  $$ select table_name, action, actor_id from public.admin_audit_log
     where table_name in ('suspensions', 'reports') order by id $$,
  $$ values ('suspensions'::text, 'insert'::text, '00000000-0000-4000-8000-000000002605'::uuid),
            ('reports', 'update', '00000000-0000-4000-8000-000000002605') $$,
  'Both the suspension and the report''s change are logged, with the moderator'
);

set local role authenticated;
select pg_temp.act_as('2605', 'aal2');
select ok(public.lift_suspension(pg_temp.rider('2601')), 'A moderator lifts it early');
select pg_temp.act_as('2601');
select is_empty('select 1 from public.my_suspension()', 'S is no longer suspended');
select is((select result from public.send_kin_request(pg_temp.rider('2603'))), 'requested', '...and can ask again');
reset role;
select pg_temp.act_as(null);

-- ---------- for good, and over by itself ----------
insert into private.suspensions (rider_id, from_at, until, reason)
values (pg_temp.rider('2602'), now() - interval '2 days', now() - interval '1 day', 'Spam');
select ok(private.may_post(pg_temp.rider('2602')), 'A suspension that ran out holds nothing back');

select * from finish();
rollback;
