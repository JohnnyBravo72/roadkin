-- M2.1: Kin links (RK-155). docs/ARCHITECTURE.md §4 and §5, PROJECT_PLAN.md M2.
--
-- Kin are riders who know each other. A rider becomes Kin with another through an invite: the
-- inviter makes a one-time code (shared as a link /roadkin/#kin=<code> or typed into the app),
-- the other rider looks at it and accepts. Accepted Kin see each other's profile (name, photo,
-- motorcycle), even when it is private; later Kin-only ride-outs, location and quest progress.
--
-- Who can do what:
--   not signed in   nothing (every function below needs sign-in).
--   signed in       read their own Kin links and their own open invites (never a code or its
--                   hash); everything else through the functions:
--                     create_kin_invite()        a new code, shown once
--                     peek_kin_invite(code)      who sent it (name and motorcycle)
--                     accept_kin_invite(code)    become Kin
--                     remove_kin(rider)          end a Kin link (either rider)
--                     my_kin()                   my Kin, with their public fields
--
-- Guessing codes: a code is 8 characters from 31 (about 8.5 × 10^11 codes); only its SHA-256
-- is stored. Looking at a code and accepting one share ONE limit: 10 failed tries per rider per
-- rolling hour. At the limit both refuse, even a valid code. A failed try is recorded and the
-- function answers normally (no error), so the record isn't rolled back with the answer.

-- ---------- tables ----------
create table public.kin_links (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- The inviter (or, later, whoever asks); the other rider accepted.
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  -- M2 writes only 'accepted'. 'pending' is for "Add as Kin" later, 'blocked' for M6.
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  accepted_at timestamptz,
  check (requester_id <> addressee_id),
  check (status <> 'accepted' or accepted_at is not null)
);

comment on table public.kin_links is
  'Rider connections. One row per pair of riders, whichever asked. Written only by the Kin functions.';

-- One link per pair, whichever way round.
create unique index kin_links_pair_key on public.kin_links (
  least(requester_id, addressee_id),
  greatest(requester_id, addressee_id)
);
create index kin_links_requester_idx on public.kin_links (requester_id);
create index kin_links_addressee_idx on public.kin_links (addressee_id);

create table public.kin_invites (
  id uuid primary key default gen_random_uuid(),
  -- clock_timestamp: invites made in one transaction still have an order (oldest goes first).
  created_at timestamptz not null default clock_timestamp(),
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  -- SHA-256 of the code. The code itself is never stored.
  code_hash bytea not null unique check (octet_length(code_hash) = 32),
  expires_at timestamptz not null default clock_timestamp() + interval '7 days'
);

comment on table public.kin_invites is
  'Open Kin invites: deleted when accepted, replaced when a rider has more than 5, deleted by a nightly job when expired.';

create index kin_invites_inviter_idx on public.kin_invites (inviter_id);

-- Failed code tries (peek and accept together), for the limit of 10 an hour. Not exposed.
create table private.kin_code_failures (
  id bigint generated always as identity primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  failed_at timestamptz not null default now()
);

create index kin_code_failures_rider_idx on private.kin_code_failures (rider_id, failed_at);

-- ---------- access ----------
alter table public.kin_links enable row level security;
alter table public.kin_invites enable row level security;
alter table private.kin_code_failures enable row level security;

revoke all on table public.kin_links from public, anon, authenticated;
revoke all on table public.kin_invites from public, anon, authenticated;
revoke all on table private.kin_code_failures from public, anon, authenticated, service_role;

grant select on table public.kin_links to authenticated;
-- Never code_hash: 8.5 × 10^11 codes are few enough to try every one against a hash.
grant select (id, created_at, inviter_id, expires_at) on table public.kin_invites to authenticated;

create policy "Riders see their own Kin links"
  on public.kin_links
  for select
  to authenticated
  using (requester_id = (select auth.uid()) or addressee_id = (select auth.uid()));

create policy "Riders see their own invites"
  on public.kin_invites
  for select
  to authenticated
  using (inviter_id = (select auth.uid()));

-- Accepted Kin see each other's public fields (name, photo, motorcycle), also when private.
-- The photo rule in *_profile_photos.sql asks this read rule, so Kin see each other's photo.
create policy "Riders see their accepted Kin's profiles"
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.kin_links k
      where k.status = 'accepted'
        and (
          (k.requester_id = (select auth.uid()) and k.addressee_id = profiles.id)
          or (k.addressee_id = (select auth.uid()) and k.requester_id = profiles.id)
        )
    )
  );

