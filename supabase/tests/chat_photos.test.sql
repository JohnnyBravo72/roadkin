-- Photos in chat (M9b task 3, D83; supabase/migrations/*_chat_photos.sql): the bucket, who uploads
-- and reads the files, at most 30 a day, and which files the cleanup function may delete. Files are
-- rows in storage.objects, written the way the Storage API writes them for a signed-in rider. Runs
-- in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (62xx, which no other test file uses): A sends; B is A's friend; S is a stranger; F is a
-- friend A removes; U is a friend who gets suspended.
begin;

create extension if not exists pgtap with schema extensions;

select plan(45);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', 'aal1')::text end, true);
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
  select '00000000-0000-4000-8000-000000006201/' || current_setting('t.' || slot) || ending
$$;
create function pg_temp.upload(slot text, ending text) returns void language sql as $$
  insert into storage.objects (bucket_id, name) values ('chat-photos', pg_temp.file(slot, ending))
$$;

-- ---------- structure ----------
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'chat-photos' $$,
  $$ values (false, 1048576::bigint, array['image/webp', 'image/jpeg']) $$,
  'The bucket is private, takes WebP or JPEG up to 1 MB'
);
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('private.chat_photo_slots'::regclass, 'private.message_photos'::regclass,
                 'private.held_chat_photos'::regclass))
  and not exists (
    select 1
    from unnest(array['private.chat_photo_slots', 'private.message_photos', 'private.held_chat_photos']) t
    cross join unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, t, p)
  ),
  'Nobody reads or writes slots, photo messages or held photos but the functions'
);
select ok(
  not has_function_privilege('anon', 'public.start_photo(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.send_photo(uuid, integer, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.chat_photo_files_to_delete(integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.chat_photo_files_in_use(text[])', 'execute')
  and not has_function_privilege('authenticated', 'private.chat_photo_cleanup()', 'execute')
  and not has_function_privilege('service_role', 'private.chat_photo_cleanup()', 'execute')
  and has_function_privilege('service_role', 'public.chat_photo_files_to_delete(integer)', 'execute')
  and has_function_privilege('service_role', 'public.chat_photo_files_in_use(text[])', 'execute'),
  'Visitors send no photo; only the cleanup function asks which files may go'
);
select is(
  (select count(*)::integer from cron.job
   where jobname = 'chat-photo-cleanup' and schedule = '*/10 * * * *'),
  1, 'The cleanup runs every 10 minutes'
);
select ok(
  (select prosrc ~ 'private\.chat_listeners\(s\.conversation_id, me\)' from pg_proc
   where oid = 'public.send_photo(uuid, integer, integer)'::regprocedure),
  'A photo signals only the chat''s listeners, with the same empty signal as a message'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006201', 'fa@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006202', 'fb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006203', 'fs@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-000000006204', 'ff@example.test', '{"full_name": "Frīdis"}'),
  ('00000000-0000-4000-8000-000000006205', 'fu@example.test', '{"full_name": "Uldis"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000062%';
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
select pg_temp.rider('6201'), pg_temp.rider(s), 'accepted', now()
from unnest(array['6202', '6204', '6205']) s;

-- ---------- a photo between friends ----------
set local role authenticated;
select pg_temp.act_as('6201');
select set_config('t.ab', public.open_direct_chat(pg_temp.rider('6202'))::text, true);
select set_config('t.af', public.open_direct_chat(pg_temp.rider('6204'))::text, true);
select set_config('t.au', public.open_direct_chat(pg_temp.rider('6205'))::text, true);
select set_config('t.s1', public.start_photo(pg_temp.v('ab'))::text, true);
select isnt(pg_temp.v('s1'), null, 'A asks to send a photo');
select lives_ok($$ select pg_temp.upload('s1', '.webp') $$, 'A uploads it into their own folder');
select lives_ok($$ select pg_temp.upload('s1', '-preview.webp') $$, '...and its preview');
select throws_ok($$ select pg_temp.upload('s1', '.jpg') $$, '42501', null,
  'No third file for one photo');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('chat-photos', '00000000-0000-4000-8000-000000006201/00000000-0000-4000-8000-0000000062ff.webp') $$,
  '42501', null, 'No file without a slot of A''s'
);
select results_eq(
  $$ select name from storage.objects where bucket_id = 'chat-photos' order by name $$,
  $$ values (pg_temp.file('s1', '-preview.webp')), (pg_temp.file('s1', '.webp')) $$,
  'A sees their own upload before sending it'
);

select pg_temp.act_as('6202');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('chat-photos', '00000000-0000-4000-8000-000000006202/' || current_setting('t.s1') || '.webp') $$,
  '42501', null, 'B can''t use A''s slot, even in B''s own folder'
);
select is_empty($$ select name from storage.objects where bucket_id = 'chat-photos' $$,
  'B sees nothing before A sends it');

