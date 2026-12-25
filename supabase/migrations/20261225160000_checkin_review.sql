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
    return 'approved';
  end if;

  update public.checkins c set status = 'rejected', reviewed_by = me, reviewed_at = now()
  where c.run_id = r.id and c.status = 'flagged';
  update public.quest_runs x set review = 'rejected', review_note = tidy where x.id = r.id;
  insert into private.checkin_reviews (run_id, approved, reason, decided_by)
  values (r.id, false, tidy, me);
  return 'rejected';
end;
$$;

revoke all on function public.checkin_review_queue() from public, anon;
revoke all on function public.open_checkin_photo(uuid) from public, anon, service_role;
revoke all on function public.answer_checkin_review(uuid, boolean, text) from public, anon;
grant execute on function public.checkin_review_queue() to authenticated;
-- With the moderator's own session (the Edge Function passes it on), so the database checks them.
grant execute on function public.open_checkin_photo(uuid) to authenticated;
grant execute on function public.answer_checkin_review(uuid, boolean, text) to authenticated;
