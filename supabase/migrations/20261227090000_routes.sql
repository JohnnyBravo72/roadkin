-- Route library: database (M12 task 3, RK-051, RK-130; D57). Routes picked by RoadKin, to ride,
-- save and post as a ride-out (the app comes in task 4), and each rider's saved routes. Admins
-- write routes with the code (D80); everyone reads what is published, a visitor too (D32). Every
-- change is in the audit log, which says who made what, so no table keeps a staff id that riders
-- could read. docs/ARCHITECTURE.md §3, Route library.
--
-- Nothing here rewards or shows speed (RK-150): no riding time, no "fast" kind. A route earns
-- nothing; a quest on it earns what the quest does.

-- ---------- routes ----------
create table public.routes (
  id uuid primary key default gen_random_uuid(),
  -- English and Latvian are needed to publish, Russian falls back to English (D25).
  title jsonb not null default '{}' check (private.texts_ok(title, 80)),
  summary jsonb not null default '{}' check (private.texts_ok(summary, 600)),
  -- Kept in this order, each once (routes_guard). A route may have none.
  kinds text[] not null default '{}'
    check (kinds <@ array['coast', 'twisties', 'forest', 'castles', 'abroad']::text[]),
  surface text not null default 'paved' check (surface in ('paved', 'some_gravel', 'gravel')),
  -- RK-130: short, paved, easy to follow.
  learner_friendly boolean not null default false,
  -- Null while a draft has none. Within the Baltics (so swapped coordinates are refused), and as
  -- light as the GPX import makes it (src/features/admin/quests/gpx.ts).
  line extensions.geography(LineString, 4326) check (
    line is null or (
      extensions.st_npoints(line::extensions.geometry) <= 2000
      and extensions.st_coveredby(
        line::extensions.geometry,
        extensions.st_makeenvelope(20, 53.5, 28.5, 60, 4326)
      )
    )
  ),
  -- Worked out from the line (routes_line): its length, and the town it starts in or near, from
  -- the ride-outs' town list (D73), so nobody types it.
  route_km numeric(6, 1),
  start_town text,
  start_near boolean,
  -- The quest that runs on it, if any: its page offers that quest's friend challenge (D57).
  quest_id uuid unique references public.quests (id) on delete set null,
  -- In the public bucket partner-media: routes/<route id>/<milliseconds>.webp|jpg|png.
  cover_path text check (
    cover_path is null or cover_path ~ '^routes/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  ),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  -- When it was first published; taking it down and putting it back keeps it.
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Published (or archived after it): English and Latvian title and a line (D25).
  check (status = 'draft' or (title ? 'en' and title ? 'lv' and line is not null))
);

comment on table public.routes is
  'Route library (RK-051, RK-130, D57): routes picked by RoadKin. Admins write them; everyone reads published ones. In the audit log.';
comment on column public.routes.start_town is
  'The town the route starts in or near (start_near), from the ride-outs'' town list: worked out from the line.';

create index routes_published_idx on public.routes (published_at) where status = 'published';

-- Draft → published ⇄ archived: an archived route may be put back (a road closed for a season);
-- only a draft is deleted, since riders may have saved the others. Publishing the first time keeps
-- when. Kinds are kept in their order, each once.
-- Errors: route.status, route.published (22023).
create function private.routes_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'route.published' using errcode = '22023';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'route.status' using errcode = '22023';
    end if;
  elsif new.status <> old.status and not (
    (old.status = 'draft' and new.status = 'published')
    or (old.status = 'published' and new.status = 'archived')
    or (old.status = 'archived' and new.status = 'published')
  ) then
    raise exception 'route.status' using errcode = '22023';
  end if;
  if new.status = 'published' then
    new.published_at := coalesce(new.published_at, now());
  end if;
  -- One not in the list is left for the check to refuse.
  if new.kinds <@ array['coast', 'twisties', 'forest', 'castles', 'abroad']::text[] then
    new.kinds := array(
      select k.kind
      from unnest(array['coast', 'twisties', 'forest', 'castles', 'abroad']::text[])
        with ordinality k (kind, place)
      where k.kind = any (new.kinds)
      order by k.place
    );
  end if;
  return new;
end;
$$;

-- What the line gives, on every write, so it can't be set by hand. Security definer: the town list
-- and its rule are private (*_ride_out_start_town.sql); it reads only the line it is given.
create function private.routes_line()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_town text;
  found_near boolean;
begin
  if new.line is null then
    new.route_km := null;
    new.start_town := null;
    new.start_near := null;
    return new;
  end if;
  new.route_km := round((extensions.st_length(new.line) / 1000)::numeric, 1);
  select s.town, s.near into found_town, found_near
  from private.start_town_at(
    extensions.st_startpoint(new.line::extensions.geometry)::extensions.geography
  ) s;
  new.start_town := found_town;
  new.start_near := found_near;
  return new;
end;
$$;

create trigger routes_guard
  before insert or update or delete on public.routes
  for each row execute function private.routes_guard();
create trigger routes_line
  before insert or update on public.routes
  for each row execute function private.routes_line();
create trigger routes_updated_at
  before update on public.routes
  for each row execute function private.set_updated_at();
create trigger routes_audit
  after insert or update or delete on public.routes
  for each row execute function private.audit('id');

-- The line's points as [[lng, lat], …], or null without one: a computed column, as route_line on
-- quests (select=…,route_line). It sees only the rows the caller may read.
create function public.route_line(route public.routes)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when route_line.route.line is null then null
    else extensions.st_asgeojson(route_line.route.line::extensions.geometry)::jsonb -> 'coordinates'
  end
$$;

-- ---------- the quest editor makes routes too ----------
-- A draft route from a quest: its title, summary, line, learner flag and the quest itself, and its
-- theme as the kind when the theme is one (coast, castles…). No cover (a file is never shared, as
-- copy_quest). A quest that has a route already answers that route. Runs as the admin who calls it
-- (security invoker), so the tables' own rules decide.
-- Errors: admin.forbidden (42501), quest.not_found (P0002).
create function public.route_from_quest(quest uuid)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  made uuid;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  select r.id into made from public.routes r where r.quest_id = route_from_quest.quest;
  if made is not null then
    return made;
  end if;
  insert into public.routes (title, summary, kinds, learner_friendly, line, quest_id)
  select q.title, q.summary,
    case when t.slug = any (array['coast', 'twisties', 'forest', 'castles', 'abroad']::text[])
      then array[t.slug] else '{}'::text[] end,
    q.beginner_friendly, q.route, q.id
  from public.quests q
  left join public.quest_themes t on t.id = q.theme_id
  where q.id = route_from_quest.quest
  returning id into made;
  if made is null then
    raise exception 'quest.not_found' using errcode = 'P0002';
  end if;
  return made;
end;
$$;

-- A quest's new version, once published, takes over its route (the old one is archived by
-- quests_replace), unless the new version has a route of its own.
create function private.routes_follow_quest()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.routes r set quest_id = new.id
  where r.quest_id = new.replaces
    and not exists (select 1 from public.routes o where o.quest_id = new.id);
  return null;
