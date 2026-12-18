-- M7 task 7: groups in the app for members (RK-204, RK-223, RK-224). docs/ARCHITECTURE.md §4 and §5.
--
-- Three things the screens need from the database:
-- - whether the signed-in rider may use groups yet (16 or older and, until M13 task 3, on the
--   tester list), so Home shows the Groups row only then (no dead rows);
-- - who sent an invite, in my_groups(), only where the invited rider may see that rider anyway;
-- - Report group (RK-223), from the group's page: by a rider who may see the group, never its
--   owner, with its name and description as they were. The report is about the owner, who answers
--   for the group. Reasons for its name, description or photo, and the moderator's reset, come
--   with task 9.

-- ---------- may the rider use groups ----------
create function public.groups_open_to_me()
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
  and private.is_tester((select auth.uid()))
$$;

-- ---------- who sent an invite ----------
-- As before (20261218235000_groups.sql), and for an invite, who sent it: their id and name only
-- while the invited rider may see them and neither has blocked the other.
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
  invited_by_name text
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
    case when shown.ok then inviter.display_name end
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

-- ---------- Report group ----------
-- Answers 'sent', 'daily_limit' or 'not_found' (the group isn't there for this rider, or it is
-- their own), as the other report functions (20261218150000_reports.sql). Errors: report.reason,
-- report.note (22023).
create function public.report_group(grp uuid, reason text, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  g public.groups%rowtype;
  owner uuid;
begin
  select * into g from public.groups x where x.id = report_group.grp;
  if not found then
    return 'not_found';
  end if;
  owner := private.group_owner(g.id);
  if owner is null or owner = me or private.blocks_between(owner, me) or not (
    exists (
      select 1 from public.group_members m
      where m.group_id = g.id and m.rider_id = me and private.group_status_seen(m) is not null
    )
    or (g.status = 'active' and private.join_mode_now(g) in ('anyone', 'ask'))
  ) then
    return 'not_found';
  end if;
  return private.file_report(
    owner, 'group', g.id, report_group.reason, report_group.note,
    jsonb_build_object('group_name', g.name, 'group_description', g.description)
  );
end;
$$;

revoke all on function public.groups_open_to_me() from public, anon;
revoke all on function public.my_groups() from public, anon;
revoke all on function public.report_group(uuid, text, text) from public, anon;
grant execute on function public.groups_open_to_me() to authenticated;
grant execute on function public.my_groups() to authenticated;
grant execute on function public.report_group(uuid, text, text) to authenticated;
