-- M7 task 4: moderation in the database (RK-108, RK-225; D55). docs/ARCHITECTURE.md §4 and §5.
--
-- A moderator, signed in with the second factor, handles a report: dismiss it, or suspend the rider
-- for 1, 7 or 30 days or for good, with a reason the rider is shown. The rider gets an inbox entry.
--
-- A suspended rider can't post, ask, invite or join: the tables those write to refuse it, whatever
-- function writes them, so a function added later can't forget the rule. Reading, leaving,
-- declining, removing, cancelling, blocking, reporting, emergency contacts, deleting the account and
-- SOS never check it.

-- ---------- suspensions ----------
create table private.suspensions (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references public.profiles (id) on delete cascade,
  from_at timestamptz not null default now(),
  -- Null: for good.
  until timestamptz,
  -- Shown to the rider.
  reason text not null check (char_length(reason) between 1 and 500),
  report_id uuid references public.reports (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  lifted_at timestamptz,
  lifted_by uuid references public.profiles (id) on delete set null,
  check (until is null or until > from_at)
);

comment on table private.suspensions is
  'Suspended riders (RK-108). Written only by moderate() and lift_suspension(); logged; goes with the rider''s account.';

create index suspensions_rider_idx on private.suspensions (rider_id);
create index suspensions_report_idx on private.suspensions (report_id);
create index suspensions_created_by_idx on private.suspensions (created_by);
create index suspensions_lifted_by_idx on private.suspensions (lifted_by);

alter table private.suspensions enable row level security;
revoke all on table private.suspensions from public, anon, authenticated, service_role;

create trigger suspensions_audit
  after insert or update or delete on private.suspensions
  for each row execute function private.audit('id');
create trigger reports_audit
  after update or delete on public.reports
  for each row execute function private.audit('id');

create function private.may_post(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from private.suspensions s
    where s.rider_id = may_post.rider
      and s.lifted_at is null
      and s.from_at <= now()
      and (s.until is null or s.until > now())
  )
$$;

-- ---------- the rule, on the tables ----------
-- Refuses the change when the signed-in rider is suspended and the change reaches another rider.
-- Jobs and the dashboard (no rider) pass.
create function private.refuse_if_suspended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  reaches boolean := false;
begin
  if me is null or private.may_post(me) then
    return new;
  end if;

  case tg_table_name
    when 'kin_requests' then
      -- Asking, or asking again; a decline or a block changes the row without reaching anyone.
      reaches := new.sender_id = me and new.status = 'pending'
        and (tg_op = 'INSERT' or old.status <> 'pending' or old.created_at <> new.created_at);
    when 'kin_invites' then
      reaches := new.inviter_id = me;
    when 'kin_links' then
      -- Accepting a request or an invite.
      reaches := me in (new.requester_id, new.addressee_id);
    when 'ride_outs' then
      -- Posting or changing a ride; cancelling it is always allowed.
      reaches := new.leader_id = me
        and not (tg_op = 'UPDATE' and old.status = 'open' and new.status = 'cancelled');
    when 'ride_meeting_points' then
      reaches := true;
    when 'ride_members' then
      -- Asking, joining, or letting a rider in; leaving, declining and removing are allowed.
      reaches := new.status in ('requested', 'joined')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    when 'profiles' then
      -- What others see of the rider.
      reaches := new.id = me and (
        new.display_name is distinct from old.display_name
        or new.avatar_path is distinct from old.avatar_path
        or new.handle is distinct from old.handle
      );
    else
      reaches := true;
  end case;

  if reaches then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger kin_requests_suspended before insert or update on public.kin_requests
  for each row execute function private.refuse_if_suspended();
create trigger kin_invites_suspended before insert on public.kin_invites
  for each row execute function private.refuse_if_suspended();
create trigger kin_links_suspended before insert on public.kin_links
  for each row execute function private.refuse_if_suspended();
create trigger ride_outs_suspended before insert or update on public.ride_outs
  for each row execute function private.refuse_if_suspended();
create trigger ride_meeting_points_suspended before insert or update on public.ride_meeting_points
  for each row execute function private.refuse_if_suspended();
create trigger ride_members_suspended before insert or update on public.ride_members
  for each row execute function private.refuse_if_suspended();
create trigger profiles_suspended before update on public.profiles
  for each row execute function private.refuse_if_suspended();

-- ---------- telling the rider ----------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted'
));

