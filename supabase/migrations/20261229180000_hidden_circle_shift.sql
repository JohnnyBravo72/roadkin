-- M8 (RK-207, D95): the hidden area around home gets a middle that isn't home (project owner,
-- 29 Dec 2026). docs/ARCHITECTURE.md §4, Rides.
--
-- Friends get a rider's routes without anything near their start or end. Hidden as a circle around
-- the very spot, several routes cut off on different sides show where its middle is: home. So the
-- circle moves by a secret amount, 100 to 250 m in any direction, the same for all of a rider's
-- rides: a new one each time would average out to home again. The circle is 760 m instead of 510, so
-- the start and the end always stay more than 500 m inside, whichever way it moved. That size is the
-- same for everyone, or it would tell how far the circle moved.

-- ---------- the secret ----------
-- Each value from gen_random_uuid(), a strong random source; random() can be guessed.
create function private.secret_fraction()
returns double precision
language sql
volatile
set search_path = ''
as $$
  select ('x' || left(gen_random_uuid()::text, 8))::bit(32)::bigint::double precision / 4294967296
$$;

create table private.ride_circle_shifts (
  rider_id uuid primary key references public.profiles (id) on delete cascade,
  -- Spread evenly over the ring, not crowded at its inner edge.
  metres double precision not null
    default sqrt(100.0 ^ 2 + private.secret_fraction() * (250.0 ^ 2 - 100.0 ^ 2))
    check (metres between 100 and 250),
  -- From north, clockwise, in radians.
  direction double precision not null
    default 2 * pi() * private.secret_fraction()
    check (direction >= 0 and direction < 2 * pi())
);

alter table private.ride_circle_shifts enable row level security;
revoke all on table private.ride_circle_shifts from public, anon, authenticated, service_role;

comment on table private.ride_circle_shifts is
  'How far and which way the hidden circle around a ride''s start and end is moved (RK-207). A '
  'secret: with it and a few routes, home could be worked out. No policy, no grant and no function '
  'gives it to anyone, staff included; never shown, logged or exported. Never changed, or old '
  'and new circles together would give home away.';

insert into private.ride_circle_shifts (rider_id) select id from public.profiles;

create function private.add_ride_circle_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.ride_circle_shifts (rider_id) values (new.id);
  return new;
end
$$;

create trigger add_ride_circle_shift after insert on public.profiles
  for each row execute function private.add_ride_circle_shift();

-- ---------- the route others get ----------
-- As before (20261229150000_ride_privacy.sql), with the two circles moved. Without a shift, which no
-- rider should lack, nothing shows.
create function private.shared_track(
  track extensions.geography, hide boolean, shift_metres double precision, shift_direction double precision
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
  ends as (
    select max(a.at) as metres,
      (array_agg(a.geom order by a.piece, a.place))[1]::extensions.geography as first,
      (array_agg(a.geom order by a.piece desc, a.place desc))[1]::extensions.geography as last
    from along a
  ),
  whole as (
    select e.metres,
      extensions.st_project(e.first, shared_track.shift_metres, shared_track.shift_direction) as first_middle,
      extensions.st_project(e.last, shared_track.shift_metres, shared_track.shift_direction) as last_middle
    from ends e
  ),
  judged as (
    select a.piece, a.place, a.geom, a.before,
      -- Anything but a clear "off" hides.
      shared_track.hide is false or (
        w.metres >= 1500 and a.at >= 500 and a.at <= w.metres - 500
        and not extensions.st_dwithin(a.geom::extensions.geography, w.first_middle, 760)
        and not extensions.st_dwithin(a.geom::extensions.geography, w.last_middle, 760)
      ) as shown,
      shared_track.hide is false or (
        not extensions.st_dwithin(
          extensions.st_makeline(a.before, a.geom)::extensions.geography, w.first_middle, 760)
        and not extensions.st_dwithin(
          extensions.st_makeline(a.before, a.geom)::extensions.geography, w.last_middle, 760)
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
    case when r.track_until > now()
      then private.shared_track(r.track, p.hide_ride_ends, s.metres, s.direction) end
  from public.rides r
  join public.profiles p on p.id = r.rider_id
  left join private.ride_circle_shifts s on s.rider_id = r.rider_id
  where r.id = rider_ride.ride
    and private.can_see_rides(r.rider_id)
    and private.ride_is_past(r)
$$;

drop function private.shared_track(extensions.geography, boolean);

comment on column public.profiles.hide_ride_ends is
  'Privacy › Hide ride start and end near home (RK-207): others get routes without anything within '
  '500 m of their start or end; the circle hidden is larger, and its middle isn''t the spot '
  '(private.ride_circle_shifts). Private, as above.';

revoke all on function private.secret_fraction() from public, anon, authenticated;
revoke all on function private.add_ride_circle_shift() from public, anon, authenticated;
revoke all on function private.shared_track(extensions.geography, boolean, double precision, double precision)
  from public, anon, authenticated;
