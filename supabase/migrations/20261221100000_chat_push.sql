-- M7 task 12, part 2: notifications about chat messages (RK-205, RK-223; D54, D63). docs/ARCHITECTURE.md §6.
--
-- A push says only that there are new messages in a group's chat, and opens it: never what they say
-- or who wrote them. At most one push per chat in 10 minutes; what comes meanwhile is told by one
-- more push when the 10 minutes are up, if the rider hasn't read it by then. A rider who read the
-- chat in the last 2 minutes is likely still in it, so for them the push waits too, and goes only
-- if what came stays unread. A muted chat, Groups off in Settings › Notifications, a block with the
-- writer or no phone that allowed notifications: no push. In riding mode nothing is pushed; the
-- summary at its end counts the messages that wait ("12 messages while you rode").
--
-- As with every push, the request to the function `notify` carries only an id, and push_chat_job()
-- applies every rule again. Nothing here is readable by riders, and what waits for whom is forgotten
-- 10 minutes after the last push.

-- ---------- who waits to be told of which chat ----------
create table private.chat_pushes (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  -- The last push about this chat, or the riding summary that counted it.
  pushed_at timestamptz,
  -- The first message the rider hasn't been told of; null when nothing waits.
  due_since timestamptz,
  -- Waits for the riding summary.
  held boolean not null default false,
  -- The last push's request: push_chat_job() answers for the rows of one batch.
  batch uuid,
  primary key (conversation_id, rider_id),
  check (not held or due_since is not null)
);

comment on table private.chat_pushes is
  'Chat pushes (M7 task 12): when a rider was last told of a chat, and since when something waits. Written only by the functions; a row goes 10 minutes after its last push, or with the chat or the account.';

create index chat_pushes_rider_idx on private.chat_pushes (rider_id);
create index chat_pushes_batch_idx on private.chat_pushes (batch);
create index chat_pushes_due_idx on private.chat_pushes (due_since) where due_since is not null;

-- No policy: nobody but the functions.
alter table private.chat_pushes enable row level security;
revoke all on table private.chat_pushes from public, anon, authenticated, service_role;

-- For the summary: how many messages waited, counted when riding mode ended.
alter table public.riding_sessions
  add column held_messages integer not null default 0 check (held_messages >= 0);

-- ---------- the rules ----------
-- Whether a rider reads a chat, as private.can_read_conversation decides for the signed-in rider: a
-- member of the active group, without a block with its owner.
create function private.reads_chat(conversation uuid, rider uuid)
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
  )
$$;

