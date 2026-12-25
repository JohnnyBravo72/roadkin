-- A reported chat photo for moderators (M9b task 6, part 2, D83; supabase/migrations/
-- *_reported_photos.sql), with the project owner's two rules: every opening is in the audit log
-- (who, which report, when; never the photo), and the photo opens only through a 60-second link,
-- so moderators can't read the bucket themselves. Deleting a reported photo keeps it with the
-- report; a review puts it back. Runs in CI on every push (npm run test:db locally, which needs
-- Docker). One transaction, rolled back.
--
-- Riders (64xx, which no other test file uses): A sends photos to B, a friend, who reports one;
-- M and N are moderators; A is a moderator too, for the "own case" check.
begin;

create extension if not exists pgtap with schema extensions;

select plan(19);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             -- When the code was typed, as a real token says (D80: it counts for 12 hours).
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
create function pg_temp.n(key text) returns bigint language sql as $$
  select current_setting('t.' || key)::bigint
$$;
-- A's file for a slot: pg_temp.file('s1', '.webp') is <A>/<slot s1>.webp.
create function pg_temp.file(slot text, ending text) returns text language sql as $$
  select '00000000-0000-4000-8000-000000006401/' || current_setting('t.' || slot) || ending
$$;
-- A sends a photo in the chat with B; its slot is saved as `slot`, its message as `message`.
create function pg_temp.send(slot text, message text) returns void language plpgsql as $$
begin
  perform set_config('t.' || slot, public.start_photo(pg_temp.v('ab'))::text, true);
  insert into storage.objects (bucket_id, name) values
    ('chat-photos', pg_temp.file(slot, '.webp')), ('chat-photos', pg_temp.file(slot, '-preview.webp'));
  perform set_config('t.' || message, public.send_photo(pg_temp.v(slot), 800, 600)::text, true);
end;
$$;
create function pg_temp.seen() returns integer language sql as $$
  select count(*)::integer from storage.objects where bucket_id = 'chat-photos'
$$;
create function pg_temp.views() returns integer language sql as $$
  select count(*)::integer from public.admin_audit_log where action = 'view'
$$;

select ok(
  not has_function_privilege('anon', 'public.open_reported_photo(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.open_reported_photo(uuid)', 'execute'),
  'Only a signed-in session asks to open a reported photo, so the database checks who'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006401', 'ra@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006402', 'rb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006403', 'rm@example.test', '{"full_name": "Mārtiņš"}'),
  ('00000000-0000-4000-8000-000000006404', 'rn@example.test', '{"full_name": "Nora"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000064%';
insert into private.staff (user_id, role) values
  (pg_temp.rider('6401'), 'moderator'), (pg_temp.rider('6403'), 'moderator'),
  (pg_temp.rider('6404'), 'moderator');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('6401'), pg_temp.rider('6402'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('6401');
select set_config('t.ab', public.open_direct_chat(pg_temp.rider('6402'))::text, true);
select pg_temp.send('s1', 'm1');
select pg_temp.send('s2', 'm2');
select set_config('t.m3', public.send_message(pg_temp.v('ab'), 'Teksts, ne foto')::text, true);
select pg_temp.act_as('6402');
select public.report_message(pg_temp.n('m1'), 'harassment', null);
select public.report_message(pg_temp.n('m3'), 'other', null);
select pg_temp.act_as(null);
reset role;
select set_config('t.r1', (select id from public.reports
  where reporter_id = pg_temp.rider('6402') and (evidence ->> 'message_id')::bigint = pg_temp.n('m1'))::text, true);
select set_config('t.r3', (select id from public.reports
  where reporter_id = pg_temp.rider('6402') and (evidence ->> 'message_id')::bigint = pg_temp.n('m3'))::text, true);

-- ---------- who opens it ----------
set local role authenticated;
select pg_temp.act_as('6402');
select throws_ok($$ select public.open_reported_photo(pg_temp.v('r1')) $$, '42501',
  'moderation.forbidden', 'A rider doesn''t open a reported photo');
select pg_temp.act_as('6403', 'aal1');
select throws_ok($$ select public.open_reported_photo(pg_temp.v('r1')) $$, '42501',
  'moderation.forbidden', '...nor a moderator without the second factor');
select pg_temp.act_as('6403', 'aal2');
select is(pg_temp.seen(), 0, 'A moderator with it can''t read the bucket itself, not even the reported photo');
select is(public.open_reported_photo(pg_temp.v('r1')), pg_temp.file('s1', '.webp'),
  'Opening the reported photo gives its file, for the 60-second link');
select is(public.open_reported_photo(pg_temp.v('r3')), null, 'A report of a text holds no photo');
select pg_temp.act_as('6401', 'aal2');
select is(public.open_reported_photo(pg_temp.v('r1')), null,
  'A, a moderator too, gets nothing of a report about themselves');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select actor_id, action, table_name, row_id, after from public.admin_audit_log where action = 'view' $$,
  $$ values (pg_temp.rider('6403'), 'view'::text, 'reports'::text, current_setting('t.r1'),
             '{"opened": "reported photo"}'::jsonb) $$,
  'Each opening is in the audit log: who, which report, when; nothing for what wasn''t opened'
);
select ok(
  not exists (
    select 1 from public.admin_audit_log a
    where row_to_json(a)::text like '%' || current_setting('t.s1') || '%'
  ),
  'The audit log never names the photo''s file'
);

-- ---------- deleted, then put back ----------
set local role authenticated;
select pg_temp.act_as('6403', 'aal2');
select is(public.delete_reported_message(pg_temp.v('r1'), 'Aizskarošs foto'), 'done',
  'The moderator deletes the reported photo');
select is(public.open_reported_photo(pg_temp.v('r1')), pg_temp.file('s1', '.webp'),
  '...and can still open it with the report');
select pg_temp.act_as('6402');
select is(pg_temp.seen(), 2, 'B no longer sees it, only A''s other photo');
select pg_temp.act_as(null);
reset role;
select set_config('t.z1', (select id from private.message_removals where message_id = pg_temp.n('m1'))::text, true);
set local role authenticated;
select pg_temp.act_as('6401');
select is(public.ask_message_removal_review(pg_temp.v('z1'), 'Tā ir mana mote'), 'sent',
  'A asks for a review');
select pg_temp.act_as('6404', 'aal2');
select results_eq(
  $$ select kind, report_id, body from public.moderation_message_removals() $$,
  $$ values ('photo'::text, pg_temp.v('r1'), null::text) $$,
  'The review shows it is a photo, with its report to open it'
);
select is(public.answer_message_removal_review(pg_temp.v('z1'), true), 'restored',
  'Another moderator puts the photo back');
select pg_temp.act_as('6402');
select results_eq(
  $$ select kind, deleted_by, photo_path from public.conversation_messages(pg_temp.v('ab'), null, 50)
     where id = pg_temp.n('m1') $$,
  $$ values ('photo'::text, null::text, pg_temp.file('s1', '.webp')) $$,
  'B sees the photo again, as it was'
);

-- ---------- gone with the report ----------
select pg_temp.act_as(null);
reset role;
delete from public.reports where id = pg_temp.v('r1');
set local role authenticated;
select pg_temp.act_as('6403', 'aal2');
select is(public.open_reported_photo(pg_temp.v('r1')), null, 'Once the report goes, it opens no more');
select pg_temp.act_as(null);
reset role;
select ok(
  not exists (select 1 from private.held_chat_photos where report_id = pg_temp.v('r1')),
  '...and it is held no longer'
);
select is(pg_temp.views(), 2, 'Two openings, two entries in the audit log');

select * from finish();
rollback;