select pg_temp.act_as('6201');
select throws_ok($$ select public.send_photo(pg_temp.v('s1'), 0, 1200) $$,
  '22023', 'chat.photo', 'No photo without its size');
select set_config('t.m1', public.send_photo(pg_temp.v('s1'), 1600, 1200)::text, true);
select throws_ok($$ select public.send_photo(pg_temp.v('s1'), 1600, 1200) $$,
  '22023', 'chat.photo_slot', 'A slot sends one photo only');

select pg_temp.act_as('6202');
select results_eq(
  $$ select kind, body, photo_path, photo_preview_path, photo_width, photo_height
     from public.conversation_messages(pg_temp.v('ab'), null, 50) where id = pg_temp.n('m1') $$,
  $$ values ('photo'::text, null::text, pg_temp.file('s1', '.webp'), pg_temp.file('s1', '-preview.webp'), 1600, 1200) $$,
  'B reads A''s photo message: no text, its two files and its size'
);
select is(
  (select count(*)::integer from storage.objects where bucket_id = 'chat-photos'),
  2, '...and may read both files'
);
select results_eq(
  $$ select last_kind, last_body from public.my_conversations() where id = pg_temp.v('ab') $$,
  $$ values ('photo'::text, null::text) $$,
  'The chat list knows the last message is a photo'
);

select pg_temp.act_as('6203');
select is_empty($$ select name from storage.objects where bucket_id = 'chat-photos' $$,
  'A stranger reads neither file');
select throws_ok($$ select public.start_photo(pg_temp.v('ab')) $$,
  '42501', 'chat.unavailable', '...and sends no photo into the chat');

-- ---------- uploads that are never sent ----------
select pg_temp.act_as('6201');
select set_config('t.s2', public.start_photo(pg_temp.v('ab'))::text, true);
select pg_temp.upload('s2', '.webp');
select throws_ok($$ select public.send_photo(pg_temp.v('s2'), 800, 600) $$,
  '22023', 'chat.photo_missing', 'No photo without its preview');
select pg_temp.act_as(null);
reset role;
update private.chat_photo_slots set created_at = now() - interval '11 minutes' where id = pg_temp.v('s2');
set local role authenticated;
select pg_temp.act_as('6201');
select throws_ok($$ select pg_temp.upload('s2', '-preview.webp') $$, '42501', null,
  'After 10 minutes nothing more is uploaded for it');
select throws_ok($$ select public.send_photo(pg_temp.v('s2'), 800, 600) $$,
  '22023', 'chat.photo_slot', '...nor is it sent');

-- ---------- which files may go ----------
select pg_temp.act_as(null);
reset role;
update storage.objects set created_at = now() - interval '20 minutes' where bucket_id = 'chat-photos';
set local role authenticated;
select pg_temp.act_as('6201');
select set_config('t.s3', public.start_photo(pg_temp.v('ab'))::text, true);
select pg_temp.upload('s3', '.webp');
select pg_temp.act_as(null);
set local role service_role;
select results_eq(
  $$ select name from public.chat_photo_files_to_delete(100) $$,
  $$ values (pg_temp.file('s2', '.webp')) $$,
  'Only the upload never sent may go: not the sent photo, nor one uploaded in the last 15 minutes'
);
select is(
  public.chat_photo_files_in_use(array[
    pg_temp.file('s1', '.webp'), pg_temp.file('s1', '-preview.webp'), pg_temp.file('s2', '.webp'),
    pg_temp.file('s3', '.webp')
  ]),
  3, 'The second look finds the sent photo''s files and the fresh upload in use, the old one not'
);

