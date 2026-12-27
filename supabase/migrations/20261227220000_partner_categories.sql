-- Pitstop's categories as the admin's own (project owner, 27 Dec 2026, D86; RK-189, RK-192): the
-- eight fixed ones move into a table that Admin › Pitstop categories edits: a name in three
-- languages, an icon, a cover, their order, and hidden or not. partners.category keeps its values
-- and now points here, so no partner changes. docs/ARCHITECTURE.md §3, Partners.
--
-- What the rest of the app relies on stays: osm_kind is the OpenStreetMap file that fills a
-- category without partners (D58), and 'tow' (Bike evacuation) needs a phone number and is what
-- the breakdown help lists, with 'service' (RK-005). Those two can be hidden, never deleted.

create table public.partner_categories (
  -- In addresses (/pitstop/services/<slug>) and in partners.category; it never changes.
  slug text primary key check (char_length(slug) <= 40 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- English and Latvian required, Russian falls back to English (D25).
  name jsonb not null check (private.texts_ok(name, 60) and name ? 'en' and name ? 'lv'),
  icon text not null check (icon ~ '^[a-z0-9-]{1,40}$'),
  -- In the public bucket partner-media: categories/<slug>/<milliseconds>.webp|jpg|png.
  cover_path text check (
    cover_path is null or cover_path ~ '^categories/[a-z0-9-]{1,40}/[0-9]{13}\.(webp|jpg|png)$'
  ),
  position smallint not null check (position >= 1),
  -- Not in Pitstop; its partners' own pages still open.
  hidden boolean not null default false,
  osm_kind text unique check (osm_kind in ('eat', 'stay', 'shop', 'rent', 'service')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deferred, so two can swap places in one transaction.
  constraint partner_categories_position_key unique (position) deferrable initially deferred
);

comment on table public.partner_categories is
  'Pitstop''s categories (RK-192, D86). Admins write them; everyone reads the ones not hidden. In the audit log.';

-- The eight there were, as the app named and ordered them.
insert into public.partner_categories (slug, name, icon, position, osm_kind) values
  ('eat', '{"en": "Places to eat", "lv": "Kur paēst", "ru": "Где поесть"}', 'cup', 1, 'eat'),
  ('stay', '{"en": "Places to stay", "lv": "Kur pārnakšņot", "ru": "Где переночевать"}', 'moon', 2, 'stay'),
  ('school', '{"en": "Moto schools", "lv": "Moto skolas", "ru": "Мотошколы"}', 'helmet', 3, null),
  ('instructor', '{"en": "Instructors", "lv": "Instruktori", "ru": "Инструкторы"}', 'user', 4, null),
  ('shop', '{"en": "Shops", "lv": "Veikali", "ru": "Магазины"}', 'ticket', 5, 'shop'),
  ('rent', '{"en": "Rent", "lv": "Noma", "ru": "Прокат"}', 'moto', 6, 'rent'),
  ('service', '{"en": "Service", "lv": "Moto serviss", "ru": "Мотосервис"}', 'wrench', 7, 'service'),
  ('tow', '{"en": "Bike evacuation", "lv": "Motociklu evakuācija", "ru": "Эвакуация мотоциклов"}', 'phone', 8, null);

-- partners.category: from the fixed list to this table. A category with partners can't be deleted.
do $$
declare
  old_check text;
begin
  select c.conname into strict old_check
  from pg_constraint c
  where c.conrelid = 'public.partners'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%instructor%';
  execute format('alter table public.partners drop constraint %I', old_check);
end;
$$;
alter table public.partners add constraint partners_category_fkey
  foreign key (category) references public.partner_categories (slug) on update restrict on delete restrict;

-- The slug stays, and so do the two categories the breakdown help lists.
-- Errors: category.slug, category.kept (22023).
create function private.partner_categories_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.slug in ('tow', 'service') then
      raise exception 'category.kept' using errcode = '22023';
    end if;
    return old;
  end if;
  if new.slug <> old.slug then
    raise exception 'category.slug' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger partner_categories_guard
  before update or delete on public.partner_categories
  for each row execute function private.partner_categories_guard();
create trigger partner_categories_updated_at
  before update on public.partner_categories
  for each row execute function private.set_updated_at();
create trigger partner_categories_audit
  after insert or update or delete on public.partner_categories
  for each row execute function private.audit('slug');

-- Swaps a category with the one before (up) or after; false at either end or when it isn't there.
-- Runs as the admin who calls it (security invoker). Errors: admin.forbidden (42501).
create function public.move_partner_category(category text, up boolean)
returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  mine public.partner_categories%rowtype;
  other public.partner_categories%rowtype;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  select * into mine from public.partner_categories c where c.slug = move_partner_category.category;
  if not found then
    return false;
  end if;
  select * into other from public.partner_categories c
  where case when move_partner_category.up then c.position < mine.position else c.position > mine.position end
  order by abs(c.position - mine.position)
  limit 1;
  if not found then
    return false;
  end if;
  update public.partner_categories c set position = other.position where c.slug = mine.slug;
  update public.partner_categories c set position = mine.position where c.slug = other.slug;
  return true;
end;
$$;

-- ---------- who reads and writes ----------
alter table public.partner_categories enable row level security;
revoke all on table public.partner_categories from public, anon, authenticated;
grant select on table public.partner_categories to anon, authenticated;
grant insert, update, delete on table public.partner_categories to authenticated;

create policy "Everyone reads the categories shown"
  on public.partner_categories for select to anon, authenticated
  using (not hidden);
create policy "Admins read every category"
  on public.partner_categories for select to authenticated
  using (private.is_admin());
create policy "Admins write categories"
  on public.partner_categories for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "Admins add category covers"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'partner-media'
    and private.is_admin()
    and name ~ '^categories/[a-z0-9-]{1,40}/[0-9]{13}\.(webp|jpg|png)$'
  );

revoke all on function private.partner_categories_guard() from public, anon, authenticated;
revoke all on function public.move_partner_category(text, boolean) from public, anon;
grant execute on function public.move_partner_category(text, boolean) to authenticated;