-- Whether a rider wants to hear of new messages in a chat on their phones: a reader, with a phone
-- that allowed notifications, Groups on, and the chat not muted.
create function private.chat_push_wanted(conversation uuid, rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.reads_chat(chat_push_wanted.conversation, chat_push_wanted.rider)
    and exists (select 1 from public.push_subscriptions p where p.rider_id = chat_push_wanted.rider)
    and private.wants_push(chat_push_wanted.rider, 'group_message')
    and not coalesce(
      (
        select r.muted from public.conversation_reads r
        where r.conversation_id = chat_push_wanted.conversation and r.rider_id = chat_push_wanted.rider
      ),
      false
    )
$$;

-- How many messages since a moment a rider hasn't read: others', not deleted, since the rider
-- joined, never across a block. The rule of my_conversations' unread, for any rider.
create function private.chat_unread(conversation uuid, rider uuid, since timestamptz)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.messages x
  join public.conversations c on c.id = x.conversation_id
  left join public.group_members m
    on m.group_id = c.group_id and m.rider_id = chat_unread.rider and m.status = 'member'
  left join public.conversation_reads r
    on r.conversation_id = c.id and r.rider_id = chat_unread.rider
  where x.conversation_id = chat_unread.conversation
    and x.deleted_at is null
    and x.sender_id <> chat_unread.rider
    and x.created_at >= chat_unread.since
    and x.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
    and x.created_at >= case
      when c.kind = 'group' then coalesce(m.joined_at, 'infinity'::timestamptz)
      else '-infinity'::timestamptz
    end
    and not private.blocks_between(x.sender_id, chat_unread.rider)
$$;

-- Whether only safety alerts reach the rider now: riding mode, as private.notifications_push has it.
create function private.holds_pushes(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_riding(holds_pushes.rider)
    and coalesce(
      (select p.only_safety_while_riding from public.notification_prefs p where p.rider_id = holds_pushes.rider),
      true
    )
$$;

-- ---------- telling ----------
-- Tells whoever may be told now about one chat: at most once in 10 minutes, not a rider who read it
-- in the last 2 minutes, nobody in riding mode (the summary counts it). One request to the function
-- for all of them. Callers take the chat's lock first (private.lock_chat_pushes).
create function private.send_chat_pushes(conversation uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  new_batch uuid := gen_random_uuid();
begin
  -- Nothing to tell any more: read meanwhile, muted, no longer a reader, Groups off, no phone.
  update private.chat_pushes s set due_since = null
  where s.conversation_id = send_chat_pushes.conversation
    and s.due_since is not null
    and not s.held
    and (
      not private.chat_push_wanted(s.conversation_id, s.rider_id)
      or private.chat_unread(s.conversation_id, s.rider_id, s.due_since) = 0
    );

  -- Riding: for the summary.
  update private.chat_pushes s set held = true
  where s.conversation_id = send_chat_pushes.conversation
    and s.due_since is not null
    and not s.held
    and private.holds_pushes(s.rider_id);

  update private.chat_pushes s set pushed_at = now(), due_since = null, batch = new_batch
  where s.conversation_id = send_chat_pushes.conversation
    and s.due_since is not null
    and not s.held
    and (s.pushed_at is null or s.pushed_at <= now() - interval '10 minutes')
    and not exists (
      select 1 from public.conversation_reads r
      where r.conversation_id = s.conversation_id
        and r.rider_id = s.rider_id
        and r.last_read_at > now() - interval '2 minutes'
    );
  if found then
    perform private.call_notify(jsonb_build_object('chat', new_batch));
  end if;
end;
$$;

-- One chat's pushes at a time, so two messages at once can't both tell the same rider.
create function private.lock_chat_pushes(conversation uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('chat_push:' || lock_chat_pushes.conversation::text, 0)
  )
$$;

-- A new message: every reader but its writer who wants to hear of it waits to be told, and whoever
-- may be told now is. Never stops the message.
create function private.messages_push()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.lock_chat_pushes(new.conversation_id);
  insert into private.chat_pushes as s (conversation_id, rider_id, due_since)
  select new.conversation_id, r, new.created_at
  from private.chat_listeners(new.conversation_id, new.sender_id) r
  where private.chat_push_wanted(new.conversation_id, r)
  order by r
  on conflict (conversation_id, rider_id) do update set due_since = coalesce(s.due_since, excluded.due_since);
  perform private.send_chat_pushes(new.conversation_id);
  return null;
exception
  when others then
    raise warning 'private.messages_push: not sent (%)', sqlstate;
    return null;
end;
$$;

create trigger messages_push
  after insert on public.messages
  for each row execute function private.messages_push();

-- Every minute, from the job riding-mode: the pushes that waited for their 10 minutes or for the
-- rider to leave the chat, then forgets what no longer waits. A chat that fails is tried again the
-- next minute and stops no other.
create function private.chat_push_minute()
returns void
language plpgsql
set search_path = ''
as $$
declare
  chat uuid;
begin
  for chat in
    select distinct s.conversation_id from private.chat_pushes s
    where s.due_since is not null and not s.held
    order by s.conversation_id
  loop
    begin
      perform private.lock_chat_pushes(chat);
      perform private.send_chat_pushes(chat);
    exception
      when others then
        raise warning 'private.chat_push_minute: a chat not done (%)', sqlstate;
    end;
  end loop;

  delete from private.chat_pushes s
  where s.due_since is null
    and (s.pushed_at is null or s.pushed_at <= now() - interval '10 minutes');
end;
$$;

-- What the function needs for one batch, a row per phone: the chat to open and the group's name.
-- Never a message or who wrote one.
create function public.push_chat_job(batch uuid)
returns table (endpoint text, p256dh text, auth text, language text, conversation_id uuid, title text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.endpoint, p.p256dh, p.auth, p.language, s.conversation_id, g.name
  from private.chat_pushes s
  join public.conversations c on c.id = s.conversation_id
  join public.groups g on g.id = c.group_id
  join public.push_subscriptions p on p.rider_id = s.rider_id
  where s.batch = push_chat_job.batch
    and s.pushed_at > now() - interval '10 minutes'
    and private.chat_push_wanted(s.conversation_id, s.rider_id)
    and not private.holds_pushes(s.rider_id)
$$;

-- ---------- riding mode's summary ----------
-- As before (20261218090000_riding_mode.sql), and the messages that waited: unread, in chats the
-- rider still reads and hasn't muted. The summary tells of them, so the next push about those chats
-- comes 10 minutes later at the soonest.
create or replace function private.send_riding_summary(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  waiting integer;
  unread_messages integer;
  latest uuid;
begin
  select count(*) into waiting
  from public.notifications n
  where n.rider_id = send_riding_summary.rider
    and n.held
    and n.read_at is null
    and private.notification_stands(n);

  update public.notifications n set held = false
  where n.rider_id = send_riding_summary.rider and n.held;

  select coalesce(sum(private.chat_unread(s.conversation_id, s.rider_id, s.due_since)), 0)::integer
  into unread_messages
  from private.chat_pushes s
  where s.rider_id = send_riding_summary.rider
    and s.held
    and private.chat_push_wanted(s.conversation_id, s.rider_id);

  update private.chat_pushes s set held = false, due_since = null, pushed_at = now()
  where s.rider_id = send_riding_summary.rider and s.held;

  if waiting = 0 and unread_messages = 0 then
    return;
  end if;

  update public.riding_sessions s
  set held_other = waiting, held_messages = unread_messages, summary_sent_at = now()
  where s.id = (
    select k.id from public.riding_sessions k
    where k.rider_id = send_riding_summary.rider
    order by coalesce(k.ended_at, k.ends_at) desc, k.started_at desc
    limit 1
  )
  returning s.id into latest;

  if latest is not null
     and exists (select 1 from public.push_subscriptions p where p.rider_id = send_riding_summary.rider) then
    perform private.call_notify(jsonb_build_object('summary', latest));
  end if;
exception
  when others then
    raise warning 'private.send_riding_summary: not sent (%)', sqlstate;
end;
$$;

-- Replaced: also the messages.
drop function public.push_summary_job(uuid);
create function public.push_summary_job(session uuid)
returns table (endpoint text, p256dh text, auth text, language text, held_other integer, held_messages integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.endpoint, p.p256dh, p.auth, p.language, s.held_other, s.held_messages
  from public.riding_sessions s
  join public.push_subscriptions p on p.rider_id = s.rider_id
  where s.id = push_summary_job.session
    and (s.held_other > 0 or s.held_messages > 0)
$$;

-- As before (20261218090000_riding_mode.sql), with two changes: a summary is also due for a rider
-- whose only waiting news is chat messages, and the chat pushes that waited go out.
create or replace function private.riding_minute()
returns void
language plpgsql
set search_path = ''
as $$
declare
  rider uuid;
begin
  insert into public.riding_sessions (rider_id, source, ride_out_id, started_at, ends_at)
  select who.id, 'ride_out', r.id, r.departs_at, until.at
  from public.ride_outs r
  cross join lateral (
    select r.leader_id as id
    union
    select m.user_id from public.ride_members m where m.ride_out_id = r.id and m.status = 'joined'
  ) who
  cross join lateral (
    select private.riding_until(r.departs_at, private.rider_time_zone(who.id), r.returns_at) as at
  ) until
  where r.status = 'open'
    and r.departs_at <= now()
    and r.departs_at > now() - interval '10 hours'
    and until.at > now()
  on conflict on constraint riding_sessions_ride_key do nothing;

  -- The chats first, each under its lock, then the summaries: so this job never holds a summary's
  -- rows while it waits for a chat's lock.
  perform private.chat_push_minute();

  for rider in
    select n.rider_id from public.notifications n
    where n.held and not private.is_riding(n.rider_id)
    union
    select s.rider_id from private.chat_pushes s
    where s.held and not private.is_riding(s.rider_id)
  loop
    perform private.send_riding_summary(rider);
  end loop;

  delete from public.riding_sessions s
  where coalesce(s.ended_at, s.ends_at) < now() - interval '1 day';

  -- This job's own log: a line a minute, of no use after a day.
  delete from cron.job_run_details d
  where d.jobid = (select j.jobid from cron.job j where j.jobname = 'riding-mode')
    and d.end_time < now() - interval '1 day';
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.reads_chat(uuid, uuid) from public, anon, authenticated;
revoke all on function private.chat_push_wanted(uuid, uuid) from public, anon, authenticated;
revoke all on function private.chat_unread(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.holds_pushes(uuid) from public, anon, authenticated;
revoke all on function private.send_chat_pushes(uuid) from public, anon, authenticated, service_role;
revoke all on function private.lock_chat_pushes(uuid) from public, anon, authenticated, service_role;
revoke all on function private.messages_push() from public, anon, authenticated;
revoke all on function private.chat_push_minute() from public, anon, authenticated, service_role;
revoke all on function public.push_chat_job(uuid) from public, anon, authenticated;
revoke all on function public.push_summary_job(uuid) from public, anon, authenticated;
grant execute on function public.push_chat_job(uuid) to service_role;
grant execute on function public.push_summary_job(uuid) to service_role;
