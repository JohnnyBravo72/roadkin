-- Reviewing flagged check-ins (M10 task 5; supabase/migrations/*_checkin_review.sql): who sees the
-- waiting quests, what they see, opening a photo (in the audit log, through the 60-second link),
-- and what approving and rejecting do; the rider told (an inbox entry, the reason never pushed);
-- a rejected check-in's photo going 30 days after the decision unless a report is open. Runs in CI on every push (npm run test:db locally, which
-- needs Docker). One transaction, rolled back.
--
-- Riders (68xx, which no other test file uses): A checks in at Rīga, then Liepāja at once (travel);
-- C is flagged for travel by hand; M is a moderator; A is one too, for the "own case" check.
begin;

create extension if not exists pgtap with schema extensions;

select plan(40);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.id(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000068' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
-- The signed-in rider checks in at a checkpoint and sends the photo; the check-in is kept as `key`.
create function pg_temp.check_in(key text, checkpoint uuid, lat float, lng float) returns text
language plpgsql as $$
declare
  answer record;
begin
  select * into answer from public.start_checkin(checkpoint, lat, lng, 10);
  if answer.result <> 'ok' then
    return answer.result;
  end if;
  perform set_config('t.' || key, answer.checkin::text, true);
  insert into storage.objects (bucket_id, name)
  values ('checkin-photos', (select auth.uid())::text || '/' || answer.checkin::text || '.webp');
  return public.finish_checkin(answer.checkin);
end;
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006801', 'ra@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006803', 'rc@example.test', '{"full_name": "Cilda"}'),
  ('00000000-0000-4000-8000-000000006804', 'rm@example.test', '{"full_name": "Mārtiņš"}');
insert into private.staff (user_id, role) values
  (pg_temp.rider('6801'), 'moderator'), (pg_temp.rider('6804'), 'moderator');
insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'review-test', '{"en": "Review", "lv": "Pārskats"}', 'compass', 'published');
insert into public.quests (id, kind, theme_id, title, route, points) values
  (pg_temp.id('a1'), 'thematic', pg_temp.id('e1'), '{"en": "Rīga", "lv": "Rīga"}',
   'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 100),
  (pg_temp.id('a2'), 'thematic', pg_temp.id('e1'), '{"en": "Liepāja", "lv": "Liepāja"}',
   'SRID=4326;LINESTRING(21.010 56.510, 21.020 56.510)', 200);
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location) values
  (pg_temp.id('c1'), pg_temp.id('a1'), 1, '{"en": "Dome", "lv": "Doms"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography),
  (pg_temp.id('c2'), pg_temp.id('a2'), 1, '{"en": "Harbour", "lv": "Osta"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(21.010, 56.510), 4326)::extensions.geography);
update public.quests set status = 'published' where id in (pg_temp.id('a1'), pg_temp.id('a2'));
insert into public.push_subscriptions (rider_id, endpoint, p256dh, auth)
values (pg_temp.rider('6803'), 'https://push.example.test/c-phone', repeat('a', 87), repeat('b', 22));

set local role authenticated;
select pg_temp.act_as('6801');
select pg_temp.check_in('k1', pg_temp.id('c1'), 56.950, 24.100) = 'done' as riga;
select pg_temp.check_in('k2', pg_temp.id('c2'), 56.510, 21.010) = 'done' as liepaja;
select pg_temp.act_as('6803');
select set_config('t.k3', (select checkin::text from public.start_checkin(pg_temp.id('c2'), 56.510, 21.010, 10)), true);
insert into storage.objects (bucket_id, name)
values ('checkin-photos', '00000000-0000-4000-8000-000000006803/' || current_setting('t.k3') || '.webp');
select pg_temp.act_as(null);
reset role;
update public.checkins set flags = array['travel'] where id = pg_temp.v('k3');
set local role authenticated;
select pg_temp.act_as('6803');
select public.finish_checkin(pg_temp.v('k3')) = 'done' as flagged;
select pg_temp.act_as(null);
reset role;
select set_config('t.ra', (select id::text from public.quest_runs where rider_id = pg_temp.rider('6801') and quest_id = pg_temp.id('a2')), true);
select set_config('t.rc', (select id::text from public.quest_runs where rider_id = pg_temp.rider('6803')), true);
-- In one transaction every check-in has the same time: A's Rīga one was 5 minutes before.
update public.checkins set created_at = now() - interval '5 minutes' where id = pg_temp.v('k1');

-- ---------- the photo stays while the review waits (30 Dec 2026) ----------
create function pg_temp.photo(key text) returns text language sql as $$
  select (select auth.uid())::text || '/' || current_setting('t.' || key) || '.webp'
$$;
set local role authenticated;
select pg_temp.act_as('6803');
select ok(private.checkin_photo_in_review(pg_temp.photo('k3')), 'C can''t delete the photo while its review waits');
select pg_temp.act_as('6801');
select ok(not private.checkin_photo_in_review(pg_temp.photo('k1')), 'A photo of a quest nobody reviews can go');
select pg_temp.act_as(null);
reset role;
select ok(
  (select qual like '%NOT private.checkin_photo_in_review(name)%' from pg_policies
   where schemaname = 'storage' and cmd = 'DELETE' and qual like '%checkin-photos%'),
  'The rule for deleting check-in photos asks it'
);

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'private.checkin_reviews'::regclass)
  and not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.checkin_reviews', p)
  )
  and exists (select 1 from pg_trigger where tgname = 'checkin_reviews_audit'),
  'Decisions are written only by the function, and each is in the audit log'
);
select ok(
  not has_function_privilege('anon', 'public.checkin_review_queue()', 'execute')
  and not has_function_privilege('service_role', 'public.open_checkin_photo(uuid)', 'execute'),
  'Visitors see no queue; only a signed-in session opens a photo'
);
select results_eq(
  $$ select review, status from public.quest_runs where id in (pg_temp.v('ra'), pg_temp.v('rc')) order by rider_id $$,
  $$ values ('pending'::text, 'active'::text), ('pending'::text, 'active'::text) $$,
  'Both flagged quests wait for review instead of paying'
);

-- ---------- who sees the queue ----------
set local role authenticated;
select pg_temp.act_as('6803');
select throws_ok($$ select * from public.checkin_review_queue() $$, '42501', 'moderation.forbidden',
  'A rider sees no queue');
select pg_temp.act_as('6804', 'aal1');
select throws_ok($$ select * from public.checkin_review_queue() $$, '42501', 'moderation.forbidden',
  '...nor a moderator without the second factor');
select pg_temp.act_as('6804', 'aal2');
select results_eq(
  $$ select display_name, quest_title ->> 'en', quest_points from public.checkin_review_queue() order by display_name $$,
  $$ values ('Anna'::text, 'Liepāja'::text, 200), ('Cilda'::text, 'Liepāja'::text, 200) $$,
  'A moderator with it sees both waiting quests'
);
select results_eq(
  $$ select c ->> 'flags', (c ->> 'previous_km')::numeric between 185 and 200, (c ->> 'has_photo')::boolean
     from public.checkin_review_queue(), jsonb_array_elements(checkins) c
     where display_name = 'Anna' $$,
  $$ values ('["travel"]'::text, true, true) $$,
  'For travel: how far from the previous check-in, and that there is a photo; never a speed'
);
select is_empty($$ select 1 from public.checkins $$, '...and still reads no check-in directly');
select pg_temp.act_as('6801', 'aal2');
select is_empty($$ select 1 from public.checkin_review_queue() where display_name = 'Anna' $$,
  'A, a moderator too, never sees their own');

-- ---------- nobody else to review it ----------
select results_eq($$ select run_id, quest_title ->> 'en' from public.checkin_reviews_stuck() $$,
  $$ values (pg_temp.v('ra'), 'Liepāja'::text) $$,
  'While M has no authenticator app, nobody can review A''s own quest, and A is told');
select pg_temp.act_as('6804', 'aal2');
select is_empty($$ select 1 from public.checkin_reviews_stuck() $$,
  'M hears nothing of it: M can review it now');
select pg_temp.act_as(null);
reset role;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values (pg_temp.id('f1'), pg_temp.rider('6804'), 'phone', 'totp', 'verified', now(), now());
set local role authenticated;
select pg_temp.act_as('6801', 'aal2');
select is_empty($$ select 1 from public.checkin_reviews_stuck() $$,
  'Once M has one, A''s quest just waits for M');

-- ---------- a photo ----------
select pg_temp.act_as('6804', 'aal2');
select is(public.open_checkin_photo(pg_temp.v('k2')),
  '00000000-0000-4000-8000-000000006801/' || current_setting('t.k2') || '.webp',
  'Opening a flagged check-in''s photo gives its file, for the 60-second link');
select is(public.open_checkin_photo(pg_temp.v('k1')), null,
  'A check-in in a quest not waiting for review doesn''t open');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select actor_id, table_name, row_id from public.admin_audit_log where action = 'view' $$,
  $$ values (pg_temp.rider('6804'), 'checkins'::text, current_setting('t.k2')) $$,
  'The opening is in the audit log, once'
);

-- ---------- approving ----------
set local role authenticated;
select pg_temp.act_as('6804', 'aal2');
select is(public.answer_checkin_review(pg_temp.v('ra'), true), 'approved', 'The moderator approves A''s quest');
select is(public.answer_checkin_review(pg_temp.v('ra'), false, 'Late'), 'not_pending', '...once');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select r.status, r.review, l.amount from public.quest_runs r
     join public.points_ledger l on l.kind = 'quest' and l.source_id = r.id where r.id = pg_temp.v('ra') $$,
  $$ values ('completed'::text, 'approved'::text, 200) $$,
  'Approved: the quest is complete and pays its points'
);
set local role authenticated;
select pg_temp.act_as('6801');
select results_eq(
  $$ select kind, quest_id, destination_name, note from public.my_notifications() where kind like 'checkin\_%' $$,
  $$ values ('checkin_approved'::text, pg_temp.id('a2'), 'Liepāja'::text, null::text) $$,
  'A is told, with the quest'
);
select pg_temp.act_as(null);
reset role;
select ok(private.wants_push(pg_temp.rider('6801'), 'checkin_rejected'), 'A review''s decision is pushed');

-- ---------- rejecting ----------
set local role authenticated;
select pg_temp.act_as('6804', 'aal2');
select throws_ok($$ select public.answer_checkin_review(pg_temp.v('rc'), false, '  ') $$,
  '22023', 'moderation.reason', 'A rejection needs a reason');
select is(public.answer_checkin_review(pg_temp.v('rc'), false, 'The photo isn''t at the harbour'), 'rejected',
  'The moderator rejects C''s check-ins with a reason');
select pg_temp.act_as('6803');
select results_eq(
  $$ select review, status, review_note from public.quest_runs where id = pg_temp.v('rc') $$,
  $$ values ('rejected'::text, 'active'::text, 'The photo isn''t at the harbour'::text) $$,
  'C sees why, and the quest is still open'
);
select is_empty($$ select 1 from public.points_ledger $$, '...and got no points');
select results_eq(
  $$ select kind, note from public.my_notifications() where kind like 'checkin\_%' $$,
  $$ values ('checkin_rejected'::text, 'The photo isn''t at the harbour'::text) $$,
  '...and is told, with the reason in the inbox'
);
select ok(not private.checkin_photo_in_review(pg_temp.photo('k3')), '...and may delete the photo now');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select kind, quest_id, destination_name from public.push_job(
       (select id from public.notifications where kind = 'checkin_rejected')) $$,
  $$ values ('checkin_rejected'::text, pg_temp.id('a2'), 'Liepāja'::text) $$,
  'The push names the quest, to open its page'
);
select ok(
  not exists (
    select 1 from pg_proc
    where oid = 'public.push_job(uuid)'::regprocedure and 'note' = any(proargnames)
  ),
  '...and never the reason'
);
set local role authenticated;
select pg_temp.act_as('6803');
select is(pg_temp.check_in('k4', pg_temp.id('c2'), 56.510, 21.010), 'done', 'C checks in there again');
select is((select status from public.quest_runs where id = pg_temp.v('rc')), 'completed',
  '...and this time the quest completes');

-- ---------- a rejected check-in's photo goes after 30 days ----------
select pg_temp.act_as(null);
reset role;
set local role service_role;
select is_empty($$ select name from public.checkin_photo_files_to_delete(100) $$,
  'Just after the decision, no check-in photo may go');
reset role;
update public.checkins set reviewed_at = now() - interval '31 days' where id = pg_temp.v('k3');
set local role service_role;
select results_eq($$ select name from public.checkin_photo_files_to_delete(100) $$,
  $$ values ('00000000-0000-4000-8000-000000006803/' || current_setting('t.k3') || '.webp') $$,
  '30 days after it, the rejected check-in''s photo may go, and only that one'
);
select is(
  public.checkin_photo_files_in_use(array[
    '00000000-0000-4000-8000-000000006803/' || current_setting('t.k3') || '.webp',
    '00000000-0000-4000-8000-000000006803/' || current_setting('t.k4') || '.webp',
    '00000000-0000-4000-8000-000000006801/' || current_setting('t.k2') || '.webp'
  ]),
  2, 'The second look keeps the check-in done later and the approved quest''s photo'
);
reset role;
insert into public.reports (reporter_id, target_rider_id, context, reason)
values (pg_temp.rider('6804'), pg_temp.rider('6803'), 'profile', 'fake');
set local role service_role;
select is_empty($$ select name from public.checkin_photo_files_to_delete(100) $$,
  'While a report about the rider is open, it stays');
reset role;
update public.reports set status = 'dismissed', handled_at = now() where target_rider_id = pg_temp.rider('6803');
set local role service_role;
select is((select count(*)::integer from public.checkin_photo_files_to_delete(100)), 1,
  'Once the report is handled, it may go again');
select ok(
  not has_function_privilege('authenticated', 'public.checkin_photo_files_to_delete(integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.checkin_photo_files_in_use(text[])', 'execute'),
  'Only the cleanup function asks which check-in photos may go'
);
reset role;
select lives_ok($$ select private.chat_photo_cleanup() $$,
  'The cleanup job looks at check-in photos too, and calls nothing without its secrets');

select * from finish();
rollback;
