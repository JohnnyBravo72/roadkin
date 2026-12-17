-- M6 task 4: riding mode (RK-123, RK-248; D44, D63). docs/ARCHITECTURE.md §4 and §6.
--
-- While a rider is in riding mode, only safety alerts are pushed. Everything else lands in the inbox
-- as always, is marked held, and comes as one summary push when riding mode ends. The server does
-- it, so it works with the app closed and the phone in a pocket.
--
-- Riding mode starts with Start ride, and by itself for the leader and the joined riders of a
-- ride-out at its departure. It ends at midnight in the rider's time zone, after 10 hours, at the
-- ride-out's planned end, or when the rider taps End ride, whichever comes first.
--
-- Each start is a row; a rider is in riding mode while any of their rows runs. So Start ride before a
-- ride-out isn't cut short by the ride-out's end, and End ride, which ends them all, also keeps the
-- rider out of that ride-out's.
--
-- Nobody else can tell that a rider is riding (D44): no read rule, no field in any other answer.

-- ---------- what the rider chose ----------
alter table public.notification_prefs
  -- Settings > Notifications > While riding.
  add column only_safety_while_riding boolean not null default true,
  -- The phone's, saved when the app opens: riding mode ends at midnight there.
  add column time_zone text not null default 'Europe/Riga' check (char_length(time_zone) <= 64);

-- A time zone the database doesn't know would stop the job below for everyone.
create function private.check_time_zone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform now() at time zone new.time_zone;
  return new;
exception
  when invalid_parameter_value then
    raise exception 'prefs.time_zone' using errcode = '22023';
end;
$$;

create trigger notification_prefs_time_zone
  before insert or update of time_zone on public.notification_prefs
  for each row execute function private.check_time_zone();

-- ---------- the sessions ----------
create table public.riding_sessions (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('start_ride', 'ride_out')),
  ride_out_id uuid references public.ride_outs (id) on delete set null,
  started_at timestamptz not null default now(),
  -- When it ends by itself.
  ends_at timestamptz not null,
  -- When the rider ended it, or was taken off the ride.
  ended_at timestamptz,
  -- For the summary: how much waited, counted when riding mode ended.
  held_other integer not null default 0 check (held_other >= 0),
  summary_sent_at timestamptz,
  check (ends_at > started_at),
  check (source = 'ride_out' or ride_out_id is null),
  -- Once per ride-out: whoever ended it isn't put back into it.
  constraint riding_sessions_ride_key unique (rider_id, ride_out_id)
);

comment on table public.riding_sessions is
  'Riding mode (D63). Written only by functions and the job riding-mode. Deleted the day after it ended: nothing keeps a history of when a rider rode.';

create index riding_sessions_rider_idx on public.riding_sessions (rider_id, ends_at);
create index riding_sessions_ride_out_idx on public.riding_sessions (ride_out_id);

alter table public.riding_sessions enable row level security;
revoke all on table public.riding_sessions from public, anon, authenticated;
create policy "Riders see their own riding sessions"
  on public.riding_sessions
  for select
  to authenticated
  using (rider_id = (select auth.uid()));

-- Waits for the summary. Set by the push trigger, cleared when the summary goes.
alter table public.notifications add column held boolean not null default false;
create index notifications_held_idx on public.notifications (rider_id) where held;

-- ---------- the rules ----------
-- When riding mode that starts at this moment ends by itself.
create function private.riding_until(started timestamptz, zone text, planned_end timestamptz default null)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  -- least() skips a null.
  select least(
    started + interval '10 hours',
    ((started at time zone zone)::date + 1)::timestamp at time zone zone,
    planned_end
  )
$$;

create function private.rider_time_zone(rider uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select p.time_zone from public.notification_prefs p where p.rider_id = rider_time_zone.rider),
    'Europe/Riga'
  )
$$;

create function private.is_riding(rider uuid)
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
      and s.ends_at > now()
  )
$$;

-- What may reach a rider who is riding: help requests and answers to the rider's own SOS (M6 task 6).
create function private.is_safety_kind(kind text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select is_safety_kind.kind like 'sos\_%'
$$;

-- ---------- telling the rider's open app ----------
create function private.riding_sessions_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'riding', private.rider_topic(new.rider_id), true);
  return null;
end;
$$;

create trigger riding_sessions_started
  after insert on public.riding_sessions
  for each row execute function private.riding_sessions_signal();
create trigger riding_sessions_ended
  after update on public.riding_sessions
  for each row
  when (old.ended_at is distinct from new.ended_at)
  execute function private.riding_sessions_signal();

-- ---------- asking the function to send ----------
-- As in *_push.sql, in one place now: nothing leaves without the two Vault secrets.
create function private.call_notify(body jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  address text;
  secret text;
begin
  select v.decrypted_secret into address from vault.decrypted_secrets v where v.name = 'notify_url';
  select v.decrypted_secret into secret from vault.decrypted_secrets v where v.name = 'notify_secret';
  if address is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := address,
    body := call_notify.body,
    headers := jsonb_build_object('content-type', 'application/json', 'x-notify-secret', secret),
    timeout_milliseconds := 10000
  );
end;
$$;

-- As before, except that during riding mode an entry is held instead of sent.
create or replace function private.notifications_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.wants_push(new.rider_id, new.kind) then
    return null;
  end if;

  if not private.is_safety_kind(new.kind)
     and private.is_riding(new.rider_id)
     and coalesce(
       (select p.only_safety_while_riding from public.notification_prefs p
        where p.rider_id = new.rider_id),
       true
     ) then
    update public.notifications n set held = true where n.id = new.id;
    return null;
  end if;

  if exists (select 1 from public.push_subscriptions s where s.rider_id = new.rider_id) then
    perform private.call_notify(jsonb_build_object('notification', new.id));
  end if;
  return null;
