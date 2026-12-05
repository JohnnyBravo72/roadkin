-- profiles: sign-up trigger, Row Level Security and column privileges.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back.
--
-- Riders: A (made public below), B (private, the default), C (the one looking at others),
-- D to G (sign-ups with odd metadata).
begin;

create extension if not exists pgtap with schema extensions;

select plan(43);

-- ---------- structure ----------
select has_extension('postgis', 'PostGIS is enabled');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'Row Level Security is on for profiles'
);
select ok(
  (
    select prosecdef and array_to_string(proconfig, ',') like '%search_path=""%'
    from pg_proc
    where oid = 'private.handle_new_user()'::regprocedure
  ),
  'The sign-up trigger is SECURITY DEFINER with an empty search_path'
);
select has_trigger('auth', 'users', 'on_auth_user_created', 'Sign-ups create profiles');

-- ---------- sign-up ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-00000000000a', 'a@example.test', '{"full_name": "Rider A"}'),
  ('00000000-0000-4000-8000-00000000000b', 'b@example.test', '{"name": "Rider B"}'),
  ('00000000-0000-4000-8000-00000000000c', 'c@example.test', '{}');

select is(
  (select display_name from public.profiles where id = '00000000-0000-4000-8000-00000000000a'),
  'Rider A',
  'Sign-up creates a profile with the name from the metadata (full_name)'
);
select is(
  (select display_name from public.profiles where id = '00000000-0000-4000-8000-00000000000b'),
  'Rider B',
  'Sign-up also takes the name from "name"'
);
select ok(
  (select display_name is null from public.profiles where id = '00000000-0000-4000-8000-00000000000c'),
  'No name in the metadata: no name'
);
select is(
  (select profile_visibility from public.profiles where id = '00000000-0000-4000-8000-00000000000c'),
  'private',
  'Profiles start private'
);

select lives_ok(
  $$
    insert into auth.users (id, email, raw_user_meta_data)
    values ('00000000-0000-4000-8000-00000000000d', 'd@example.test',
            jsonb_build_object('full_name', repeat('x', 500)))
  $$,
  'Signing up with a 500-character name never fails'
);
select is(
  (select char_length(display_name) from public.profiles where id = '00000000-0000-4000-8000-00000000000d'),
  60,
  '...and still gets a profile, with the name shortened to 60 characters'
);

select lives_ok(
  $$
    insert into auth.users (id, email, raw_user_meta_data) values
      ('00000000-0000-4000-8000-00000000000e', 'e@example.test',
       jsonb_build_object('full_name', E' \t\n\r ')),
      ('00000000-0000-4000-8000-00000000000f', 'f@example.test',
       jsonb_build_object('full_name', E'  Rider\t\tF\nSecond  line  ')),
      ('00000000-0000-4000-8000-000000000010', 'g@example.test',
       '["not", "an", "object"]'::jsonb)
  $$,
  'Odd sign-up metadata never blocks a sign-up'
);
select ok(
  (select display_name is null from public.profiles where id = '00000000-0000-4000-8000-00000000000e'),
  'A name of only spaces and control characters is dropped'
);
select is(
  (select display_name from public.profiles where id = '00000000-0000-4000-8000-00000000000f'),
  'Rider F Second line',
  'Control characters and runs of spaces in a name are tidied'
);
select is(
  (select count(*)::int from public.profiles where id = '00000000-0000-4000-8000-000000000010'),
  1,
  'Metadata that is not an object still gets a profile'
);

select throws_ok(
  $$
    update public.profiles set last_location = 'SRID=4326;POINT(24.1 56.95)'
    where id = '00000000-0000-4000-8000-00000000000a'
  $$,
  '23514',
  null,
  'A location always comes with its time'
);

-- A makes their profile public and findable by everyone (as the database owner, before the
-- rider tests). A public profile is listed to every rider only with findable_by = 'everyone'.
update public.profiles set profile_visibility = 'public', findable_by = 'everyone'
where id = '00000000-0000-4000-8000-00000000000a';

-- ---------- not signed in ----------
set local role anon;

select throws_ok(
  'select display_name from public.profiles',
  '42501',
  null,
  'Visitors who are not signed in cannot read profiles'
);
select throws_ok(
  'select * from public.my_profile()',
  '42501',
  null,
  'Visitors cannot call my_profile()'
);

reset role;

