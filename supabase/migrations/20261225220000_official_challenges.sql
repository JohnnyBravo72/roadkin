-- Official and monthly challenges, the database (M11 task 3, RK-186, RK-188; D26, D45, D60;
-- docs/ARCHITECTURE.md §4). An admin sets a goal (quests in a theme, quests, checkpoints, or
-- recorded km), its Riga days (at least a week apart), points, optionally a badge and a partner as
-- host (no prizes until R3, D45). Riders join with one tap; what they did between the days counts,
-- also before joining. Each rider sees only their own progress: there is no ranking of any kind.

-- ---------- the catalogue ----------
create table public.official_challenges (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) <= 40 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- English and Latvian required, Russian falls back to English (D25).
  title jsonb not null check (private.texts_ok(title, 60) and title ? 'en' and title ? 'lv'),
  summary jsonb not null check (private.texts_ok(summary, 300) and summary ? 'en' and summary ? 'lv'),
  goal text not null check (goal in ('quests_in_theme', 'quests', 'checkpoints', 'km')),
  -- How many; for 'km', kilometres.
  goal_value integer not null check (goal_value between 1 and 100000),
  theme_id uuid references public.quest_themes (id) on delete restrict,
  -- The host, named on the challenge; prizes come in R3 (D45).
  partner_id uuid references public.partners (id) on delete restrict,
  -- A badge for finishing (its rule 'challenge'); it pays no points of its own.
  badge_id uuid references public.badges (id) on delete restrict,
  points integer not null default 0 check (points = 0 or points between 25 and 500),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on + 7),
  check ((goal = 'quests_in_theme') = (theme_id is not null))
);

comment on table public.official_challenges is
  'Official and monthly challenges (RK-186): admins write them, everyone reads published ones. In the audit log.';

create index official_challenges_theme_idx on public.official_challenges (theme_id) where theme_id is not null;
create index official_challenges_partner_idx on public.official_challenges (partner_id) where partner_id is not null;
create index official_challenges_badge_idx on public.official_challenges (badge_id) where badge_id is not null;

create table public.official_challenge_riders (
  challenge_id uuid not null references public.official_challenges (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (challenge_id, rider_id)
);

comment on table public.official_challenge_riders is
  'Who joined an official challenge and when they reached its goal. Written only by the functions; each rider reads their own.';

create index official_challenge_riders_rider_idx on public.official_challenge_riders (rider_id);

-- Once published, the goal, its days, the points and the badge stay; only a draft is deleted.
create function private.official_challenges_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'challenge.locked' using errcode = '22023';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (
    new.goal is distinct from old.goal or new.goal_value is distinct from old.goal_value
    or new.theme_id is distinct from old.theme_id or new.points is distinct from old.points
    or new.badge_id is distinct from old.badge_id or new.starts_on is distinct from old.starts_on
    or new.ends_on is distinct from old.ends_on or new.slug is distinct from old.slug
    or new.status = 'draft'
  ) then
    raise exception 'challenge.locked' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger official_challenges_guard
  before update or delete on public.official_challenges
  for each row execute function private.official_challenges_guard();
create trigger official_challenges_updated_at
  before update on public.official_challenges
  for each row execute function private.set_updated_at();
create trigger official_challenges_audit
  after insert or update or delete on public.official_challenges
  for each row execute function private.audit('id');

alter table public.official_challenges enable row level security;
alter table public.official_challenge_riders enable row level security;
revoke all on table public.official_challenges, public.official_challenge_riders from public, anon, authenticated;
grant select on table public.official_challenges to anon, authenticated;
grant insert, update, delete on table public.official_challenges to authenticated;
grant select on table public.official_challenge_riders to authenticated;

create policy "Everyone reads published official challenges"
  on public.official_challenges for select to anon, authenticated
  using (status = 'published');
create policy "Admins read every official challenge"
  on public.official_challenges for select to authenticated
  using (private.is_admin());
create policy "Admins write official challenges"
  on public.official_challenges for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());
create policy "Riders read their own official challenges"
  on public.official_challenge_riders for select to authenticated
  using (rider_id = (select auth.uid()));

-- A badge may be for finishing an official challenge (that challenge names it).
alter table public.badges drop constraint badges_rule_check;
alter table public.badges add constraint badges_rule_check check (rule in (
  'quests', 'quest', 'theme', 'checkins', 'km', 'bikes', 'service_items',
  'friends', 'ride_outs_joined', 'ride_outs_led', 'groups', 'challenge'
));

-- As before (20261225180000_badges.sql), and a 'challenge' badge counts the official challenges
-- that name it which the rider finished (on the badge's days, for a limited edition).
create or replace function private.badge_count(rider uuid, badge public.badges)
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
    when 'challenge' then (
      select count(*) from public.official_challenge_riders j
      join public.official_challenges oc on oc.id = j.challenge_id, span
      where j.rider_id = badge_count.rider and oc.badge_id = (badge_count.badge).id
        and j.completed_at >= span.from_at and j.completed_at < span.to_at)
    else 0
  end)::integer
$$;


