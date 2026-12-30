-- The inbox behind Home's bell (M6 task 3, RK-212, D76; supabase/migrations/*_notifications.sql):
-- who is told about what, what is never told, that a removal and a block look the same, and that
-- nobody reads or writes another rider's inbox. Runs in CI on every push (npm run test:db locally,
-- which needs Docker). One transaction, rolled back.
--
-- Riders (1axx, which no other test file uses; private profiles, findable by link): L Lauma leads;
-- A Aija asks and is accepted, then removed; B Bruno is accepted, then blocked by L; C Cilda's
-- request is declined; D Dainis stays; E Evita has nothing to do with any of it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.notifications'::regclass),
  'Row Level Security is on'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'public.notifications', p)
  ),
  'Nobody reaches the table itself, only the functions'
);
select is_empty(
  $$ select tablename from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications' $$,
  'The inbox is not in Realtime''s publication'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'private.inbox_signal(uuid)'::regprocedure,
      'private.notify(uuid, text, uuid, uuid, text)'::regprocedure,
      'private.kin_requests_notify()'::regprocedure,
      'private.kin_links_notify()'::regprocedure,
      'private.ride_members_notify()'::regprocedure,
      'private.ride_outs_notify()'::regprocedure,
      'private.ride_outs_deleted_notify()'::regprocedure,
      'private.notification_stands(public.notifications)'::regprocedure,
      'private.delete_old_notifications()'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  'No rider or visitor can write to an inbox'
);
select ok(
  not exists (
    select 1 from unnest(array[
      'public.my_notifications()'::regprocedure,
      'public.my_unread_notifications()'::regprocedure,
      'public.mark_notifications_read(uuid)'::regprocedure
    ]) f
    where has_function_privilege('anon', f, 'execute')
       or not has_function_privilege('authenticated', f, 'execute')
  ),
  'Reading the inbox is for signed-in riders'
);
select ok(
  (
    select bool_and(array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'private.notify(uuid, text, uuid, uuid, text)'::regprocedure,
      'private.notification_stands(public.notifications)'::regprocedure,
      'private.delete_old_notifications()'::regprocedure,
      'public.my_notifications()'::regprocedure,
      'public.my_unread_notifications()'::regprocedure,
      'public.mark_notifications_read(uuid)'::regprocedure
    )
  ),
  'Every function sets an empty search_path'
);
select ok(
  pg_get_functiondef('private.inbox_signal(uuid)'::regprocedure)
    ~ 'realtime\.send\(''\{\}''::jsonb, ''inbox'', private\.rider_topic\(inbox_signal\.rider\), true\)',
  'The live signal is private and empty'
);
select results_eq(
  $$ select schedule, command, active from cron.job where jobname = 'delete-old-notifications' $$,
  $$ values ('47 3 * * *'::text, 'select private.delete_old_notifications()'::text, true) $$,
  'One job, every night, clears old entries'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000001a01', 'nl@example.test', '{"full_name": "Lauma"}'),
  ('00000000-0000-4000-8000-000000001a02', 'na@example.test', '{"full_name": "Aija"}'),
  ('00000000-0000-4000-8000-000000001a03', 'nb@example.test', '{"full_name": "Bruno"}'),
  ('00000000-0000-4000-8000-000000001a04', 'nc@example.test', '{"full_name": "Cilda"}'),
  ('00000000-0000-4000-8000-000000001a05', 'nd@example.test', '{"full_name": "Dainis"}'),
  ('00000000-0000-4000-8000-000000001a06', 'ne@example.test', '{"full_name": "Evita"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set findable_by = 'everyone'
where id::text like '00000000-0000-4000-8000-000000001a0%';

-- Who does the next thing.
create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-000000001' || suffix,
                             'role', 'authenticated')::text end, true);
$$;
-- A rider's inbox as the app gets it, oldest first: kind, who, ride.
create function pg_temp.inbox_of(suffix text)
returns table (kind text, who text, destination text) language plpgsql as $$
begin
  perform pg_temp.act_as(suffix);
  return query
    select n.kind, n.display_name, n.destination_name
    from public.my_notifications() n;
end;
$$;

-- ---------- friends ----------
select pg_temp.act_as('a02');
select is(
  (select result from public.send_kin_request('00000000-0000-4000-8000-000000001a01')),
  'requested', 'A asks L to be friends'
);
select set_eq($$ select * from pg_temp.inbox_of('a01') $$,
  $$ values ('friend_request', 'Aija', null::text) $$, 'L is told who asks');
