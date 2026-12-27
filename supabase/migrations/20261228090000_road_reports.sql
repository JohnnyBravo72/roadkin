-- Road reports (M12 task 6, RK-196, RK-197, RK-071; D30; docs/ARCHITECTURE.md §3, Map reports):
-- a signed-in rider reports an accident or a hazard where they stand; others see it with its age
-- and say Still there or Gone. No free text and no photo, and no police, radar or speed-camera
-- kind (D30). Nobody ever learns who reported or who voted: the tables have no reading rule at
-- all, and the functions leave it out.
--
-- A report says where its rider was at a moment, so it is kept short: rounded to about 10 m, and
-- deleted with its votes a day after it ended.

create table public.road_reports (
  id uuid primary key default gen_random_uuid(),
  -- For the limits and the reporter's own Gone; gone with the account, the report stays.
  reporter_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('accident', 'observation')),
  subtype text check (subtype in (
    'gravel', 'roadworks', 'oil', 'animals', 'pothole', 'water', 'obstacle',
    'broken_down_vehicle', 'poor_visibility'
  )),
  location extensions.geography(Point, 4326) not null,
  created_at timestamptz not null default now(),
  -- When someone last said it is (still) there.
  confirmed_at timestamptz not null default now(),
  -- When it ends: worked out from its kind, later with Still there, at once with Gone.
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'gone', 'hidden')),
  check ((kind = 'observation') = (subtype is not null))
);

comment on table public.road_reports is
  'Accidents and hazards riders report (RK-196). No API role reads it: road_reports_now() gives the active ones without who reported. Deleted a day after they end.';

create index road_reports_active_idx on public.road_reports (expires_at) where status = 'active';
create index road_reports_location_idx on public.road_reports using gist (location);
create index road_reports_reporter_idx on public.road_reports (reporter_id, created_at);