-- ---------- helpers (private: not callable by riders) ----------
-- The letters and digits a code uses: no 0, 1, I, L or O, which look alike.
create function private.kin_code_alphabet()
returns text
language sql
immutable
set search_path = ''
as $$ select '23456789ABCDEFGHJKMNPQRSTUVWXYZ' $$;

-- What a rider typed or pasted ("k7qm-4xpa", "K7QM 4XPA") as a bare code, upper case.
create function private.normalize_kin_code(raw text)
returns text
language sql
immutable
set search_path = ''
as $$ select upper(regexp_replace(coalesce(raw, ''), '[^A-Za-z0-9]', '', 'g')) $$;

create function private.kin_code_hash(code text)
returns bytea
language sql
immutable
set search_path = ''
as $$ select pg_catalog.sha256(convert_to(code, 'UTF8')) $$;

-- A new random code. Random bytes from gen_random_uuid() (a strong random source); bytes of
-- 248 and over are skipped so every character is equally likely (248 = 8 × 31).
create function private.new_kin_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := private.kin_code_alphabet();
  code text := '';
  random_bytes bytea;
  b integer;
  i integer;
begin
  while char_length(code) < 8 loop
    random_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    -- Bytes 6 and 8 of a v4 UUID carry the version and variant: skip them.
    for i in 0 .. 15 loop
      continue when i in (6, 8);
      b := get_byte(random_bytes, i);
      continue when b >= 248;
      code := code || substr(alphabet, (b % 31) + 1, 1);
      exit when char_length(code) = 8;
    end loop;
  end loop;
  return code;
end;
$$;

