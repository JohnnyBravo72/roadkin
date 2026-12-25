-- M9b task 6, part 2: a reported photo shown to moderators as evidence (D83). docs/ARCHITECTURE.md
-- §5.
--
-- A report of a photo message holds that photo until the report goes (*_chat_photos.sql). With the
-- project owner's two rules of 24 Dec 2026:
--   1. Each time a moderator opens a reported photo, the audit log says so: who, which report and
--      when, never the photo or its file.
--   2. It opens only through a link valid for at most 60 seconds, and the app never keeps it.
-- So moderators have no read rule on the chat-photos bucket at all. open_reported_photo(report)
-- checks the moderator (the second factor, never their own case), writes the audit entry and gives
-- the file's name to the reported-photo Edge Function, which makes the 60-second link with the
-- service role. A moderator deletes a reported photo as any reported message; a review can now put
-- it back, as long as the report still holds it.

-- ---------- the audit log also records a photo opened ----------
alter table public.admin_audit_log drop constraint admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check
  check (action in ('insert', 'update', 'delete', 'view'));

comment on table public.admin_audit_log is
  'What staff changed, when and who, written by the trigger private.audit(); and each reported photo a moderator opened (action view, the report as row_id), written by open_reported_photo. Admins read it; kept 24 months; nobody changes it.';

-- ---------- a moderator opens a reported photo ----------
-- The file of the photo a report holds, for the reported-photo Edge Function, which calls this with
-- the moderator's own session and gives back a link valid for 60 seconds. Every opening is in the
-- audit log. Null, and nothing logged, when the report holds no photo or is about the moderator.
-- Errors: moderation.forbidden (42501).
create function public.open_reported_photo(report uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  photo text;
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  select h.path into photo
  from private.held_chat_photos h
  join public.reports r on r.id = h.report_id
  where h.report_id = open_reported_photo.report
    and r.target_rider_id <> me;
  if photo is null then
    return null;
  end if;
  insert into public.admin_audit_log (actor_id, action, table_name, row_id, after)
  values (me, 'view', 'reports', open_reported_photo.report::text,
          jsonb_build_object('opened', 'reported photo'));
  return photo;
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
-- so a review of a removed photo can open it (open_reported_photo) and may put it back.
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
revoke all on function public.open_reported_photo(uuid) from public, anon, service_role;
grant execute on function public.moderation_message_removals() to authenticated;
-- With the moderator's own session (the Edge Function passes it on), so the database checks them.
grant execute on function public.open_reported_photo(uuid) to authenticated;
