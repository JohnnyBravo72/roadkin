-- Push (M6 task 3, RK-206, RK-122; supabase/migrations/*_push.sql): whose phone gets what, that a
-- request leaves only with the entry's id, and that riders can't read subscriptions or make the
-- sender write anywhere but to a push service. Runs in CI on every push (npm run test:db locally,
-- which needs Docker). One transaction, rolled back, so nothing is ever sent.
--
-- Riders (1cxx, which no other test file uses): G Gita gets the notifications; H Harijs asks.
begin;

create extension if not exists pgtap with schema extensions;

select plan(42);

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.push_subscriptions'::regclass, 'public.notification_prefs'::regclass)),
  'Row Level Security is on'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'public.push_subscriptions', p)
  ),
  'No rider reaches the subscriptions, not even their own'
);
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array[
      'public.push_job(uuid)'::regprocedure,
      'public.push_result(text, boolean)'::regprocedure,
      'private.notifications_push()'::regprocedure,
      'private.wants_push(uuid, text)'::regprocedure
    ]) f
    where has_function_privilege(r, f, 'execute')
  ),
  'Only the sender may ask what to send and where'
);
select ok(
  has_function_privilege('service_role', 'public.push_job(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.push_result(text, boolean)', 'execute'),
  'The sender may'
);

-- ---------- only push services ----------
select ok(private.is_push_service(e), 'A push service: ' || e)
from unnest(array[
  'https://fcm.googleapis.com/fcm/send/abc',
  'https://updates.push.services.mozilla.com/wpush/v2/abc',
  'https://web.push.apple.com/abc',
  'https://wns2-par02p.notify.windows.com/w/?token=abc'
]) e;
select ok(not private.is_push_service(e), 'Not one: ' || coalesce(e, 'null'))
from unnest(array[
  'http://fcm.googleapis.com/fcm/send/abc',
  'https://fcm.googleapis.com.example.test/abc',
  'https://example.test/?https://fcm.googleapis.com/abc',
  'https://evilpush.apple.com.example.test/abc',
  'https://user@example.test/push.apple.com/abc',
  null
]) e;

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000001c01', 'pg@example.test', '{"full_name": "Gita"}'),
  ('00000000-0000-4000-8000-000000001c02', 'ph@example.test', '{"full_name": "Harijs"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set findable_by = 'everyone'
where id::text like '00000000-0000-4000-8000-000000001c0%';

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-000000001' || suffix,
                             'role', 'authenticated')::text end, true);
$$;
create function pg_temp.subscribe(name text, language text default 'en') returns void language sql as $$
  select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/' || name,
    repeat('A', 87), repeat('B', 22), language);
$$;

select pg_temp.act_as('c01');
select lives_ok($$ select pg_temp.subscribe('g-phone', 'lv') $$, 'G turns notifications on');
select lives_ok($$ select pg_temp.subscribe('g-phone', 'ru') $$, '...again in another language');
select results_eq(
  $$ select rider_id, language from public.push_subscriptions $$,
  $$ values ('00000000-0000-4000-8000-000000001c01'::uuid, 'ru'::text) $$,
  'It is still one phone, now in Russian'
);
select throws_ok(
  $$ select public.save_push_subscription('https://example.test/x', repeat('A', 87), repeat('B', 22)) $$,
  '22023', 'push.endpoint', 'An address that is no push service is refused'
);

-- ---------- one request, with the id only ----------
select pg_temp.act_as('c02');
select is(
  (select result from public.send_kin_request('00000000-0000-4000-8000-000000001c01')),
  'requested', 'H asks G to be friends'
);
select is_empty('select 1 from net.http_request_queue',
  'Without the two secrets nothing is sent, and the request still went through');
select is((select count(*)::int from public.notifications), 1, '...and the inbox has it');

select pg_temp.act_as(null);
select vault.create_secret('https://functions.example.test/notify', 'notify_url');
select vault.create_secret('test-only', 'notify_secret');
select private.notify('00000000-0000-4000-8000-000000001c01', 'friend_request',
  '00000000-0000-4000-8000-000000001c02');
select results_eq(
  $$ select url, convert_from(body, 'utf8')::jsonb, headers ->> 'x-notify-secret'
     from net.http_request_queue $$,
  $$ select 'https://functions.example.test/notify'::text,
            jsonb_build_object('notification', n.id), 'test-only'::text
     from public.notifications n $$,
  'With them one request leaves, with the entry''s id and nothing else'
);

-- ---------- what the sender gets ----------
select results_eq(
  $$ select endpoint, language, kind, display_name
     from public.push_job((select id from public.notifications)) $$,
  $$ values ('https://fcm.googleapis.com/fcm/send/g-phone'::text, 'ru'::text,
             'friend_request'::text, 'Harijs'::text) $$,
  'The sender gets G''s phone, its language and what to say'
);

-- ---------- turned off ----------
set local role authenticated;
select pg_temp.act_as('c01');
select lives_ok(
  $$ insert into public.notification_prefs (rider_id, friends)
     values ('00000000-0000-4000-8000-000000001c01', false) $$,
  'G turns friend notifications off'
);
select throws_ok(
  $$ insert into public.notification_prefs (rider_id, friends)
     values ('00000000-0000-4000-8000-000000001c02', false) $$,
  '42501', null, '...but not H''s'
);
select pg_temp.act_as('c02');
select is_empty('select 1 from public.notification_prefs', 'H can''t see what G chose');
reset role;
select pg_temp.act_as(null);
select is_empty($$ select 1 from public.push_job((select id from public.notifications)) $$,
  'Then that kind isn''t pushed any more');
select ok(private.wants_push('00000000-0000-4000-8000-000000001c01', 'ride_removed'),
  'Ride-out changes still are');
update public.notification_prefs set friends = true;

-- ---------- withdrawn, gone, signed out ----------
select pg_temp.act_as('c02');
select public.withdraw_kin_request('00000000-0000-4000-8000-000000001c01');
select is_empty($$ select 1 from public.push_job((select id from public.notifications)) $$,
  'A request withdrawn meanwhile isn''t pushed');

select ok(not public.remove_push_subscription('https://fcm.googleapis.com/fcm/send/g-phone'),
  'H can''t turn off G''s phone');
select pg_temp.subscribe('g-phone');
select is(
  (select rider_id from public.push_subscriptions),
  '00000000-0000-4000-8000-000000001c02'::uuid,
  'When H signs in on that phone, it is H''s, and G''s notifications stop there'
);
select public.push_result('https://fcm.googleapis.com/fcm/send/g-phone', true);
select is_empty('select 1 from public.push_subscriptions', 'A browser that is gone is forgotten');
select throws_ok($$ select pg_temp.subscribe('g-phone') $$, '22023', 'push.gone',
  'The address it called gone is refused, so the app gets a new one');
select is_empty('select 1 from public.push_subscriptions', '...and isn''t kept');
select lives_ok($$ select pg_temp.subscribe('g-phone-new') $$, 'The new one is saved');
select lives_ok($$ select pg_temp.subscribe('g-phone-new') $$, '...again at the next start');
select is(
  (select array_agg(fingerprint) from private.gone_push_addresses),
  array[encode(sha256('https://fcm.googleapis.com/fcm/send/g-phone'), 'hex')],
  'Only a fingerprint of the gone one is kept'
);
update private.gone_push_addresses set gone_on = current_date - 366;
select public.push_result('https://fcm.googleapis.com/fcm/send/g-phone-new', true);
select is((select count(*)::int from private.gone_push_addresses), 1, '...for a year');
select ok(
  not has_table_privilege('authenticated', 'private.gone_push_addresses', 'select')
  and not has_table_privilege('anon', 'private.gone_push_addresses', 'select'),
  '...which no rider can read'
);

select pg_temp.subscribe('h-' || n) from generate_series(1, 11) n;
select is((select count(*)::int from public.push_subscriptions), 10, 'At most ten phones a rider');

select ok(public.remove_push_subscription(), 'Sign out on all devices forgets every phone');
select is_empty(
  $$ select 1 from public.push_subscriptions
     where rider_id = '00000000-0000-4000-8000-000000001c02' $$,
  '...so a lost phone gets nothing more'
);

select * from finish();
rollback;
