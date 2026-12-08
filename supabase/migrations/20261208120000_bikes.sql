-- M4.1: bikes in the database (RK-165…RK-167, RK-209, RK-220, RK-221; D15, D16, D38, D41).
-- docs/ARCHITECTURE.md §4 (Garage) and §5, PROJECT_PLAN.md M4 task 1.
--
-- A rider keeps up to 10 bikes, each with up to 6 photos, service items (chain, oil, brakes…)
-- and odometer readings. Exactly one bike of a rider who has bikes is the **main bike** (D41):
-- the first one becomes Main, set_main_bike() moves it, and deleting it makes the latest added
-- bike Main. Nothing else changes it: not a ride, not "Which bike today?".
--
-- Who sees a rider's bikes (Privacy › My bikes, D38): only the rider (the default), their
-- friends, or everyone who may see their profile; never across a block. A ride-out shows the
-- bike for that ride (until M5, the main bike) to whoever can see the ride, whatever the setting.
--
-- Expand step for profiles.bike_model (D15): each profile's motorcycle text becomes its first
-- bike, and so its main bike. Until M4 task 4 drops the column, the app on main still edits the
-- text in Edit profile, so a change to it carries over to that bike while it is still the one
-- made from the text (no manufacturer, no type). Read functions show a bike label instead of
-- the text from now on.

-- ---------- Privacy › My bikes ----------
alter table public.profiles add column bikes_visibility text not null default 'nobody'
  check (bikes_visibility in ('nobody', 'kin', 'everyone'));

comment on column public.profiles.bikes_visibility is
  'Privacy › My bikes (RK-209, D38): nobody (only the rider), kin (friends) or everyone who may '
  'see the profile. Private: the owner reads it through my_profile() and updates it directly.';

grant update (bikes_visibility) on table public.profiles to authenticated;

-- ---------- bikes ----------
create table public.bikes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  manufacturer text check (
    manufacturer is null or (char_length(manufacturer) between 1 and 40 and manufacturer = btrim(manufacturer))
  ),
  -- Up to 80, like the motorcycle text it replaces, so nothing is cut when that text moves here.
  model text not null check (char_length(model) between 1 and 80 and model = btrim(model)),
  -- D16 as changed by D41: chopper/cruiser, sport/street, dirt/enduro (off-road too), adventure,
  -- naked, touring, scooter, classic/café racer, other.
  type text check (
    type is null
    or type in ('cruiser', 'sport', 'enduro', 'adventure', 'naked', 'touring', 'scooter', 'classic', 'other')
  ),
  cc smallint check (cc is null or cc between 49 and 3000),
  -- Set only by the triggers below and set_main_bike().
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.bikes is
  'A rider''s bikes (RK-165, D41). Manufacturer and type are empty only on a bike made from the '
  'old motorcycle text (D15). Exactly one main bike per rider who has bikes.';

create unique index bikes_one_main on public.bikes (owner_id) where is_main;
create index bikes_owner on public.bikes (owner_id, created_at);

alter table public.bikes enable row level security;

