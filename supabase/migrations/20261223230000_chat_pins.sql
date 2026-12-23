-- M9b task 1: location pins in chat, the database (D83; RK-205, RK-105; changes D54's "text only").
-- docs/ARCHITECTURE.md §5.
--
-- A message can be a location pin: the sender's own place, one reading sent only by their tap
-- (send_pin), never live. Its point and accuracy sit in a table nobody reads directly; a chat's
-- readers get them through conversation_messages, only while the chat is live for them (friends
-- without a block, or members of the group with the sender still in it) and for 3 hours. At 3
-- hours the point is unreadable at once and deleted within a minute (a job); deleting the message
-- deletes it too. It never goes into a push, a live update, the audit log or a report: a reported
-- pin's evidence says only that a location was shared. Two app-wide switches, like the groups one:
-- pins and photos in direct messages (on) and in groups (off until the owner turns them on).

-- ---------- the switches ----------
alter table private.app_switches drop constraint app_switches_key_check;
alter table private.app_switches add constraint app_switches_key_check
  check (key in ('groups_for_everyone', 'pins_photos_direct', 'pins_photos_groups'));

-- Their first setting, made here as the groups switch's was, before the audit log watches them:
-- every change after this is an admin's, and is logged.
alter table private.app_switches disable trigger app_switches_audit;
insert into private.app_switches (key, is_on) values
  ('pins_photos_direct', true),
  ('pins_photos_groups', false)
on conflict (key) do nothing;
alter table private.app_switches enable trigger app_switches_audit;

comment on table private.app_switches is
  'App-wide switches an admin turns on and off: groups for everyone, and pins and photos in direct messages and in groups (D83). In the audit log.';

-- Whether pins and photos may be sent in a chat now: its kind's switch. A missing switch is off.
create function private.chat_extras_on(conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select s.is_on
    from public.conversations c
    join private.app_switches s
      on s.key = case c.kind when 'friend' then 'pins_photos_direct' else 'pins_photos_groups' end
    where c.id = chat_extras_on.conversation
  ), false)
$$;