select is_empty($$ select * from pg_temp.inbox_of('a02') $$, 'A is not told what A did');
select is_empty($$ select * from pg_temp.inbox_of('a06') $$, 'Nor is anyone else');

select pg_temp.act_as('a02');
select ok(public.withdraw_kin_request('00000000-0000-4000-8000-000000001a01'), 'A withdraws it');
select is_empty($$ select * from pg_temp.inbox_of('a01') $$, 'A withdrawn request leaves the inbox');
select is(public.my_unread_notifications(), 0, '...and the bell');

select pg_temp.act_as('a05');
select is(
  (select result from public.send_kin_request('00000000-0000-4000-8000-000000001a01')),
  'requested', 'D asks L'
);
select pg_temp.act_as('a01');
select is(
  public.answer_kin_request('00000000-0000-4000-8000-000000001a05', true), 'kin', 'L accepts'
);
select set_eq($$ select * from pg_temp.inbox_of('a05') $$,
  $$ values ('friend_accepted', 'Lauma', null::text) $$, 'D is told that L accepted');
select is_empty($$ select * from pg_temp.inbox_of('a01') $$, 'An answered request leaves L''s inbox');

select pg_temp.act_as('a04');
select is(
  (select result from public.send_kin_request('00000000-0000-4000-8000-000000001a01')),
  'requested', 'C asks L'
);
select pg_temp.act_as('a01');
select is(
  public.answer_kin_request('00000000-0000-4000-8000-000000001a04', false), 'declined', 'L declines'
);
select is_empty($$ select * from pg_temp.inbox_of('a04') $$, 'C is never told about a decline');

-- ---------- ride-outs ----------
select pg_temp.act_as(null);
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders) values
  ('00000000-0000-4000-8000-000000001b01', '00000000-0000-4000-8000-000000001a01',
   'Sigulda', now() + interval '2 days', 'everyone', 8),
  ('00000000-0000-4000-8000-000000001b02', '00000000-0000-4000-8000-000000001a01',
   'Talsi', now() - interval '13 hours', 'everyone', 8),
  ('00000000-0000-4000-8000-000000001b03', '00000000-0000-4000-8000-000000001a06',
   'Kolka', now() + interval '3 days', 'everyone', 8);
insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select r.id, 'Ulbroka fuel',
  extensions.st_setsrid(extensions.st_makepoint(24.2853, 56.9365), 4326)::extensions.geography
from public.ride_outs r where r.id::text like '00000000-0000-4000-8000-000000001b0%';

select pg_temp.act_as('a02');
select is(public.request_to_join('00000000-0000-4000-8000-000000001b01'), 'requested', 'A asks to join');
select pg_temp.act_as('a03');
select is(public.request_to_join('00000000-0000-4000-8000-000000001b01'), 'requested', 'B asks to join');
select pg_temp.act_as('a04');
select is(public.request_to_join('00000000-0000-4000-8000-000000001b01'), 'requested', 'C asks to join');
select set_eq($$ select * from pg_temp.inbox_of('a01') $$,
  $$ values ('ride_request', 'Aija', 'Sigulda'), ('ride_request', 'Bruno', 'Sigulda'),
            ('ride_request', 'Cilda', 'Sigulda') $$,
  'The leader is told who asks to join');
select is(public.my_unread_notifications(), 3, 'The bell counts them');

select pg_temp.act_as('a01');
select public.answer_request('00000000-0000-4000-8000-000000001b01',
  ('00000000-0000-4000-8000-000000001' || s)::uuid, s <> 'a04')
from unnest(array['a02', 'a03', 'a04']) s;
select set_eq($$ select * from pg_temp.inbox_of('a02') $$,
  $$ values ('ride_accepted', null::text, 'Sigulda') $$, 'A is told they are in');
select is_empty($$ select * from pg_temp.inbox_of('a04') $$,
  'C is not told that the leader declined them');

-- A new time: only those who joined, and only the latest change.
select pg_temp.act_as('a01');
update public.ride_outs set plan_changed_at = now() - interval '1 minute'
where id = '00000000-0000-4000-8000-000000001b01';
update public.ride_outs set plan_changed_at = now()
where id = '00000000-0000-4000-8000-000000001b01';
select set_eq($$ select kind from pg_temp.inbox_of('a02') $$,
  $$ values ('ride_accepted'), ('ride_plan_changed') $$, 'A is told once that the plan changed');
