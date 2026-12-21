-- M7 task 13: direct messages between friends (RK-105, RK-247; D54, D55). docs/ARCHITECTURE.md §4
-- and §5.
--
-- Two riders write to each other only while they are friends, neither has blocked the other, and
-- both have Direct messages on (Settings › Privacy; on unless the rider turns it off). The database
-- checks all of it on every message, whatever the app sends. Removing the friendship or a block
-- ends the chat for both at once (they read it no more, as before); Direct messages off on either
-- side leaves it readable but closed for writing. Until M13 task 3 both riders also need the
-- tester list and 16 or older, as all of groups and chat (D55).
--
-- The rest is the group chat's: the same limits, deleting, reporting, muting, pushes (here under
-- the Friends switch: "New messages from Anna", never the text) and the riding summary. A
-- moderator's removal of a direct message tells its writer with its own notices, naming the
-- friend, since there is no group to name.

-- ---------- the switch ----------
-- Read by its rider through my_profile() only: nobody else reads the column. Others learn only
-- what can_message() answers a friend.
alter table public.profiles add column direct_messages boolean not null default true;
grant update (direct_messages) on table public.profiles to authenticated;

-- ---------- the rule ----------
-- Whether a and b may write to each other: friends, no block either way, Direct messages on for
-- both, and both on the tester list and 16 or older (D55).
create function private.may_message(a uuid, b uuid)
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
        and private.is_tester(p.id)
    ) = 2
$$;

