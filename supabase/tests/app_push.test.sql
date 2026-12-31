-- Notifications in the Android app (N6; supabase/migrations/*_app_push.sql): the app's token is kept
-- like a browser's address, for the signed-in rider only, and is what the sender gets. One
-- transaction, rolled back, so nothing is ever sent. Riders 67xx, which no other test file uses.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

create function pg_temp.rider(n text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || n)::uuid
$$;
create function pg_temp.act_as(n text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.rider(n), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.save(token text) returns void language sql as $$
  select public.save_app_push(token, repeat('B', 87), repeat('a', 22), 'lv')
$$;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.rider('6701'), 'a67@example.test', '{"full_name": "Anna"}'),
  (pg_temp.rider('6702'), 'b67@example.test', '{"full_name": "Bruno"}');

select ok(not has_function_privilege('anon', 'public.save_app_push(text, text, text, text)', 'execute'),
  'A visitor saves no phone');

set local role authenticated;
select pg_temp.act_as('6701');
select lives_ok($$ select pg_temp.save('made-up_token:AAAA-0123456789') $$, 'A rider saves their app');
select is(public.my_push_phones(), 1, '...one phone');
select lives_ok($$ select pg_temp.save('made-up_token:AAAA-0123456789') $$, 'Again at the next start');
select is(public.my_push_phones(), 1, '...still one');
select throws_ok($$ select pg_temp.save('https://example.test/somewhere-else') $$, '22023',
  'push.endpoint', 'Not an address, only a token');
select throws_ok($$ select pg_temp.save('short') $$, '22023', 'push.endpoint', '...of a token''s length');
select throws_ok($$ select pg_temp.save(repeat('a', 901)) $$, '22023', 'push.endpoint', '...nor longer');
select throws_ok($$ select pg_temp.save(null) $$, '22023', 'push.endpoint', '...and there');

select pg_temp.act_as('6702');
select pg_temp.save('made-up_token:AAAA-0123456789');
select is(public.my_push_phones(), 1, 'Signed in as someone else, the phone is theirs');
select pg_temp.act_as('6701');
select is(public.my_push_phones(), 0, '...and no longer the last rider''s');
reset role;
select is(
  (select endpoint || ' ' || language from public.push_subscriptions
   where rider_id = pg_temp.rider('6702')),
  'fcm-app:made-up_token:AAAA-0123456789 lv', 'Kept as an app''s address, with its language');

set local role authenticated;
select pg_temp.act_as('6702');
select ok(public.remove_push_subscription('fcm-app:made-up_token:AAAA-0123456789'),
  'Turned off, it is gone');
reset role;
select public.push_result('fcm-app:made-up_token:AAAA-0123456789', true);
set local role authenticated;
select pg_temp.act_as('6702');
select throws_ok($$ select pg_temp.save('made-up_token:AAAA-0123456789') $$, '22023', 'push.gone',
  'Once Google called the app gone, its old token is refused');
reset role;

select * from finish();
rollback;
