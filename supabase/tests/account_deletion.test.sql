-- Account deletion (RK-027): what the delete-account Edge Function relies on in the database.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back.
--
-- Riders: D (deletes their account) and E (stays). Files are rows in storage.objects, written
-- here as the database owner, the way the Storage API records them.
begin;

create extension if not exists pgtap with schema extensions;

select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000d1', 'd@example.test'),
  ('00000000-0000-4000-8000-0000000000e1', 'e@example.test');

-- The Storage API deletes a file with SQL like this; Supabase blocks other direct deletes from
-- storage tables unless this is set.
set local storage.allow_delete_query to 'true';

-- ---------- nothing can block a deletion or outlive it ----------
select is_empty(
  $$ select c.conrelid::regclass::text || ' (' || c.conname || ')'
     from pg_constraint c
     where c.contype = 'f'
       and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
       and c.connamespace in ('public'::regnamespace, 'private'::regnamespace)
       and c.confdeltype not in ('c', 'n') $$,
  'Every reference to a rider (auth.users or profiles) is on delete cascade or set null'
);

-- ---------- the rider's files, in every bucket ----------
-- A second bucket, as later features will add (ride photos, GPX files).
insert into storage.buckets (id, name, public) values ('deletion-test', 'deletion-test', false);

insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', '00000000-0000-4000-8000-0000000000d1/avatar-1764000000000.webp',
   '00000000-0000-4000-8000-0000000000d1'),
  -- In D's folder, whoever stored it.
  ('deletion-test', '00000000-0000-4000-8000-0000000000d1/route.gpx', null),
  -- Stored by D, outside their folder.
  ('deletion-test', 'shared/ride-photo.jpg', '00000000-0000-4000-8000-0000000000d1'),
  ('avatars', '00000000-0000-4000-8000-0000000000e1/avatar-1764000000000.webp',
   '00000000-0000-4000-8000-0000000000e1'),
  ('deletion-test', 'shared/other-photo.jpg', '00000000-0000-4000-8000-0000000000e1');

select has_function(
  'public', 'rider_storage_objects', array['uuid'],
  'The Edge Function can list a rider''s files'
);
select is(
  (select prosecdef from pg_proc
   where oid = 'public.rider_storage_objects(uuid)'::regprocedure),
  true,
  'It runs with the owner''s rights: it also asks whether this is the last admin (who_may_change.test.sql)'
);
select ok(
  (select bool_or(setting like 'search_path=%')
   from pg_proc, unnest(proconfig) as setting
   where oid = 'public.rider_storage_objects(uuid)'::regprocedure),
  'It sets its own search_path'
);

set local role service_role;

select results_eq(
  $$ select bucket_id, name
     from public.rider_storage_objects('00000000-0000-4000-8000-0000000000d1') $$,
  $$ values
       ('avatars'::text, '00000000-0000-4000-8000-0000000000d1/avatar-1764000000000.webp'::text),
       ('deletion-test', '00000000-0000-4000-8000-0000000000d1/route.gpx'),
       ('deletion-test', 'shared/ride-photo.jpg') $$,
  'It finds every file of the rider: in their folder or stored by them, in every bucket'
);
select results_eq(
  $$ select bucket_id, name
     from public.rider_storage_objects('00000000-0000-4000-8000-0000000000e1') $$,
  $$ values
       ('avatars'::text, '00000000-0000-4000-8000-0000000000e1/avatar-1764000000000.webp'::text),
       ('deletion-test', 'shared/other-photo.jpg') $$,
  '...and only theirs'
);

reset role;

-- ---------- only the service role may ask ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000d1", "role": "authenticated"}';

select throws_ok(
  $$ select * from public.rider_storage_objects('00000000-0000-4000-8000-0000000000d1') $$,
  '42501',
  null,
  'A signed-in rider cannot list files this way, not even their own'
);
select throws_ok(
  $$ select * from public.rider_storage_objects('00000000-0000-4000-8000-0000000000e1') $$,
  '42501',
  null,
  '...nor another rider''s'
);

reset role;
set local role anon;

select throws_ok(
  $$ select * from public.rider_storage_objects('00000000-0000-4000-8000-0000000000d1') $$,
  '42501',
  null,
  'Visitors who are not signed in cannot either'
);

reset role;

-- ---------- D deletes their account (what the Edge Function does) ----------
-- 1. The files, through the Storage API.
delete from storage.objects
where (bucket_id, name) in (
  select bucket_id, name
  from public.rider_storage_objects('00000000-0000-4000-8000-0000000000d1')
);

-- 2. The auth user.
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-4000-8000-0000000000d1' $$,
  'The auth user can be deleted: nothing blocks it'
);
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000000d1' $$,
  'The profile goes with the account'
);

-- 3. The sweep finds nothing left.
set local role service_role;
select is_empty(
  $$ select 1 from public.rider_storage_objects('00000000-0000-4000-8000-0000000000d1') $$,
  'No file of the rider is left'
);
reset role;

-- ---------- D's last access token, still valid for up to an hour ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000d1", "role": "authenticated"}';

select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000d1/avatar-1764000000001.webp') $$,
  '42501',
  null,
  'A deleted rider''s token cannot add a photo: no profile, no upload'
);
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000000d1' $$,
  '...and finds no profile to read'
);
select is_empty(
  $$ update public.profiles set display_name = 'Back again'
     where id = '00000000-0000-4000-8000-0000000000d1'
     returning 1 $$,
  '...or to change'
);

-- ---------- E is untouched ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000e1", "role": "authenticated"}';

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000e1/avatar-1764000000001.webp') $$,
  'A rider with a profile still adds photos as before'
);

reset role;

select results_eq(
  $$ select count(*)::int from storage.objects
     where name like '00000000-0000-4000-8000-0000000000e1/%' or name = 'shared/other-photo.jpg' $$,
  $$ values (3) $$,
  'Another rider''s files stay'
);

select * from finish();
rollback;