-- One change at a time to a rider's bikes, so two adds at once can't both become Main or pass
-- the limit of 10.
create function private.lock_rider_bikes(rider uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bikes:' || rider::text, 0));
end;
$$;

revoke all on function private.lock_rider_bikes(uuid) from public, anon, authenticated;

-- A new bike: at most 10 per rider; the first one is Main, any other isn't.
create function private.before_bike_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_rider_bikes(new.owner_id);
  if (select count(*) from public.bikes b where b.owner_id = new.owner_id) >= 10 then
    raise exception 'bike.too_many' using errcode = '22023';
  end if;
  new.is_main := not exists (select 1 from public.bikes b where b.owner_id = new.owner_id);
  return new;
end;
$$;

-- Deleting waits for any other change to the rider's bikes...
create function private.before_bike_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_rider_bikes(old.owner_id);
  return old;
end;
$$;

-- ...and if it was the main bike, the latest added one left becomes Main.
create function private.after_bike_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_main then
    update public.bikes b
    set is_main = true
    where b.id = (
      select b2.id from public.bikes b2
      where b2.owner_id = old.owner_id
      order by b2.created_at desc, b2.id desc
      limit 1
    )
      and not exists (select 1 from public.bikes b3 where b3.owner_id = old.owner_id and b3.is_main);
  end if;
  return null;
end;
$$;

revoke all on function private.before_bike_insert() from public, anon, authenticated;
revoke all on function private.before_bike_delete() from public, anon, authenticated;
revoke all on function private.after_bike_delete() from public, anon, authenticated;

create trigger bikes_before_insert
  before insert on public.bikes
  for each row execute function private.before_bike_insert();

create trigger bikes_before_delete
  before delete on public.bikes
  for each row execute function private.before_bike_delete();

create trigger bikes_after_delete
  after delete on public.bikes
  for each row execute function private.after_bike_delete();

-- Marks one of the signed-in rider's bikes as Main. True when it changed, false when it already
-- was. 'bike.not_found' (P0002) for a bike that isn't theirs.
create function public.set_main_bike(bike uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  perform private.lock_rider_bikes(me);
  if not exists (select 1 from public.bikes b where b.id = set_main_bike.bike and b.owner_id = me) then
    raise exception 'bike.not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.bikes b where b.id = set_main_bike.bike and b.is_main) then
    return false;
  end if;
  -- Two steps: the unique index allows one main bike per rider at every moment.
  update public.bikes b set is_main = false where b.owner_id = me and b.is_main;
  update public.bikes b set is_main = true where b.id = set_main_bike.bike;
  return true;
end;
$$;

revoke all on function public.set_main_bike(uuid) from public, anon;
grant execute on function public.set_main_bike(uuid) to authenticated;

-- ---------- who sees a rider's bikes ----------
-- The signed-in rider may see this rider's bikes: their own; their friends' when those chose
-- friends or everyone; anyone's who chose everyone and whose profile the reader may see. Never
-- across a block, either way.
create function private.can_see_bikes(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    rider = (select auth.uid())
    or exists (
      select 1
      from public.profiles p
      where p.id = rider
        and not exists (
          select 1 from public.rider_blocks rb
          where (rb.blocker_id = rider and rb.blocked_id = (select auth.uid()))
             or (rb.blocker_id = (select auth.uid()) and rb.blocked_id = rider)
        )
        and (
          (p.bikes_visibility = 'kin' and private.are_kin((select auth.uid()), rider))
          or (p.bikes_visibility = 'everyone' and private.can_see_profile(rider))
        )
    )
$$;

-- A bike's label, "Manufacturer Model": the given bike of this rider, else their main bike.
-- No visibility check: ride-outs show the ride's bike to whoever sees the ride (D38); every other
-- caller goes through visible_bike_label().
create function private.bike_label(rider uuid, bike uuid default null)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select concat_ws(' ', b.manufacturer, b.model) from public.bikes b
     where b.id = bike_label.bike and b.owner_id = bike_label.rider),
    (select concat_ws(' ', b.manufacturer, b.model) from public.bikes b
     where b.owner_id = bike_label.rider and b.is_main)
  )
$$;

-- The rider's main bike label, if the signed-in rider may see their bikes.
create function private.visible_bike_label(rider uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select case when private.can_see_bikes(rider) then private.bike_label(rider) end
$$;

revoke all on function private.can_see_bikes(uuid) from public, anon, authenticated;
revoke all on function private.bike_label(uuid, uuid) from public, anon, authenticated;
revoke all on function private.visible_bike_label(uuid) from public, anon, authenticated;
-- The read rules and functions that run with the reader's own rights call these.
grant execute on function private.can_see_bikes(uuid) to authenticated;
grant execute on function private.bike_label(uuid, uuid) to authenticated;
grant execute on function private.visible_bike_label(uuid) to authenticated;

create policy "Riders see their own bikes and the bikes they may see"
  on public.bikes for select to authenticated
  using (owner_id = (select auth.uid()) or private.can_see_bikes(owner_id));

create policy "Riders add bikes only for themselves"
  on public.bikes for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Riders change only their own bikes"
  on public.bikes for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Riders delete only their own bikes"
  on public.bikes for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Supabase gives new tables to anon and authenticated in full: take that back, then grant only
-- these columns (riders never write is_main, nor move a bike to another rider).
revoke all on table public.bikes from public, anon, authenticated;
grant select on table public.bikes to authenticated;
grant insert (owner_id, manufacturer, model, type, cc) on table public.bikes to authenticated;
grant update (manufacturer, model, type, cc) on table public.bikes to authenticated;
grant delete on table public.bikes to authenticated;

-- ---------- photos ----------
create table public.bike_photos (
  id uuid primary key default gen_random_uuid(),
  bike_id uuid not null references public.bikes (id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- In bucket bike-photos, in the rider's own folder (account deletion finds it there).
  path text not null unique,
  -- 0 is the cover; at most 6 photos a bike.
  position smallint not null check (position between 0 and 5),
  created_at timestamptz not null default now(),
  check (path ~ ('^' || owner_id::text || '/' || bike_id::text || '/[0-9]{1,20}\.(webp|jpg)$')),
  constraint bike_photos_position_key unique (bike_id, position) deferrable initially deferred
);

alter table public.bike_photos enable row level security;

create policy "Riders see the photos of bikes they may see"
  on public.bike_photos for select to authenticated
  using (owner_id = (select auth.uid()) or private.can_see_bikes(owner_id));

create policy "Riders add photos only to their own bikes"
  on public.bike_photos for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.bikes b where b.id = bike_id and b.owner_id = (select auth.uid()))
  );

create policy "Riders reorder only their own photos"
  on public.bike_photos for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Riders delete only their own photos"
  on public.bike_photos for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke all on table public.bike_photos from public, anon, authenticated;
grant select on table public.bike_photos to authenticated;
grant insert (bike_id, owner_id, path, position) on table public.bike_photos to authenticated;
grant update (position) on table public.bike_photos to authenticated;
grant delete on table public.bike_photos to authenticated;

-- The bucket: private, 1 MB at most (the app makes photos about 200–400 KB), WebP or JPEG.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bike-photos', 'bike-photos', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- How many files the signed-in rider has stored for one of their bikes (with the rider's own
-- rights, so only files they may see; the name keeps it to that bike's folder).
create function private.my_bike_file_count(bike uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects
  where bucket_id = 'bike-photos'
    and name like (select auth.uid())::text || '/' || bike::text || '/%'
$$;

-- The bike id in a bike photo's name, <rider id>/<bike id>/<milliseconds>.webp|.jpg, if the
-- name has that form (so a malformed name is refused, not a cast error).
create function private.bike_photo_bike(name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,20}\.(webp|jpg)$'
    then split_part(name, '/', 2)::uuid
  end
$$;

revoke all on function private.my_bike_file_count(uuid) from public, anon, authenticated;
revoke all on function private.bike_photo_bike(text) from public, anon, authenticated;
grant execute on function private.my_bike_file_count(uuid) to authenticated;
grant execute on function private.bike_photo_bike(text) to authenticated;

create policy "Riders see the bike photos of riders whose bikes they may see"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'bike-photos'
    and private.can_see_bikes(case
      when split_part(objects.name, '/', 1)
        ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then split_part(objects.name, '/', 1)::uuid
    end)
  );

-- Only as <own id>/<own bike id>/<milliseconds>.webp|.jpg, for a bike that exists (so not
-- after the account is gone), and at most 7 files a bike: 6 photos and the one replacing one.
create policy "Riders add bike photos only to their own bikes' folders"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'bike-photos'
    and name ~ (
      '^' || (select auth.uid())::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,20}\.(webp|jpg)$'
    )
    and exists (
      select 1 from public.bikes b
      where b.id = private.bike_photo_bike(name) and b.owner_id = (select auth.uid())
    )
    and private.my_bike_file_count(private.bike_photo_bike(name)) < 7
  );

