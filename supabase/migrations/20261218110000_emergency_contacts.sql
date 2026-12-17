-- M6 task 2, the part that needs no email: emergency contacts (RK-089, D21, D76).
-- docs/ARCHITECTURE.md §4 and §5.
--
-- A contact is someone who never signed up for anything, so (D76): the contact is told who added
-- them, and can opt out with a link that works without an account. Every contact has a phone number
-- for now, and the notice goes out as a text from the rider's own phone. Email joins with the
-- domain (task 1).
--
-- Opting out erases the phone number at once. The rider keeps only the name they typed, so they see
-- that they need someone else, and gets an inbox entry. The same rider can't add that number again,
-- unless the contact takes it back with the same link. For that the database keeps a salted
-- fingerprint of the number, not the number.

-- ---------- the contacts ----------
create table public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  -- With the country code, digits only. Erased when the contact opts out.
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  -- The language the contact is written to in.
  language text not null default 'lv' check (language in ('en', 'lv', 'ru')),
  -- In the opt-out link: whoever has it can read the rider's name and opt this contact out.
  token text not null unique check (char_length(token) = 16),
  created_at timestamptz not null default now(),
  -- When the rider last opened the text that tells them. Whether it was sent, nobody knows.
  notice_opened_at timestamptz,
  opted_out_at timestamptz,
  -- A contact who opted out has no number here, everyone else has one.
  constraint emergency_contacts_phone check ((phone is null) = (opted_out_at is not null))
);

comment on table public.emergency_contacts is
  'People a rider wants told in an emergency (RK-089). Third parties'' data: the owner only, used only for SOS. Written only by functions.';

create index emergency_contacts_owner_idx on public.emergency_contacts (owner_id, created_at);
create unique index emergency_contacts_once on public.emergency_contacts (owner_id, phone)
  where phone is not null;

alter table public.emergency_contacts enable row level security;
revoke all on table public.emergency_contacts from public, anon, authenticated;
grant select on table public.emergency_contacts to authenticated;

create policy "Riders see their own emergency contacts"
  on public.emergency_contacts
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

-- ---------- who said no ----------
create table private.contact_opt_outs (
  contact_token text primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  salt uuid not null default gen_random_uuid(),
  fingerprint bytea not null,
  created_at timestamptz not null default now()
);

comment on table private.contact_opt_outs is
  'Numbers a rider may not add again, as salted fingerprints. Goes with the rider''s account, or when the contact takes it back.';

create index contact_opt_outs_owner_idx on private.contact_opt_outs (owner_id);
alter table private.contact_opt_outs enable row level security;
revoke all on table private.contact_opt_outs from public, anon, authenticated, service_role;

create function private.phone_fingerprint(phone text, salt uuid)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.sha256(convert_to(salt::text || ':' || phone, 'UTF8'))
$$;

-- ---------- the rider ----------
-- Adds a contact. Answers 'added' with the contact's id, 'already' (that number is one of theirs),
-- 'opted_out' (that person asked this rider not to) or 'full' (five).
create function public.add_emergency_contact(name text, phone text, language text default 'lv')
returns table (result text, contact_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := btrim(coalesce(add_emergency_contact.name, ''));
begin
  if char_length(tidy) not between 1 and 60 then
    raise exception 'contact.name' using errcode = '22023';
  end if;
  if add_emergency_contact.phone is null
     or add_emergency_contact.phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'contact.phone' using errcode = '22023';
  end if;
  if add_emergency_contact.language is null
     or add_emergency_contact.language not in ('en', 'lv', 'ru') then
    raise exception 'contact.language' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('contacts:' || me::text, 0));

  if exists (
    select 1 from private.contact_opt_outs o
    where o.owner_id = me
      and o.fingerprint = private.phone_fingerprint(add_emergency_contact.phone, o.salt)
  ) then
    result := 'opted_out';
  elsif exists (
    select 1 from public.emergency_contacts c
    where c.owner_id = me and c.phone = add_emergency_contact.phone
  ) then
    result := 'already';
  elsif (
    select count(*) from public.emergency_contacts c
    where c.owner_id = me and c.opted_out_at is null
  ) >= 5 then
    result := 'full';
  else
    insert into public.emergency_contacts (owner_id, name, phone, language, token)
    values (
      me, tidy, add_emergency_contact.phone, add_emergency_contact.language,
      private.new_kin_code() || private.new_kin_code()
    )
    returning id into contact_id;
    result := 'added';
  end if;
  return next;
