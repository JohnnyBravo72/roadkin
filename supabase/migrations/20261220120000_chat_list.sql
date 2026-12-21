-- M7 task 12, part 1: the chat list's rows (RK-205; DESIGN.md, Chat). docs/ARCHITECTURE.md §5.
--
-- Home › Chat lists the rider's chats with the group's photo, the last line the rider may read
-- (who wrote it, or that it was deleted) and its time, as DESIGN.md asks. The last line follows the
-- same rules as the chat itself: since the rider joined, never from across a block. So the list is
-- ordered by that line's time, not the chat's: a blocked rider's new message doesn't move it.
-- With the rider's role in the group, so the chat offers owners and admins Delete on any message.

drop function public.my_conversations();

create function public.my_conversations()
returns table (
  id uuid,
  kind text,
  group_id uuid,
  title text,
  photo_path text,
  last_at timestamptz,
  last_body text,
  last_sender text,
  last_mine boolean,
  my_role text,
  unread integer,
  muted boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select c.* from public.conversations c
    join public.group_members m on m.group_id = c.group_id
    where m.rider_id = (select auth.uid()) and m.status = 'member'
    union all
    select c.* from public.conversations c
    where c.kind = 'friend' and (select auth.uid()) in (c.rider_a, c.rider_b)
  )
  select c.id, c.kind, c.group_id, coalesce(g.name, p.display_name),
    case when c.kind = 'group' then g.photo_path else p.avatar_path end,
    last.created_at, last.body, last.display_name, last.sender_id = (select auth.uid()),
    private.group_role(c.group_id),
    (
      select count(*)::integer from public.messages x
      where x.conversation_id = c.id
        and x.deleted_at is null
        and x.sender_id <> (select auth.uid())
        and x.created_at > greatest(
          coalesce(r.last_read_at, '-infinity'::timestamptz),
          coalesce(private.reads_since(c.id), 'infinity'::timestamptz)
        )
        and not private.blocks_between(x.sender_id, (select auth.uid()))
    ),
    coalesce(r.muted, false)
  from mine c
  left join public.groups g on g.id = c.group_id
  left join public.profiles p
    on p.id = case when c.rider_a = (select auth.uid()) then c.rider_b else c.rider_a end
  left join public.conversation_reads r on r.conversation_id = c.id and r.rider_id = (select auth.uid())
  left join lateral (
    select x.created_at, x.body, x.sender_id, s.display_name
    from public.messages x
    join public.profiles s on s.id = x.sender_id
    where x.conversation_id = c.id
      and x.created_at >= coalesce(private.reads_since(c.id), 'infinity'::timestamptz)
      and not private.blocks_between(x.sender_id, (select auth.uid()))
    order by x.id desc
    limit 1
  ) last on true
  where private.can_read_conversation(c.id)
  order by last.created_at desc nulls last, c.id
$$;

revoke all on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;
