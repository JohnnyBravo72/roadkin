-- M2.4: Kin requests, @handles, "Who can find me" and Block (RK-155…RK-162, RK-106).
-- docs/ARCHITECTURE.md §4–§6, PROJECT_PLAN.md M2 (team feedback 5 Dec 2026, decisions O–W).
--
-- Kin becomes mutual: a rider sends a request, the other accepts (Kin see Kin-only rides, so it
-- is never a one-way follow). Every write goes through the functions below (signed in, with a
-- profile):
--   set_handle(handle)                     pick an @handle (at most once per 30 days)
--   search_riders(query)                   a full @handle, or names and handles that start
--                                          with the query (only riders findable by everyone)
--   rider_profile(rider, found_with)       one rider's card, if the caller may see or reach them
--   rider_by_link(link_token)              the rider behind a personal link or QR
--   send_kin_request(rider, found_with)    one tap: a request, or Kin at once if they asked first
--   answer_kin_request(sender, accept)     accept or decline (silently)
--   withdraw_kin_request(rider)            take back a request
--   my_kin_requests()                      incoming and outgoing requests
--   kin_suggestions()                      riders you've ridden with
--   block_rider(rider), unblock_rider(rider), my_blocked_riders()
--   my_rider_link(), reset_rider_link()    the personal link and QR token
--   open_kin_invite(code)                  an invite link becomes a request from the inviter
-- findable_by is updated directly (column privilege, own row only).
--
-- Who can find a rider (findable_by, decision O):
--   everyone   partial @handle and name search, and everything below
--   link       (default) their full @handle, their personal link or QR, a ride on which the
--              caller can see them, "Riders you've ridden with"
--   nobody     no one can find them or send them a request (they can still send requests and
--              invites themselves)
-- A public profile is listed to every signed-in rider only when its owner is findable by
-- everyone; otherwise "Who can find me" would mean nothing.
--
-- Silent decline (decision P): a declined request still looks open to its sender, everywhere,
-- until it expires 30 days after it was sent. A request row lives 30 days whatever its status,
-- and is both the expiry and the wait before asking the same rider again.
--
-- Block (decision R): the blocked rider can't find the blocker, see their profile, link or rides,
-- or request them; the blocker doesn't see the blocked rider's rides and can't request them.
-- One check for profiles (private.can_see_profile) and one for ride-outs
-- (private.can_see_ride_out, replaced below) apply it everywhere.
--
-- Races: requests are serialised per sender (the daily limit of 20) and per pair (two riders
-- asking each other at the same moment become Kin once). Blocking locks the rides it changes.
--
-- Errors: rule failures raise 22023 with 'profile.<rule>' or 'kin.<rule>' (the app shows the
-- matching text); 'kin.not_found' (P0002). Requests answer with a result instead.

create extension if not exists unaccent with schema extensions;

-- ---------- profiles: @handle and "Who can find me" ----------
alter table public.profiles
  add column handle text,
  add column handle_changed_at timestamptz,
  add column findable_by text not null default 'link'
    check (findable_by in ('everyone', 'link', 'nobody'));

comment on column public.profiles.handle is
  'The rider''s @handle, lower case: 3–20 characters a–z 0–9 _ . starting with a letter. Generated (rider_xxxxxx) until the rider picks one with set_handle().';
comment on column public.profiles.handle_changed_at is
  'When the rider last picked their handle; null while it is the generated one.';
comment on column public.profiles.findable_by is
  'Who can find the rider: everyone (search), link (full @handle, link or QR, rides, suggestions) or nobody.';

-- A generated handle nobody has: rider_ and 6 characters from the Kin code alphabet.
create function private.new_handle()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  candidate text;
begin
  loop
    candidate := 'rider_' || lower(substr(private.new_kin_code(), 1, 6));
    exit when not exists (select 1 from public.profiles p where p.handle = candidate);
  end loop;
  return candidate;
end;
$$;

-- Every new profile gets a handle (the sign-up trigger inserts none).
create function private.set_profile_handle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.handle is null then
    new.handle := private.new_handle();
  end if;
  return new;
end;
$$;

create trigger profiles_set_handle
  before insert on public.profiles
  for each row execute function private.set_profile_handle();

-- Existing riders: one statement each, so each sees the handles given before it.
do $$
declare
  rider uuid;