-- For a friend's screen: whether Message is offered. False for anyone who isn't a friend, so it
-- tells a stranger nothing.
create function public.can_message(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.may_message((select auth.uid()), can_message.rider)
$$;

-- Message on a friend's screen: the chat of the two, made the first time. Answers its id. Errors:
-- group.age, group.testers_only, chat.unavailable (42501).
create function public.open_direct_chat(rider uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  chat uuid;
begin
  if not private.may_message(me, open_direct_chat.rider) then
    raise exception 'chat.unavailable' using errcode = '42501';
  end if;
  insert into public.conversations (kind, rider_a, rider_b)
  values ('friend', least(me, open_direct_chat.rider), greatest(me, open_direct_chat.rider))
  on conflict (rider_a, rider_b) do nothing;
  select c.id into chat from public.conversations c
  where c.rider_a = least(me, open_direct_chat.rider) and c.rider_b = greatest(me, open_direct_chat.rider);
  return chat;
end;
$$;

-- ---------- writing ----------
-- As before (20261220100000_group_chat.sql), and a friend chat while its two riders may message.
create or replace function public.send_message(conversation uuid, body text)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  -- Line breaks and tabs are kept; other control characters are refused.
  tidy text := btrim(replace(coalesce(send_message.body, ''), E'\r\n', E'\n'), E' \n\t');
  new_message bigint;
  someone uuid;
begin
  if char_length(tidy) not between 1 and 1000 or translate(tidy, E'\n\t', '') ~ '[[:cntrl:]]' then
    raise exception 'chat.body' using errcode = '22023';
  end if;
  -- One message at a time per sender, so two at once can't both pass the limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chat:' || me::text, 0));
  if not exists (
    select 1 from public.conversations c
    where c.id = send_message.conversation
      and (c.kind = 'group' or (c.kind = 'friend' and private.may_message(c.rider_a, c.rider_b)))
  ) or not private.can_read_conversation(send_message.conversation) then
    raise exception 'chat.unavailable' using errcode = '42501';
  end if;
  if (
    select count(*) from public.messages x
    where x.sender_id = me and x.created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'chat.too_fast' using errcode = '22023';
  end if;
  if (
    select count(*) from public.messages x
    where x.sender_id = me and x.created_at > now() - interval '24 hours'
  ) >= 300 then
    raise exception 'chat.daily_limit' using errcode = '22023';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (send_message.conversation, me, tidy)
  returning id into new_message;
  update public.conversations c set last_message_at = now() where c.id = send_message.conversation;
  insert into public.conversation_reads (conversation_id, rider_id, last_read_at)
  values (send_message.conversation, me, now())
  on conflict (conversation_id, rider_id) do update set last_read_at = excluded.last_read_at;

  for someone in select private.chat_listeners(send_message.conversation, me) loop
    perform private.chat_signal(someone);
  end loop;
  return new_message;
end;
$$;

-- ---------- the chat list ----------
-- As before (20261220120000_chat_list.sql), and for a friend chat the friend's id, and whether the
-- rider may write in each chat now (a friend chat stays readable when either turned Direct
-- messages off, closed for writing).
drop function public.my_conversations();
create function public.my_conversations()
returns table (
  id uuid,
  kind text,
  group_id uuid,
  rider_id uuid,
  title text,
  photo_path text,
  last_at timestamptz,
  last_body text,
  last_sender text,
  last_mine boolean,
  my_role text,
  unread integer,
  muted boolean,
  can_write boolean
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
  select c.id, c.kind, c.group_id, p.id, coalesce(g.name, p.display_name),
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
    coalesce(r.muted, false),
    c.kind = 'group' or private.may_message(c.rider_a, c.rider_b)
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

-- ---------- pushes ----------
-- As before (20261221100000_chat_push.sql), and a friend chat: its two riders while they are
-- friends without a block.
create or replace function private.reads_chat(conversation uuid, rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    join public.groups g on g.id = c.group_id
    join public.group_members m on m.group_id = c.group_id
    where c.id = reads_chat.conversation
      and c.kind = 'group'
      and g.status = 'active'
      and m.rider_id = reads_chat.rider
      and m.status = 'member'
      and not private.blocks_between(private.group_owner(c.group_id), reads_chat.rider)
  ) or exists (
    select 1 from public.conversations c
    where c.id = reads_chat.conversation
      and c.kind = 'friend'
      and reads_chat.rider in (c.rider_a, c.rider_b)
      and private.are_kin(c.rider_a, c.rider_b)
      and not private.blocks_between(c.rider_a, c.rider_b)
  )
$$;

-- As before, and a friend chat's messages follow the Friends switch, a group's the Groups switch.
create or replace function private.chat_push_wanted(conversation uuid, rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.reads_chat(chat_push_wanted.conversation, chat_push_wanted.rider)
    and exists (select 1 from public.push_subscriptions p where p.rider_id = chat_push_wanted.rider)
    and private.wants_push(
      chat_push_wanted.rider,
      case
        when (select c.kind from public.conversations c where c.id = chat_push_wanted.conversation) = 'friend'
          then 'friend_message'
        else 'group_message'
      end
    )
    and not coalesce(
      (
        select r.muted from public.conversation_reads r
        where r.conversation_id = chat_push_wanted.conversation and r.rider_id = chat_push_wanted.rider
      ),
      false
    )
$$;

-- Replaced: also the chat's kind, and for a friend chat the friend's name as its title ("New
-- messages from Anna"). Never a message.
drop function public.push_chat_job(uuid);
create function public.push_chat_job(batch uuid)
returns table (
  endpoint text,
  p256dh text,
  auth text,
  language text,
  conversation_id uuid,
  kind text,
  title text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.endpoint, p.p256dh, p.auth, p.language, s.conversation_id, c.kind,
    coalesce(g.name, f.display_name)
  from private.chat_pushes s
  join public.conversations c on c.id = s.conversation_id
  left join public.groups g on g.id = c.group_id
  left join public.profiles f
    on c.kind = 'friend' and f.id = case when c.rider_a = s.rider_id then c.rider_b else c.rider_a end
  join public.push_subscriptions p on p.rider_id = s.rider_id
  where s.batch = push_chat_job.batch
    and s.pushed_at > now() - interval '10 minutes'
    and private.chat_push_wanted(s.conversation_id, s.rider_id)
    and not private.holds_pushes(s.rider_id)
$$;

-- ---------- a moderator's removal of a direct message ----------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined', 'group_ride',
  'group_reset', 'group_reset_kept', 'group_reset_restored',
  'report_actioned', 'report_dismissed',
  'message_removed', 'message_removed_kept', 'message_restored',
  'direct_message_removed', 'direct_message_removed_kept', 'direct_message_restored'
));

-- As before (20261221120000_message_removals.sql), and the notices about a direct message, always
-- pushed like the group chat's.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind like 'report\_%' or wants_push.kind like 'group\_reset%'
    or wants_push.kind = 'group_opening' or wants_push.kind like 'message\_%'
    or wants_push.kind like 'direct\_message\_%' or coalesce(
    (
      select case
        when wants_push.kind like 'friend\_%' then p.friends
        when wants_push.kind like 'group\_%' then p.groups
        else p.ride_outs
      end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- As before: a group chat's notice names the group and opens its chat. A direct message's names
-- the friend (its actor, so a block hides it) and opens the chat with them.
create or replace function private.notify_removal(message bigint, kind text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  writer uuid;
  c public.conversations%rowtype;
begin
  select x.sender_id into writer from public.messages x where x.id = notify_removal.message;
  select k.* into c
  from public.conversations k
  join public.messages x on x.conversation_id = k.id
  where x.id = notify_removal.message;
  if writer is null then
    return;
  end if;
  if c.kind = 'friend' then
    insert into public.notifications (rider_id, kind, actor_id)
    values (
      writer, 'direct_' || notify_removal.kind,
      case when c.rider_a = writer then c.rider_b else c.rider_a end
    );
  else
    insert into public.notifications (rider_id, kind, group_id, destination_name)
    values (
      writer, notify_removal.kind, c.group_id,
      left((select g.name from public.groups g where g.id = c.group_id), 80)
    );
  end if;
  perform private.inbox_signal(writer);
exception
  when others then
    raise warning 'private.notify_removal: % not written (%)', notify_removal.kind, sqlstate;
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.may_message(uuid, uuid) from public, anon, authenticated;
revoke all on function public.can_message(uuid) from public, anon;
revoke all on function public.open_direct_chat(uuid) from public, anon;
revoke all on function public.my_conversations() from public, anon;
revoke all on function public.push_chat_job(uuid) from public, anon, authenticated;
grant execute on function public.can_message(uuid) to authenticated;
grant execute on function public.open_direct_chat(uuid) to authenticated;
grant execute on function public.my_conversations() to authenticated;
grant execute on function public.push_chat_job(uuid) to service_role;
