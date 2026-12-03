-- M1.4: profile photos (RK-024, RK-025). docs/ARCHITECTURE.md §4 and §5.
--
-- Photos live in the private Storage bucket "avatars", one folder per rider:
--   avatars/<rider id>/avatar-<milliseconds>.webp   (or .jpg where the browser can't make WebP)
-- Every photo gets a new name, so no cache ever shows an old one. The app resizes each photo to
-- 512 × 512 and saves it again, which drops all EXIF and GPS metadata, and deletes the photo it
-- replaces.
--
-- Who can do what with the files:
--   not signed in   nothing.
--   signed in       read the photos of the profiles they can see (public ones and their own;
--                   accepted Kin once Kin links exist): the same rule as for the profile itself.
--   the owner       adds photos to their own folder only, named as above, and keeps at most two
--                   there (the photo and the one it replaces); deletes their own.
--                   Nobody changes, moves or overwrites a file.
--
-- Expand and contract: profiles.avatar_url stays for now, so the app that is live keeps working
-- between this migration and the deploy. A later migration drops it (PROJECT_PLAN.md, M1 task 6).

-- ---------- the profile points at its photo ----------
alter table public.profiles
  add column avatar_path text,
  add constraint profiles_avatar_path_check check (
    avatar_path is null
    or avatar_path ~ ('^' || id::text || '/avatar-[0-9]{1,20}\.(webp|jpg)$')
  );

comment on column public.profiles.avatar_path is
  'The photo in the private avatars bucket: <id>/avatar-<milliseconds>.webp or .jpg. Never another rider''s folder.';
comment on column public.profiles.avatar_url is
  'Unused; replaced by avatar_path. Dropped once the app that uses avatar_path is live.';

-- Same access as the other public fields: other riders read it (public profiles), the owner
-- changes it.
grant select (avatar_path) on table public.profiles to authenticated;
grant update (avatar_path) on table public.profiles to authenticated;

-- ---------- the bucket ----------
-- Private: every read goes through the rules below. Storage itself refuses anything over 512 KB
-- or other than WebP and JPEG (the app's photos are 512 × 512, about 50 to 150 KB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------- private helpers riders may run ----------
-- The upload rule calls a helper in the private schema, so signed-in riders need to use the
-- schema. The Data API still doesn't expose it, and riders run only what is granted to them
-- here: no function in private is open to everyone, now or later.
revoke execute on all functions in schema private from public;
alter default privileges in schema private revoke execute on functions from public;
grant usage on schema private to authenticated;

-- How many photos the signed-in rider has stored. Runs with the rider's own rights, so it only
-- counts files the rider may see; the name filter keeps it to their own folder.
create function private.my_avatar_file_count()
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects
  where bucket_id = 'avatars'
    and name like (select auth.uid())::text || '/%'
$$;

revoke execute on function private.my_avatar_file_count() from public, anon;
grant execute on function private.my_avatar_file_count() to authenticated;

-- ---------- who can do what with the files ----------
create policy "Riders see the photos of profiles they can see"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    -- The profiles read rule decides: public profiles, your own, and later accepted Kin.
    and exists (
      select 1
      from public.profiles p
      where p.id = case
        when split_part(objects.name, '/', 1)
          ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then split_part(objects.name, '/', 1)::uuid
      end
    )
  );

create policy "Riders add photos only to their own folder, two at most"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid())::text || '/avatar-[0-9]{1,20}\.(webp|jpg)$')
    and private.my_avatar_file_count() < 2
  );

create policy "Riders delete only their own photos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and split_part(name, '/', 1) = (select auth.uid())::text
  );

-- No update rule: a photo is never changed, moved or overwritten, only added and deleted.
