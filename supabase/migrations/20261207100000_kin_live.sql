-- M3.3a: Friends requests arrive live (RK-158…RK-160, RK-106 Block).
-- docs/ARCHITECTURE.md §5 (Live updates), PROJECT_PLAN.md M3 task 3.
--
-- No table goes into Realtime's publication (Postgres Changes). There, an insert or update
-- reaches whoever the table's read rules let see the new row, but a delete reaches every
-- subscriber of the table: the database can't check a row that is gone. Instead the database
-- sends a content-free private broadcast, event 'kin', to one rider's topic (rider:<id>),
-- and the app asks the Friends functions again, which already apply silent decline and blocks.
--
-- Who is told (the triggers below decide; private.kin_signal is the only sender):
--   arrivals    a new request, or one sent again after 30 days: both riders
--               new friends: both riders
--   anything else (a decline, a withdrawal, a removal, a block or unblock, a deletion): only
--               the rider who did it, for their other devices. The other rider is never told,
--               so a decline or a block can't reach its sender or the blocked rider.
-- The rider who did it is auth.uid() of the call; the nightly cleanup has none and tells nobody.
--
-- Only a rider's own topic can be heard (the read rule on realtime.messages). Nobody can send
-- from the app: there is no insert rule.
--
-- Block, as its sender sees it: the blocked rider's open request to the blocker is now declined
-- instead of deleted, so it stays "Request sent" until it expires, like any silent decline
-- (decision P). Asking again answers as for that request (already_requested, or wait after a
-- withdrawal), before the block is checked; a rider without such a request still gets
-- 'unavailable', the same answer as for any rider out of reach.

