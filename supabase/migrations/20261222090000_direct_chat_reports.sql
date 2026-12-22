-- M7 task 13, on approval: ending a friendship doesn't take away the reporting (RK-105, RK-106,
-- RK-223; D54). docs/ARCHITECTURE.md §5.
--
-- Removing a friend or blocking them ends the chat with them at once, as before. The rider who
-- ended it (removed the friend, or blocked them, also after the friendship had ended) still reads
-- the chat for 30 days, read-only, so they can report what they received; the other rider reads
-- nothing, and a rider blocked by the other side never reads across that block. Nobody writes in
-- an ended chat. Direct messages, like the group chat's, go after 12 months and with either
-- rider's account; staff read none of them unless reported.

create table private.direct_chat_ends (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  -- Who ended it: they keep reading it for 30 days.
  rider_id uuid not null references public.profiles (id) on delete cascade,
  ended_at timestamptz not null default now(),
  primary key (conversation_id, rider_id)
);

comment on table private.direct_chat_ends is
  'Who ended a friend chat, by removing the friend or blocking them, and when: they read it 30 days more, read-only, to report it. Goes after 30 days.';

create index direct_chat_ends_rider_idx on private.direct_chat_ends (rider_id);

-- No policy: nobody but the functions.
alter table private.direct_chat_ends enable row level security;
revoke all on table private.direct_chat_ends from public, anon, authenticated, service_role;

-- Notes that a rider ended the chat with another, if they have one, and both accounts are still
-- there (an account's deletion takes the chat anyway). Never stops the change.
create function private.end_direct_chat(ender uuid, other uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into private.direct_chat_ends (conversation_id, rider_id)
  select c.id, end_direct_chat.ender
  from public.conversations c
  where c.kind = 'friend'
    and c.rider_a = least(end_direct_chat.ender, end_direct_chat.other)
    and c.rider_b = greatest(end_direct_chat.ender, end_direct_chat.other)
    and exists (select 1 from public.profiles p where p.id = end_direct_chat.ender)
    and exists (select 1 from public.profiles p where p.id = end_direct_chat.other)
  on conflict (conversation_id, rider_id) do update set ended_at = excluded.ended_at;
exception
  when others then
    raise warning 'private.end_direct_chat: not noted (%)', sqlstate;
end;
$$;

-- A friendship ends: the rider who ended it (remove_kin, block_rider) is the signed-in one.
create function private.kin_links_end_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if old.status = 'accepted' and me in (old.requester_id, old.addressee_id) then
    perform private.end_direct_chat(
      me, case when old.requester_id = me then old.addressee_id else old.requester_id end
    );
  end if;
  return null;
end;
$$;

create trigger kin_links_end_chat
  after delete on public.kin_links
  for each row execute function private.kin_links_end_chat();

-- A block, also after the friendship had ended: the blocker may report what they received.
create function private.rider_blocks_end_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.end_direct_chat(new.blocker_id, new.blocked_id);
  return null;
end;
$$;

create trigger rider_blocks_end_chat
  after insert on public.rider_blocks
  for each row execute function private.rider_blocks_end_chat();

-- Friends again: the chat is theirs as before, and what an earlier ending kept goes.
create function private.kin_links_resume_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' then
    delete from private.direct_chat_ends e
    using public.conversations c
    where e.conversation_id = c.id
      and c.kind = 'friend'
      and c.rider_a = least(new.requester_id, new.addressee_id)
      and c.rider_b = greatest(new.requester_id, new.addressee_id);
  end if;
  return null;
end;
$$;

create trigger kin_links_resume_chat
  after insert or update of status on public.kin_links
  for each row execute function private.kin_links_resume_chat();

-- Whether a rider reads an ended friend chat: they ended it within 30 days, and the other rider
-- hasn't blocked them.
create function private.reads_ended_chat(conversation uuid, reader uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.direct_chat_ends e
    join public.conversations c on c.id = e.conversation_id
    where e.conversation_id = reads_ended_chat.conversation
      and e.rider_id = reads_ended_chat.reader
      and e.ended_at > now() - interval '30 days'
      and c.kind = 'friend'
      and not exists (
        select 1 from public.rider_blocks b
        where b.blocker_id = case when c.rider_a = reads_ended_chat.reader then c.rider_b else c.rider_a end
          and b.blocked_id = reads_ended_chat.reader
      )
  )
$$;

-- As before (20261220100000_group_chat.sql), and an ended friend chat for the rider who ended it.
create or replace function private.can_read_conversation(conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = can_read_conversation.conversation
      and (
        (c.kind = 'group' and private.is_group_member(c.group_id))
        or (
          c.kind = 'friend'
          and (select auth.uid()) in (c.rider_a, c.rider_b)
          and (
            (private.are_kin(c.rider_a, c.rider_b) and not private.blocks_between(c.rider_a, c.rider_b))
            or private.reads_ended_chat(c.id, (select auth.uid()))
          )
        )
      )
  )
$$;

-- As before, and in an ended friend chat its ender also reads a rider they blocked.
create or replace function private.can_read_message(conversation uuid, sender uuid, at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_conversation(can_read_message.conversation)
    and can_read_message.at >= coalesce(private.reads_since(can_read_message.conversation), 'infinity')
    and (
      not private.blocks_between(can_read_message.sender, (select auth.uid()))
      or private.reads_ended_chat(can_read_message.conversation, (select auth.uid()))
    )
$$;

-- As before (20261220100000_group_chat.sql), with the same exception as can_read_message.
create or replace function public.conversation_messages(conversation uuid, before bigint default null, page integer default 50)
returns table (
  id bigint,
  sender_id uuid,
  display_name text,
  avatar_path text,
  body text,
  created_at timestamptz,
  deleted_by text,
  mine boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with reader as (
    select private.reads_since(conversation_messages.conversation) as since,
      private.reads_ended_chat(conversation_messages.conversation, (select auth.uid())) as ender
    where private.can_read_conversation(conversation_messages.conversation)
  )
  select x.id, x.sender_id, p.display_name,
    case when private.can_see_profile(p.id) then p.avatar_path end,
    x.body, x.created_at, x.deleted_by, x.sender_id = (select auth.uid())
  from reader
  join public.messages x
    on x.conversation_id = conversation_messages.conversation and x.created_at >= reader.since
  join public.profiles p on p.id = x.sender_id
  where (conversation_messages.before is null or x.id < conversation_messages.before)
    and (reader.ender or not private.blocks_between(x.sender_id, (select auth.uid())))
  order by x.id desc
  limit least(greatest(coalesce(conversation_messages.page, 50), 1), 100)
$$;

-- As before, and what ended chats keep is forgotten after 30 days. Answers the messages deleted.
create or replace function private.delete_old_messages()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  gone integer;
begin
  delete from public.messages x where x.created_at < now() - interval '12 months';
  get diagnostics gone = row_count;
  delete from private.direct_chat_ends e where e.ended_at <= now() - interval '30 days';
  return gone;
end;
$$;

revoke all on function private.end_direct_chat(uuid, uuid) from public, anon, authenticated;
revoke all on function private.kin_links_end_chat() from public, anon, authenticated;
revoke all on function private.rider_blocks_end_chat() from public, anon, authenticated;
revoke all on function private.kin_links_resume_chat() from public, anon, authenticated;
revoke all on function private.reads_ended_chat(uuid, uuid) from public, anon, authenticated;