-- ---------- progress ----------
-- How much of the goal the rider did between the challenge's days (Riga), before joining too.
create function private.official_progress(rider uuid, challenge public.official_challenges)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with span as (
    select
      (official_progress.challenge).starts_on::timestamp at time zone 'Europe/Riga' as from_at,
      ((official_progress.challenge).ends_on + 1)::timestamp at time zone 'Europe/Riga' as to_at
  )
  select (case (official_progress.challenge).goal
    when 'quests' then (
      select count(*) from public.quest_runs r, span
      where r.rider_id = official_progress.rider and r.status = 'completed'
        and r.completed_at >= span.from_at and r.completed_at < span.to_at)
    when 'quests_in_theme' then (
      select count(*) from public.quest_runs r
      join public.quests q on q.id = r.quest_id, span
      where r.rider_id = official_progress.rider and r.status = 'completed'
        and q.theme_id = (official_progress.challenge).theme_id
        and r.completed_at >= span.from_at and r.completed_at < span.to_at)
    when 'checkpoints' then (
      select count(*) from public.checkins c
      join public.quest_runs r on r.id = c.run_id, span
      where c.rider_id = official_progress.rider
        and (c.status = 'done' or (c.status = 'flagged' and r.review = 'approved'))
        and c.created_at >= span.from_at and c.created_at < span.to_at)
    -- Recorded rides come with M8 task 2, which counts their km here.
    when 'km' then 0
    else 0
  end)::integer
$$;

-- Marks each open challenge the rider joined whose goal they reached, with its points and its
-- badge. Only on the challenge's days.
create function private.official_challenges_check(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Riga')::date;
  c public.official_challenges;
begin
  for c in
    select oc.* from public.official_challenges oc
    join public.official_challenge_riders j
      on j.challenge_id = oc.id and j.rider_id = official_challenges_check.rider
    where oc.status = 'published' and j.completed_at is null
      and today between oc.starts_on and oc.ends_on
  loop
    if private.official_progress(official_challenges_check.rider, c) >= c.goal_value then
      update public.official_challenge_riders j set completed_at = now()
      where j.challenge_id = c.id and j.rider_id = official_challenges_check.rider
        and j.completed_at is null;
      if found then
        perform private.award_points(official_challenges_check.rider, c.points, 'official_challenge', c.id);
        perform private.award_badges(official_challenges_check.rider);
      end if;
    end if;
  end loop;
end;
$$;

-- For triggers: a challenge never stops what the rider did.
create function private.official_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.official_challenges_check(new.rider_id);
  return null;
exception
  when others then
    raise warning 'private.official_after_change: not checked (%)', sqlstate;
    return null;
end;
$$;

create trigger quest_runs_official
  after update of status on public.quest_runs
  for each row when (new.status = 'completed' and old.status <> 'completed')
  execute function private.official_after_change();
create trigger checkins_official
  after update of status on public.checkins
  for each row when (new.status = 'done' and old.status <> 'done')
  execute function private.official_after_change();

-- ---------- joining and reading ----------
-- The signed-in rider joins a published challenge on its days: 'joined', 'already', or 'none'.
-- What they already did between its days counts at once.
create function public.join_official_challenge(challenge uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not exists (
    select 1 from public.official_challenges c
    where c.id = join_official_challenge.challenge and c.status = 'published'
      and (now() at time zone 'Europe/Riga')::date between c.starts_on and c.ends_on
  ) then
    return 'none';
  end if;
  insert into public.official_challenge_riders (challenge_id, rider_id)
  values (join_official_challenge.challenge, me)
  on conflict do nothing;
  if not found then
    return 'already';
  end if;
  perform private.official_challenges_check(me);
  return 'joined';
end;
$$;

-- Published challenges on now, starting within a month, or ended in the last 30 days, with the
-- signed-in rider's own progress: whether they joined, how far (capped at the goal), when done.
create function public.my_official_challenges()
returns table (
  id uuid,
  slug text,
  title jsonb,
  summary jsonb,
  goal text,
  goal_value integer,
  theme_name jsonb,
  host_name text,
  badge_name jsonb,
  badge_icon text,
  badge_tone text,
  points integer,
  starts_on date,
  ends_on date,
  joined boolean,
  progress integer,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.slug, c.title, c.summary, c.goal, c.goal_value,
    t.name,
    case when p.status = 'published' then p.name end,
    case when b.status in ('published', 'retired') then b.name end,
    b.icon, b.tone, c.points, c.starts_on, c.ends_on,
    j.rider_id is not null,
    case when j.completed_at is not null then c.goal_value
      else least(private.official_progress((select auth.uid()), c), c.goal_value) end,
    j.completed_at
  from public.official_challenges c
  left join public.quest_themes t on t.id = c.theme_id
  left join public.partners p on p.id = c.partner_id
  left join public.badges b on b.id = c.badge_id
  left join public.official_challenge_riders j on j.challenge_id = c.id and j.rider_id = (select auth.uid())
  where (select auth.uid()) is not null
    and c.status = 'published'
    and c.ends_on >= (now() at time zone 'Europe/Riga')::date - 30
    and c.starts_on <= (now() at time zone 'Europe/Riga')::date + 31
  order by c.starts_on > (now() at time zone 'Europe/Riga')::date,
    c.ends_on < (now() at time zone 'Europe/Riga')::date, c.ends_on, c.id
$$;

-- ---------- who may call what ----------
revoke all on function private.official_challenges_guard() from public, anon, authenticated;
revoke all on function private.official_progress(uuid, public.official_challenges) from public, anon, authenticated, service_role;
revoke all on function private.official_challenges_check(uuid) from public, anon, authenticated, service_role;
revoke all on function private.official_after_change() from public, anon, authenticated;
revoke all on function public.join_official_challenge(uuid) from public, anon;
revoke all on function public.my_official_challenges() from public, anon;
grant execute on function public.join_official_challenge(uuid) to authenticated;
grant execute on function public.my_official_challenges() to authenticated;
