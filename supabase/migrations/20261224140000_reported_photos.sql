-- M9b task 6, part 2: a reported photo shown to moderators as evidence (D83). docs/ARCHITECTURE.md
-- §5.
--
-- A report of a photo message holds that photo until the report goes (*_chat_photos.sql). Now a
-- moderator with the second factor may see it, and only it: no other chat photo, and never one
-- reported about themselves (nobody moderates their own case). The report's copy still names no
-- file; reported_photo(report) gives its two files to a moderator. A moderator deletes a reported
-- photo as any reported message (delete_reported_message); a review can now put it back, as long
-- as the report still holds it.

-- ---------- moderators see what was reported, nothing else ----------
create function private.can_see_held_photo(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.may_moderate() and exists (
    select 1
    from private.held_chat_photos h
    join public.reports r on r.id = h.report_id
    where (h.path = can_see_held_photo.name or h.preview_path = can_see_held_photo.name)
      and r.target_rider_id <> (select auth.uid())
  )
$$;

create policy "Moderators see a reported chat photo"
  on storage.objects for select to authenticated
  using (bucket_id = 'chat-photos' and private.can_see_held_photo(name));

-- The photo a report holds: its two files, for a moderator. Nothing for a report about the
-- moderator, or one that holds no photo. Errors: moderation.forbidden (42501).
create function public.reported_photo(report uuid)
returns table (path text, preview_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  return query
  select h.path, h.preview_path
  from private.held_chat_photos h
  join public.reports r on r.id = h.report_id
  where h.report_id = reported_photo.report
    and r.target_rider_id <> (select auth.uid());
end;
$$;

-- ---------- a review may put a photo back ----------
-- As before (20261221120000_message_removals.sql), and a removed photo comes back as it was while
-- the removal's report still holds it (its files are then still there).
create or replace function public.answer_message_removal_review(removal uuid, restore boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  z private.message_removals%rowtype;
  m public.messages%rowtype;
  copy text;
  back boolean := coalesce(answer_message_removal_review.restore, false);
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  select * into z from private.message_removals x where x.id = answer_message_removal_review.removal for update;
  if not found or z.review_asked_at is null or z.review_answer is not null then
    return 'not_asked';
  end if;
  select * into m from public.messages x where x.id = z.message_id for update;
  if m.sender_id = me then
    raise exception 'moderation.own' using errcode = '42501';
  end if;
  if back and m.kind = 'photo' then
    back := m.deleted_by = 'moderator'
      and exists (select 1 from private.message_photos mp where mp.message_id = m.id)
      and exists (
        select 1 from private.held_chat_photos h
        where h.report_id = z.report_id and h.message_id = m.id
      );
    if back then
      update public.messages x set deleted_at = null, deleted_by = null where x.id = m.id;
    end if;
  elsif back then
    copy := private.removed_text(z.id);
    back := copy is not null and char_length(copy) between 1 and 1000 and m.deleted_by = 'moderator';
    if back then
      update public.messages x set body = copy, deleted_at = null, deleted_by = null where x.id = m.id;
    end if;
  end if;
  update private.message_removals x set
    review_answer = case when back then 'restored' else 'kept' end,
    reviewed_at = now(),
    reviewed_by = me
  where x.id = z.id;
  perform private.notify_removal(m.id, case when back then 'message_restored' else 'message_removed_kept' end);
  if back then
    perform private.chat_changed(m.id);
  end if;
  return case
    when back then 'restored'
    when coalesce(answer_message_removal_review.restore, false) then 'gone'
    else 'kept'
  end;
end;
$$;

-- As before (20261221120000_message_removals.sql), and the message's kind and the removal's report,
-- so a review of a removed photo shows it (reported_photo) and may put it back.
drop function public.moderation_message_removals();
create function public.moderation_message_removals()
returns table (
  id uuid,
  group_name text,
  rider_id uuid,
  display_name text,
  handle text,
  body text,
  reason text,
  created_at timestamptz,
  review_asked_at timestamptz,
  review_note text,
  mine boolean,
  kind text,
  report_id uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  return query
  select z.id, g.name, x.sender_id, p.display_name, p.handle, private.removed_text(z.id), z.reason,
    z.created_at, z.review_asked_at, z.review_note, z.created_by = (select auth.uid()),
    x.kind, z.report_id
  from private.message_removals z
  join public.messages x on x.id = z.message_id
  join public.profiles p on p.id = x.sender_id
  join public.conversations c on c.id = x.conversation_id
  left join public.groups g on g.id = c.group_id
  where z.review_asked_at is not null
    and z.review_answer is null
    and x.sender_id <> (select auth.uid())
  order by z.review_asked_at, z.id
  limit 50;
end;
$$;

revoke all on function public.moderation_message_removals() from public, anon;
grant execute on function public.moderation_message_removals() to authenticated;
revoke all on function private.can_see_held_photo(text) from public, anon, authenticated;
revoke all on function public.reported_photo(uuid) from public, anon;
-- The bucket's rule calls it as the signed-in rider; it only ever answers about the caller.
grant execute on function private.can_see_held_photo(text) to authenticated;
grant execute on function public.reported_photo(uuid) to authenticated;
