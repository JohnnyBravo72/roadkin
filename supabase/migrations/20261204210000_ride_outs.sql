-- M2.2: ride-out tables and read rules (RK-133, RK-146, RK-147, RK-100, RK-102).
-- docs/ARCHITECTURE.md §4–§6, PROJECT_PLAN.md M2 (decisions D–J, M).
--
-- A ride-out: a leader posts a destination, a departure time and a meeting point; other riders
-- ask to join (Kin on a Kin ride join at once). This migration adds the tables and who may READ
-- what. Writing (post, edit, cancel, request, leave, accept, decline) comes with M2.3: until
-- then no rider can write any of these tables.
--
-- Privacy:
--   - The meeting point is the pin the leader drops, never a live location. Only the leader and
--     joined riders see it (ride_meeting_points). Everyone else sees meeting_area: the point
--     snapped to the centre of a grid cell of about 2 km, set by the database. Distances for
--     the feed are measured from the area, so the exact point can't be found by searching from
--     several made-up positions.
--   - The feed takes the reader's position as an argument and stores nothing.
--   - Members before you join (decision J): riders who can see a ride but have not joined get
--     the number of joined riders and only the joined riders whose profiles they may see anyway
--     (public, or their Kin); the rest stay "+N riders", with no row and no id.
--
-- Who sees a ride-out (private.can_see_ride_out decides for every policy and function):
--   the leader             always (until the nightly cleanup, M2.10)
--   a rider with a member  until 12 h after departure, cancelled or not
--   row (requested, joined, declined, left)
--   the leader's Kin       open rides of any visibility, until 30 min after departure
--   any signed-in rider    open `nearby` and `everyone` rides, until 30 min after departure
--   not signed in          only public_ride_out(id): one open `everyone` ride, approximate,
--                          leader's first name only; rides are never listed
-- The exact meeting point: the leader, and joined riders until 12 h after departure.

-- ---------- the approximate area ----------
-- The centre of the grid cell around a point: cells are 0.018° of latitude (about 2 km) high and
-- as many degrees of longitude as make about 2 km at that cell's latitude. Every point in a cell
-- gets the same centre, at most about 1.42 km away (half the cell's diagonal).
create function private.meeting_area(exact extensions.geography)
returns extensions.geography
language sql
immutable
strict
set search_path = ''
as $$
  with point as (
    select
      extensions.st_y(exact::extensions.geometry) as lat,
      extensions.st_x(exact::extensions.geometry) as lng
  ),
  band as (
    select
      least(greatest((floor(point.lat / 0.018) + 0.5) * 0.018, -89.991), 89.991) as lat,
      point.lng
    from point
  ),
  cell as (
    select band.lat, band.lng, 0.018 / greatest(cos(radians(band.lat)), 0.05) as lng_step
    from band
  )
  select extensions.st_setsrid(
    extensions.st_makepoint(
      round(
        least(greatest((floor((cell.lng + 180) / cell.lng_step) + 0.5) * cell.lng_step - 180, -180), 180)::numeric,
        6
      )::double precision,
      round(cell.lat::numeric, 6)::double precision
    ),
    4326
  )::extensions.geography
  from cell
$$;

revoke all on function private.meeting_area(extensions.geography) from public, anon, authenticated;

-- ---------- tables ----------
create table public.ride_outs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  leader_id uuid not null references public.profiles (id) on delete cascade,
  destination_name text not null check (
    char_length(destination_name) between 1 and 80
    and destination_name = btrim(destination_name)
    and destination_name !~ '[[:cntrl:]]'
  ),
  -- Unused until routes (R2).
  destination extensions.geography(Point, 4326),
  -- Set only by the trigger on ride_meeting_points; null until the ride has a meeting point.
  meeting_area extensions.geography(Point, 4326),
  -- "Now … 14 days ahead" is checked by the functions that post and edit (M2.3).
  departs_at timestamptz not null,
  pace text not null default 'steady' check (pace in ('chill', 'steady', 'spirited')),
  -- Riders including the leader.
  max_riders smallint not null default 6 check (max_riders between 2 and 15),
  learners_welcome boolean not null default false,
  note text check (note is null or (char_length(note) between 1 and 280 and note = btrim(note))),
  visibility text not null default 'nearby' check (visibility in ('kin', 'nearby', 'everyone')),
  -- Full, started and past are worked out from the members and the time, never stored.
  status text not null default 'open' check (status in ('open', 'cancelled')),
  cancelled_at timestamptz,
  -- When departs_at or the meeting point last changed (RK-100); set by the M2.3 functions.
  plan_changed_at timestamptz,
  check ((status = 'cancelled') = (cancelled_at is not null))
);

