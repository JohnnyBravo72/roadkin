-- M7 task 10: group rides (RK-204; D53). docs/ARCHITECTURE.md §4 and §5.
--
-- A ride-out posted for a group (visibility 'group', ride_outs.group_id) is seen by that group's
-- members only, never by the leader's friends outside it, and its members join at once, like
-- friends on a friends' ride. The exact meeting point is still for the leader and joined riders
-- only. Members find it on the group's page (group_ride_outs) and among Ride-outs near you,
-- wherever it starts; they are told when it is posted (group_ride, under the Groups switch).
-- Leaving the group, being removed or banned, or a block with its owner takes a rider off the
-- group's upcoming rides, and cancels those they lead (their riders are told, as for any
-- cancellation). The block rules of ride-outs apply as everywhere.

-- ---------- the ride's group ----------
alter table public.ride_outs add column group_id uuid references public.groups (id) on delete cascade;
create index ride_outs_group_idx on public.ride_outs (group_id) where group_id is not null;

alter table public.ride_outs drop constraint ride_outs_visibility_check;
alter table public.ride_outs add constraint ride_outs_visibility_check
  check (visibility in ('kin', 'nearby', 'everyone', 'group'));
-- A group ride has its group, and only a group ride: it can't be made another kind, nor back.
alter table public.ride_outs add constraint ride_outs_group_check
  check ((visibility = 'group') = (group_id is not null));

comment on column public.ride_outs.group_id is
  'A group ride''s group (task 10): only its members see the ride and join at once.';

-- ---------- who sees it ----------
-- As before (20261216150000_ride_outs_live.sql), and a group ride only for its group's members.
create or replace function private.can_see_ride_out(ride uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ride_outs r
    left join public.ride_members mine
      on mine.ride_out_id = r.id and mine.user_id = (select auth.uid())
    where r.id = ride
      and (
        r.leader_id = (select auth.uid())
        or (
          mine.status is distinct from 'declined'
          and not private.blocks_between(r.leader_id, (select auth.uid()))
          and (
            (mine.user_id is not null and r.departs_at > now() - interval '12 hours')
            or (
              r.status = 'open'
              and r.departs_at > now() - interval '30 minutes'
              and (
                -- Any signed-in rider who still has a profile (decision D).
                (
                  r.visibility in ('nearby', 'everyone')
                  and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
                )
                -- A group ride: its group's members, and nobody else (task 10).
                or (r.visibility = 'group' and private.is_group_member(r.group_id))
                -- The leader's accepted Kin, on any other ride.
                or r.visibility <> 'group' and exists (
                  select 1 from public.kin_links k
                  where k.status = 'accepted'
                    and (
                      (k.requester_id = r.leader_id and k.addressee_id = (select auth.uid()))
                      or (k.addressee_id = r.leader_id and k.requester_id = (select auth.uid()))
                    )
                )
              )
            )
          )
        )
      )
  )
$$;

-- ---------- posting and joining ----------
create or replace function private.check_ride_choices(visibility text, pace text, max_riders integer)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if visibility is null or visibility not in ('kin', 'nearby', 'everyone', 'group') then
    raise exception 'ride_out.visibility' using errcode = '22023';
  end if;
  if pace is null or pace not in ('chill', 'steady', 'spirited') then
    raise exception 'ride_out.pace' using errcode = '22023';
  end if;
  if max_riders is null or max_riders not between 2 and 15 then
    raise exception 'ride_out.max_riders' using errcode = '22023';
  end if;
end;
$$;

drop function public.post_ride_out(text, timestamptz, text, double precision, double precision,
  text, text, integer, boolean, text, text, timestamptz, uuid, text);
