-- my_push_phones() (supabase/migrations/*_my_push_phones.sql): the signed-in rider's own number of
-- phones that get their notifications, for the admin area's warning. Runs in CI on every push (npm
-- run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (52xx, which no other test file uses): P has two phones, Q none.
begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated')::text end, true);
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005201', 'pp@example.test', '{"full_name": "Pēteris"}'),
  ('00000000-0000-4000-8000-000000005202', 'pq@example.test', '{"full_name": "Kristīne"}');
insert into public.push_subscriptions (rider_id, endpoint, p256dh, auth)
select '00000000-0000-4000-8000-000000005201', 'https://push.example.test/' || n, repeat('a', 87), repeat('b', 22)
from generate_series(1, 2) n;

select ok(not has_function_privilege('anon', 'public.my_push_phones()', 'execute'),
  'Visitors can''t ask');

set local role authenticated;
select pg_temp.act_as('5201');
select is(public.my_push_phones(), 2, 'A rider learns how many of their own phones get notifications');
select pg_temp.act_as('5202');
select is(public.my_push_phones(), 0, '...and one with none, none: never anyone else''s');
select pg_temp.act_as(null);
select is(public.my_push_phones(), 0, 'Without a session, none');

select * from finish();
rollback;
