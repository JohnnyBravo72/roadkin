-- M8 task 5: ride privacy (RK-207, RK-208; D23, D38, D50, D95). docs/ARCHITECTURE.md §4, Rides.
--
-- Friends see a rider's recorded rides only when the rider chooses so (Privacy › My rides, "Only me"
-- by default): the date, km, the bike (as My bikes allows) and, while it is kept, the route. Never a
-- time: with the km it gives the average speed (D50). The route comes without its first and last
-- 500 m unless the rider turns that off, and a ride shows from the day after it ended, so it never
-- tells where the rider is now. Nobody else reads them, staff included.

-- ---------- Privacy › My rides, and Hide ride start and end near home ----------
alter table public.profiles
  add column rides_visibility text not null default 'nobody'
    check (rides_visibility in ('nobody', 'kin')),
  add column hide_ride_ends boolean not null default true;

comment on column public.profiles.rides_visibility is
  'Privacy › My rides (RK-208, D38): nobody (only the rider) or kin (friends). Private: the owner '
  'reads it through my_profile() and updates it directly.';
comment on column public.profiles.hide_ride_ends is
  'Privacy › Hide ride start and end near home (RK-207): others get routes without their first and '
  'last 500 m. Private, as above.';

grant update (rides_visibility, hide_ride_ends) on table public.profiles to authenticated;

-- ---------- who ----------
-- Whether the reader may see this rider's rides: a friend the rider lets, never across a block.
-- The rider's own rides are read from the table.
create function private.can_see_rides(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = can_see_rides.rider
      and p.rides_visibility = 'kin'
      and private.are_kin((select auth.uid()), can_see_rides.rider)
      and not exists (
        select 1 from public.rider_blocks rb
        where (rb.blocker_id = can_see_rides.rider and rb.blocked_id = (select auth.uid()))
           or (rb.blocker_id = (select auth.uid()) and rb.blocked_id = can_see_rides.rider)
      )
  )
$$;

-- A ride shows to friends from the day after it ended, by the rider's clock: a route that ends today
-- would tell where the rider is.
create function private.ride_is_past(ride public.rides)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select ride.status = 'done'
    and (ride.ended_at at time zone private.rider_time_zone(ride.rider_id))::date
        < (now() at time zone private.rider_time_zone(ride.rider_id))::date
$$;

-- ---------- the route others get ----------
-- The recorded pieces as [[[lng, lat], …], …], or null when there is nothing to show. With hide, only
-- the points at least 500 recorded metres from both ends (a little more is hidden, never less), and
-- nothing of a ride under 1.5 km. The line is simplified (about 5 m): the points were recorded at
-- regular times, so how far apart they are would give the speed (RK-150).
create function private.shared_track(track extensions.geography, hide boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with points as (
    select d.path[1] as piece, d.path[2] as place, d.geom
    from extensions.st_dumppoints(shared_track.track::extensions.geometry) d
  ),
  steps as (
    select p.*,
      coalesce(extensions.st_distance(
        (lag(p.geom) over (partition by p.piece order by p.place))::extensions.geography,
        p.geom::extensions.geography
      ), 0) as metres
    from points p
  ),
  along as (
    select s.*, sum(s.metres) over (order by s.piece, s.place) as at
    from steps s
  ),
  whole as (
    select max(a.at) as metres from along a
  ),
  lines as (
    select a.piece,
      extensions.st_simplify(extensions.st_makeline(a.geom order by a.place), 0.00005, true) as geom
    from along a
    cross join whole w
    -- Anything but a clear "off" hides.
    where shared_track.hide is false
       or (w.metres >= 1500 and a.at >= 500 and a.at <= w.metres - 500)
    group by a.piece
    having count(*) > 1
  )
  select extensions.st_asgeojson(
    extensions.st_multi(extensions.st_collect(l.geom order by l.piece)), 5
  )::jsonb -> 'coordinates'
  from lines l
$$;

-- ---------- for the friend's page ----------
-- A friend's rides, newest first, 30 at a time. Nothing when the reader may not see them: the same
-- answer as for a rider without rides.
create function public.rider_rides(rider uuid, skip integer default 0)
returns table (ride_id uuid, rode_on date, distance_m integer, bike text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
    (r.started_at at time zone private.rider_time_zone(r.rider_id))::date,
    r.distance_m,
    case when r.bike_id is not null and private.can_see_bikes(r.rider_id)
      then private.bike_label(r.rider_id, r.bike_id) end
  from public.rides r
  where r.rider_id = rider_rides.rider
    and private.can_see_rides(rider_rides.rider)
    and private.ride_is_past(r)
  order by r.started_at desc, r.id
  limit 30 offset greatest(coalesce(rider_rides.skip, 0), 0)
$$;

-- One of them, with its route while that is kept.
create function public.rider_ride(ride uuid)
returns table (rider_id uuid, rode_on date, distance_m integer, bike text, track jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rider_id,
    (r.started_at at time zone private.rider_time_zone(r.rider_id))::date,
    r.distance_m,
    case when r.bike_id is not null and private.can_see_bikes(r.rider_id)
      then private.bike_label(r.rider_id, r.bike_id) end,
    case when r.track_until > now() then private.shared_track(r.track, p.hide_ride_ends) end
  from public.rides r
  join public.profiles p on p.id = r.rider_id
  where r.id = rider_ride.ride
    and private.can_see_rides(r.rider_id)
    and private.ride_is_past(r)
$$;

comment on table public.rides is
  'Recorded rides (M8, RK-109). Read by the owner only; friends the rider lets get date, km, bike and a shortened route through rider_rides and rider_ride (RK-208). Written by start_ride, finish_ride and discard_ride. No speed column of any kind (RK-150). Track and gaps go after 30 days (D23).';

revoke all on function private.can_see_rides(uuid) from public, anon, authenticated;
revoke all on function private.ride_is_past(public.rides) from public, anon, authenticated;
revoke all on function private.shared_track(extensions.geography, boolean) from public, anon, authenticated;
revoke all on function public.rider_rides(uuid, integer) from public, anon;
revoke all on function public.rider_ride(uuid) from public, anon;
grant execute on function public.rider_rides(uuid, integer) to authenticated;
grant execute on function public.rider_ride(uuid) to authenticated;
