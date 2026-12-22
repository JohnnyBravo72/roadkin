-- Groups and chat open to every signed-in rider who is 16 or older (the project owner's OK of 22 Dec
-- 2026, replacing D55's tester list). docs/ARCHITECTURE.md §5.
--
-- An admin turns it on and off in the admin area ("Groups and chat open to everyone"); it starts on.
-- While it is off, the tester list works as before. 16 or older stays a must either way, and so does
-- everything else: blocks and reports, direct messages only between friends, staff reading only
-- what was reported, the 12-month deletion.

-- ---------- the switch ----------
create table private.app_switches (
  key text primary key check (key in ('groups_for_everyone')),
  is_on boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

comment on table private.app_switches is
  'App-wide switches an admin turns on and off (set_groups_for_everyone). In the audit log.';

alter table private.app_switches enable row level security;
revoke all on table private.app_switches from public, anon, authenticated, service_role;
-- No policy: only the functions below, with their owner's rights, read or write it.

-- It starts on (the owner's word). Set here before the audit log watches: every change after this
-- is an admin's, and is logged.
insert into private.app_switches (key, is_on) values ('groups_for_everyone', true);

create trigger app_switches_audit
  after insert or update or delete on private.app_switches
  for each row execute function private.audit('key');

-- Whether groups and chat are open to a rider (16 or older is checked where it is needed): open to
-- everyone, or the rider is on the tester list. A missing switch counts as off.
create function private.groups_open_to(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.is_on from private.app_switches s where s.key = 'groups_for_everyone'),
    false
  ) or private.is_tester(groups_open_to.rider)
$$;

-- For the admin area: whether the switch is on. Errors: admin.forbidden (42501).
create function public.groups_for_everyone()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  return coalesce(
    (select s.is_on from private.app_switches s where s.key = 'groups_for_everyone'),
    false
  );
end;
$$;

-- An admin (with the second factor) opens groups and chat to everyone, or back to the tester list.
-- Answers whether it is on now. Errors: admin.forbidden (42501).
create function public.set_groups_for_everyone(is_on boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  insert into private.app_switches (key, is_on, updated_at, updated_by)
  values ('groups_for_everyone', coalesce(set_groups_for_everyone.is_on, false), now(), (select auth.uid()))
  on conflict (key) do update
  set is_on = excluded.is_on, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return coalesce(set_groups_for_everyone.is_on, false);
end;
$$;

-- ---------- where the tester list was asked ----------
-- As before (20261218235000_groups.sql): 16 or older, and groups open to the rider.
create or replace function private.group_rider()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if not exists (select 1 from public.profiles p where p.id = me and p.age_confirmed_at is not null) then
    raise exception 'group.age' using errcode = '42501';
  end if;
  if not private.groups_open_to(me) then
    raise exception 'group.testers_only' using errcode = '42501';
  end if;
  return me;
end;
$$;

-- As before (20261218235500_groups_app.sql): Home's Groups and Chat rows.
create or replace function public.groups_open_to_me()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.age_confirmed_at is not null
  )
  and private.groups_open_to((select auth.uid()))
$$;

-- As before (20261221140000_direct_messages.sql), with groups open to both instead of both testers.
create or replace function private.may_message(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select may_message.a is not null
    and may_message.b is not null
    and may_message.a <> may_message.b
    and private.are_kin(may_message.a, may_message.b)
    and not private.blocks_between(may_message.a, may_message.b)
    and (
      select count(*) from public.profiles p
      where p.id in (may_message.a, may_message.b)
        and p.direct_messages
        and p.age_confirmed_at is not null
        and private.groups_open_to(p.id)
    ) = 2
$$;

-- As before (20261218235000_groups.sql), with the invited rider's groups open instead of a tester.
create or replace function public.invite_to_group(group_id uuid, rider uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  g public.groups%rowtype;
  my_role text;
  theirs public.group_members%rowtype;
begin
  perform private.lock_group_rider(me);
  perform 1 from public.groups x where x.id = invite_to_group.group_id for update;
  perform private.settle_join_mode(invite_to_group.group_id);
  select * into g from public.groups x where x.id = invite_to_group.group_id;
  my_role := private.group_role(invite_to_group.group_id);
  if my_role is null then
    raise exception 'group.not_member' using errcode = '42501';
  end if;
  if g.status <> 'active' then
    raise exception 'group.closed' using errcode = '22023';
  end if;
  if my_role = 'member' and g.join_mode = 'invite' then
    raise exception 'group.not_allowed' using errcode = '42501';
  end if;

  if invite_to_group.rider is null or invite_to_group.rider = me
     or not private.are_kin(me, invite_to_group.rider)
     or private.blocks_between(private.group_owner(g.id), invite_to_group.rider)
     or not private.groups_open_to(invite_to_group.rider)
     or not exists (
       select 1 from public.profiles p
       where p.id = invite_to_group.rider and p.age_confirmed_at is not null
     ) then
    return 'unavailable';
  end if;

  select * into theirs from public.group_members m
  where m.group_id = g.id and m.rider_id = invite_to_group.rider;
  if found then
    if theirs.status = 'member' then
      return 'already_member';
    elsif theirs.status = 'invited' then
      return 'invited';
    elsif theirs.status = 'banned' then
      return 'unavailable';
    elsif private.group_status_seen(theirs) = 'requested' then
      return 'asked';
    end if;
  end if;

  if (
    select count(*) from public.group_members m
    where m.invited_by = me and m.created_at > now() - interval '24 hours'
  ) >= 20 then
    return 'daily_limit';
  end if;
  if private.group_member_count(g.id) >= 100 then
    return 'full';
  end if;

  insert into public.group_members (group_id, rider_id, role, status, invited_by, created_at)
  values (g.id, invite_to_group.rider, 'member', 'invited', me, now())
  on conflict on constraint group_members_pkey do update
  set status = 'invited', role = 'member', invited_by = me, joined_at = null, asked_at = null,
      withdrawn_at = null, created_at = now();
  return 'invited';
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.groups_open_to(uuid) from public, anon, authenticated;
revoke all on function public.groups_for_everyone() from public, anon;
revoke all on function public.set_groups_for_everyone(boolean) from public, anon;
grant execute on function public.groups_for_everyone() to authenticated;
grant execute on function public.set_groups_for_everyone(boolean) to authenticated;