-- The shared limit: 10 failed tries in the last hour.
create function private.kin_tries_left(rider uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select count(*) < 10
  from private.kin_code_failures
  where rider_id = rider and failed_at > now() - interval '1 hour'
$$;

-- Records a failed try.
create function private.record_kin_failure(rider uuid)
returns void
language sql
volatile
set search_path = ''
as $$ insert into private.kin_code_failures (rider_id) values (rider) $$;

-- What a code means to the rider looking at it: 'ok', 'own', 'already_kin', 'invalid'
-- (unknown, expired, wrong shape, or blocked) or 'too_many_tries', with the invite and its
-- inviter when the code was found. Records a failed try for 'invalid'; nothing else counts.
-- Serialised per rider, so parallel tries can't get past the limit.
create function private.check_kin_code(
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
  link_status text;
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

  select k.status into link_status
  from public.kin_links k
  where least(k.requester_id, k.addressee_id) = least(rider, check_kin_code.inviter_id)
    and greatest(k.requester_id, k.addressee_id) = greatest(rider, check_kin_code.inviter_id);

  result := case link_status
    when 'accepted' then 'already_kin'
    -- A block (M6) looks like any code that doesn't work.
    when 'blocked' then 'invalid'
    else 'ok'
  end;
end;
$$;

revoke all on function private.kin_code_alphabet() from public, anon, authenticated;
revoke all on function private.normalize_kin_code(text) from public, anon, authenticated;
revoke all on function private.kin_code_hash(text) from public, anon, authenticated;
revoke all on function private.new_kin_code() from public, anon, authenticated;
revoke all on function private.kin_tries_left(uuid) from public, anon, authenticated;
revoke all on function private.record_kin_failure(uuid) from public, anon, authenticated;
revoke all on function private.check_kin_code(uuid, text) from public, anon, authenticated;

-- ---------- what riders call ----------
-- The signed-in rider, who must still have a profile (a deleted account's last token doesn't).
-- Called only from the functions below, which run with the owner's rights.
create function private.current_rider()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  rider uuid := (select auth.uid());
begin
  if rider is null or not exists (select 1 from public.profiles where id = rider) then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return rider;
end;
$$;

revoke all on function private.current_rider() from public, anon, authenticated;

-- A new invite. Returns the code (shown once: only its hash is kept) and when it expires.
-- A rider keeps at most 5 open invites: the oldest goes to make room.
create function public.create_kin_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rider uuid := private.current_rider();
  new_code text;
begin
  delete from public.kin_invites i where i.inviter_id = rider and i.expires_at <= now();
  delete from public.kin_invites i
  where i.id in (
    select o.id from public.kin_invites o
    where o.inviter_id = rider
    order by o.created_at desc
    offset 4
  );

  loop
    new_code := private.new_kin_code();
    begin
      insert into public.kin_invites (inviter_id, code_hash)
      values (rider, private.kin_code_hash(new_code))
      returning kin_invites.expires_at into expires_at;
      exit;
    exception when unique_violation then
      -- The same code already exists (about 1 in 10^11): make another.
    end;
  end loop;

  code := new_code;
  return next;
end;
$$;

-- Who sent this code: their id, name and motorcycle (not the photo: a private profile's photo
-- stays hidden until they are Kin). result as in private.check_kin_code; the rider is only
-- returned with 'ok' and 'already_kin'. A failed look counts toward the shared limit.
create function public.peek_kin_invite(code text)
returns table (result text, rider_id uuid, display_name text, bike_model text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rider uuid := private.current_rider();
  inviter uuid;
begin
  select c.result, c.inviter_id into result, inviter
  from private.check_kin_code(rider, code) c;

  if result in ('ok', 'already_kin') then
    select p.id, p.display_name, p.bike_model
    into rider_id, display_name, bike_model
    from public.profiles p
    where p.id = inviter;
  end if;
  return next;
end;
$$;

-- Become Kin with whoever sent this code. 'ok' makes the link and uses up the invite;
-- 'already_kin' leaves the invite as it was. Same results and limit as peek_kin_invite.
create function public.accept_kin_invite(code text)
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
    insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
    values (inviter, rider, 'accepted', now())
    on conflict (least(requester_id, addressee_id), greatest(requester_id, addressee_id))
    -- A 'pending' link from earlier becomes accepted (a 'blocked' one never gets here).
    do update set status = 'accepted', accepted_at = now()
    where public.kin_links.status = 'pending';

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

-- Ends the Kin link with this rider, for both of them. Returns whether there was one.
-- A block (M6) is not removed this way.
create function public.remove_kin(rider uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  removed integer;
begin
  delete from public.kin_links k
  where k.status in ('pending', 'accepted')
    and least(k.requester_id, k.addressee_id) = least(me, rider)
    and greatest(k.requester_id, k.addressee_id) = greatest(me, rider);
  get diagnostics removed = row_count;
  return removed > 0;
end;
$$;

-- My Kin with their public fields, newest first. Runs with the rider's own rights: the read
-- rules above decide what it can see.
create function public.my_kin()
returns table (
  rider_id uuid,
  display_name text,
  avatar_path text,
  bike_model text,
  kin_since timestamptz
)
language sql
stable
set search_path = ''
as $$
  select p.id, p.display_name, p.avatar_path, p.bike_model, k.accepted_at
  from public.kin_links k
  join public.profiles p
    on p.id = case when k.requester_id = (select auth.uid()) then k.addressee_id else k.requester_id end
  where k.status = 'accepted'
    and (k.requester_id = (select auth.uid()) or k.addressee_id = (select auth.uid()))
  order by k.accepted_at desc, p.id
$$;

revoke all on function public.create_kin_invite() from public, anon;
revoke all on function public.peek_kin_invite(text) from public, anon;
revoke all on function public.accept_kin_invite(text) from public, anon;
revoke all on function public.remove_kin(uuid) from public, anon;
revoke all on function public.my_kin() from public, anon;
grant execute on function public.create_kin_invite() to authenticated;
grant execute on function public.peek_kin_invite(text) to authenticated;
grant execute on function public.accept_kin_invite(text) to authenticated;
grant execute on function public.remove_kin(uuid) to authenticated;
grant execute on function public.my_kin() to authenticated;

-- ---------- nightly cleanup ----------
-- Expired invites, and failed tries older than a day (only the last hour counts). Returns how
-- many rows it deleted. Writes no ids anywhere.
create function private.delete_expired_kin_invites()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  invites integer;
  failures integer;
begin
  delete from public.kin_invites where expires_at <= now();
  get diagnostics invites = row_count;
  delete from private.kin_code_failures where failed_at < now() - interval '1 day';
  get diagnostics failures = row_count;
  return invites + failures;
end;
$$;

comment on function private.delete_expired_kin_invites() is
  'Deletes expired Kin invites and failed code tries older than a day. Run nightly by pg_cron (job delete-expired-kin-invites).';

revoke all on function private.delete_expired_kin_invites()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'delete-expired-kin-invites',
  '27 3 * * *',
  'select private.delete_expired_kin_invites()'
);