-- ---------- a report keeps the reported photo ----------
reset role;
set local role authenticated;
select pg_temp.act_as('6202');
select is(public.report_message(pg_temp.n('m1'), 'other', null), 'sent', 'B reports A''s photo');
select pg_temp.act_as(null);
reset role;
select ok(
  exists (
    select 1 from private.held_chat_photos h join public.reports r on r.id = h.report_id
    where r.reporter_id = pg_temp.rider('6202') and h.message_id = pg_temp.n('m1')
      and h.path = pg_temp.file('s1', '.webp') and h.preview_path = pg_temp.file('s1', '-preview.webp')
  )
  and (select evidence -> 'messages' -> -1 ->> 'kind' = 'photo'
         and evidence::text not like '%' || current_setting('t.s1') || '%'
       from public.reports where reporter_id = pg_temp.rider('6202') and context = 'message'),
  'The report holds the photo, and its copy says a photo was sent without naming a file'
);
set local role authenticated;
select pg_temp.act_as('6201');
select is(public.delete_message(pg_temp.n('m1')), 'deleted', 'A deletes the photo');
select pg_temp.act_as('6202');
select ok(
  not exists (select 1 from storage.objects where bucket_id = 'chat-photos')
  and (select photo_path from public.conversation_messages(pg_temp.v('ab'), null, 50)
       where id = pg_temp.n('m1')) is null,
  'B reads neither the message''s files nor their names any more'
);
select pg_temp.act_as(null);
set local role service_role;
select results_eq(
  $$ select name from public.chat_photo_files_to_delete(100) $$,
  $$ values (pg_temp.file('s2', '.webp')) $$,
  'The reported photo stays while its report does'
);
reset role;
delete from public.reports where reporter_id = pg_temp.rider('6202');
set local role service_role;
select results_eq(
  $$ select name from public.chat_photo_files_to_delete(100) order by name $$,
  $$ select unnest(array[pg_temp.file('s1', '-preview.webp'), pg_temp.file('s1', '.webp'),
                         pg_temp.file('s2', '.webp')]) order by 1 $$,
  'Once the report goes, the deleted photo''s files may go too'
);

-- ---------- 12 months ----------
reset role;
set local role authenticated;
select pg_temp.act_as('6201');
select set_config('t.s4', public.start_photo(pg_temp.v('ab'))::text, true);
select pg_temp.upload('s4', '.jpg');
select pg_temp.upload('s4', '-preview.jpg');
select set_config('t.m4', public.send_photo(pg_temp.v('s4'), 800, 600)::text, true);
select pg_temp.act_as(null);
reset role;
update storage.objects set created_at = now() - interval '13 months' where name like '%' || current_setting('t.s4') || '%';
set local role service_role;
select is_empty(
  $$ select name from public.chat_photo_files_to_delete(100) where name like '%' || current_setting('t.s4') || '%' $$,
  'A JPEG photo is sent too, and stays while its message does'
);
reset role;
update public.messages set created_at = now() - interval '13 months' where id = pg_temp.n('m4');
select private.delete_old_messages();
set local role service_role;
select is(
  (select count(*)::integer from public.chat_photo_files_to_delete(100)
   where name like '%' || current_setting('t.s4') || '%'),
  2, 'Older than 12 months, its message goes and so may its files'
);

-- ---------- an ended friendship ----------
reset role;
set local role authenticated;
select pg_temp.act_as('6201');
select set_config('t.s5', public.start_photo(pg_temp.v('af'))::text, true);
select pg_temp.upload('s5', '.webp');
select pg_temp.upload('s5', '-preview.webp');
select set_config('t.m5', public.send_photo(pg_temp.v('s5'), 800, 600)::text, true);
select pg_temp.act_as('6204');
select is((select count(*)::integer from storage.objects where bucket_id = 'chat-photos'), 2,
  'F sees the photo A sent');