begin
  for rider in select p.id from public.profiles p where p.handle is null order by p.created_at loop
    update public.profiles set handle = private.new_handle() where id = rider;
  end loop;
end
$$;

alter table public.profiles
  alter column handle set not null,
  add constraint profiles_handle_format check (
    handle ~ '^[a-z][a-z0-9_.]{1,18}[a-z0-9_]$' and handle !~ '\.\.'
  ),
  add constraint profiles_handle_key unique (handle);

-- The handle is a public field; findable_by is private (the owner reads it through my_profile()).
grant select (handle) on table public.profiles to authenticated;
grant update (findable_by) on table public.profiles to authenticated;

-- Names a rider can't take: the app's own, staff and emergency words.
create function private.handle_reserved(handle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select handle = any (array[
      'roadkin', 'kin', 'admin', 'administrator', 'support', 'help', 'moderator', 'mod', 'staff',
      'team', 'official', 'system', 'root', 'security', 'privacy', 'terms', 'settings', 'about',
      'sos', 'emergency', 'police', 'ambulance', 'rescue', 'null', 'undefined', 'me', 'you',
      'everyone', 'nobody', 'rider', 'riders'
    ])
    or handle like '%roadkin%'
$$;

revoke all on function private.new_handle() from public, anon, authenticated;
revoke all on function private.set_profile_handle() from public, anon, authenticated;
revoke all on function private.handle_reserved(text) from public, anon, authenticated;

-- ---------- Kin links: accepted Kin only ----------
-- Requests move to kin_requests and blocks to rider_blocks. The link rows that exist are all
-- accepted (M2.1 wrote nothing else), so they stay as they are.
alter table public.kin_links drop constraint kin_links_status_check;
alter table public.kin_links add constraint kin_links_status_check check (status = 'accepted');
alter table public.kin_links alter column status set default 'accepted';

comment on table public.kin_links is
  'Accepted Kin: one row per pair of riders, whichever asked. Written only by the Kin functions.';

-- ---------- tables ----------
create table public.kin_requests (
  -- A random key: Realtime sends delete events to every subscriber with only the key, so the
  -- key must not name riders.
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'declined', 'withdrawn')),
  answered_at timestamptz,
  constraint kin_requests_pair_key unique (sender_id, recipient_id),
  check (sender_id <> recipient_id),
  check ((status = 'pending') = (answered_at is null))
);

comment on table public.kin_requests is
  'Kin requests. A row lives 30 days from created_at, whatever its status (expiry and the wait before asking again); accepting deletes it. Senders never see a decline.';

create index kin_requests_recipient_idx on public.kin_requests (recipient_id, status);

create table public.rider_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

comment on table public.rider_blocks is
  'Blocks. Kept until unblocked or an account is deleted. Only the blocker sees the row.';

create index rider_blocks_blocked_idx on public.rider_blocks (blocked_id);