select is((select count(*)::int from pg_temp.inbox_of('a02')), 2, '...not once for every change');
select is_empty($$ select * from pg_temp.inbox_of('a04') $$, 'C hears nothing of it');

-- ---------- a removal and a block look the same ----------
select pg_temp.act_as('a01');
select ok(
  public.remove_rider('00000000-0000-4000-8000-000000001b01', '00000000-0000-4000-8000-000000001a02'),
  'L takes A off the ride'
);
select ok(public.block_rider('00000000-0000-4000-8000-000000001a03'), 'L blocks B');
select set_eq($$ select * from pg_temp.inbox_of('a02') where kind = 'ride_removed' $$,
  $$ values ('ride_removed', null::text, 'Sigulda') $$, 'A is told they are off the ride, not by whom');
select pg_temp.act_as('a02');
create temporary table removed as
  select kind, rider_id, display_name, avatar_path, ride_out_id, destination_name
  from public.my_notifications();
select pg_temp.act_as('a03');
create temporary table blocked as
  select kind, rider_id, display_name, avatar_path, ride_out_id, destination_name
  from public.my_notifications();
select set_eq('select * from pg_temp.blocked', 'select * from pg_temp.removed',
  'B, who was blocked, gets exactly the same inbox as A, who was removed');
select is_empty($$ select 1 from pg_temp.removed where ride_out_id is not null $$,
  '...and no entry opens the ride any more');

-- ---------- cancelled, over, deleted ----------
select pg_temp.act_as('a05');
select is(public.request_to_join('00000000-0000-4000-8000-000000001b01'), 'requested', 'D asks to join');
select pg_temp.act_as('a01');
select public.cancel_ride_out('00000000-0000-4000-8000-000000001b01');
select set_eq($$ select kind, destination from pg_temp.inbox_of('a05') where kind like 'ride%' $$,
  $$ values ('ride_cancelled', 'Sigulda') $$, 'D, who only asked, is told it is cancelled');
select is_empty($$ select * from pg_temp.inbox_of('a01') $$,
  'A request on a cancelled ride leaves the leader''s inbox');

select pg_temp.act_as(null);
insert into public.ride_members (ride_out_id, user_id, status, decided_at) values
  ('00000000-0000-4000-8000-000000001b02', '00000000-0000-4000-8000-000000001a05', 'joined', now()),
  ('00000000-0000-4000-8000-000000001b03', '00000000-0000-4000-8000-000000001a05', 'joined', now());
delete from public.ride_outs where id = '00000000-0000-4000-8000-000000001b02';
select is_empty($$ select 1 from pg_temp.inbox_of('a05') where destination = 'Talsi' $$,
  'A ride that is over goes without a word, as in the nightly cleanup');
-- As the delete-account function does it: with no rider signed in.
select pg_temp.act_as(null);
delete from auth.users where id = '00000000-0000-4000-8000-000000001a06';
select set_eq($$ select kind from pg_temp.inbox_of('a05') where destination = 'Kolka' $$,
  $$ values ('ride_cancelled') $$, 'A leader who deletes their account cancels the ride');

-- ---------- reading ----------
select pg_temp.act_as('a02');
select is(
  public.mark_notifications_read((
    select n.id from public.notifications n
    where n.rider_id = '00000000-0000-4000-8000-000000001a05' limit 1
  )),
  0, 'A can''t mark D''s entry as read'
);
select cmp_ok(public.mark_notifications_read(), '>', 0, 'A marks all of their own as read');
select is(public.my_unread_notifications(), 0, 'The bell is empty then');
select cmp_ok(
  (select count(*)::int from public.notifications
   where rider_id = '00000000-0000-4000-8000-000000001a05' and read_at is null),
  '>', 0, '...and D''s entries are still unread'
);

-- ---------- nightly cleanup ----------
select pg_temp.act_as(null);
update public.notifications set created_at = now() - interval '30 days'
where rider_id = '00000000-0000-4000-8000-000000001a02';
select private.delete_old_notifications();
select is_empty(
  $$ select 1 from public.notifications where rider_id = '00000000-0000-4000-8000-000000001a02' $$,
  'Entries go after 30 days'
);

select * from finish();
rollback;