select pg_temp.act_as('6201');
select public.remove_kin(pg_temp.rider('6204'));
select pg_temp.act_as('6204');
select is_empty($$ select name from storage.objects where bucket_id = 'chat-photos' $$,
  'Once A ends the friendship, F reads it no more');

-- ---------- 30 a day ----------
select pg_temp.act_as(null);
reset role;
insert into private.chat_photo_slots (rider_id, conversation_id)
select pg_temp.rider('6201'), pg_temp.v('ab') from generate_series(1, 29 - (
  select count(*)::integer from private.chat_photo_slots where rider_id = pg_temp.rider('6201')
));
set local role authenticated;
select pg_temp.act_as('6201');
select lives_ok($$ select public.start_photo(pg_temp.v('ab')) $$, 'The 30th photo of the day is asked for');
select throws_ok($$ select public.start_photo(pg_temp.v('ab')) $$,
  '22023', 'chat.photo_daily_limit', '...the 31st is refused');
select pg_temp.act_as(null);
reset role;
update private.chat_photo_slots set created_at = now() - interval '25 hours'
where id = pg_temp.v('s1');
set local role authenticated;
select pg_temp.act_as('6201');
select set_config('t.s7', public.start_photo(pg_temp.v('ab'))::text, true);
select isnt(pg_temp.v('s7'), null, 'A day after a photo there is room for one more');
select pg_temp.upload('s7', '.webp');
select pg_temp.upload('s7', '-preview.webp');
select pg_temp.act_as(null);
reset role;
select private.chat_photo_cleanup();
select is_empty(
  $$ select 1 from private.chat_photo_slots where created_at <= now() - interval '24 hours' $$,
  'The job deletes slots older than a day, and calls nothing without its secrets'
);

-- ---------- the switches ----------
update private.app_switches set is_on = false where key = 'pins_photos_direct';
set local role authenticated;
select pg_temp.act_as('6201');
select throws_ok($$ select public.start_photo(pg_temp.v('ab')) $$,
  '42501', 'chat.photos_off', 'With its switch off no photo is asked for');
select throws_ok($$ select public.send_photo(pg_temp.v('s7'), 800, 600) $$,
  '42501', 'chat.photos_off', '...nor one already uploaded sent');
select pg_temp.act_as(null);
reset role;
update private.app_switches set is_on = true where key = 'pins_photos_direct';
set local role authenticated;
select pg_temp.act_as('6201');
select set_config('t.g', public.create_group('Bildes', null, 'vidzeme', 'invite')::text, true);
select set_config('t.gc', (select id from public.conversations where group_id = pg_temp.v('g'))::text, true);
select throws_ok($$ select public.start_photo(pg_temp.v('gc')) $$,
  '42501', 'chat.photos_off', 'Groups stay off until their switch is turned on');

-- ---------- a suspended rider ----------
select pg_temp.act_as(null);
reset role;
insert into private.suspensions (rider_id, reason) values (pg_temp.rider('6205'), 'Tests');
set local role authenticated;
select pg_temp.act_as('6205');
select throws_ok($$ select public.start_photo(pg_temp.v('au')) $$,
  '42501', 'account.suspended', 'A suspended rider sends no photo');

-- ---------- with the account, and nowhere else ----------
select pg_temp.act_as(null);
reset role;
select ok(
  (select count(*) from public.rider_storage_objects(pg_temp.rider('6201')) o
   where o.bucket_id = 'chat-photos') >= 4,
  'Deleting A''s account finds A''s chat photos (in A''s own folder)'
);
select ok(
  not exists (
    select 1 from public.admin_audit_log a where row_to_json(a)::text like '%' || current_setting('t.s1') || '%'
  ) and not exists (
    select 1 from realtime.messages m where row_to_json(m)::text like '%' || current_setting('t.s1') || '%'
  ),
  'No file name in the audit log or a live update'
);

select * from finish();
rollback;