create policy "Riders delete only their own bike photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'bike-photos' and split_part(name, '/', 1) = (select auth.uid())::text);

-- No update rule, as for profile photos: a file is never changed or moved, only added and deleted.

-- ---------- service items (owner only) ----------
create table public.bike_service_items (
  id uuid primary key default gen_random_uuid(),
  bike_id uuid not null references public.bikes (id) on delete cascade,
  kind text not null check (kind in ('service', 'oil', 'chain', 'brakes', 'tyres', 'inspection', 'other')),
  -- Only for 'other'.
  name text check (name is null or (char_length(name) between 1 and 40 and name = btrim(name))),
  last_done_on date,
  last_done_km integer check (last_done_km is null or last_done_km between 0 and 2000000),
  interval_km integer check (interval_km is null or interval_km between 200 and 50000),
  interval_months smallint check (interval_months is null or interval_months between 1 and 48),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (interval_km is not null or interval_months is not null),
  check (kind <> 'other' or name is not null)
);

create index bike_service_items_bike on public.bike_service_items (bike_id);

alter table public.bike_service_items enable row level security;

create trigger bike_service_items_set_updated_at
  before update on public.bike_service_items
  for each row execute function private.set_updated_at();

-- At most 10 a bike.
create function private.before_service_item_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_rider_bikes((select b.owner_id from public.bikes b where b.id = new.bike_id));
  if (select count(*) from public.bike_service_items i where i.bike_id = new.bike_id) >= 10 then
    raise exception 'bike.too_many_service_items' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function private.before_service_item_insert() from public, anon, authenticated;

