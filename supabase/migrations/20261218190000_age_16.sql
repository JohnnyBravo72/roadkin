-- M7 task 3, the second half: 16 or older to use RoadKin (RK-239, D77).
--
-- Every rider answers once, new ones after their first sign-in and riders who are already here the
-- next time they open the app. The answer is kept here, and set only through confirm_age(): riders
-- have no column privilege on it. Groups and chat will check it in the database (M7 tasks 6-13);
-- the rest of the app asks in the app. February's legal check covers the rule itself.

alter table public.profiles add column age_confirmed_at timestamptz;

comment on column public.profiles.age_confirmed_at is
  'When the rider said they are 16 or older (D77). Set only by confirm_age(); never cleared.';

create function public.confirm_age()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.profiles p
  set age_confirmed_at = coalesce(p.age_confirmed_at, now())
  where p.id = private.current_rider();
end;
$$;

revoke all on function public.confirm_age() from public, anon;
grant execute on function public.confirm_age() to authenticated;
