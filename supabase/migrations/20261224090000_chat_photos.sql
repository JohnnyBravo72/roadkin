-- M9b task 3: photos in chat, the database and storage (D83; RK-105; changes D54's "text only").
-- docs/ARCHITECTURE.md §4 and §5.
--
-- A message can be a photo. The rider asks for a slot first (start_photo: at most 30 a day), then
-- uploads the photo and its preview into their own folder of the private chat-photos bucket and
-- sends it (send_photo), all within 10 minutes. Whoever may read the message may read its files,
-- nobody else; the sender sees their own upload before sending it.
--
-- Deleting a row doesn't delete its file: the chat-photo-cleanup Edge Function does, and the
-- database alone says which files may go. A file is in use while its message is there and not
-- deleted, while a report holds it (only the reported message's own photo, until the report goes),
-- or for 15 minutes after its upload (its slot may still be sent). Any other file of the bucket
-- goes: its message was deleted by its writer or a moderator, or has gone (12 months, a group or an
-- account deleted), or it was never sent. The function asks chat_photo_files_to_delete, checks the
-- answer again with chat_photo_files_in_use, and logs counts only. A job calls it every 10 minutes
-- when there is something to delete, with its own secret from Vault (`chat_photo_cleanup_url`,
-- `chat_photo_cleanup_secret`, set once on the hosted project and never in the repo).

-- ---------- the bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-photos', 'chat-photos', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------- messages that are photos ----------
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'pin', 'photo'));

comment on column public.messages.kind is
  'text; pin (D83): its place in private.message_pins for 3 hours, never here; or photo (D83): its files in private.message_photos. Pins and photos have no text.';

