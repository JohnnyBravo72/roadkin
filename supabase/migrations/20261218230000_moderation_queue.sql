-- M7 task 5: what the moderation app needs from the database (RK-108, RK-225; D55). docs/ARCHITECTURE.md §4 and §5.
--
-- The queue: open reports, oldest first, with the reported rider's name and history; the reporter
-- is never shown. Running suspensions, with the rider's request for a review. A suspended rider asks
-- once per suspension for a review; a moderator lifts the suspension or keeps it, and the rider is
-- told either way. Moderators hear of new reports and review requests by push, at most once an hour
-- for reports.
--
-- Nobody moderates their own case: a moderator doesn't see or handle reports about themselves, nor
-- lift or review their own suspension. Those wait for another moderator. A suspended moderator
-- doesn't moderate at all until the suspension ends.

-- ---------- the review ----------
alter table private.suspensions
  add column review_asked_at timestamptz,
  -- The rider's own words, up to 500 characters; may be empty.
  add column review_note text check (char_length(review_note) <= 500),
  add column review_answer text check (review_answer in ('kept', 'lifted')),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add check (review_answer is null or review_asked_at is not null);

create index suspensions_reviewed_by_idx on private.suspensions (reviewed_by);

-- ---------- nobody moderates their own case ----------
-- A moderator with the second factor who isn't suspended.
create function private.may_moderate()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_moderator() and private.may_post((select auth.uid()))
$$;

drop policy "Moderators read reports" on public.reports;
create policy "Moderators read reports"
  on public.reports
  for select
  to authenticated
  using (private.may_moderate() and target_rider_id <> (select auth.uid()));

-- ---------- what lands in the inbox ----------
--   staff_report_new     a staff member: new reports wait (at most one an hour)
--   staff_review_asked   a staff member: a suspended rider asks for a review
--   suspension_kept      the rider: a moderator looked again and kept the suspension
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked'
));

-- As before; staff news stands only while the rider is still staff.
create or replace function private.notification_stands(entry public.notifications)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    entry.created_at > now() - interval '30 days'
    and (entry.actor_id is null or not private.blocks_between(entry.rider_id, entry.actor_id))
    and case entry.kind
      when 'friend_request' then exists (
        select 1 from public.kin_requests q
        where q.sender_id = entry.actor_id
          and q.recipient_id = entry.rider_id
          and q.status = 'pending'
          and q.created_at > now() - interval '30 days'
      )
      when 'friend_accepted' then private.are_kin(entry.rider_id, entry.actor_id)
      when 'ride_request' then exists (
        select 1
        from public.ride_members m
        join public.ride_outs r on r.id = m.ride_out_id
        where m.ride_out_id = entry.ride_out_id
          and m.user_id = entry.actor_id
          and m.status = 'requested'
          and r.status = 'open'
          and r.departs_at > now()
      )
      when 'staff_report_new' then exists (select 1 from private.staff s where s.user_id = entry.rider_id)
      when 'staff_review_asked' then exists (select 1 from private.staff s where s.user_id = entry.rider_id)
      else true
    end
$$;

