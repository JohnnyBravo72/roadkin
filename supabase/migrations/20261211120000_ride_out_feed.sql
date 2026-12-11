-- M5 task 3: the feed, a ride's page and joining (RK-146, RK-147; D38 and decision H changed on
-- 11 Dec 2026, D68). docs/ARCHITECTURE.md §5 Ride-outs, PROJECT_PLAN.md M5 task 3.
--
-- Distances stay as they are: the feed and a ride's page measure "≈ N km away" and the radius
-- from meeting_area (the pin snapped to a cell of about 2 km, 20261204210000_ride_outs.sql), for
-- members too, so no choice of made-up positions finds the exact pin. ride_out_feed.test.sql
-- checks it.
--
-- What changes:
--   - A rider's bike on a ride (the leader's on the card, each member's in the rider list) now
--     follows that rider's Privacy › My bikes (private.can_see_bikes), as everywhere else. Until
--     now a ride showed it to whoever saw the ride.
--   - The rider list says which riders are already the reader's friends (is_kin), so the app
--     offers "Add friend" on the others. Sending the request keeps its own rules.
--   - The link preview for signed-out visitors carries the leader's first name only when the
--     leader is findable by name (findable_by = 'everyone'); otherwise null, and the app says
--     "a RoadKin rider". It also gains the ride's kind and planned end, which every card shows.

-- ---------- the cards ----------
-- As in 20261211100000_ride_out_kinds.sql; the leader's bike only where My bikes allows it.
create or replace function private.ride_out_cards(ride_ids uuid[], lat double precision, lng double precision)
returns setof public.ride_out_card
language sql
stable
set search_path = ''
as $$
  select
    r.id,
    r.leader_id,
    p.display_name,
    p.avatar_path,
    case
      when p.id is not null and private.can_see_bikes(r.leader_id)
        then private.bike_label(r.leader_id, r.leader_bike_id)
    end,
    exists (
      select 1 from public.kin_links k
      where k.status = 'accepted'
        and (
          (k.requester_id = r.leader_id and k.addressee_id = (select auth.uid()))
          or (k.addressee_id = r.leader_id and k.requester_id = (select auth.uid()))
        )
    ),
    r.destination_name,
    r.departs_at,
    r.pace,
    r.max_riders,
    private.ride_joined_count(r.id) + 1,
    r.learners_welcome,
    r.note,
    r.visibility,
    r.status,
    r.cancelled_at,
    r.plan_changed_at,
    extensions.st_y(r.meeting_area::extensions.geometry),
    extensions.st_x(r.meeting_area::extensions.geometry),
    round(extensions.st_distance(r.meeting_area, private.reader_point(lat, lng)) / 1000)::integer,
    case when r.leader_id = (select auth.uid()) then 'leader' else m.status end,
    m.plan_confirmed_at,
    mp.meeting_name,
    extensions.st_y(mp.meeting_point::extensions.geometry),
    extensions.st_x(mp.meeting_point::extensions.geometry),
    r.kind,
    r.returns_at
  from public.ride_outs r
  left join public.profiles p on p.id = r.leader_id
  left join public.ride_meeting_points mp on mp.ride_out_id = r.id
  left join public.ride_members m on m.ride_out_id = r.id and m.user_id = (select auth.uid())
  where r.id = any (ride_ids)
$$;

-- ---------- the rider list ----------
-- As in 20261211100000_ride_out_kinds.sql, with each bike only where My bikes allows it and
-- whether the rider is already the reader's friend. A new column changes the result type, so
-- the function is made anew.
drop function public.ride_out_members(uuid);

create function public.ride_out_members(ride_id uuid)
returns table (
  rider_id uuid,
  display_name text,
  avatar_path text,
  bike_model text,
  status text,
  requested_at timestamptz,
  decided_at timestamptz,
  plan_confirmed_at timestamptz,
  is_kin boolean
)
language sql
stable
set search_path = ''
as $$
  select
    m.user_id,
    p.display_name,
    p.avatar_path,
    case
      when p.id is not null and private.can_see_bikes(m.user_id)
        then private.bike_label(m.user_id, m.bike_id)
    end,
    m.status,
    m.created_at,
    m.decided_at,
    m.plan_confirmed_at,
    exists (
      select 1 from public.kin_links k
      where k.status = 'accepted'
        and (
          (k.requester_id = m.user_id and k.addressee_id = (select auth.uid()))
          or (k.addressee_id = m.user_id and k.requester_id = (select auth.uid()))
        )
    )
  from public.ride_members m
  left join public.profiles p on p.id = m.user_id
  where m.ride_out_id = ride_out_members.ride_id
  order by m.created_at, m.user_id
$$;

revoke all on function public.ride_out_members(uuid) from public, anon;
grant execute on function public.ride_out_members(uuid) to authenticated;

-- ---------- the link preview ----------
-- As in 20261204210000_ride_outs.sql (decision H), but the first name only for a leader who is
-- findable by name, and with kind and returns_at.
drop function public.public_ride_out(uuid);

create function public.public_ride_out(ride_id uuid)
returns table (
  id uuid,
  leader_first_name text,
  destination_name text,
  departs_at timestamptz,
  pace text,
  max_riders smallint,
  rider_count integer,
  learners_welcome boolean,
  note text,
  area_lat double precision,
  area_lng double precision,
  kind text,
  returns_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    case
      when p.findable_by = 'everyone' then nullif(split_part(p.display_name, ' ', 1), '')
    end,
    r.destination_name,
    r.departs_at,
    r.pace,
    r.max_riders,
    (
      select count(*)::integer from public.ride_members m
      where m.ride_out_id = r.id and m.status = 'joined'
    ) + 1,
    r.learners_welcome,
    r.note,
    extensions.st_y(r.meeting_area::extensions.geometry),
    extensions.st_x(r.meeting_area::extensions.geometry),
    r.kind,
    r.returns_at
  from public.ride_outs r
  join public.profiles p on p.id = r.leader_id
  where r.id = public_ride_out.ride_id
    and r.visibility = 'everyone'
    and r.status = 'open'
    and r.departs_at > now() - interval '30 minutes'
    and r.meeting_area is not null
$$;

revoke all on function public.public_ride_out(uuid) from public;
grant execute on function public.public_ride_out(uuid) to anon, authenticated;