exception
  when others then
    raise warning 'private.notifications_push: not sent (%)', sqlstate;
    return null;
end;
$$;

-- ---------- the end: one summary ----------
-- Counts what waited and is still news (unread, not withdrawn), and has one push sent about it.
create function private.send_riding_summary(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  waiting integer;
  latest uuid;
begin
  select count(*) into waiting
  from public.notifications n
  where n.rider_id = send_riding_summary.rider
    and n.held
    and n.read_at is null
    and private.notification_stands(n);

  update public.notifications n set held = false
  where n.rider_id = send_riding_summary.rider and n.held;

  if waiting = 0 then
    return;
  end if;

  update public.riding_sessions s
  set held_other = waiting, summary_sent_at = now()
  where s.id = (
    select k.id from public.riding_sessions k
    where k.rider_id = send_riding_summary.rider
    order by coalesce(k.ended_at, k.ends_at) desc, k.started_at desc
    limit 1
  )
  returning s.id into latest;

  if latest is not null
     and exists (select 1 from public.push_subscriptions p where p.rider_id = send_riding_summary.rider) then
    perform private.call_notify(jsonb_build_object('summary', latest));
  end if;
exception
  when others then
    raise warning 'private.send_riding_summary: not sent (%)', sqlstate;
end;
$$;

-- What the function needs for one summary, a row per phone.
create function public.push_summary_job(session uuid)
returns table (endpoint text, p256dh text, auth text, language text, held_other integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.endpoint, p.p256dh, p.auth, p.language, s.held_other
  from public.riding_sessions s
  join public.push_subscriptions p on p.rider_id = s.rider_id
  where s.id = push_summary_job.session
    and s.held_other > 0
$$;

-- ---------- the rider ----------
create function public.start_riding()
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
    where s.rider_id = me and s.source = 'start_ride' and s.ended_at is null and s.ends_at > now()
  ) then
    return;
  end if;
  insert into public.riding_sessions (rider_id, source, ends_at)
  values (me, 'start_ride', private.riding_until(now(), private.rider_time_zone(me)));
end;
$$;

-- End ride: out of riding mode, also a ride-out's, which doesn't start it again. The summary follows
-- at once.
create function public.end_riding()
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
  where s.rider_id = me and s.ended_at is null and s.ends_at > now();
  perform private.send_riding_summary(me);
end;
$$;

-- Whether the signed-in rider is in riding mode: one row with since when, until when and, if a
-- ride-out started it, which; no row otherwise.
create function public.my_riding()
returns table (started_at timestamptz, ends_at timestamptz, ride_out_id uuid, destination_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with running as (
    select s.* from public.riding_sessions s
    where s.rider_id = (select auth.uid())
      and s.started_at <= now()
      and s.ended_at is null
      and s.ends_at > now()
  ),
  ride as (
    select r.id, r.destination_name
    from running s
    join public.ride_outs r on r.id = s.ride_out_id
    order by s.started_at desc
    limit 1
  )
  select min(s.started_at), max(s.ends_at),
    (select ride.id from ride), (select ride.destination_name from ride)
  from running s
  having count(*) > 0
$$;

-- ---------- ride-outs ----------
-- Taken off a ride, the rider is out of its riding mode too, so they hear of it (D76). Its name
-- sorts before ride_members_notify: it has to run first.
create function private.ride_members_end_riding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.riding_sessions s set ended_at = now()
  where s.rider_id = new.user_id
    and s.ride_out_id = new.ride_out_id
    and s.ended_at is null
    and s.ends_at > now();
  return null;
end;
$$;

create trigger ride_members_end_riding
  after update on public.ride_members
  for each row
  when (old.status = 'joined' and new.status <> 'joined')
  execute function private.ride_members_end_riding();

-- Every minute: puts the leader and the joined riders of rides that have left into riding mode,
-- sends the summaries of those whose riding mode ended by itself, and forgets old sessions.
create function private.riding_minute()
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

  for rider in
    select distinct n.rider_id from public.notifications n
    where n.held and not private.is_riding(n.rider_id)
  loop
    perform private.send_riding_summary(rider);
  end loop;

  delete from public.riding_sessions s
  where coalesce(s.ended_at, s.ends_at) < now() - interval '1 day';

  -- This job's own log: a line a minute, of no use after a day.
  delete from cron.job_run_details d
  where d.jobid = (select j.jobid from cron.job j where j.jobname = 'riding-mode')
    and d.end_time < now() - interval '1 day';
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.check_time_zone() from public, anon, authenticated;
revoke all on function private.riding_until(timestamptz, text, timestamptz) from public, anon, authenticated;
revoke all on function private.rider_time_zone(uuid) from public, anon, authenticated;
revoke all on function private.is_riding(uuid) from public, anon, authenticated;
revoke all on function private.is_safety_kind(text) from public, anon, authenticated;
revoke all on function private.riding_sessions_signal() from public, anon, authenticated;
revoke all on function private.call_notify(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.send_riding_summary(uuid) from public, anon, authenticated;
revoke all on function private.ride_members_end_riding() from public, anon, authenticated;
revoke all on function private.riding_minute() from public, anon, authenticated, service_role;
revoke all on function public.push_summary_job(uuid) from public, anon, authenticated;
revoke all on function public.start_riding() from public, anon;
revoke all on function public.end_riding() from public, anon;
revoke all on function public.my_riding() from public, anon;
grant execute on function public.push_summary_job(uuid) to service_role;
grant execute on function public.start_riding() to authenticated;
grant execute on function public.end_riding() to authenticated;
grant execute on function public.my_riding() to authenticated;

select cron.schedule('riding-mode', '* * * * *', 'select private.riding_minute()');