create trigger bike_service_items_before_insert
  before insert on public.bike_service_items
  for each row execute function private.before_service_item_insert();

create policy "Riders keep service items only for their own bikes"
  on public.bike_service_items for all to authenticated
  using (exists (select 1 from public.bikes b where b.id = bike_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.bikes b where b.id = bike_id and b.owner_id = (select auth.uid())));

revoke all on table public.bike_service_items from public, anon, authenticated;
grant select, delete on table public.bike_service_items to authenticated;
grant insert (bike_id, kind, name, last_done_on, last_done_km, interval_km, interval_months)
  on table public.bike_service_items to authenticated;
grant update (kind, name, last_done_on, last_done_km, interval_km, interval_months)
  on table public.bike_service_items to authenticated;

-- ---------- odometer readings (owner only) ----------
create table public.odometer_readings (
  id uuid primary key default gen_random_uuid(),
  bike_id uuid not null references public.bikes (id) on delete cascade,
  km integer not null check (km between 0 and 2000000),
  read_at timestamptz not null default now(),
  source text not null default 'rider' check (source in ('rider', 'service'))
);

create index odometer_readings_bike on public.odometer_readings (bike_id, read_at desc);

alter table public.odometer_readings enable row level security;

create policy "Riders keep odometer readings only for their own bikes"
  on public.odometer_readings for all to authenticated
  using (exists (select 1 from public.bikes b where b.id = bike_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.bikes b where b.id = bike_id and b.owner_id = (select auth.uid())));

-- A reading is never changed: a wrong one is deleted and entered again.
revoke all on table public.odometer_readings from public, anon, authenticated;
grant select, delete on table public.odometer_readings to authenticated;
grant insert (bike_id, km, source) on table public.odometer_readings to authenticated;