comment on table public.ride_outs is
  'Ride-outs. Readable by riders who can see them (private.can_see_ride_out); written only by the ride-out functions (M2.3).';
comment on column public.ride_outs.meeting_area is
  'The meeting point snapped to a grid of about 2 km (private.meeting_area), set by a trigger. What riders who have not joined see.';

create index ride_outs_leader_idx on public.ride_outs (leader_id);
create index ride_outs_departs_idx on public.ride_outs (departs_at);
create index ride_outs_meeting_area_idx on public.ride_outs using gist (meeting_area);

-- The exact meeting point, in its own table so the plain read rule below guards it.
create table public.ride_meeting_points (
  ride_out_id uuid primary key references public.ride_outs (id) on delete cascade,
  meeting_name text not null check (
    char_length(meeting_name) between 1 and 80
    and meeting_name = btrim(meeting_name)
    and meeting_name !~ '[[:cntrl:]]'
  ),
  meeting_point extensions.geography(Point, 4326) not null,
  updated_at timestamptz not null default now()
);

comment on table public.ride_meeting_points is
  'Where a ride-out meets, exactly. Only its leader and joined riders read it.';

create table public.ride_members (
  ride_out_id uuid not null references public.ride_outs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- When the rider asked (or joined, for Kin who join at once).
  created_at timestamptz not null default now(),
  status text not null default 'requested'
    check (status in ('requested', 'joined', 'declined', 'left')),
  -- When the leader accepted or declined (or the Kin rider joined).
  decided_at timestamptz,
  -- The rider tapped "Got it" after the last plan change (RK-100).
  plan_confirmed_at timestamptz,
  primary key (ride_out_id, user_id)
);

comment on table public.ride_members is
  'Riders who asked to join, joined, were declined or left. The leader never has a row.';

create index ride_members_user_idx on public.ride_members (user_id);

-- ---------- triggers ----------
-- The approximate area follows the exact point.
create function private.set_ride_meeting_area()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.ride_outs
  set meeting_area = private.meeting_area(new.meeting_point)
  where id = new.ride_out_id;
  return null;
end;
$$;

create trigger ride_meeting_points_set_area
  after insert or update of meeting_point on public.ride_meeting_points
  for each row execute function private.set_ride_meeting_area();

create trigger ride_meeting_points_set_updated_at
  before update on public.ride_meeting_points
  for each row execute function private.set_updated_at();

-- A leader never joins their own ride.
create function private.check_ride_member()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.ride_outs r where r.id = new.ride_out_id and r.leader_id = new.user_id
  ) then
    raise exception 'the leader of a ride-out is not one of its members' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger ride_members_not_leader
  before insert or update of ride_out_id, user_id on public.ride_members
  for each row execute function private.check_ride_member();

revoke all on function private.set_ride_meeting_area() from public, anon, authenticated;
revoke all on function private.check_ride_member() from public, anon, authenticated;

-- ---------- who sees what (helpers) ----------
-- Each runs with the owner's rights and answers only about the signed-in rider. Riders may run
-- them because the read rules and the read functions call them.

