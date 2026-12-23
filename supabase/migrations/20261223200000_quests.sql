-- Quests: database (M9 task 2, RK-175, RK-178, RK-179; D25, D34). Themes, quests (thematic or a
-- partner's) and their checkpoints. Admins write them with the code (D80); everyone reads what is
-- published, a visitor too. Every change is in the audit log, which says who made what, so no
-- table keeps a staff id that riders could read. Runs and check-ins come in M10.
-- docs/ARCHITECTURE.md §3, Quests.
--
-- Once a quest is published, its texts, photo rules and cover may still change; its route, points,
-- order rule and checkpoints' places don't: "Copy as new version" (M9 task 3) archives it instead.
-- Only drafts are deleted.

-- ---------- themes ----------
create table public.quest_themes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) <= 40 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- English and Latvian required, Russian falls back to English (D25).
  name jsonb not null check (private.texts_ok(name, 60) and name ? 'en' and name ? 'lv'),
  icon text not null check (icon ~ '^[a-z0-9-]{1,40}$'),
  position smallint not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.quest_themes is
  'Quest themes (RK-178): coast, castles… Admins write them; everyone reads published ones. In the audit log.';

-- ---------- quests ----------
create table public.quests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('thematic', 'partner')),
  theme_id uuid references public.quest_themes (id) on delete restrict,
  partner_id uuid references public.partners (id) on delete restrict,
  title jsonb not null default '{}' check (private.texts_ok(title, 80)),
  summary jsonb not null default '{}' check (private.texts_ok(summary, 600)),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  beginner_friendly boolean not null default false,
  -- Null while a draft has none.
  route extensions.geography(LineString, 4326),
  -- Worked out from the route (quests_route_km).
  route_km numeric(6, 1),
  -- Checkpoints in any order unless set.
  in_order boolean not null default false,
  points integer not null default 100 check (points between 50 and 500),
  -- In the public bucket partner-media: quests/<quest id>/<milliseconds>.webp|jpg|png.
  cover_path text check (
    cover_path is null or cover_path ~ '^quests/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  ),
  available_from date,
  available_until date,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'partner' or partner_id is not null),
  check (kind <> 'thematic' or theme_id is not null),
  check (available_from is null or available_until is null or available_from <= available_until),
  -- Published (or archived after it): English and Latvian title and a route (D25).
  check (status = 'draft' or (title ? 'en' and title ? 'lv' and route is not null))
);

comment on table public.quests is
  'Quests (RK-175, RK-179): thematic or a partner''s, a route and checkpoints. Admins write them; everyone reads published ones. In the audit log.';

create index quests_published_idx on public.quests (theme_id) where status = 'published';
create index quests_partner_idx on public.quests (partner_id);

-- ---------- checkpoints ----------
create table public.quest_checkpoints (
  id uuid primary key default gen_random_uuid(),
  quest_id uuid not null references public.quests (id) on delete cascade,
  position smallint not null check (position between 1 and 30),
  name jsonb not null check (private.texts_ok(name, 80)),
  hint jsonb check (hint is null or private.texts_ok(hint, 300)),
  -- What the photo must show, e.g. "your bike with the lighthouse" (RK-176).
  photo_rule jsonb not null check (private.texts_ok(photo_rule, 200)),
  location extensions.geography(Point, 4326) not null check (
    extensions.st_y(location::extensions.geometry) between 53.5 and 60
    and extensions.st_x(location::extensions.geometry) between 20 and 28.5
  ),
  -- Never more than the 200 m rule (CLAUDE.md).
  radius_m smallint not null default 200 check (radius_m between 50 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deferred, so checkpoints can swap places in one transaction.
  constraint quest_checkpoints_position_key unique (quest_id, position) deferrable initially deferred
);

comment on table public.quest_checkpoints is
  'A quest''s checkpoints (RK-175): a place within 50–200 m, a name, a hint and a photo rule. Read with a published quest. In the audit log.';

create index quest_checkpoints_location_idx on public.quest_checkpoints using gist (location);

-- ---------- what a published quest keeps ----------
-- The route's length, from the route.
create function private.quests_route_km()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.route_km := case
    when new.route is null then null
    else round((extensions.st_length(new.route) / 1000)::numeric, 1)
  end;
  return new;
end;
$$;

create trigger quests_route_km
  before insert or update of route on public.quests
  for each row execute function private.quests_route_km();

-- Draft → published → archived, never back; published needs a checkpoint, and each checkpoint its
-- name and photo rule in English and Latvian; after that, route, points and order rule stay.
-- Errors: quest.status, quest.no_checkpoints, quest.checkpoint_texts, quest.published (22023).
create function private.quests_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'quest.published' using errcode = '22023';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'quest.status' using errcode = '22023';
    end if;
    return new;
  end if;
  if new.status <> old.status and not (
    (old.status = 'draft' and new.status = 'published')
    or (old.status = 'published' and new.status = 'archived')
  ) then
    raise exception 'quest.status' using errcode = '22023';
  end if;
  if old.status = 'draft' and new.status = 'published' then
    if not exists (select 1 from public.quest_checkpoints c where c.quest_id = new.id) then
      raise exception 'quest.no_checkpoints' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.quest_checkpoints c
      where c.quest_id = new.id
        and not (c.name ? 'en' and c.name ? 'lv' and c.photo_rule ? 'en' and c.photo_rule ? 'lv')
    ) then
      raise exception 'quest.checkpoint_texts' using errcode = '22023';
    end if;
    new.published_at := now();
  end if;
  if old.status <> 'draft' and (
    new.route is distinct from old.route
    or new.points <> old.points
    or new.in_order <> old.in_order
    or new.kind <> old.kind
    or new.theme_id is distinct from old.theme_id
    or new.partner_id is distinct from old.partner_id
  ) then
    raise exception 'quest.published' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger quests_guard
  before insert or update or delete on public.quests
  for each row execute function private.quests_guard();

