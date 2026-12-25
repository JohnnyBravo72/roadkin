-- Friend challenges, the database (M11 task 2, RK-151, RK-152, RK-153; D26; docs/ARCHITECTURE.md
-- §4). A rider challenges up to 10 friends to a quest with a deadline of 1 to 30 days; each
-- invited friend accepts or declines. Everyone who completes the quest before the deadline gets
-- the same bonus, at most 3 friend-challenge bonuses in 7 days. Nothing is ranked by time.
--
-- Who sees what: a member who accepted shares their progress on that quest (checkpoints done) with
-- the challenge's other members, whatever quest_progress_visibility says (ARCHITECTURE.md §4); an
-- invited rider sees who asked and the quest, not the members. Nobody ever sees a decline, nor
-- anyone across a block. Every way to reach another rider here checks the friendship, blocks,
-- suspensions (private.may_post) and a daily limit, and can be reported (reports.context
-- 'challenge').

-- ---------- tables ----------
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  -- 'official' comes with M11 task 3.
  kind text not null default 'friend' check (kind in ('friend')),
  quest_id uuid not null references public.quests (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  bonus_points integer not null default 50 check (bonus_points between 0 and 250),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  check (ends_at >= starts_at + interval '1 day' and ends_at <= starts_at + interval '30 days 1 hour')
);

comment on table public.challenges is
  'Friend challenges (RK-151): a quest and a deadline. Written only by create_challenge; read through my_challenges. Closed by challenges-close after the deadline.';

create index challenges_quest_idx on public.challenges (quest_id);
create index challenges_created_by_idx on public.challenges (created_by, created_at);
create index challenges_open_idx on public.challenges (ends_at) where status = 'open';

create table public.challenge_members (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  status text not null default 'invited'
    check (status in ('invited', 'accepted', 'declined', 'left', 'completed')),
  answered_at timestamptz,
  -- When the rider completed the quest within the challenge's time.
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (challenge_id, rider_id),
  check ((status = 'completed') = (completed_at is not null))
);

comment on table public.challenge_members is
  'Who was challenged, and their answer. A decline is never shown to anyone; written only by the challenge functions.';

create index challenge_members_rider_idx on public.challenge_members (rider_id, status);

alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;
revoke all on table public.challenges, public.challenge_members from public, anon, authenticated;
-- Read through my_challenges only; written only by the functions below.

alter table public.notifications
  add column challenge_id uuid references public.challenges (id) on delete cascade;

create index notifications_challenge_idx on public.notifications (challenge_id)
  where challenge_id is not null;

comment on column public.notifications.challenge_id is
  'challenge_invite: the challenge. The entry stands while the invitation does.';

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
  'checkin_approved', 'checkin_rejected',
  'challenge_invite'
));

-- As before (20261225160000_checkin_review.sql), and a challenge is a friend's: the Friends
-- setting decides.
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
        when wants_push.kind like 'friend\_%' or wants_push.kind like 'challenge\_%' then p.friends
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

-- As before (20261219140000_group_rides.sql), and a challenge's invitation stands while it is open
-- and unanswered.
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
      when 'group_opening' then exists (
        select 1
        from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'member'
          and g.status = 'active'
          and g.pending_join_mode is not null
      )
      when 'group_invite' then exists (
        select 1
        from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'invited'
          and g.status = 'active'
      )
      when 'group_request' then exists (
        select 1 from public.group_members m
        where m.group_id = entry.group_id
          and m.rider_id = entry.actor_id
          and private.group_request_open(m)
      ) and exists (
        select 1 from public.group_members a
        where a.group_id = entry.group_id
          and a.rider_id = entry.rider_id
          and a.status = 'member'
          and a.role in ('owner', 'admin')
      )
      when 'group_ride' then exists (
        select 1
        from public.ride_outs r
        join public.group_members m on m.group_id = r.group_id
        where r.id = entry.ride_out_id
          and r.status = 'open'
          and r.departs_at > now()
          and m.rider_id = entry.rider_id
          and m.status = 'member'
      )
      when 'group_joined' then exists (
        select 1 from public.group_members m
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'member'
      )
      when 'challenge_invite' then exists (
        select 1
        from public.challenge_members m
        join public.challenges c on c.id = m.challenge_id
        where m.challenge_id = entry.challenge_id
          and m.rider_id = entry.rider_id
          and m.status = 'invited'
          and c.status = 'open'
          and c.ends_at > now()
      )
      else true
    end
