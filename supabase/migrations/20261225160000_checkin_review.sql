-- M10 task 5: reviewing flagged check-ins (RK-191; §9 of docs/ARCHITECTURE.md).
--
-- A quest whose check-ins were flagged (`travel`, `tries`) waits for review instead of paying. A
-- moderator with the second factor, never in their own case, sees the waiting runs: the quest, the
-- rider, and each check-in's checkpoint, time, distance and accuracy, flags, and for `travel` how
-- far and how many minutes from the rider's previous check-in (never a speed, RK-150). They open a
-- check-in's photo only as reported photos open (the project owner's rules of 24 Dec 2026): every
-- opening in the audit log, and through the reported-photo Edge Function's 60-second link; no
-- moderator reads the checkin-photos bucket itself. Approving completes the quest and pays its
-- points; rejecting needs a reason the rider sees, pays nothing, and lets them check in again at
-- those checkpoints. Every decision is in the audit log.
--
-- With the project owner's OK of 25 Dec 2026, two additions:
--   1. The rider is told: an inbox entry and a push when the quest is approved or rejected. The
--      reason is in the inbox entry and on the quest page, never in the push (a push can show on a
--      locked phone).
--   2. A rejected check-in's photo goes 30 days after the decision, unless an open report is about
--      the rider, the check-in or its quest. Other check-in photos keep D28 (until the rider deletes
--      them or the account). The chat-photo-cleanup Edge Function deletes the files, on the same
--      terms as chat photos: the database decides, a second look, counts only in the logs.

-- What the rider is told when a review rejects their check-ins.
alter table public.quest_runs add column review_note text check (char_length(review_note) <= 500);

comment on column public.quest_runs.review_note is
  'Why a review didn''t count the flagged check-ins (M10 task 5), shown to the rider.';

create table private.checkin_reviews (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.quest_runs (id) on delete cascade,
  approved boolean not null,
  reason text check (char_length(reason) between 1 and 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz not null default now(),
  check (approved or reason is not null)
);

comment on table private.checkin_reviews is
  'A moderator''s decision on a quest whose check-ins were flagged (M10 task 5). In the audit log.';

create index checkin_reviews_run_idx on private.checkin_reviews (run_id);
create index checkin_reviews_decided_by_idx on private.checkin_reviews (decided_by);

alter table private.checkin_reviews enable row level security;
revoke all on table private.checkin_reviews from public, anon, authenticated, service_role;

create trigger checkin_reviews_audit
  after insert or update or delete on private.checkin_reviews
  for each row execute function private.audit('id');

-- ---------- the rider is told ----------
alter table public.notifications
  add column quest_id uuid references public.quests (id) on delete cascade,
  add column note text check (char_length(note) <= 500);

create index notifications_quest_idx on public.notifications (quest_id) where quest_id is not null;

comment on column public.notifications.quest_id is
  'checkin_approved and checkin_rejected: the quest. Its title, in the rider''s language then, is in destination_name.';
comment on column public.notifications.note is
  'checkin_rejected: the moderator''s reason, shown in the inbox, never pushed.';

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined', 'group_ride',
  'group_reset', 'group_reset_kept', 'group_reset_restored',
  'report_actioned', 'report_dismissed',
  'message_removed', 'message_removed_kept', 'message_restored',
  'direct_message_removed', 'direct_message_removed_kept', 'direct_message_restored',
  'sos_urgent', 'sos_help', 'sos_answer', 'sos_ok', 'sos_expired',
  'safety_friend_added', 'safety_friend_opted_out',
  'service_due',
  'checkin_approved', 'checkin_rejected'
));

