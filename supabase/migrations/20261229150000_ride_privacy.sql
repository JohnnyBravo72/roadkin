-- M8 task 5: ride privacy (RK-207, RK-208; D23, D38, D50, D95). docs/ARCHITECTURE.md §4, Rides.
--
-- Friends see a rider's recorded rides only when the rider chooses so (Privacy › My rides, "Only me"
-- by default): the date, km, the bike (as My bikes allows) and, while it is kept, the route. Never a
-- time: with the km it gives the average speed (D50). The route comes without anything within
-- 500 m of its start or end unless the rider turns that off, and a ride shows from the day after it
-- ended, so it never tells where the rider is now. Nobody else reads them, staff included.

-- ---------- Privacy › My rides, and Hide ride start and end near home ----------
alter table public.profiles
  add column rides_visibility text not null default 'nobody'
    check (rides_visibility in ('nobody', 'kin')),
  add column hide_ride_ends boolean not null default true;

comment on column public.profiles.rides_visibility is
  'Privacy › My rides (RK-208, D38): nobody (only the rider) or kin (friends). Private: the owner '
  'reads it through my_profile() and updates it directly.';
comment on column public.profiles.hide_ride_ends is
  'Privacy › Hide ride start and end near home (RK-207): others get routes without anything within '
  '500 m of their start or end. Private, as above.';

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
-- The recorded pieces as [[[lng, lat], …], …], or null when there is nothing to show. With hide:
--   - nothing within 500 m in a straight line of the start or the end, wherever it comes in the ride
--     (one that passes home halfway, a loop around the neighbourhood);
--   - nothing of the first and last 500 recorded metres (after a gap these can lie further away);
--   - nothing at all of a ride under 1.5 km.
-- What is hidden splits the line: joining its two sides would draw a line past home. A step between
-- two points outside the circle that cuts through it is left out too. The line is simplified (about
-- 5 m): the points were recorded at regular times, so how far apart they are would give the speed
-- (RK-150). The circle is 510 m, so simplifying never brings the line inside 500.
create function private.shared_track(track extensions.geography, hide boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with points as (
    select d.path[1] as piece, d.path[2] as place, d.geom,
      lag(d.geom) over (partition by d.path[1] order by d.path[2]) as before
    from extensions.st_dumppoints(shared_track.track::extensions.geometry) d
  ),
  along as (
    select p.*,
      sum(coalesce(extensions.st_distance(p.before::extensions.geography, p.geom::extensions.geography), 0))
        over (order by p.piece, p.place) as at
    from points p
  ),
  whole as (
    select max(a.at) as metres,
      extensions.st_collect(
        (array_agg(a.geom order by a.piece, a.place))[1],
        (array_agg(a.geom order by a.piece desc, a.place desc))[1]
      )::extensions.geography as ends
    from along a
  ),
  judged as (
    select a.piece, a.place, a.geom, a.before,
      -- Anything but a clear "off" hides.
      shared_track.hide is false or (
        w.metres >= 1500 and a.at >= 500 and a.at <= w.metres - 500
        and not extensions.st_dwithin(a.geom::extensions.geography, w.ends, 510)
      ) as shown,
      shared_track.hide is false or not extensions.st_dwithin(
        extensions.st_makeline(a.before, a.geom)::extensions.geography, w.ends, 510
      ) as step_shown
    from along a
    cross join whole w
  ),
  parts as (
    select j.*,
      -- A new part at every piece's first point and after everything hidden.
      sum(case when j.shown and j.step_shown and j.before is not null then 0 else 1 end)
        over (order by j.piece, j.place) as part
    from judged j
  ),
  lines as (
    select p.part,
      extensions.st_simplify(extensions.st_makeline(p.geom order by p.piece, p.place), 0.00005, true) as geom
    from parts p
    where p.shown
    group by p.part
    having count(*) > 1
  )
  select extensions.st_asgeojson(
    extensions.st_multi(extensions.st_collect(l.geom order by l.part)), 5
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