-- ---------- rider C, signed in ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000c", "role": "authenticated"}';

select results_eq(
  'select id from public.profiles order by id',
  $$ values ('00000000-0000-4000-8000-00000000000a'::uuid), ('00000000-0000-4000-8000-00000000000c'::uuid) $$,
  'A rider sees public profiles and their own, not private ones'
);
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A private profile is hidden from riders who are not Kin'
);
select throws_ok(
  $$ select last_location from public.profiles where id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501',
  null,
  'Other riders cannot read a location'
);
select throws_ok(
  'select fuel_range_km, language, profile_visibility, location_visibility, phone_verified from public.profiles',
  '42501',
  null,
  'Private fields cannot be read from the table'
);
select throws_ok(
  $$ select private.clean_display_name('x') $$,
  '42501',
  null,
  'Riders cannot call the private helpers'
);

select lives_ok(
  $$ update public.profiles set display_name = 'Rider C' where id = '00000000-0000-4000-8000-00000000000c' $$,
  'A rider can rename themselves'
);
select results_eq(
  'select display_name, language from public.my_profile()',
  $$ values ('Rider C'::text, 'en'::text) $$,
  'my_profile() returns the rider''s own profile, private fields included'
);
select is(
  (select count(*)::int from public.my_profile()),
  1,
  'my_profile() returns exactly one profile: your own'
);

select throws_ok(
  $$ update public.profiles set is_verified_rider = true where id = '00000000-0000-4000-8000-00000000000c' $$,
  '42501',
  null,
  'A rider cannot verify themselves'
);
select throws_ok(
  $$ update public.profiles set role = 'moderator' where id = '00000000-0000-4000-8000-00000000000c' $$,
  '42501',
  null,
  'A rider cannot give themselves a role'
);
select throws_ok(
  $$ update public.profiles set phone_verified = true where id = '00000000-0000-4000-8000-00000000000c' $$,
  '42501',
  null,
  'A rider cannot mark their phone verified'
);
select throws_ok(
  $$ update public.profiles set last_location = null where id = '00000000-0000-4000-8000-00000000000c' $$,
  '42501',
  null,
  'A rider cannot write a location directly'
);
select throws_ok(
  $$ insert into public.profiles (id) values ('00000000-0000-4000-8000-000000000099') $$,
  '42501',
  null,
  'Riders cannot create profiles'
);
select throws_ok(
  $$ delete from public.profiles where id = '00000000-0000-4000-8000-00000000000c' $$,
  '42501',
  null,
  'Riders cannot delete profiles directly'
);
select throws_ok(
  $$ update public.profiles set location_visibility = 'strangers' where id = '00000000-0000-4000-8000-00000000000c' $$,
  '23514',
  null,
  'Only known visibility values are accepted'
);
select throws_ok(
  $$ update public.profiles set display_name = '  padded  ' where id = '00000000-0000-4000-8000-00000000000c' $$,
  '23514',
  null,
  'Names are stored tidy (no leading or trailing spaces)'
);
select lives_ok(
  $$ update public.profiles set display_name = 'Hacked' where id = '00000000-0000-4000-8000-00000000000a' $$,
  'Updating someone else''s profile changes nothing (checked below)'
);

reset role;

select is(
  (select display_name from public.profiles where id = '00000000-0000-4000-8000-00000000000a'),
  'Rider A',
  'A rider cannot change someone else''s profile'
);

-- ---------- rider B: private, then public, then private again ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000b", "role": "authenticated"}';

select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A private profile is visible to its owner'
);
select lives_ok(
  $$ update public.profiles set profile_visibility = 'public' where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A rider can make their profile public'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000c", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A public profile is not listed to strangers while only its link finds it (findable_by link, the default)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000b", "role": "authenticated"}';
select lives_ok(
  $$ update public.profiles set findable_by = 'everyone' where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A rider can let everyone find them'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000c", "role": "authenticated"}';
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A public profile findable by everyone is visible to other riders'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000b", "role": "authenticated"}';
select lives_ok(
  $$ update public.profiles set profile_visibility = 'private' where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A rider can make their profile private again'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-00000000000c", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000b' $$,
  'A profile made private is hidden again'
);

reset role;

-- ---------- account deletion ----------
delete from auth.users where id = '00000000-0000-4000-8000-00000000000d';
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-00000000000d' $$,
  'Deleting the account deletes the profile'
);

select * from finish();
rollback;
