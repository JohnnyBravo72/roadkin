-- M5 task 2: short and long ride-outs, their planned end, and the bike for the ride (RK-133,
-- RK-170; D18, D63). docs/ARCHITECTURE.md §4 (ride_outs, ride_members) and §5 (Ride-outs).
--
--   ride_outs.kind         'short' (departs up to 14 days ahead) or 'long' (up to 60, D18)
--   ride_outs.returns_at   the planned end, optional (riding mode ends there from M6, D63):
--                          - short: after the departure and within 24 hours of it. The app offers
--                            "Back around 14:00" on the same day in the phone's time zone; the
--                            database learns riders' time zones only in M6, and riding mode stops
--                            at midnight anyway, so 24 hours is its bound.
--                          - long: the return date, on the departure's day or up to 14 days after
--                            it. The app sends the end of that day, so the bound is 15 days.
--                          Changing it is not a plan change: only the time and the meeting point
--                          are (RK-100).
--   ride_outs.leader_bike_id, ride_members.bike_id
--                          "Which bike today?" (RK-170): the bike picked for this ride, only for
--                          it; the main bike when none was picked; null for a rider without
--                          bikes. Set null when the bike is deleted: the ride then shows the
--                          rider's main bike, as before M5. Whoever sees the ride sees its bike
--                          (D38).
--
-- post_ride_out and request_to_join take the new values as optional trailing arguments, so a
-- caller that sends none posts a short ride or joins with the main bike, as before.
-- update_ride_out gets the whole form, so it takes all three without defaults: a default would
-- turn a long ride short on an edit that left it out. The cards return kind and returns_at, and
-- the cards and the member list show the bike picked for the ride.

-- ---------- columns ----------
alter table public.ride_outs
  add column kind text not null default 'short' check (kind in ('short', 'long')),
  add column returns_at timestamptz check (returns_at is null or returns_at > departs_at),
  add column leader_bike_id uuid references public.bikes (id) on delete set null;

alter table public.ride_members
  add column bike_id uuid references public.bikes (id) on delete set null;

-- Deleting a bike looks up the rides that name it.
create index ride_outs_leader_bike on public.ride_outs (leader_bike_id)
  where leader_bike_id is not null;
create index ride_members_bike on public.ride_members (bike_id) where bike_id is not null;

comment on column public.ride_outs.kind is
  'short: departs within 14 days; long: within 60 (D18).';
comment on column public.ride_outs.returns_at is
  'The planned end (D18, D63): short within 24 h of departure, long within 15 days.';
comment on column public.ride_outs.leader_bike_id is
  'The leader''s bike for this ride (RK-170); null: the main bike.';
comment on column public.ride_members.bike_id is
  'The rider''s bike for this ride (RK-170); null: the main bike.';

-- ---------- checks (private: only the functions below call them) ----------
-- Kind, departure and planned end. Replaces private.check_departure, which knew only short rides.
create function private.check_ride_times(kind text, departs_at timestamptz, returns_at timestamptz)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if check_ride_times.kind is null or check_ride_times.kind not in ('short', 'long') then
    raise exception 'ride_out.kind' using errcode = '22023';
  end if;
  if check_ride_times.departs_at is null
     or check_ride_times.departs_at <= now()
     or check_ride_times.departs_at > now()
        + (case check_ride_times.kind when 'long' then interval '60 days' else interval '14 days' end)
  then
    raise exception 'ride_out.departs_at' using errcode = '22023';
  end if;
  if check_ride_times.returns_at is not null and (
    check_ride_times.returns_at <= check_ride_times.departs_at
    or check_ride_times.returns_at > check_ride_times.departs_at
       + (case check_ride_times.kind when 'long' then interval '15 days' else interval '24 hours' end)
  ) then
    raise exception 'ride_out.returns_at' using errcode = '22023';
  end if;
end;
$$;

-- The bike a rider takes on a ride: the one picked, which must be theirs ('ride_out.bike'
-- otherwise, also for a bike deleted meanwhile), or without one their main bike, or null.
create function private.ride_bike(rider uuid, bike uuid)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  found_bike uuid;
begin
  if ride_bike.bike is null then
    select b.id into found_bike from public.bikes b
    where b.owner_id = ride_bike.rider and b.is_main;
    return found_bike;
  end if;
  select b.id into found_bike from public.bikes b
  where b.id = ride_bike.bike and b.owner_id = ride_bike.rider;
  if found_bike is null then
    raise exception 'ride_out.bike' using errcode = '22023';
  end if;
  return found_bike;
end;
$$;

revoke all on function private.check_ride_times(text, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function private.ride_bike(uuid, uuid) from public, anon, authenticated;

-- ---------- the leader ----------
drop function public.post_ride_out(text, timestamptz, text, double precision, double precision,
  text, text, integer, boolean, text);

-- Posts a ride-out and its meeting point. Returns the ride's id. As in
-- 20261204220000_ride_out_writes.sql, with the kind, the planned end and the bike.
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
  bike_id uuid default null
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
    kind, returns_at, leader_bike_id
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
    ride_bike
  )
  returning public.ride_outs.id into new_ride;

  insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
  values (new_ride, place_name, place);

  return new_ride;
