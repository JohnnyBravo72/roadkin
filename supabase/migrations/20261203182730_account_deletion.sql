-- M1.5: account deletion (RK-027). docs/ARCHITECTURE.md §6.
--
-- A rider deletes their own account from the Garage. The Edge Function delete-account
-- (supabase/functions/delete-account) does it with the service role, for the signed-in rider
-- only (the rider is taken from their session token, never from the request):
--   1. every Storage file of the rider, through the Storage API (deleting the rows here would
--      leave the stored bytes behind), listed by public.rider_storage_objects below;
--   2. the auth user, which takes their sign-in sessions and identities with it, and the
--      profile (on delete cascade);
--   3. the rider's files once more, in case one was added in the meantime.
--
-- Rule for every table from now on: a reference to auth.users or public.profiles is
-- "on delete cascade", or "on delete set null" where a shared record stays without the rider.
-- supabase/tests/account_deletion.test.sql fails CI otherwise, so a new table can neither block
-- a deletion nor keep a rider's data after it.

-- ---------- the rider's files, in every bucket ----------
-- A file is the rider's when Storage recorded them as its owner or it is in their folder
-- (<rider id>/...). Only the service role may ask: riders and visitors get "permission denied".
-- Runs with the caller's rights (the service role reads every file).
create function public.rider_storage_objects(rider uuid)
returns table (bucket_id text, name text)
language sql
stable
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where o.owner_id = rider::text
     or o.owner = rider
     or split_part(o.name, '/', 1) = rider::text
  order by o.bucket_id, o.name
$$;

comment on function public.rider_storage_objects(uuid) is
  'Every Storage file of a rider, in any bucket. Service role only: used by the delete-account Edge Function.';

revoke execute on function public.rider_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.rider_storage_objects(uuid) to service_role;

-- ---------- no photos without a profile ----------
-- After the account is deleted, the rider's last access token still works until it expires (up
-- to an hour). Profiles and every other table refuse it (the row is gone, or the reference to
-- auth.users fails), but Storage has no such link: so a photo upload also needs the profile.
alter policy "Riders add photos only to their own folder, two at most"
  on storage.objects
  with check (
    bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid())::text || '/avatar-[0-9]{1,20}\.(webp|jpg)$')
    and private.my_avatar_file_count() < 2
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );
