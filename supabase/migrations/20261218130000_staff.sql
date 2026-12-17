-- M7 task 1: staff, the second factor and the audit log (RK-190, D24, D55). docs/ARCHITECTURE.md §4, §5.
--
-- Who is staff stands in private.staff and nowhere else. No function and no migration writes a row:
-- the project owner grants and takes away roles with SQL on the dashboard, because this repo is
-- public and must not name anyone. (The table logs both, like every admin-managed table.)
--
-- A role alone does nothing. Every rule asks private.is_admin() or private.is_moderator(), which also
-- want a session signed in with the second factor (MFA, `aal2`), so a stolen password opens no
-- admin page. The app may ask for the role without it (my_staff_role), to know whom to ask for a code.
--
-- Nothing here changes what riders see or may do.

-- ---------- who is staff ----------
create table private.staff (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'moderator')),
  granted_at timestamptz not null default now()
);

comment on table private.staff is
  'Admins and moderators (D24, D55). Rows are written with SQL on the dashboard only, never by a function or a migration.';

alter table private.staff enable row level security;
revoke all on table private.staff from public, anon, authenticated, service_role;

-- ---------- the second factor ----------
-- The session's own level, from its token: 'aal2' after a code from the authenticator app.
create function private.has_second_factor()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_second_factor() and exists (
    select 1 from private.staff s
    where s.user_id = (select auth.uid()) and s.role = 'admin'
  )
$$;

-- An admin may do what a moderator may.
create function private.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_second_factor() and exists (
    select 1 from private.staff s
    where s.user_id = (select auth.uid()) and s.role in ('admin', 'moderator')
  )
$$;

-- The caller's own role or null, whatever their session's level. It opens nothing.
create function public.my_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from private.staff s where s.user_id = (select auth.uid())
$$;

-- ---------- the audit log ----------
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- Null: SQL on the dashboard, a job, or someone whose account is gone.
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('insert', 'update', 'delete')),
  table_name text not null,
  row_id text not null,
  -- The whole row when it was made or deleted; only the changed columns when it was changed.
  before jsonb,
  after jsonb
);

comment on table public.admin_audit_log is
  'What staff changed, when and who. Written only by the trigger private.audit(); admins read it; kept 24 months; nobody changes it.';

create index admin_audit_log_at_idx on public.admin_audit_log (at desc);
create index admin_audit_log_actor_idx on public.admin_audit_log (actor_id);
create index admin_audit_log_row_idx on public.admin_audit_log (table_name, row_id);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from public, anon, authenticated, service_role;
grant select on table public.admin_audit_log to authenticated;

create policy "Admins read the audit log"
  on public.admin_audit_log
  for select
  to authenticated
  using (private.is_admin());

-- Append only, for everyone, the database owner included. Two changes get through: the account
-- behind an entry is deleted (the entry stays, without the person), and the retention job.
create function private.keep_audit_log()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.actor_id is null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  if tg_op = 'DELETE' and old.at <= now() - interval '24 months' then
    return old;
  end if;
  raise exception 'audit.append_only' using errcode = '42501';
end;
$$;

create trigger admin_audit_log_keep
  before update or delete on public.admin_audit_log
  for each row execute function private.keep_audit_log();
create trigger admin_audit_log_keep_all
  before truncate on public.admin_audit_log
  for each statement execute function private.keep_audit_log();

-- For every admin-managed table:
--   create trigger … after insert or update or delete on … for each row
--     execute function private.audit('<the primary key''s column>');
-- Unlike private.notify() it may fail the change: what can't be logged doesn't happen.
create function private.audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  was jsonb;
  becomes jsonb;
begin
  if tg_op <> 'INSERT' then
    was := to_jsonb(old);
  end if;
  if tg_op <> 'DELETE' then
    becomes := to_jsonb(new);
  end if;

  if tg_op = 'UPDATE' then
    if was = becomes then
      return null;
    end if;
    insert into public.admin_audit_log (actor_id, action, table_name, row_id, before, after)
    select (select auth.uid()), 'update', tg_table_name, becomes ->> tg_argv[0],
      jsonb_object_agg(c.key, was -> c.key), jsonb_object_agg(c.key, c.value)
    from jsonb_each(becomes) c
    where c.value is distinct from was -> c.key;
  else
    insert into public.admin_audit_log (actor_id, action, table_name, row_id, before, after)
    values (
      (select auth.uid()), lower(tg_op), tg_table_name,
      coalesce(becomes, was) ->> tg_argv[0], was, becomes
    );
  end if;
  return null;
end;
$$;

create trigger staff_audit
  after insert or update or delete on private.staff
  for each row execute function private.audit('user_id');

-- ---------- testers ----------
-- Until M13 task 3 groups and chat answer only these riders (D55): the app is public and anyone can
-- sign up. Added with SQL on the dashboard, never in a migration.
create table private.testers (
  rider_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now()
);

comment on table private.testers is
  'Riders who may use groups and chat before the beta (D55). Rows are written with SQL on the dashboard only.';

alter table private.testers enable row level security;
revoke all on table private.testers from public, anon, authenticated, service_role;

create function private.is_tester(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.testers t where t.rider_id = is_tester.rider)
$$;

-- ---------- retention ----------
create function private.delete_old_audit_log()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.admin_audit_log l where l.at <= now() - interval '24 months';
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.has_second_factor() from public, anon, authenticated;
revoke all on function private.is_admin() from public, anon, authenticated;
revoke all on function private.is_moderator() from public, anon, authenticated;
revoke all on function private.is_tester(uuid) from public, anon, authenticated;
revoke all on function private.keep_audit_log() from public, anon, authenticated;
revoke all on function private.audit() from public, anon, authenticated;
revoke all on function private.delete_old_audit_log() from public, anon, authenticated, service_role;
revoke all on function public.my_staff_role() from public, anon;
-- Read rules call these two as the signed-in rider; they only ever answer about the caller.
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_moderator() to authenticated;
grant execute on function public.my_staff_role() to authenticated;

select cron.schedule(
  'delete-old-audit-log',
  '57 3 * * *',
  'select private.delete_old_audit_log()'
);
