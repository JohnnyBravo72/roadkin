-- M7 task 12, part 3: a moderator deletes a reported message, with a review (RK-225, RK-108;
-- D54). docs/ARCHITECTURE.md §4 and §5.
--
-- - From a message's report, a moderator deletes that message with a reason: its text goes, and the
--   chat shows it as removed by a moderator. The report counts as actioned, so its reporter hears
--   action was taken (*_review_changes.sql). Each removal is a row of private.message_removals, in
--   the audit log, which keeps no text: what a review may put back is the report's own copy.
-- - The writer is told (message_removed, always pushed), sees why in the chat, and may ask once for
--   a review; a moderator keeps the removal or puts the message back, and the writer is told either
--   way. Staff read nothing but what was reported: the message and the five before it.
-- - A report that goes (12 months after it was handled, or with the reported rider's account) leaves
--   in the audit log only what was decided, never the reported copy or the reporter's words, so no
--   message outlives D54's 12 months there (the audit log is kept 24).

-- ---------- removals ----------
create table private.message_removals (
  id uuid primary key default gen_random_uuid(),
  message_id bigint not null references public.messages (id) on delete cascade,
  -- Shown to the writer.
  reason text not null check (char_length(reason) between 1 and 500),
  report_id uuid references public.reports (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  review_asked_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  review_answer text check (review_answer in ('kept', 'restored')),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);

comment on table private.message_removals is
  'A moderator deleted a reported message (M7 task 12), with a reason its writer may ask to have reviewed. No text: a review puts back the report''s copy. Goes with the message. In the audit log.';

create index message_removals_message_idx on private.message_removals (message_id);
create index message_removals_report_idx on private.message_removals (report_id);
create index message_removals_created_by_idx on private.message_removals (created_by);
create index message_removals_reviewed_by_idx on private.message_removals (reviewed_by);

alter table private.message_removals enable row level security;
revoke all on table private.message_removals from public, anon, authenticated, service_role;
-- No policy: only the functions below, with their owner's rights, read or write it.

create trigger message_removals_audit
  after insert or update or delete on private.message_removals
  for each row execute function private.audit('id');

-- ---------- the writer's notices ----------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined', 'group_ride',
  'group_reset', 'group_reset_kept', 'group_reset_restored',
  'report_actioned', 'report_dismissed',
  'message_removed', 'message_removed_kept', 'message_restored'
));