-- The token behind a rider's personal link and QR (#rider=<token>). Kept as is, because the QR
-- is shown again; it only lets someone find the rider and send a request.
create table private.rider_link_tokens (
  rider_id uuid primary key references public.profiles (id) on delete cascade,
  token text not null unique check (token ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$'),
  created_at timestamptz not null default now()
);

-- Searches, for the limit of 60 an hour.
create table private.kin_searches (
  id bigint generated always as identity primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  searched_at timestamptz not null default now()
);

create index kin_searches_rider_idx on private.kin_searches (rider_id, searched_at);

-- ---------- access ----------
alter table public.kin_requests enable row level security;
alter table public.rider_blocks enable row level security;
alter table private.rider_link_tokens enable row level security;
alter table private.kin_searches enable row level security;

revoke all on table public.kin_requests from public, anon, authenticated;
revoke all on table public.rider_blocks from public, anon, authenticated;
revoke all on table private.rider_link_tokens from public, anon, authenticated, service_role;
revoke all on table private.kin_searches from public, anon, authenticated, service_role;

grant select on table public.kin_requests to authenticated;
grant select on table public.rider_blocks to authenticated;

-- For the badge (and Realtime in M2.5). Senders have no rule: their list comes from
-- my_kin_requests(), which never shows a decline.
create policy "Riders see the Kin requests waiting for them"
  on public.kin_requests
  for select
  to authenticated
  using (
    recipient_id = (select auth.uid())
    and status = 'pending'
    and created_at > now() - interval '30 days'
  );

create policy "Riders see whom they have blocked"
  on public.rider_blocks
  for select
  to authenticated
  using (blocker_id = (select auth.uid()));

-- ---------- helpers ----------
-- Whether either rider has blocked the other. Only for the functions here (owner's rights).
create function private.blocks_between(rider_a uuid, rider_b uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.rider_blocks rb
    where (rb.blocker_id = rider_a and rb.blocked_id = rider_b)
       or (rb.blocker_id = rider_b and rb.blocked_id = rider_a)
  )
$$;

-- Whether this rider has blocked the signed-in rider. For read rules, so riders may run it.
create function private.has_blocked_me(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.rider_blocks rb
    where rb.blocker_id = rider and rb.blocked_id = (select auth.uid())
  )
$$;

-- Whether two riders rode together: both joined (or one led) a ride that departed in the last
-- 30 days and wasn't cancelled. Ride-outs are deleted 30 days after departure anyway.
create function private.rode_together(rider_a uuid, rider_b uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.ride_outs r
    where r.status = 'open'
      and r.departs_at <= now()
      and r.departs_at > now() - interval '30 days'
      and (
        r.leader_id = rider_a
        or exists (
          select 1 from public.ride_members m
          where m.ride_out_id = r.id and m.user_id = rider_a and m.status = 'joined'
        )
      )
      and (
        r.leader_id = rider_b
        or exists (
          select 1 from public.ride_members m
          where m.ride_out_id = r.id and m.user_id = rider_b and m.status = 'joined'
        )
      )
  )
$$;

-- Whether the signed-in rider may see this rider's profile (name, photo, motorcycle). Never if
-- the rider has blocked them. Otherwise: their own; a public profile whose owner is findable by
-- everyone; accepted Kin; what ride-outs show them (private.ride_shows_profile); a rider whose
-- request is waiting for them.
create function private.can_see_profile(rider uuid)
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
      )
    )
$$;

-- Whether the signed-in rider can reach this rider to send a request (decision O). found_with is
-- how the app found them: their full @handle or their link token (or null).
create function private.can_reach(rider uuid, found_with text)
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
          )
        )
      )
  )
$$;

-- Where the signed-in rider stands with this rider: 'self', 'blocked' (they blocked this rider),
-- 'kin', 'asks_you' (a request waiting for them), 'requested' (their request is open; a
-- declined one looks open too) or 'none'.
create function private.kin_relationship(rider uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when rider = (select auth.uid()) then 'self'
    when exists (
      select 1 from public.rider_blocks rb
      where rb.blocker_id = (select auth.uid()) and rb.blocked_id = rider
    ) then 'blocked'
    when private.are_kin((select auth.uid()), rider) then 'kin'
    when exists (
      select 1 from public.kin_requests q
      where q.sender_id = rider
        and q.recipient_id = (select auth.uid())
        and q.status = 'pending'
        and q.created_at > now() - interval '30 days'
    ) then 'asks_you'
    when exists (
      select 1 from public.kin_requests q
      where q.sender_id = (select auth.uid())
        and q.recipient_id = rider
        and q.status in ('pending', 'declined')
        and q.created_at > now() - interval '30 days'
    ) then 'requested'
    else 'none'
  end
$$;

-- One rider as the Kin screens show them. Name and handle always; photo and motorcycle only when
-- the reader may see the profile. can_request: "Add as Kin" is offered.
create type public.rider_card as (
  rider_id uuid,
  handle text,
  display_name text,
  avatar_path text,
  bike_model text,
  relationship text,
  can_request boolean
);

create function private.rider_card(rider uuid, found_with text)
returns setof public.rider_card
language sql
stable
rows 1
set search_path = ''
as $$
  select
    p.id,
    p.handle,
    p.display_name,
    case when seen.ok then p.avatar_path end,
    case when seen.ok then p.bike_model end,
    rel.relationship,
    rel.relationship = 'none' and private.can_reach(p.id, found_with)
  from public.profiles p
  cross join lateral (select private.kin_relationship(p.id) as relationship) rel
  cross join lateral (select private.can_see_profile(p.id) as ok) seen
  where p.id = rider
$$;

-- One transaction at a time per pair of riders.
create function private.lock_kin_pair(rider_a uuid, rider_b uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'kin-pair:' || least(rider_a, rider_b)::text || ':' || greatest(rider_a, rider_b)::text, 0
  ));
