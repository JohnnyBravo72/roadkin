-- M8 task 6: rings and the year calendar (RK-227, RK-228, RK-245; D47, D50). docs/ARCHITECTURE.md §4.
--
-- A rider's own goals: km and ride days a week, and km a day only if they turn that on. No goal for
-- time or speed exists (RK-150), and nothing else reads these tables: no points, badges or
-- notifications. A pause for the off-season takes the goals away while it runs; past pauses are kept
-- so that R2's weekly streaks can respect them. Only the rider sees any of it.

create table public.ride_goals (
  rider_id uuid primary key references public.profiles (id) on delete cascade,
  week_km integer check (week_km between 1 and 2000),
  week_days smallint check (week_days between 1 and 7),
  day_km integer check (day_km between 1 and 300),
  updated_at timestamptz not null default now()
);
comment on table public.ride_goals is
  'The rider''s own goals for the rings (RK-227, D47). Owner only, written by set_my_goals. Never a goal for time or speed; earns nothing.';

create table public.goal_pauses (
  id bigint generated always as identity primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  from_on date not null,
  -- The last day of the pause; null until the rider ends it.
  until_on date check (until_on >= from_on),
  created_at timestamptz not null default now(),
  unique (rider_id, from_on)
);
comment on table public.goal_pauses is
  'When a rider paused their goals (RK-245, D47). Owner only, written by set_my_goals; a rider''s pauses never overlap. Kept for R2''s weekly streaks.';

alter table public.ride_goals enable row level security;
alter table public.goal_pauses enable row level security;
revoke all on table public.ride_goals, public.goal_pauses from public, anon, authenticated;
grant select on table public.ride_goals, public.goal_pauses to authenticated;
create policy "Riders see their own goals"
  on public.ride_goals for select to authenticated
  using (rider_id = (select auth.uid()));
create policy "Riders see their own pauses"
  on public.goal_pauses for select to authenticated
  using (rider_id = (select auth.uid()));

-- Today, by the rider's clock.
create function private.rider_today(rider uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone private.rider_time_zone(rider_today.rider))::date
$$;

-- The goals and whether they are paused today: always one row.
create function public.my_goals()
returns table (week_km integer, week_days smallint, day_km integer, paused boolean, paused_until date)
language sql
stable
security definer
set search_path = ''
as $$
  select g.week_km, g.week_days, g.day_km, p.id is not null, p.until_on
  from (select (select auth.uid()) as id) me
  left join public.ride_goals g on g.rider_id = me.id
  left join lateral (
    select gp.id, gp.until_on from public.goal_pauses gp
    where gp.rider_id = me.id
      and gp.from_on <= private.rider_today(me.id)
      and (gp.until_on is null or gp.until_on >= private.rider_today(me.id))
    order by gp.from_on desc
    limit 1
  ) p on true
  where me.id is not null
$$;

-- Saves the goals (null: none of that kind) and the pause: on, from today, until its last day or
-- until the rider ends it; off, it ended yesterday. Errors: goals.invalid (22023).
create function public.set_my_goals(
  week_km integer,
  week_days integer,
  day_km integer,
  paused boolean,
  paused_until date default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  today date := private.rider_today(me);
  running bigint;
begin
  if set_my_goals.week_km not between 1 and 2000
     or set_my_goals.week_days not between 1 and 7
     or set_my_goals.day_km not between 1 and 300
     or set_my_goals.paused is null
     or (set_my_goals.paused and set_my_goals.paused_until not between today and today + 366) then
    raise exception 'goals.invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('goals:' || me::text, 0));

  insert into public.ride_goals as g (rider_id, week_km, week_days, day_km)
  values (me, set_my_goals.week_km, set_my_goals.week_days, set_my_goals.day_km)
  on conflict (rider_id) do update
  set week_km = excluded.week_km, week_days = excluded.week_days, day_km = excluded.day_km,
      updated_at = now();

  select p.id into running from public.goal_pauses p
  where p.rider_id = me and p.from_on <= today and (p.until_on is null or p.until_on >= today);
  if set_my_goals.paused then
    if running is null then
      insert into public.goal_pauses (rider_id, from_on, until_on)
      values (me, today, set_my_goals.paused_until);
    else
      update public.goal_pauses p set until_on = set_my_goals.paused_until where p.id = running;
    end if;
  elsif running is not null then
    -- One turned on and off the same day never was.
    delete from public.goal_pauses p where p.id = running and p.from_on = today;
    update public.goal_pauses p set until_on = today - 1 where p.id = running;
  end if;
end;
$$;

-- The rider's days with finished rides, by their own clock: the km, and which rides. No times, no
-- speeds. A ride counts on the day it started. Errors: goals.days (22023: over 366 days).
create function public.my_ride_days(from_on date, to_on date)
returns table (rode_on date, distance_m integer, rides uuid[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  zone text := private.rider_time_zone(me);
begin
  if my_ride_days.from_on is null or my_ride_days.to_on is null
     or my_ride_days.to_on - my_ride_days.from_on not between 0 and 365 then
    raise exception 'goals.days' using errcode = '22023';
  end if;
  return query
    select (r.started_at at time zone zone)::date,
      sum(r.distance_m)::integer,
      array_agg(r.id order by r.started_at)
    from public.rides r
    where r.rider_id = me
      and r.status = 'done'
      and r.started_at >= my_ride_days.from_on::timestamp at time zone zone
      and r.started_at < (my_ride_days.to_on + 1)::timestamp at time zone zone
    group by 1
    order by 1;
end;
$$;

revoke all on function private.rider_today(uuid) from public, anon, authenticated;
revoke all on function public.my_goals() from public, anon;
revoke all on function public.set_my_goals(integer, integer, integer, boolean, date) from public, anon;
revoke all on function public.my_ride_days(date, date) from public, anon;
grant execute on function public.my_goals() to authenticated;
grant execute on function public.set_my_goals(integer, integer, integer, boolean, date) to authenticated;
grant execute on function public.my_ride_days(date, date) to authenticated;