-- Whether the signed-in rider can see this ride-out (see the table at the top).
create function private.can_see_ride_out(ride uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ride_outs r
    where r.id = ride
      and (
        r.leader_id = (select auth.uid())
        or (
          r.departs_at > now() - interval '12 hours'
          and exists (
            select 1 from public.ride_members m
            where m.ride_out_id = r.id and m.user_id = (select auth.uid())
          )
        )
        or (
          r.status = 'open'
          and r.departs_at > now() - interval '30 minutes'
          and (
            -- Any signed-in rider who still has a profile (decision D).
            (
              r.visibility in ('nearby', 'everyone')
              and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
            )
            -- The leader's accepted Kin.
            or exists (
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
$$;

-- Whether the signed-in rider leads this ride-out.
create function private.leads_ride_out(ride uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ride_outs r where r.id = ride and r.leader_id = (select auth.uid())
  )
$$;

-- Whether the signed-in rider has joined this ride-out and it left less than 12 h ago.
create function private.joined_ride_out(ride uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ride_outs r
    join public.ride_members m on m.ride_out_id = r.id
    where r.id = ride
      and m.user_id = (select auth.uid())
      and m.status = 'joined'
      and r.departs_at > now() - interval '12 hours'
  )
$$;

-- Whether the signed-in rider may see this ride-out's exact meeting point (decision F).
create function private.sees_meeting_point(ride uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.leads_ride_out(ride) or private.joined_ride_out(ride) $$;

-- How many riders have joined (the leader not counted), for riders who can see the ride.
create function private.ride_joined_count(ride uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.can_see_ride_out(ride) then (
      select count(*)::integer from public.ride_members m
      where m.ride_out_id = ride and m.status = 'joined'
    )
    else 0
  end
$$;

-- Whether ride-outs show the signed-in rider this rider's profile (decision I and the member
-- lists): the leader of a ride they can see; anyone with a member row on a ride they lead;
-- riders who have joined the same ride as them.
create function private.ride_shows_profile(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from public.ride_outs r
      where r.leader_id = rider and private.can_see_ride_out(r.id)
    )
    or exists (
      select 1
      from public.ride_members m
      join public.ride_outs r on r.id = m.ride_out_id
      where m.user_id = rider and r.leader_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.ride_members m
      join public.ride_members mine on mine.ride_out_id = m.ride_out_id
      where m.user_id = rider
        and m.status = 'joined'
        and mine.user_id = (select auth.uid())
        and private.joined_ride_out(m.ride_out_id)
    )
$$;

revoke all on function private.can_see_ride_out(uuid) from public, anon, authenticated;
revoke all on function private.leads_ride_out(uuid) from public, anon, authenticated;
revoke all on function private.joined_ride_out(uuid) from public, anon, authenticated;
revoke all on function private.sees_meeting_point(uuid) from public, anon, authenticated;
revoke all on function private.ride_joined_count(uuid) from public, anon, authenticated;
revoke all on function private.ride_shows_profile(uuid) from public, anon, authenticated;
grant execute on function private.can_see_ride_out(uuid) to authenticated;
grant execute on function private.leads_ride_out(uuid) to authenticated;
grant execute on function private.joined_ride_out(uuid) to authenticated;
grant execute on function private.sees_meeting_point(uuid) to authenticated;
grant execute on function private.ride_joined_count(uuid) to authenticated;
grant execute on function private.ride_shows_profile(uuid) to authenticated;

-- ---------- access ----------
alter table public.ride_outs enable row level security;
alter table public.ride_meeting_points enable row level security;
alter table public.ride_members enable row level security;

-- Read only: every write goes through the functions of M2.3.
revoke all on table public.ride_outs from public, anon, authenticated;
revoke all on table public.ride_meeting_points from public, anon, authenticated;
revoke all on table public.ride_members from public, anon, authenticated;
grant select on table public.ride_outs to authenticated;
grant select on table public.ride_meeting_points to authenticated;
grant select on table public.ride_members to authenticated;

create policy "Riders see the ride-outs they can see"
  on public.ride_outs
  for select
  to authenticated
  using (private.can_see_ride_out(id));

create policy "Leaders and joined riders see the meeting point"
  on public.ride_meeting_points
  for select
  to authenticated
  using (private.sees_meeting_point(ride_out_id));

create policy "Riders see their own ride-out requests"
  on public.ride_members
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Leaders see everyone who asked to join"
  on public.ride_members
  for select
  to authenticated
  using (private.leads_ride_out(ride_out_id));

create policy "Joined riders see who else has joined"
  on public.ride_members
  for select
  to authenticated
  using (status = 'joined' and private.joined_ride_out(ride_out_id));

-- Decision J: before joining, only the joined riders whose profiles the reader may see anyway
-- (the profiles read rules decide: public profiles, Kin). The rest are only counted.
create policy "Riders see joined riders whose profiles they can see"
  on public.ride_members
  for select
  to authenticated
  using (
    status = 'joined'
    and private.can_see_ride_out(ride_out_id)
    and exists (select 1 from public.profiles p where p.id = ride_members.user_id)
  );

-- Decision I and the member lists. The photo rule asks the profiles read rules, so the same
-- riders see the photo.
create policy "Riders see the profiles their ride-outs show them"
  on public.profiles
  for select
  to authenticated
  using (private.ride_shows_profile(id));

-- ---------- reading ----------
-- One ride-out as the app shows it. Columns the reader may not see are null: meeting_name and
-- meeting_lat/lng unless they lead or have joined; distance_km without a position.
create type public.ride_out_card as (
  id uuid,
  leader_id uuid,
  leader_name text,
  leader_avatar_path text,
  leader_bike_model text,
  -- The leader is the reader's accepted Kin.
  leader_is_kin boolean,
  destination_name text,
  departs_at timestamptz,
  pace text,
  max_riders smallint,
  -- Joined riders plus the leader.
  rider_count integer,
  learners_welcome boolean,
  note text,
  visibility text,
  status text,
  cancelled_at timestamptz,
  plan_changed_at timestamptz,
  area_lat double precision,
  area_lng double precision,
  -- From the reader's position to the approximate area, in whole km.
  distance_km integer,
  -- 'leader', the reader's member status, or null.
  my_role text,
  my_plan_confirmed_at timestamptz,
  meeting_name text,
  meeting_lat double precision,
  meeting_lng double precision
);

-- A position the reader sent, or null without one. Never stored.
create function private.reader_point(lat double precision, lng double precision)
returns extensions.geography
language plpgsql
immutable
set search_path = ''
as $$
begin
  if lat is null or lng is null then
    return null;
  end if;
  if not (lat between -90 and 90) or not (lng between -180 and 180) then
    raise exception 'lat must be between -90 and 90 and lng between -180 and 180'
      using errcode = '22023';
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
end;
$$;

-- The cards for these ride-outs. Runs with the reader's own rights: the read rules above decide
-- which rides, which meeting points and which profiles it sees.
create function private.ride_out_cards(ride_ids uuid[], lat double precision, lng double precision)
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
    p.bike_model,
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
    extensions.st_x(mp.meeting_point::extensions.geometry)
  from public.ride_outs r
  left join public.profiles p on p.id = r.leader_id
  left join public.ride_meeting_points mp on mp.ride_out_id = r.id
  left join public.ride_members m on m.ride_out_id = r.id and m.user_id = (select auth.uid())
  where r.id = any (ride_ids)
$$;

revoke all on function private.reader_point(double precision, double precision)
  from public, anon, authenticated;
revoke all on function private.ride_out_cards(uuid[], double precision, double precision)
  from public, anon, authenticated;
grant execute on function private.reader_point(double precision, double precision) to authenticated;
grant execute on function private.ride_out_cards(uuid[], double precision, double precision)
  to authenticated;

-- The feed (RK-146): open ride-outs that depart later or left less than 30 min ago. Rides led by
-- the reader's Kin first (wherever they meet), then the others whose approximate area is within
-- radius_km (1–100) of lat/lng; by departure. Not the reader's own rides. At most 100.
create function public.nearby_ride_outs(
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

-- One ride-out's page; no row when the reader can't see it. With lat/lng, distance_km too.
create function public.ride_out(
  ride_id uuid,
  lat double precision default null,
  lng double precision default null
)
returns setof public.ride_out_card
language sql
stable
rows 1
set search_path = ''
as $$ select * from private.ride_out_cards(array[ride_out.ride_id], ride_out.lat, ride_out.lng) $$;

-- Rides the reader leads (all of them, past and cancelled too, for "Ride again") and rides they
-- asked to join, joined, were declined from or left (until 12 h after departure).
create function public.my_ride_outs()
returns setof public.ride_out_card
language sql
stable
set search_path = ''
as $$
  select c.*
  from private.ride_out_cards(
    array(
      select r.id from public.ride_outs r where r.leader_id = (select auth.uid())
      union
      select m.ride_out_id from public.ride_members m where m.user_id = (select auth.uid())
    ),
    null,
    null
  ) c
  order by c.departs_at, c.id
$$;

-- The riders on a ride-out that the reader may see, with their public fields. The leader sees
-- everyone who asked; joined riders see all joined riders; anyone else who can see the ride sees
-- their own row and the joined riders whose profiles they may see (decision J): the rest count
-- toward rider_count only.
create function public.ride_out_members(ride_id uuid)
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
    p.bike_model,
    m.status,
    m.created_at,
    m.decided_at,
    m.plan_confirmed_at
  from public.ride_members m
  left join public.profiles p on p.id = m.user_id
  where m.ride_out_id = ride_out_members.ride_id
  order by m.created_at, m.user_id
$$;

-- The link preview for visitors who are not signed in (decision H): one open `everyone` ride,
-- approximate, with the leader's first name only (no photo, no motorcycle). Nothing for any
-- other ride, and no way to list rides.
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
  area_lng double precision
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    nullif(split_part(p.display_name, ' ', 1), ''),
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
    extensions.st_x(r.meeting_area::extensions.geometry)
  from public.ride_outs r
  join public.profiles p on p.id = r.leader_id
  where r.id = public_ride_out.ride_id
    and r.visibility = 'everyone'
    and r.status = 'open'
    and r.departs_at > now() - interval '30 minutes'
    and r.meeting_area is not null
$$;

revoke all on function public.nearby_ride_outs(double precision, double precision, integer)
  from public, anon;
revoke all on function public.ride_out(uuid, double precision, double precision) from public, anon;
revoke all on function public.my_ride_outs() from public, anon;
revoke all on function public.ride_out_members(uuid) from public, anon;
revoke all on function public.public_ride_out(uuid) from public;
grant execute on function public.nearby_ride_outs(double precision, double precision, integer)
  to authenticated;
grant execute on function public.ride_out(uuid, double precision, double precision) to authenticated;
grant execute on function public.my_ride_outs() to authenticated;
grant execute on function public.ride_out_members(uuid) to authenticated;
grant execute on function public.public_ride_out(uuid) to anon, authenticated;