end;
$$;

-- Removes a contact, or the note that one opted out. Whether there was one.
create function public.remove_emergency_contact(contact uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.emergency_contacts c
  where c.id = remove_emergency_contact.contact and c.owner_id = private.current_rider();
  return found;
end;
$$;

-- The rider opened the text that tells the contact.
create function public.contact_notice_opened(contact uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.emergency_contacts c set notice_opened_at = now()
  where c.id = contact_notice_opened.contact
    and c.owner_id = private.current_rider()
    and c.opted_out_at is null;
end;
$$;

-- ---------- the contact, without an account ----------
-- Who added the person with this link, and whether they have opted out. No row for a link that
-- leads nowhere (the rider removed the contact, or deleted their account). Nothing else about the
-- rider, and nothing the rider typed about the contact.
create function public.contact_notice(contact_token text)
returns table (rider_name text, opted_out boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name, c.opted_out_at is not null
  from public.emergency_contacts c
  join public.profiles p on p.id = c.owner_id
  where c.token = private.normalize_kin_code(contact_notice.contact_token)
$$;

-- "Don't ask me": the number is erased, the rider is told. Whether the link leads to a contact.
create function public.opt_out_as_contact(contact_token text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  wanted text := private.normalize_kin_code(opt_out_as_contact.contact_token);
  contact public.emergency_contacts%rowtype;
  new_salt uuid := gen_random_uuid();
begin
  select * into contact from public.emergency_contacts c where c.token = wanted for update;
  if not found then
    return false;
  end if;
  if contact.opted_out_at is not null then
    return true;
  end if;

  insert into private.contact_opt_outs (contact_token, owner_id, salt, fingerprint)
  values (wanted, contact.owner_id, new_salt, private.phone_fingerprint(contact.phone, new_salt));
  update public.emergency_contacts c set phone = null, opted_out_at = now()
  where c.id = contact.id;
  perform private.notify(contact.owner_id, 'contact_opted_out');
  return true;
end;
$$;

-- Tapped by mistake: the rider may add them again. The number is gone, so the rider has to.
create function public.take_back_opt_out(contact_token text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from private.contact_opt_outs o
  where o.contact_token = private.normalize_kin_code(take_back_opt_out.contact_token);
  return found;
end;
$$;

-- ---------- telling the rider ----------
-- One more kind in the inbox. It names nobody: the contact's name is on the contacts screen.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out'
));

-- As before, and news about the rider's own safety net is always pushed.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or coalesce(
    (
      select case when wants_push.kind like 'friend\_%' then p.friends else p.ride_outs end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- ---------- who may call what ----------
revoke all on function private.phone_fingerprint(text, uuid) from public, anon, authenticated;
revoke all on function public.add_emergency_contact(text, text, text) from public, anon;
revoke all on function public.remove_emergency_contact(uuid) from public, anon;
revoke all on function public.contact_notice_opened(uuid) from public, anon;
grant execute on function public.add_emergency_contact(text, text, text) to authenticated;
grant execute on function public.remove_emergency_contact(uuid) to authenticated;
grant execute on function public.contact_notice_opened(uuid) to authenticated;
-- The link works without an account (D76): its 16 random characters are the key.
revoke all on function public.contact_notice(text) from public;
revoke all on function public.opt_out_as_contact(text) from public;
revoke all on function public.take_back_opt_out(text) from public;
grant execute on function public.contact_notice(text) to anon, authenticated;
grant execute on function public.opt_out_as_contact(text) to anon, authenticated;
grant execute on function public.take_back_opt_out(text) to anon, authenticated;