end;
$$;

create trigger routes_follow_quest
  after update of status on public.quests
  for each row
  when (old.status = 'draft' and new.status = 'published' and new.replaces is not null)
  execute function private.routes_follow_quest();

-- ---------- saved routes (RK-044) ----------
-- The rider's own list: nobody else reads it, staff included. Top › Routes (task 4) counts the
-- saves of the last 30 days, never who saved.
create table public.saved_routes (
  rider_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  route_id uuid not null references public.routes (id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (rider_id, route_id)
);

comment on table public.saved_routes is
  'A rider''s saved routes (RK-044): the owner only. Counted, never shown, for Top › Routes.';

create index saved_routes_route_idx on public.saved_routes (route_id, saved_at);

-- ---------- who reads and writes ----------
alter table public.routes enable row level security;
alter table public.saved_routes enable row level security;

revoke all on table public.routes, public.saved_routes from public, anon, authenticated;
grant select on table public.routes to anon, authenticated;
grant insert, update, delete on table public.routes to authenticated;
grant select, delete on table public.saved_routes to authenticated;
-- When it was saved is the database's own, so a save can't be dated back.
grant insert (rider_id, route_id) on table public.saved_routes to authenticated;

create policy "Everyone reads published routes"
  on public.routes for select to anon, authenticated
  using (status = 'published');
create policy "Admins read every route"
  on public.routes for select to authenticated
  using (private.is_admin());
create policy "Admins write routes"
  on public.routes for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "Riders read their saved routes"
  on public.saved_routes for select to authenticated
  using (rider_id = (select auth.uid()));
create policy "Riders save published routes"
  on public.saved_routes for insert to authenticated
  with check (
    rider_id = (select auth.uid())
    and exists (
      select 1 from public.routes r
      where r.id = saved_routes.route_id and r.status = 'published'
    )
  );
create policy "Riders take routes off their list"
  on public.saved_routes for delete to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- covers ----------
-- In the public bucket partner-media, beside quests' covers: routes/<route id>/…
create policy "Admins add route covers"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'partner-media'
    and private.is_admin()
    and name ~ '^routes/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  );

revoke all on function public.route_line(public.routes) from public;
grant execute on function public.route_line(public.routes) to anon, authenticated;
revoke all on function public.route_from_quest(uuid) from public, anon;
grant execute on function public.route_from_quest(uuid) to authenticated;
revoke all on function private.routes_guard() from public, anon, authenticated;
revoke all on function private.routes_line() from public, anon, authenticated;
revoke all on function private.routes_follow_quest() from public, anon, authenticated;