-- As before; news about the rider's own account, and staff work, are always pushed.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%' or coalesce(
    (
      select case when wants_push.kind like 'friend\_%' then p.friends else p.ride_outs end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- Tells every staff member but the one in question.
create function private.notify_staff(kind text, but uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  member uuid;
begin
  for member in
    select s.user_id from private.staff s where s.user_id is distinct from notify_staff.but
  loop
    -- New reports: once an hour is enough; the queue shows them all.
    if notify_staff.kind = 'staff_report_new' and exists (
      select 1 from public.notifications n
      where n.rider_id = member and n.kind = 'staff_report_new'
        and n.created_at > now() - interval '1 hour'
    ) then
      continue;
    end if;
    perform private.notify(member, notify_staff.kind);
  end loop;
end;
$$;

create function private.reports_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify_staff('staff_report_new', new.target_rider_id);
  return null;
end;
$$;

create trigger reports_notify
  after insert on public.reports
  for each row execute function private.reports_notify();

-- ---------- the suspended rider ----------
-- Replaced: the card also shows whether a review was asked for, and how it went.
drop function public.my_suspension();
create function public.my_suspension()
returns table (
  reason text,
  until timestamptz,
  from_at timestamptz,
  review_asked_at timestamptz,
  review_answer text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.reason, s.until, s.from_at, s.review_asked_at, s.review_answer
  from private.suspensions s
  where s.rider_id = (select auth.uid())
    and s.lifted_at is null
    and s.from_at <= now()
    and (s.until is null or s.until > now())
  order by s.until desc nulls first
  limit 1
$$;

-- Asks once for a review of the running suspension, with an optional note. Answers 'sent',
-- 'already' (asked before) or 'none' (not suspended now).
create function public.ask_review(note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := nullif(btrim(coalesce(ask_review.note, '')), '');
  running private.suspensions%rowtype;
begin
  if char_length(tidy) > 500 then
    raise exception 'moderation.note' using errcode = '22023';
  end if;
  select * into running from private.suspensions s
  where s.rider_id = me
    and s.lifted_at is null
    and s.from_at <= now()
    and (s.until is null or s.until > now())
  order by s.until desc nulls first
  limit 1
  for update;
  if not found then
    return 'none';
  end if;
  if running.review_asked_at is not null then
    return 'already';
  end if;
  update private.suspensions s set review_asked_at = now(), review_note = tidy where s.id = running.id;
  perform private.notify_staff('staff_review_asked', me);
  return 'sent';
end;
$$;

-- ---------- the moderator ----------
-- Open reports, oldest first, with what a moderator needs to decide. Never who reported.
create function public.moderation_queue()
returns table (
  id uuid,
  created_at timestamptz,
  context text,
  context_id uuid,
  reason text,
  note text,
  evidence jsonb,
  rider_id uuid,
  display_name text,
  handle text,
  -- About the same rider: open reports (this one too), reports handled before, suspensions before.
  open_reports integer,
  handled_reports integer,
  suspensions integer,
  suspended boolean,
  -- Null while suspended: for good.
  suspended_until timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  return query
  select r.id, r.created_at, r.context, r.context_id, r.reason, r.note, r.evidence,
    r.target_rider_id, p.display_name, p.handle,
    (select count(*)::integer from public.reports o
     where o.target_rider_id = r.target_rider_id and o.status = 'open'),
    (select count(*)::integer from public.reports o
     where o.target_rider_id = r.target_rider_id and o.status <> 'open'),
    (select count(*)::integer from private.suspensions s where s.rider_id = r.target_rider_id),
    not private.may_post(r.target_rider_id),
    (select s.until from private.suspensions s
     where s.rider_id = r.target_rider_id and s.lifted_at is null and s.from_at <= now()
       and (s.until is null or s.until > now())
     order by s.until desc nulls first limit 1)
  from public.reports r
  join public.profiles p on p.id = r.target_rider_id
  where r.status = 'open'
    and r.target_rider_id <> (select auth.uid())
  order by r.created_at, r.id
  limit 50;
end;
$$;

-- Running suspensions, those waiting for a review first. Never the moderator's own.
create function public.moderation_suspensions()
returns table (
  id uuid,
  rider_id uuid,
  display_name text,
  handle text,
  from_at timestamptz,
  until timestamptz,
  reason text,
  -- Whether the moderator asking made this decision: a review is better left to another one.
  mine boolean,
  review_asked_at timestamptz,
  review_note text,
  review_answer text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  return query
  select s.id, s.rider_id, p.display_name, p.handle, s.from_at, s.until, s.reason,
    s.created_by is not distinct from (select auth.uid()),
    s.review_asked_at, s.review_note, s.review_answer
  from private.suspensions s
  join public.profiles p on p.id = s.rider_id
  where s.lifted_at is null
    and (s.until is null or s.until > now())
    and s.rider_id <> (select auth.uid())
  order by (s.review_asked_at is not null and s.review_answer is null) desc, s.from_at desc, s.id
  limit 100;
end;
$$;

-- Answers a review: lift the suspension, or keep it. 'done', or 'not_waiting' when there is no
-- review waiting (answered meanwhile, or the suspension ended).
create function public.answer_review(suspension uuid, lift boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  s private.suspensions%rowtype;
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  if answer_review.lift is null then
    raise exception 'moderation.action' using errcode = '22023';
  end if;
  select * into s from private.suspensions x where x.id = answer_review.suspension for update;
  if not found then
    raise exception 'moderation.not_found' using errcode = 'P0002';
  end if;
  if s.rider_id = me then
    raise exception 'moderation.own' using errcode = '42501';
  end if;
  if s.review_asked_at is null or s.review_answer is not null or s.lifted_at is not null
     or (s.until is not null and s.until <= now()) then
    return 'not_waiting';
  end if;

  update private.suspensions x set
    review_answer = case when answer_review.lift then 'lifted' else 'kept' end,
    reviewed_at = now(),
    reviewed_by = me,
    lifted_at = case when answer_review.lift then now() end,
    lifted_by = case when answer_review.lift then me end
  where x.id = s.id;
  perform private.notify(s.rider_id, case when answer_review.lift then 'suspension_lifted' else 'suspension_kept' end);
  return 'done';
end;
$$;

-- As before, except that a moderator can't handle a report about themselves, nor moderate while suspended.
create or replace function public.moderate(report uuid, action text, reason text default null, days integer default null)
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
  if not private.may_moderate() then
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
  if r.target_rider_id = me then
    raise exception 'moderation.own' using errcode = '42501';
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

-- As before, except that a moderator can't lift their own suspension, nor any while suspended.
create or replace function public.lift_suspension(rider uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  if lift_suspension.rider = (select auth.uid()) then
    raise exception 'moderation.own' using errcode = '42501';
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
revoke all on function private.may_moderate() from public, anon, authenticated;
revoke all on function private.notify_staff(text, uuid) from public, anon, authenticated;
revoke all on function private.reports_notify() from public, anon, authenticated;
revoke all on function public.my_suspension() from public, anon;
revoke all on function public.ask_review(text) from public, anon;
revoke all on function public.moderation_queue() from public, anon;
revoke all on function public.moderation_suspensions() from public, anon;
revoke all on function public.answer_review(uuid, boolean) from public, anon;
-- The read rule on reports calls it as the signed-in rider; it only ever answers about the caller.
grant execute on function private.may_moderate() to authenticated;
grant execute on function public.my_suspension() to authenticated;
grant execute on function public.ask_review(text) to authenticated;
-- Signed-in riders may call these; without a moderator's role and the second factor they refuse.
grant execute on function public.moderation_queue() to authenticated;
grant execute on function public.moderation_suspensions() to authenticated;
grant execute on function public.answer_review(uuid, boolean) to authenticated;