-- As before (20261216100000_ride_out_start_town.sql), and for a group: the leader must be one of
-- its members; the others are told. Errors as before, and ride_out.group (42501).
create function public.post_ride_out(
  destination_name text,
  departs_at timestamptz,
  meeting_name text,
  meeting_lat double precision,
  meeting_lng double precision,
  visibility text default 'nearby',
  pace text default 'steady',
  max_riders integer default 6,
  learners_welcome boolean default false,
  note text default null,
  kind text default 'short',
  returns_at timestamptz default null,
  bike_id uuid default null,
  start_town text default null,
  group_id uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  new_destination text := private.ride_text(post_ride_out.destination_name, 'destination', 80);
  place_name text := private.ride_text(post_ride_out.meeting_name, 'meeting_name', 80);
  place extensions.geography := private.ride_meeting_point(post_ride_out.meeting_lat, post_ride_out.meeting_lng);
  clean_note text := private.ride_note(post_ride_out.note);
  ride_bike uuid;
  new_ride uuid;
begin
  perform private.check_ride_times(post_ride_out.kind, post_ride_out.departs_at, post_ride_out.returns_at);
  perform private.check_ride_choices(post_ride_out.visibility, post_ride_out.pace, post_ride_out.max_riders);
  ride_bike := private.ride_bike(me, post_ride_out.bike_id);
  -- A group ride: for a group the leader is a member of, and only with the visibility 'group'.
  if (post_ride_out.visibility = 'group') <> (post_ride_out.group_id is not null) then
    raise exception 'ride_out.visibility' using errcode = '22023';
  end if;
  if post_ride_out.group_id is not null and not private.is_group_member(post_ride_out.group_id) then
    raise exception 'ride_out.group' using errcode = '42501';
  end if;

  -- One post at a time per leader, so two at the same moment can't both pass the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride-out-post:' || me::text, 0));

  -- Short and long rides both count (D18).
  if (
    select count(*) from public.ride_outs r
    where r.leader_id = me and r.status = 'open' and r.departs_at > now()
  ) >= 3 then
    raise exception 'ride_out.too_many_upcoming' using errcode = '22023';
  end if;

  insert into public.ride_outs (
    leader_id, destination_name, departs_at, visibility, pace, max_riders, learners_welcome, note,
    kind, returns_at, leader_bike_id, group_id
  )
  values (
    me,
    new_destination,
    post_ride_out.departs_at,
    post_ride_out.visibility,
    post_ride_out.pace,
    post_ride_out.max_riders,
    coalesce(post_ride_out.learners_welcome, false),
    clean_note,
    post_ride_out.kind,
    post_ride_out.returns_at,
    ride_bike,
    post_ride_out.group_id
  )
  returning public.ride_outs.id into new_ride;

  insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
  values (new_ride, place_name, place);
  perform private.pick_start_town(new_ride, post_ride_out.start_town);
  -- The group's other members are told, under their Groups switch.
  if post_ride_out.group_id is not null then
    perform private.notify(m.rider_id, 'group_ride', me, new_ride, new_destination)
    from public.group_members m
    where m.group_id = post_ride_out.group_id and m.status = 'member' and m.rider_id <> me;
  end if;

  return new_ride;
end;
$$;