-- A photo asked for and not yet sent: 10 minutes to upload its two files and send it. Kept 24 hours,
-- for the daily limit (a slot counts whether it was sent or not).
create table private.chat_photo_slots (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

comment on table private.chat_photo_slots is
  'A chat photo asked for (start_photo): 10 minutes to upload <rider id>/<slot id>.webp|.jpg and its -preview and send it; kept 24 hours for the limit of 30 a day (D83).';

create index chat_photo_slots_rider_idx on private.chat_photo_slots (rider_id, created_at);
create index chat_photo_slots_conversation_idx on private.chat_photo_slots (conversation_id);

alter table private.chat_photo_slots enable row level security;
revoke all on table private.chat_photo_slots from public, anon, authenticated, service_role;

-- A suspended rider sends no photo (the tables check it, as for messages).
create trigger chat_photo_slots_suspended
  before insert on private.chat_photo_slots
  for each row execute function private.refuse_if_suspended();

create table private.message_photos (
  message_id bigint primary key references public.messages (id) on delete cascade,
  path text not null unique,
  preview_path text not null unique,
  width integer not null check (width between 1 and 8000),
  height integer not null check (height between 1 and 8000)
);

comment on table private.message_photos is
  'A photo message''s two files in the chat-photos bucket (D83). Read through conversation_messages and the bucket''s rules; a file goes once its message is deleted or gone (chat-photo-cleanup).';

alter table private.message_photos enable row level security;
revoke all on table private.message_photos from public, anon, authenticated, service_role;

-- A reported photo, kept with its report until the report goes (12 months after it is handled, or
-- with the reported rider's account), so neither its writer nor the 12-month deletion takes it
-- from the moderators first. Only the reported message's own photo, never the ones before it.
create table private.held_chat_photos (
  report_id uuid primary key references public.reports (id) on delete cascade,
  message_id bigint not null,
  path text not null,
  preview_path text not null
);

comment on table private.held_chat_photos is
  'The photo of a reported message (D83), kept until its report goes. Moderators get to see it in M9b task 6.';

create index held_chat_photos_path_idx on private.held_chat_photos (path);
create index held_chat_photos_preview_idx on private.held_chat_photos (preview_path);

alter table private.held_chat_photos enable row level security;
revoke all on table private.held_chat_photos from public, anon, authenticated, service_role;

create function private.reports_hold_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.context = 'message' and jsonb_typeof(new.evidence -> 'message_id') = 'number' then
    insert into private.held_chat_photos (report_id, message_id, path, preview_path)
    select new.id, mp.message_id, mp.path, mp.preview_path
    from private.message_photos mp
    join public.messages x on x.id = mp.message_id
    where mp.message_id = (new.evidence ->> 'message_id')::bigint
      and x.deleted_at is null;
  end if;
  return null;
end;
$$;

create trigger reports_hold_photo
  after insert on public.reports
  for each row execute function private.reports_hold_photo();

-- ---------- who reads and writes the files ----------
-- The open slot a file name belongs to, for the signed-in rider: <their id>/<slot id>.webp|.jpg or
-- <their id>/<slot id>-preview.webp|.jpg, for a slot of theirs not yet sent and asked for less than
-- 10 minutes ago. Null otherwise.
create function private.chat_photo_open_slot(name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  parts text[] := regexp_match(
    chat_photo_open_slot.name,
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(-preview)?\.(webp|jpg)$'
  );
  slot uuid;
begin
  if me is null or parts is null or parts[1] <> me::text then
    return null;
  end if;
  select s.id into slot
  from private.chat_photo_slots s
  where s.id = parts[2]::uuid
    and s.rider_id = me
    and s.sent_at is null
    and s.created_at > now() - interval '10 minutes';
  return slot;
end;
$$;

-- How many files the signed-in rider has uploaded for this slot.
create function private.chat_photo_slot_files(slot uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects o
  where o.bucket_id = 'chat-photos'
    and o.name like (select auth.uid())::text || '/' || chat_photo_slot_files.slot::text || '%'
$$;

-- Whether the signed-in rider may read this file: a photo message they may read (the chat's own
-- rule: friends, group members since they joined, never across a block), not deleted.
create function private.can_see_chat_photo(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.message_photos mp
    join public.messages x on x.id = mp.message_id
    where (mp.path = can_see_chat_photo.name or mp.preview_path = can_see_chat_photo.name)
      and x.deleted_at is null
      and private.can_read_message(x.conversation_id, x.sender_id, x.created_at)
  )
$$;

create policy "Chat readers see its photos, and the sender an upload not yet sent"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-photos'
    and (private.can_see_chat_photo(name) or private.chat_photo_open_slot(name) is not null)
  );

-- Only into the rider's own folder, for an open slot of theirs, two files at most (the photo and
-- its preview), and only while their account exists.
create policy "Riders add a chat photo to an open slot of theirs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-photos'
    and private.chat_photo_open_slot(name) is not null
    and private.chat_photo_slot_files(private.chat_photo_open_slot(name)) < 2
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );

-- No update or delete rule: a file is never changed, moved or overwritten, and goes when its
-- message does (the cleanup function, with the service role).

-- ---------- sending ----------
-- Ask to send a photo in a chat: answers the slot's id, for the files' names. Errors: send_message's
-- (chat.unavailable, chat.too_fast, chat.daily_limit, group.age, group.testers_only),
-- chat.photos_off (42501: its switch is off), chat.photo_daily_limit (22023: 30 in 24 hours) and
-- account.suspended (42501).
create function public.start_photo(conversation uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  slot uuid;
begin
  -- Takes the rider's chat lock, so two at once can't pass the limit together.
  perform private.check_chat_send(start_photo.conversation, me);
  if not private.chat_extras_on(start_photo.conversation) then
    raise exception 'chat.photos_off' using errcode = '42501';
  end if;
  if (
    select count(*) from private.chat_photo_slots s
    where s.rider_id = me and s.created_at > now() - interval '24 hours'
  ) >= 30 then
    raise exception 'chat.photo_daily_limit' using errcode = '22023';
  end if;
  insert into private.chat_photo_slots (rider_id, conversation_id)
  values (me, start_photo.conversation)
  returning id into slot;
  return slot;
end;
$$;

-- Send the photo uploaded for a slot: <rider id>/<slot>.webp|.jpg and <rider id>/<slot>-preview
-- .webp|.jpg, with the photo's size in pixels. Answers the message's id. Errors: chat.photo
-- (22023: no such size), chat.photo_slot (22023: not an open slot of the rider's: unknown, already
-- sent, or its 10 minutes up), chat.photo_missing (22023: the photo or its preview isn't uploaded),
-- chat.photos_off (42501) and send_message's.
create function public.send_photo(slot uuid, width integer, height integer)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.group_rider();
  s private.chat_photo_slots%rowtype;
  folder text;
  photo text;
  preview text;
  new_message bigint;
  someone uuid;
begin
  if send_photo.width is null or send_photo.height is null
     or send_photo.width not between 1 and 8000 or send_photo.height not between 1 and 8000 then
    raise exception 'chat.photo' using errcode = '22023';
  end if;
  -- The same lock as check_chat_send and start_photo: one at a time per rider.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chat:' || me::text, 0));
  select * into s from private.chat_photo_slots x
  where x.id = send_photo.slot and x.rider_id = me;
  if not found or s.sent_at is not null or s.created_at <= now() - interval '10 minutes' then
    raise exception 'chat.photo_slot' using errcode = '22023';
  end if;
  perform private.check_chat_send(s.conversation_id, me);
  if not private.chat_extras_on(s.conversation_id) then
    raise exception 'chat.photos_off' using errcode = '42501';
  end if;

  folder := me::text || '/' || s.id::text;
  select o.name into photo from storage.objects o
  where o.bucket_id = 'chat-photos' and o.name in (folder || '.webp', folder || '.jpg')
  order by o.name desc
  limit 1;
  select o.name into preview from storage.objects o
  where o.bucket_id = 'chat-photos' and o.name in (folder || '-preview.webp', folder || '-preview.jpg')
  order by o.name desc
  limit 1;
  if photo is null or preview is null then
    raise exception 'chat.photo_missing' using errcode = '22023';
  end if;

  insert into public.messages (conversation_id, sender_id, body, kind)
  values (s.conversation_id, me, null, 'photo')
  returning id into new_message;
  insert into private.message_photos (message_id, path, preview_path, width, height)
  values (new_message, photo, preview, send_photo.width, send_photo.height);
  update private.chat_photo_slots x set sent_at = now() where x.id = s.id;
  update public.conversations c set last_message_at = now() where c.id = s.conversation_id;
  insert into public.conversation_reads (conversation_id, rider_id, last_read_at)
  values (s.conversation_id, me, now())
  on conflict (conversation_id, rider_id) do update set last_read_at = excluded.last_read_at;

  for someone in select private.chat_listeners(s.conversation_id, me) loop
    perform private.chat_signal(someone);
  end loop;
  return new_message;
end;
$$;

-- ---------- reading ----------
-- As before (20261223230000_chat_pins.sql), and a photo's files and size while its message isn't
-- deleted. The files themselves are read through the bucket's rule above.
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
  pin_until timestamptz,
  photo_path text,
  photo_preview_path text,
  photo_width integer,
  photo_height integer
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
    x.kind, shown.lat, shown.lng, shown.accuracy_m, shown.expires_at,
    ph.path, ph.preview_path, ph.width, ph.height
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
  left join private.message_photos ph on ph.message_id = x.id and x.deleted_at is null
  where (conversation_messages.before is null or x.id < conversation_messages.before)
    and (reader.ender or not private.blocks_between(x.sender_id, (select auth.uid())))
  order by x.id desc
  limit least(greatest(coalesce(conversation_messages.page, 50), 1), 100)
$$;

-- ---------- files nobody uses any more ----------
-- Whether a file of the bucket is in use: its message is there and not deleted, a report holds it,
-- or it was uploaded less than 15 minutes ago (its slot may still be sent).
create function private.chat_photo_in_use(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1
      from private.message_photos mp
      join public.messages x on x.id = mp.message_id
      where (mp.path = chat_photo_in_use.name or mp.preview_path = chat_photo_in_use.name)
        and x.deleted_at is null
    )
    or exists (
      select 1 from private.held_chat_photos h
      where h.path = chat_photo_in_use.name or h.preview_path = chat_photo_in_use.name
    )
    or exists (
      select 1 from storage.objects o
      where o.bucket_id = 'chat-photos'
        and o.name = chat_photo_in_use.name
        and o.created_at > now() - interval '15 minutes'
    )
$$;

-- For the chat-photo-cleanup Edge Function only (the service role): up to `batch` files of the
-- bucket that nothing uses, oldest first. Their names only, for Storage to delete.
create function public.chat_photo_files_to_delete(batch integer default 500)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'chat-photos'
    and o.created_at <= now() - interval '15 minutes'
    and not private.chat_photo_in_use(o.name)
  order by o.created_at, o.name
  limit least(greatest(coalesce(chat_photo_files_to_delete.batch, 500), 1), 1000)
$$;

-- For the same function, a second look written apart from the first: how many of these files are
-- still in use. The function deletes nothing when the answer isn't 0.
create function public.chat_photo_files_in_use(names text[])
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct f.name)::integer
  from unnest(coalesce(chat_photo_files_in_use.names, '{}'::text[])) as f (name)
  where f.name in (
      select mp.path from private.message_photos mp
      join public.messages x on x.id = mp.message_id and x.deleted_at is null
      union all
      select mp.preview_path from private.message_photos mp
      join public.messages x on x.id = mp.message_id and x.deleted_at is null
      union all
      select h.path from private.held_chat_photos h
      union all
      select h.preview_path from private.held_chat_photos h
    )
    or exists (
      select 1 from storage.objects o
      where o.bucket_id = 'chat-photos'
        and o.name = f.name
        and o.created_at > now() - interval '15 minutes'
    )
$$;

-- Every 10 minutes: slots older than a day go, and the cleanup function is called when there is a
-- file to delete. Nothing is called until both Vault secrets are set (never on a local database).
create function private.chat_photo_cleanup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  address text;
  secret text;
begin
  delete from private.chat_photo_slots s where s.created_at <= now() - interval '24 hours';
  if not exists (select 1 from public.chat_photo_files_to_delete(1)) then
    return;
  end if;
  select v.decrypted_secret into address from vault.decrypted_secrets v where v.name = 'chat_photo_cleanup_url';
  select v.decrypted_secret into secret from vault.decrypted_secrets v where v.name = 'chat_photo_cleanup_secret';
  if address is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := address,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cleanup-secret', secret),
    timeout_milliseconds := 30000
  );
exception
  when others then
    raise warning 'private.chat_photo_cleanup: not called (%)', sqlstate;
end;
$$;

select cron.schedule('chat-photo-cleanup', '*/10 * * * *', 'select private.chat_photo_cleanup()');

-- ---------- who runs what ----------
revoke all on function private.reports_hold_photo() from public, anon, authenticated;
revoke all on function private.chat_photo_open_slot(text) from public, anon, authenticated;
revoke all on function private.chat_photo_slot_files(uuid) from public, anon, authenticated;
revoke all on function private.can_see_chat_photo(text) from public, anon, authenticated;
revoke all on function private.chat_photo_in_use(text) from public, anon, authenticated, service_role;
revoke all on function private.chat_photo_cleanup() from public, anon, authenticated, service_role;
revoke all on function public.start_photo(uuid) from public, anon;
revoke all on function public.send_photo(uuid, integer, integer) from public, anon;
revoke all on function public.conversation_messages(uuid, bigint, integer) from public, anon;
revoke all on function public.chat_photo_files_to_delete(integer) from public, anon, authenticated;
revoke all on function public.chat_photo_files_in_use(text[]) from public, anon, authenticated;
-- The bucket's rules call these as the signed-in rider; they only ever answer about the caller.
grant execute on function private.chat_photo_open_slot(text) to authenticated;
grant execute on function private.chat_photo_slot_files(uuid) to authenticated;
grant execute on function private.can_see_chat_photo(text) to authenticated;
grant execute on function public.start_photo(uuid) to authenticated;
grant execute on function public.send_photo(uuid, integer, integer) to authenticated;
grant execute on function public.conversation_messages(uuid, bigint, integer) to authenticated;
grant execute on function public.chat_photo_files_to_delete(integer) to service_role;
grant execute on function public.chat_photo_files_in_use(text[]) to service_role;
