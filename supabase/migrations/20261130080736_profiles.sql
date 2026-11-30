-- M1.1: PostGIS and the profiles table (docs/ARCHITECTURE.md §4 and §5).
--
-- One profile per account: created at sign-up, removed with the account.
--
-- Who can do what:
--   not signed in   nothing.
--   signed in       the public fields (name, photo, bike, verified badge, role) of public
--                   profiles and of their own; nothing else of anyone else's.
--   the owner       their whole profile through public.my_profile(); edits only the fields a
--                   rider may change (never the verified flags, role or location).
--
-- profile_visibility: 'private' (the default) is visible only to its owner; once Kin links
-- exist, the Kin migration extends the read policy so accepted Kin see it too.
-- Location sharing per location_visibility arrives with Kin links and the map.

-- PostGIS in Supabase's extensions schema: geography columns, ST_DWithin for quest check-ins.
create extension if not exists postgis with schema extensions;

-- Helpers that the Data API must never expose (only public and graphql_public are exposed,
-- and API roles get no usage on this schema).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- A display name a rider may have: 1 to 60 characters, no control characters, no leading or
-- trailing spaces, single spaces inside. Anything else is tidied, shortened or dropped (null);
-- this never raises.
create function private.clean_display_name(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    btrim(
      left(
        btrim(regexp_replace(regexp_replace(coalesce(raw, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')),
        60
      )
    ),
    ''
  )
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Public fields: visible to other signed-in riders when the profile is public.
  display_name text check (
    display_name is null
    or (
      char_length(display_name) between 1 and 60
      and display_name = btrim(display_name)
      and display_name !~ '[[:cntrl:]]'
    )
  ),
  avatar_url text check (
    avatar_url is null or (char_length(avatar_url) <= 2048 and avatar_url ~ '^https://')
  ),
  bike_model text check (bike_model is null or char_length(bike_model) between 1 and 80),
  is_verified_rider boolean not null default false,
  role text not null default 'rider' check (role in ('rider', 'moderator', 'partner')),

  -- Private fields: only the owner, through public.my_profile().
  fuel_range_km integer check (fuel_range_km between 1 and 2000),
  language text not null default 'en' check (language ~ '^[a-z]{2,3}$'),
  units text not null default 'km' check (units in ('km', 'mi')),
  profile_visibility text not null default 'private'
    check (profile_visibility in ('public', 'private')),
  location_visibility text not null default 'kin'
    check (location_visibility in ('nobody', 'kin', 'verified', 'everyone')),
  quest_progress_visibility text not null default 'kin'
    check (quest_progress_visibility in ('nobody', 'kin', 'verified', 'everyone')),
  phone_verified boolean not null default false,
  -- Only when the rider shares it (written by a checked function later, never directly).
  last_location extensions.geography(Point, 4326),
  last_location_at timestamptz,
  check ((last_location is null) = (last_location_at is null))
);

comment on table public.profiles is
  'One per account. Other riders read only the public fields of public profiles; the owner reads everything through public.my_profile().';
comment on column public.profiles.profile_visibility is
  'public: signed-in riders see name, photo, bike, verified badge and role. private (default): only the owner, and accepted Kin once Kin links exist.';

-- updated_at follows every change.
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Creates the profile when someone signs up. It must never block a sign-up: the name from the
-- sign-up metadata (Google's full_name or name) is tidied, shortened or dropped, never
-- rejected; if the profile still can't be written, the sign-up goes ahead and the database
-- log gets a warning.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
begin
  begin
    if jsonb_typeof(new.raw_user_meta_data) = 'object' then
      raw_name := coalesce(
        new.raw_user_meta_data ->> 'full_name',
        new.raw_user_meta_data ->> 'name'
      );
    end if;
  exception when others then
    raw_name := null;
  end;

  begin
    insert into public.profiles (id, display_name)
    values (new.id, private.clean_display_name(raw_name))
    on conflict (id) do nothing;
  exception when others then
    begin
      insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
    exception when others then
      raise warning 'handle_new_user: no profile for user %: %', new.id, sqlerrm;
    end;
  end;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Access: Row Level Security for rows, column privileges for fields.
alter table public.profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
grant select (id, display_name, avatar_url, bike_model, is_verified_rider, role, created_at)
  on table public.profiles to authenticated;
grant update (
  display_name,
  avatar_url,
  bike_model,
  fuel_range_km,
  language,
  units,
  profile_visibility,
  location_visibility,
  quest_progress_visibility
) on table public.profiles to authenticated;

create policy "Riders see public profiles and their own"
  on public.profiles
  for select
  to authenticated
  using (profile_visibility = 'public' or id = (select auth.uid()));

create policy "Riders update only their own profile"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- The signed-in rider's whole profile, private fields included.
create function public.my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = ''
rows 1
as $$
  select * from public.profiles where id = (select auth.uid())
$$;

revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;
