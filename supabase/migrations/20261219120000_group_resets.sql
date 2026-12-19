-- M7 task 9, part 2: Report group by part, and a moderator's reset with a review (RK-223, RK-225;
-- D71). docs/ARCHITECTURE.md §4 and §5.
--
-- - Report group says which part is wrong, its name, description or photo (or none: the group
--   itself), and keeps the photo with the evidence so moderators see what was reported.
-- - From a group's report, a moderator resets that part with a reason: the name becomes a neutral
--   "#" and six characters of the group's id, the description and the photo go. The report counts
--   as actioned, so its reporter hears action was taken (*_review_changes.sql). Each reset is a
--   row of private.group_resets, in the audit log, keeping what it replaced.
-- - The owner is told (group_reset, always pushed), sees why on the group's page, and may ask once
--   for a review; a moderator keeps the reset or puts back what it replaced, and the owner is told
--   either way. Closing a group comes later.

-- ---------- Report group by part ----------
drop function public.report_group(uuid, text, text);
-- Answers 'sent', 'daily_limit' or 'not_found', as before (20261218235500_groups_app.sql).
-- Errors: report.reason, report.note, report.part (22023).
create function public.report_group(grp uuid, reason text, note text default null, part text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  g public.groups%rowtype;
  owner uuid;
begin
  if report_group.part is not null and report_group.part not in ('name', 'description', 'photo') then
    raise exception 'report.part' using errcode = '22023';
  end if;
  select * into g from public.groups x where x.id = report_group.grp;
  if not found then
    return 'not_found';
  end if;
  owner := private.group_owner(g.id);
  if owner is null or owner = me or private.blocks_between(owner, me) or not (
    exists (
      select 1 from public.group_members m
      where m.group_id = g.id and m.rider_id = me and private.group_status_seen(m) is not null
    )
    or (g.status = 'active' and private.join_mode_now(g) in ('anyone', 'ask'))
  ) then
    return 'not_found';
  end if;
  return private.file_report(
    owner, 'group', g.id, report_group.reason, report_group.note,
    jsonb_build_object(
      'group_name', g.name, 'group_description', g.description, 'group_photo', g.photo_path,
      'group_part', report_group.part
    )
  );
end;
$$;

-- ---------- resets ----------
create table private.group_resets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  part text not null check (part in ('name', 'description', 'photo')),
  -- What the reset replaced: the name, the description or the photo's path.
  before text,
  -- Shown to the group's owner.
  reason text not null check (char_length(reason) between 1 and 500),
  report_id uuid references public.reports (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  review_asked_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  review_answer text check (review_answer in ('kept', 'restored')),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);

comment on table private.group_resets is
  'A moderator reset a group''s name, description or photo (task 9), with a reason the owner may ask to have reviewed. In the audit log.';

create index group_resets_group_idx on private.group_resets (group_id);
create index group_resets_report_idx on private.group_resets (report_id);
create index group_resets_created_by_idx on private.group_resets (created_by);
create index group_resets_reviewed_by_idx on private.group_resets (reviewed_by);

alter table private.group_resets enable row level security;
revoke all on table private.group_resets from public, anon, authenticated, service_role;
-- No policy: only the functions below, with their owner's rights, read or write it.

create trigger group_resets_audit
  after insert or update or delete on private.group_resets
  for each row execute function private.audit('id');

-- The owner's notices about a reset: always pushed, like a suspension's, since they are about what
-- the owner put up.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined',
  'group_reset', 'group_reset_kept', 'group_reset_restored',
  'report_actioned', 'report_dismissed'
));

create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind like 'report\_%' or wants_push.kind like 'group\_reset%'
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