-- As before; news about the rider's own account is always pushed.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind = 'suspension_lifted' or coalesce(
    (
      select case when wants_push.kind like 'friend\_%' then p.friends else p.ride_outs end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- The rider's own suspension now, for the app's card: why, and until when (null: for good).
create function public.my_suspension()
returns table (reason text, until timestamptz, from_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.reason, s.until, s.from_at
  from private.suspensions s
  where s.rider_id = (select auth.uid())
    and s.lifted_at is null
    and s.from_at <= now()
    and (s.until is null or s.until > now())
  order by s.until desc nulls first
  limit 1
$$;

-- ---------- the moderator ----------
-- Handles an open report: 'dismiss', or 'suspend' for 1, 7 or 30 days (null: for good) with a reason
-- the rider is shown. Answers 'done', or 'not_open' when someone handled it meanwhile.
create function public.moderate(report uuid, action text, reason text default null, days integer default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.reports%rowtype;
  tidy text := nullif(btrim(coalesce(moderate.reason, '')), '');
begin
  if not private.is_moderator() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  if moderate.action is null or moderate.action not in ('dismiss', 'suspend') then
    raise exception 'moderation.action' using errcode = '22023';
  end if;
  if moderate.action = 'suspend' and (tidy is null or char_length(tidy) > 500) then
    raise exception 'moderation.reason' using errcode = '22023';
  end if;
  if moderate.action = 'suspend' and moderate.days is not null and moderate.days not in (1, 7, 30) then
    raise exception 'moderation.days' using errcode = '22023';
  end if;

  select * into r from public.reports p where p.id = moderate.report for update;
  if not found then
    raise exception 'moderation.not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'open' then
    return 'not_open';
  end if;

  if moderate.action = 'suspend' then
    insert into private.suspensions (rider_id, until, reason, report_id, created_by)
    values (
      r.target_rider_id,
      case when moderate.days is null then null else now() + make_interval(days => moderate.days) end,
      tidy, r.id, me
    );
    perform private.notify(r.target_rider_id, 'account_suspended');
  end if;

  update public.reports p set
    status = case when moderate.action = 'suspend' then 'actioned' else 'dismissed' end,
    action = moderate.action || coalesce(' ' || moderate.days || 'd', case when moderate.action = 'suspend' then ' for good' end),
    handled_by = me,
    handled_at = now()
  where p.id = r.id;
  return 'done';
end;
$$;

-- Ends a rider's running suspensions early. Whether there was one.
create function public.lift_suspension(rider uuid)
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
  update private.suspensions s set lifted_at = now(), lifted_by = (select auth.uid())
  where s.rider_id = lift_suspension.rider
    and s.lifted_at is null
    and (s.until is null or s.until > now());
  if not found then
    return false;
  end if;
  perform private.notify(lift_suspension.rider, 'suspension_lifted');
  return true;
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.may_post(uuid) from public, anon, authenticated;
revoke all on function private.refuse_if_suspended() from public, anon, authenticated;
revoke all on function public.my_suspension() from public, anon;
revoke all on function public.moderate(uuid, text, text, integer) from public, anon;
revoke all on function public.lift_suspension(uuid) from public, anon;
grant execute on function public.my_suspension() to authenticated;
-- Signed-in riders may call these; without a moderator's role and the second factor they refuse.
grant execute on function public.moderate(uuid, text, text, integer) to authenticated;
grant execute on function public.lift_suspension(uuid) to authenticated;