-- ---------- service status (owner only) ----------
-- One row per service item of the signed-in rider's bike, the most urgent first. estimated_km is
-- the latest odometer reading (from M8 plus the km recorded since). An item is 'due' at 0 km or
-- 0 days left, 'soon' within 500 km or 30 days, 'ok' otherwise; null when nothing is known to
-- compute it. odometer_check: no reading, or the latest is over 30 days old.
create function public.bike_status(bike uuid)
returns table (
  item_id uuid,
  kind text,
  name text,
  estimated_km integer,
  due_km integer,
  due_on date,
  km_left integer,
  days_left integer,
  due text,
  odometer_check boolean
)
language sql
stable
set search_path = ''
as $$
  with mine as (
    select b.id from public.bikes b
    where b.id = bike_status.bike and b.owner_id = (select auth.uid())
  ),
  reading as (
    select r.km, r.read_at
    from public.odometer_readings r
    join mine on mine.id = r.bike_id
    order by r.read_at desc
    limit 1
  ),
  items as (
    select
      i.id,
      i.kind,
      i.name,
      (select reading.km from reading) as est,
      i.last_done_km + i.interval_km as due_km,
      (i.last_done_on + pg_catalog.make_interval(months => i.interval_months))::date as due_on
    from public.bike_service_items i
    join mine on mine.id = i.bike_id
  ),
  status as (
    select
      items.*,
      items.due_km - items.est as km_left,
      items.due_on - current_date as days_left
    from items
  ),
  graded as (
    select
      status.*,
      case
        when status.km_left is null and status.days_left is null then null
        when status.km_left <= 0 or status.days_left <= 0 then 'due'
        when status.km_left <= 500 or status.days_left <= 30 then 'soon'
        else 'ok'
      end as due
    from status
  )
  select
    g.id, g.kind, g.name, g.est, g.due_km, g.due_on, g.km_left, g.days_left, g.due,
    coalesce((select reading.read_at from reading) < now() - interval '30 days', true)
  from graded g
  order by
    case g.due when 'due' then 0 when 'soon' then 1 when 'ok' then 2 else 3 end,
    g.days_left nulls last,
    g.km_left nulls last,
    g.id
$$;

revoke all on function public.bike_status(uuid) from public, anon;
grant execute on function public.bike_status(uuid) to authenticated;

-- ---------- the motorcycle text becomes the first bike (D15) ----------
insert into public.bikes (owner_id, model)
select p.id, btrim(p.bike_model)
from public.profiles p
where p.bike_model is not null and btrim(p.bike_model) <> '';

-- Until task 4 drops the column: a change to the text in Edit profile goes to the bike made from
-- it (still without manufacturer and type), or makes the rider's first bike.
create function private.sync_bike_model()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  main_id uuid;
  from_text boolean;
begin
  if new.bike_model is null or btrim(new.bike_model) = '' then
    return null;
  end if;
  select b.id, b.manufacturer is null and b.type is null into main_id, from_text
  from public.bikes b
  where b.owner_id = new.id and b.is_main;
  if main_id is null then
    insert into public.bikes (owner_id, model) values (new.id, btrim(new.bike_model));
  elsif from_text then
    update public.bikes b set model = btrim(new.bike_model) where b.id = main_id;
  end if;
  return null;
end;
$$;

revoke all on function private.sync_bike_model() from public, anon, authenticated;

create trigger profiles_sync_bike_model
  after update of bike_model on public.profiles
  for each row
  when (new.bike_model is distinct from old.bike_model)
  execute function private.sync_bike_model();

-- ---------- the read functions show a bike label ----------
-- Same columns as before (bike_model, leader_bike_model), so the app needs no change.

-- An invite: the inviter's main bike, if the reader may see it.
create or replace function public.peek_kin_invite(code text)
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
    select p.id, p.display_name, private.visible_bike_label(p.id)
    into rider_id, display_name, bike_model
    from public.profiles p
    where p.id = inviter;
  end if;
  return next;
end;
$$;

