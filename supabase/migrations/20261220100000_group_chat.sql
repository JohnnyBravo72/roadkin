-- M7 task 11: group chat in the database (RK-205; D54). docs/ARCHITECTURE.md §4 and §5.
--
-- Every group has one conversation, made with the group. Its members read it from the moment they
-- joined, never a message from a rider on either side of a block with them, and only while they
-- are members: leaving, removal, a ban, a block with the owner or the group closing ends it at
-- once. Text only, 1 to 1 000 characters; 10 messages a minute and 300 a day; the sender deletes
-- their own, a group's owner and admins any in it. Reporting a message copies it and the five
-- before it into the report: staff read nothing else of any chat. Messages are kept 12 months and
-- go with the sender's account. Live updates are an empty private broadcast, event "chat", on each
-- reader's own topic, never across a block with the sender; no message table is in the Realtime
-- publication and no message text goes anywhere but these tables. Direct messages between friends
-- use the same tables from task 13 ('friend'); notifications without the text come with task 12.
-- Until M13 task 3, writing needs 16 or older and the tester list, as all of groups (D55).

-- ---------- tables ----------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('group', 'friend')),
  group_id uuid unique references public.groups (id) on delete cascade,
  -- A friend chat's two riders, in order (task 13).
  rider_a uuid references public.profiles (id) on delete cascade,
  rider_b uuid references public.profiles (id) on delete cascade,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'group') = (group_id is not null)),
  check ((kind = 'friend') = (rider_a is not null and rider_b is not null)),
  check (rider_a is null or rider_a < rider_b),
  unique (rider_a, rider_b)
);

comment on table public.conversations is
  'Chats (D54): a group''s, made with the group; from task 13, two friends''. Read by private.can_read_conversation; written only by the functions.';

create index conversations_rider_b_idx on public.conversations (rider_b);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  -- Emptied when the message is deleted.
  body text check (body is null or char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text check (deleted_by in ('sender', 'group_admin', 'moderator')),
  check ((deleted_at is null) = (deleted_by is null)),
  check ((deleted_at is null) = (body is not null))
);

comment on table public.messages is
  'Chat messages (D54). Kept 12 months; go with the sender''s account. Read through private.can_read_message; written only by the functions.';

create index messages_conversation_idx on public.messages (conversation_id, id desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);
create index messages_created_idx on public.messages (created_at);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz,
  muted boolean not null default false,
  primary key (conversation_id, rider_id)
);

comment on table public.conversation_reads is
  'Where a rider has read up to in a chat, and whether it is muted. The rider''s own only; nobody sees another''s (no read receipts).';

create index conversation_reads_rider_idx on public.conversation_reads (rider_id);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;
revoke all on table public.conversations from public, anon, authenticated, service_role;
revoke all on table public.messages from public, anon, authenticated, service_role;
revoke all on table public.conversation_reads from public, anon, authenticated, service_role;
grant select on table public.conversations to authenticated;
grant select on table public.messages to authenticated;
grant select on table public.conversation_reads to authenticated;

-- ---------- who reads ----------
-- A group's conversation: its members (private.is_group_member: active, no block with the owner).
-- A friend chat: its two riders while they are friends and neither has blocked the other.
create function private.can_read_conversation(conversation uuid)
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
          and private.are_kin(c.rider_a, c.rider_b)
          and not private.blocks_between(c.rider_a, c.rider_b)
        )
      )
  )
$$;

