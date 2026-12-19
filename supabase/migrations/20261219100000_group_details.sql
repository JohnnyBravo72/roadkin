-- M7 task 9, part 1: a group's name, description and photo, for its owner (RK-204; D71).
-- docs/ARCHITECTURE.md §4 and §5. Part 2 brings Report group by part and the moderators' reset.
--
-- Only the owner changes them: edit_group(group_id, name, description) with the rules of
-- create_group, and set_group_photo(group_id, path). The photo is re-encoded on the phone (no
-- EXIF or GPS) and kept in the private bucket "group-photos" in its uploader's folder,
--   group-photos/<uploader id>/<group id>/<milliseconds>.webp   (or .jpg)
-- so it goes with their account, like every rider-owned file; the group then shows its initials.
-- It is read by whoever may see the group: its members, a rider invited or asking, anyone who
-- finds a listed group (never across a block with its owner), and moderators. A suspended owner
-- can't change the name or description (as before) nor put up a new photo; taking one down works.

-- ---------- the photo ----------
alter table public.groups
  add column photo_path text,
  add constraint groups_photo_path_check check (
    photo_path is null
    or photo_path ~ (
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' || id::text
      || '/[0-9]{1,20}\.(webp|jpg)$'
    )
  );

comment on column public.groups.photo_path is
  'The group''s photo in the private group-photos bucket: <uploader id>/<group id>/<milliseconds>.webp or .jpg. Set only by set_group_photo().';

-- Private: every read goes through the rule below. 512 KB at most; the app's photos are 512 × 512.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-photos', 'group-photos', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Whether the signed-in rider may see this group at all: as group_page() decides.
create function private.can_see_group(grp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.groups g
    left join public.group_members m on m.group_id = g.id and m.rider_id = (select auth.uid())
    where g.id = can_see_group.grp
      and (
        private.may_moderate()
        or (
          not private.blocks_between(private.group_owner(g.id), (select auth.uid()))
          and (
            private.group_status_seen(m) is not null
            or (g.status = 'active' and private.join_mode_now(g) in ('anyone', 'ask'))
          )
        )
      )
  )
$$;

-- The group id in a group photo's name, if the name has the right form (a malformed one is
-- refused, not a cast error).
create function private.group_photo_group(name text)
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

