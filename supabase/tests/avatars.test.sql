-- Profile photos: the avatars bucket, its Storage rules and profiles.avatar_path.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back. Files are rows in storage.objects, written here the way
-- the Storage API writes them for a signed-in rider (as that rider, under Row Level Security).
--
-- Riders: A (public profile, has a WebP photo), B (private, has a JPEG photo), C (adds photos and
-- looks at the others).
begin;

create extension if not exists pgtap with schema extensions;

select plan(40);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'a@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'b@example.test'),
  ('00000000-0000-4000-8000-0000000000c1', 'c@example.test');

-- Public and findable by everyone: listed to every rider (M2.4).
update public.profiles set profile_visibility = 'public', findable_by = 'everyone'
where id = '00000000-0000-4000-8000-0000000000a1';

-- The Storage API deletes a file with SQL like this; Supabase blocks other direct deletes from
-- storage tables unless this is set.
set local storage.allow_delete_query to 'true';

-- ---------- structure ----------
select is(
  (select public from storage.buckets where id = 'avatars'),
  false,
  'The avatars bucket is private: every read goes through the rules'
);
select is(
  (select file_size_limit from storage.buckets where id = 'avatars'),
  524288::bigint,
  'Storage refuses photos over 512 KB'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'avatars'),
  array['image/webp', 'image/jpeg'],
  'Storage accepts only WebP and JPEG photos'
);
select has_column('public', 'profiles', 'avatar_path', 'Profiles point at their photo');
select hasnt_column(
  'public', 'profiles', 'avatar_url',
  'avatar_url is gone: avatar_path replaced it (expand and contract, M1 task 6)'
);

-- ---------- A and B add their photos ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000a1", "role": "authenticated"}';

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp') $$,
  'A rider can add a photo to their own folder'
);
select lives_ok(
  $$ update public.profiles
     set avatar_path = '00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp'
     where id = '00000000-0000-4000-8000-0000000000a1' $$,
  '...and point their profile at it'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000b1", "role": "authenticated"}';

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000b1/avatar-1764000000000.jpg') $$,
  'A JPEG photo is fine too (browsers that cannot make WebP)'
);

-- ---------- C: names and folders ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000c1", "role": "authenticated"}';

select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000a1/avatar-1764000000001.webp') $$,
  '42501',
  null,
  'A rider cannot add a photo to another rider''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar.webp') $$,
  '42501',
  null,
  'Photo names carry a version number (avatar-<milliseconds>)'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000001.png') $$,
  '42501',
  null,
  'Photo names end in .webp or .jpg'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/notes-1764000000001.webp') $$,
  '42501',
  null,
  'Only avatar-* names'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/old/avatar-1764000000001.webp') $$,
  '42501',
  null,
  'No subfolders'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000001.webp.html') $$,
  '42501',
  null,
  'Nothing after the extension'
);

-- ---------- C: what other riders' photos C sees ----------
select results_eq(
  $$ select name from storage.objects where bucket_id = 'avatars' order by name $$,
  $$ values ('00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp'::text) $$,
  'A rider sees the photo of a public profile, not of a private one'
);
select results_eq(
  $$ select avatar_path from public.profiles where id = '00000000-0000-4000-8000-0000000000a1' $$,
  $$ values ('00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp'::text) $$,
  'Other riders can read where a public profile''s photo is'
);

-- ---------- C: two photos at most ----------
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000001.webp') $$,
  'C adds a photo'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000002.jpg') $$,
  '...and a second one, as when replacing it'
);
select is(
  private.my_avatar_file_count(),
  2,
  'The count helper counts only the rider''s own photos'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000003.webp') $$,
  '42501',
  null,
  'A third photo is refused: at most two at a time'
);
select results_eq(
  $$ select count(*)::int from storage.objects
     where name like '00000000-0000-4000-8000-0000000000c1/%' $$,
  $$ values (2) $$,
  'A rider sees their own photos'
);

-- ---------- C: never change, move or delete what isn't theirs ----------
select lives_ok(
  $$ update storage.objects
     set name = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000009.webp'
     where name = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000001.webp' $$,
  'Renaming a photo changes nothing (checked below)'
);
select lives_ok(
  $$ update storage.objects
     set name = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000008.webp'
     where name = '00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp' $$,
  'Taking over someone else''s photo changes nothing (checked below)'
);
select lives_ok(
  $$ delete from storage.objects
     where name = '00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp' $$,
  'Deleting someone else''s photo changes nothing (checked below)'
);

-- ---------- C: delete your own, then there is room again ----------
select lives_ok(
  $$ delete from storage.objects
     where name = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000001.webp' $$,
  'A rider can delete their own photo'
);
select is_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000001.webp' $$,
  '...and it is gone'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000003.webp') $$,
  'With the old photo deleted there is room for the next'
);

-- ---------- C: the profile points only at C's own photos ----------
select lives_ok(
  $$ update public.profiles
     set avatar_path = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000003.webp'
     where id = '00000000-0000-4000-8000-0000000000c1' $$,
  'A rider can point their profile at their own photo'
);
select throws_ok(
  $$ update public.profiles
     set avatar_path = '00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp'
     where id = '00000000-0000-4000-8000-0000000000c1' $$,
  '23514',
  null,
  'A profile cannot point at another rider''s photo'
);
select throws_ok(
  $$ update public.profiles
     set avatar_path = '00000000-0000-4000-8000-0000000000c1/avatar.webp'
     where id = '00000000-0000-4000-8000-0000000000c1' $$,
  '23514',
  null,
  'A profile points only at versioned photo names'
);
select lives_ok(
  $$ update public.profiles set avatar_path = null
     where id = '00000000-0000-4000-8000-0000000000c1' $$,
  'A rider can remove their photo from the profile'
);

-- ---------- B goes public, then private again ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000b1", "role": "authenticated"}';
select lives_ok(
  $$ update public.profiles set profile_visibility = 'public', findable_by = 'everyone'
     where id = '00000000-0000-4000-8000-0000000000b1' $$,
  'B makes their profile public and findable by everyone'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000c1", "role": "authenticated"}';
select isnt_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000000b1/avatar-1764000000000.jpg' $$,
  'The photo of a profile made public is visible to other riders'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000b1", "role": "authenticated"}';
select lives_ok(
  $$ update public.profiles set profile_visibility = 'private'
     where id = '00000000-0000-4000-8000-0000000000b1' $$,
  'B makes their profile private again'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000000c1", "role": "authenticated"}';
select is_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000000b1/avatar-1764000000000.jpg' $$,
  '...and its photo is hidden again'
);

reset role;

-- ---------- not signed in ----------
set local role anon;

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'avatars' $$,
  'Visitors who are not signed in see no photos'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '00000000-0000-4000-8000-0000000000c1/avatar-1764000000004.webp') $$,
  '42501',
  null,
  'Visitors cannot add photos'
);

reset role;

-- ---------- checked as the database owner ----------
select isnt_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000000a1/avatar-1764000000000.webp' $$,
  'A rider cannot delete or take over someone else''s photo'
);
select isnt_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000000c1/avatar-1764000000002.jpg' $$,
  'C''s other photo is still there'
);
select is_empty(
  $$ select 1 from storage.objects
     where name in ('00000000-0000-4000-8000-0000000000c1/avatar-1764000000008.webp',
                    '00000000-0000-4000-8000-0000000000c1/avatar-1764000000009.webp') $$,
  'Nobody renames or moves a photo'
);

select * from finish();
rollback;
