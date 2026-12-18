-- M7 task 3: Report (RK-106 Report, RK-223; D74). docs/ARCHITECTURE.md §4 and §5.
--
-- A rider reports another rider or a ride-out. The reporter gets "Thanks" and nothing else; the
-- reported rider isn't told who; only moderators signed in with the second factor read reports
-- (handling them is task 5). Reporting never checks a suspension.
--
-- D74: a rider the leader declined, removed or blocked can't open the ride any more, so they report
-- it from its inbox entry or from the "can't be opened" page. Both work the same for all three,
-- so neither shows which it was.

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  -- The report stays when the reporter leaves; it goes with the reported rider's account.
  reporter_id uuid references public.profiles (id) on delete set null,
  target_rider_id uuid not null references public.profiles (id) on delete cascade,
  context text not null check (context in ('profile', 'ride_out', 'help_request', 'challenge', 'group', 'message')),
  context_id uuid,
  reason text not null check (reason in ('spam', 'harassment', 'illegal', 'fake', 'unsafe', 'other')),
  note text check (char_length(note) <= 500),
  -- What was reported, as it was then: it may change or go before a moderator looks.
  evidence jsonb,
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  action text,
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.reports is
  'Reports of riders and what they posted. Written only by the report functions; moderators with MFA read them; kept 12 months after they are handled.';

create index reports_open_idx on public.reports (created_at) where status = 'open';
create index reports_reporter_idx on public.reports (reporter_id, created_at);
create index reports_target_idx on public.reports (target_rider_id);
create index reports_handled_by_idx on public.reports (handled_by);

alter table public.reports enable row level security;
revoke all on table public.reports from public, anon, authenticated, service_role;
grant select on table public.reports to authenticated;

create policy "Moderators read reports"
  on public.reports
  for select
  to authenticated
  using (private.is_moderator());

-- ---------- one report ----------
-- Answers 'sent', or 'daily_limit' after 10 in 24 hours. The same report again within a day is
-- 'sent' and adds nothing.
create function private.file_report(
  target uuid,
  context text,
  context_id uuid,
  reason text,
  note text,
  evidence jsonb
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := nullif(btrim(coalesce(file_report.note, '')), '');
begin
  if file_report.reason is null
     or file_report.reason not in ('spam', 'harassment', 'illegal', 'fake', 'unsafe', 'other') then
    raise exception 'report.reason' using errcode = '22023';
  end if;
  if char_length(tidy) > 500 then
    raise exception 'report.note' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reports:' || me::text, 0));
  if exists (
    select 1 from public.reports r
    where r.reporter_id = me
      and r.target_rider_id = file_report.target
      and r.context = file_report.context
      and r.context_id is not distinct from file_report.context_id
      and r.created_at > now() - interval '24 hours'
  ) then
    return 'sent';
  end if;
  if (
    select count(*) from public.reports r
    where r.reporter_id = me and r.created_at > now() - interval '24 hours'
  ) >= 10 then
    return 'daily_limit';
  end if;

  insert into public.reports (reporter_id, target_rider_id, context, context_id, reason, note, evidence)
  values (me, file_report.target, file_report.context, file_report.context_id, file_report.reason, tidy,
          file_report.evidence);
  return 'sent';
end;
$$;

-- A rider: whom the reporter can see, or has blocked, or has had a request with, or rode with.
-- Anyone else is 'not_found', the same as a rider who doesn't exist.
create function public.report_rider(rider uuid, reason text, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  who public.profiles%rowtype;
begin
  select * into who from public.profiles p where p.id = report_rider.rider;
  if not found or who.id = me or not (
    private.can_see_profile(who.id)
    or exists (select 1 from public.rider_blocks b where b.blocker_id = me and b.blocked_id = who.id)
    or exists (
      select 1 from public.kin_requests q
      where (q.sender_id = me and q.recipient_id = who.id)
         or (q.sender_id = who.id and q.recipient_id = me)
    )
    or private.rode_together(me, who.id)
  ) then
    return 'not_found';
  end if;
  return private.file_report(
    who.id, 'profile', null, report_rider.reason, report_rider.note,
    jsonb_build_object('display_name', who.display_name, 'handle', who.handle)
  );
end;
$$;

-- A ride-out: one the reporter can see, or was ever on (asked, joined, left, declined, removed or
-- blocked: D74). The leader is the rider it is about.
create function public.report_ride_out(ride uuid, reason text, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  r public.ride_outs%rowtype;
begin
  select * into r from public.ride_outs o where o.id = report_ride_out.ride;
  if not found or r.leader_id = me or not (
    private.can_see_ride_out(r.id)
    or exists (select 1 from public.ride_members m where m.ride_out_id = r.id and m.user_id = me)
  ) then
    return 'not_found';
  end if;
  return private.file_report(
    r.leader_id, 'ride_out', r.id, report_ride_out.reason, report_ride_out.note,
    jsonb_build_object(
      'destination_name', r.destination_name, 'note', r.note, 'kind', r.kind,
      'departs_at', r.departs_at, 'visibility', r.visibility
    )
  );
end;
$$;

-- From an inbox entry: its ride-out, or the rider it names. The entry may show neither any more
-- (D74): the database still knows what it was about.
create function public.report_from_inbox(notification uuid, reason text, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  entry public.notifications%rowtype;
begin
  select * into entry from public.notifications n
  where n.id = report_from_inbox.notification and n.rider_id = private.current_rider();
  if not found then
    return 'not_found';
  end if;
  if entry.ride_out_id is not null then
    return public.report_ride_out(entry.ride_out_id, report_from_inbox.reason, report_from_inbox.note);
  end if;
  if entry.actor_id is not null then
    return public.report_rider(entry.actor_id, report_from_inbox.reason, report_from_inbox.note);
  end if;
  return 'not_found';
end;
$$;

-- ---------- retention ----------
create function private.delete_old_reports()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.reports r
  where r.status <> 'open' and r.handled_at <= now() - interval '12 months';
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.file_report(uuid, text, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function private.delete_old_reports() from public, anon, authenticated, service_role;
revoke all on function public.report_rider(uuid, text, text) from public, anon;
revoke all on function public.report_ride_out(uuid, text, text) from public, anon;
revoke all on function public.report_from_inbox(uuid, text, text) from public, anon;
grant execute on function public.report_rider(uuid, text, text) to authenticated;
grant execute on function public.report_ride_out(uuid, text, text) to authenticated;
grant execute on function public.report_from_inbox(uuid, text, text) to authenticated;

select cron.schedule('delete-old-reports', '7 4 * * *', 'select private.delete_old_reports()');