-- As before (20261211100000_ride_out_kinds.sql), and a group's members join its rides at once.
create or replace function public.request_to_join(ride_id uuid, bike_id uuid default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride_bike uuid := private.ride_bike(me, request_to_join.bike_id);
  ride public.ride_outs%rowtype;
  mine public.ride_members%rowtype;
begin
  if not private.can_see_ride_out(request_to_join.ride_id) then
    return 'closed';
  end if;

  -- The ride's row lock serialises every place taken on this ride.
  select * into ride from public.ride_outs r where r.id = request_to_join.ride_id for update;
  if not found then
    return 'closed';
  end if;
  if ride.leader_id = me then
    return 'own';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now()
     or private.blocks_between(ride.leader_id, me) then
    return 'closed';
  end if;

  select * into mine from public.ride_members m where m.ride_out_id = ride.id and m.user_id = me;
  if found and mine.status in ('requested', 'joined') then
    return 'already';
  end if;
  if found and mine.status = 'declined' then
    return 'declined';
  end if;

  if private.ride_joined_now(ride.id) + 1 >= ride.max_riders then
    return 'full';
  end if;

  -- The leader's friends on a friends' ride, and the group's members on a group ride, join at once.
  if (ride.visibility = 'kin' and private.are_kin(me, ride.leader_id))
     or (ride.visibility = 'group' and private.is_group_member(ride.group_id)) then
    insert into public.ride_members
      (ride_out_id, user_id, status, created_at, decided_at, plan_confirmed_at, bike_id)
    values (ride.id, me, 'joined', now(), now(), now(), ride_bike)
    on conflict on constraint ride_members_pkey do update
      set status = 'joined', created_at = now(), decided_at = now(), plan_confirmed_at = now(),
          bike_id = excluded.bike_id;
    return 'joined';
  end if;

  -- A rider who withdrew or left may ask again.
  insert into public.ride_members
    (ride_out_id, user_id, status, created_at, decided_at, plan_confirmed_at, bike_id)
  values (ride.id, me, 'requested', now(), null, null, ride_bike)
  on conflict on constraint ride_members_pkey do update
    set status = 'requested', created_at = now(), decided_at = null, plan_confirmed_at = null,
        bike_id = excluded.bike_id;
  return 'requested';
end;
$$;

-- ---------- finding them ----------
-- As before (20261204210000_ride_outs.sql), and the rider's groups' rides wherever they start.
create or replace function public.nearby_ride_outs(
  lat double precision,
  lng double precision,
  radius_km integer default 50
)
returns setof public.ride_out_card
language plpgsql
stable
set search_path = ''
as $$
declare
  reader extensions.geography := private.reader_point(lat, lng);
begin
  if reader is null then
    raise exception 'lat and lng are needed' using errcode = '22023';
  end if;
  if radius_km is null or not (radius_km between 1 and 100) then
    raise exception 'radius_km must be between 1 and 100' using errcode = '22023';
  end if;

  return query
    select c.*
    from private.ride_out_cards(
      array(
        select r.id
        from public.ride_outs r
        where r.status = 'open'
          and r.departs_at > now() - interval '30 minutes'
          and r.meeting_area is not null
          and r.leader_id <> (select auth.uid())
          and (
            extensions.st_dwithin(r.meeting_area, reader, radius_km * 1000.0)
            -- The rider's groups' rides, wherever they start, like friends' (task 10).
            or (r.visibility = 'group' and private.is_group_member(r.group_id))
            or exists (
              select 1 from public.kin_links k
              where k.status = 'accepted'
                and (
                  (k.requester_id = r.leader_id and k.addressee_id = (select auth.uid()))
                  or (k.addressee_id = r.leader_id and k.requester_id = (select auth.uid()))
                )
            )
          )
      ),
      lat,
      lng
    ) c
    order by c.leader_is_kin desc, c.departs_at, c.id
    limit 100;
end;
$$;

-- A group's upcoming rides, for its members: soonest first.
create function public.group_ride_outs(group_id uuid)
returns setof public.ride_out_card
language sql
stable
set search_path = ''
as $$
  select c.*
  from private.ride_out_cards(
    array(
      select r.id
      from public.ride_outs r
      where r.group_id = group_ride_outs.group_id
        and r.status = 'open'
        and r.departs_at > now() - interval '30 minutes'
        and private.is_group_member(group_ride_outs.group_id)
    ),
    null,
    null
  ) c
  order by c.departs_at, c.id
$$;

-- ---------- leaving the group ends its rides ----------
-- A rider no longer a member (left, removed, banned, or a block with the owner deleted the row)
-- loses their places on the group's upcoming rides, and the rides they lead for it are cancelled.
-- When the group or the account itself is going, the cascade takes the rides instead.
create function private.group_members_leave_rides()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
  grp uuid;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'member' then
      return null;
    end if;
    who := old.rider_id;
    grp := old.group_id;
  elsif old.status = 'member' and new.status <> 'member' then
    who := new.rider_id;
    grp := new.group_id;
  else
    return null;
  end if;
  if not exists (select 1 from public.groups g where g.id = grp)
     or not exists (select 1 from public.profiles p where p.id = who) then
    return null;
  end if;

  delete from public.ride_members m
  using public.ride_outs r
  where m.ride_out_id = r.id
    and r.group_id = grp
    and m.user_id = who
    and r.status = 'open'
    and r.departs_at > now();
  update public.ride_outs r set status = 'cancelled', cancelled_at = now()
  where r.group_id = grp
    and r.leader_id = who
    and r.status = 'open'
    and r.departs_at > now();
  return null;
end;
$$;

create trigger group_members_leave_rides
  after update or delete on public.group_members
  for each row execute function private.group_members_leave_rides();

-- ---------- telling members ----------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined', 'group_ride',
  'group_reset', 'group_reset_kept', 'group_reset_restored',
  'report_actioned', 'report_dismissed'
));

