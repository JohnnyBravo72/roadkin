-- M8 (RK-207, D95): the hidden circle moves differently at every place (project owner, 29 Dec 2026).
-- docs/ARCHITECTURE.md §4, Rides.
--
-- 20261229180000 moved the circle by one secret amount per rider. A friend who knows where one ride
-- really began (a shared meeting point) could read that amount off it, and take it away from the
-- circle around home. Now the amount depends on the place too: the same spot always gets the same
-- one, so rides from home give nothing to average; another place gets one that says nothing about it.
--
-- It changes smoothly over the map, with no lines: with squares, a home near one's edge would get two
-- circles. Within 50 m it changes little, and from about 500 m on two places have nothing in common.
-- Nothing about places is stored, only one secret key per rider.

create table private.ride_circle_keys (
  rider_id uuid primary key references public.profiles (id) on delete cascade,
  -- 244 random bits from gen_random_uuid(), a strong random source.
  key bytea not null default uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())
    check (length(key) = 32)
);

alter table private.ride_circle_keys enable row level security;
revoke all on table private.ride_circle_keys from public, anon, authenticated, service_role;

comment on table private.ride_circle_keys is
  'Moves the hidden circle around a ride''s start and end (RK-207, private.circle_middle). A secret: '
  'with it and a few routes, home could be worked out. No policy, no grant and no function gives it '
  'to anyone, staff included; never shown, logged or exported. Never changed, or old and new '
  'circles together would give home away.';

insert into private.ride_circle_keys (rider_id) select id from public.profiles;

create or replace function private.add_ride_circle_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.ride_circle_keys (rider_id) values (new.id);
  return new;
end
$$;

-- The middle of the circle hidden around this spot: 100 to 250 m from it, in any direction. Every
-- 2 km (about; 1/30° of longitude) the key gives a random direction, of three full turns, and a
-- random distance; between them both change smoothly. Without a key: null, and nothing shows.
create function private.circle_middle(spot extensions.geography, key bytea)
returns extensions.geography
language sql
stable
set search_path = ''
as $$
  with at as (
    select extensions.st_x(spot::extensions.geometry) * 30.0 as x,
      extensions.st_y(spot::extensions.geometry) * 55.6 as y
  ),
  cell as (
    select floor(a.x)::int as i, floor(a.y)::int as j, a.x - floor(a.x) as u, a.y - floor(a.y) as v
    from at a
  ),
  corners as (
    select
      sha256(circle_middle.key || convert_to((c.i + di) || ':' || (c.j + dj), 'UTF8')) as hash,
      case di when 0 then 1 - s.u else s.u end * case dj when 0 then 1 - s.v else s.v end as weight
    from cell c
    cross join lateral (
      select c.u * c.u * (3 - 2 * c.u) as u, c.v * c.v * (3 - 2 * c.v) as v
    ) s
    cross join generate_series(0, 1) di
    cross join generate_series(0, 1) dj
  ),
  secret as (
    select
      sum(c.weight * ('x' || encode(substr(c.hash, 1, 4), 'hex'))::bit(32)::bigint)::double precision
        / 4294967296 as turn,
      sum(c.weight * ('x' || encode(substr(c.hash, 5, 4), 'hex'))::bit(32)::bigint)::double precision
        / 4294967296 as far
    from corners c
  )
  select extensions.st_project(
    circle_middle.spot,
    -- Spread evenly over the ring, not crowded at its inner edge.
    sqrt(100.0 ^ 2 + s.far * (250.0 ^ 2 - 100.0 ^ 2)::double precision),
    6 * pi() * s.turn
  )
  from secret s
$$;

-- ---------- the route others get ----------
-- As before, with the two circles' middles given.
create function private.shared_track(
  track extensions.geography, hide boolean, first_middle extensions.geography, last_middle extensions.geography
)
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
    select max(a.at) as metres from along a
  ),
  judged as (
    select a.piece, a.place, a.geom, a.before,
      -- Anything but a clear "off" hides.
      shared_track.hide is false or (
        w.metres >= 1500 and a.at >= 500 and a.at <= w.metres - 500
        and not extensions.st_dwithin(a.geom::extensions.geography, shared_track.first_middle, 760)
        and not extensions.st_dwithin(a.geom::extensions.geography, shared_track.last_middle, 760)
      ) as shown,
      shared_track.hide is false or (
        not extensions.st_dwithin(
          extensions.st_makeline(a.before, a.geom)::extensions.geography, shared_track.first_middle, 760)
        and not extensions.st_dwithin(
          extensions.st_makeline(a.before, a.geom)::extensions.geography, shared_track.last_middle, 760)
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

create or replace function public.rider_ride(ride uuid)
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
    case when r.track_until > now() then private.shared_track(
      r.track, p.hide_ride_ends,
      private.circle_middle(
        extensions.st_startpoint(extensions.st_geometryn(t.line, 1))::extensions.geography, k.key),
      private.circle_middle(
        extensions.st_endpoint(
          extensions.st_geometryn(t.line, extensions.st_numgeometries(t.line)))::extensions.geography, k.key)
    ) end
  from public.rides r
  join public.profiles p on p.id = r.rider_id
  left join private.ride_circle_keys k on k.rider_id = r.rider_id
  cross join lateral (select r.track::extensions.geometry as line) t
  where r.id = rider_ride.ride
    and private.can_see_rides(r.rider_id)
    and private.ride_is_past(r)
$$;

-- The route's older version, with one shift per rider. Its table (private.ride_circle_shifts, random
-- numbers only, with private.secret_fraction()) is no longer read or written; it holds rows, so a
-- later migration drops it once the project owner agrees.
drop function private.shared_track(extensions.geography, boolean, double precision, double precision);
comment on table private.ride_circle_shifts is
  'No longer used (20261229200000): private.ride_circle_keys replaced it. To be dropped.';

comment on column public.profiles.hide_ride_ends is
  'Privacy › Hide ride start and end near home (RK-207): others get routes without anything within '
  '500 m of their start or end; the circle hidden is larger, and its middle isn''t the spot '
  '(private.circle_middle). Private, as above.';

revoke all on function private.circle_middle(extensions.geography, bytea) from public, anon, authenticated;
revoke all on function private.shared_track(extensions.geography, boolean, extensions.geography, extensions.geography)
  from public, anon, authenticated;