-- For the app: whether the signed-in rider may share a pin in this chat now (they read it and its
-- switch is on; the rest is checked on sending).
create function public.chat_extras(conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_conversation(chat_extras.conversation)
    and private.chat_extras_on(chat_extras.conversation)
$$;

-- ---------- messages that are pins ----------
alter table public.messages add column kind text not null default 'text' check (kind in ('text', 'pin'));

-- A text message has its text until it is deleted; a pin never has text.
alter table public.messages drop constraint messages_check1;
alter table public.messages add constraint messages_body_shape check (
  case kind when 'text' then (deleted_at is null) = (body is not null) else body is null end
);

comment on column public.messages.kind is
  'text, or pin (D83): a pin''s place is in private.message_pins for 3 hours, never here.';

create table private.message_pins (
  message_id bigint primary key references public.messages (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m integer not null check (accuracy_m between 1 and 5000),
  expires_at timestamptz not null
);

comment on table private.message_pins is
  'A pin''s place (D83): read only through conversation_messages, for 3 hours; deleted when it expires (expire_chat_pins) or its message is deleted. Never audited, pushed, broadcast or copied into a report.';

create index message_pins_expires_idx on private.message_pins (expires_at);

-- No policy: nobody but the functions.
alter table private.message_pins enable row level security;
revoke all on table private.message_pins from public, anon, authenticated, service_role;

-- Whether the signed-in rider reads a chat as it is now, not an ended friend chat kept to report it.
create function private.reads_live_chat(conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = reads_live_chat.conversation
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

-- ---------- sending ----------
-- What every message must pass, text or pin, for the sender `me` (as send_message checked before):
-- one message at a time per sender, a chat they may write in, 10 a minute and 300 a day.
create function private.check_chat_send(conversation uuid, me uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chat:' || me::text, 0));
  if not exists (
    select 1 from public.conversations c
    where c.id = check_chat_send.conversation
      and (c.kind = 'group' or (c.kind = 'friend' and private.may_message(c.rider_a, c.rider_b)))
  ) or not private.can_read_conversation(check_chat_send.conversation) then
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
end;
$$;

-- As before (20261221140000_direct_messages.sql), its checks shared with send_pin.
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
  perform private.check_chat_send(send_message.conversation, me);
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

-- Share where I am: one reading from the rider's phone, by their tap. Kept to about 1 m, readable
-- for 3 hours. Answers the message's id. Errors: chat.pin (22023: no such place),
-- chat.pin_vague (22023: accuracy worse than 5 km), chat.pins_off (42501: its switch is off), and
-- send_message's.
create function public.send_pin(conversation uuid, lat double precision, lng double precision, accuracy double precision)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  new_message bigint;
  someone uuid;
begin
  if send_pin.lat is null or send_pin.lng is null or send_pin.accuracy is null
     or send_pin.lat not between -90 and 90 or send_pin.lng not between -180 and 180
     or send_pin.accuracy <= 0 or send_pin.lat = 'NaN' or send_pin.lng = 'NaN' or send_pin.accuracy = 'NaN' then
    raise exception 'chat.pin' using errcode = '22023';
  end if;
  if send_pin.accuracy > 5000 then
    raise exception 'chat.pin_vague' using errcode = '22023';
  end if;
  perform private.check_chat_send(send_pin.conversation, me);
  if not private.chat_extras_on(send_pin.conversation) then
    raise exception 'chat.pins_off' using errcode = '42501';
  end if;
  insert into public.messages (conversation_id, sender_id, body, kind)
  values (send_pin.conversation, me, null, 'pin')
  returning id into new_message;
  insert into private.message_pins (message_id, lat, lng, accuracy_m, expires_at)
  values (
    new_message,
    round(send_pin.lat::numeric, 5)::double precision,
    round(send_pin.lng::numeric, 5)::double precision,
    greatest(ceil(send_pin.accuracy), 1)::integer,
    now() + interval '3 hours'
  );
  update public.conversations c set last_message_at = now() where c.id = send_pin.conversation;
  insert into public.conversation_reads (conversation_id, rider_id, last_read_at)
  values (send_pin.conversation, me, now())
  on conflict (conversation_id, rider_id) do update set last_read_at = excluded.last_read_at;

  for someone in select private.chat_listeners(send_pin.conversation, me) loop
    perform private.chat_signal(someone);
  end loop;
  return new_message;
end;
$$;

-- ---------- gone at 3 hours, or with the message ----------
create function private.messages_pin_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.message_pins p where p.message_id = new.id;
  return null;
end;
$$;

create trigger messages_pin_gone
  after update of deleted_at on public.messages
  for each row
  when (new.kind = 'pin' and new.deleted_at is not null and old.deleted_at is null)
  execute function private.messages_pin_gone();

-- Deletes the pins whose 3 hours are up. Answers how many.
create function private.expire_chat_pins()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  gone integer;
begin
  delete from private.message_pins p where p.expires_at <= now();
  get diagnostics gone = row_count;
  return gone;
end;
$$;

select cron.schedule('expire-chat-pins', '* * * * *', 'select private.expire_chat_pins()');

-- ---------- reading ----------
-- As before (20261222090000_direct_chat_reports.sql), and each message's kind; a pin's place,
-- accuracy and end only while the chat is live for the reader, the pin's 3 hours aren't up, the
-- message isn't deleted, and in a group its sender is still a member.
drop function public.conversation_messages(uuid, bigint, integer);
create function public.conversation_messages(conversation uuid, before bigint default null, page integer default 50)
returns table (
  id bigint,
  sender_id uuid,
  display_name text,
  avatar_path text,
  body text,
  created_at timestamptz,
  deleted_by text,
  mine boolean,
  kind text,
  pin_lat double precision,
  pin_lng double precision,
  pin_accuracy_m integer,
  pin_until timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with reader as (
    select private.reads_since(conversation_messages.conversation) as since,
      private.reads_ended_chat(conversation_messages.conversation, (select auth.uid())) as ender,
      private.reads_live_chat(conversation_messages.conversation) as live,
      (select c.group_id from public.conversations c where c.id = conversation_messages.conversation) as group_id
    where private.can_read_conversation(conversation_messages.conversation)
  )
  select x.id, x.sender_id, p.display_name,
    case when private.can_see_profile(p.id) then p.avatar_path end,
    x.body, x.created_at, x.deleted_by, x.sender_id = (select auth.uid()),
    x.kind, shown.lat, shown.lng, shown.accuracy_m, shown.expires_at
  from reader
  join public.messages x
    on x.conversation_id = conversation_messages.conversation and x.created_at >= reader.since
  join public.profiles p on p.id = x.sender_id
  left join lateral (
    select pin.lat, pin.lng, pin.accuracy_m, pin.expires_at
    from private.message_pins pin
    where pin.message_id = x.id
      and pin.expires_at > now()
      and x.deleted_at is null
      and reader.live
      and (
        reader.group_id is null
        or exists (
          select 1 from public.group_members gm
          where gm.group_id = reader.group_id and gm.rider_id = x.sender_id and gm.status = 'member'
        )
      )
  ) shown on true
  where (conversation_messages.before is null or x.id < conversation_messages.before)
    and (reader.ender or not private.blocks_between(x.sender_id, (select auth.uid())))
  order by x.id desc
  limit least(greatest(coalesce(conversation_messages.page, 50), 1), 100)
$$;

-- As before (20261221140000_direct_messages.sql), and the last message's kind, so a pin shows as
-- "Location shared" in the list.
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
  can_write boolean,
  last_kind text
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
    c.kind = 'group' or private.may_message(c.rider_a, c.rider_b),
    last.kind
  from mine c
  left join public.groups g on g.id = c.group_id
  left join public.profiles p
    on p.id = case when c.rider_a = (select auth.uid()) then c.rider_b else c.rider_a end
  left join public.conversation_reads r on r.conversation_id = c.id and r.rider_id = (select auth.uid())
  left join lateral (
    select x.created_at, x.body, x.sender_id, s.display_name, x.kind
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

-- ---------- reporting ----------
-- As before (20261220100000_group_chat.sql), and each copied message's kind: a pin is copied as
-- "a location was shared", never its place.
create or replace function public.report_message(message bigint, reason text, note text default null)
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
      'id', y.id, 'sender', y.display_name, 'body', y.body, 'at', y.created_at, 'kind', y.kind
    ) order by y.id), '[]'::jsonb)
  into shown
  from (
    select x.id, p.display_name, x.body, x.created_at, x.kind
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

-- ---------- who runs what ----------
revoke all on function private.chat_extras_on(uuid) from public, anon, authenticated;
revoke all on function private.reads_live_chat(uuid) from public, anon, authenticated;
revoke all on function private.check_chat_send(uuid, uuid) from public, anon, authenticated;
revoke all on function private.messages_pin_gone() from public, anon, authenticated;
revoke all on function private.expire_chat_pins() from public, anon, authenticated;
revoke all on function public.chat_extras(uuid) from public, anon;
revoke all on function public.send_pin(uuid, double precision, double precision, double precision) from public, anon;
revoke all on function public.conversation_messages(uuid, bigint, integer) from public, anon;
revoke all on function public.my_conversations() from public, anon;
grant execute on function public.chat_extras(uuid) to authenticated;
grant execute on function public.send_pin(uuid, double precision, double precision, double precision) to authenticated;
grant execute on function public.conversation_messages(uuid, bigint, integer) to authenticated;
grant execute on function public.my_conversations() to authenticated;