-- As before (20261218235900_groups_admin.sql), and a group ride's notice stands while the ride is
-- open and ahead, and the rider is still in the group.
create or replace function private.notification_stands(entry public.notifications)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    entry.created_at > now() - interval '30 days'
    and (entry.actor_id is null or not private.blocks_between(entry.rider_id, entry.actor_id))
    and case entry.kind
      when 'friend_request' then exists (
        select 1 from public.kin_requests q
        where q.sender_id = entry.actor_id
          and q.recipient_id = entry.rider_id
          and q.status = 'pending'
          and q.created_at > now() - interval '30 days'
      )
      when 'friend_accepted' then private.are_kin(entry.rider_id, entry.actor_id)
      when 'ride_request' then exists (
        select 1
        from public.ride_members m
        join public.ride_outs r on r.id = m.ride_out_id
        where m.ride_out_id = entry.ride_out_id
          and m.user_id = entry.actor_id
          and m.status = 'requested'
          and r.status = 'open'
          and r.departs_at > now()
      )
      when 'staff_report_new' then exists (select 1 from private.staff s where s.user_id = entry.rider_id)
      when 'staff_review_asked' then exists (select 1 from private.staff s where s.user_id = entry.rider_id)
      when 'group_opening' then exists (
        select 1
        from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'member'
          and g.status = 'active'
          and g.pending_join_mode is not null
      )
      when 'group_invite' then exists (
        select 1
        from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'invited'
          and g.status = 'active'
      )
      when 'group_request' then exists (
        select 1 from public.group_members m
        where m.group_id = entry.group_id
          and m.rider_id = entry.actor_id
          and private.group_request_open(m)
      ) and exists (
        select 1 from public.group_members a
        where a.group_id = entry.group_id
          and a.rider_id = entry.rider_id
          and a.status = 'member'
          and a.role in ('owner', 'admin')
      )
      when 'group_ride' then exists (
        select 1
        from public.ride_outs r
        join public.group_members m on m.group_id = r.group_id
        where r.id = entry.ride_out_id
          and r.status = 'open'
          and r.departs_at > now()
          and m.rider_id = entry.rider_id
          and m.status = 'member'
      )
      when 'group_joined' then exists (
        select 1 from public.group_members m
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'member'
      )
      else true
    end
$$;

revoke all on function private.check_ride_choices(text, text, integer) from public, anon, authenticated;
revoke all on function public.post_ride_out(text, timestamptz, text, double precision, double precision,
  text, text, integer, boolean, text, text, timestamptz, uuid, text, uuid) from public, anon;
grant execute on function public.post_ride_out(text, timestamptz, text, double precision, double precision,
  text, text, integer, boolean, text, text, timestamptz, uuid, text, uuid) to authenticated;
revoke all on function public.group_ride_outs(uuid) from public, anon;
grant execute on function public.group_ride_outs(uuid) to authenticated;
revoke all on function private.group_members_leave_rides() from public, anon, authenticated;
