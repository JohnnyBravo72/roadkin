-- M7 task 6: groups in the database (RK-204, RK-222, RK-224; D53, D55, D71). docs/ARCHITECTURE.md §4 and §5.
--
-- Riders create groups and choose how others get in: Anyone can join (listed; join at once), Ask to
-- join (listed; an owner or admin approves; the default) or Invite only (never listed). Making a
-- group more open waits 24 hours and tells every member first, so those who didn't agree to it can
-- leave; making it less open applies at once and cancels a change still waiting. The waiting
-- change is read as the mode once due, so no job has to run on time.
--
-- Membership decides everything, in the database: who sees the group, its members and, later, its
-- rides and chat (private.is_group_member). A group whose owner and the rider have blocked each
-- other doesn't exist for that rider. A declined or banned rider is never told: their request
-- looks open. Members of one group see each other's name, photo and @handle and may ask each other
-- to be friends, even with private profiles; owners and admins also see who asks to join. Invited
-- riders stay private until they accept, a block made by either rider ends it, and so does leaving
-- or being removed (the owner approved this on 18 Dec 2026, on these three conditions; tests in
-- groups_privacy.test.sql). Until M13 task 3 only riders on the tester list who said they are 16
-- or older may create, find, ask, join or invite (D55, D77); leaving, declining and answering
-- always work.
--
-- Group rides (task 10) and chat (tasks 11-13) build on this. Name, description and photo editing,
-- and Report group, come with task 9; notifications about invites and requests with task 8.

-- ---------- tables ----------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 40),
  description text check (char_length(description) <= 280),
  join_mode text not null default 'ask' check (join_mode in ('anyone', 'ask', 'invite')),
  -- A change to a more open mode and when it applies (24 hours after it was made).
  pending_join_mode text check (pending_join_mode in ('anyone', 'ask')),
  pending_from timestamptz,
  region text not null check (region in ('riga', 'kurzeme', 'zemgale', 'vidzeme', 'latgale', 'latvia')),
  status text not null default 'active' check (status in ('active', 'closed')),
  -- A moderator's, shown to members (task 9).
  closed_reason text check (char_length(closed_reason) <= 500),
  created_at timestamptz not null default now(),
  check ((pending_join_mode is null) = (pending_from is null))
);

comment on table public.groups is
  'Riders'' groups (D53, D71). Written only by the group functions; members read their own groups, others find listed ones through find_groups().';

create index groups_listed_idx on public.groups (region) where status = 'active';

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  status text not null check (status in ('invited', 'requested', 'declined', 'member', 'banned')),
  invited_by uuid references public.profiles (id) on delete set null,
  joined_at timestamptz,
  -- When the rider last asked to join; a request looks open for 30 days from then.
  asked_at timestamptz,
  -- The rider took a request back; they may ask again 30 days after asking.
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (group_id, rider_id),
  check (role = 'member' or status = 'member'),
  check ((status = 'member') = (joined_at is not null))
);

comment on table public.group_members is
  'Who is in a group, invited, asking, declined or banned. Written only by the group functions. A declined or banned rider is never told.';

create unique index group_members_one_owner on public.group_members (group_id) where role = 'owner';
create index group_members_rider_idx on public.group_members (rider_id, status);
create index group_members_invited_by_idx on public.group_members (invited_by, created_at);

-- Groups joined at once (Anyone can join), for the limit of 5 a day; leaving doesn't undo it.
create table private.group_open_joins (
  rider_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  joined_at timestamptz not null default now()
);

create index group_open_joins_rider_idx on private.group_open_joins (rider_id, joined_at);
create index group_open_joins_group_idx on private.group_open_joins (group_id);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table private.group_open_joins enable row level security;
revoke all on table public.groups from public, anon, authenticated, service_role;
revoke all on table public.group_members from public, anon, authenticated, service_role;
revoke all on table private.group_open_joins from public, anon, authenticated, service_role;
grant select on table public.groups to authenticated;
grant select on table public.group_members to authenticated;

-- ---------- small rules ----------
-- Who may create, find, ask, join and invite: 16 or older, and on the tester list until M13 task 3.
create function private.group_rider()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if not exists (select 1 from public.profiles p where p.id = me and p.age_confirmed_at is not null) then
    raise exception 'group.age' using errcode = '42501';
  end if;
  if not private.is_tester(me) then
    raise exception 'group.testers_only' using errcode = '42501';
  end if;
  return me;
end;
$$;

-- An account at least 7 days old with a photo: needed to make a group listed, and to join one at once.
create function private.group_ready(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = group_ready.rider
      and p.avatar_path is not null
      and p.created_at <= now() - interval '7 days'
  )
$$;