$$;


-- ---------- a suspended rider doesn't challenge ----------
-- As before (20261220100000_group_chat.sql), and challenges: creating one, inviting, accepting.
create or replace function private.refuse_if_suspended()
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
      reaches := new.sender_id = me and new.status = 'pending'
        and (tg_op = 'INSERT' or old.status <> 'pending' or old.created_at <> new.created_at);
    when 'kin_invites' then
      reaches := new.inviter_id = me;
    when 'kin_links' then
      reaches := me in (new.requester_id, new.addressee_id);
    when 'ride_outs' then
      reaches := new.leader_id = me
        and not (tg_op = 'UPDATE' and old.status = 'open' and new.status = 'cancelled');
    when 'ride_meeting_points' then
      reaches := true;
    when 'ride_members' then
      reaches := new.status in ('requested', 'joined')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    when 'profiles' then
      reaches := new.id = me and (
        new.display_name is distinct from old.display_name
        or new.avatar_path is distinct from old.avatar_path
        or new.handle is distinct from old.handle
      );
    when 'groups' then
      reaches := tg_op = 'INSERT'
        or new.name is distinct from old.name
        or new.description is distinct from old.description
        or new.region is distinct from old.region
        or (new.pending_join_mode is not null
            and new.pending_join_mode is distinct from old.pending_join_mode)
        -- A new photo others see (task 9); taking one away reaches nobody.
        or (new.photo_path is not null and new.photo_path is distinct from old.photo_path);
    when 'messages' then
      -- Writing in a chat (task 11); deleting one's own message reaches nobody.
      reaches := tg_op = 'INSERT';
    when 'group_members' then
      reaches := new.status in ('invited', 'requested', 'member')
        and (tg_op = 'INSERT' or old.status is distinct from new.status
             or (new.status = 'requested' and new.asked_at is distinct from old.asked_at));
    when 'challenge_members' then
      -- Challenging a friend, or joining a challenge (M11 task 2); declining, leaving and
      -- finishing reach nobody.
      reaches := new.status in ('invited', 'accepted')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    else
      reaches := true;
  end case;

  if reaches then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;


create trigger challenges_suspended
  before insert or update on public.challenges
  for each row execute function private.refuse_if_suspended();
create trigger challenge_members_suspended
  before insert or update on public.challenge_members
  for each row execute function private.refuse_if_suspended();

-- ---------- helpers ----------
-- How many of the quest's checkpoints the rider has checked in at (done, or flagged and approved).
create function private.quest_checkpoints_done(rider uuid, quest uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct c.checkpoint_id)::integer
  from public.checkins c
  join public.quest_runs r on r.id = c.run_id
  where r.rider_id = quest_checkpoints_done.rider
    and r.quest_id = quest_checkpoints_done.quest
    and (c.status = 'done' or (c.status = 'flagged' and r.review = 'approved'))
$$;

-- ---------- challenging ----------
-- The signed-in rider challenges these friends to a published quest open now, for `days` days.
-- Answers the challenge. Errors (all 22023 unless said): challenge.quest (no such quest open now),
-- challenge.days (not 1–30), challenge.friends (none, more than 10, or any who isn't an accepted
-- friend, or across a block), challenge.daily_limit (5 a day), account.suspended (42501).
create function public.create_challenge(quest uuid, friends uuid[], days integer)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  picked uuid[];
  made uuid;
  today date := (now() at time zone 'Europe/Riga')::date;
