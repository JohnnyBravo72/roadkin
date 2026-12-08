-- Ask once (RK-164, D13): find_me_asked_at, answer_find_me() and the trigger that counts a
-- change in Settings › Who can find me as the answer.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back.
--
-- Riders: A says yes, B says no (or closes the card), C changes Who can find me in Settings,
-- D is deleted.
begin;

create extension if not exists pgtap with schema extensions;

select plan(20);

-- ---------- structure ----------
select has_column('public', 'profiles', 'find_me_asked_at', 'profiles has find_me_asked_at');
select col_is_null('public', 'profiles', 'find_me_asked_at', '...which is empty until answered');
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'find_me_asked_at', 'select')
  and not has_column_privilege('authenticated', 'public.profiles', 'find_me_asked_at', 'update'),
  'Riders can neither read nor write it directly (the owner reads it through my_profile())'
);
select ok(
  (select prosecdef and array_to_string(proconfig, ',') like '%search_path=""%'
   from pg_proc where oid = 'public.answer_find_me(boolean)'::regprocedure),
  'answer_find_me() is SECURITY DEFINER with an empty search_path'
);
select ok(
  not exists (select 1 from pg_proc where proname = 'accept_kin_invite'),
  'accept_kin_invite is gone (contract step, M3.4)'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000004a1', 'a@example.test', '{"full_name": "Rider A"}'),
  ('00000000-0000-4000-8000-0000000004b1', 'b@example.test', '{"full_name": "Rider B"}'),
  ('00000000-0000-4000-8000-0000000004c1', 'c@example.test', '{"full_name": "Rider C"}'),
  ('00000000-0000-4000-8000-0000000004d1', 'd@example.test', '{"full_name": "Rider D"}');

select is(
  (select count(*)::int from public.profiles
   where id::text like '00000000-0000-4000-8000-0000000004%'
     and find_me_asked_at is null and findable_by = 'link'),
  4,
  'A new rider hasn''t been asked and can be found only by their full @handle, link or QR'
);

-- ---------- not signed in ----------
set local role anon;

select throws_ok('select public.answer_find_me(true)', '42501', null,
  'Visitors who are not signed in cannot answer');

reset role;

-- ---------- A: yes ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000004a1", "role": "authenticated"}';

select is(public.answer_find_me(true), 'everyone', 'A says yes: findable by everyone');
select results_eq(
  'select findable_by, find_me_asked_at is not null from public.my_profile()',
  $$ values ('everyone'::text, true) $$,
  '...and A''s profile says the question is answered'
);
select throws_ok(
  $$ update public.profiles set find_me_asked_at = null
     where id = '00000000-0000-4000-8000-0000000004a1' $$,
  '42501', null,
  'A can''t clear the answer to be asked again'
);
select throws_ok('select public.answer_find_me(null)', '22023', 'profile.find_me',
  'An answer must be yes or no');

-- ---------- B: no, or the card closed ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000004b1", "role": "authenticated"}';

select is(public.answer_find_me(false), 'link', 'B says no: still only by @handle, link or QR');
select results_eq(
  'select findable_by, find_me_asked_at is not null from public.my_profile()',
  $$ values ('link'::text, true) $$,
  '...and B is not asked again'
);

reset role;

select is(
  (select findable_by from public.profiles where id = '00000000-0000-4000-8000-0000000004a1'),
  'everyone',
  'B''s answer changed nothing of A''s'
);

-- B chooses Nobody in Settings later; saying no again (another device that still showed the
-- card) keeps Nobody: no is never wider than what the rider has.
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000004b1", "role": "authenticated"}';
update public.profiles set findable_by = 'nobody' where id = '00000000-0000-4000-8000-0000000004b1';
select is(public.answer_find_me(false), 'nobody', 'Saying no keeps Nobody');

-- ---------- C: a change in Settings counts as the answer ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000004c1", "role": "authenticated"}';

update public.profiles set display_name = 'Rider C2' where id = '00000000-0000-4000-8000-0000000004c1';
select is(
  (select find_me_asked_at is null from public.my_profile()),
  true,
  'Other profile changes don''t answer the question'
);
update public.profiles set findable_by = 'link' where id = '00000000-0000-4000-8000-0000000004c1';
select is(
  (select find_me_asked_at is null from public.my_profile()),
  true,
  '...nor does saving Who can find me unchanged'
);
update public.profiles set findable_by = 'nobody' where id = '00000000-0000-4000-8000-0000000004c1';
select results_eq(
  'select findable_by, find_me_asked_at is not null from public.my_profile()',
  $$ values ('nobody'::text, true) $$,
  'Changing Who can find me in Settings counts as the answer'
);

reset role;

-- ---------- deleted accounts ----------
delete from auth.users where id = '00000000-0000-4000-8000-0000000004d1';

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000004d1", "role": "authenticated"}';

select throws_ok('select public.answer_find_me(true)', '42501', null,
  'A deleted account''s last token cannot answer');

reset role;

select is(
  (select count(*)::int from public.profiles where id = '00000000-0000-4000-8000-0000000004d1'),
  0,
  '...and has no profile left to change'
);

select * from finish();
rollback;