-- ---------- topics ----------
-- A rider's own topic.
create function private.rider_topic(rider uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'rider:' || rider::text
$$;

-- Whether the signed-in rider may hear this topic: only their own. Realtime asks the read rule
-- below when a channel is joined, with the channel's topic in realtime.topic().
create function private.hears_topic(topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(hears_topic.topic = private.rider_topic((select auth.uid())), false)
$$;

-- Tells one rider that their Friends lists changed: a private broadcast with an empty payload
-- (realtime.send adds only a random id). Never fails the change: realtime.send turns its own
-- errors into a warning.
create function private.kin_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if kin_signal.rider is not null then
    perform realtime.send('{}'::jsonb, 'kin', private.rider_topic(kin_signal.rider), true);
  end if;
end;
$$;

revoke all on function private.rider_topic(uuid) from public, anon, authenticated;
revoke all on function private.hears_topic(text) from public, anon, authenticated;
revoke all on function private.kin_signal(uuid) from public, anon, authenticated;
-- The read rule calls it.
grant execute on function private.hears_topic(text) to authenticated;

create policy "Riders hear only their own topic"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and private.hears_topic((select realtime.topic()))
  );

-- ---------- who is told ----------
create function private.kin_requests_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  sender uuid;
  recipient uuid;
  arrival boolean := false;
begin
  if tg_op = 'DELETE' then
    sender := old.sender_id;
    recipient := old.recipient_id;
  else
    sender := new.sender_id;
    recipient := new.recipient_id;
    if tg_op = 'INSERT' then
      arrival := new.status = 'pending';
    else
      -- Sent again after 30 days (send_kin_request, open_kin_invite): the row starts over.
      arrival := new.status = 'pending'
        and (old.status <> 'pending' or old.created_at <> new.created_at);
    end if;
  end if;

  if arrival then
    perform private.kin_signal(sender);
    perform private.kin_signal(recipient);
  elsif actor in (sender, recipient) then
    perform private.kin_signal(actor);
  end if;
  return null;
end;
$$;

create function private.kin_links_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    perform private.kin_signal(new.requester_id);
    perform private.kin_signal(new.addressee_id);
  elsif tg_op = 'DELETE' and actor in (old.requester_id, old.addressee_id) then
    perform private.kin_signal(actor);
  end if;
  return null;
end;
$$;

create function private.rider_blocks_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  blocker uuid;
begin
  if tg_op = 'DELETE' then
    blocker := old.blocker_id;
  else
    blocker := new.blocker_id;
  end if;
  if actor = blocker then
    perform private.kin_signal(actor);
  end if;
  return null;
end;
$$;

revoke all on function private.kin_requests_signal() from public, anon, authenticated;
revoke all on function private.kin_links_signal() from public, anon, authenticated;
revoke all on function private.rider_blocks_signal() from public, anon, authenticated;

create trigger kin_requests_signal
  after insert or update or delete on public.kin_requests
  for each row execute function private.kin_requests_signal();

create trigger kin_links_signal
  after insert or delete on public.kin_links
  for each row execute function private.kin_links_signal();

create trigger rider_blocks_signal
  after insert or delete on public.rider_blocks
  for each row execute function private.rider_blocks_signal();

-- ---------- block: the blocked rider's request looks open ----------
-- As before (decision R), except that the blocked rider's open request to the signed-in rider is
-- declined instead of deleted: to them it still looks open until it expires.
create or replace function public.block_rider(rider uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  target uuid := block_rider.rider;
  added integer;
begin
  if target is null or target = me then
    raise exception 'kin.own' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = target) then
    raise exception 'kin.not_found' using errcode = 'P0002';
  end if;

  perform private.lock_kin_pair(me, target);
  -- The rides it changes, in a fixed order, so joining them waits for the block.
  perform 1 from public.ride_outs r
  where r.leader_id in (me, target) and r.departs_at > now() - interval '12 hours'
  order by r.id
  for update;

  insert into public.rider_blocks (blocker_id, blocked_id) values (me, target)
  on conflict do nothing;
  get diagnostics added = row_count;

  delete from public.kin_links k
  where least(k.requester_id, k.addressee_id) = least(me, target)
    and greatest(k.requester_id, k.addressee_id) = greatest(me, target);

  -- My requests to them go; theirs to me is declined, silently (decision P).
  delete from public.kin_requests q
  where q.sender_id = me and q.recipient_id = target;

  update public.kin_requests q
  set status = 'declined', answered_at = now()
  where q.sender_id = target and q.recipient_id = me and q.status = 'pending';

  update public.ride_members m
  set status = 'declined', decided_at = now(), plan_confirmed_at = null
  from public.ride_outs r
  where r.id = m.ride_out_id
    and r.leader_id = me
    and m.user_id = target
    and m.status in ('requested', 'joined')
    and r.departs_at > now() - interval '12 hours';

  update public.ride_members m
  set status = 'left', decided_at = now(), plan_confirmed_at = null
  from public.ride_outs r
  where r.id = m.ride_out_id
    and r.leader_id = target
    and m.user_id = me
    and m.status in ('requested', 'joined')
    and r.departs_at > now() - interval '12 hours';

  return added > 0;
end;
$$;

-- ---------- asking again: your own request first ----------
-- As before, except that the answers about the caller's own request (already_requested, wait)
-- come before the block check, and a block either way never makes Kin.
create or replace function public.send_kin_request(rider uuid, found_with text default null)
returns table (result text, ask_again_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  target uuid := send_kin_request.rider;
  mine public.kin_requests%rowtype;
  blocked boolean;
begin
  -- One request at a time per sender (the daily limit), then per pair.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kin-send:' || me::text, 0));

  if target is null or target = me
     or not exists (select 1 from public.profiles p where p.id = target) then
    result := 'unavailable';
    return next;
    return;
  end if;
  perform private.lock_kin_pair(me, target);
  blocked := private.blocks_between(me, target);

  if private.are_kin(me, target) then
    result := 'already_kin';
  elsif not blocked and private.has_open_request(target, me) then
    -- They asked first (a request you declined still stands for them).
    perform private.make_kin(target, me);
    result := 'kin';
  else
    select * into mine from public.kin_requests q
    where q.sender_id = me and q.recipient_id = target and q.created_at > now() - interval '30 days';

    if found and mine.status in ('pending', 'declined') then
      result := 'already_requested';
    elsif found then
      result := 'wait';
      ask_again_at := mine.created_at + interval '30 days';
    elsif blocked or not private.can_reach(target, found_with) then
      result := 'unavailable';
    elsif (
      select count(*) from public.kin_requests q
      where q.sender_id = me and q.created_at > now() - interval '24 hours'
    ) >= 20 then
      result := 'daily_limit';
    else
      -- A row older than 30 days (not yet cleared by the nightly job) starts again.
      insert into public.kin_requests (sender_id, recipient_id) values (me, target)
      on conflict on constraint kin_requests_pair_key do update
        set created_at = now(), status = 'pending', answered_at = null;
      result := 'requested';
    end if;
  end if;
  return next;
end;
$$;