-- As before (20261223120000_service_due.sql), and a review's decision is always pushed, as other
-- decisions about the rider are.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind like 'report\_%' or wants_push.kind like 'group\_reset%'
    or wants_push.kind = 'group_opening' or wants_push.kind like 'message\_%'
    or wants_push.kind like 'direct\_message\_%' or wants_push.kind like 'sos\_%'
    or wants_push.kind like 'safety\_%' or wants_push.kind like 'checkin\_%' or coalesce(
    (
      select case
        when wants_push.kind like 'friend\_%' then p.friends
        when wants_push.kind like 'group\_%' then p.groups
        when wants_push.kind like 'service\_%' then p.garage
        else p.ride_outs
      end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- As before (20261222120000_sos_friends.sql), and a review's quest and reason.
drop function public.my_notifications();
create function public.my_notifications()
returns table (
  id uuid,
  kind text,
  created_at timestamptz,
  read_at timestamptz,
  rider_id uuid,
  display_name text,
  avatar_path text,
  ride_out_id uuid,
  destination_name text,
  group_id uuid,
  sos_id uuid,
  quest_id uuid,
  note text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    n.id,
    n.kind,
    n.created_at,
    n.read_at,
    n.actor_id,
    p.display_name,
    case when private.can_see_profile(p.id) then p.avatar_path end,
    case when private.can_see_ride_out(n.ride_out_id) then n.ride_out_id end,
    n.destination_name,
    case when private.is_group_member(n.group_id) then n.group_id end,
    n.sos_id,
    n.quest_id,
    n.note
  from public.notifications n
  left join public.profiles p on p.id = n.actor_id
  where n.rider_id = (select auth.uid())
    and private.notification_stands(n)
  order by n.created_at desc, n.id
  limit 100
$$;

-- As before (20261222120000_sos_friends.sql), and the quest, so a tap opens its page. Never the
-- reason: that is in the inbox only.
drop function public.push_job(uuid);
create function public.push_job(notification uuid)
returns table (
  endpoint text,
  p256dh text,
  auth text,
  language text,
  kind text,
  display_name text,
  rider_id uuid,
  ride_out_id uuid,
  destination_name text,
  group_id uuid,
  sos_id uuid,
  quest_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth, s.language,
    n.kind, p.display_name, n.actor_id,
    case when n.kind <> 'ride_removed' then n.ride_out_id end,
    n.destination_name,
    n.group_id,
    n.sos_id,
    n.quest_id
  from public.notifications n
  join public.push_subscriptions s on s.rider_id = n.rider_id
  left join public.profiles p on p.id = n.actor_id
  where n.id = push_job.notification
    and n.read_at is null
    and private.wants_push(n.rider_id, n.kind)
    and private.notification_stands(n)
$$;

-- An inbox entry for the rider about a review of their quest, its title in their language.
create function private.notify_checkin_review(run uuid, kind text, note text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.notifications (rider_id, kind, quest_id, destination_name, note)
  select r.rider_id, notify_checkin_review.kind, q.id,
    left(coalesce(q.title ->> p.language, q.title ->> 'en', q.title ->> 'lv'), 80),
    notify_checkin_review.note
  from public.quest_runs r
  join public.quests q on q.id = r.quest_id
  join public.profiles p on p.id = r.rider_id
  where r.id = notify_checkin_review.run
$$;

-- ---------- the queue ----------
-- For moderators: quests waiting for review, the oldest first, at most 50. Never the moderator's
-- own. Errors: moderation.forbidden (42501).
create function public.checkin_review_queue()
returns table (
  run_id uuid,
  quest_id uuid,
  quest_title jsonb,
  quest_points integer,
  rider_id uuid,
  display_name text,
  handle text,
  started_at timestamptz,
  checkins jsonb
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
  select r.id, q.id, q.title, q.points, r.rider_id, p.display_name, p.handle, r.started_at,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id,
          'position', cp.position,
          'name', cp.name,
          'at', c.created_at,
          'distance_m', c.distance_m,
          'accuracy_m', c.accuracy_m,
          'status', c.status,
          'flags', to_jsonb(c.flags),
          'has_photo', c.photo_path is not null,
          'previous_km', prev.km,
          'previous_minutes', prev.minutes
        ) order by cp.position), '[]'::jsonb)
      from public.checkins c
      join public.quest_checkpoints cp on cp.id = c.checkpoint_id
      left join lateral (
        -- How far, and how long before, the rider's check-in just before this one was.
        select round((extensions.st_distance(pcp.location, cp.location) / 1000.0)::numeric, 1) as km,
          floor(extract(epoch from c.created_at - x.created_at) / 60)::integer as minutes
        from public.checkins x
        join public.quest_checkpoints pcp on pcp.id = x.checkpoint_id
        where x.rider_id = c.rider_id and x.created_at < c.created_at
          and x.status in ('done', 'flagged', 'rejected')
        order by x.created_at desc
        limit 1
      ) prev on 'travel' = any (c.flags)
      where c.run_id = r.id and c.status in ('done', 'flagged')
    )
  from public.quest_runs r
  join public.quests q on q.id = r.quest_id
  join public.profiles p on p.id = r.rider_id
  where r.review = 'pending'
    and r.status = 'active'
    and r.rider_id <> (select auth.uid())
  order by r.started_at, r.id
  limit 50;
end;
$$;

-- ---------- a check-in's photo ----------
-- The file of a check-in's photo in a quest waiting for review, for the reported-photo Edge
-- Function, which calls this with the moderator's own session and gives back a link valid for 60
-- seconds. Every opening is in the audit log. Null, and nothing logged, for a check-in not waiting
-- for review, without a photo, or the moderator's own. Errors: moderation.forbidden (42501).
create function public.open_checkin_photo(checkin uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  photo text;
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  select c.photo_path into photo
  from public.checkins c
  join public.quest_runs r on r.id = c.run_id
  where c.id = open_checkin_photo.checkin
    and r.review = 'pending'
    and c.rider_id <> me;
  if photo is null then
    return null;
  end if;
  insert into public.admin_audit_log (actor_id, action, table_name, row_id, after)
  values (me, 'view', 'checkins', open_checkin_photo.checkin::text,
          jsonb_build_object('opened', 'check-in photo'));
  return photo;
end;
$$;

-- ---------- deciding ----------
-- Approve: the quest completes and pays its points. Reject (a reason is needed, shown to the
-- rider): nothing is paid and the flagged check-ins don't count, so the rider can check in there
-- again. Answers 'approved', 'rejected' or 'not_pending'. Errors: moderation.forbidden,
-- moderation.own (42501), moderation.reason (22023).
create function public.answer_checkin_review(run uuid, approve boolean, reason text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  tidy text := nullif(btrim(coalesce(answer_checkin_review.reason, '')), '');
  r public.quest_runs%rowtype;
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  select * into r from public.quest_runs x where x.id = answer_checkin_review.run for update;
  if not found or r.review <> 'pending' or r.status <> 'active' then
    return 'not_pending';
  end if;
  if r.rider_id = me then
    raise exception 'moderation.own' using errcode = '42501';
  end if;
  if not coalesce(answer_checkin_review.approve, false) and (tidy is null or char_length(tidy) > 500) then
    raise exception 'moderation.reason' using errcode = '22023';
  end if;

  if coalesce(answer_checkin_review.approve, false) then
    update public.checkins c set reviewed_by = me, reviewed_at = now()
    where c.run_id = r.id and c.status = 'flagged';
    update public.quest_runs x set
      review = 'approved', status = 'completed', completed_at = now(), review_note = null
    where x.id = r.id;
    insert into private.checkin_reviews (run_id, approved, reason, decided_by)
    values (r.id, true, tidy, me);
    perform private.award_points(
      r.rider_id, (select q.points from public.quests q where q.id = r.quest_id), 'quest', r.id
    );
    perform private.notify_checkin_review(r.id, 'checkin_approved', null);
    return 'approved';
  end if;

  update public.checkins c set status = 'rejected', reviewed_by = me, reviewed_at = now()
  where c.run_id = r.id and c.status = 'flagged';
  update public.quest_runs x set review = 'rejected', review_note = tidy where x.id = r.id;
  insert into private.checkin_reviews (run_id, approved, reason, decided_by)
  values (r.id, false, tidy, me);
  perform private.notify_checkin_review(r.id, 'checkin_rejected', tidy);
  return 'rejected';
end;
$$;

-- ---------- a rejected check-in's photo goes after 30 days ----------
-- Whether a check-in photo is still kept: anything but a rejected check-in's, a rejected one for 30
-- days after its review, and longer while an open report is about the rider, the check-in or its
-- quest run. A file no check-in names (an upload whose check-in never finished) is left as D28 has
-- it, for now.
create function private.checkin_photo_kept(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.checkins c
    where c.photo_path = checkin_photo_kept.name
      and c.status = 'rejected'
      and c.reviewed_at <= now() - interval '30 days'
      and not exists (
        select 1 from public.reports p
        where p.status = 'open'
          and (
            p.target_rider_id = c.rider_id
            or p.evidence ->> 'checkin_id' = c.id::text
            or p.evidence ->> 'run_id' = c.run_id::text
          )
      )
  )
$$;

-- For the chat-photo-cleanup Edge Function only (the service role): up to `batch` check-in photos
-- that may go, oldest first. Their names only, for Storage to delete.
create function public.checkin_photo_files_to_delete(batch integer default 500)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'checkin-photos'
    and not private.checkin_photo_kept(o.name)
  order by o.created_at, o.name
  limit least(greatest(coalesce(checkin_photo_files_to_delete.batch, 500), 1), 1000)
$$;

-- For the same function, a second look written apart from the first: how many of these files are
-- still kept. The function deletes nothing when the answer isn't 0.
create function public.checkin_photo_files_in_use(names text[])
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct f.name)::integer
  from unnest(coalesce(checkin_photo_files_in_use.names, '{}'::text[])) as f (name)
  where not exists (
      select 1 from public.checkins c where c.photo_path = f.name
    )
    or exists (
      select 1 from public.checkins c
      where c.photo_path = f.name
        and (c.status <> 'rejected' or c.reviewed_at is null or c.reviewed_at > now() - interval '30 days')
    )
    or exists (
      select 1 from public.checkins c
      join public.reports p on p.status = 'open'
        and (p.target_rider_id = c.rider_id or p.evidence ->> 'checkin_id' = c.id::text
             or p.evidence ->> 'run_id' = c.run_id::text)
      where c.photo_path = f.name
    )
$$;

-- As before (20261224090000_chat_photos.sql), and the cleanup function is also called when a
-- check-in photo may go.
create or replace function private.chat_photo_cleanup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  address text;
  secret text;
begin
  delete from private.chat_photo_slots s where s.created_at <= now() - interval '24 hours';
  if not exists (select 1 from public.chat_photo_files_to_delete(1))
     and not exists (select 1 from public.checkin_photo_files_to_delete(1)) then
    return;
  end if;
  select v.decrypted_secret into address from vault.decrypted_secrets v where v.name = 'chat_photo_cleanup_url';
  select v.decrypted_secret into secret from vault.decrypted_secrets v where v.name = 'chat_photo_cleanup_secret';
  if address is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := address,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cleanup-secret', secret),
    timeout_milliseconds := 30000
  );
exception
  when others then
    raise warning 'private.chat_photo_cleanup: not called (%)', sqlstate;
end;
$$;

revoke all on function private.notify_checkin_review(uuid, text, text) from public, anon, authenticated;
revoke all on function private.checkin_photo_kept(text) from public, anon, authenticated, service_role;
revoke all on function public.checkin_photo_files_to_delete(integer) from public, anon, authenticated;
revoke all on function public.checkin_photo_files_in_use(text[]) from public, anon, authenticated;
revoke all on function public.my_notifications() from public, anon;
revoke all on function public.push_job(uuid) from public, anon, authenticated;
grant execute on function public.push_job(uuid) to service_role;
grant execute on function public.checkin_photo_files_to_delete(integer) to service_role;
grant execute on function public.checkin_photo_files_in_use(text[]) to service_role;
grant execute on function public.my_notifications() to authenticated;
revoke all on function public.checkin_review_queue() from public, anon;
revoke all on function public.open_checkin_photo(uuid) from public, anon, service_role;
revoke all on function public.answer_checkin_review(uuid, boolean, text) from public, anon;
grant execute on function public.checkin_review_queue() to authenticated;
-- With the moderator's own session (the Edge Function passes it on), so the database checks them.
grant execute on function public.open_checkin_photo(uuid) to authenticated;
grant execute on function public.answer_checkin_review(uuid, boolean, text) to authenticated;
