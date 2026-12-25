-- Badges and limited editions, the database (M11 task 1, RK-182, RK-188, RK-230; D26, D60;
-- docs/ARCHITECTURE.md §4). Admins keep the catalogue; the database awards a badge once, when the
-- rider has done what it counts, with its points through the ledger (private.award_points).
--
-- What a badge may count is a closed list (`rule`). It has nothing for speed, km in one day,
-- riding at night, daily streaks or answering an SOS (RK-150, D60), so no badge can reward them.
-- A limited edition counts only what is done between its two Riga days, at least a week apart,
-- and is never awarded after its last day.

-- ---------- the catalogue ----------
create table public.badges (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) <= 40 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category text not null check (category in ('distance', 'quests', 'themes', 'community', 'garage', 'season')),
  -- English and Latvian required, Russian falls back to English (D25).
  name jsonb not null check (private.texts_ok(name, 40) and name ? 'en' and name ? 'lv'),
  -- How to earn it: shown before and after.
  how jsonb not null check (private.texts_ok(how, 200) and how ? 'en' and how ? 'lv'),
  icon text not null check (icon ~ '^[a-z0-9-]{1,40}$'),
  -- The medal's colour, one of the design tokens (never the SOS red).
  tone text not null default 'sun' check (tone in ('accent', 'visor', 'sun', 'moss')),
  rule text not null check (rule in (
    'quests', 'quest', 'theme', 'checkins', 'km', 'bikes', 'service_items',
    'friends', 'ride_outs_joined', 'ride_outs_led', 'groups'
  )),
  -- How many of what the rule counts; for 'km', kilometres.
  threshold integer not null default 1 check (threshold between 1 and 100000),
  quest_id uuid references public.quests (id) on delete restrict,
  theme_id uuid references public.quest_themes (id) on delete restrict,
  -- D26: some badges 25–250 points, most none.
  points integer not null default 0 check (points = 0 or points between 25 and 250),
  -- A limited edition (RK-230): both days or neither, Riga days, both included.
  starts_on date,
  ends_on date,
  position smallint not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((starts_on is null) = (ends_on is null)),
  check (ends_on is null or ends_on >= starts_on + 7),
  check ((rule = 'quest') = (quest_id is not null)),
  check ((rule = 'theme') = (theme_id is not null)),
  check (rule <> 'quest' or threshold = 1),
  -- Points only for what the database checked (quests, check-ins, recorded km): bikes, service
  -- reminders, friends, ride-outs and groups are too easy to add for points.
  check (points = 0 or rule in ('quests', 'quest', 'theme', 'checkins', 'km'))
);

comment on table public.badges is
  'Badges (RK-182, RK-230): admins write them, everyone reads published ones; awarded only by private.award_badges. In the audit log.';
comment on column public.badges.rule is
  'What counts: completed quests (all, one, or in a theme), check-ins, recorded km (from M8 task 2), bikes, service reminders, friends, ride-outs joined or led that took place, groups. Never speed, km in a day, night riding, streaks or SOS answers.';

create index badges_quest_idx on public.badges (quest_id) where quest_id is not null;
create index badges_theme_idx on public.badges (theme_id) where theme_id is not null;

-- ---------- what riders earned ----------
create table public.rider_badges (
  rider_id uuid not null references public.profiles (id) on delete cascade,
  badge_id uuid not null references public.badges (id) on delete restrict,
  earned_at timestamptz not null default now(),
  -- When the rider saw the "New badge" moment.
  seen_at timestamptz,
  primary key (rider_id, badge_id)
);

comment on table public.rider_badges is
  'Badges riders earned, once each. Written only by private.award_badges; the rider reads their own.';

create index rider_badges_badge_idx on public.rider_badges (badge_id);

