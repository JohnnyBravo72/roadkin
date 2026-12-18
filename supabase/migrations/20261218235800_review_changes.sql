-- The project owner's review of the pending decisions (18 Dec 2026): three changes. docs/PROJECT_PLAN.md
-- (decision log, F12) and docs/ARCHITECTURE.md §4 and §5.
--
-- 1. The reporter hears the outcome (DSA Art. 16(5)): when a moderator handles a report, its
--    reporter gets an inbox entry saying whether action was taken, and may ask once for another
--    look. The entry never says what was done or to whom. Asking is kept apart from the report
--    itself, so the admin audit log, which records every change to a report, never names who
--    reported. The details (wording, how long a reporter may disagree, other ways) are for the
--    February legal check.
-- 2. Before a rider blocks someone, the app names the groups the block ends a place in: groups the
--    rider is in that the other owns, and groups the rider owns that the other is in. Only groups
--    where both are members, which the rider can see already: an invited or asking rider doesn't
--    learn who owns a group this way.
-- 3. Settings › Notifications gets a Groups switch: invitations, requests and, later, group rides
--    and chat. A group becoming more open is still always pushed (D71), and so is a report's outcome.

-- ---------- 3. the Groups switch ----------
alter table public.notification_prefs add column groups boolean not null default true;

create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind like 'report\_%'
    or wants_push.kind = 'group_opening' or coalesce(
    (
      select case
        when wants_push.kind like 'friend\_%' then p.friends
        when wants_push.kind like 'group\_%' then p.groups
        else p.ride_outs
      end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- ---------- 1. the reporter hears the outcome ----------
alter table public.notifications
  add column report_id uuid references public.reports (id) on delete cascade;
create index notifications_report_idx on public.notifications (report_id);

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening',
  'report_actioned', 'report_dismissed'
));

-- A reporter's request for another look, once per report. Not in the audit log: who reported is
-- never shown to staff. Goes with the report (12 months after it is handled).
create table private.report_reviews (
  report_id uuid primary key references public.reports (id) on delete cascade,
  asked_at timestamptz not null default now(),
  note text check (char_length(note) <= 500),
  -- When a moderator handled the report again.
  answered_at timestamptz
);

comment on table private.report_reviews is
  'A reporter asks once for another look at a handled report (DSA Art. 16, 20). Written only by ask_report_review() and moderate(); read by moderation_queue().';

alter table private.report_reviews enable row level security;
revoke all on table private.report_reviews from public, anon, authenticated, service_role;
-- No policy: only the functions below, with their owner's rights, read or write it.

-- Every time a moderator handles a report, the first time or after its reporter asked for another
-- look (moderate() answers the request after this runs), the reporter is told whether action was
-- taken. An earlier entry about the same report goes. Other changes (an account deleted) say nothing.
create function private.reports_tell_reporter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reporter_id is null
     or new.reporter_id = (select auth.uid())
     or new.status = 'open'
     or not (
       old.status = 'open'
       or exists (
         select 1 from private.report_reviews v where v.report_id = new.id and v.answered_at is null
       )
     ) then
    return null;
  end if;
  delete from public.notifications n
  where n.rider_id = new.reporter_id and n.report_id = new.id;
  insert into public.notifications (rider_id, kind, report_id)
  values (
    new.reporter_id,
    case when new.status = 'actioned' then 'report_actioned' else 'report_dismissed' end,
    new.id
  );
  perform private.inbox_signal(new.reporter_id);
  return null;
exception
  when others then
    raise warning 'private.reports_tell_reporter: not written (%)', sqlstate;
    return null;
end;
$$;

create trigger reports_tell_reporter
  after update on public.reports
  for each row execute function private.reports_tell_reporter();