-- One notice to the group's owner, naming the group as it was called before a reset of its name.
create function private.notify_reset(grp uuid, kind text, group_name text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  owner uuid := private.group_owner(notify_reset.grp);
begin
  if owner is null then
    return;
  end if;
  delete from public.notifications n
  where n.rider_id = owner and n.kind = notify_reset.kind and n.group_id = notify_reset.grp;
  insert into public.notifications (rider_id, kind, group_id, destination_name)
  values (owner, notify_reset.kind, notify_reset.grp, left(notify_reset.group_name, 80));
  perform private.inbox_signal(owner);
exception
  when others then
    raise warning 'private.notify_reset: % not written (%)', notify_reset.kind, sqlstate;
end;
$$;

-- A moderator resets one part of the reported group. Answers 'done', 'not_open' (handled
-- already) or 'gone' (the group is). Errors: moderation.forbidden, moderation.own (42501),
-- moderation.part, moderation.reason, moderation.not_group (22023), moderation.not_found (P0002).
create function public.reset_group_detail(report uuid, part text, reason text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  tidy text := nullif(btrim(coalesce(reset_group_detail.reason, '')), '');
  r public.reports%rowtype;
  g public.groups%rowtype;
  was text;
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  if reset_group_detail.part is null or reset_group_detail.part not in ('name', 'description', 'photo') then
    raise exception 'moderation.part' using errcode = '22023';
  end if;
  if tidy is null or char_length(tidy) > 500 then
    raise exception 'moderation.reason' using errcode = '22023';
  end if;
  select * into r from public.reports p where p.id = reset_group_detail.report for update;
  if not found then
    raise exception 'moderation.not_found' using errcode = 'P0002';
  end if;
  if r.context <> 'group' or r.context_id is null then
    raise exception 'moderation.not_group' using errcode = '22023';
  end if;
  if r.target_rider_id = me then
    raise exception 'moderation.own' using errcode = '42501';
  end if;
  if r.status <> 'open' and not exists (
    select 1 from private.report_reviews v where v.report_id = r.id and v.answered_at is null
  ) then
    return 'not_open';
  end if;
  select * into g from public.groups x where x.id = r.context_id for update;
  if not found then
    return 'gone';
  end if;

  was := case reset_group_detail.part
    when 'name' then g.name when 'description' then g.description else g.photo_path end;
  update public.groups x set
    name = case when reset_group_detail.part = 'name'
      then '#' || upper(left(replace(g.id::text, '-', ''), 6)) else x.name end,
    description = case when reset_group_detail.part = 'description' then null else x.description end,
    photo_path = case when reset_group_detail.part = 'photo' then null else x.photo_path end
  where x.id = g.id;
  insert into private.group_resets (group_id, part, before, reason, report_id, created_by)
  values (g.id, reset_group_detail.part, was, tidy, r.id, me);
  perform private.notify_reset(g.id, 'group_reset', g.name);

  update public.reports p set
    status = 'actioned', action = 'reset ' || reset_group_detail.part, handled_by = me, handled_at = now()
  where p.id = r.id;
  update private.report_reviews v set answered_at = now()
  where v.report_id = r.id and v.answered_at is null;
  return 'done';
end;
$$;

-- ---------- the owner sees why, and may ask for a review ----------
-- The resets of a group the signed-in rider owns, from the last 30 days, newest first.
create function public.my_group_resets(group_id uuid)
returns table (
  id uuid,
  part text,
  reason text,
  created_at timestamptz,
  review_asked_at timestamptz,
  review_answer text
)
language sql
stable
security definer
set search_path = ''
as $$
  select z.id, z.part, z.reason, z.created_at, z.review_asked_at, z.review_answer
  from private.group_resets z
  where z.group_id = my_group_resets.group_id
    and private.group_role(my_group_resets.group_id) = 'owner'
    and z.created_at > now() - interval '30 days'
  order by z.created_at desc, z.id
$$;

-- Once a reset, by the group's owner, with a note. Answers 'sent', 'already' or 'none'. Errors:
-- moderation.note (22023).
create function public.ask_group_reset_review(reset uuid, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := nullif(btrim(coalesce(ask_group_reset_review.note, '')), '');
  z private.group_resets%rowtype;
begin
  if char_length(tidy) > 500 then
    raise exception 'moderation.note' using errcode = '22023';
  end if;
  select * into z from private.group_resets x where x.id = ask_group_reset_review.reset for update;
  if not found or private.group_role(z.group_id) is distinct from 'owner' then
    return 'none';
  end if;
  if z.review_asked_at is not null then
    return 'already';
  end if;
  update private.group_resets x set review_asked_at = now(), review_note = tidy where x.id = z.id;
  perform private.notify_staff('staff_review_asked', me);
  return 'sent';
end;
$$;

-- For moderators: resets waiting for a review, oldest request first, with what they replaced.
create function public.moderation_group_resets()
returns table (
  id uuid,
  group_id uuid,
  group_name text,
  part text,
  before text,
  reason text,
  created_at timestamptz,
  review_asked_at timestamptz,
  review_note text,
  mine boolean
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
  select z.id, z.group_id, g.name, z.part, z.before, z.reason, z.created_at, z.review_asked_at,
    z.review_note, z.created_by = (select auth.uid())
  from private.group_resets z
  join public.groups g on g.id = z.group_id
  where z.review_asked_at is not null
    and z.review_answer is null
    and private.group_owner(g.id) is distinct from (select auth.uid())
  order by z.review_asked_at, z.id
  limit 50;
end;
$$;

-- A moderator keeps the reset or puts back what it replaced (a photo only if its file is still
-- there). The owner is told either way. Answers 'kept', 'restored' or 'not_asked'. Errors:
-- moderation.forbidden, moderation.own (42501).
create function public.answer_group_reset_review(reset uuid, restore boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  z private.group_resets%rowtype;
  g public.groups%rowtype;
  back boolean := coalesce(answer_group_reset_review.restore, false);
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  select * into z from private.group_resets x where x.id = answer_group_reset_review.reset for update;
  if not found or z.review_asked_at is null or z.review_answer is not null then
    return 'not_asked';
  end if;
  select * into g from public.groups x where x.id = z.group_id for update;
  if private.group_owner(g.id) = me then
    raise exception 'moderation.own' using errcode = '42501';
  end if;
  if back then
    update public.groups x set
      name = case when z.part = 'name' and z.before is not null then z.before else x.name end,
      description = case when z.part = 'description' then z.before else x.description end,
      photo_path = case
        when z.part = 'photo' and exists (
          select 1 from storage.objects o where o.bucket_id = 'group-photos' and o.name = z.before
        ) then z.before
        else x.photo_path end
    where x.id = g.id;
  end if;
  update private.group_resets x set
    review_answer = case when back then 'restored' else 'kept' end,
    reviewed_at = now(),
    reviewed_by = me
  where x.id = z.id;
  perform private.notify_reset(
    g.id, case when back then 'group_reset_restored' else 'group_reset_kept' end,
    -- The name the owner knows it by: before a reset of its name, whatever the answer.
    case when z.part = 'name' and z.before is not null then z.before else g.name end
  );
  return case when back then 'restored' else 'kept' end;
end;
$$;

revoke all on function public.report_group(uuid, text, text, text) from public, anon;
revoke all on function private.notify_reset(uuid, text, text) from public, anon, authenticated;
revoke all on function public.reset_group_detail(uuid, text, text) from public, anon;
revoke all on function public.my_group_resets(uuid) from public, anon;
revoke all on function public.ask_group_reset_review(uuid, text) from public, anon;
revoke all on function public.moderation_group_resets() from public, anon;
revoke all on function public.answer_group_reset_review(uuid, boolean) from public, anon;
grant execute on function public.report_group(uuid, text, text, text) to authenticated;
grant execute on function public.reset_group_detail(uuid, text, text) to authenticated;
grant execute on function public.my_group_resets(uuid) to authenticated;
grant execute on function public.ask_group_reset_review(uuid, text) to authenticated;
grant execute on function public.moderation_group_resets() to authenticated;
grant execute on function public.answer_group_reset_review(uuid, boolean) to authenticated;
