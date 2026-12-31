-- Record in the Android app (N3 passed, 30 Dec 2026): the phone's own recorder works with the phone
-- locked, so the tester list may record there. The web app stays as it was: admins only until an admin
-- opens Record to everyone (D93), and public.record_open_to_me() answers for it as before.

-- Whether a rider may start or send a recording from the Android app: as on the web, or a tester.
create function private.record_open_in_app_to(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.record_open_to(record_open_in_app_to.rider)
    or private.is_tester(record_open_in_app_to.rider)
$$;

-- For the Ride tab in the app.
create function public.record_open_in_app()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and private.record_open_in_app_to((select auth.uid()))
$$;

revoke all on function private.record_open_in_app_to(uuid) from public, anon, authenticated;
revoke all on function public.record_open_in_app() from public, anon;
grant execute on function public.record_open_in_app() to authenticated;

-- The server can't tell the app from a browser, so a tester's ride is taken from either; only the app
-- offers it to them. Nothing else in these two changes.
-- As before (*_rides.sql), except for who may.
create or replace function public.start_ride(ride uuid, bike uuid, started_at timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('riding:' || me::text, 0));
  if exists (select 1 from public.rides r where r.id = start_ride.ride) then
    if not exists (select 1 from public.rides r where r.id = start_ride.ride and r.rider_id = me) then
      raise exception 'ride.not_found' using errcode = 'P0002';
    end if;
    return;
  end if;
  if not private.record_open_in_app_to(me) then
    raise exception 'ride.not_open' using errcode = '42501';
  end if;
  if start_ride.ride is null or start_ride.started_at is null
     or start_ride.started_at not between now() - interval '24 hours' and now() + interval '10 minutes' then
    raise exception 'ride.times' using errcode = '22023';
  end if;
  if start_ride.bike is not null
     and not exists (select 1 from public.bikes b where b.id = start_ride.bike and b.owner_id = me) then
    raise exception 'ride.bike' using errcode = '22023';
  end if;
  if (select count(*) from public.rides r
      where r.rider_id = me and r.created_at > now() - interval '1 day') >= 50 then
    raise exception 'ride.too_many' using errcode = 'P0001';
  end if;

  insert into public.rides (id, rider_id, bike_id, started_at)
  values (start_ride.ride, me, start_ride.bike, start_ride.started_at);

  update public.riding_sessions s set source = 'recording', recording_seen_at = now()
  where s.rider_id = me and s.source in ('start_ride', 'recording')
    and s.ended_at is null and private.riding_ends(s) > now();
  if not found then
    insert into public.riding_sessions (rider_id, source, ends_at, recording_seen_at)
    values (me, 'recording', private.riding_until(now(), private.rider_time_zone(me)), now());
  end if;
end;
$$;

-- As before (*_rides_sent_later.sql), except for who may.
create or replace function public.finish_ride(
  ride uuid,
  bike uuid,
  started_at timestamptz,
  ended_at timestamptz,
  segments jsonb,
  gaps jsonb,
  moving_s integer,
  ended_by text
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  mine public.rides;
  total double precision;
  line extensions.geometry;
  found_flags text[];
  missing double precision;
  length_s double precision;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('riding:' || me::text, 0));
  select * into mine from public.rides r where r.id = finish_ride.ride;
  if mine.id is not null and mine.rider_id <> me then
    raise exception 'ride.not_found' using errcode = 'P0002';
  end if;
  if mine.status = 'done' then
    return mine.distance_m;
  end if;
  if mine.id is null then
    if not private.record_open_in_app_to(me) then
      raise exception 'ride.not_open' using errcode = '42501';
    end if;
    if (select count(*) from public.rides r
        where r.rider_id = me and r.created_at > now() - interval '1 day') >= 50 then
      raise exception 'ride.too_many' using errcode = 'P0001';
    end if;
  end if;

  if finish_ride.ride is null or finish_ride.started_at is null or finish_ride.ended_at is null
     or finish_ride.ended_at <= finish_ride.started_at
     or finish_ride.ended_at > finish_ride.started_at + interval '24 hours 5 minutes'
     or finish_ride.ended_at > now() + interval '10 minutes'
     or finish_ride.started_at < now() - interval '32 days'
     or finish_ride.ended_by is null
     or finish_ride.ended_by not in ('rider', 'standing', 'no_readings', 'day') then
    raise exception 'ride.times' using errcode = '22023';
  end if;
  length_s := extract(epoch from finish_ride.ended_at - finish_ride.started_at);

  begin
    if jsonb_typeof(finish_ride.segments) is distinct from 'array'
       or jsonb_typeof(coalesce(finish_ride.gaps, '[]')) <> 'array'
       or jsonb_array_length(coalesce(finish_ride.gaps, '[]')) > 2000
       or (select coalesce(sum(jsonb_array_length(piece)), 0)
           from jsonb_array_elements(finish_ride.segments) piece) > 60000 then
      raise exception 'ride.track';
    end if;

    -- The gaps: in order, inside the ride, not overlapping.
    select coalesce(sum(g.until - g.since), 0) into missing
    from (
      select (gap ->> 0)::double precision as since, (gap ->> 1)::double precision as until
      from jsonb_array_elements(coalesce(finish_ride.gaps, '[]')) gap
    ) g;
    if exists (
      select 1
      from (
        select (gap ->> 0)::double precision as since, (gap ->> 1)::double precision as until,
          lag((gap ->> 1)::double precision) over (order by n) as before
        from jsonb_array_elements(coalesce(finish_ride.gaps, '[]')) with ordinality as e(gap, n)
      ) g
      where g.since is null or g.until is null or g.until < g.since
        or g.since < coalesce(g.before, extract(epoch from finish_ride.started_at) - 60)
        or g.until > extract(epoch from finish_ride.ended_at) + 60
    ) then
      raise exception 'ride.track';
    end if;

    with points as (
      select s.n as piece, p.n as place,
        (p.point ->> 0)::double precision as lng,
        (p.point ->> 1)::double precision as lat,
        (p.point ->> 2)::double precision as at
      from jsonb_array_elements(finish_ride.segments) with ordinality as s(points, n)
      cross join lateral jsonb_array_elements(s.points) with ordinality as p(point, n)
    ),
    checked as (
      select p.piece, p.place, p.at,
        -- Outside the world, outside the ride or out of order: refused as a whole.
        case
          when p.lng between -180 and 180 and p.lat between -90 and 90
            and p.at between extract(epoch from finish_ride.started_at) - 60
                         and extract(epoch from finish_ride.ended_at) + 60
            and p.at >= coalesce(lag(p.at) over (order by p.piece, p.place), p.at)
          then extensions.st_setsrid(extensions.st_makepoint(p.lng, p.lat), 4326)
        end as geom
      from points p
    ),
    steps as (
      select c.*,
        extensions.st_distance(
          (lag(c.geom) over w)::extensions.geography, c.geom::extensions.geography
        ) as metres,
        c.at - lag(c.at) over w as seconds
      from checked c
      window w as (partition by c.piece order by c.place)
    ),
    judged as (
      select s.*,
        -- Over 252 km/h: a GPS jump, not riding.
        coalesce(s.metres > 70 * greatest(s.seconds, 1), false) as jump,
        -- A long step without readings in between: a gap the phone should have marked.
        coalesce(s.seconds > 15 and s.metres > 300, false) as hole
      from steps s
    ),
    pieces as (
      select j.*,
        sum(case when j.jump or j.hole or j.metres is null then 1 else 0 end)
          over (order by j.piece, j.place) as part
      from judged j
    ),
    lines as (
      select p.part,
        sum(p.metres) filter (where not p.jump and not p.hole) as metres,
        case when count(*) > 1 then extensions.st_makeline(p.geom order by p.place) end as geom
      from pieces p
      group by p.part
    )
    select
      (select sum(l.metres) from lines l),
      (select extensions.st_multi(extensions.st_collect(l.geom order by l.part)) from lines l
       where l.geom is not null),
      (select array_remove(array[
          case when bool_or(j.jump) then 'jump' end,
          case when bool_or(j.hole and not j.jump) then 'gap' end
        ], null) from judged j),
      missing + coalesce((select sum(j.seconds) from judged j where j.hole), 0)
    into total, line, found_flags, missing
    -- A point that was refused makes no line: nothing is saved.
    where not exists (select 1 from checked c where c.geom is null);
    if not found then
      raise exception 'ride.track';
    end if;
  exception
    when others then
      raise exception 'ride.track' using errcode = '22023';
  end;

  if coalesce(total, 0) < 500 then
    raise exception 'ride.too_short' using errcode = '22023';
  end if;
  missing := least(missing, length_s);

  insert into public.rides as r (
    id, rider_id, bike_id, status, started_at, ended_at, ended_by,
    distance_m, moving_s, unrecorded_s, flags, track, gaps, track_until
  )
  values (
    finish_ride.ride, me,
    -- A bike deleted since then: the ride stays, without it.
    (select b.id from public.bikes b where b.id = finish_ride.bike and b.owner_id = me),
    'done', finish_ride.started_at, finish_ride.ended_at, finish_ride.ended_by,
    round(total)::integer,
    -- Time that wasn't recorded is never counted as riding.
    least(greatest(coalesce(finish_ride.moving_s, 0), 0), floor(length_s - missing))::integer,
    round(missing)::integer,
    coalesce(found_flags, '{}'),
    line::extensions.geography,
    coalesce(finish_ride.gaps, '[]'),
    finish_ride.ended_at + interval '30 days'
  )
  on conflict (id) do update set
    bike_id = excluded.bike_id, status = excluded.status, started_at = excluded.started_at,
    ended_at = excluded.ended_at, ended_by = excluded.ended_by, distance_m = excluded.distance_m,
    moving_s = excluded.moving_s, unrecorded_s = excluded.unrecorded_s, flags = excluded.flags,
    track = excluded.track, gaps = excluded.gaps, track_until = excluded.track_until;

  -- A ride sent later doesn't end the recording that runs now.
  if not exists (
    select 1 from public.rides o
    where o.rider_id = me and o.status = 'recording' and o.started_at > finish_ride.started_at
  ) then
    perform private.end_recording_session(me);
  end if;
  return round(total)::integer;
end;
$$;
