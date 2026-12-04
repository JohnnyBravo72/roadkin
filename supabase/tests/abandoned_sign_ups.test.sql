-- Nightly cleanup of abandoned sign-ups (M1 task 7, RK-154): which accounts the pg_cron job
-- deletes, and above all which it never touches. Runs in CI on every push (npm run test:db
-- locally, which needs Docker). Everything happens in one transaction that is rolled back, so
-- now() is the same moment throughout.
--
-- Accounts (id suffix: what it is):
--   a1  email sign-up, never confirmed, never signed in, 7 days and a minute ago   -> deleted
--   a2  the same, 30 days ago, and its code email was never recorded as sent       -> deleted
--   b1  the same, 7 days less a minute ago                                         -> stays
--   c1  first sign-up 20 days ago, signed up again 2 days ago (RK-154)             -> stays
--   d1  confirmed, never signed in, 60 days ago                                    -> stays
--   d2  confirmed and signed in (an ordinary rider)                                -> stays
--   e1  never confirmed, but has signed in                                         -> stays
--   g1  Google, confirmed and signed in (an ordinary Google rider)                 -> stays
--   g2  Google only, no confirmation or sign-in recorded, 60 days ago              -> stays
--   g3  email and Google, no confirmation or sign-in recorded, 60 days ago         -> stays
--   p1  phone confirmed                                                            -> stays
--   i1  invited, never accepted                                                    -> stays
--   o1  company login (SSO)                                                        -> stays
--   n1  anonymous                                                                  -> stays
--   x1  no identity at all                                                         -> stays
--   f1  owns a Storage file                                                        -> stays
begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

insert into auth.users
  (id, email, created_at, confirmation_sent_at, email_confirmed_at, last_sign_in_at,
   phone, phone_confirmed_at, invited_at, is_sso_user, is_anonymous)
values
  ('00000000-0000-4000-8000-0000000000a1', 'a1@example.test',
   now() - interval '7 days 1 minute', now() - interval '7 days 1 minute', null, null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000a2', 'a2@example.test',
   now() - interval '30 days', null, null, null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000b1', 'b1@example.test',
   now() - interval '6 days 23 hours 59 minutes', now() - interval '6 days 23 hours 59 minutes',
   null, null, null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000c1', 'c1@example.test',
   now() - interval '20 days', now() - interval '2 days', null, null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000d1', 'd1@example.test',
   now() - interval '60 days', now() - interval '60 days', now() - interval '60 days', null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000d2', 'd2@example.test',
   now() - interval '60 days', now() - interval '60 days', now() - interval '60 days',
   now() - interval '59 days', null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000e1', 'e1@example.test',
   now() - interval '60 days', now() - interval '60 days', null, now() - interval '59 days',
   null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000f1', 'f1@example.test',
   now() - interval '60 days', now() - interval '60 days', null, null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-000000000091', 'g1@example.test',
   now() - interval '60 days', null, now() - interval '60 days', now() - interval '60 days',
   null, null, null, false, false),
  ('00000000-0000-4000-8000-000000000092', 'g2@example.test',
   now() - interval '60 days', null, null, null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-000000000093', 'g3@example.test',
   now() - interval '60 days', now() - interval '60 days', null, null,
   null, null, null, false, false),
  ('00000000-0000-4000-8000-0000000000b2', 'p1@example.test',
   now() - interval '60 days', now() - interval '60 days', null, null,
   '37120000000', now() - interval '60 days', null, false, false),
  ('00000000-0000-4000-8000-0000000000c2', 'i1@example.test',
   now() - interval '60 days', null, null, null,
   null, null, now() - interval '60 days', false, false),
  ('00000000-0000-4000-8000-0000000000d3', 'o1@example.test',
   now() - interval '60 days', now() - interval '60 days', null, null,
   null, null, null, true, false),
  ('00000000-0000-4000-8000-0000000000e2', 'n1@example.test',
   now() - interval '60 days', now() - interval '60 days', null, null,
   null, null, null, false, true),
  ('00000000-0000-4000-8000-0000000000e3', 'x1@example.test',
   now() - interval '60 days', now() - interval '60 days', null, null,
   null, null, null, false, false);

-- Sign-in identities, as Supabase Auth records them (email: provider_id is the user id).
insert into auth.identities (provider_id, user_id, identity_data, provider)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email'
from auth.users u
where u.id in (
  '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2',
  '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1',
  '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d2',
  '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000f1',
  '00000000-0000-4000-8000-000000000093', '00000000-0000-4000-8000-0000000000b2',
  '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000d3',
  '00000000-0000-4000-8000-0000000000e2'
);

insert into auth.identities (provider_id, user_id, identity_data, provider) values
  ('google-sub-g1', '00000000-0000-4000-8000-000000000091',
   '{"sub": "google-sub-g1", "email": "g1@example.test"}', 'google'),
  ('google-sub-g2', '00000000-0000-4000-8000-000000000092',
   '{"sub": "google-sub-g2", "email": "g2@example.test"}', 'google'),
  ('google-sub-g3', '00000000-0000-4000-8000-000000000093',
   '{"sub": "google-sub-g3", "email": "g3@example.test"}', 'google');

