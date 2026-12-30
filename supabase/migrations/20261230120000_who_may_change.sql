-- Four rules the project owner decided on 30 Dec 2026 (docs/PROJECT_PLAN.md §10). No row changes.
--
--   1. A suspended rider changes nothing others see: bikes and their photos now too. Taking their own
--      name, photo or group text away is deleting, and is allowed.
--   2. Only an admin suspends staff, or lifts it. The last active admin can't be suspended or removed,
--      also not by themselves or from the dashboard.
--   3. The database asks for "16 or older" (age_confirmed_at, D77) before a rider posts or joins a
--      ride-out, asks or accepts a friend, or challenges one. SOS never asks.
--   4. A check-in's photo can't be deleted while its review waits. Deleting the account still does
--      (the Edge Function deletes past these rules).

-- ---------- 1. a suspended rider ----------
create or replace function private.refuse_if_suspended()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := (select auth.uid());
  reaches boolean := false;
begin
  if me is null or private.may_post(me) then
    return new;
  end if;

  case tg_table_name
    when 'kin_requests' then
      reaches := new.sender_id = me and new.status = 'pending'
        and (tg_op = 'INSERT' or old.status <> 'pending' or old.created_at <> new.created_at);
    when 'kin_invites' then
      reaches := new.inviter_id = me;
    when 'kin_links' then
      reaches := me in (new.requester_id, new.addressee_id);
    when 'ride_outs' then
      reaches := new.leader_id = me
        and not (tg_op = 'UPDATE' and old.status = 'open' and new.status = 'cancelled');
    when 'ride_meeting_points' then
      reaches := true;
    when 'ride_members' then
      reaches := new.status in ('requested', 'joined')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    when 'profiles' then
      reaches := new.id = me and (
        (new.display_name is distinct from old.display_name and new.display_name is not null)
        or (new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null)
        or new.handle is distinct from old.handle
      );
    when 'bikes' then
      -- Others see a rider's bikes. When the main bike is deleted, the database picks the next one
      -- (a trigger inside a trigger): that isn't the rider's change.
      reaches := tg_op = 'INSERT' or (
        new.manufacturer is distinct from old.manufacturer
        or new.model is distinct from old.model
        or new.type is distinct from old.type
        or new.cc is distinct from old.cc
        or (new.is_main is distinct from old.is_main and pg_catalog.pg_trigger_depth() < 2)
      );
    when 'bike_photos' then
      reaches := tg_op = 'INSERT' or new.path is distinct from old.path
        or new.position is distinct from old.position;
    when 'groups' then
      reaches := tg_op = 'INSERT'
        or new.name is distinct from old.name
        or (new.description is distinct from old.description and new.description is not null)
        or new.region is distinct from old.region
        or (new.pending_join_mode is not null
            and new.pending_join_mode is distinct from old.pending_join_mode)
        -- A new photo others see (task 9); taking one away reaches nobody.
        or (new.photo_path is not null and new.photo_path is distinct from old.photo_path);
    when 'messages' then
      -- Writing in a chat (task 11); deleting one's own message reaches nobody.
      reaches := tg_op = 'INSERT';
    when 'group_members' then
      reaches := new.status in ('invited', 'requested', 'member')
        and (tg_op = 'INSERT' or old.status is distinct from new.status
             or (new.status = 'requested' and new.asked_at is distinct from old.asked_at));
    when 'challenge_members' then
      -- Challenging a friend, or joining a challenge (M11 task 2); declining, leaving and
      -- finishing reach nobody.
      reaches := new.status in ('invited', 'accepted')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    else
      reaches := true;
  end case;

  if reaches then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger bikes_suspended before insert or update on public.bikes
  for each row execute function private.refuse_if_suspended();
create trigger bike_photos_suspended before insert or update on public.bike_photos
  for each row execute function private.refuse_if_suspended();

-- ---------- 2. staff ----------
create function private.is_staff(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.staff s where s.user_id = is_staff.rider)
$$;

-- An active admin is one who isn't suspended. True when this rider is one and nobody else is.
create function private.is_last_admin(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from private.staff s
      where s.user_id = is_last_admin.rider and s.role = 'admin' and private.may_post(s.user_id)
    )
    and not exists (
      select 1 from private.staff s
      where s.user_id <> is_last_admin.rider and s.role = 'admin' and private.may_post(s.user_id)
    )
$$;

-- One change to the staff at a time, so two admins can't suspend each other at the same moment.
create function private.lock_staff()
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('staff', 0))
$$;

