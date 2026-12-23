-- Partners (M9 task 1, part 1, RK-189; D40, D58): businesses in Pitstop's eight Services categories
-- (eat, stay, school, instructor, shop, rent, service, tow), with their places on the map. Admins
-- write them, with the second factor (D80: typed within 12 hours); everyone reads the published
-- ones, a visitor too: what a business publishes is public. Every change is in the audit log, which
-- also says who made a partner, so the table keeps no staff id that riders could read.
-- docs/ARCHITECTURE.md §3, Partners.

-- ---------- checks ----------
-- Texts in three languages, {"en": …, "lv": …, "ru": …}: only those keys, each a tidy text of 1 to
-- `max` characters.
create function private.texts_ok(texts jsonb, max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(texts_ok.texts) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(texts_ok.texts) e
      where e.key not in ('en', 'lv', 'ru')
        or jsonb_typeof(e.value) <> 'string'
        or char_length(e.value #>> '{}') not between 1 and texts_ok.max
        or e.value #>> '{}' <> btrim(e.value #>> '{}')
    )
  end
$$;

-- Opening hours, {"mon": [["09:00", "18:00"]], …}: days mon to sun, each up to three open–close
-- pairs as HH:MM, opening before closing (a night past midnight is two pairs; 24:00 closes at
-- midnight). A day left out is closed.
create function private.opening_hours_ok(hours jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(opening_hours_ok.hours) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(opening_hours_ok.hours) d
      where d.key not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')
        or case
          when jsonb_typeof(d.value) <> 'array' then true
          when jsonb_array_length(d.value) > 3 then true
          else exists (
            select 1 from jsonb_array_elements(d.value) p
            where case
              when jsonb_typeof(p) <> 'array' then true
              when jsonb_array_length(p) <> 2 then true
              else coalesce(
                (p ->> 0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                or (p ->> 1) !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
                or (p ->> 0) >= (p ->> 1),
                true
              )
            end
          )
        end
    )
  end
$$;

-- ---------- partners ----------
create table public.partners (
  id uuid primary key default gen_random_uuid(),
  category text not null check (
    category in ('eat', 'stay', 'school', 'instructor', 'shop', 'rent', 'service', 'tow')
  ),
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  description jsonb not null default '{}' check (private.texts_ok(description, 1000)),
  -- In the public bucket partner-media: partners/<partner id>/<milliseconds>.webp|jpg|png.
  logo_path text check (
    logo_path is null or logo_path ~ '^partners/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  ),
  website text check (website is null or (char_length(website) <= 200 and website ~ '^https://\S+$')),
  phone text check (phone is null or phone ~ '^\+?[0-9 ]{6,20}$'),
  email text check (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  -- The languages spoken there, as two-letter codes.
  languages text[] not null default '{}' check (
    cardinality(languages) <= 8 and languages <@ array['lv', 'en', 'ru', 'de', 'lt', 'et', 'fi', 'pl']
  ),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Tow is bike evacuation: no use without a number to call (D40).
  check (category <> 'tow' or phone is not null),
  -- Published with English and Latvian; Russian falls back to English (as D25 for quests).
  check (status <> 'published' or (description ? 'en' and description ? 'lv'))
);

comment on table public.partners is
  'Pitstop''s partners (RK-189). Admins write them (private.is_admin()); everyone reads published ones. In the audit log.';

create index partners_category_idx on public.partners (category) where status = 'published';

-- ---------- their places ----------
create table public.partner_locations (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  -- A place's own name, when the partner has several ("Riga, Ganību dambis").
  name jsonb check (name is null or private.texts_ok(name, 80)),
  address text not null check (char_length(address) between 1 and 200 and address = btrim(address)),
  location extensions.geography(Point, 4326) not null check (
    -- The Baltics: a point with latitude and longitude swapped is refused.
    extensions.st_y(location::extensions.geometry) between 53.5 and 60
    and extensions.st_x(location::extensions.geometry) between 20 and 28.5
  ),
  opening_hours jsonb check (opening_hours is null or private.opening_hours_ok(opening_hours)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.partner_locations is
  'Where a partner is (RK-189): an address and a point, with opening hours. Read with its published partner. In the audit log.';

create index partner_locations_partner_idx on public.partner_locations (partner_id);
create index partner_locations_location_idx on public.partner_locations using gist (location);

create trigger partners_updated_at
  before update on public.partners
  for each row execute function private.set_updated_at();
create trigger partner_locations_updated_at
  before update on public.partner_locations
  for each row execute function private.set_updated_at();

create trigger partners_audit
  after insert or update or delete on public.partners
  for each row execute function private.audit('id');
create trigger partner_locations_audit
  after insert or update or delete on public.partner_locations
  for each row execute function private.audit('id');

-- ---------- who reads and writes ----------
alter table public.partners enable row level security;
alter table public.partner_locations enable row level security;

revoke all on table public.partners, public.partner_locations from public, anon, authenticated;
grant select on table public.partners, public.partner_locations to anon, authenticated;
grant insert, update, delete on table public.partners, public.partner_locations to authenticated;

create policy "Everyone reads published partners"
  on public.partners for select to anon, authenticated
  using (status = 'published');
create policy "Admins read every partner"
  on public.partners for select to authenticated
  using (private.is_admin());
create policy "Admins add partners"
  on public.partners for insert to authenticated
  with check (private.is_admin());
create policy "Admins change partners"
  on public.partners for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());
create policy "Admins delete partners"
  on public.partners for delete to authenticated
  using (private.is_admin());

create policy "Everyone reads the places of published partners"
  on public.partner_locations for select to anon, authenticated
  using (exists (
    select 1 from public.partners p
    where p.id = partner_locations.partner_id and p.status = 'published'
  ));
create policy "Admins read every place"
  on public.partner_locations for select to authenticated
  using (private.is_admin());
create policy "Admins add places"
  on public.partner_locations for insert to authenticated
  with check (private.is_admin());
create policy "Admins change places"
  on public.partner_locations for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());
create policy "Admins delete places"
  on public.partner_locations for delete to authenticated
  using (private.is_admin());

-- ---------- logos ----------
-- A public bucket: anyone downloads a logo by its address, nobody lists the bucket. Not a rider's
-- file, so not under a rider's folder: partners/<partner id>/…
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partner-media', 'partner-media', true, 524288, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Admins add partner media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'partner-media'
    and private.is_admin()
    and name ~ '^partners/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  );
create policy "Admins delete partner media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'partner-media' and private.is_admin());

-- The checks above run with the rights of whoever writes the row (an admin), so signed-in accounts
-- may run them; they only look at the value they are given.
revoke all on function private.texts_ok(jsonb, integer) from public, anon;
revoke all on function private.opening_hours_ok(jsonb) from public, anon;
grant execute on function private.texts_ok(jsonb, integer) to authenticated;
grant execute on function private.opening_hours_ok(jsonb) to authenticated;
