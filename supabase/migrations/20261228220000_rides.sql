-- M8 task 2: recorded rides (RK-109, RK-172; D22, D23, D64, D67, D93). docs/ARCHITECTURE.md §4, Rides.
--
-- The phone records and sends the ride once it has ended, in pieces: a new piece starts after every
-- stretch without readings (the phone locked, a call, another app, no GPS). The distance is worked
-- out here, inside the pieces only. A straight line across a gap is never counted and never kept
-- (D93); what is kept is how long wasn't recorded, and when.
--
-- No speed is stored or returned (RK-150). Nobody but the rider reads a ride (friends come with ride
-- privacy, M8 task 5). The track goes after 30 days; the totals stay.
--
-- Behind an admin switch, off, until the recording drives have passed (D93). Until then only admins
-- can record. A ride already started can always be finished, whatever the switch says by then.

-- ---------- the switch ----------
alter table private.app_switches drop constraint app_switches_key_check;
alter table private.app_switches add constraint app_switches_key_check
  check (key in ('groups_for_everyone', 'pins_photos_direct', 'pins_photos_groups', 'record_for_everyone'));

-- Its first setting, made before the audit log watches it, as the others were.
alter table private.app_switches disable trigger app_switches_audit;
insert into private.app_switches (key, is_on) values ('record_for_everyone', false)
on conflict (key) do nothing;
alter table private.app_switches enable trigger app_switches_audit;

comment on table private.app_switches is
  'App-wide switches an admin turns on and off: groups for everyone, pins and photos in direct messages and in groups (D83), Record for everyone (D93). In the audit log.';

-- Whether a rider may start a recording: the switch, or an admin trying it out. Not the tester list,
-- which was made for groups.
create function private.record_open_to(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.is_on from private.app_switches s where s.key = 'record_for_everyone'),
    false
  ) or exists (
    select 1 from private.staff s where s.user_id = record_open_to.rider and s.role = 'admin'
  )
$$;

-- For the Ride tab.
create function public.record_open_to_me()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and private.record_open_to((select auth.uid()))
$$;

-- For the admin area. Errors: admin.forbidden (42501).
create function public.record_for_everyone()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  return coalesce(
    (select s.is_on from private.app_switches s where s.key = 'record_for_everyone'),
    false
  );
end;
$$;