create function private.staff_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.user_id <> old.user_id) then
    perform private.lock_staff();
    if private.is_last_admin(old.user_id) then
      raise exception 'staff.last_admin' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger staff_guard before update or delete on private.staff
  for each row execute function private.staff_guard();

create function private.suspensions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not private.is_staff(new.rider_id) then
    return new;
  end if;
  perform private.lock_staff();
  -- A suspended moderator still asks for a review of their own suspension; that changes neither.
  if me is not null and not private.is_admin() and (
    tg_op = 'INSERT'
    or new.lifted_at is distinct from old.lifted_at
    or new.until is distinct from old.until
    or new.review_answer is distinct from old.review_answer
  ) then
    raise exception 'moderation.staff' using errcode = '42501';
  end if;
  if new.lifted_at is null and (new.until is null or new.until > now())
     and private.is_last_admin(new.rider_id) then
    raise exception 'staff.last_admin' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger suspensions_guard before insert or update on private.suspensions
  for each row execute function private.suspensions_guard();

-- Deleting an account starts with its files (the Edge Function delete-account asks for this list
-- first), so the last admin is refused here, before anything is gone.
create or replace function public.rider_storage_objects(rider uuid)
returns table (bucket_id text, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.is_last_admin(rider_storage_objects.rider) then
    raise exception 'staff.last_admin' using errcode = '42501';
  end if;
  return query
    select o.bucket_id, o.name
    from storage.objects o
    where o.owner_id = rider_storage_objects.rider::text
       or o.owner = rider_storage_objects.rider
       or split_part(o.name, '/', 1) = rider_storage_objects.rider::text
    order by o.bucket_id, o.name;
end;
$$;

-- The app says why before the rider types the word.
create function public.am_i_last_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_last_admin((select auth.uid()))
$$;

-- ---------- 3. 16 or older ----------
create function private.refuse_without_age()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  reaches boolean := false;
begin
  -- Jobs and the dashboard act for nobody.
  if me is null or exists (
    select 1 from public.profiles p where p.id = me and p.age_confirmed_at is not null
  ) then
    return new;
  end if;

  case tg_table_name
    when 'kin_requests' then
      reaches := new.sender_id = me and new.status = 'pending'
        and (tg_op = 'INSERT' or old.status <> 'pending' or old.created_at <> new.created_at);
    when 'kin_links' then
      reaches := me in (new.requester_id, new.addressee_id);
    when 'ride_members' then
      -- Asking to join, or joining. A leader's answer to someone else isn't this rider's own step.
      reaches := new.user_id = me and new.status in ('requested', 'joined')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    when 'challenge_members' then
      reaches := new.rider_id = me and new.status = 'accepted'
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    else
      -- ride_outs, kin_invites and challenges: only new ones have this trigger.
      reaches := true;
  end case;

  if reaches then
    raise exception 'account.age' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger kin_requests_age before insert or update on public.kin_requests
  for each row execute function private.refuse_without_age();
create trigger kin_invites_age before insert on public.kin_invites
  for each row execute function private.refuse_without_age();
create trigger kin_links_age before insert on public.kin_links
  for each row execute function private.refuse_without_age();
create trigger ride_outs_age before insert on public.ride_outs
  for each row execute function private.refuse_without_age();
create trigger ride_members_age before insert or update on public.ride_members
  for each row execute function private.refuse_without_age();
create trigger challenges_age before insert on public.challenges
  for each row execute function private.refuse_without_age();
create trigger challenge_members_age before insert or update on public.challenge_members
  for each row execute function private.refuse_without_age();

-- ---------- 4. a check-in photo under review ----------
create function private.checkin_photo_in_review(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.checkins c
    join public.quest_runs r on r.id = c.run_id
    where c.rider_id = (select auth.uid())
      and c.photo_path = checkin_photo_in_review.name
      and (r.review = 'pending' or (c.status = 'flagged' and r.review <> 'approved'))
  )
$$;

drop policy "Riders delete their own check-in photos" on storage.objects;
create policy "Riders delete their own check-in photos, not while a review waits"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'checkin-photos'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and not private.checkin_photo_in_review(name)
  );

-- ---------- who may call them ----------
revoke all on function private.is_staff(uuid), private.is_last_admin(uuid), private.lock_staff(),
  private.staff_guard(), private.suspensions_guard(), private.refuse_without_age(),
  private.checkin_photo_in_review(text), public.am_i_last_admin() from public, anon, authenticated;
grant execute on function private.checkin_photo_in_review(text), public.am_i_last_admin() to authenticated;
