-- M6 task 6, first part: SOS to the friends a rider picked, in the database (RK-087, RK-201,
-- RK-210; D19, D44, D76, D77, and the project owner's rules of 22 Dec 2026). docs/ARCHITECTURE.md
-- §4, §5 and §6.
--
-- The owner's rules, each checked in supabase/tests/sos.test.sql:
-- 1. An SOS always gets through: it ignores the Friends and Ride-outs switches and riding mode. Only
--    a phone with push off misses it, and the sender sees how many phones it really reached (D77),
--    as the function notify counts them, never who.
-- 2. A rider picks the friends who get their SOS. Each is told and may opt out, and the rider is told
--    when one does. Nobody gets a rider's SOS before being picked.
-- 3. Never across a block, either way.
-- 4. A suspended rider can still send one. It is never refused for a daily limit: the sixth in a day
--    flags the account for a moderator instead (D76).
-- 5. The exact position goes only to the friends it was sent to, only while it is active, and is
--    deleted when it ends: I'm OK, or by itself after 24 hours (D77).
-- 6. I'm OK tells everyone it reached. One that ends by itself says so, never "I'm OK" (D77).
-- Emergency contacts are written to by email once the email provider is set up (task 1); until then
-- the rider texts them from their own phone, as built in task 2. The rest of an SOS goes 30 days after
-- it ends.

-- ---------- the friends a rider picked ----------
create table public.sos_friends (
  rider_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- The friend said no. Only they can undo it; the rider can't pick them again meanwhile.
  opted_out_at timestamptz,
  primary key (rider_id, friend_id),
  check (rider_id <> friend_id)
);

comment on table public.sos_friends is
  'Who receives my SOS: the friends a rider picked (rule 2 of 22 Dec 2026). Each is told and may opt out. Written only by functions; gone when the friendship ends.';

create index sos_friends_friend_idx on public.sos_friends (friend_id);

alter table public.sos_friends enable row level security;
revoke all on table public.sos_friends from public, anon, authenticated, service_role;
grant select on table public.sos_friends to authenticated;
create policy "Riders see the friends they picked"
  on public.sos_friends for select to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- an SOS ----------
create table public.sos_events (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (category in ('accident', 'breakdown', 'out_of_fuel', 'other')),
  someone_hurt boolean not null default false,
  urgent boolean not null generated always as (category = 'accident' or someone_hurt) stored,
  -- The rider ticked their emergency contacts for it (D19); they are written to with task 1.
  to_contacts boolean not null default false,
  -- The exact place, only while it is active.
  location extensions.geography(Point, 4326),
  accuracy_m smallint check (accuracy_m between 0 and 10000),
  plus_code text check (char_length(plus_code) <= 20),
  status text not null default 'active' check (status in ('active', 'ok', 'expired')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((status = 'active') = (ended_at is null)),
  check (status = 'active' or (location is null and accuracy_m is null and plus_code is null)),
  check (status <> 'active' or location is not null)
);

comment on table public.sos_events is
  'SOS requests (M6 task 6). The place is kept only while active; the rest goes 30 days after it ends. No medical information (D35). Read only through the functions.';

create unique index sos_events_one_active on public.sos_events (rider_id) where status = 'active';
create index sos_events_rider_idx on public.sos_events (rider_id, created_at desc);
create index sos_events_active_idx on public.sos_events (created_at) where status = 'active';
create index sos_events_ended_idx on public.sos_events (ended_at) where ended_at is not null;

create table public.sos_recipients (
  sos_id uuid not null references public.sos_events (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  notified_at timestamptz not null default now(),
  -- Phones the push really reached, as the function notify counts them.
  phones_reached integer not null default 0 check (phones_reached >= 0),
  answer text check (answer in ('coming', 'cant_help')),
  eta_min smallint check (eta_min between 1 and 600),
  answered_at timestamptz,
  primary key (sos_id, rider_id),
  check ((answer is null) = (answered_at is null)),
  check (answer = 'coming' or eta_min is null)
);

comment on table public.sos_recipients is
  'Who an SOS reached and how they answered. Their own position is never asked for (D44). Read only through the functions.';

create index sos_recipients_rider_idx on public.sos_recipients (rider_id);

alter table public.sos_events enable row level security;
alter table public.sos_recipients enable row level security;
revoke all on table public.sos_events from public, anon, authenticated, service_role;
revoke all on table public.sos_recipients from public, anon, authenticated, service_role;
-- No policy: the functions below decide who reads what.

-- ---------- its notices ----------
alter table public.notifications
  add column sos_id uuid references public.sos_events (id) on delete cascade;
create index notifications_sos_idx on public.notifications (sos_id);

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
  'safety_friend_added', 'safety_friend_opted_out'
));

-- As before (20261221140000_direct_messages.sql), and an SOS and its answers always come (rule 1),
-- as do being picked for someone's SOS and a friend saying no to it. Only sos_* kinds pass riding
-- mode (private.is_safety_kind); the safety_* notices wait for its end like the rest.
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
    or wants_push.kind like 'safety\_%' or coalesce(
    (
      select case
        when wants_push.kind like 'friend\_%' then p.friends
        when wants_push.kind like 'group\_%' then p.groups
        else p.ride_outs
      end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- One notice about an SOS or the SOS friends, never across a block (rule 3). Never stops the change.
create function private.notify_sos(rider uuid, kind text, actor uuid, sos uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if notify_sos.rider is null
     or (notify_sos.actor is not null and private.blocks_between(notify_sos.rider, notify_sos.actor)) then
    return;
  end if;
  delete from public.notifications n
  where n.rider_id = notify_sos.rider
    and n.kind = notify_sos.kind
    and n.actor_id is not distinct from notify_sos.actor
    and n.sos_id is not distinct from notify_sos.sos;
  insert into public.notifications (rider_id, kind, actor_id, sos_id)
  values (notify_sos.rider, notify_sos.kind, notify_sos.actor, notify_sos.sos);
  perform private.inbox_signal(notify_sos.rider);
exception
  when others then
    raise warning 'private.notify_sos: % not written (%)', notify_sos.kind, sqlstate;
end;
$$;

-- An empty private broadcast, event "sos", on the rider's own topic: an open app reads again.
create function private.sos_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if sos_signal.rider is not null then
    perform realtime.send('{}'::jsonb, 'sos', private.rider_topic(sos_signal.rider), true);
  end if;
end;
$$;

-- Friends now, with no block either way: the only riders a rider may pick, and who get the SOS.
create function private.sos_friend_ok(rider uuid, friend uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select sos_friend_ok.rider <> sos_friend_ok.friend
    and private.are_kin(sos_friend_ok.rider, sos_friend_ok.friend)
    and not private.blocks_between(sos_friend_ok.rider, sos_friend_ok.friend)
$$;

-- ---------- picking ----------
-- Who receives my SOS: pick a friend, who is told once and may say no. Answers 'added', 'already',
-- 'opted_out' (they said no: only they can undo it), 'limit' (20 picked) or 'not_found' (not a
-- friend, or a block). Errors: account.suspended (42501), as for every way of reaching a rider.
create function public.add_sos_friend(friend uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  pick public.sos_friends%rowtype;
begin
  if not private.may_post(me) then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  if add_sos_friend.friend is null or not private.sos_friend_ok(me, add_sos_friend.friend) then
    return 'not_found';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sos_friends:' || me::text, 0));
  select * into pick from public.sos_friends s
  where s.rider_id = me and s.friend_id = add_sos_friend.friend;
  if found then
    return case when pick.opted_out_at is null then 'already' else 'opted_out' end;
  end if;
  if (select count(*) from public.sos_friends s where s.rider_id = me) >= 20 then
    return 'limit';
  end if;
  insert into public.sos_friends (rider_id, friend_id) values (me, add_sos_friend.friend);
  perform private.notify_sos(add_sos_friend.friend, 'safety_friend_added', me, null);
  return 'added';
end;
$$;

-- Takes a friend off the list. One who said no stays on it, so they aren't asked again. Answers
-- whether it was removed.
create function public.remove_sos_friend(friend uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.sos_friends s
  where s.rider_id = private.current_rider()
    and s.friend_id = remove_sos_friend.friend
    and s.opted_out_at is null;
  return found;
end;
$$;

-- The riders who picked the signed-in rider, with whether they said no. Never across a block.
create function public.my_sos_riders()
returns table (rider_id uuid, display_name text, avatar_path text, picked_at timestamptz, opted_out boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.rider_id, p.display_name, p.avatar_path, s.created_at, s.opted_out_at is not null
  from public.sos_friends s
  join public.profiles p on p.id = s.rider_id
  where s.friend_id = (select auth.uid())
    and not private.blocks_between(s.rider_id, s.friend_id)
  order by s.created_at desc
$$;

-- The friend says no: the rider is told. Answers 'done' or 'not_found'.
create function public.opt_out_of_sos(rider uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  update public.sos_friends s set opted_out_at = now()
  where s.rider_id = opt_out_of_sos.rider and s.friend_id = me and s.opted_out_at is null;
  if not found then
    return 'not_found';
  end if;
  perform private.notify_sos(opt_out_of_sos.rider, 'safety_friend_opted_out', me, null);
  return 'done';
end;
$$;

-- The friend takes the no back: they get the rider's SOS again. Answers 'done' or 'not_found'.
create function public.undo_sos_opt_out(rider uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.sos_friends s set opted_out_at = null
  where s.rider_id = undo_sos_opt_out.rider
    and s.friend_id = private.current_rider()
    and s.opted_out_at is not null
    and private.sos_friend_ok(s.rider_id, s.friend_id);
  return case when found then 'done' else 'not_found' end;
end;
$$;

-- The friendship ends, or a block: the picks between the two go, but a no stays (rule 3).
create function private.sos_friends_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid;
  b uuid;
begin
  if tg_table_name = 'kin_links' then
    a := old.requester_id;
    b := old.addressee_id;
  else
    a := new.blocker_id;
    b := new.blocked_id;
  end if;
  delete from public.sos_friends s
  where s.opted_out_at is null
    and ((s.rider_id = a and s.friend_id = b) or (s.rider_id = b and s.friend_id = a));
  return null;
end;
$$;

create trigger kin_links_sos_friends
  after delete on public.kin_links
  for each row execute function private.sos_friends_end();
create trigger rider_blocks_sos_friends
  after insert on public.rider_blocks
  for each row execute function private.sos_friends_end();

-- ---------- sending ----------
-- Sends an SOS to the friends the rider picked who haven't said no (rules 1 to 4). Answers its id.
-- Never refused for a suspension or a daily limit: the sixth in 24 hours flags the account for a
-- moderator instead (D76). With one already active, that one gets the new place and what happened,
-- and nobody is told twice. Errors: sos.category, sos.place (22023).
create function public.request_help(
  category text,
  someone_hurt boolean,
  lat double precision,
  lng double precision,
  accuracy integer,
  plus_code text default null,
  to_contacts boolean default false
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  hurt boolean := request_help.category = 'accident' or coalesce(request_help.someone_hurt, false);
  place extensions.geography;
  event uuid;
  friend uuid;
begin
  if request_help.category is null
     or request_help.category not in ('accident', 'breakdown', 'out_of_fuel', 'other') then
    raise exception 'sos.category' using errcode = '22023';
  end if;
  if request_help.lat is null or request_help.lng is null
     or not (request_help.lat between -90 and 90) or not (request_help.lng between -180 and 180)
     or request_help.accuracy is null or request_help.accuracy not between 0 and 10000
     or char_length(request_help.plus_code) > 20 then
    raise exception 'sos.place' using errcode = '22023';
  end if;
  place := extensions.st_setsrid(
    extensions.st_makepoint(request_help.lng, request_help.lat), 4326
  )::extensions.geography;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sos:' || me::text, 0));
  select e.id into event from public.sos_events e where e.rider_id = me and e.status = 'active';
  if found then
    update public.sos_events e set
      category = request_help.category,
      someone_hurt = hurt,
      location = place,
      accuracy_m = request_help.accuracy,
      plus_code = request_help.plus_code,
      to_contacts = e.to_contacts or coalesce(request_help.to_contacts, false)
    where e.id = event;
    for friend in select r.rider_id from public.sos_recipients r where r.sos_id = event loop
      perform private.sos_signal(friend);
    end loop;
    return event;
  end if;

  insert into public.sos_events (rider_id, category, someone_hurt, to_contacts, location, accuracy_m, plus_code)
  values (
    me, request_help.category, hurt, coalesce(request_help.to_contacts, false), place,
    request_help.accuracy, request_help.plus_code
  )
  returning id into event;

  -- D76: the sixth in 24 hours flags the account for a moderator, once a day. Never stops the SOS.
  begin
    if (
      select count(*) from public.sos_events e
      where e.rider_id = me and e.created_at > now() - interval '24 hours'
    ) = 6 then
      insert into public.reports (reporter_id, target_rider_id, context, context_id, reason, note)
      values (null, me, 'help_request', event, 'other', 'More than 5 SOS in 24 hours');
    end if;
  exception
    when others then
      raise warning 'public.request_help: not flagged (%)', sqlstate;
  end;

  for friend in
    select s.friend_id from public.sos_friends s
    where s.rider_id = me and s.opted_out_at is null and private.sos_friend_ok(me, s.friend_id)
    order by s.friend_id
  loop
    insert into public.sos_recipients (sos_id, rider_id) values (event, friend);
    perform private.notify_sos(friend, case when hurt then 'sos_urgent' else 'sos_help' end, me, event);
    perform private.sos_signal(friend);
  end loop;
  return event;
end;
$$;

-- The sender's SOS: the active one, or the last within an hour of its end. How many friends it was
-- sent to and how many phones it really reached, never who (D77).
create function public.my_sos()
returns table (
  id uuid,
  category text,
  urgent boolean,
  status text,
  created_at timestamptz,
  ended_at timestamptz,
  to_contacts boolean,
  friends integer,
  phones integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.category, e.urgent, e.status, e.created_at, e.ended_at, e.to_contacts,
    (select count(*)::integer from public.sos_recipients r
     where r.sos_id = e.id and not private.blocks_between(r.rider_id, e.rider_id)),
    (select coalesce(sum(r.phones_reached), 0)::integer from public.sos_recipients r
     where r.sos_id = e.id and not private.blocks_between(r.rider_id, e.rider_id))
  from public.sos_events e
  where e.rider_id = (select auth.uid())
    and (e.status = 'active' or e.ended_at > now() - interval '1 hour')
  order by e.created_at desc
  limit 1
$$;

-- The sender reads who answered and how ("Jānis is coming, about 15 min"), never across a block.
create function public.sos_answers(sos uuid)
returns table (rider_id uuid, display_name text, answer text, eta_min smallint, answered_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rider_id, p.display_name, r.answer, r.eta_min, r.answered_at
  from public.sos_recipients r
  join public.sos_events e on e.id = r.sos_id
  join public.profiles p on p.id = r.rider_id
  where r.sos_id = sos_answers.sos
    and e.rider_id = (select auth.uid())
    and r.answer is not null
    and not private.blocks_between(r.rider_id, e.rider_id)
  order by r.answered_at
$$;

-- ---------- a friend it reached ----------
-- What a friend it was sent to reads (rule 5): who, their main bike, what happened, and the exact
-- place only while it is active. Nothing for anyone else, and nothing across a block.
create function public.help_request(sos uuid)
returns table (
  id uuid,
  rider_id uuid,
  display_name text,
  avatar_path text,
  bike_model text,
  category text,
  urgent boolean,
  status text,
  lat double precision,
  lng double precision,
  accuracy_m smallint,
  plus_code text,
  created_at timestamptz,
  ended_at timestamptz,
  my_answer text,
  my_eta_min smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.rider_id, p.display_name, p.avatar_path,
    (select b.model from public.bikes b where b.owner_id = e.rider_id and b.is_main limit 1),
    e.category, e.urgent, e.status,
    case when e.status = 'active' then extensions.st_y(e.location::extensions.geometry) end,
    case when e.status = 'active' then extensions.st_x(e.location::extensions.geometry) end,
    case when e.status = 'active' then e.accuracy_m end,
    case when e.status = 'active' then e.plus_code end,
    e.created_at, e.ended_at, r.answer, r.eta_min
  from public.sos_events e
  join public.sos_recipients r on r.sos_id = e.id and r.rider_id = (select auth.uid())
  join public.profiles p on p.id = e.rider_id
  where e.id = help_request.sos
    and not private.blocks_between(e.rider_id, (select auth.uid()))
$$;

-- "I'm coming" (with an ETA in minutes, if they like) or "Can't now". The sender is told at once.
-- Answers 'done', 'ended' or 'not_found'. Errors: sos.answer (22023).
create function public.answer_help_request(sos uuid, answer text, eta_min integer default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  e public.sos_events%rowtype;
begin
  if answer_help_request.answer is null or answer_help_request.answer not in ('coming', 'cant_help')
     or (answer_help_request.eta_min is not null
         and (answer_help_request.answer <> 'coming' or answer_help_request.eta_min not between 1 and 600)) then
    raise exception 'sos.answer' using errcode = '22023';
  end if;
  select * into e from public.sos_events x where x.id = answer_help_request.sos;
  if not found or private.blocks_between(e.rider_id, me) or not exists (
    select 1 from public.sos_recipients r where r.sos_id = e.id and r.rider_id = me
  ) then
    return 'not_found';
  end if;
  if e.status <> 'active' then
    return 'ended';
  end if;
  update public.sos_recipients r
  set answer = answer_help_request.answer, eta_min = answer_help_request.eta_min, answered_at = now()
  where r.sos_id = e.id and r.rider_id = me;
  perform private.notify_sos(e.rider_id, 'sos_answer', me, e.id);
  perform private.sos_signal(e.rider_id);
  return 'done';
end;
$$;

-- ---------- the end ----------
-- Ends an SOS: its place goes at once (rule 5), and everyone it reached is told how it ended
-- (rule 6): I'm OK ('ok'), or by itself after 24 hours ('expired', D77).
create function private.close_sos(sos uuid, how text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.sos_events%rowtype;
  friend uuid;
begin
  update public.sos_events x
  set status = close_sos.how, ended_at = now(), location = null, accuracy_m = null, plus_code = null
  where x.id = close_sos.sos and x.status = 'active'
  returning * into e;
  if not found then
    return;
  end if;
  for friend in select r.rider_id from public.sos_recipients r where r.sos_id = e.id loop
    perform private.notify_sos(friend, case when close_sos.how = 'ok' then 'sos_ok' else 'sos_expired' end, e.rider_id, e.id);
    perform private.sos_signal(friend);
  end loop;
  perform private.sos_signal(e.rider_id);
end;
$$;

-- I'm OK, by the sender. Answers 'ended' or 'none' (nothing active).
create function public.end_sos()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  event uuid;
begin
  select e.id into event from public.sos_events e
  where e.rider_id = private.current_rider() and e.status = 'active';
  if not found then
    return 'none';
  end if;
  perform private.close_sos(event, 'ok');
  return 'ended';
end;
$$;

-- Every 10 minutes: ends what is 24 hours old (D77), and forgets what ended 30 days ago.
create function private.sos_tick()
returns void
language plpgsql
set search_path = ''
as $$
declare
  event uuid;
begin
  for event in
    select e.id from public.sos_events e
    where e.status = 'active' and e.created_at <= now() - interval '24 hours'
  loop
    perform private.close_sos(event, 'expired');
  end loop;
  delete from public.sos_events e where e.ended_at < now() - interval '30 days';
  delete from cron.job_run_details d
  where d.jobid = (select j.jobid from cron.job j where j.jobname = 'sos-tick')
    and d.end_time < now() - interval '1 day';
end;
$$;

select cron.schedule('sos-tick', '*/10 * * * *', 'select private.sos_tick()');

-- ---------- what the function notify needs ----------
-- How many of a friend's phones an SOS push really reached (rule 1, D77), from notify.
create function public.push_reached(notification uuid, phones integer)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.sos_recipients r set phones_reached = greatest(coalesce(push_reached.phones, 0), 0)
  from public.notifications n
  where n.id = push_reached.notification
    and n.kind in ('sos_urgent', 'sos_help')
    and r.sos_id = n.sos_id
    and r.rider_id = n.rider_id
$$;

-- Replaced (20261218235000_groups.sql): also the SOS an entry is about, so a push opens it.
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
  sos_id uuid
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
    n.sos_id
  from public.notifications n
  join public.push_subscriptions s on s.rider_id = n.rider_id
  left join public.profiles p on p.id = n.actor_id
  where n.id = push_job.notification
    and n.read_at is null
    and private.wants_push(n.rider_id, n.kind)
    and private.notification_stands(n)
$$;

-- Replaced (20261218235000_groups.sql): also the SOS an entry is about.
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
  sos_id uuid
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
    n.sos_id
  from public.notifications n
  left join public.profiles p on p.id = n.actor_id
  where n.rider_id = (select auth.uid())
    and private.notification_stands(n)
  order by n.created_at desc, n.id
  limit 100
$$;

-- ---------- who may call what ----------
revoke all on function private.notify_sos(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.sos_signal(uuid) from public, anon, authenticated;
revoke all on function private.sos_friend_ok(uuid, uuid) from public, anon, authenticated;
revoke all on function private.sos_friends_end() from public, anon, authenticated;
revoke all on function private.close_sos(uuid, text) from public, anon, authenticated;
revoke all on function private.sos_tick() from public, anon, authenticated, service_role;
revoke all on function public.add_sos_friend(uuid) from public, anon;
revoke all on function public.remove_sos_friend(uuid) from public, anon;
revoke all on function public.my_sos_riders() from public, anon;
revoke all on function public.opt_out_of_sos(uuid) from public, anon;
revoke all on function public.undo_sos_opt_out(uuid) from public, anon;
revoke all on function public.request_help(text, boolean, double precision, double precision, integer, text, boolean) from public, anon;
revoke all on function public.my_sos() from public, anon;
revoke all on function public.sos_answers(uuid) from public, anon;
revoke all on function public.help_request(uuid) from public, anon;
revoke all on function public.answer_help_request(uuid, text, integer) from public, anon;
revoke all on function public.end_sos() from public, anon;
revoke all on function public.push_reached(uuid, integer) from public, anon, authenticated;
revoke all on function public.push_job(uuid) from public, anon, authenticated;
revoke all on function public.my_notifications() from public, anon;
grant execute on function public.add_sos_friend(uuid) to authenticated;
grant execute on function public.remove_sos_friend(uuid) to authenticated;
grant execute on function public.my_sos_riders() to authenticated;
grant execute on function public.opt_out_of_sos(uuid) to authenticated;
grant execute on function public.undo_sos_opt_out(uuid) to authenticated;
grant execute on function public.request_help(text, boolean, double precision, double precision, integer, text, boolean) to authenticated;
grant execute on function public.my_sos() to authenticated;
grant execute on function public.sos_answers(uuid) to authenticated;
grant execute on function public.help_request(uuid) to authenticated;
grant execute on function public.answer_help_request(uuid, text, integer) to authenticated;
grant execute on function public.end_sos() to authenticated;
grant execute on function public.push_reached(uuid, integer) to service_role;
grant execute on function public.push_job(uuid) to service_role;
grant execute on function public.my_notifications() to authenticated;