create function private.group_mode_rank(mode text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case group_mode_rank.mode when 'invite' then 0 when 'ask' then 1 when 'anyone' then 2 end
$$;

-- The mode as it applies now: a waiting change counts once it is due.
create function private.join_mode_now(g public.groups)
returns text
language sql
stable
set search_path = ''
as $$
  select case when g.pending_join_mode is not null and g.pending_from <= now()
    then g.pending_join_mode else g.join_mode end
$$;

-- A due change written down, so the next one starts from it. Call with the group's row locked.
create function private.settle_join_mode(grp uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.groups g
  set join_mode = g.pending_join_mode, pending_join_mode = null, pending_from = null
  where g.id = settle_join_mode.grp and g.pending_join_mode is not null and g.pending_from <= now()
$$;

create function private.group_owner(grp uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.rider_id from public.group_members m where m.group_id = group_owner.grp and m.role = 'owner'
$$;

-- Names that would look like RoadKin itself, staff or an emergency service.
create function private.group_name_reserved(name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(group_name_reserved.name) like '%roadkin%'
    or regexp_split_to_array(lower(group_name_reserved.name), '[^[:alnum:]]+') && array[
      'admin', 'administrator', 'administrators', 'moderator', 'moderators', 'mod', 'mods', 'staff',
      'official', 'support', 'system', 'security', 'sos', 'emergency', 'police', 'ambulance',
      'rescue', '112'
    ]
$$;

-- The signed-in rider is a member of this active group, and its owner and they haven't blocked
-- each other. The one rule behind member lists and, later, group rides and chat.
create function private.is_group_member(grp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members m
    join public.groups g on g.id = m.group_id
    where m.group_id = is_group_member.grp
      and m.rider_id = (select auth.uid())
      and m.status = 'member'
      and g.status = 'active'
      and not private.blocks_between(private.group_owner(g.id), (select auth.uid()))
  )
$$;

-- The signed-in rider's role in this group, while they are a member.
create function private.group_role(grp uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.group_members m
  where m.group_id = group_role.grp
    and m.rider_id = (select auth.uid())
    and m.status = 'member'
    and private.is_group_member(group_role.grp)
$$;

-- Where a rider stands, as they may see it: a declined or banned request looks open; one taken
-- back, or older than 30 days, is gone.
create function private.group_status_seen(m public.group_members)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when m.status in ('member', 'invited') then m.status
    when m.withdrawn_at is not null or m.asked_at is null then null
    when m.status = 'banned' then 'requested'
    when m.asked_at > now() - interval '30 days' then 'requested'
  end
$$;

-- A request an owner or admin may still answer.
create function private.group_request_open(m public.group_members)
returns boolean
language sql
stable
set search_path = ''
as $$
  select m.status = 'requested' and m.withdrawn_at is null and m.asked_at > now() - interval '30 days'
$$;

create function private.group_member_count(grp uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.group_members m
  where m.group_id = group_member_count.grp and m.status = 'member'
$$;

create function private.groups_joined(rider uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.group_members m
  where m.rider_id = groups_joined.rider and m.status = 'member'
$$;

-- One rider's group limits are checked one call at a time. Take it before a group's row lock.
create function private.lock_group_rider(rider uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('groups:' || lock_group_rider.rider::text, 0))
$$;

-- ---------- who sees whom ----------
-- The owner approved these on 18 Dec 2026 on three conditions, each tested in
-- groups_privacy.test.sql: a block made by either rider ends it; invited riders stay private until
-- they accept; leaving or being removed ends it at once for both sides (nothing here is kept).

-- The signed-in rider and this rider are members of one active group, and neither has blocked the
-- other. They see each other's profile and may ask each other to be friends.
create function private.shares_group(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members theirs
    join public.group_members mine on mine.group_id = theirs.group_id
    where theirs.rider_id = shares_group.rider
      and theirs.status = 'member'
      and mine.rider_id = (select auth.uid())
      and mine.status = 'member'
      and private.is_group_member(mine.group_id)
  )
  and not private.blocks_between(shares_group.rider, (select auth.uid()))
$$;

-- Whose profile groups show the signed-in rider: fellow members, and to an owner or admin the riders
-- asking to join. An invited rider isn't shown, nor anyone across a block.
create function private.group_shows_profile(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.shares_group(group_shows_profile.rider)
    or (
      exists (
        select 1
        from public.group_members theirs
        join public.group_members mine on mine.group_id = theirs.group_id
        where theirs.rider_id = group_shows_profile.rider
          and private.group_request_open(theirs)
          and mine.rider_id = (select auth.uid())
          and mine.status = 'member'
          and mine.role in ('owner', 'admin')
          and private.is_group_member(mine.group_id)
      )
      and not private.blocks_between(group_shows_profile.rider, (select auth.uid()))
    )
$$;

-- As before (20261205100000_kin_requests.sql), and group members (above).
create or replace function private.can_see_profile(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    rider = (select auth.uid())
    or (
      not exists (
        select 1 from public.rider_blocks rb
        where rb.blocker_id = rider and rb.blocked_id = (select auth.uid())
      )
      and (
        exists (
          select 1 from public.profiles p
          where p.id = rider and p.profile_visibility = 'public' and p.findable_by = 'everyone'
        )
        or private.are_kin((select auth.uid()), rider)
        or private.ride_shows_profile(rider)
        or exists (
          select 1 from public.kin_requests q
          where q.sender_id = rider
            and q.recipient_id = (select auth.uid())
            and q.status = 'pending'
            and q.created_at > now() - interval '30 days'
        )
        or private.group_shows_profile(rider)
      )
    )
$$;

-- As before, and members of one group can ask each other to be friends, like riders on one ride.
create or replace function private.can_reach(rider uuid, found_with text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = rider
      and p.id <> (select auth.uid())
      and not private.blocks_between(p.id, (select auth.uid()))
      and (
        p.findable_by = 'everyone'
        or (
          p.findable_by = 'link'
          and (
            p.handle = lower(ltrim(btrim(coalesce(found_with, '')), '@'))
            or exists (
              select 1 from private.rider_link_tokens t
              where t.rider_id = p.id and t.token = private.normalize_kin_code(found_with)
            )
            or private.ride_shows_profile(p.id)
            or private.rode_together((select auth.uid()), p.id)
            or private.shares_group(p.id)
          )
        )
      )
  )
$$;

-- ---------- read rules ----------
-- The signed-in rider is invited to this group, and its owner and they haven't blocked each other.
create function private.is_group_invited(grp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = is_group_invited.grp
      and m.rider_id = (select auth.uid())
      and m.status = 'invited'
      and not private.blocks_between(private.group_owner(is_group_invited.grp), (select auth.uid()))
  )
$$;

create policy "Members, invited riders and moderators see a group"
  on public.groups
  for select
  to authenticated
  using (private.is_group_member(id) or private.is_group_invited(id) or private.may_moderate());

-- Members see members; owners and admins also who asks, and an invited rider only where they could
-- see that rider anyway (the friend who invited them): invited riders stay private until they
-- accept. A rider's own request is never read here, so a declined one can't be told from an open one.
create policy "Members see their group's members"
  on public.group_members
  for select
  to authenticated
  using (
    (status = 'member' and private.is_group_member(group_id))
    or (rider_id = (select auth.uid()) and status = 'invited')
    or (
      private.group_role(group_id) in ('owner', 'admin')
      and (
        (status = 'invited' and private.can_see_profile(rider_id))
        or (status = 'requested' and withdrawn_at is null and asked_at > now() - interval '30 days')
      )
    )
  );

-- A block made by either rider keeps them out of each other's member lists (a rider reads their
-- own blocks; has_blocked_me reads the others).
create policy "Riders don't see members on the other side of a block"
  on public.group_members
  as restrictive
  for select
  to authenticated
  using (
    not private.has_blocked_me(rider_id)
    and not exists (
      select 1 from public.rider_blocks rb
      where rb.blocker_id = (select auth.uid()) and rb.blocked_id = group_members.rider_id
    )
  );

-- ---------- telling members about a more open mode ----------
alter table public.notifications
  add column group_id uuid references public.groups (id) on delete cascade;
create index notifications_group_idx on public.notifications (group_id);

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening'
));

-- One entry about a group, with its name as it is now (for the push). The same news again replaces
-- the older entry. Never fails the change that caused it.
create function private.notify_group(rider uuid, kind text, grp uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.rider_id = notify_group.rider and n.kind = notify_group.kind and n.group_id = notify_group.grp;
  insert into public.notifications (rider_id, kind, group_id, destination_name)
  select notify_group.rider, notify_group.kind, g.id, left(g.name, 80)
  from public.groups g where g.id = notify_group.grp;
  perform private.inbox_signal(notify_group.rider);
exception
  when others then
    raise warning 'private.notify_group: % not written (%)', notify_group.kind, sqlstate;
end;
$$;

-- A rider who becomes a member while a more open mode waits is told, like those already in (D71).
create function private.group_members_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'member'
     and (tg_op = 'INSERT' or old.status is distinct from 'member')
     and exists (
       select 1 from public.groups g
       where g.id = new.group_id and g.pending_join_mode is not null and g.pending_from > now()
     ) then
    perform private.notify_group(new.rider_id, 'group_opening', new.group_id);
  end if;
  return null;
end;
$$;

create trigger group_members_notify
  after insert or update of status on public.group_members
  for each row execute function private.group_members_notify();

-- As before; group_opening stands while the rider is a member and the change still waits.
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
      else true
    end
$$;

-- As before; a group becoming more open is always pushed: members may want to leave first.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind = 'group_opening' or coalesce(
    (
      select case when wants_push.kind like 'friend\_%' then p.friends else p.ride_outs end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- Replaced: also the group an entry is about, while the rider is still in it.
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
  group_id uuid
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
    case when private.is_group_member(n.group_id) then n.group_id end
  from public.notifications n
  left join public.profiles p on p.id = n.actor_id
  where n.rider_id = (select auth.uid())
    and private.notification_stands(n)
  order by n.created_at desc, n.id
  limit 100
$$;

-- Replaced: also the group, so a push can open it.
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
  group_id uuid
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
    n.group_id
  from public.notifications n
  join public.push_subscriptions s on s.rider_id = n.rider_id
  left join public.profiles p on p.id = n.actor_id
  where n.id = push_job.notification
    and n.read_at is null
    and private.wants_push(n.rider_id, n.kind)
    and private.notification_stands(n)
$$;

-- ---------- a suspended rider ----------
-- As before (20261218210000_moderation.sql), and groups: creating one, changing what others see of
-- it, making it more open, asking, joining, inviting and letting someone in.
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
            and new.pending_join_mode is distinct from old.pending_join_mode);
    when 'group_members' then
      reaches := new.status in ('invited', 'requested', 'member')
        and (tg_op = 'INSERT' or old.status is distinct from new.status
             or (new.status = 'requested' and new.asked_at is distinct from old.asked_at));
    else
      reaches := true;
  end case;

  if reaches then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger groups_suspended before insert or update on public.groups
  for each row execute function private.refuse_if_suspended();
create trigger group_members_suspended before insert or update on public.group_members
  for each row execute function private.refuse_if_suspended();

-- ---------- passing a group on ----------
-- The owner leaves (or their account goes): the longest-serving admin takes over, else the
-- longest-serving member; the last one out deletes the group. Call with the group's row locked.
create function private.pass_group_on(grp uuid, leaving uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  successor uuid;
begin
  select m.rider_id into successor
  from public.group_members m
  where m.group_id = pass_group_on.grp and m.status = 'member' and m.rider_id <> pass_group_on.leaving
  order by (m.role = 'admin') desc, m.joined_at, m.rider_id
  limit 1;
  if successor is null then
    delete from public.groups g where g.id = pass_group_on.grp;
    return;
  end if;
  update public.group_members m set role = 'member'
  where m.group_id = pass_group_on.grp and m.rider_id = pass_group_on.leaving;
  update public.group_members m set role = 'owner'
  where m.group_id = pass_group_on.grp and m.rider_id = successor;
end;
$$;

-- An account being deleted: its groups are passed on first (the rows then go with the profile).
create function private.profiles_pass_groups_on()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  grp uuid;
begin
  for grp in
    select m.group_id from public.group_members m
    where m.rider_id = old.id and m.role = 'owner'
    order by m.group_id
  loop
    perform 1 from public.groups g where g.id = grp for update;
    perform private.pass_group_on(grp, old.id);
  end loop;
  return old;
end;
$$;

create trigger profiles_pass_groups_on
  before delete on public.profiles
  for each row execute function private.profiles_pass_groups_on();

-- A block between a group's owner and a rider: the group no longer exists for that rider, so their
-- place, invite or request goes. A ban stays.
create function private.rider_blocks_groups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.group_members m
  using public.group_members o
  where o.group_id = m.group_id
    and o.role = 'owner'
    and m.status <> 'banned'
    and (
      (o.rider_id = new.blocker_id and m.rider_id = new.blocked_id)
      or (o.rider_id = new.blocked_id and m.rider_id = new.blocker_id)
    );
  return null;
end;
$$;

create trigger rider_blocks_groups
  after insert on public.rider_blocks
  for each row execute function private.rider_blocks_groups();

-- ---------- creating and the join mode ----------
-- A new group, with the signed-in rider as its owner. Errors (22023 unless said): group.name,
-- group.name_reserved, group.description, group.region, group.join_mode, group.not_ready (a listed
-- mode needs an account 7 days old with a photo), group.too_many_owned (3), group.too_many_joined (20).
create function public.create_group(name text, description text, region text, join_mode text default 'ask')
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  tidy text := regexp_replace(btrim(coalesce(create_group.name, '')), '\s+', ' ', 'g');
  about text := nullif(btrim(coalesce(create_group.description, '')), '');
  new_group uuid;
begin
  if char_length(tidy) not between 3 and 40 or tidy ~ '[[:cntrl:]]' then
    raise exception 'group.name' using errcode = '22023';
  end if;
  if private.group_name_reserved(tidy) then
    raise exception 'group.name_reserved' using errcode = '22023';
  end if;
  if char_length(about) > 280 then
    raise exception 'group.description' using errcode = '22023';
  end if;
  if create_group.region is null
     or create_group.region not in ('riga', 'kurzeme', 'zemgale', 'vidzeme', 'latgale', 'latvia') then
    raise exception 'group.region' using errcode = '22023';
  end if;
  if create_group.join_mode is null or create_group.join_mode not in ('anyone', 'ask', 'invite') then
    raise exception 'group.join_mode' using errcode = '22023';
  end if;
  if create_group.join_mode <> 'invite' and not private.group_ready(me) then
    raise exception 'group.not_ready' using errcode = '22023';
  end if;

  perform private.lock_group_rider(me);
  if (select count(*) from public.group_members m where m.rider_id = me and m.role = 'owner') >= 3 then
    raise exception 'group.too_many_owned' using errcode = '22023';
  end if;
  if private.groups_joined(me) >= 20 then
    raise exception 'group.too_many_joined' using errcode = '22023';
  end if;

  insert into public.groups (name, description, region, join_mode)
  values (tidy, about, create_group.region, create_group.join_mode)
  returning id into new_group;
  insert into public.group_members (group_id, rider_id, role, status, joined_at)
  values (new_group, me, 'owner', 'member', now());
  return new_group;
end;
$$;

-- The owner changes how riders get in. A more open mode applies 24 hours later and tells every
-- member now ('pending', when); a less open one applies at once and cancels a change still waiting
-- ('applied'). Errors: group.join_mode, group.not_owner (42501), group.closed, group.not_ready.
create function public.set_join_mode(group_id uuid, join_mode text)
returns table (result text, applies_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  g public.groups%rowtype;
  someone uuid;
begin
  if set_join_mode.join_mode is null or set_join_mode.join_mode not in ('anyone', 'ask', 'invite') then
    raise exception 'group.join_mode' using errcode = '22023';
  end if;
  perform 1 from public.groups x where x.id = set_join_mode.group_id for update;
  if private.group_role(set_join_mode.group_id) is distinct from 'owner' then
    raise exception 'group.not_owner' using errcode = '42501';
  end if;
  perform private.settle_join_mode(set_join_mode.group_id);
  select * into g from public.groups x where x.id = set_join_mode.group_id;

  if private.group_mode_rank(set_join_mode.join_mode) <= private.group_mode_rank(g.join_mode) then
    update public.groups x set join_mode = set_join_mode.join_mode, pending_join_mode = null, pending_from = null
    where x.id = g.id;
    return query select 'applied'::text, now();
    return;
  end if;

  if g.pending_join_mode = set_join_mode.join_mode then
    return query select 'pending'::text, g.pending_from;
    return;
  end if;
  if not private.group_ready(me) then
    raise exception 'group.not_ready' using errcode = '22023';
  end if;
  update public.groups x
  set pending_join_mode = set_join_mode.join_mode, pending_from = now() + interval '24 hours'
  where x.id = g.id;
  for someone in
    select m.rider_id from public.group_members m
    where m.group_id = g.id and m.status = 'member' and m.rider_id <> me
  loop
    perform private.notify_group(someone, 'group_opening', g.id);
  end loop;
  return query select 'pending'::text, now() + interval '24 hours';
end;
$$;

-- ---------- reading ----------
-- Listed groups (Anyone can join, Ask to join) by a part of the name and a region, most members
-- first: never who is in them. With the change still waiting, and where the rider stands.
create function public.find_groups(query text default null, in_region text default null)
returns table (
  id uuid,
  name text,
  description text,
  region text,
  members integer,
  join_mode text,
  pending_join_mode text,
  pending_from timestamptz,
  my_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  wanted text := lower(btrim(coalesce(find_groups.query, '')));
begin
  return query
  select g.id, g.name, g.description, g.region, private.group_member_count(g.id),
    private.join_mode_now(g),
    case when g.pending_from > now() then g.pending_join_mode end,
    case when g.pending_from > now() then g.pending_from end,
    (select private.group_status_seen(m) from public.group_members m
     where m.group_id = g.id and m.rider_id = me)
  from public.groups g
  where g.status = 'active'
    and private.join_mode_now(g) in ('anyone', 'ask')
    and (find_groups.in_region is null or g.region = find_groups.in_region)
    and (wanted = '' or strpos(lower(g.name), wanted) > 0)
    and not private.blocks_between(private.group_owner(g.id), me)
  order by private.group_member_count(g.id) desc, g.created_at desc, g.id
  limit 50;
end;
$$;

-- One group as the signed-in rider may see it: a member, invited, asking, or anyone while it is
-- listed; moderators any. Nothing (as if it didn't exist) otherwise, and across a block with its owner.
create function public.group_page(group_id uuid)
returns table (
  id uuid,
  name text,
  description text,
  region text,
  members integer,
  join_mode text,
  pending_join_mode text,
  pending_from timestamptz,
  status text,
  closed_reason text,
  my_status text,
  my_role text,
  ask_again_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.description, g.region, private.group_member_count(g.id),
    private.join_mode_now(g),
    case when g.pending_from > now() then g.pending_join_mode end,
    case when g.pending_from > now() then g.pending_from end,
    g.status, g.closed_reason,
    private.group_status_seen(m),
    case when m.status = 'member' then m.role end,
    case when m.withdrawn_at is not null and m.asked_at > now() - interval '30 days'
      then m.asked_at + interval '30 days' end
  from public.groups g
  left join public.group_members m on m.group_id = g.id and m.rider_id = (select auth.uid())
  where g.id = group_page.group_id
    and (
      private.may_moderate()
      or (
        not private.blocks_between(private.group_owner(g.id), (select auth.uid()))
        and (
          private.group_status_seen(m) is not null
          or (g.status = 'active' and private.join_mode_now(g) in ('anyone', 'ask'))
        )
      )
    )
$$;

-- The signed-in rider's groups: those they are in, invited to, or asked to join.
create function public.my_groups()
returns table (
  id uuid,
  name text,
  description text,
  region text,
  members integer,
  join_mode text,
  pending_join_mode text,
  pending_from timestamptz,
  status text,
  closed_reason text,
  my_status text,
  my_role text
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.description, g.region, private.group_member_count(g.id),
    private.join_mode_now(g),
    case when g.pending_from > now() then g.pending_join_mode end,
    case when g.pending_from > now() then g.pending_from end,
    g.status, g.closed_reason,
    private.group_status_seen(m),
    case when m.status = 'member' then m.role end
  from public.group_members m
  join public.groups g on g.id = m.group_id
  where m.rider_id = (select auth.uid())
    and private.group_status_seen(m) is not null
    and not private.blocks_between(private.group_owner(g.id), (select auth.uid()))
  order by (m.status = 'member') desc, g.name, g.id
$$;

-- Who is in a group, for its members: owner first, then admins, then by when they joined. Owners
-- and admins also see who is invited and who asks. Never a rider who blocked the reader.
create function public.group_member_list(group_id uuid)
returns table (
  rider_id uuid,
  display_name text,
  handle text,
  avatar_path text,
  role text,
  status text,
  joined_at timestamptz,
  asked_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.rider_id, p.display_name, p.handle, p.avatar_path, m.role,
    case when m.status = 'member' then 'member' when m.status = 'invited' then 'invited' else 'requested' end,
    m.joined_at,
    case when m.status = 'requested' then m.asked_at end
  from public.group_members m
  join public.profiles p on p.id = m.rider_id
  where m.group_id = group_member_list.group_id
    and private.is_group_member(group_member_list.group_id)
    and not private.blocks_between(m.rider_id, (select auth.uid()))
    and (
      m.status = 'member'
      or (
        private.group_role(group_member_list.group_id) in ('owner', 'admin')
        and ((m.status = 'invited' and private.can_see_profile(m.rider_id)) or private.group_request_open(m))
      )
    )
  order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,
    m.status <> 'member', coalesce(m.joined_at, m.asked_at, m.created_at), m.rider_id
$$;

-- ---------- getting in ----------
-- An owner or admin invites a friend; any member may, while the group is listed. Answers 'invited',
-- 'already_member', 'asked' (they asked already: answer their request), 'full', 'daily_limit'
-- (20 in 24 hours) or 'unavailable' (not a friend, a block with the owner, not on the tester list).
-- Errors: group.not_member (42501), group.closed, group.not_allowed (42501).
create function public.invite_to_group(group_id uuid, rider uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  g public.groups%rowtype;
  my_role text;
  theirs public.group_members%rowtype;
begin
  perform private.lock_group_rider(me);
  perform 1 from public.groups x where x.id = invite_to_group.group_id for update;
  perform private.settle_join_mode(invite_to_group.group_id);
  select * into g from public.groups x where x.id = invite_to_group.group_id;
  my_role := private.group_role(invite_to_group.group_id);
  if my_role is null then
    raise exception 'group.not_member' using errcode = '42501';
  end if;
  if g.status <> 'active' then
    raise exception 'group.closed' using errcode = '22023';
  end if;
  if my_role = 'member' and g.join_mode = 'invite' then
    raise exception 'group.not_allowed' using errcode = '42501';
  end if;

  if invite_to_group.rider is null or invite_to_group.rider = me
     or not private.are_kin(me, invite_to_group.rider)
     or private.blocks_between(private.group_owner(g.id), invite_to_group.rider)
     or not private.is_tester(invite_to_group.rider)
     or not exists (
       select 1 from public.profiles p
       where p.id = invite_to_group.rider and p.age_confirmed_at is not null
     ) then
    return 'unavailable';
  end if;

  select * into theirs from public.group_members m
  where m.group_id = g.id and m.rider_id = invite_to_group.rider;
  if found then
    if theirs.status = 'member' then
      return 'already_member';
    elsif theirs.status = 'invited' then
      return 'invited';
    elsif theirs.status = 'banned' then
      return 'unavailable';
    elsif private.group_status_seen(theirs) = 'requested' then
      return 'asked';
    end if;
  end if;

  if (
    select count(*) from public.group_members m
    where m.invited_by = me and m.created_at > now() - interval '24 hours'
  ) >= 20 then
    return 'daily_limit';
  end if;
  if private.group_member_count(g.id) >= 100 then
    return 'full';
  end if;

  insert into public.group_members (group_id, rider_id, role, status, invited_by, created_at)
  values (g.id, invite_to_group.rider, 'member', 'invited', me, now())
  on conflict on constraint group_members_pkey do update
  set status = 'invited', role = 'member', invited_by = me, joined_at = null, asked_at = null,
      withdrawn_at = null, created_at = now();
  return 'invited';
end;
$$;

-- The invited rider says yes or no. Answers 'joined', 'declined' (nobody is told), 'full', 'limit'
-- (in 20 groups already) or 'not_invited'.
create function public.answer_group_invite(group_id uuid, accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := case when answer_group_invite.accept then private.group_rider() else private.current_rider() end;
  g public.groups%rowtype;
  mine public.group_members%rowtype;
begin
  perform private.lock_group_rider(me);
  select * into g from public.groups x where x.id = answer_group_invite.group_id for update;
  select * into mine from public.group_members m
  where m.group_id = answer_group_invite.group_id and m.rider_id = me;
  if not found or mine.status <> 'invited' then
    return 'not_invited';
  end if;
  if not coalesce(answer_group_invite.accept, false) then
    delete from public.group_members m where m.group_id = g.id and m.rider_id = me;
    return 'declined';
  end if;
  if g.status <> 'active' or private.blocks_between(private.group_owner(g.id), me) then
    return 'not_invited';
  end if;
  if private.groups_joined(me) >= 20 then
    return 'limit';
  end if;
  if private.group_member_count(g.id) >= 100 then
    return 'full';
  end if;
  update public.group_members m set status = 'member', joined_at = now()
  where m.group_id = g.id and m.rider_id = me;
  return 'joined';
end;
$$;

-- Asks to join a group whose mode is Ask to join. Answers 'requested' (also when a declined or
-- banned request still waits, so it looks the same), 'already_member', 'invited' (accept the
-- invite instead), 'too_soon' (a request taken back: ask again from ask_again_at), 'limit' (in 20
-- groups), 'daily_limit' (10 requests in 24 hours) or 'unavailable'.
create function public.ask_to_join(group_id uuid)
returns table (result text, ask_again_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  g public.groups%rowtype;
  mine public.group_members%rowtype;
begin
  perform private.lock_group_rider(me);
  perform 1 from public.groups x where x.id = ask_to_join.group_id for update;
  perform private.settle_join_mode(ask_to_join.group_id);
  select * into g from public.groups x where x.id = ask_to_join.group_id;
  if not found or g.status <> 'active' or private.blocks_between(private.group_owner(g.id), me) then
    return query select 'unavailable'::text, null::timestamptz;
    return;
  end if;

  select * into mine from public.group_members m where m.group_id = g.id and m.rider_id = me;
  if found then
    if mine.status = 'member' then
      return query select 'already_member'::text, null::timestamptz;
      return;
    elsif mine.status = 'invited' then
      return query select 'invited'::text, null::timestamptz;
      return;
    elsif mine.withdrawn_at is not null and mine.asked_at > now() - interval '30 days' then
      return query select 'too_soon'::text, mine.asked_at + interval '30 days';
      return;
    elsif private.group_status_seen(mine) = 'requested' then
      return query select 'requested'::text, null::timestamptz;
      return;
    elsif mine.status = 'banned' then
      -- Looks like any request, and reaches nobody.
      update public.group_members m set asked_at = now(), withdrawn_at = null
      where m.group_id = g.id and m.rider_id = me;
      return query select 'requested'::text, null::timestamptz;
      return;
    end if;
  end if;

  if g.join_mode <> 'ask' then
    return query select 'unavailable'::text, null::timestamptz;
    return;
  end if;
  if private.groups_joined(me) >= 20 then
    return query select 'limit'::text, null::timestamptz;
    return;
  end if;
  if (
    select count(*) from public.group_members m
    where m.rider_id = me and m.asked_at > now() - interval '24 hours'
  ) >= 10 then
    return query select 'daily_limit'::text, null::timestamptz;
    return;
  end if;

  insert into public.group_members (group_id, rider_id, role, status, asked_at)
  values (g.id, me, 'member', 'requested', now())
  on conflict on constraint group_members_pkey do update
  set status = 'requested', role = 'member', invited_by = null, joined_at = null, asked_at = now(),
      withdrawn_at = null;
  return query select 'requested'::text, null::timestamptz;
end;
$$;

-- Joins a group whose mode is Anyone can join, at once. Answers 'joined', 'already_member',
-- 'invited', 'requested' (a banned rider: it looks like a request and reaches nobody), 'not_ready'
-- (an account 7 days old with a photo), 'limit' (20 groups), 'daily_limit' (5 a day), 'full' or
-- 'unavailable'.
create function public.join_group(group_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  g public.groups%rowtype;
  mine public.group_members%rowtype;
begin
  perform private.lock_group_rider(me);
  perform 1 from public.groups x where x.id = join_group.group_id for update;
  perform private.settle_join_mode(join_group.group_id);
  select * into g from public.groups x where x.id = join_group.group_id;
  if not found or g.status <> 'active' or private.blocks_between(private.group_owner(g.id), me) then
    return 'unavailable';
  end if;

  select * into mine from public.group_members m where m.group_id = g.id and m.rider_id = me;
  if found then
    if mine.status = 'member' then
      return 'already_member';
    elsif mine.status = 'invited' then
      return 'invited';
    elsif mine.status = 'banned' then
      update public.group_members m set asked_at = now(), withdrawn_at = null
      where m.group_id = g.id and m.rider_id = me;
      return 'requested';
    end if;
  end if;

  if g.join_mode <> 'anyone' then
    return 'unavailable';
  end if;
  if not private.group_ready(me) then
    return 'not_ready';
  end if;
  if private.groups_joined(me) >= 20 then
    return 'limit';
  end if;
  delete from private.group_open_joins j where j.rider_id = me and j.joined_at <= now() - interval '24 hours';
  if (select count(*) from private.group_open_joins j where j.rider_id = me) >= 5 then
    return 'daily_limit';
  end if;
  if private.group_member_count(g.id) >= 100 then
    return 'full';
  end if;

  insert into public.group_members (group_id, rider_id, role, status, joined_at)
  values (g.id, me, 'member', 'member', now())
  on conflict on constraint group_members_pkey do update
  set status = 'member', role = 'member', invited_by = null, joined_at = now(), asked_at = null,
      withdrawn_at = null;
  insert into private.group_open_joins (rider_id, group_id) values (me, g.id);
  return 'joined';
end;
$$;

-- An owner or admin answers a request. Answers 'joined', 'declined' (the rider isn't told: their
-- request looks open for 30 days), 'full', 'limit' (the rider is in 20 groups) or 'not_pending'.
-- Errors: group.not_admin (42501), group.closed.
create function public.answer_join_request(group_id uuid, rider uuid, accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  g public.groups%rowtype;
  theirs public.group_members%rowtype;
begin
  perform private.lock_group_rider(answer_join_request.rider);
  select * into g from public.groups x where x.id = answer_join_request.group_id for update;
  if private.group_role(answer_join_request.group_id) not in ('owner', 'admin')
     or private.group_role(answer_join_request.group_id) is null then
    raise exception 'group.not_admin' using errcode = '42501';
  end if;
  select * into theirs from public.group_members m
  where m.group_id = g.id and m.rider_id = answer_join_request.rider;
  if not found or not private.group_request_open(theirs)
     or private.blocks_between(private.group_owner(g.id), answer_join_request.rider) then
    return 'not_pending';
  end if;
  if not coalesce(answer_join_request.accept, false) then
    update public.group_members m set status = 'declined'
    where m.group_id = g.id and m.rider_id = answer_join_request.rider;
    return 'declined';
  end if;
  if g.status <> 'active' then
    raise exception 'group.closed' using errcode = '22023';
  end if;
  if private.groups_joined(answer_join_request.rider) >= 20 then
    return 'limit';
  end if;
  if private.group_member_count(g.id) >= 100 then
    return 'full';
  end if;
  update public.group_members m set status = 'member', joined_at = now()
  where m.group_id = g.id and m.rider_id = answer_join_request.rider;
  return 'joined';
end;
$$;

-- ---------- leaving and removing ----------
-- Leaves a group, declines an invite or takes a request back; nobody is told. An owner who leaves
-- passes the group on; the last one out deletes it. Answers 'left', 'withdrawn' (ask again from
-- ask_again_at) or 'not_member'.
create function public.leave_group(group_id uuid)
returns table (result text, ask_again_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  mine public.group_members%rowtype;
begin
  perform 1 from public.groups x where x.id = leave_group.group_id for update;
  select * into mine from public.group_members m where m.group_id = leave_group.group_id and m.rider_id = me;
  if not found or private.group_status_seen(mine) is null then
    return query select 'not_member'::text, null::timestamptz;
    return;
  end if;
  if mine.status in ('member', 'invited') then
    if mine.role = 'owner' then
      perform private.pass_group_on(leave_group.group_id, me);
    end if;
    delete from public.group_members m where m.group_id = leave_group.group_id and m.rider_id = me;
    return query select 'left'::text, null::timestamptz;
    return;
  end if;
  -- A request, whatever became of it: it looks taken back, and asking again waits 30 days from it.
  update public.group_members m set withdrawn_at = now()
  where m.group_id = leave_group.group_id and m.rider_id = me;
  return query select 'withdrawn'::text, mine.asked_at + interval '30 days';
end;
$$;

-- An owner or admin removes a member, cancels an invite or turns down a request, or bans the rider
-- (who can't ask again and isn't told). Admins can't remove the owner or other admins. Removing a
-- banned rider lifts the ban. Answers 'removed', 'banned' or 'not_member'. Errors: group.not_admin
-- (42501), group.not_allowed (42501).
create function public.remove_from_group(group_id uuid, rider uuid, ban boolean default false)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  my_role text;
  theirs public.group_members%rowtype;
begin
  perform 1 from public.groups x where x.id = remove_from_group.group_id for update;
  my_role := private.group_role(remove_from_group.group_id);
  if my_role is null or my_role not in ('owner', 'admin') then
    raise exception 'group.not_admin' using errcode = '42501';
  end if;
  select * into theirs from public.group_members m
  where m.group_id = remove_from_group.group_id and m.rider_id = remove_from_group.rider;
  if not found or remove_from_group.rider = me then
    return 'not_member';
  end if;
  if theirs.role = 'owner' or (theirs.role = 'admin' and my_role <> 'owner') then
    raise exception 'group.not_allowed' using errcode = '42501';
  end if;
  if coalesce(remove_from_group.ban, false) then
    update public.group_members m
    set status = 'banned', role = 'member', joined_at = null, asked_at = null, withdrawn_at = null,
        invited_by = null
    where m.group_id = remove_from_group.group_id and m.rider_id = remove_from_group.rider;
    return 'banned';
  end if;
  delete from public.group_members m
  where m.group_id = remove_from_group.group_id and m.rider_id = remove_from_group.rider;
  return 'removed';
end;
$$;

-- The owner makes a member an admin (at most 5) or an admin a member. Answers 'done',
-- 'too_many_admins' or 'not_member'. Errors: group.not_owner (42501), group.role.
create function public.set_group_role(group_id uuid, rider uuid, role text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  theirs public.group_members%rowtype;
begin
  if set_group_role.role is null or set_group_role.role not in ('admin', 'member') then
    raise exception 'group.role' using errcode = '22023';
  end if;
  perform 1 from public.groups x where x.id = set_group_role.group_id for update;
  if private.group_role(set_group_role.group_id) is distinct from 'owner' then
    raise exception 'group.not_owner' using errcode = '42501';
  end if;
  select * into theirs from public.group_members m
  where m.group_id = set_group_role.group_id and m.rider_id = set_group_role.rider;
  if not found or theirs.status <> 'member' or theirs.role = 'owner' then
    return 'not_member';
  end if;
  if set_group_role.role = 'admin' and theirs.role <> 'admin' and (
    select count(*) from public.group_members m
    where m.group_id = set_group_role.group_id and m.role = 'admin'
  ) >= 5 then
    return 'too_many_admins';
  end if;
  update public.group_members m set role = set_group_role.role
  where m.group_id = set_group_role.group_id and m.rider_id = set_group_role.rider;
  return 'done';
end;
$$;

-- The owner hands the group to a member and stays on as an admin (or a member, with 5 admins
-- already). A listed group needs a new owner whose account is 7 days old with a photo. Answers
-- 'done', 'not_ready' or 'not_member'. Errors: group.not_owner (42501).
create function public.hand_over_group(group_id uuid, rider uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  g public.groups%rowtype;
  theirs public.group_members%rowtype;
begin
  perform 1 from public.groups x where x.id = hand_over_group.group_id for update;
  if private.group_role(hand_over_group.group_id) is distinct from 'owner' then
    raise exception 'group.not_owner' using errcode = '42501';
  end if;
  perform private.settle_join_mode(hand_over_group.group_id);
  select * into g from public.groups x where x.id = hand_over_group.group_id;
  select * into theirs from public.group_members m
  where m.group_id = g.id and m.rider_id = hand_over_group.rider;
  if not found or theirs.status <> 'member' or hand_over_group.rider = me then
    return 'not_member';
  end if;
  if (g.join_mode <> 'invite' or g.pending_join_mode is not null)
     and not private.group_ready(hand_over_group.rider) then
    return 'not_ready';
  end if;
  update public.group_members m
  set role = case when (
    select count(*) from public.group_members a
    where a.group_id = g.id and a.role = 'admin' and a.rider_id <> hand_over_group.rider
  ) < 5 then 'admin' else 'member' end
  where m.group_id = g.id and m.rider_id = me;
  update public.group_members m set role = 'owner'
  where m.group_id = g.id and m.rider_id = hand_over_group.rider;
  return 'done';
end;
$$;

-- ---------- retention ----------
-- Requests 30 days old (answered or not, or taken back) go; bans stay. The log of open joins
-- keeps a day.
create function private.delete_old_group_requests()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.group_members m
  where m.status in ('requested', 'declined')
    and coalesce(m.asked_at, m.created_at) <= now() - interval '30 days';
  get diagnostics deleted = row_count;
  delete from private.group_open_joins j where j.joined_at <= now() - interval '24 hours';
  return deleted;
end;
$$;

select cron.schedule('delete-old-group-requests', '17 4 * * *', 'select private.delete_old_group_requests()');

-- ---------- who may call what ----------
revoke all on function private.group_rider() from public, anon, authenticated;
revoke all on function private.group_ready(uuid) from public, anon, authenticated;
revoke all on function private.group_mode_rank(text) from public, anon, authenticated;
revoke all on function private.join_mode_now(public.groups) from public, anon, authenticated;
revoke all on function private.settle_join_mode(uuid) from public, anon, authenticated;
revoke all on function private.group_owner(uuid) from public, anon, authenticated;
revoke all on function private.is_group_invited(uuid) from public, anon, authenticated;
revoke all on function private.group_name_reserved(text) from public, anon, authenticated;
revoke all on function private.is_group_member(uuid) from public, anon, authenticated;
revoke all on function private.group_role(uuid) from public, anon, authenticated;
revoke all on function private.group_status_seen(public.group_members) from public, anon, authenticated;
revoke all on function private.group_request_open(public.group_members) from public, anon, authenticated;
revoke all on function private.group_member_count(uuid) from public, anon, authenticated;
revoke all on function private.groups_joined(uuid) from public, anon, authenticated;
revoke all on function private.lock_group_rider(uuid) from public, anon, authenticated;
revoke all on function private.shares_group(uuid) from public, anon, authenticated;
revoke all on function private.group_shows_profile(uuid) from public, anon, authenticated;
revoke all on function private.notify_group(uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.group_members_notify() from public, anon, authenticated;
revoke all on function private.pass_group_on(uuid, uuid) from public, anon, authenticated;
revoke all on function private.profiles_pass_groups_on() from public, anon, authenticated;
revoke all on function private.rider_blocks_groups() from public, anon, authenticated;
revoke all on function private.delete_old_group_requests() from public, anon, authenticated, service_role;
-- The read rules call these as the signed-in rider; they only ever answer about the caller.
grant execute on function private.is_group_member(uuid) to authenticated;
grant execute on function private.group_role(uuid) to authenticated;
grant execute on function private.is_group_invited(uuid) to authenticated;

revoke all on function public.my_notifications() from public, anon;
revoke all on function public.push_job(uuid) from public, anon, authenticated;
-- The function that sends pushes (supabase/functions/notify) calls it with the service role.
grant execute on function public.push_job(uuid) to service_role;
grant execute on function public.my_notifications() to authenticated;

revoke all on function public.create_group(text, text, text, text) from public, anon;
revoke all on function public.set_join_mode(uuid, text) from public, anon;
revoke all on function public.find_groups(text, text) from public, anon;
revoke all on function public.group_page(uuid) from public, anon;
revoke all on function public.my_groups() from public, anon;
revoke all on function public.group_member_list(uuid) from public, anon;
revoke all on function public.invite_to_group(uuid, uuid) from public, anon;
revoke all on function public.answer_group_invite(uuid, boolean) from public, anon;
revoke all on function public.ask_to_join(uuid) from public, anon;
revoke all on function public.join_group(uuid) from public, anon;
revoke all on function public.answer_join_request(uuid, uuid, boolean) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.remove_from_group(uuid, uuid, boolean) from public, anon;
revoke all on function public.set_group_role(uuid, uuid, text) from public, anon;
revoke all on function public.hand_over_group(uuid, uuid) from public, anon;
grant execute on function public.create_group(text, text, text, text) to authenticated;
grant execute on function public.set_join_mode(uuid, text) to authenticated;
grant execute on function public.find_groups(text, text) to authenticated;
grant execute on function public.group_page(uuid) to authenticated;
grant execute on function public.my_groups() to authenticated;
grant execute on function public.group_member_list(uuid) to authenticated;
grant execute on function public.invite_to_group(uuid, uuid) to authenticated;
grant execute on function public.answer_group_invite(uuid, boolean) to authenticated;
grant execute on function public.ask_to_join(uuid) to authenticated;
grant execute on function public.join_group(uuid) to authenticated;
grant execute on function public.answer_join_request(uuid, uuid, boolean) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.remove_from_group(uuid, uuid, boolean) to authenticated;
grant execute on function public.set_group_role(uuid, uuid, text) to authenticated;
grant execute on function public.hand_over_group(uuid, uuid) to authenticated;
