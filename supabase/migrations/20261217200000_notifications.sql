-- M6 task 3, first half: the inbox behind Home's bell (RK-212, D76). docs/ARCHITECTURE.md §4 and §5.
-- Push (RK-206) comes with the second half and starts from the same private.notify().
--
-- What lands in a rider's inbox, always about something another rider did:
--   friend_request      someone asks to be friends
--   friend_accepted     someone accepted the rider's request
--   ride_request        someone asks to join a ride-out the rider leads
--   ride_accepted       the leader accepted the rider
--   ride_plan_changed   a new time or meeting point on a ride the rider joined
--   ride_cancelled      a ride the rider joined or asked to join is cancelled (or its leader left RoadKin)
--   ride_removed        the rider was taken off a ride they had joined, also by a block (D74, D76)
-- Never told, here or by push: a declined friend request, a declined request to join (D74, D76), a
-- withdrawn request, an ended friendship, a block.
--
-- An entry holds ids and the ride's destination: no names, no meeting point, no position. ride_removed
-- names no rider, so a removal and a block look the same.
--
-- Riders reach the table only through the three functions below. They leave out an entry that no
-- longer stands (the request was answered or withdrawn, the friendship ended, a block), so the inbox
-- never shows what the Friends and ride-out screens wouldn't.

-- ---------- the table ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'friend_request', 'friend_accepted',
    'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed'
  )),
  -- Who did it, where the rider may know. Their account's deletion takes the entry with it.
  actor_id uuid references public.profiles (id) on delete cascade,
  ride_out_id uuid references public.ride_outs (id) on delete set null,
  destination_name text check (char_length(destination_name) <= 80),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

comment on table public.notifications is
  'The inbox behind Home''s bell. Written only by private.notify(), read through my_notifications(). Kept 30 days. No names, no positions.';

create index notifications_rider_idx on public.notifications (rider_id, created_at desc);
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_ride_out_idx on public.notifications (ride_out_id);
create index notifications_created_idx on public.notifications (created_at);

alter table public.notifications enable row level security;

-- Riders have no privilege on the table. The rule says whose rows they are, should that change.
revoke all on table public.notifications from public, anon, authenticated;
create policy "Riders see their own notifications"
  on public.notifications
  for select
  to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- telling a rider's open app ----------
-- As private.kin_signal and private.ride_signal: an empty private broadcast, event 'inbox'.
create function private.inbox_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if inbox_signal.rider is not null then
    perform realtime.send('{}'::jsonb, 'inbox', private.rider_topic(inbox_signal.rider), true);
  end if;
end;
$$;