-- ---------- rules ----------
-- Once a badge is published, what earns it and what it pays stay as they were: riders may already
-- have it. Texts, the icon, the colour, the order and retiring it may change. Only a draft is deleted.
create function private.badges_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'badge.locked' using errcode = '22023';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (
    new.rule is distinct from old.rule or new.threshold is distinct from old.threshold
    or new.quest_id is distinct from old.quest_id or new.theme_id is distinct from old.theme_id
    or new.points is distinct from old.points or new.starts_on is distinct from old.starts_on
    or new.ends_on is distinct from old.ends_on or new.slug is distinct from old.slug
    or new.status = 'draft'
  ) then
    raise exception 'badge.locked' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger badges_guard
  before update or delete on public.badges
  for each row execute function private.badges_guard();
create trigger badges_updated_at
  before update on public.badges
  for each row execute function private.set_updated_at();
create trigger badges_audit
  after insert or update or delete on public.badges
  for each row execute function private.audit('id');

alter table public.badges enable row level security;
alter table public.rider_badges enable row level security;

revoke all on table public.badges, public.rider_badges from public, anon, authenticated;
grant select on table public.badges to anon, authenticated;
grant insert, update, delete on table public.badges to authenticated;
grant select on table public.rider_badges to authenticated;

create policy "Everyone reads published badges"
  on public.badges for select to anon, authenticated
  using (status = 'published');
create policy "Admins read every badge"
  on public.badges for select to authenticated
  using (private.is_admin());
create policy "Admins write badges"
  on public.badges for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "Riders read their own badges"
  on public.rider_badges for select to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- counting ----------
-- How much of what the badge counts the rider has done: for a limited edition, only between its
-- days. Ride-outs count once they have set off, and only when not cancelled.
create function private.badge_count(rider uuid, badge public.badges)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with span as (
    select
      coalesce((badge_count.badge).starts_on::timestamp at time zone 'Europe/Riga', '-infinity'::timestamptz) as from_at,
      coalesce(((badge_count.badge).ends_on + 1)::timestamp at time zone 'Europe/Riga', 'infinity'::timestamptz) as to_at
  )
  select (case (badge_count.badge).rule
    when 'quests' then (
      select count(*) from public.quest_runs r, span
      where r.rider_id = badge_count.rider and r.status = 'completed'
        and r.completed_at >= span.from_at and r.completed_at < span.to_at)
    when 'quest' then (
      select count(*) from public.quest_runs r, span
      where r.rider_id = badge_count.rider and r.status = 'completed'
        and r.quest_id = (badge_count.badge).quest_id
        and r.completed_at >= span.from_at and r.completed_at < span.to_at)
    when 'theme' then (
      select count(*) from public.quest_runs r
      join public.quests q on q.id = r.quest_id, span
      where r.rider_id = badge_count.rider and r.status = 'completed'
        and q.theme_id = (badge_count.badge).theme_id
        and r.completed_at >= span.from_at and r.completed_at < span.to_at)
    when 'checkins' then (
      select count(*) from public.checkins c
      join public.quest_runs r on r.id = c.run_id, span
      where c.rider_id = badge_count.rider
        and (c.status = 'done' or (c.status = 'flagged' and r.review = 'approved'))
        and c.created_at >= span.from_at and c.created_at < span.to_at)
    -- Recorded rides come with M8 task 2, which counts their km here.
    when 'km' then 0
    when 'bikes' then (
      select count(*) from public.bikes b, span
      where b.owner_id = badge_count.rider
        and b.created_at >= span.from_at and b.created_at < span.to_at)
    when 'service_items' then (
      select count(*) from public.bike_service_items s
      join public.bikes b on b.id = s.bike_id, span
      where b.owner_id = badge_count.rider
        and s.created_at >= span.from_at and s.created_at < span.to_at)
    when 'friends' then (
      select count(*) from public.kin_links k, span
      where k.status = 'accepted'
        and badge_count.rider in (k.requester_id, k.addressee_id)
        and k.accepted_at >= span.from_at and k.accepted_at < span.to_at)
    when 'ride_outs_joined' then (
      select count(*) from public.ride_members m
      join public.ride_outs o on o.id = m.ride_out_id, span
      where m.user_id = badge_count.rider and m.status = 'joined'
        and o.leader_id <> badge_count.rider and o.status = 'open' and o.departs_at <= now()
        and o.departs_at >= span.from_at and o.departs_at < span.to_at)
    when 'ride_outs_led' then (
      select count(*) from public.ride_outs o, span
      where o.leader_id = badge_count.rider and o.status = 'open' and o.departs_at <= now()
        and o.departs_at >= span.from_at and o.departs_at < span.to_at
        and exists (
          select 1 from public.ride_members m
          where m.ride_out_id = o.id and m.status = 'joined' and m.user_id <> o.leader_id
        ))
    when 'groups' then (
      select count(*) from public.group_members g, span
      where g.rider_id = badge_count.rider and g.status = 'member'
        and g.joined_at >= span.from_at and g.joined_at < span.to_at)
    else 0
  end)::integer