begin
  if me is null then
    raise exception 'challenge.forbidden' using errcode = '42501';
  end if;
  if not private.may_post(me) then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  if not private.quest_open(create_challenge.quest) then
    raise exception 'challenge.quest' using errcode = '22023';
  end if;
  if create_challenge.days is null or create_challenge.days not between 1 and 30 then
    raise exception 'challenge.days' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct f), '{}') into picked
  from unnest(coalesce(create_challenge.friends, '{}'::uuid[])) as f
  where f is not null;
  if cardinality(picked) not between 1 and 10 or me = any(picked) or exists (
    select 1 from unnest(picked) as f
    where not private.are_kin(me, f) or private.blocks_between(me, f)
  ) then
    raise exception 'challenge.friends' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('challenge:' || me::text, 0));
  if (
    select count(*) from public.challenges c
    where c.created_by = me and (c.created_at at time zone 'Europe/Riga')::date = today
  ) >= 5 then
    raise exception 'challenge.daily_limit' using errcode = '22023';
  end if;

  insert into public.challenges (quest_id, created_by, ends_at)
  values (create_challenge.quest, me, now() + make_interval(days => create_challenge.days))
  returning id into made;
  insert into public.challenge_members (challenge_id, rider_id, invited_by, status, answered_at)
  values (made, me, me, 'accepted', now());
  insert into public.challenge_members (challenge_id, rider_id, invited_by)
  select made, f, me from unnest(picked) as f;

  -- Each friend's inbox, the quest's title in their language.
  insert into public.notifications (rider_id, kind, actor_id, destination_name, challenge_id)
  select f, 'challenge_invite', me,
    left(coalesce(q.title ->> p.language, q.title ->> 'en', q.title ->> 'lv'), 80), made
  from unnest(picked) as f
  join public.profiles p on p.id = f
  cross join public.quests q
  where q.id = create_challenge.quest;

  -- One who already completed the quest within the time (today) counts at once.
  perform private.challenge_check(made, me);
  return made;
end;
$$;