-- ---------- one entry ----------
-- Nothing about what the rider did themself, and nothing across a block. The same news again (a
-- second change of plan, a new request from the same rider) replaces the older entry. Never fails
-- the change that caused it.
create function private.notify(
  rider uuid,
  kind text,
  actor uuid default null,
  ride uuid default null,
  destination text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if notify.rider is null or notify.rider = (select auth.uid()) then
    return;
  end if;
  if notify.actor is not null and private.blocks_between(notify.rider, notify.actor) then
    return;
  end if;

  delete from public.notifications n
  where n.rider_id = notify.rider
    and n.kind = notify.kind
    and n.actor_id is not distinct from notify.actor
    and n.ride_out_id is not distinct from notify.ride
    and n.destination_name is not distinct from notify.destination;

  insert into public.notifications (rider_id, kind, actor_id, ride_out_id, destination_name)
  values (notify.rider, notify.kind, notify.actor, notify.ride, notify.destination);

  perform private.inbox_signal(notify.rider);
exception
  when others then
    raise warning 'private.notify: % not written (%)', notify.kind, sqlstate;
end;
$$;

-- ---------- friends ----------
create function private.kin_requests_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- New, or sent again after 30 days (the row starts over).
  if new.status = 'pending'
     and (tg_op = 'INSERT' or old.status <> 'pending' or old.created_at <> new.created_at) then
    perform private.notify(new.recipient_id, 'friend_request', new.sender_id);
  end if;
  return null;
end;
$$;

-- A friendship starts when one of the two accepts: the other one is told.
create function private.kin_links_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if new.status <> 'accepted' then
    return null;
  end if;
  if me = new.addressee_id then
    perform private.notify(new.requester_id, 'friend_accepted', new.addressee_id);
  elsif me = new.requester_id then
    perform private.notify(new.addressee_id, 'friend_accepted', new.requester_id);
  end if;
  return null;
end;
$$;

-- ---------- a rider's place on a ride ----------
create function private.ride_members_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ride public.ride_outs%rowtype;
  was text;
begin
  if tg_op = 'UPDATE' then
    was := old.status;
  end if;
  if was is not distinct from new.status then
    return null;
  end if;

  select * into ride from public.ride_outs r
  where r.id = new.ride_out_id
    and r.status = 'open'
    and r.departs_at > now() - interval '12 hours';
  if not found then
    return null;
  end if;

  if new.status = 'requested' then
    perform private.notify(ride.leader_id, 'ride_request', new.user_id, ride.id, ride.destination_name);
  elsif new.status = 'joined' and was = 'requested' then
    perform private.notify(new.user_id, 'ride_accepted', null, ride.id, ride.destination_name);
  elsif new.status = 'declined' and was = 'joined' then
    -- Taken off by the leader, or by the leader's block: the same words (D74, D76). A request that
    -- was declined says nothing.
    perform private.notify(new.user_id, 'ride_removed', null, ride.id, ride.destination_name);
  end if;
  return null;
end;
$$;

-- ---------- the ride itself ----------
create function private.ride_outs_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.departs_at <= now() - interval '12 hours' then
    return null;
  end if;
  if old.status = 'open' and new.status = 'cancelled' then
    perform private.notify(m.user_id, 'ride_cancelled', null, new.id, new.destination_name)
    from public.ride_members m
    where m.ride_out_id = new.id and m.status in ('requested', 'joined');
  elsif new.status = 'open' and new.plan_changed_at is distinct from old.plan_changed_at then
    perform private.notify(m.user_id, 'ride_plan_changed', null, new.id, new.destination_name)
    from public.ride_members m
    where m.ride_out_id = new.id and m.status = 'joined';
  end if;
  return null;
end;
$$;

-- The leader deleted their account: for the riders the ride is cancelled. Before the delete, while
-- the member rows are still there; the entry points at no ride. The nightly cleanup tells nobody.
create function private.ride_outs_deleted_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'open' and old.departs_at > now() - interval '12 hours' then
    perform private.notify(m.user_id, 'ride_cancelled', null, null, old.destination_name)
    from public.ride_members m
    where m.ride_out_id = old.id and m.status in ('requested', 'joined');
  end if;
  return old;
end;
$$;

create trigger kin_requests_notify
  after insert or update on public.kin_requests
  for each row execute function private.kin_requests_notify();

create trigger kin_links_notify
  after insert on public.kin_links
  for each row execute function private.kin_links_notify();

create trigger ride_members_notify
  after insert or update on public.ride_members
  for each row execute function private.ride_members_notify();

create trigger ride_outs_notify
  after update on public.ride_outs
  for each row
  when (
    old.status is distinct from new.status
    or old.plan_changed_at is distinct from new.plan_changed_at
  )
  execute function private.ride_outs_notify();

create trigger ride_outs_deleted_notify
  before delete on public.ride_outs
  for each row execute function private.ride_outs_deleted_notify();

-- ---------- reading ----------
-- Whether an entry still says something true. What was answered, withdrawn or ended is left out.
create function private.notification_stands(entry public.notifications)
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
      else true
    end
$$;

-- The signed-in rider's inbox, newest first, at most 100. The photo only where the rider may see
-- the profile; the ride only while they can open it.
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
  destination_name text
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
    n.destination_name
  from public.notifications n
  left join public.profiles p on p.id = n.actor_id
  where n.rider_id = (select auth.uid())
    and private.notification_stands(n)
  order by n.created_at desc, n.id
  limit 100
$$;

-- The number on the bell.
create function public.my_unread_notifications()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.notifications n
  where n.rider_id = (select auth.uid())
    and n.read_at is null
    and private.notification_stands(n)
$$;

-- Marks one entry read, or all of them (no id). Only the rider's own. The rider's other devices hear it.
create function public.mark_notifications_read(notification uuid default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  changed integer;
begin
  update public.notifications n set read_at = now()
  where n.rider_id = me
    and n.read_at is null
    and (mark_notifications_read.notification is null or n.id = mark_notifications_read.notification);
  get diagnostics changed = row_count;
  if changed > 0 then
    perform private.inbox_signal(me);
  end if;
  return changed;
end;
$$;

-- ---------- nightly cleanup ----------
create function private.delete_old_notifications()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.notifications n where n.created_at <= now() - interval '30 days';
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.inbox_signal(uuid) from public, anon, authenticated;
revoke all on function private.notify(uuid, text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.kin_requests_notify() from public, anon, authenticated;
revoke all on function private.kin_links_notify() from public, anon, authenticated;
revoke all on function private.ride_members_notify() from public, anon, authenticated;
revoke all on function private.ride_outs_notify() from public, anon, authenticated;
revoke all on function private.ride_outs_deleted_notify() from public, anon, authenticated;
revoke all on function private.notification_stands(public.notifications) from public, anon, authenticated;
revoke all on function private.delete_old_notifications() from public, anon, authenticated, service_role;
revoke all on function public.my_notifications() from public, anon;
revoke all on function public.my_unread_notifications() from public, anon;
revoke all on function public.mark_notifications_read(uuid) from public, anon;
grant execute on function public.my_notifications() to authenticated;
grant execute on function public.my_unread_notifications() to authenticated;
grant execute on function public.mark_notifications_read(uuid) to authenticated;

select cron.schedule(
  'delete-old-notifications',
  '47 3 * * *',
  'select private.delete_old_notifications()'
);