create or replace function public.open_kin_invite(code text)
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
    select p.id, p.display_name, private.visible_bike_label(p.id), p.handle
    into rider_id, display_name, bike_model, handle
    from public.profiles p
    where p.id = inviter;
  end if;
  return next;
end;
$$;

-- Friends: their main bike, as their My bikes setting allows.
create or replace function public.my_kin()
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
  select p.id, p.display_name, p.avatar_path, private.visible_bike_label(p.id), k.accepted_at
  from public.kin_links k
  join public.profiles p
    on p.id = case when k.requester_id = (select auth.uid()) then k.addressee_id else k.requester_id end
  where k.status = 'accepted'
    and (k.requester_id = (select auth.uid()) or k.addressee_id = (select auth.uid()))
  order by k.accepted_at desc, p.id
$$;

-- Every rider card (search, a rider's screen, links, requests, suggestions, blocked riders).
create or replace function private.rider_card(rider uuid, found_with text)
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
    case when seen.ok then private.visible_bike_label(p.id) end,
    rel.relationship,
    rel.relationship = 'none' and private.can_reach(p.id, found_with)
  from public.profiles p
  cross join lateral (select private.kin_relationship(p.id) as relationship) rel
  cross join lateral (select private.can_see_profile(p.id) as ok) seen
  where p.id = rider
$$;

-- Ride-outs: the leader's bike for the ride (until M5, the main bike) to whoever sees the ride.
create or replace function private.ride_out_cards(ride_ids uuid[], lat double precision, lng double precision)
returns setof public.ride_out_card
language sql
stable
set search_path = ''
as $$
  select
    r.id,
    r.leader_id,
    p.display_name,
    p.avatar_path,
    case when p.id is not null then private.bike_label(r.leader_id) end,
    exists (
      select 1 from public.kin_links k
      where k.status = 'accepted'
        and (
          (k.requester_id = r.leader_id and k.addressee_id = (select auth.uid()))
          or (k.addressee_id = r.leader_id and k.requester_id = (select auth.uid()))
        )
    ),
    r.destination_name,
    r.departs_at,
    r.pace,
    r.max_riders,
    private.ride_joined_count(r.id) + 1,
    r.learners_welcome,
    r.note,
    r.visibility,
    r.status,
    r.cancelled_at,
    r.plan_changed_at,
    extensions.st_y(r.meeting_area::extensions.geometry),
    extensions.st_x(r.meeting_area::extensions.geometry),
    round(extensions.st_distance(r.meeting_area, private.reader_point(lat, lng)) / 1000)::integer,
    case when r.leader_id = (select auth.uid()) then 'leader' else m.status end,
    m.plan_confirmed_at,
    mp.meeting_name,
    extensions.st_y(mp.meeting_point::extensions.geometry),
    extensions.st_x(mp.meeting_point::extensions.geometry)
  from public.ride_outs r
  left join public.profiles p on p.id = r.leader_id
  left join public.ride_meeting_points mp on mp.ride_out_id = r.id
  left join public.ride_members m on m.ride_out_id = r.id and m.user_id = (select auth.uid())
  where r.id = any (ride_ids)
$$;

-- A ride's riders: each one's bike for the ride (until M5, the main bike), where the reader sees
-- the rider at all.
create or replace function public.ride_out_members(ride_id uuid)
returns table (
  rider_id uuid,
  display_name text,
  avatar_path text,
  bike_model text,
  status text,
  requested_at timestamptz,
  decided_at timestamptz,
  plan_confirmed_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select
    m.user_id,
    p.display_name,
    p.avatar_path,
    case when p.id is not null then private.bike_label(m.user_id) end,
    m.status,
    m.created_at,
    m.decided_at,
    m.plan_confirmed_at
  from public.ride_members m
  left join public.profiles p on p.id = m.user_id
  where m.ride_out_id = ride_out_members.ride_id
  order by m.created_at, m.user_id
$$;