-- How many photos the signed-in rider keeps for this group (with the rider's own rights).
create function private.my_group_photo_count(grp uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects
  where bucket_id = 'group-photos'
    and name like (select auth.uid())::text || '/' || grp::text || '/%'
$$;

revoke all on function private.can_see_group(uuid) from public, anon, authenticated;
revoke all on function private.group_photo_group(text) from public, anon, authenticated;
revoke all on function private.my_group_photo_count(uuid) from public, anon, authenticated;
grant execute on function private.can_see_group(uuid) to authenticated;
grant execute on function private.group_photo_group(text) to authenticated;
grant execute on function private.my_group_photo_count(uuid) to authenticated;

create policy "Riders see the photos of groups they may see"
  on storage.objects for select to authenticated
  using (bucket_id = 'group-photos' and private.can_see_group(private.group_photo_group(name)));

-- Only the owner, into their own folder for that group, two files at most (the photo and the one
-- replacing it), and only while their account exists.
create policy "Owners add group photos to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'group-photos'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and private.group_role(private.group_photo_group(name)) = 'owner'
    and private.my_group_photo_count(private.group_photo_group(name)) < 2
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );

create policy "Riders delete only their own group photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'group-photos' and split_part(name, '/', 1) = (select auth.uid())::text);

-- No update rule: a file is never changed or moved, only added and deleted.

-- ---------- the owner changes them ----------
-- Answers 'done'. Errors: group.not_owner (42501), group.closed, group.name, group.name_reserved,
-- group.description (22023).
create function public.edit_group(group_id uuid, name text, description text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  tidy text := regexp_replace(btrim(coalesce(edit_group.name, '')), '\s+', ' ', 'g');
  about text := nullif(btrim(coalesce(edit_group.description, '')), '');
  g public.groups%rowtype;
begin
  select * into g from public.groups x where x.id = edit_group.group_id for update;
  if private.group_role(edit_group.group_id) is distinct from 'owner' then
    raise exception 'group.not_owner' using errcode = '42501';
  end if;
  if g.status <> 'active' then
    raise exception 'group.closed' using errcode = '22023';
  end if;
  if char_length(tidy) not between 3 and 40 or tidy ~ '[[:cntrl:]]' then
    raise exception 'group.name' using errcode = '22023';
  end if;
  if tidy is distinct from g.name and private.group_name_reserved(tidy) then
    raise exception 'group.name_reserved' using errcode = '22023';
  end if;
  if char_length(about) > 280 then
    raise exception 'group.description' using errcode = '22023';
  end if;
  update public.groups x set name = tidy, description = about where x.id = g.id;
  return 'done';
end;
$$;

-- A photo the owner has just put in their folder for this group, or null to take it down.
-- Answers 'done'. Errors: group.not_owner (42501), group.closed, group.photo (22023).
create function public.set_group_photo(group_id uuid, path text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  g public.groups%rowtype;
begin
  select * into g from public.groups x where x.id = set_group_photo.group_id for update;
  if private.group_role(set_group_photo.group_id) is distinct from 'owner' then
    raise exception 'group.not_owner' using errcode = '42501';
  end if;
  if g.status <> 'active' and set_group_photo.path is not null then
    raise exception 'group.closed' using errcode = '22023';
  end if;
  if set_group_photo.path is not null and (
    private.group_photo_group(set_group_photo.path) is distinct from g.id
    or split_part(set_group_photo.path, '/', 1) <> me::text
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'group-photos' and o.name = set_group_photo.path
    )
  ) then
    raise exception 'group.photo' using errcode = '22023';
  end if;
  update public.groups x set photo_path = set_group_photo.path where x.id = g.id;
  return 'done';
end;
$$;

-- When an account goes, its photos go with it (delete-account): the groups showing one of them
-- show their initials instead.
create function private.profiles_clear_group_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.groups g set photo_path = null
  where split_part(g.photo_path, '/', 1) = old.id::text;
  return old;
end;
$$;

create trigger profiles_clear_group_photos
  before delete on public.profiles
  for each row execute function private.profiles_clear_group_photos();

-- ---------- a suspended owner can't put up a new photo ----------
-- As before (20261218235000_groups.sql), and a new group photo reaches others.
create or replace function private.refuse_if_suspended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  reaches boolean := false;
begin
  if me is null or private.may_post(me) then
    return new;
  end if;

  case tg_table_name
    when 'kin_requests' then
      reaches := new.sender_id = me and new.status = 'pending'
        and (tg_op = 'INSERT' or old.status <> 'pending' or old.created_at <> new.created_at);
    when 'kin_invites' then
      reaches := new.inviter_id = me;
    when 'kin_links' then
      reaches := me in (new.requester_id, new.addressee_id);
    when 'ride_outs' then
      reaches := new.leader_id = me
        and not (tg_op = 'UPDATE' and old.status = 'open' and new.status = 'cancelled');
    when 'ride_meeting_points' then
      reaches := true;
    when 'ride_members' then
      reaches := new.status in ('requested', 'joined')
        and (tg_op = 'INSERT' or old.status is distinct from new.status);
    when 'profiles' then
      reaches := new.id = me and (
        new.display_name is distinct from old.display_name
        or new.avatar_path is distinct from old.avatar_path
        or new.handle is distinct from old.handle
      );
    when 'groups' then
      reaches := tg_op = 'INSERT'
        or new.name is distinct from old.name
        or new.description is distinct from old.description
        or new.region is distinct from old.region
        or (new.pending_join_mode is not null
            and new.pending_join_mode is distinct from old.pending_join_mode)
        -- A new photo others see (task 9); taking one away reaches nobody.
        or (new.photo_path is not null and new.photo_path is distinct from old.photo_path);
    when 'group_members' then
      reaches := new.status in ('invited', 'requested', 'member')
        and (tg_op = 'INSERT' or old.status is distinct from new.status
             or (new.status = 'requested' and new.asked_at is distinct from old.asked_at));
    else
      reaches := true;
  end case;

  if reaches then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------- the photo in what riders read ----------
-- As before, each with the group's photo.
drop function public.find_groups(text, text);
create function public.find_groups(query text default null, in_region text default null)
returns table (
  id uuid,
  name text,
  description text,
  region text,
  members integer,
  join_mode text,
  pending_join_mode text,
  pending_from timestamptz,
  my_status text,
  photo_path text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  wanted text := lower(btrim(coalesce(find_groups.query, '')));
begin
  return query
  select g.id, g.name, g.description, g.region, private.group_member_count(g.id),
    private.join_mode_now(g),
    case when g.pending_from > now() then g.pending_join_mode end,
    case when g.pending_from > now() then g.pending_from end,
    (select private.group_status_seen(m) from public.group_members m
     where m.group_id = g.id and m.rider_id = me),
    g.photo_path
  from public.groups g
  where g.status = 'active'
    and private.join_mode_now(g) in ('anyone', 'ask')
    and (find_groups.in_region is null or g.region = find_groups.in_region)
    and (wanted = '' or strpos(lower(g.name), wanted) > 0)
    and not private.blocks_between(private.group_owner(g.id), me)
  order by private.group_member_count(g.id) desc, g.created_at desc, g.id
  limit 50;
end;
$$;

drop function public.group_page(uuid);
create function public.group_page(group_id uuid)
returns table (
  id uuid,
  name text,
  description text,
  region text,
  members integer,
  join_mode text,
  pending_join_mode text,
  pending_from timestamptz,
  status text,
  closed_reason text,
  my_status text,
  my_role text,
  ask_again_at timestamptz,
  photo_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.description, g.region, private.group_member_count(g.id),
    private.join_mode_now(g),
    case when g.pending_from > now() then g.pending_join_mode end,
    case when g.pending_from > now() then g.pending_from end,
    g.status, g.closed_reason,
    private.group_status_seen(m),
    case when m.status = 'member' then m.role end,
    case when m.withdrawn_at is not null and m.asked_at > now() - interval '30 days'
      then m.asked_at + interval '30 days' end,
    g.photo_path
  from public.groups g
  left join public.group_members m on m.group_id = g.id and m.rider_id = (select auth.uid())
  where g.id = group_page.group_id
    and (
      private.may_moderate()
      or (
        not private.blocks_between(private.group_owner(g.id), (select auth.uid()))
        and (
          private.group_status_seen(m) is not null
          or (g.status = 'active' and private.join_mode_now(g) in ('anyone', 'ask'))
        )
      )
    )
$$;

drop function public.my_groups();
create function public.my_groups()
returns table (
  id uuid,
  name text,
  description text,
  region text,
  members integer,
  join_mode text,
  pending_join_mode text,
  pending_from timestamptz,
  status text,
  closed_reason text,
  my_status text,
  my_role text,
  invited_by uuid,
  invited_by_name text,
  open_requests integer,
  photo_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.description, g.region, private.group_member_count(g.id),
    private.join_mode_now(g),
    case when g.pending_from > now() then g.pending_join_mode end,
    case when g.pending_from > now() then g.pending_from end,
    g.status, g.closed_reason,
    private.group_status_seen(m),
    case when m.status = 'member' then m.role end,
    case when shown.ok then m.invited_by end,
    case when shown.ok then inviter.display_name end,
    case when m.status = 'member' and m.role in ('owner', 'admin') then (
      select count(*)::integer from public.group_members r
      where r.group_id = g.id
        and private.group_request_open(r)
        and not private.blocks_between(r.rider_id, (select auth.uid()))
    ) end,
    g.photo_path
  from public.group_members m
  join public.groups g on g.id = m.group_id
  left join public.profiles inviter on inviter.id = m.invited_by
  cross join lateral (
    select m.status = 'invited'
      and m.invited_by is not null
      and not private.blocks_between(m.invited_by, (select auth.uid()))
      and private.can_see_profile(m.invited_by) as ok
  ) shown
  where m.rider_id = (select auth.uid())
    and private.group_status_seen(m) is not null
    and not private.blocks_between(private.group_owner(g.id), (select auth.uid()))
  order by (m.status = 'member') desc, g.name, g.id
$$;

revoke all on function public.edit_group(uuid, text, text) from public, anon;
revoke all on function public.set_group_photo(uuid, text) from public, anon;
revoke all on function private.profiles_clear_group_photos() from public, anon, authenticated;
revoke all on function public.find_groups(text, text) from public, anon;
revoke all on function public.group_page(uuid) from public, anon;
revoke all on function public.my_groups() from public, anon;
grant execute on function public.edit_group(uuid, text, text) to authenticated;
grant execute on function public.set_group_photo(uuid, text) to authenticated;
grant execute on function public.find_groups(text, text) to authenticated;
grant execute on function public.group_page(uuid) to authenticated;
grant execute on function public.my_groups() to authenticated;