$$;

-- Awards every published badge the rider has now earned and doesn't have yet, with its points.
-- A limited edition only on its days. Answers how many were new.
create function private.award_badges(rider uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Riga')::date;
  b public.badges;
  added integer := 0;
begin
  if award_badges.rider is null
     or not exists (select 1 from public.profiles p where p.id = award_badges.rider) then
    return 0;
  end if;
  for b in
    select * from public.badges x
    where x.status = 'published'
      and (x.starts_on is null or today between x.starts_on and x.ends_on)
      and not exists (
        select 1 from public.rider_badges rb
        where rb.rider_id = award_badges.rider and rb.badge_id = x.id
      )
    order by x.position, x.created_at
  loop
    if private.badge_count(award_badges.rider, b) >= b.threshold then
      insert into public.rider_badges (rider_id, badge_id)
      values (award_badges.rider, b.id)
      on conflict do nothing;
      if found then
        added := added + 1;
        perform private.award_points(award_badges.rider, b.points, 'badge', b.id);
      end if;
    end if;
  end loop;
  return added;
end;
$$;

-- For triggers: a badge never stops what the rider did.
create function private.award_badges_quietly(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.award_badges(award_badges_quietly.rider);
exception
  when others then
    raise warning 'private.award_badges: not awarded (%)', sqlstate;
end;
$$;

-- ---------- when ----------
create function private.badges_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  case tg_table_name
    when 'quest_runs' then
      perform private.award_badges_quietly(new.rider_id);
    when 'checkins' then
      perform private.award_badges_quietly(new.rider_id);
    when 'bikes' then
      perform private.award_badges_quietly(new.owner_id);
    when 'bike_service_items' then
      perform private.award_badges_quietly((select b.owner_id from public.bikes b where b.id = new.bike_id));
    when 'kin_links' then
      perform private.award_badges_quietly(new.requester_id);
      perform private.award_badges_quietly(new.addressee_id);
    when 'group_members' then
      perform private.award_badges_quietly(new.rider_id);
    else
      null;
  end case;
  return null;
end;
$$;

create trigger quest_runs_badges
  after update of status on public.quest_runs
  for each row when (new.status = 'completed' and old.status <> 'completed')
  execute function private.badges_after_change();
create trigger checkins_badges
  after update of status on public.checkins
  for each row when (new.status = 'done' and old.status <> 'done')
  execute function private.badges_after_change();
create trigger bikes_badges
  after insert on public.bikes
  for each row execute function private.badges_after_change();
create trigger bike_service_items_badges
  after insert on public.bike_service_items
  for each row execute function private.badges_after_change();
create trigger kin_links_badges
  after insert or update of status on public.kin_links
  for each row when (new.status = 'accepted')
  execute function private.badges_after_change();
create trigger group_members_badges
  after insert or update of status on public.group_members
  for each row when (new.status = 'member')
  execute function private.badges_after_change();

-- A badge published now goes to every rider who has already earned it (a limited edition only on
-- its days).
create function private.badges_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.award_badges_quietly(p.id) from public.profiles p;
  return null;
end;
$$;

create trigger badges_published
  after insert or update of status on public.badges
  for each row when (new.status = 'published')
  execute function private.badges_published();

-- Ride-outs count once they set off: every hour, the riders of those that set off in the last two.
create function private.badges_ride_outs_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.award_badges_quietly(x.rider)
  from (
    select o.leader_id as rider from public.ride_outs o
    where o.status = 'open' and o.departs_at > now() - interval '2 hours' and o.departs_at <= now()
    union
    select m.user_id from public.ride_members m
    join public.ride_outs o on o.id = m.ride_out_id
    where m.status = 'joined' and o.status = 'open'
      and o.departs_at > now() - interval '2 hours' and o.departs_at <= now()
  ) x;
end;
$$;

select cron.schedule('badges-ride-outs', '5 * * * *', 'select private.badges_ride_outs_tick()');

-- ---------- reading ----------
-- The signed-in rider's badges: every published one, and a retired one they earned, each with how
-- far they are (capped at the threshold) and when they earned it.
create function public.my_badges()
returns table (
  id uuid,
  slug text,
  category text,
  name jsonb,
  how jsonb,
  icon text,
  tone text,
  rule text,
  threshold integer,
  points integer,
  starts_on date,
  ends_on date,
  progress integer,
  earned_at timestamptz,
  seen_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.slug, b.category, b.name, b.how, b.icon, b.tone, b.rule, b.threshold, b.points,
    b.starts_on, b.ends_on,
    case when rb.badge_id is not null then b.threshold
      else least(private.badge_count((select auth.uid()), b), b.threshold) end,
    rb.earned_at, rb.seen_at
  from public.badges b
  left join public.rider_badges rb on rb.badge_id = b.id and rb.rider_id = (select auth.uid())
  where (select auth.uid()) is not null
    and (b.status = 'published' or (b.status = 'retired' and rb.badge_id is not null))
  order by b.position, b.created_at
$$;

-- The "New badge" moment was shown: answers how many it covered.
create function public.mark_badges_seen()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  marked integer;
begin
  update public.rider_badges rb set seen_at = now()
  where rb.rider_id = (select auth.uid()) and rb.seen_at is null;
  get diagnostics marked = row_count;
  return marked;
end;
$$;

-- As before (20261225140000_points.sql), and a badge's name.
drop function public.my_points_history(bigint, integer);
create function public.my_points_history(before bigint default null, page integer default 30)
returns table (id bigint, amount integer, kind text, note text, created_at timestamptz, quest_title jsonb, badge_name jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.amount, l.kind, l.note, l.created_at, q.title, b.name
  from public.points_ledger l
  left join public.quest_runs r on l.kind = 'quest' and r.id = l.source_id
  left join public.quests q on q.id = r.quest_id
  left join public.badges b on l.kind = 'badge' and b.id = l.source_id
  where l.rider_id = (select auth.uid())
    and (my_points_history.before is null or l.id < my_points_history.before)
  order by l.id desc
  limit least(greatest(coalesce(my_points_history.page, 30), 1), 100)
$$;

-- ---------- who may call what ----------
revoke all on function private.badges_guard() from public, anon, authenticated;
revoke all on function private.badge_count(uuid, public.badges) from public, anon, authenticated, service_role;
revoke all on function private.award_badges(uuid) from public, anon, authenticated, service_role;
revoke all on function private.award_badges_quietly(uuid) from public, anon, authenticated, service_role;
revoke all on function private.badges_after_change() from public, anon, authenticated;
revoke all on function private.badges_published() from public, anon, authenticated;
revoke all on function private.badges_ride_outs_tick() from public, anon, authenticated, service_role;
revoke all on function public.my_badges() from public, anon;
revoke all on function public.mark_badges_seen() from public, anon;
revoke all on function public.my_points_history(bigint, integer) from public, anon;
grant execute on function public.my_badges() to authenticated;
grant execute on function public.mark_badges_seen() to authenticated;
grant execute on function public.my_points_history(bigint, integer) to authenticated;