-- As before (20261219120000_group_resets.sql), and a moderator's decision about a rider's message
-- is always pushed, like a suspension's: it is about what the rider wrote.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind like 'report\_%' or wants_push.kind like 'group\_reset%'
    or wants_push.kind = 'group_opening' or wants_push.kind like 'message\_%' or coalesce(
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

-- One notice to a message's writer, naming the chat's group; it opens the chat.
create function private.notify_removal(message bigint, kind text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  writer uuid;
  grp uuid;
begin
  select x.sender_id, c.group_id into writer, grp
  from public.messages x
  join public.conversations c on c.id = x.conversation_id
  where x.id = notify_removal.message;
  if writer is null then
    return;
  end if;
  insert into public.notifications (rider_id, kind, group_id, destination_name)
  values (
    writer, notify_removal.kind, grp,
    left((select g.name from public.groups g where g.id = grp), 80)
  );
  perform private.inbox_signal(writer);
exception
  when others then
    raise warning 'private.notify_removal: % not written (%)', notify_removal.kind, sqlstate;
end;
$$;

-- Everyone who reads the message's chat, and its writer, read it again (an empty broadcast).
create function private.chat_changed(message bigint)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  m public.messages%rowtype;
  someone uuid;
begin
  select * into m from public.messages x where x.id = chat_changed.message;
  if not found then
    return;
  end if;
  for someone in select private.chat_listeners(m.conversation_id, m.sender_id) loop
    perform private.chat_signal(someone);
  end loop;
  perform private.chat_signal(m.sender_id);
end;
$$;

-- ---------- the moderator ----------
-- Deletes the reported message with a reason the writer sees. Answers 'done', 'not_open' (handled
-- already) or 'gone' (deleted already, or no longer there). Errors: moderation.forbidden,
-- moderation.own (42501), moderation.reason, moderation.not_message (22023), moderation.not_found
-- (P0002).
create function public.delete_reported_message(report uuid, reason text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  tidy text := nullif(btrim(coalesce(delete_reported_message.reason, '')), '');
  r public.reports%rowtype;
  m public.messages%rowtype;
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  if tidy is null or char_length(tidy) > 500 then
    raise exception 'moderation.reason' using errcode = '22023';
  end if;
  select * into r from public.reports p where p.id = delete_reported_message.report for update;
  if not found then
    raise exception 'moderation.not_found' using errcode = 'P0002';
  end if;
  if r.context <> 'message' or jsonb_typeof(r.evidence -> 'message_id') is distinct from 'number' then
    raise exception 'moderation.not_message' using errcode = '22023';
  end if;
  if r.target_rider_id = me then
    raise exception 'moderation.own' using errcode = '42501';
  end if;
  if r.status <> 'open' and not exists (
    select 1 from private.report_reviews v where v.report_id = r.id and v.answered_at is null
  ) then
    return 'not_open';
  end if;
  select * into m from public.messages x where x.id = (r.evidence ->> 'message_id')::bigint for update;
  if not found or m.deleted_at is not null then
    return 'gone';
  end if;

  update public.messages x set body = null, deleted_at = now(), deleted_by = 'moderator'
  where x.id = m.id;
  insert into private.message_removals (message_id, reason, report_id, created_by)
  values (m.id, tidy, r.id, me);
  perform private.notify_removal(m.id, 'message_removed');
  perform private.chat_changed(m.id);

  update public.reports p set
    status = 'actioned', action = 'delete message', handled_by = me, handled_at = now()
  where p.id = r.id;
  update private.report_reviews v set answered_at = now()
  where v.report_id = r.id and v.answered_at is null;
  return 'done';
end;
$$;

-- ---------- the writer sees why, and may ask for a review ----------
-- The removals of the signed-in rider's own messages in a chat they read, from the last 30 days.
create function public.my_message_removals(conversation uuid)
returns table (
  id uuid,
  message_id bigint,
  reason text,
  created_at timestamptz,
  review_asked_at timestamptz,
  review_answer text
)
language sql
stable
security definer
set search_path = ''
as $$
  select z.id, z.message_id, z.reason, z.created_at, z.review_asked_at, z.review_answer
  from private.message_removals z
  join public.messages x on x.id = z.message_id
  where x.conversation_id = my_message_removals.conversation
    and x.sender_id = (select auth.uid())
    and private.can_read_conversation(my_message_removals.conversation)
    and z.created_at > now() - interval '30 days'
  order by z.created_at desc, z.id
$$;

-- Once a removal, by the message's writer, with a note. Answers 'sent', 'already' or 'none'.
-- Errors: moderation.note (22023).
create function public.ask_message_removal_review(removal uuid, note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  tidy text := nullif(btrim(coalesce(ask_message_removal_review.note, '')), '');
  z private.message_removals%rowtype;
begin
  if char_length(tidy) > 500 then
    raise exception 'moderation.note' using errcode = '22023';
  end if;
  select * into z from private.message_removals x where x.id = ask_message_removal_review.removal for update;
  if not found or not exists (
    select 1 from public.messages x where x.id = z.message_id and x.sender_id = me
  ) or z.created_at <= now() - interval '30 days' then
    return 'none';
  end if;
  if z.review_asked_at is not null then
    return 'already';
  end if;
  update private.message_removals x set review_asked_at = now(), review_note = tidy where x.id = z.id;
  perform private.notify_staff('staff_review_asked', me);
  return 'sent';
end;
$$;

-- The text a removal took away, from the report's copy.
create function private.removed_text(removal uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select e ->> 'body'
  from private.message_removals z
  join public.reports r on r.id = z.report_id
  cross join lateral jsonb_array_elements(coalesce(r.evidence -> 'messages', '[]'::jsonb)) e
  where z.id = removed_text.removal
    and e ->> 'id' = z.message_id::text
  limit 1
$$;

-- For moderators: removals waiting for a review, oldest request first, with the message as it was
-- reported and the writer's words. Never their own message.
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
  mine boolean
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
    z.created_at, z.review_asked_at, z.review_note, z.created_by = (select auth.uid())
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

-- A moderator keeps the removal or puts the message back as it was reported. The writer is told
-- either way. Answers 'kept', 'restored', 'gone' (no copy to put back: kept) or 'not_asked'.
-- Errors: moderation.forbidden, moderation.own (42501).
create function public.answer_message_removal_review(removal uuid, restore boolean)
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
  if back then
    copy := private.removed_text(z.id);
    back := copy is not null and char_length(copy) between 1 and 1000 and m.deleted_by = 'moderator';
  end if;
  if back then
    update public.messages x set body = copy, deleted_at = null, deleted_by = null where x.id = m.id;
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

-- ---------- reports that go ----------
-- An update is logged as before (what changed). A report that goes leaves only what was decided:
-- not what was reported, nor the reporter's words.
drop trigger reports_audit on public.reports;
create trigger reports_audit
  after update on public.reports
  for each row execute function private.audit('id');

create function private.reports_audit_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_log (actor_id, action, table_name, row_id, before, after)
  values (
    (select auth.uid()), 'delete', tg_table_name, old.id::text,
    jsonb_build_object(
      'context', old.context, 'reason', old.reason, 'status', old.status, 'action', old.action,
      'handled_by', old.handled_by, 'handled_at', old.handled_at, 'created_at', old.created_at
    ),
    null
  );
  return null;
end;
$$;

create trigger reports_audit_gone
  after delete on public.reports
  for each row execute function private.reports_audit_gone();

-- ---------- who may call what ----------
revoke all on function private.notify_removal(bigint, text) from public, anon, authenticated;
revoke all on function private.chat_changed(bigint) from public, anon, authenticated;
revoke all on function private.removed_text(uuid) from public, anon, authenticated;
revoke all on function private.reports_audit_gone() from public, anon, authenticated;
revoke all on function public.delete_reported_message(uuid, text) from public, anon;
revoke all on function public.my_message_removals(uuid) from public, anon;
revoke all on function public.ask_message_removal_review(uuid, text) from public, anon;
revoke all on function public.moderation_message_removals() from public, anon;
revoke all on function public.answer_message_removal_review(uuid, boolean) from public, anon;
grant execute on function public.delete_reported_message(uuid, text) to authenticated;
grant execute on function public.my_message_removals(uuid) to authenticated;
grant execute on function public.ask_message_removal_review(uuid, text) to authenticated;
grant execute on function public.moderation_message_removals() to authenticated;
grant execute on function public.answer_message_removal_review(uuid, boolean) to authenticated;