-- From the inbox entry: answers 'sent', 'already' (asked before, or not decided yet) or 'none'
-- (not this rider's entry, or the report is gone). Errors: report.note (22023).
create function public.ask_report_review(notification uuid, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := nullif(btrim(coalesce(ask_report_review.note, '')), '');
  entry public.notifications%rowtype;
  r public.reports%rowtype;
begin
  if char_length(tidy) > 500 then
    raise exception 'report.note' using errcode = '22023';
  end if;
  select * into entry from public.notifications n
  where n.id = ask_report_review.notification and n.rider_id = me and n.report_id is not null;
  if not found then
    return 'none';
  end if;
  select * into r from public.reports p
  where p.id = entry.report_id and p.reporter_id = me
  for update;
  if not found then
    return 'none';
  end if;
  if r.status = 'open' or exists (select 1 from private.report_reviews v where v.report_id = r.id) then
    return 'already';
  end if;
  insert into private.report_reviews (report_id, note) values (r.id, tidy);
  perform private.notify_staff('staff_report_new', r.target_rider_id);
  return 'sent';
end;
$$;

-- As before (20261218230000_moderation_queue.sql), and reports whose reporter asked for another
-- look, with their words, the earlier decision and whether it was the reader's.
drop function public.moderation_queue();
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
  suspended_until timestamptz,
  -- The reporter asked for another look: when, their words, what was decided, and by the reader.
  review_asked_at timestamptz,
  review_note text,
  earlier_status text,
  decided_by_me boolean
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
     order by s.until desc nulls first limit 1),
    v.asked_at,
    v.note,
    case when v.report_id is not null then r.status end,
    case when v.report_id is not null then r.handled_by = (select auth.uid()) end
  from public.reports r
  join public.profiles p on p.id = r.target_rider_id
  left join private.report_reviews v on v.report_id = r.id and v.answered_at is null
  where (r.status = 'open' or v.report_id is not null)
    and r.target_rider_id <> (select auth.uid())
  order by coalesce(v.asked_at, r.created_at), r.id
  limit 50;
end;
$$;

-- As before, and a report whose reporter asked for another look may be handled again; that
-- answers the request, and the reporter hears the new outcome (reports_tell_reporter).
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
  reviewing boolean;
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
  reviewing := exists (
    select 1 from private.report_reviews v where v.report_id = r.id and v.answered_at is null
  );
  if r.status <> 'open' and not reviewing then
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
  update private.report_reviews v set answered_at = now()
  where v.report_id = r.id and v.answered_at is null;
  return 'done';
end;
$$;

-- ---------- 2. what a block ends in groups ----------
-- For the block sheet: the groups a block with this rider ends a place in. 'me': the signed-in
-- rider is a member and this rider owns it; 'them': the signed-in rider owns it and this rider is
-- a member (the trigger rider_blocks_groups, 20261218235000_groups.sql, deletes those places).
create function public.groups_a_block_ends(rider uuid)
returns table (group_id uuid, name text, who_leaves text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, 'me'::text
  from public.group_members mine
  join public.groups g on g.id = mine.group_id
  where mine.rider_id = (select auth.uid())
    and mine.status = 'member'
    and groups_a_block_ends.rider <> (select auth.uid())
    and private.group_owner(g.id) = groups_a_block_ends.rider
    and private.is_group_member(g.id)
  union all
  select g.id, g.name, 'them'::text
  from public.group_members theirs
  join public.groups g on g.id = theirs.group_id
  where theirs.rider_id = groups_a_block_ends.rider
    and theirs.status = 'member'
    and groups_a_block_ends.rider <> (select auth.uid())
    and private.group_owner(g.id) = (select auth.uid())
  order by 2, 1
$$;

revoke all on function private.reports_tell_reporter() from public, anon, authenticated;
revoke all on function public.ask_report_review(uuid, text) from public, anon;
revoke all on function public.moderation_queue() from public, anon;
revoke all on function public.groups_a_block_ends(uuid) from public, anon;
grant execute on function public.ask_report_review(uuid, text) to authenticated;
grant execute on function public.moderation_queue() to authenticated;
grant execute on function public.groups_a_block_ends(uuid) to authenticated;