-- From when the signed-in rider reads a conversation: a group's, from when they joined it.
create function private.reads_since(conversation uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when c.kind = 'group' then (
      select m.joined_at from public.group_members m
      where m.group_id = c.group_id and m.rider_id = (select auth.uid()) and m.status = 'member'
    )
    else '-infinity'::timestamptz
  end
  from public.conversations c
  where c.id = reads_since.conversation
$$;

-- One message, for the signed-in rider: a reader of its conversation, written since they read it,
-- and never across a block with its sender, either way.
create function private.can_read_message(conversation uuid, sender uuid, at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_conversation(can_read_message.conversation)
    and can_read_message.at >= coalesce(private.reads_since(can_read_message.conversation), 'infinity')
    and not private.blocks_between(can_read_message.sender, (select auth.uid()))
$$;

create policy "Readers see their conversations"
  on public.conversations for select to authenticated
  using (private.can_read_conversation(id));

create policy "Readers see the messages they may read"
  on public.messages for select to authenticated
  using (private.can_read_message(conversation_id, sender_id, created_at));

create policy "Riders see their own reading"
  on public.conversation_reads for select to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- a group's conversation, made with the group ----------
create function private.groups_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations (kind, group_id) values ('group', new.id);
  return null;
end;
$$;

create trigger groups_conversation
  after insert on public.groups
  for each row execute function private.groups_conversation();

insert into public.conversations (kind, group_id)
select 'group', g.id from public.groups g
on conflict (group_id) do nothing;

-- ---------- live: an empty "ask again" ----------
-- Who hears that a conversation changed: its readers but the one who changed it, never across a
-- block with them.
create function private.chat_listeners(conversation uuid, who uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.rider_id
  from public.conversations c
  join public.group_members m on m.group_id = c.group_id and m.status = 'member'
  join public.groups g on g.id = c.group_id
  where c.id = chat_listeners.conversation
    and c.kind = 'group'
    and g.status = 'active'
    and m.rider_id <> chat_listeners.who
    and not private.blocks_between(m.rider_id, chat_listeners.who)
    and not private.blocks_between(private.group_owner(c.group_id), m.rider_id)
  union all
  select r
  from public.conversations c
  cross join lateral unnest(array[c.rider_a, c.rider_b]) r
  where c.id = chat_listeners.conversation
    and c.kind = 'friend'
    and r <> chat_listeners.who
    and private.are_kin(c.rider_a, c.rider_b)
    and not private.blocks_between(c.rider_a, c.rider_b)
$$;

-- An empty private broadcast on the rider's own topic. Never fails the change.
create function private.chat_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if chat_signal.rider is not null then
    perform realtime.send('{}'::jsonb, 'chat', private.rider_topic(chat_signal.rider), true);
  end if;
end;
$$;

-- ---------- writing ----------
-- Answers the new message's id. Errors: group.age, group.testers_only, chat.unavailable (42501),
-- chat.body, chat.too_fast, chat.daily_limit (22023), account.suspended (42501, the trigger).
create function public.send_message(conversation uuid, body text)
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
  -- Group chats only until direct messages come (task 13), which add their own checks here.
  if not exists (
    select 1 from public.conversations c where c.id = send_message.conversation and c.kind = 'group'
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

-- The sender deletes their own message; a group's owner and admins any in it. The text goes; the
-- message stays as "deleted". Answers 'deleted' or 'not_found' (gone, deleted already, or not
-- theirs to delete).
create function public.delete_message(message bigint)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  m public.messages%rowtype;
  c public.conversations%rowtype;
  by_whom text;
  someone uuid;
begin
  select * into m from public.messages x where x.id = delete_message.message for update;
  if not found or m.deleted_at is not null then
    return 'not_found';
  end if;
  select * into c from public.conversations x where x.id = m.conversation_id;
  if m.sender_id = me then
    by_whom := 'sender';
  elsif c.kind = 'group' and private.group_role(c.group_id) in ('owner', 'admin') then
    by_whom := 'group_admin';
  else
    return 'not_found';
  end if;
  update public.messages x set body = null, deleted_at = now(), deleted_by = by_whom where x.id = m.id;
  for someone in select private.chat_listeners(m.conversation_id, me) loop
    perform private.chat_signal(someone);
  end loop;
  return 'deleted';
end;
$$;

-- Read up to now. Nobody else learns of it (no read receipts).
create function public.mark_read(conversation uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can_read_conversation(mark_read.conversation) then
    return;
  end if;
  insert into public.conversation_reads (conversation_id, rider_id, last_read_at)
  values (mark_read.conversation, private.current_rider(), now())
  on conflict (conversation_id, rider_id) do update set last_read_at = excluded.last_read_at;
end;
$$;

-- Mute or unmute a conversation (its notifications, task 12). Answers whether it is muted now.
create function public.mute_conversation(conversation uuid, muted boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can_read_conversation(mute_conversation.conversation) then
    return false;
  end if;
  insert into public.conversation_reads (conversation_id, rider_id, muted)
  values (mute_conversation.conversation, private.current_rider(), coalesce(mute_conversation.muted, false))
  on conflict (conversation_id, rider_id) do update set muted = excluded.muted;
  return coalesce(mute_conversation.muted, false);
end;
$$;

-- ---------- reading ----------
-- The rider's conversations, the latest first, with what is unread (others' messages since they
-- last read or joined, never across a block) and whether muted.
create function public.my_conversations()
returns table (
  id uuid,
  kind text,
  group_id uuid,
  title text,
  last_message_at timestamptz,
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
  select c.id, c.kind, c.group_id, coalesce(g.name, p.display_name), c.last_message_at,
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
  where private.can_read_conversation(c.id)
  order by c.last_message_at desc nulls last, c.id
$$;

-- A page of a conversation, newest first: up to "page" messages (at most 100) older than the
-- message "before". A deleted message keeps its place, without its text. Nothing for a rider who
-- may not read the conversation.
create function public.conversation_messages(conversation uuid, before bigint default null, page integer default 50)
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
    select private.reads_since(conversation_messages.conversation) as since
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
    and not private.blocks_between(x.sender_id, (select auth.uid()))
  order by x.id desc
  limit least(greatest(coalesce(conversation_messages.page, 50), 1), 100)
$$;

-- ---------- reporting ----------
-- As before (20261218150000_reports.sql), but a reported message is its own report: the same
-- report again within a day still adds nothing, another message from the same rider in the same
-- chat does. Other reports have no message_id, so nothing changes for them.
create or replace function private.file_report(
  target uuid,
  context text,
  context_id uuid,
  reason text,
  note text,
  evidence jsonb
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := nullif(btrim(coalesce(file_report.note, '')), '');
begin
  if file_report.reason is null
     or file_report.reason not in ('spam', 'harassment', 'illegal', 'fake', 'unsafe', 'other') then
    raise exception 'report.reason' using errcode = '22023';
  end if;
  if char_length(tidy) > 500 then
    raise exception 'report.note' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reports:' || me::text, 0));
  if exists (
    select 1 from public.reports r
    where r.reporter_id = me
      and r.target_rider_id = file_report.target
      and r.context = file_report.context
      and r.context_id is not distinct from file_report.context_id
      and r.evidence -> 'message_id' is not distinct from file_report.evidence -> 'message_id'
      and r.created_at > now() - interval '24 hours'
  ) then
    return 'sent';
  end if;
  if (
    select count(*) from public.reports r
    where r.reporter_id = me and r.created_at > now() - interval '24 hours'
  ) >= 10 then
    return 'daily_limit';
  end if;

  insert into public.reports (reporter_id, target_rider_id, context, context_id, reason, note, evidence)
  values (me, file_report.target, file_report.context, file_report.context_id, file_report.reason, tidy,
          file_report.evidence);
  return 'sent';
end;
$$;

-- Report a message the rider may read (never their own): the report copies it and the five before
-- it that the rider may read, with who wrote them and when, so staff read nothing else of the chat.
-- Answers as the other report functions: 'sent', 'daily_limit' or 'not_found'.
create function public.report_message(message bigint, reason text, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  m public.messages%rowtype;
  c public.conversations%rowtype;
  shown jsonb;
begin
  select * into m from public.messages x where x.id = report_message.message;
  if not found or m.sender_id = me or m.deleted_at is not null
     or not private.can_read_message(m.conversation_id, m.sender_id, m.created_at) then
    return 'not_found';
  end if;
  select * into c from public.conversations x where x.id = m.conversation_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', y.id, 'sender', y.display_name, 'body', y.body, 'at', y.created_at
    ) order by y.id), '[]'::jsonb)
  into shown
  from (
    select x.id, p.display_name, x.body, x.created_at
    from public.messages x
    join public.profiles p on p.id = x.sender_id
    where x.conversation_id = m.conversation_id
      and x.id <= m.id
      and x.deleted_at is null
      and private.can_read_message(x.conversation_id, x.sender_id, x.created_at)
    order by x.id desc
    limit 6
  ) y;
  return private.file_report(
    m.sender_id, 'message', m.conversation_id, report_message.reason, report_message.note,
    jsonb_build_object(
      'message_id', m.id,
      'messages', shown,
      'group_name', (select g.name from public.groups g where g.id = c.group_id)
    )
  );
end;
$$;

-- ---------- a suspended rider doesn't write ----------
-- As before (20261219100000_group_details.sql), and a new message reaches others.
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
    when 'messages' then
      -- Writing in a chat (task 11); deleting one's own message reaches nobody.
      reaches := tg_op = 'INSERT';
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

create trigger messages_suspended
  before insert or update on public.messages
  for each row execute function private.refuse_if_suspended();

-- ---------- 12 months (D33) ----------
-- Runs with the caller's rights: the cron job runs as its owner.
create function private.delete_old_messages()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  gone integer;
begin
  delete from public.messages x where x.created_at < now() - interval '12 months';
  get diagnostics gone = row_count;
  return gone;
end;
$$;

select cron.schedule('delete-old-messages', '27 4 * * *', 'select private.delete_old_messages()');

revoke all on function private.can_read_conversation(uuid) from public, anon, authenticated;
revoke all on function private.reads_since(uuid) from public, anon, authenticated;
revoke all on function private.can_read_message(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.groups_conversation() from public, anon, authenticated;
revoke all on function private.chat_listeners(uuid, uuid) from public, anon, authenticated;
revoke all on function private.chat_signal(uuid) from public, anon, authenticated;
revoke all on function private.delete_old_messages() from public, anon, authenticated, service_role;
-- The read rules call these as the signed-in rider; they only ever answer about the caller.
grant execute on function private.can_read_conversation(uuid) to authenticated;
grant execute on function private.reads_since(uuid) to authenticated;
grant execute on function private.can_read_message(uuid, uuid, timestamptz) to authenticated;

revoke all on function public.send_message(uuid, text) from public, anon;
revoke all on function public.delete_message(bigint) from public, anon;
revoke all on function public.mark_read(uuid) from public, anon;
revoke all on function public.mute_conversation(uuid, boolean) from public, anon;
revoke all on function public.my_conversations() from public, anon;
revoke all on function public.conversation_messages(uuid, bigint, integer) from public, anon;
revoke all on function public.report_message(bigint, text, text) from public, anon;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.delete_message(bigint) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.mute_conversation(uuid, boolean) to authenticated;
grant execute on function public.my_conversations() to authenticated;
grant execute on function public.conversation_messages(uuid, bigint, integer) to authenticated;
grant execute on function public.report_message(bigint, text, text) to authenticated;