-- An invited rider answers: 'accepted', 'declined', or 'none' (not invited, or the challenge is
-- over). Accepting shares their progress on the quest with the members. Errors:
-- account.suspended (42501) for accepting while suspended.
create function public.answer_challenge(challenge uuid, accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.challenges%rowtype;
begin
  select * into c from public.challenges x where x.id = answer_challenge.challenge;
  if me is null or not found or c.status <> 'open' or c.ends_at <= now()
     or not exists (
       select 1 from public.challenge_members m
       where m.challenge_id = c.id and m.rider_id = me and m.status = 'invited'
     )
     or private.blocks_between(me, c.created_by) then
    return 'none';
  end if;
  if coalesce(answer_challenge.accept, false) then
    if not private.may_post(me) then
      raise exception 'account.suspended' using errcode = '42501';
    end if;
    update public.challenge_members m set status = 'accepted', answered_at = now()
    where m.challenge_id = c.id and m.rider_id = me;
    perform private.challenge_check(c.id, me);
    return 'accepted';
  end if;
  update public.challenge_members m set status = 'declined', answered_at = now()
  where m.challenge_id = c.id and m.rider_id = me;
  return 'declined';
end;
$$;

-- A member who accepted leaves: 'left' or 'none'. Their progress is no longer shown.
create function public.leave_challenge(challenge uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  update public.challenge_members m set status = 'left', answered_at = now()
  where m.challenge_id = leave_challenge.challenge and m.rider_id = me and m.status = 'accepted';
  return case when found then 'left' else 'none' end;
end;
$$;

-- ---------- finishing ----------
-- Whether this member completed the challenge's quest within its time; if so, marks it and pays
-- the bonus, at most 3 friend-challenge bonuses in 7 days (above it the rest isn't counted).
create function private.challenge_check(challenge uuid, rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c public.challenges%rowtype;
  done_at timestamptz;
begin
  select * into c from public.challenges x where x.id = challenge_check.challenge;
  if not found then
    return;
  end if;
  select r.completed_at into done_at
  from public.quest_runs r
  where r.rider_id = challenge_check.rider and r.quest_id = c.quest_id and r.status = 'completed';
  if done_at is null or done_at < c.starts_at or done_at > c.ends_at then
    return;
  end if;
  update public.challenge_members m set status = 'completed', completed_at = done_at
  where m.challenge_id = c.id and m.rider_id = challenge_check.rider and m.status = 'accepted';
  if not found then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('points:' || challenge_check.rider::text, 0)
  );
  if (
    select count(*) from public.points_ledger l
    where l.rider_id = challenge_check.rider and l.kind = 'challenge'
      and l.created_at > now() - interval '7 days'
  ) < 3 then
    perform private.award_points(challenge_check.rider, c.bonus_points, 'challenge', c.id);
  end if;
end;
$$;

-- When a rider's quest completes: each open challenge on it they accepted.
create function private.challenges_after_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.challenge_check(m.challenge_id, new.rider_id)
  from public.challenge_members m
  join public.challenges c on c.id = m.challenge_id
  where m.rider_id = new.rider_id and m.status = 'accepted'
    and c.quest_id = new.quest_id and c.status = 'open';
  return null;
exception
  when others then
    raise warning 'private.challenges_after_run: not checked (%)', sqlstate;
    return null;
end;
$$;

create trigger quest_runs_challenges
  after update of status on public.quest_runs
  for each row when (new.status = 'completed' and old.status <> 'completed')
  execute function private.challenges_after_run();

-- Nightly: challenges past their deadline close; invitations not answered lapse with them.
create function private.challenges_close()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.challenges c set status = 'closed'
  where c.status = 'open' and c.ends_at <= now();
$$;

select cron.schedule('challenges-close', '15 1 * * *', 'select private.challenges_close()');

-- ---------- reading ----------
-- The signed-in rider's challenges, newest first: the quest, the deadline, who asked, their own
-- answer, and, once they accepted, every member who accepted with how many checkpoints they have
-- done, in alphabetical order. Never a decline, never anyone across a block.
create function public.my_challenges()
returns table (
  id uuid,
  quest_id uuid,
  quest_title jsonb,
  checkpoints integer,
  starts_at timestamptz,
  ends_at timestamptz,
  status text,
  bonus_points integer,
  my_status text,
  mine boolean,
  creator_name text,
  members jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.quest_id, q.title,
    (select count(*)::integer from public.quest_checkpoints k where k.quest_id = c.quest_id),
    c.starts_at, c.ends_at, c.status, c.bonus_points, me.status,
    c.created_by = (select auth.uid()),
    p.display_name,
    case when me.status in ('accepted', 'completed') then (
      select coalesce(jsonb_agg(jsonb_build_object(
          'rider_id', m.rider_id,
          'display_name', mp.display_name,
          'avatar_path', case when private.can_see_profile(mp.id) then mp.avatar_path end,
          'done', private.quest_checkpoints_done(m.rider_id, c.quest_id),
          'completed', m.status = 'completed',
          'me', m.rider_id = (select auth.uid())
        ) order by lower(mp.display_name), m.rider_id), '[]'::jsonb)
      from public.challenge_members m
      join public.profiles mp on mp.id = m.rider_id
      where m.challenge_id = c.id
        and m.status in ('accepted', 'completed')
        and (m.rider_id = (select auth.uid())
             or not private.blocks_between((select auth.uid()), m.rider_id))
    ) else '[]'::jsonb end
  from public.challenge_members me
  join public.challenges c on c.id = me.challenge_id
  join public.quests q on q.id = c.quest_id
  left join public.profiles p on p.id = c.created_by
  where me.rider_id = (select auth.uid())
    and me.status in ('invited', 'accepted', 'completed')
    and (me.status <> 'invited' or (c.status = 'open' and c.ends_at > now()))
    and (c.created_by is null or c.created_by = (select auth.uid())
         or not private.blocks_between((select auth.uid()), c.created_by))
  order by c.created_at desc, c.id
  limit 50
$$;

-- ---------- reporting ----------
-- A rider who was challenged reports the challenger (reports.context 'challenge'): the quest and the
-- deadline go with it, as they were. 'not_found' for a challenge they weren't asked to, or their own.
create function public.report_challenge(challenge uuid, reason text, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  c public.challenges%rowtype;
begin
  select * into c from public.challenges x where x.id = report_challenge.challenge;
  if not found or c.created_by is null or c.created_by = me or not exists (
    select 1 from public.challenge_members m where m.challenge_id = c.id and m.rider_id = me
  ) then
    return 'not_found';
  end if;
  return private.file_report(
    c.created_by, 'challenge', c.id, report_challenge.reason, report_challenge.note,
    jsonb_build_object(
      'quest_title', (select q.title from public.quests q where q.id = c.quest_id),
      'starts_at', c.starts_at, 'ends_at', c.ends_at
    )
  );
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.quest_checkpoints_done(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.challenge_check(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.challenges_after_run() from public, anon, authenticated;
revoke all on function private.challenges_close() from public, anon, authenticated, service_role;
revoke all on function public.create_challenge(uuid, uuid[], integer) from public, anon;
revoke all on function public.answer_challenge(uuid, boolean) from public, anon;
revoke all on function public.leave_challenge(uuid) from public, anon;
revoke all on function public.my_challenges() from public, anon;
grant execute on function public.create_challenge(uuid, uuid[], integer) to authenticated;
grant execute on function public.answer_challenge(uuid, boolean) to authenticated;
grant execute on function public.leave_challenge(uuid) to authenticated;
grant execute on function public.my_challenges() to authenticated;
revoke all on function public.report_challenge(uuid, text, text) from public, anon;
grant execute on function public.report_challenge(uuid, text, text) to authenticated;
