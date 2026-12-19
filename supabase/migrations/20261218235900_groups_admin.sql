-- M7 task 8: groups for owners and admins (RK-222). docs/ARCHITECTURE.md §4 and §5.
--
-- The functions owners and admins need are there since task 6 (answer_join_request, invite_to_group,
-- remove_from_group, set_group_role, hand_over_group, set_join_mode). This adds who is told:
-- - an invite tells the invited rider, naming who sent it (group_invite);
-- - a request tells the group's owner and admins, naming the rider (group_request), unless the
--   rider is banned: their request still reaches nobody (D71);
-- - a request let in tells the rider (group_joined); joining by themselves doesn't.
-- Declining, removing and banning tell nobody. Each entry stands only while it is still true, and
-- comes as a push under Settings › Notifications › Groups. And my_groups() counts the requests
-- waiting for an owner or admin, for Home and the group list.

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined',
  'report_actioned', 'report_dismissed'
));

-- One group entry naming a rider (actor), or none. Never across a block, never about oneself; the
-- same news again replaces the last.
create function private.notify_group_from(rider uuid, kind text, grp uuid, actor uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if notify_group_from.rider is null or notify_group_from.rider = notify_group_from.actor then
    return;
  end if;
  if notify_group_from.actor is not null
     and private.blocks_between(notify_group_from.rider, notify_group_from.actor) then
    return;
  end if;
  delete from public.notifications n
  where n.rider_id = notify_group_from.rider
    and n.kind = notify_group_from.kind
    and n.group_id = notify_group_from.grp
    and n.actor_id is not distinct from notify_group_from.actor;
  insert into public.notifications (rider_id, kind, actor_id, group_id, destination_name)
  select notify_group_from.rider, notify_group_from.kind, notify_group_from.actor, g.id, left(g.name, 80)
  from public.groups g where g.id = notify_group_from.grp;
  perform private.inbox_signal(notify_group_from.rider);
exception
  when others then
    raise warning 'private.notify_group_from: % not written (%)', notify_group_from.kind, sqlstate;
end;
$$;

create function private.group_members_tell()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  someone uuid;
begin
  -- An invite: the invited rider, from whoever sent it.
  if new.status = 'invited' and (tg_op = 'INSERT' or old.status is distinct from 'invited') then
    perform private.notify_group_from(new.rider_id, 'group_invite', new.group_id, new.invited_by);
  end if;
  -- A request, new or asked again: the owner and admins. A banned rider's stays 'banned' and
  -- reaches nobody; a declined one asked again changes nothing, so it isn't told either.
  if new.status = 'requested' and new.withdrawn_at is null and new.asked_at is not null and (
    tg_op = 'INSERT'
    or old.status is distinct from 'requested'
    or old.asked_at is distinct from new.asked_at
    or old.withdrawn_at is not null
  ) then
    for someone in
      select a.rider_id from public.group_members a
      where a.group_id = new.group_id and a.status = 'member' and a.role in ('owner', 'admin')
    loop
      perform private.notify_group_from(someone, 'group_request', new.group_id, new.rider_id);
    end loop;
  end if;
  -- A request let in: the rider, unless they joined by themselves.
  if tg_op = 'UPDATE' and old.status = 'requested' and new.status = 'member'
     and new.rider_id is distinct from (select auth.uid()) then
    perform private.notify_group_from(new.rider_id, 'group_joined', new.group_id, null);
  end if;
  return null;
end;
$$;

create trigger group_members_tell
  after insert or update on public.group_members
  for each row execute function private.group_members_tell();

-- As before (20261218235000_groups.sql), and the three new kinds stand only while still true.
create or replace function private.notification_stands(entry public.notifications)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    entry.created_at > now() - interval '30 days'
    and (entry.actor_id is null or not private.blocks_between(entry.rider_id, entry.actor_id))
    and case entry.kind
      when 'friend_request' then exists (
        select 1 from public.kin_requests q
        where q.sender_id = entry.actor_id
          and q.recipient_id = entry.rider_id
          and q.status = 'pending'
          and q.created_at > now() - interval '30 days'
      )
      when 'friend_accepted' then private.are_kin(entry.rider_id, entry.actor_id)
      when 'ride_request' then exists (
        select 1
        from public.ride_members m
        join public.ride_outs r on r.id = m.ride_out_id
        where m.ride_out_id = entry.ride_out_id
          and m.user_id = entry.actor_id
          and m.status = 'requested'
          and r.status = 'open'
          and r.departs_at > now()
      )
      when 'staff_report_new' then exists (select 1 from private.staff s where s.user_id = entry.rider_id)
      when 'staff_review_asked' then exists (select 1 from private.staff s where s.user_id = entry.rider_id)
      when 'group_opening' then exists (
        select 1
        from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'member'
          and g.status = 'active'
          and g.pending_join_mode is not null
      )
      when 'group_invite' then exists (
        select 1
        from public.group_members m
        join public.groups g on g.id = m.group_id
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'invited'
          and g.status = 'active'
      )
      when 'group_request' then exists (
        select 1 from public.group_members m
        where m.group_id = entry.group_id
          and m.rider_id = entry.actor_id
          and private.group_request_open(m)
      ) and exists (
        select 1 from public.group_members a
        where a.group_id = entry.group_id
          and a.rider_id = entry.rider_id
          and a.status = 'member'
          and a.role in ('owner', 'admin')
      )
      when 'group_joined' then exists (
        select 1 from public.group_members m
        where m.group_id = entry.group_id
          and m.rider_id = entry.rider_id
          and m.status = 'member'
      )
      else true
    end
$$;

-- As before (20261218235500_groups_app.sql), and for an owner or admin, how many requests wait,
-- leaving out riders on either side of a block with them (as the member list does).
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
  open_requests integer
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
    ) end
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

revoke all on function private.notify_group_from(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.group_members_tell() from public, anon, authenticated;
revoke all on function private.notification_stands(public.notifications) from public, anon, authenticated;
revoke all on function public.my_groups() from public, anon;
grant execute on function public.my_groups() to authenticated;
