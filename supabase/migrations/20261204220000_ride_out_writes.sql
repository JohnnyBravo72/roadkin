-- M2.3: writing ride-outs (RK-133, RK-147, RK-100, RK-102). docs/ARCHITECTURE.md §5–§6,
-- PROJECT_PLAN.md M2 (decisions E, F, N).
--
-- Riders still have no insert, update or delete right on ride_outs, ride_meeting_points or
-- ride_members: every change goes through these functions (signed in, with a profile):
--   post_ride_out(...)                       post a ride (the leader)
--   update_ride_out(ride_id, ...)            edit it until departure (the leader)
--   move_meeting_point(ride_id, ...)         until 12 h after departure (the leader)
--   cancel_ride_out(ride_id)                 until departure; final (the leader)
--   request_to_join(ride_id)                 Kin on a Kin ride join at once; others ask
--   answer_request(ride_id, rider_id, accept)  accept or decline a request (the leader)
--   remove_rider(ride_id, rider_id)          take a rider off the ride (the leader)
--   leave_ride_out(ride_id)                  withdraw a request or leave
--   confirm_plan(ride_id)                    "Got it" after a plan change (a joined rider)
--
-- Races:
--   - Places: joining and accepting lock the ride's row, so the last place goes to exactly one
--     rider even when two take it at the same moment.
--   - Posting: one post at a time per leader (an advisory lock on the leader's id), so two posts
--     at the same moment can't both pass the limit of 3 upcoming rides.
-- Each function re-reads after taking its lock (they are volatile, so every statement sees what
-- the other transaction committed).
--
-- Errors: rule failures raise SQLSTATE 22023 with the message 'ride_out.<rule>' (the app shows
-- the matching text); 'ride_out.not_found' (P0002) when there is no such ride or the caller
-- doesn't lead it; 'ride_out.closed' (55000) for a ride that is cancelled or has left. Joining
-- answers with a result instead.

-- ---------- checks (private: only these functions call them) ----------
-- A destination or meeting name: control characters and runs of spaces become one space; 1 to
-- max_length characters after that, or the rule named by field fails.
create function private.ride_text(raw text, field text, max_length integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned text := btrim(regexp_replace(
    regexp_replace(coalesce(raw, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'
  ));
begin
  if char_length(cleaned) not between 1 and max_length then
    raise exception 'ride_out.%', field using errcode = '22023';
  end if;
  return cleaned;
end;
$$;

-- The note: line breaks kept, other control characters become spaces; blank is null; at most
-- 280 characters.
create function private.ride_note(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned text := nullif(
    btrim(regexp_replace(coalesce(raw, ''), '[\x01-\x09\x0b-\x1f\x7f]', ' ', 'g'), E' \n'),
    ''
  );
begin
  if char_length(cleaned) > 280 then
    raise exception 'ride_out.note' using errcode = '22023';
  end if;
  return cleaned;
end;
$$;

-- Departure: later than now and at most 14 days ahead (decision N).
create function private.check_departure(departs_at timestamptz)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if departs_at is null or departs_at <= now() or departs_at > now() + interval '14 days' then
    raise exception 'ride_out.departs_at' using errcode = '22023';
  end if;
end;
$$;

create function private.check_ride_choices(visibility text, pace text, max_riders integer)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if visibility is null or visibility not in ('kin', 'nearby', 'everyone') then
    raise exception 'ride_out.visibility' using errcode = '22023';
  end if;
  if pace is null or pace not in ('chill', 'steady', 'spirited') then
    raise exception 'ride_out.pace' using errcode = '22023';
  end if;
  if max_riders is null or max_riders not between 2 and 15 then
    raise exception 'ride_out.max_riders' using errcode = '22023';
  end if;
end;
$$;

-- The meeting point as the leader dropped it.
create function private.ride_meeting_point(lat double precision, lng double precision)
returns extensions.geography
language plpgsql
immutable
set search_path = ''
as $$
begin
  if lat is null or lng is null or not (lat between -90 and 90) or not (lng between -180 and 180) then
    raise exception 'ride_out.meeting_point' using errcode = '22023';
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
end;
$$;

-- Riders who have joined (the leader not counted).
create function private.ride_joined_now(ride uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer from public.ride_members m
  where m.ride_out_id = ride and m.status = 'joined'
$$;

-- Whether two riders are accepted Kin.
create function private.are_kin(a uuid, b uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.kin_links k
    where k.status = 'accepted'
      and least(k.requester_id, k.addressee_id) = least(a, b)
      and greatest(k.requester_id, k.addressee_id) = greatest(a, b)
  )
$$;

-- A plan change (RK-100): the time or the meeting point moved, so every member's "Got it" is
-- cleared and "Plan changed" shows again.
create function private.mark_plan_changed(ride uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  update public.ride_outs set plan_changed_at = now() where id = ride;
  update public.ride_members set plan_confirmed_at = null where ride_out_id = ride;
$$;

revoke all on function private.ride_text(text, text, integer) from public, anon, authenticated;
revoke all on function private.ride_note(text) from public, anon, authenticated;
revoke all on function private.check_departure(timestamptz) from public, anon, authenticated;
revoke all on function private.check_ride_choices(text, text, integer) from public, anon, authenticated;
revoke all on function private.ride_meeting_point(double precision, double precision)
  from public, anon, authenticated;
revoke all on function private.ride_joined_now(uuid) from public, anon, authenticated;
revoke all on function private.are_kin(uuid, uuid) from public, anon, authenticated;
revoke all on function private.mark_plan_changed(uuid) from public, anon, authenticated;

-- ---------- the leader ----------
-- Posts a ride-out and its meeting point. Returns the ride's id.
create function public.post_ride_out(
  destination_name text,
  departs_at timestamptz,
  meeting_name text,
  meeting_lat double precision,
  meeting_lng double precision,
  visibility text default 'nearby',
  pace text default 'steady',
  max_riders integer default 6,
  learners_welcome boolean default false,
  note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  new_destination text := private.ride_text(post_ride_out.destination_name, 'destination', 80);
  place_name text := private.ride_text(post_ride_out.meeting_name, 'meeting_name', 80);
  place extensions.geography := private.ride_meeting_point(post_ride_out.meeting_lat, post_ride_out.meeting_lng);
  clean_note text := private.ride_note(post_ride_out.note);
  new_ride uuid;
begin
  perform private.check_departure(post_ride_out.departs_at);
  perform private.check_ride_choices(post_ride_out.visibility, post_ride_out.pace, post_ride_out.max_riders);

  -- One post at a time per leader, so two at the same moment can't both pass the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride-out-post:' || me::text, 0));

  if (
    select count(*) from public.ride_outs r
    where r.leader_id = me and r.status = 'open' and r.departs_at > now()
  ) >= 3 then
    raise exception 'ride_out.too_many_upcoming' using errcode = '22023';
  end if;

  insert into public.ride_outs
    (leader_id, destination_name, departs_at, visibility, pace, max_riders, learners_welcome, note)
  values (
    me,
    new_destination,
    post_ride_out.departs_at,
    post_ride_out.visibility,
    post_ride_out.pace,
    post_ride_out.max_riders,
    coalesce(post_ride_out.learners_welcome, false),
    clean_note
  )
  returning public.ride_outs.id into new_ride;

  insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
  values (new_ride, place_name, place);

  return new_ride;
end;
$$;

-- Edits a ride-out until departure. The app sends the whole form. Changing the departure time
-- is a plan change.
create function public.update_ride_out(
  ride_id uuid,
  destination_name text,
  departs_at timestamptz,
  visibility text,
  pace text,
  max_riders integer,
  learners_welcome boolean,
  note text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
  new_destination text;
  clean_note text;
begin
  select * into ride from public.ride_outs r
  where r.id = update_ride_out.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() then
    raise exception 'ride_out.closed' using errcode = '55000';
  end if;

  new_destination := private.ride_text(update_ride_out.destination_name, 'destination', 80);
  clean_note := private.ride_note(update_ride_out.note);
  perform private.check_departure(update_ride_out.departs_at);
  perform private.check_ride_choices(update_ride_out.visibility, update_ride_out.pace, update_ride_out.max_riders);
  if update_ride_out.max_riders < private.ride_joined_now(ride.id) + 1 then
    raise exception 'ride_out.max_riders_below_joined' using errcode = '22023';
  end if;

  -- Narrowing the visibility removes no one: riders with a member row keep seeing the ride.
  update public.ride_outs r set
    destination_name = new_destination,
    departs_at = update_ride_out.departs_at,
    visibility = update_ride_out.visibility,
    pace = update_ride_out.pace,
    max_riders = update_ride_out.max_riders,
    learners_welcome = coalesce(update_ride_out.learners_welcome, false),
    note = clean_note
  where r.id = ride.id;

  if update_ride_out.departs_at is distinct from ride.departs_at then
    perform private.mark_plan_changed(ride.id);
  end if;
end;
$$;

-- Moves the meeting point, until 12 h after departure (decision: "Move meeting point"). Moving
-- the point is a plan change; renaming it alone is not.
create function public.move_meeting_point(
  ride_id uuid,
  meeting_name text,
  meeting_lat double precision,
  meeting_lng double precision
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
  place_name text;
  place extensions.geography;
  old_place extensions.geography;
begin
  select * into ride from public.ride_outs r
  where r.id = move_meeting_point.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() - interval '12 hours' then
    raise exception 'ride_out.closed' using errcode = '55000';
  end if;

  place_name := private.ride_text(move_meeting_point.meeting_name, 'meeting_name', 80);
  place := private.ride_meeting_point(move_meeting_point.meeting_lat, move_meeting_point.meeting_lng);

  select mp.meeting_point into old_place
  from public.ride_meeting_points mp where mp.ride_out_id = ride.id;

  insert into public.ride_meeting_points as mp (ride_out_id, meeting_name, meeting_point)
  values (ride.id, place_name, place)
  on conflict on constraint ride_meeting_points_pkey do update
    set meeting_name = excluded.meeting_name, meeting_point = excluded.meeting_point;

  if old_place is null
     or not extensions.st_equals(old_place::extensions.geometry, place::extensions.geometry) then
    perform private.mark_plan_changed(ride.id);
  end if;
end;
$$;

-- Cancels a ride-out before it leaves. Final: a cancelled ride takes no requests or edits.
-- Members keep seeing it (as cancelled) until 12 h after the planned departure.
create function public.cancel_ride_out(ride_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
begin
  select * into ride from public.ride_outs r
  where r.id = cancel_ride_out.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() then
    raise exception 'ride_out.closed' using errcode = '55000';
  end if;

  update public.ride_outs r set status = 'cancelled', cancelled_at = now() where r.id = ride.id;
end;
$$;

-- Accepts or declines one request. Answers 'joined', 'declined', 'full' (no place left: the
-- request stays), 'not_pending' (no such request, or already answered) or 'closed'.
create function public.answer_request(ride_id uuid, rider_id uuid, accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
  request public.ride_members%rowtype;
begin
  if accept is null then
    raise exception 'ride_out.accept' using errcode = '22023';
  end if;

  -- The ride's row lock serialises every place taken on this ride.
  select * into ride from public.ride_outs r
  where r.id = answer_request.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() then
    return 'closed';
  end if;

  select * into request from public.ride_members m
  where m.ride_out_id = ride.id and m.user_id = answer_request.rider_id;
  if not found or request.status <> 'requested' then
    return 'not_pending';
  end if;

  if not accept then
    update public.ride_members m set status = 'declined', decided_at = now()
    where m.ride_out_id = ride.id and m.user_id = answer_request.rider_id;
    return 'declined';
  end if;

  if private.ride_joined_now(ride.id) + 1 >= ride.max_riders then
    return 'full';
  end if;

  update public.ride_members m set
    status = 'joined',
    decided_at = now(),
    -- The rider saw the plan when they asked; a change since then still needs their "Got it".
    plan_confirmed_at = case when ride.plan_changed_at > request.created_at then null else now() end
  where m.ride_out_id = ride.id and m.user_id = answer_request.rider_id;
  return 'joined';
end;
$$;

-- Takes a rider off the ride (safety: nearby and everyone rides bring strangers). The rider
-- becomes 'declined': the exact meeting point and the other members' private profiles are gone
-- at once, and they can't ask again. Works on a joined rider or a pending request, at any time.
-- Returns whether there was such a rider.
create function public.remove_rider(ride_id uuid, rider_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
begin
  select * into ride from public.ride_outs r
  where r.id = remove_rider.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;

  update public.ride_members m set status = 'declined', decided_at = now(), plan_confirmed_at = null
  where m.ride_out_id = ride.id
    and m.user_id = remove_rider.rider_id
    and m.status in ('joined', 'requested');
  return found;
end;
$$;

-- ---------- other riders ----------
-- Asks to join, or joins (decision E). Answers:
--   'joined'     the leader's Kin on a Kin ride: in at once
--   'requested'  waiting for the leader
--   'already'    already asked or joined
--   'declined'   the leader declined or removed this rider: they can't ask again
--   'full'       no place left
--   'own'        the rider leads this ride
--   'closed'     no such ride for this rider, cancelled, or it has left
create function public.request_to_join(ride_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
  mine public.ride_members%rowtype;
begin
  if not private.can_see_ride_out(request_to_join.ride_id) then
    return 'closed';
  end if;

  -- The ride's row lock serialises every place taken on this ride.
  select * into ride from public.ride_outs r where r.id = request_to_join.ride_id for update;
  if not found then
    return 'closed';
  end if;
  if ride.leader_id = me then
    return 'own';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() then
    return 'closed';
  end if;

  select * into mine from public.ride_members m where m.ride_out_id = ride.id and m.user_id = me;
  if found and mine.status in ('requested', 'joined') then
    return 'already';
  end if;
  if found and mine.status = 'declined' then
    return 'declined';
  end if;

  if private.ride_joined_now(ride.id) + 1 >= ride.max_riders then
    return 'full';
  end if;

  if ride.visibility = 'kin' and private.are_kin(me, ride.leader_id) then
    insert into public.ride_members (ride_out_id, user_id, status, created_at, decided_at, plan_confirmed_at)
    values (ride.id, me, 'joined', now(), now(), now())
    on conflict on constraint ride_members_pkey do update
      set status = 'joined', created_at = now(), decided_at = now(), plan_confirmed_at = now();
    return 'joined';
  end if;

  -- A rider who withdrew or left may ask again.
  insert into public.ride_members (ride_out_id, user_id, status, created_at, decided_at, plan_confirmed_at)
  values (ride.id, me, 'requested', now(), null, null)
  on conflict on constraint ride_members_pkey do update
    set status = 'requested', created_at = now(), decided_at = null, plan_confirmed_at = null;
  return 'requested';
end;
$$;

-- Withdraws a request or leaves the ride, before it departs. The row stays as 'left', so the
-- leader sees it; the rider may ask again. Returns whether anything changed.
create function public.leave_ride_out(ride_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  update public.ride_members m set status = 'left', decided_at = now(), plan_confirmed_at = null
  where m.ride_out_id = leave_ride_out.ride_id
    and m.user_id = me
    and m.status in ('requested', 'joined')
    and exists (
      select 1 from public.ride_outs r
      where r.id = m.ride_out_id and r.departs_at > now()
    );
  return found;
end;
$$;

-- "Got it": a joined rider has seen the current plan. Returns false for anyone else.
create function public.confirm_plan(ride_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  update public.ride_members m set plan_confirmed_at = now()
  where m.ride_out_id = confirm_plan.ride_id
    and m.user_id = me
    and m.status = 'joined'
    and private.joined_ride_out(confirm_plan.ride_id);
  return found;
end;
$$;

revoke all on function public.post_ride_out(text, timestamptz, text, double precision,
  double precision, text, text, integer, boolean, text) from public, anon;
revoke all on function public.update_ride_out(uuid, text, timestamptz, text, text, integer,
  boolean, text) from public, anon;
revoke all on function public.move_meeting_point(uuid, text, double precision, double precision)
  from public, anon;
revoke all on function public.cancel_ride_out(uuid) from public, anon;
revoke all on function public.answer_request(uuid, uuid, boolean) from public, anon;
revoke all on function public.remove_rider(uuid, uuid) from public, anon;
revoke all on function public.request_to_join(uuid) from public, anon;
revoke all on function public.leave_ride_out(uuid) from public, anon;
revoke all on function public.confirm_plan(uuid) from public, anon;

grant execute on function public.post_ride_out(text, timestamptz, text, double precision,
  double precision, text, text, integer, boolean, text) to authenticated;
grant execute on function public.update_ride_out(uuid, text, timestamptz, text, text, integer,
  boolean, text) to authenticated;
grant execute on function public.move_meeting_point(uuid, text, double precision, double precision)
  to authenticated;
grant execute on function public.cancel_ride_out(uuid) to authenticated;
grant execute on function public.answer_request(uuid, uuid, boolean) to authenticated;
grant execute on function public.remove_rider(uuid, uuid) to authenticated;
grant execute on function public.request_to_join(uuid) to authenticated;
grant execute on function public.leave_ride_out(uuid) to authenticated;
grant execute on function public.confirm_plan(uuid) to authenticated;
