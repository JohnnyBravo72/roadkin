-- 16 or older (M7 task 3, RK-239, D77; supabase/migrations/*_age_16.sql): the answer is the rider's
-- own, set once, through the function only. Runs in CI on every push. One transaction, rolled back.
begin;

create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000002501', 'aa@example.test', '{"full_name": "Alise"}'),
  ('00000000-0000-4000-8000-000000002502', 'ab@example.test', '{"full_name": "Bens"}');

select is(
  (select age_confirmed_at from public.profiles where id = '00000000-0000-4000-8000-000000002501'),
  null, 'A new rider hasn''t answered yet'
);
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'age_confirmed_at', 'update')
  and not has_column_privilege('authenticated', 'public.profiles', 'age_confirmed_at', 'insert'),
  'Riders can''t write the answer themselves'
);
select ok(
  not has_function_privilege('anon', 'public.confirm_age()', 'execute')
  and has_function_privilege('authenticated', 'public.confirm_age()', 'execute'),
  'Only a signed-in rider answers'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000002501", "role": "authenticated"}';
select throws_ok(
  $$ update public.profiles set age_confirmed_at = now() where id = '00000000-0000-4000-8000-000000002501' $$,
  '42501', null, '...not by writing the column'
);
select lives_ok('select public.confirm_age()', 'A says yes');
select isnt((select age_confirmed_at from public.my_profile()), null, '...and it is kept');
reset role;
select set_config('t.at', (select age_confirmed_at::text from public.profiles where id = '00000000-0000-4000-8000-000000002501'), true);
set local role authenticated;
select public.confirm_age();
reset role;
select is(
  (select age_confirmed_at::text from public.profiles where id = '00000000-0000-4000-8000-000000002501'),
  current_setting('t.at'), 'Saying it again changes nothing'
);
select is(
  (select age_confirmed_at from public.profiles where id = '00000000-0000-4000-8000-000000002502'),
  null, 'Another rider''s answer is their own'
);

select * from finish();
rollback;
