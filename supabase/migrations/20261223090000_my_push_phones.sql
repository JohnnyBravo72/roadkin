-- How many phones get the signed-in rider's notifications (RK-206). The admin area warns staff who
-- have none, as new reports would then reach no phone of theirs (the project owner's moderator
-- check of 22-23 Dec 2026). Only the caller's own count: never which phones, never anyone else's.
create function public.my_push_phones()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.push_subscriptions s
  where s.rider_id = (select auth.uid())
$$;

revoke all on function public.my_push_phones() from public, anon;
grant execute on function public.my_push_phones() to authenticated;