end;
$$;

-- Makes two riders Kin (requester asked first) and clears their requests.
create function private.make_kin(requester uuid, addressee uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
  values (requester, addressee, 'accepted', now())
  on conflict (least(requester_id, addressee_id), greatest(requester_id, addressee_id)) do nothing;

  delete from public.kin_requests q
  where (q.sender_id = requester and q.recipient_id = addressee)
     or (q.sender_id = addressee and q.recipient_id = requester);
end;
$$;

-- Whether the signed-in rider has a request to this rider that is still open to them: pending,
-- or declined (which looks pending to them), and less than 30 days old.
create function private.has_open_request(sender uuid, recipient uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.kin_requests q
    where q.sender_id = sender
      and q.recipient_id = recipient
      and q.status in ('pending', 'declined')
      and q.created_at > now() - interval '30 days'
  )
$$;

revoke all on function private.blocks_between(uuid, uuid) from public, anon, authenticated;
revoke all on function private.has_blocked_me(uuid) from public, anon, authenticated;
revoke all on function private.rode_together(uuid, uuid) from public, anon, authenticated;
revoke all on function private.can_see_profile(uuid) from public, anon, authenticated;
revoke all on function private.can_reach(uuid, text) from public, anon, authenticated;
revoke all on function private.kin_relationship(uuid) from public, anon, authenticated;
revoke all on function private.rider_card(uuid, text) from public, anon, authenticated;
revoke all on function private.lock_kin_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function private.make_kin(uuid, uuid) from public, anon, authenticated;
revoke all on function private.has_open_request(uuid, uuid) from public, anon, authenticated;
-- The read rules call these two.
grant execute on function private.has_blocked_me(uuid) to authenticated;
grant execute on function private.can_see_profile(uuid) to authenticated;

-- ---------- read rules ----------
-- One rule for profiles instead of three (public and own, Kin, ride-outs), so blocks and
-- "Who can find me" apply everywhere. The photo rule asks this one.
drop policy "Riders see public profiles and their own" on public.profiles;
drop policy "Riders see their accepted Kin's profiles" on public.profiles;
drop policy "Riders see the profiles their ride-outs show them" on public.profiles;

create policy "Riders see the profiles they may see"
  on public.profiles
  for select
  to authenticated
  using (private.can_see_profile(id));

-- Members who blocked the reader are hidden from every member list (they still count toward
-- "+N riders"). Restrictive: it applies on top of the ride_members rules.
create policy "Riders don't see members who blocked them"
  on public.ride_members
  as restrictive
  for select
  to authenticated
  using (not private.has_blocked_me(user_id));

-- A block either way hides a ride from everyone but its leader (decision R). Otherwise as in
-- 20261204210000_ride_outs.sql.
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
    where r.id = ride
      and (
        r.leader_id = (select auth.uid())
        or (
          not private.blocks_between(r.leader_id, (select auth.uid()))
          and (
            (
              r.departs_at > now() - interval '12 hours'
              and exists (
                select 1 from public.ride_members m
                where m.ride_out_id = r.id and m.user_id = (select auth.uid())
              )
            )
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

-- As in 20261204220000_ride_out_writes.sql, and blocks are checked again once the ride is
-- locked: a block that committed meanwhile wins.
create or replace function public.request_to_join(ride_id uuid)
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
  if ride.status <> 'open' or ride.departs_at <= now()
     or private.blocks_between(ride.leader_id, me) then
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

-- ---------- invites (M2.1), now with blocks from rider_blocks ----------
-- As in 20261204183000_kin_links.sql; a block either way answers 'invalid'.
create or replace function private.check_kin_code(
  rider uuid,
  raw_code text,
  out result text,
  out invite_id uuid,
  out inviter_id uuid
)
language plpgsql
volatile
set search_path = ''
as $$
declare
  code text := private.normalize_kin_code(raw_code);
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kin-code:' || rider::text, 0));

  if not private.kin_tries_left(rider) then
    result := 'too_many_tries';
    return;
  end if;

  if code ~ ('^[' || private.kin_code_alphabet() || ']{8}$') then
    select i.id, i.inviter_id into invite_id, inviter_id
    from public.kin_invites i
    where i.code_hash = private.kin_code_hash(code) and i.expires_at > now();
  end if;

  if invite_id is null then
    perform private.record_kin_failure(rider);
    result := 'invalid';
    return;
  end if;

  if inviter_id = rider then
    result := 'own';
    return;
  end if;

  result := case
    -- A block looks like any code that doesn't work.
    when private.blocks_between(rider, check_kin_code.inviter_id) then 'invalid'
    when private.are_kin(rider, check_kin_code.inviter_id) then 'already_kin'
    else 'ok'
  end;
end;
$$;

-- Kept for the app that is live until M2.5 ships (then a migration drops it): accepting an
-- invite makes Kin at once, as before.
create or replace function public.accept_kin_invite(code text)
returns table (result text, rider_id uuid, display_name text, bike_model text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rider uuid := private.current_rider();
  invite uuid;
  inviter uuid;
begin
  select c.result, c.invite_id, c.inviter_id into result, invite, inviter
  from private.check_kin_code(rider, code) c;

  if result = 'ok' then
    perform private.lock_kin_pair(rider, inviter);
    perform private.make_kin(inviter, rider);
    delete from public.kin_invites i where i.id = invite;
  end if;

  if result in ('ok', 'already_kin') then
    select p.id, p.display_name, p.bike_model
    into rider_id, display_name, bike_model
    from public.profiles p
    where p.id = inviter;
  end if;
  return next;
end;
$$;

-- Opens an invite link (decision T): the invite becomes a request from the inviter, waiting for
-- the rider like any other, and is used up. If the rider had asked the inviter already, they
-- are Kin at once. Answers as peek_kin_invite, plus 'kin'; 'ok' means "waiting for you".
create function public.open_kin_invite(code text)
returns table (result text, rider_id uuid, display_name text, bike_model text, handle text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  invite uuid;
  inviter uuid;
begin
  select c.result, c.invite_id, c.inviter_id into result, invite, inviter
  from private.check_kin_code(me, code) c;

  if result = 'ok' then
    perform private.lock_kin_pair(me, inviter);
    if private.are_kin(me, inviter) then
      result := 'already_kin';
    else
      if private.has_open_request(me, inviter) then
        perform private.make_kin(me, inviter);
        result := 'kin';
      else
        insert into public.kin_requests (sender_id, recipient_id) values (inviter, me)
        on conflict on constraint kin_requests_pair_key do update
          set created_at = now(), status = 'pending', answered_at = null;
      end if;
      delete from public.kin_invites i where i.id = invite;
    end if;
  end if;

  if result in ('ok', 'kin', 'already_kin') then
    select p.id, p.display_name, p.bike_model, p.handle
    into rider_id, display_name, bike_model, handle
    from public.profiles p
    where p.id = inviter;
  end if;
  return next;
end;
$$;

-- ---------- @handle ----------
-- Picks the rider's @handle: what they typed, lower case, a leading @ dropped. Returns it.
create function public.set_handle(handle text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  wanted text := ltrim(lower(btrim(coalesce(set_handle.handle, ''))), '@');
  current_handle text;
  changed_at timestamptz;
begin
  if wanted !~ '^[a-z][a-z0-9_.]{1,18}[a-z0-9_]$' or wanted ~ '\.\.' then
    raise exception 'profile.handle_format' using errcode = '22023';
  end if;

  select p.handle, p.handle_changed_at into current_handle, changed_at
  from public.profiles p where p.id = me
  for update;

  if wanted = current_handle then
    return current_handle;
  end if;
  if private.handle_reserved(wanted) then
    raise exception 'profile.handle_reserved' using errcode = '22023';
  end if;
  if changed_at > now() - interval '30 days' then
    raise exception 'profile.handle_too_soon' using errcode = '22023';
  end if;

  begin
    update public.profiles p set handle = wanted, handle_changed_at = now() where p.id = me;
  exception when unique_violation then
    raise exception 'profile.handle_taken' using errcode = '22023';
  end;
  return wanted;
end;
$$;

-- ---------- finding riders ----------
-- The rider whose full @handle is the query (findable by everyone or by link), then riders
-- findable by everyone whose handle or any word of whose name starts with the query, accents
-- ignored ("janis" finds "Jānis"). 2–60 characters; at most 20 results; 60 searches an hour.
create function public.search_riders(query text)
returns setof public.rider_card
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  wanted text := ltrim(lower(btrim(coalesce(query, ''))), '@');
  plain text;
  pattern text;
begin
  if char_length(wanted) not between 2 and 60 then
    raise exception 'kin.query' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kin-search:' || me::text, 0));
  if (
    select count(*) from private.kin_searches s
    where s.rider_id = me and s.searched_at > now() - interval '1 hour'
  ) >= 60 then
    raise exception 'kin.too_many_searches' using errcode = '22023';
  end if;
  insert into private.kin_searches (rider_id) values (me);

  plain := extensions.unaccent('extensions.unaccent'::regdictionary, wanted);
  pattern := replace(replace(replace(plain, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select c.*
    from (
      select p.id, p.handle = wanted as exact, p.display_name, p.handle
      from public.profiles p
      where p.id <> me
        and not private.blocks_between(p.id, me)
        and (
          (p.handle = wanted and p.findable_by in ('everyone', 'link'))
          or (
            p.findable_by = 'everyone'
            and (
              p.handle like pattern escape '\'
              or ' ' || extensions.unaccent('extensions.unaccent'::regdictionary,
                                           lower(coalesce(p.display_name, '')))
                 like '% ' || pattern escape '\'
            )
          )
        )
      order by p.handle = wanted desc, p.display_name, p.handle
      limit 20
    ) f
    cross join lateral private.rider_card(f.id, wanted) c
    order by f.exact desc, f.display_name, f.handle;
end;
$$;

-- One rider's card for their profile screen, or no row: shown when the reader may see the
-- profile, can reach the rider (found_with: full @handle or link token), or already has a
-- relationship with them. Never when the rider has blocked the reader.
create function public.rider_profile(rider uuid, found_with text default null)
returns setof public.rider_card
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if rider_profile.rider is null or private.has_blocked_me(rider_profile.rider) then
    return;
  end if;
  return query
    select c.*
    from private.rider_card(rider_profile.rider, rider_profile.found_with) c
    where c.relationship <> 'none'
       or c.can_request
       or private.can_see_profile(c.rider_id);
end;
$$;

-- The rider behind a personal link or QR, or no row (unknown or reset token, a rider findable by
-- nobody, or a block either way).
create function public.rider_by_link(link_token text)
returns setof public.rider_card
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  target uuid;
begin
  select t.rider_id into target
  from private.rider_link_tokens t
  where t.token = private.normalize_kin_code(rider_by_link.link_token);

  if target is null then
    return;
  end if;
  if target <> me and (
    private.blocks_between(me, target)
    or (select p.findable_by from public.profiles p where p.id = target) = 'nobody'
  ) then
    return;
  end if;
  return query select c.* from private.rider_card(target, rider_by_link.link_token) c;
end;
$$;

-- The signed-in rider's link token, made on first use.
create function public.my_rider_link()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  link_token text;
begin
  insert into private.rider_link_tokens (rider_id, token)
  values (me, private.new_kin_code() || private.new_kin_code())
  on conflict (rider_id) do nothing;

  select t.token into link_token from private.rider_link_tokens t where t.rider_id = me;
  return link_token;
end;
$$;

-- A new link token: the old link and QR stop working.
create function public.reset_rider_link()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  link_token text := private.new_kin_code() || private.new_kin_code();
begin
  insert into private.rider_link_tokens (rider_id, token) values (me, link_token)
  on conflict (rider_id) do update set token = excluded.token, created_at = now();
  return link_token;
end;
$$;

-- ---------- requests ----------
-- One tap (RK-158). Answers:
--   requested          sent
--   kin                they had asked you (and not withdrawn): Kin at once
--   already_kin
--   already_requested  your request is open (a declined one answers the same)
--   wait               you withdrew a request less than 30 days ago; ask_again_at says when
--   daily_limit        20 requests in the last 24 hours
--   unavailable        no such rider, yourself, a block either way, or you can't reach them
-- found_with: the rider's full @handle or link token, when that is how the app found them.
create function public.send_kin_request(rider uuid, found_with text default null)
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

  if private.blocks_between(me, target) then
    result := 'unavailable';
  elsif private.are_kin(me, target) then
    result := 'already_kin';
  elsif private.has_open_request(target, me) then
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
    elsif not private.can_reach(target, found_with) then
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

-- Accepts (Kin) or declines (silently) a request waiting for the signed-in rider. Answers 'kin',
-- 'declined' or 'not_pending' (no such request, already answered, withdrawn or expired).
create function public.answer_kin_request(sender uuid, accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if accept is null then
    raise exception 'kin.accept' using errcode = '22023';
  end if;
  if answer_kin_request.sender is null or answer_kin_request.sender = me then
    return 'not_pending';
  end if;
  perform private.lock_kin_pair(me, answer_kin_request.sender);

  if not exists (
    select 1 from public.kin_requests q
    where q.sender_id = answer_kin_request.sender
      and q.recipient_id = me
      and q.status = 'pending'
      and q.created_at > now() - interval '30 days'
  ) then
    return 'not_pending';
  end if;

  if accept then
    perform private.make_kin(answer_kin_request.sender, me);
    return 'kin';
  end if;

  update public.kin_requests q set status = 'declined', answered_at = now()
  where q.sender_id = answer_kin_request.sender and q.recipient_id = me;
  return 'declined';
end;
$$;

-- Takes back the signed-in rider's open request to this rider. Returns whether there was one.
-- The 30 days before asking the same rider again still count from when it was sent.
create function public.withdraw_kin_request(rider uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if withdraw_kin_request.rider is null or withdraw_kin_request.rider = me then
    return false;
  end if;
  perform private.lock_kin_pair(me, withdraw_kin_request.rider);
  update public.kin_requests q set status = 'withdrawn', answered_at = now()
  where q.sender_id = me
    and q.recipient_id = withdraw_kin_request.rider
    and q.status in ('pending', 'declined')
    and q.created_at > now() - interval '30 days';
  return found;
end;
$$;

-- Requests waiting for the signed-in rider ('incoming') and their own open ones ('outgoing'),
-- newest first. An outgoing request the other rider declined is listed like any open one.
create function public.my_kin_requests()
returns table (
  direction text,
  rider_id uuid,
  handle text,
  display_name text,
  avatar_path text,
  bike_model text,
  sent_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  return query
    select x.direction, c.rider_id, c.handle, c.display_name, c.avatar_path, c.bike_model,
           x.created_at, x.created_at + interval '30 days'
    from (
      select 'incoming'::text as direction, q.sender_id as other_rider, q.created_at
      from public.kin_requests q
      where q.recipient_id = me and q.status = 'pending'
        and q.created_at > now() - interval '30 days'
      union all
      select 'outgoing', q.recipient_id, q.created_at
      from public.kin_requests q
      where q.sender_id = me and q.status in ('pending', 'declined')
        and q.created_at > now() - interval '30 days'
    ) x
    cross join lateral private.rider_card(x.other_rider, null) c
    order by x.created_at desc, c.rider_id;
end;
$$;

-- "Riders you've ridden with" (RK-161, decision V): riders on the same ride as the signed-in
-- rider (joined, or leading) that departed in the last 30 days; not Kin, not blocked either way,
-- not findable by nobody. Most recent ride first; at most 20.
create function public.kin_suggestions()
returns setof public.rider_card
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  return query
    with my_rides as (
      select r.id, r.leader_id, r.departs_at
      from public.ride_outs r
      where r.status = 'open'
        and r.departs_at <= now()
        and r.departs_at > now() - interval '30 days'
        and (
          r.leader_id = me
          or exists (
            select 1 from public.ride_members m
            where m.ride_out_id = r.id and m.user_id = me and m.status = 'joined'
          )
        )
    ),
    co_riders as (
      select r.leader_id as co_rider, r.departs_at from my_rides r
      union all
      select m.user_id, r.departs_at
      from my_rides r
      join public.ride_members m on m.ride_out_id = r.id and m.status = 'joined'
    ),
    latest as (
      select cr.co_rider, max(cr.departs_at) as last_ride
      from co_riders cr
      where cr.co_rider <> me
      group by cr.co_rider
    )
    select c.*
    from latest l
    join public.profiles p on p.id = l.co_rider
    cross join lateral private.rider_card(l.co_rider, null) c
    where p.findable_by <> 'nobody'
      and not private.blocks_between(me, l.co_rider)
      and not private.are_kin(me, l.co_rider)
    order by l.last_ride desc, l.co_rider
    limit 20;
end;
$$;

-- ---------- block ----------
-- Blocks a rider (decision R), all at once: ends the Kin link, deletes requests both ways, takes
-- the blocked rider off the signed-in rider's rides (declined: they can't ask again) and the
-- signed-in rider off the blocked rider's rides (left), for rides that left less than 12 h ago
-- or are still to come. Nobody is told. Returns whether the block is new.
create function public.block_rider(rider uuid)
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

  delete from public.kin_requests q
  where (q.sender_id = me and q.recipient_id = target)
     or (q.sender_id = target and q.recipient_id = me);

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

-- Lifts a block. Kin and ride places don't come back. Returns whether there was one.
create function public.unblock_rider(rider uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  delete from public.rider_blocks rb
  where rb.blocker_id = me and rb.blocked_id = unblock_rider.rider;
  return found;
end;
$$;

-- The riders the signed-in rider has blocked, newest first (name and handle; photo only where
-- the profile may be seen).
create function public.my_blocked_riders()
returns table (rider_id uuid, handle text, display_name text, avatar_path text, blocked_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  return query
    select p.id, p.handle, p.display_name,
           case when private.can_see_profile(p.id) then p.avatar_path end,
           rb.created_at
    from public.rider_blocks rb
    join public.profiles p on p.id = rb.blocked_id
    where rb.blocker_id = me
    order by rb.created_at desc, p.id;
end;
$$;

-- ---------- who may call what ----------
revoke all on function public.open_kin_invite(text) from public, anon;
revoke all on function public.set_handle(text) from public, anon;
revoke all on function public.search_riders(text) from public, anon;
revoke all on function public.rider_profile(uuid, text) from public, anon;
revoke all on function public.rider_by_link(text) from public, anon;
revoke all on function public.my_rider_link() from public, anon;
revoke all on function public.reset_rider_link() from public, anon;
revoke all on function public.send_kin_request(uuid, text) from public, anon;
revoke all on function public.answer_kin_request(uuid, boolean) from public, anon;
revoke all on function public.withdraw_kin_request(uuid) from public, anon;
revoke all on function public.my_kin_requests() from public, anon;
revoke all on function public.kin_suggestions() from public, anon;
revoke all on function public.block_rider(uuid) from public, anon;
revoke all on function public.unblock_rider(uuid) from public, anon;
revoke all on function public.my_blocked_riders() from public, anon;

grant execute on function public.open_kin_invite(text) to authenticated;
grant execute on function public.set_handle(text) to authenticated;
grant execute on function public.search_riders(text) to authenticated;
grant execute on function public.rider_profile(uuid, text) to authenticated;
grant execute on function public.rider_by_link(text) to authenticated;
grant execute on function public.my_rider_link() to authenticated;
grant execute on function public.reset_rider_link() to authenticated;
grant execute on function public.send_kin_request(uuid, text) to authenticated;
grant execute on function public.answer_kin_request(uuid, boolean) to authenticated;
grant execute on function public.withdraw_kin_request(uuid) to authenticated;
grant execute on function public.my_kin_requests() to authenticated;
grant execute on function public.kin_suggestions() to authenticated;
grant execute on function public.block_rider(uuid) to authenticated;
grant execute on function public.unblock_rider(uuid) to authenticated;
grant execute on function public.my_blocked_riders() to authenticated;

-- ---------- nightly cleanup ----------
-- As before, plus requests older than 30 days (expired, declined or withdrawn: the wait is over)
-- and searches older than a day. Returns how many rows it deleted.
create or replace function private.delete_expired_kin_invites()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  invites integer;
  failures integer;
  requests integer;
  searches integer;
begin
  delete from public.kin_invites where expires_at <= now();
  get diagnostics invites = row_count;
  delete from private.kin_code_failures where failed_at < now() - interval '1 day';
  get diagnostics failures = row_count;
  delete from public.kin_requests where created_at <= now() - interval '30 days';
  get diagnostics requests = row_count;
  delete from private.kin_searches where searched_at < now() - interval '1 day';
  get diagnostics searches = row_count;
  return invites + failures + requests + searches;
end;
$$;

comment on function private.delete_expired_kin_invites() is
  'Deletes expired Kin invites, Kin requests older than 30 days, and failed code tries and searches older than a day. Run nightly by pg_cron (job delete-expired-kin-invites).';