-- A published quest's checkpoints keep their places, radius and order; their texts and photo rules
-- may change. None added or taken away. Errors: quest.published (22023).
create function private.quest_checkpoints_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  quest_status text := (
    select q.status from public.quests q
    where q.id = coalesce(new.quest_id, old.quest_id)
  );
begin
  if coalesce(quest_status, 'draft') = 'draft' then
    return coalesce(new, old);
  end if;
  if tg_op <> 'UPDATE'
     or new.quest_id <> old.quest_id
     or new.position <> old.position
     or not extensions.st_equals(new.location::extensions.geometry, old.location::extensions.geometry)
     or new.radius_m <> old.radius_m then
    raise exception 'quest.published' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger quest_checkpoints_guard
  before insert or update or delete on public.quest_checkpoints
  for each row execute function private.quest_checkpoints_guard();

create trigger quest_themes_updated_at
  before update on public.quest_themes
  for each row execute function private.set_updated_at();
create trigger quests_updated_at
  before update on public.quests
  for each row execute function private.set_updated_at();
create trigger quest_checkpoints_updated_at
  before update on public.quest_checkpoints
  for each row execute function private.set_updated_at();

create trigger quest_themes_audit
  after insert or update or delete on public.quest_themes
  for each row execute function private.audit('id');
create trigger quests_audit
  after insert or update or delete on public.quests
  for each row execute function private.audit('id');
create trigger quest_checkpoints_audit
  after insert or update or delete on public.quest_checkpoints
  for each row execute function private.audit('id');

-- ---------- who reads and writes ----------
alter table public.quest_themes enable row level security;
alter table public.quests enable row level security;
alter table public.quest_checkpoints enable row level security;

revoke all on table public.quest_themes, public.quests, public.quest_checkpoints
  from public, anon, authenticated;
grant select on table public.quest_themes, public.quests, public.quest_checkpoints
  to anon, authenticated;
grant insert, update, delete on table public.quest_themes, public.quests, public.quest_checkpoints
  to authenticated;

create policy "Everyone reads published themes"
  on public.quest_themes for select to anon, authenticated
  using (status = 'published');
create policy "Admins read every theme"
  on public.quest_themes for select to authenticated
  using (private.is_admin());
create policy "Admins write themes"
  on public.quest_themes for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "Everyone reads published quests"
  on public.quests for select to anon, authenticated
  using (status = 'published');
create policy "Admins read every quest"
  on public.quests for select to authenticated
  using (private.is_admin());
create policy "Admins write quests"
  on public.quests for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "Everyone reads the checkpoints of published quests"
  on public.quest_checkpoints for select to anon, authenticated
  using (exists (
    select 1 from public.quests q
    where q.id = quest_checkpoints.quest_id and q.status = 'published'
  ));
create policy "Admins read every checkpoint"
  on public.quest_checkpoints for select to authenticated
  using (private.is_admin());
create policy "Admins write checkpoints"
  on public.quest_checkpoints for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- ---------- covers ----------
-- In the public bucket partner-media, beside partners' logos: quests/<quest id>/…
create policy "Admins add quest covers"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'partner-media'
    and private.is_admin()
    and name ~ '^quests/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  );

revoke all on function private.quests_route_km() from public, anon, authenticated;
revoke all on function private.quests_guard() from public, anon, authenticated;
revoke all on function private.quest_checkpoints_guard() from public, anon, authenticated;
