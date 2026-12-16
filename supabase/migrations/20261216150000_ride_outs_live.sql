-- M5 task 5: ride-outs arrive live (RK-133, RK-146, RK-147, RK-100, RK-102, D74).
-- docs/ARCHITECTURE.md §5 (Ride-outs, live updates), PROJECT_PLAN.md M5 task 5.
--
-- As for Friends (20261207100000_kin_live.sql): no table goes into Realtime's publication, whose
-- delete events skip the read rules. The database sends an empty private broadcast, event 'ride',
-- to a rider's own topic (rider:<id>), and the app reads its rides again through the functions,
-- which apply every rule. The read rule on realtime.messages ("Riders hear only their own topic")
-- is the one Friends has: it covers every event on the topic, so nothing changes there.
--
-- Who is told (the triggers below decide; private.ride_signal is the only sender):
--   a rider asks, withdraws or is declined    that rider and the leader
--   a rider joins, leaves or is taken off     that rider, the leader and the other joined riders
--   "Got it"                                  that rider (other devices) and the leader
--   the ride is edited, moved or cancelled    the leader (other devices), joined and asking riders
--   the meeting place is only renamed         the leader and joined riders
--   the leader's account is deleted           joined and asking riders of an open ride
--   another joined rider on either side of a block with the rider whose place changed is not told
-- Only until 12 hours after departure, while riders see the ride; the nightly cleanup tells nobody.
--
-- A removal by a block (block_rider) looks like any removal: the same signal, and from now on the
-- same answers. Until now a declined or removed rider still saw the ride ("You can't join this
-- ride-out") while a blocked one didn't, so the ride's page gave the block away. Now a rider whom
-- the leader declined or removed no longer sees the ride either, through any function or table;
-- their own member row ('declined', the same after a block) is all that is left.
--
-- Nothing the app on riders' phones calls changes its arguments or fields.

-- ---------- telling one rider ----------
-- An empty private broadcast (realtime.send adds only a random id). Never fails the change:
-- realtime.send turns its own errors into a warning.
create function private.ride_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if ride_signal.rider is not null then
    perform realtime.send('{}'::jsonb, 'ride', private.rider_topic(ride_signal.rider), true);
  end if;
end;
$$;

-- ---------- a rider's place on a ride ----------
create function private.ride_members_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ride_id uuid;
  rider uuid;
  was text;
  becomes text;
  leader uuid;
begin
  if tg_op = 'DELETE' then
    -- The rider's account is gone (with the ride itself, ride_outs_deleted_signal tells).
    ride_id := old.ride_out_id;
    rider := old.user_id;
    was := old.status;
  else
    ride_id := new.ride_out_id;
    rider := new.user_id;
    becomes := new.status;
    if tg_op = 'UPDATE' then
      was := old.status;
    end if;
  end if;

  select r.leader_id into leader
  from public.ride_outs r
  where r.id = ride_id and r.departs_at > now() - interval '12 hours';
  if not found then
    return null;
  end if;

  if was is not distinct from becomes then
    -- The same place: only "Got it" is news (RK-100), for the leader.
    if new.plan_confirmed_at is not null
       and new.plan_confirmed_at is distinct from old.plan_confirmed_at then
      perform private.ride_signal(leader);
      perform private.ride_signal(rider);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if was in ('requested', 'joined') then
      perform private.ride_signal(leader);
    end if;
  else
    -- Always both, also when this is a block: a removal or a leave without its signal would show
    -- that it was one.
    perform private.ride_signal(leader);
    perform private.ride_signal(rider);
  end if;

  -- The rider list changed for the others who ride, never across a block with this rider.
  if 'joined' in (was, becomes) then
    perform private.ride_signal(m.user_id)
    from public.ride_members m
    where m.ride_out_id = ride_id
      and m.status = 'joined'
      and m.user_id <> rider
      and not private.blocks_between(m.user_id, rider);
  end if;
  return null;
end;
$$;

-- ---------- the ride itself ----------
create function private.ride_outs_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.departs_at > now() - interval '12 hours' then
    perform private.ride_signal(new.leader_id);
    perform private.ride_signal(m.user_id)
    from public.ride_members m
    where m.ride_out_id = new.id and m.status in ('requested', 'joined');
  end if;
  return null;
end;
$$;

-- The leader deleted their account: for the riders the ride is cancelled. Before the delete,
-- while the member rows are still there.
create function private.ride_outs_deleted_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'open' and old.departs_at > now() - interval '12 hours' then
    perform private.ride_signal(m.user_id)
    from public.ride_members m
    where m.ride_out_id = old.id and m.status in ('requested', 'joined');
  end if;
  return old;
end;
$$;

-- A new name for the same meeting point isn't a plan change and leaves ride_outs as it was; a
-- moved point changes plan_changed_at there.
create function private.ride_meeting_points_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.ride_signal(r.leader_id)
  from public.ride_outs r
  where r.id = new.ride_out_id and r.departs_at > now() - interval '12 hours';
  perform private.ride_signal(m.user_id)
  from public.ride_members m
  join public.ride_outs r on r.id = m.ride_out_id
  where m.ride_out_id = new.ride_out_id
    and m.status = 'joined'
    and r.departs_at > now() - interval '12 hours';
  return null;
end;
$$;

revoke all on function private.ride_signal(uuid) from public, anon, authenticated;
revoke all on function private.ride_members_signal() from public, anon, authenticated;
revoke all on function private.ride_outs_signal() from public, anon, authenticated;
revoke all on function private.ride_outs_deleted_signal() from public, anon, authenticated;
revoke all on function private.ride_meeting_points_signal() from public, anon, authenticated;

create trigger ride_members_signal
  after insert or update or delete on public.ride_members
  for each row execute function private.ride_members_signal();

create trigger ride_outs_signal
  after update on public.ride_outs
  for each row
  when (
    (old.kind, old.destination_name, old.departs_at, old.returns_at, old.visibility, old.pace,
     old.max_riders, old.learners_welcome, old.note, old.status, old.plan_changed_at,
     old.leader_bike_id, old.start_town, old.start_town_near)
    is distinct from
    (new.kind, new.destination_name, new.departs_at, new.returns_at, new.visibility, new.pace,
     new.max_riders, new.learners_welcome, new.note, new.status, new.plan_changed_at,
     new.leader_bike_id, new.start_town, new.start_town_near)
  )
  execute function private.ride_outs_signal();

create trigger ride_outs_deleted_signal
  before delete on public.ride_outs
  for each row execute function private.ride_outs_deleted_signal();

create trigger ride_meeting_points_signal
  after update on public.ride_meeting_points
  for each row
  when (old.meeting_name is distinct from new.meeting_name)
  execute function private.ride_meeting_points_signal();

-- ---------- a declined or removed rider sees what a blocked one sees ----------
-- As in 20261205100000_kin_requests.sql, except that a member row 'declined' hides the ride
-- instead of showing it, whoever the ride is open to. Every read rule and function asks this one.
create or replace function private.can_see_ride_out(ride uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ride_outs r
    left join public.ride_members mine
      on mine.ride_out_id = r.id and mine.user_id = (select auth.uid())
    where r.id = ride
      and (
        r.leader_id = (select auth.uid())
        or (
          mine.status is distinct from 'declined'
          and not private.blocks_between(r.leader_id, (select auth.uid()))
          and (
            (mine.user_id is not null and r.departs_at > now() - interval '12 hours')
            or (
              r.status = 'open'
              and r.departs_at > now() - interval '30 minutes'
              and (
                -- Any signed-in rider who still has a profile (decision D).
                (
                  r.visibility in ('nearby', 'everyone')
                  and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
                )
                -- The leader's accepted Kin.
                or exists (
                  select 1 from public.kin_links k
                  where k.status = 'accepted'
                    and (
                      (k.requester_id = r.leader_id and k.addressee_id = (select auth.uid()))
                      or (k.addressee_id = r.leader_id and k.requester_id = (select auth.uid()))
                    )
                )
              )
            )
          )
        )
      )
  )
$$;

-- ---------- what the app compares ----------
-- Where the signed-in rider stands on their rides, in one answer: the app keeps the last one on
-- the phone and compares it with the next, to say what changed ("Plan changed: Sigulda"), also
-- after signals it missed. Runs with the rider's own rights: the read rules decide. Until 12
-- hours after departure:
--   rides they lead     who asks, who has joined and whom they declined or took off (ids only)
--   rides they are on   requested or joined
--   rides they left, or were declined or taken off (also by a block): the status alone once the
--                       ride can't be seen any more
create function public.my_ride_states()
returns table (
  ride_id uuid,
  my_status text,
  destination_name text,
  departs_at timestamptz,
  cancelled boolean,
  plan_changed_at timestamptz,
  asking uuid[],
  joined uuid[],
  declined uuid[]
)
language sql
stable
set search_path = ''
as $$
  select
    r.id,
    'leader',
    r.destination_name,
    r.departs_at,
    r.status = 'cancelled',
    r.plan_changed_at,
    array(select m.user_id from public.ride_members m
          where m.ride_out_id = r.id and m.status = 'requested' order by m.user_id),
    array(select m.user_id from public.ride_members m
          where m.ride_out_id = r.id and m.status = 'joined' order by m.user_id),
    array(select m.user_id from public.ride_members m
          where m.ride_out_id = r.id and m.status = 'declined' order by m.user_id)
  from public.ride_outs r
  where r.leader_id = (select auth.uid())
    and r.departs_at > now() - interval '12 hours'
  union all
  select
    m.ride_out_id,
    m.status,
    r.destination_name,
    r.departs_at,
    r.status = 'cancelled',
    r.plan_changed_at,
    '{}',
    '{}',
    '{}'
  from public.ride_members m
  left join public.ride_outs r on r.id = m.ride_out_id
  where m.user_id = (select auth.uid())
    and (r.id is not null or m.status in ('declined', 'left'))
$$;

revoke all on function public.my_ride_states() from public, anon;
grant execute on function public.my_ride_states() to authenticated;