create table public.road_report_votes (
  report_id uuid not null references public.road_reports (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  still_there boolean not null,
  voted_at timestamptz not null default clock_timestamp(),
  primary key (report_id, rider_id)
);

comment on table public.road_report_votes is
  'Still there or Gone (RK-197), one a rider and report. No API role reads it.';

create index road_report_votes_rider_idx on public.road_report_votes (rider_id, voted_at);

alter table public.road_reports enable row level security;
alter table public.road_report_votes enable row level security;
revoke all on table public.road_reports, public.road_report_votes from public, anon, authenticated;

-- How long one lasts without another word.
create function private.road_report_lasts(kind text, subtype text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case
    when road_report_lasts.kind = 'accident' then interval '2 hours'
    when road_report_lasts.subtype in ('animals', 'obstacle', 'broken_down_vehicle', 'poor_visibility')
      then interval '3 hours'
    when road_report_lasts.subtype in ('oil', 'water') then interval '12 hours'
    when road_report_lasts.subtype in ('gravel', 'pothole') then interval '7 days'
    else interval '14 days'
  end
$$;

-- One rider's word on an active report. Still there makes it last again from now, at most four
-- times its length in all, and only the first time that rider says so; Gone ends it when it is the
-- reporter's own, or the third since anyone last said Still there.
create function private.road_vote(report uuid, rider uuid, still boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.road_reports%rowtype;
  before boolean;
  lasts interval;
begin
  select * into r from public.road_reports x where x.id = road_vote.report for update;
  select v.still_there into before from public.road_report_votes v
  where v.report_id = r.id and v.rider_id = road_vote.rider;
  insert into public.road_report_votes (report_id, rider_id, still_there)
  values (r.id, road_vote.rider, road_vote.still)
  on conflict (report_id, rider_id) do update
    set still_there = excluded.still_there, voted_at = clock_timestamp();
  if road_vote.still then
    if before is null then
      lasts := private.road_report_lasts(r.kind, r.subtype);
      update public.road_reports x
      set confirmed_at = now(),
        expires_at = greatest(x.expires_at, least(now() + lasts, x.created_at + 4 * lasts))
      where x.id = r.id;
    end if;
  elsif r.reporter_id = road_vote.rider or (
    select count(*) from public.road_report_votes v
    where v.report_id = r.id and not v.still_there
      and v.voted_at > coalesce(
        (select max(s.voted_at) from public.road_report_votes s where s.report_id = r.id and s.still_there),
        '-infinity')
  ) >= 3 then
    update public.road_reports x set status = 'gone', expires_at = now() where x.id = r.id;
  end if;
end;
$$;

-- Reports what is on the road where the rider is. Answers 'reported', or 'confirmed' when the same
-- was reported within 200 m already (it counts as Still there), 'poor_accuracy' (worse than 100 m)
-- or 'too_many' (10 an hour, those that only confirmed included).
-- Errors: account.suspended (42501), road_report.kind, road_report.place (22023).
create function public.report_road(
  kind text,
  subtype text,
  lat double precision,
  lng double precision,
  accuracy double precision
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  place extensions.geography;
  same uuid;
begin
  if not private.may_post(me) then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  if report_road.kind is null
     or not ((report_road.kind = 'accident' and report_road.subtype is null)
             or (report_road.kind = 'observation' and coalesce(report_road.subtype, '') in (
               'gravel', 'roadworks', 'oil', 'animals', 'pothole', 'water', 'obstacle',
               'broken_down_vehicle', 'poor_visibility'))) then
    raise exception 'road_report.kind' using errcode = '22023';
  end if;
  if report_road.lat is null or report_road.lng is null or report_road.accuracy is null
     or report_road.lat = 'NaN' or report_road.lng = 'NaN' or report_road.accuracy = 'NaN'
     or report_road.lat not between -90 and 90 or report_road.lng not between -180 and 180
     or report_road.accuracy < 0 then
    raise exception 'road_report.place' using errcode = '22023';
  end if;
  if report_road.accuracy > 100 then
    return 'poor_accuracy';
  end if;
  -- One at a time: two riders at the same spot make one report, and the limit can't be raced.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('road_report', 0));
  if (
    select count(*) from public.road_reports r
    where r.reporter_id = me and r.created_at > now() - interval '1 hour'
  ) + (
    select count(*) from public.road_report_votes v
    where v.rider_id = me and v.still_there and v.voted_at > now() - interval '1 hour'
  ) >= 10 then
    return 'too_many';
  end if;
  place := extensions.st_setsrid(extensions.st_makepoint(
    round(report_road.lng::numeric, 4)::double precision,
    round(report_road.lat::numeric, 4)::double precision
  ), 4326)::extensions.geography;
  select r.id into same from public.road_reports r
  where r.status = 'active' and r.expires_at > now()
    and r.kind = report_road.kind and r.subtype is not distinct from report_road.subtype
    and extensions.st_dwithin(r.location, place, 200)
  order by extensions.st_distance(r.location, place)
  limit 1;
  if same is not null then
    perform private.road_vote(same, me, true);
    return 'confirmed';
  end if;
  insert into public.road_reports (reporter_id, kind, subtype, location, expires_at)
  values (me, report_road.kind, report_road.subtype, place,
    now() + private.road_report_lasts(report_road.kind, report_road.subtype));
  return 'reported';
end;
$$;

-- Still there (true) or Gone. Answers 'voted', 'ended' when it is over already, or 'too_many' (30
-- an hour). Errors: account.suspended (42501).
create function public.vote_road_report(report uuid, still_there boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if not private.may_post(me) then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  if (
    select count(*) from public.road_report_votes v
    where v.rider_id = me and v.voted_at > now() - interval '1 hour'
  ) >= 30 then
    return 'too_many';
  end if;
  if vote_road_report.still_there is null or not exists (
    select 1 from public.road_reports r
    where r.id = vote_road_report.report and r.status = 'active' and r.expires_at > now()
  ) then
    return 'ended';
  end if;
  perform private.road_vote(vote_road_report.report, me, vote_road_report.still_there);
  return 'voted';
end;
$$;

-- The active reports, the latest first, for signed-in riders: what, where and when, and the
-- rider's own word on it. Never who reported or voted, nor how many.
create function public.road_reports_now()
returns table (
  id uuid,
  kind text,
  subtype text,
  lat double precision,
  lng double precision,
  created_at timestamptz,
  confirmed_at timestamptz,
  mine boolean,
  my_vote boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.kind, r.subtype,
    extensions.st_y(r.location::extensions.geometry), extensions.st_x(r.location::extensions.geometry),
    r.created_at, r.confirmed_at, coalesce(r.reporter_id = (select auth.uid()), false), v.still_there
  from public.road_reports r
  left join public.road_report_votes v on v.report_id = r.id and v.rider_id = (select auth.uid())
  where (select auth.uid()) is not null
    and r.status = 'active' and r.expires_at > now()
  order by r.created_at desc
  limit 500
$$;

-- A moderator takes a false report off the map; in the audit log, without where it was.
-- Errors: moderation.forbidden (42501).
create function public.hide_road_report(report uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_moderator() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  update public.road_reports r set status = 'hidden', expires_at = now()
  where r.id = hide_road_report.report and r.status = 'active';
  if not found then
    return false;
  end if;
  insert into public.admin_audit_log (actor_id, action, table_name, row_id, after)
  values ((select auth.uid()), 'update', 'road_reports', hide_road_report.report::text,
          jsonb_build_object('status', 'hidden'));
  return true;
end;
$$;

-- Every hour: what ended a day ago goes, with its votes.
create function private.delete_old_road_reports()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.road_reports r where r.expires_at < now() - interval '1 day' returning 1
  )
  select count(*)::integer from gone
$$;
select cron.schedule('delete-old-road-reports', '23 * * * *', 'select private.delete_old_road_reports()');

revoke all on function private.road_report_lasts(text, text) from public, anon, authenticated;
revoke all on function private.road_vote(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function private.delete_old_road_reports() from public, anon, authenticated;
revoke all on function public.report_road(text, text, double precision, double precision, double precision) from public, anon;
revoke all on function public.vote_road_report(uuid, boolean) from public, anon;
revoke all on function public.road_reports_now() from public, anon;
revoke all on function public.hide_road_report(uuid) from public, anon;
grant execute on function public.report_road(text, text, double precision, double precision, double precision) to authenticated;
grant execute on function public.vote_road_report(uuid, boolean) to authenticated;
grant execute on function public.road_reports_now() to authenticated;
grant execute on function public.hide_road_report(uuid) to authenticated;