-- f1's file, written as the database owner the way the Storage API records it.
insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', '00000000-0000-4000-8000-0000000000f1/avatar-1764000000000.webp',
   '00000000-0000-4000-8000-0000000000f1');

-- ---------- pg_cron and the jobs ----------
select has_extension('pg_cron', 'pg_cron is switched on');

select results_eq(
  $$ select schedule, command, active from cron.job
     where jobname = 'delete-abandoned-sign-ups' $$,
  $$ values ('17 3 * * *'::text, 'select private.delete_abandoned_sign_ups()'::text, true) $$,
  'One job, every night at 03:17 UTC, runs the cleanup'
);
select results_eq(
  $$ select schedule, active from cron.job where jobname = 'trim-cron-history' $$,
  $$ values ('47 3 * * *'::text, true) $$,
  'One job, every night at 03:47 UTC, trims pg_cron''s run history'
);

-- ---------- the function ----------
select has_function(
  'private', 'delete_abandoned_sign_ups', '{}'::name[],
  'The cleanup lives in the private schema, which the Data API doesn''t expose'
);
select is(
  (select prosecdef from pg_proc
   where oid = 'private.delete_abandoned_sign_ups()'::regprocedure),
  false,
  'It runs with the caller''s rights (the cron job runs as its owner)'
);
select ok(
  (select bool_or(setting like 'search_path=%')
   from pg_proc, unnest(proconfig) as setting
   where oid = 'private.delete_abandoned_sign_ups()'::regprocedure),
  'It sets its own search_path'
);

-- ---------- nobody else may run it ----------
set local role anon;
select throws_ok(
  $$ select private.delete_abandoned_sign_ups() $$, '42501', null,
  'Visitors cannot run the cleanup'
);
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000d2", "role": "authenticated"}';
select throws_ok(
  $$ select private.delete_abandoned_sign_ups() $$, '42501', null,
  'Signed-in riders cannot run it'
);
reset role;

set local role service_role;
select throws_ok(
  $$ select private.delete_abandoned_sign_ups() $$, '42501', null,
  'Nor can the service role (Edge Functions)'
);
reset role;

-- ---------- the nightly run ----------
select lives_ok(
  (select command from cron.job where jobname = 'delete-abandoned-sign-ups'),
  'The scheduled command runs'
);

select is_empty(
  $$ select id from auth.users
     where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2') $$,
  'Email sign-ups never confirmed and never signed in are deleted 7 days after sign-up'
);
select is_empty(
  $$ select id from public.profiles
     where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2') $$,
  '...their profile goes with them'
);
select is_empty(
  $$ select id from auth.identities
     where user_id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2') $$,
  '...and so does their sign-in identity'
);

-- ---------- never touched ----------
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000d1')
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000d2'),
  'Confirmed accounts are never deleted, however old, signed in or not'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000091'),
  'A Google account is never deleted'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000092'),
  '...not even one with no confirmation or sign-in recorded'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000093'),
  '...nor an unconfirmed email sign-up that also has Google'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000e1'),
  'Anyone who has ever signed in stays, confirmed or not'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000b1'),
  'A sign-up younger than 7 days stays'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000c1'),
  'The 7 days count from the latest sign-up: signing up again restarts them'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000b2'),
  'A phone-confirmed account stays'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000c2')
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000d3')
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000e2')
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000e3'),
  'Invited, company-login (SSO), anonymous and identity-less accounts stay'
);
select ok(
  exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000f1')
  and exists (select 1 from storage.objects
              where name = '00000000-0000-4000-8000-0000000000f1/avatar-1764000000000.webp'),
  'An account that owns a Storage file stays, and so does the file'
);
select is(
  (select count(*)::int from public.profiles p
   join auth.users u on u.id = p.id
   where u.email like '%@example.test'),
  14,
  'Every account that stays keeps its profile'
);

select is(
  private.delete_abandoned_sign_ups(),
  0,
  'Running it again deletes nothing more'
);

-- ---------- pg_cron's run history: 30 days ----------
-- runid given here, so no sequence is needed; negative ids can't clash with real runs.
insert into cron.job_run_details (jobid, runid, command, status, start_time, end_time) values
  (0, -1, 'old', 'succeeded', now() - interval '31 days', now() - interval '31 days'),
  (0, -2, 'recent', 'succeeded', now() - interval '5 days', now() - interval '5 days'),
  (0, -3, 'old, never finished', 'failed', now() - interval '40 days', null),
  (0, -4, 'not started', 'starting', null, null);

select lives_ok(
  (select command from cron.job where jobname = 'trim-cron-history'),
  'The history trim runs'
);
select results_eq(
  $$ select runid from cron.job_run_details where runid < 0 order by runid desc $$,
  $$ values (-2::bigint), (-4::bigint) $$,
  'It removes runs older than 30 days and keeps the rest'
);

select * from finish();
rollback;