end;
$$;

drop function public.update_ride_out(uuid, text, timestamptz, text, text, integer, boolean, text);

-- Edits a ride-out until departure; the app sends the whole form. As in
-- 20261204220000_ride_out_writes.sql, with the kind, the planned end and the leader's bike (null:
-- the main bike). Changing the departure time is a plan change; the planned end is not.
create function public.update_ride_out(
  ride_id uuid,
  destination_name text,
  departs_at timestamptz,
  visibility text,
  pace text,
  max_riders integer,
  learners_welcome boolean,
  note text,
  kind text,
  returns_at timestamptz,
  bike_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
  new_destination text;
  clean_note text;
  ride_bike uuid;
begin
  select * into ride from public.ride_outs r
  where r.id = update_ride_out.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() then
    raise exception 'ride_out.closed' using errcode = '55000';
  end if;

  new_destination := private.ride_text(update_ride_out.destination_name, 'destination', 80);
  clean_note := private.ride_note(update_ride_out.note);
  perform private.check_ride_times(update_ride_out.kind, update_ride_out.departs_at, update_ride_out.returns_at);
  perform private.check_ride_choices(update_ride_out.visibility, update_ride_out.pace, update_ride_out.max_riders);
  if update_ride_out.max_riders < private.ride_joined_now(ride.id) + 1 then
    raise exception 'ride_out.max_riders_below_joined' using errcode = '22023';
  end if;
  ride_bike := private.ride_bike(me, update_ride_out.bike_id);

  -- Narrowing the visibility removes no one: riders with a member row keep seeing the ride.
  update public.ride_outs r set
    destination_name = new_destination,
    departs_at = update_ride_out.departs_at,
    visibility = update_ride_out.visibility,
    pace = update_ride_out.pace,
    max_riders = update_ride_out.max_riders,
    learners_welcome = coalesce(update_ride_out.learners_welcome, false),
    note = clean_note,
    kind = update_ride_out.kind,
    returns_at = update_ride_out.returns_at,
    leader_bike_id = ride_bike
  where r.id = ride.id;

  if update_ride_out.departs_at is distinct from ride.departs_at then
    perform private.mark_plan_changed(ride.id);
  end if;
end;
$$;

drop function private.check_departure(timestamptz);

-- ---------- other riders ----------
drop function public.request_to_join(uuid);

-- Asks to join, or joins, with the rider's bike for this ride (null: the main bike). As in
-- 20261205100000_kin_requests.sql: blocks are checked again once the ride is locked. Answers
-- 'joined', 'requested', 'already' (the bike stays as it was), 'declined', 'full', 'own' or
-- 'closed'; a bike that isn't the rider's raises 'ride_out.bike'.
create function public.request_to_join(ride_id uuid, bike_id uuid default null)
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

  if ride.visibility = 'kin' and private.are_kin(me, ride.leader_id) then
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

revoke all on function public.post_ride_out(text, timestamptz, text, double precision,
  double precision, text, text, integer, boolean, text, text, timestamptz, uuid) from public, anon;
revoke all on function public.update_ride_out(uuid, text, timestamptz, text, text, integer,
  boolean, text, text, timestamptz, uuid) from public, anon;
revoke all on function public.request_to_join(uuid, uuid) from public, anon;
grant execute on function public.post_ride_out(text, timestamptz, text, double precision,
  double precision, text, text, integer, boolean, text, text, timestamptz, uuid) to authenticated;
grant execute on function public.update_ride_out(uuid, text, timestamptz, text, text, integer,
  boolean, text, text, timestamptz, uuid) to authenticated;
grant execute on function public.request_to_join(uuid, uuid) to authenticated;

-- ---------- reading ----------
alter type public.ride_out_card
  add attribute kind text,
  add attribute returns_at timestamptz;

-- As in 20261208120000_bikes.sql, with the leader's bike for this ride, kind and returns_at.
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
    case when p.id is not null then private.bike_label(r.leader_id, r.leader_bike_id) end,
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

-- As in 20261208120000_bikes.sql, with each rider's bike for this ride.
create or replace function public.ride_out_members(ride_id uuid)
returns table (
  rider_id uuid,
  display_name text,
  avatar_path text,
  bike_model text,
  status text,
  requested_at timestamptz,
  decided_at timestamptz,
  plan_confirmed_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select
    m.user_id,
    p.display_name,
    p.avatar_path,
    case when p.id is not null then private.bike_label(m.user_id, m.bike_id) end,
    m.status,
    m.created_at,
    m.decided_at,
    m.plan_confirmed_at
  from public.ride_members m
  left join public.profiles p on p.id = m.user_id
  where m.ride_out_id = ride_out_members.ride_id
  order by m.created_at, m.user_id
$$;