-- An admin (with the second factor) opens Record to everyone, or closes it. Answers whether it is on.
create function public.set_record_for_everyone(is_on boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  insert into private.app_switches (key, is_on, updated_at, updated_by)
  values ('record_for_everyone', coalesce(set_record_for_everyone.is_on, false), now(), (select auth.uid()))
  on conflict (key) do update
  set is_on = excluded.is_on, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return coalesce(set_record_for_everyone.is_on, false);
end;
$$;

-- ---------- rides ----------
create table public.rides (
  -- Made by the phone, so a ride can start and end without a network and be sent twice.
  id uuid primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  bike_id uuid references public.bikes (id) on delete set null,
  status text not null default 'recording' check (status in ('recording', 'done')),
  started_at timestamptz not null,
  ended_at timestamptz,
  -- How it ended: the rider's Stop, no movement for 30 or 60 minutes, a long time without any
  -- reading, or 24 hours.
  ended_by text check (ended_by in ('rider', 'standing', 'no_readings', 'day')),
  -- Recorded metres only, never across a gap.
  distance_m integer check (distance_m >= 0),
  moving_s integer check (moving_s >= 0),
  -- How long wasn't recorded.
  unrecorded_s integer check (unrecorded_s >= 0),
  -- 'jump': a step no motorcycle makes was left out. 'gap': a long step without readings that the
  -- phone hadn't marked was left out.
  flags text[] not null default '{}' check (flags <@ array['jump', 'gap']),
  -- For 30 days: the recorded pieces, and when nothing was recorded ([[from, to], …], unix seconds).
  track extensions.geography(multilinestring, 4326),
  gaps jsonb,
  track_until timestamptz,
  created_at timestamptz not null default now(),
  check (ended_at > started_at and ended_at <= started_at + interval '24 hours 5 minutes'),
  check (
    status = 'recording'
    or (ended_at is not null and ended_by is not null and distance_m is not null
        and moving_s is not null and unrecorded_s is not null)
  )
);

comment on table public.rides is
  'Recorded rides (M8, RK-109). Owner only. Written by start_ride, finish_ride and discard_ride. No speed column of any kind (RK-150). Track and gaps go after 30 days (D23).';

create index rides_rider_idx on public.rides (rider_id, started_at desc);
create index rides_bike_idx on public.rides (bike_id, started_at) where status = 'done';
create index rides_track_until_idx on public.rides (track_until) where track_until is not null;

alter table public.rides enable row level security;
revoke all on table public.rides from public, anon, authenticated;
grant select on table public.rides to authenticated;
create policy "Riders see their own rides"
  on public.rides
  for select
  to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- riding mode while recording (D64, D67) ----------
alter table public.riding_sessions drop constraint riding_sessions_source_check;
alter table public.riding_sessions add constraint riding_sessions_source_check
  check (source in ('start_ride', 'ride_out', 'recording'));
-- The last "still recording" call.
alter table public.riding_sessions add column recording_seen_at timestamptz;
alter table public.riding_sessions add constraint riding_sessions_recording_check
  check (recording_seen_at is null or source = 'recording');

-- When a session is over by itself. Its normal limits, or 30 minutes after the last "still
-- recording" call if that is later. So a missed call, or a locked phone that sends none, never ends
-- riding mode before its normal limits, and past them it takes 30 minutes of silence.
create function private.riding_ends(session public.riding_sessions)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  -- greatest() skips a null.
  select greatest(session.ends_at, session.recording_seen_at + interval '30 minutes')
$$;

-- As before (*_riding_mode.sql), with riding_ends().
create or replace function private.is_riding(rider uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.riding_sessions s
    where s.rider_id = is_riding.rider
      and s.started_at <= now()
      and s.ended_at is null
      and private.riding_ends(s) > now()
  )
$$;

-- As before, and a running recording counts as Start ride.
create or replace function public.start_riding()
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
  -- Tapped twice, or on two phones: the first one counts.
  if exists (
    select 1 from public.riding_sessions s
    where s.rider_id = me and s.source in ('start_ride', 'recording')
      and s.ended_at is null and private.riding_ends(s) > now()
  ) then
    return;
  end if;
  insert into public.riding_sessions (rider_id, source, ends_at)
  values (me, 'start_ride', private.riding_until(now(), private.rider_time_zone(me)));
end;
$$;

create or replace function public.end_riding()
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
  update public.riding_sessions s set ended_at = now()
  where s.rider_id = me and s.ended_at is null and private.riding_ends(s) > now();
  perform private.send_riding_summary(me);
end;
$$;

create or replace function public.my_riding()
returns table (started_at timestamptz, ends_at timestamptz, ride_out_id uuid, destination_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with running as (
    select s.*, private.riding_ends(s) as over_at from public.riding_sessions s
    where s.rider_id = (select auth.uid())
      and s.started_at <= now()
      and s.ended_at is null
      and private.riding_ends(s) > now()
  ),
  ride as (
    select r.id, r.destination_name
    from running s
    join public.ride_outs r on r.id = s.ride_out_id
    order by s.started_at desc
    limit 1
  )
  select min(s.started_at), max(s.over_at),
    (select ride.id from ride), (select ride.destination_name from ride)
  from running s
  having count(*) > 0
$$;

-- As before (*_chat_push.sql), except for the last use of ends_at: old sessions.
create or replace function private.riding_minute()
returns void
language plpgsql
set search_path = ''
as $$
declare
  rider uuid;
begin
  insert into public.riding_sessions (rider_id, source, ride_out_id, started_at, ends_at)
  select who.id, 'ride_out', r.id, r.departs_at, until.at
  from public.ride_outs r
  cross join lateral (
    select r.leader_id as id
    union
    select m.user_id from public.ride_members m where m.ride_out_id = r.id and m.status = 'joined'
  ) who
  cross join lateral (
    select private.riding_until(r.departs_at, private.rider_time_zone(who.id), r.returns_at) as at
  ) until
  where r.status = 'open'
    and r.departs_at <= now()
    and r.departs_at > now() - interval '10 hours'
    and until.at > now()
  on conflict on constraint riding_sessions_ride_key do nothing;

  -- The chats first, each under its lock, then the summaries: so this job never holds a summary's
  -- rows while it waits for a chat's lock.
  perform private.chat_push_minute();

  for rider in
    select n.rider_id from public.notifications n
    where n.held and not private.is_riding(n.rider_id)
    union
    select s.rider_id from private.chat_pushes s
    where s.held and not private.is_riding(s.rider_id)
  loop
    perform private.send_riding_summary(rider);
  end loop;

  delete from public.riding_sessions s
  where coalesce(s.ended_at, private.riding_ends(s)) < now() - interval '1 day';

  -- This job's own log: a line a minute, of no use after a day.
  delete from cron.job_run_details d
  where d.jobid = (select j.jobid from cron.job j where j.jobname = 'riding-mode')
    and d.end_time < now() - interval '1 day';
end;
$$;

-- ---------- recording ----------
-- A recording has started: riding mode is on with it (taking over Start ride's). Sent again, it
-- changes nothing. Errors: ride.not_open (42501), ride.bike (22023), ride.times (22023),
-- ride.too_many (P0001: 50 in a day), ride.not_found (P0002: someone else's id).
create function public.start_ride(ride uuid, bike uuid, started_at timestamptz)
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
  if not private.record_open_to(me) then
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

-- Every 5 minutes while recording; carries no position. False when the ride isn't known here (it
-- started without a network): the app then sends start_ride.
create function public.still_recording(ride uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if not exists (
    select 1 from public.rides r
    where r.id = still_recording.ride and r.rider_id = me and r.status = 'recording'
  ) then
    return false;
  end if;
  update public.riding_sessions s set recording_seen_at = now()
  where s.rider_id = me and s.source = 'recording' and s.ended_at is null
    -- A recording is at most a day long.
    and s.started_at > now() - interval '24 hours';
  return true;
end;
$$;

-- The recording is over: riding mode ends with it, a ride-out's own goes on.
create function private.end_recording_session(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.riding_sessions s set ended_at = now()
  where s.rider_id = end_recording_session.rider and s.source = 'recording' and s.ended_at is null;
  if found and not private.is_riding(end_recording_session.rider) then
    perform private.send_riding_summary(end_recording_session.rider);
  end if;
end;
$$;

-- Saves a recording and answers its distance in metres. segments: the recorded pieces, each a list
-- of [longitude, latitude, unix seconds]; gaps: [[from, to], …] in unix seconds. Sent again (the
-- answer got lost), it answers the same and changes nothing. Up to 14 days later, for a phone that
-- was without a network. Errors: ride.not_open (42501), ride.times, ride.track (22023),
-- ride.too_short (22023: under 500 m recorded), ride.too_many (P0001), ride.not_found (P0002).
create function public.finish_ride(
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
    if not private.record_open_to(me) then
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
     or finish_ride.started_at < now() - interval '15 days'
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

-- Throws a ride away: a recording, or a saved one from its page. Nothing of it stays.
create function public.discard_ride(ride uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  was text;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('riding:' || me::text, 0));
  delete from public.rides r where r.id = discard_ride.ride and r.rider_id = me
  returning r.status into was;
  if was = 'recording' and not exists (
    select 1 from public.rides o where o.rider_id = me and o.status = 'recording'
  ) then
    perform private.end_recording_session(me);
  end if;
end;
$$;

-- The recorded pieces of the rider's own ride, for its map: [[[lng, lat], …], …], or null once they
-- are gone. Row Level Security decides (the owner only).
create function public.ride_track(ride uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select extensions.st_asgeojson(r.track::extensions.geometry, 6)::jsonb -> 'coordinates'
  from public.rides r
  where r.id = ride_track.ride
$$;

-- ---------- every night ----------
create function private.clean_rides()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.rides r set track = null, gaps = null, track_until = null
  where r.track_until < now();
  -- Started and never sent: too late to finish now.
  delete from public.rides r
  where r.status = 'recording' and r.started_at < now() - interval '16 days';
$$;
select cron.schedule('clean-rides', '41 3 * * *', 'select private.clean_rides()');

-- ---------- the km on a bike (RK-168) ----------
-- As before (*_bikes.sql), plus the km recorded on the bike since its latest odometer reading, and
-- the odometer check also after 1 000 of them.
create or replace function public.bike_status(bike uuid)
returns table (
  item_id uuid,
  kind text,
  name text,
  estimated_km integer,
  due_km integer,
  due_on date,
  km_left integer,
  days_left integer,
  due text,
  odometer_check boolean
)
language sql
stable
set search_path = ''
as $$
  with mine as (
    select b.id from public.bikes b
    where b.id = bike_status.bike and b.owner_id = (select auth.uid())
  ),
  reading as (
    select r.km, r.read_at
    from public.odometer_readings r
    join mine on mine.id = r.bike_id
    order by r.read_at desc
    limit 1
  ),
  recorded as (
    select (coalesce(sum(r.distance_m), 0) / 1000)::integer as km
    from public.rides r
    join mine on mine.id = r.bike_id
    join reading on r.started_at >= reading.read_at
    where r.status = 'done'
  ),
  items as (
    select
      i.id,
      i.kind,
      i.name,
      (select reading.km from reading) + (select recorded.km from recorded) as est,
      i.last_done_km + i.interval_km as due_km,
      (i.last_done_on + pg_catalog.make_interval(months => i.interval_months))::date as due_on
    from public.bike_service_items i
    join mine on mine.id = i.bike_id
  ),
  status as (
    select
      items.*,
      items.due_km - items.est as km_left,
      items.due_on - current_date as days_left
    from items
  ),
  graded as (
    select
      status.*,
      case
        when status.km_left is null and status.days_left is null then null
        when status.km_left <= 0 or status.days_left <= 0 then 'due'
        when status.km_left <= 500 or status.days_left <= 30 then 'soon'
        else 'ok'
      end as due
    from status
  )
  select
    g.id, g.kind, g.name, g.est, g.due_km, g.due_on, g.km_left, g.days_left, g.due,
    coalesce((select reading.read_at from reading) < now() - interval '30 days', true)
      or (select recorded.km from recorded) >= 1000
  from graded g
  order by
    case g.due when 'due' then 0 when 'soon' then 1 when 'ok' then 2 else 3 end,
    g.days_left nulls last,
    g.km_left nulls last,
    g.id
$$;

-- As before (*_service_due.sql), counting km as bike_status does.
create or replace function private.service_due_tick()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with reading as (
    select distinct on (r.bike_id) r.bike_id, r.km, r.read_at
    from public.odometer_readings r
    order by r.bike_id, r.read_at desc
  ),
  latest as (
    select g.bike_id, g.km + (
      select (coalesce(sum(r.distance_m), 0) / 1000)::integer
      from public.rides r
      where r.bike_id = g.bike_id and r.status = 'done' and r.started_at >= g.read_at
    ) as km
    from reading g
  ),
  due as (
    select i.id, b.owner_id, b.manufacturer, b.model
    from public.bike_service_items i
    join public.bikes b on b.id = i.bike_id
    left join latest l on l.bike_id = i.bike_id
    where i.last_done_km + i.interval_km - l.km <= 0
       or (i.last_done_on + pg_catalog.make_interval(months => i.interval_months))::date <= current_date
  ),
  added as (
    insert into public.notifications (rider_id, kind, service_item_id, destination_name)
    select d.owner_id, 'service_due', d.id, concat_ws(' ', d.manufacturer, d.model)
    from due d
    where not exists (
      select 1 from public.notifications n
      where n.kind = 'service_due' and n.service_item_id = d.id
    )
    returning 1
  )
  select count(*)::integer from added
$$;

-- ---------- who may call what ----------
revoke all on function private.record_open_to(uuid) from public, anon, authenticated;
revoke all on function private.riding_ends(public.riding_sessions) from public, anon, authenticated;
revoke all on function private.end_recording_session(uuid) from public, anon, authenticated;
revoke all on function private.clean_rides() from public, anon, authenticated, service_role;
revoke all on function public.record_open_to_me() from public, anon;
revoke all on function public.record_for_everyone() from public, anon;
revoke all on function public.set_record_for_everyone(boolean) from public, anon;
revoke all on function public.start_ride(uuid, uuid, timestamptz) from public, anon;
revoke all on function public.still_recording(uuid) from public, anon;
revoke all on function public.finish_ride(uuid, uuid, timestamptz, timestamptz, jsonb, jsonb, integer, text) from public, anon;
revoke all on function public.discard_ride(uuid) from public, anon;
revoke all on function public.ride_track(uuid) from public, anon;
grant execute on function public.record_open_to_me() to authenticated;
grant execute on function public.record_for_everyone() to authenticated;
grant execute on function public.set_record_for_everyone(boolean) to authenticated;
grant execute on function public.start_ride(uuid, uuid, timestamptz) to authenticated;
grant execute on function public.still_recording(uuid) to authenticated;
grant execute on function public.finish_ride(uuid, uuid, timestamptz, timestamptz, jsonb, jsonb, integer, text) to authenticated;
grant execute on function public.discard_ride(uuid) to authenticated;
grant execute on function public.ride_track(uuid) to authenticated;
