-- Quest check-ins (M10 task 1; supabase/migrations/*_checkins.sql, *_checkin_gps.sql): the server
-- decides with one reading (open quest, own run, order, accuracy 100 m, the checkpoint's radius with
-- up to 50 m for the reading's error, 300 far tries an hour),
-- keeps only the distance and accuracy, and gives 10 minutes for a photo from the rider's own
-- folder; finish_checkin needs it. Runs in CI on every push (npm run test:db locally, which needs
-- Docker). One transaction, rolled back.
--
-- Riders (66xx, which no other test file uses): A checks in; B is another rider; C tries too often.
-- Quests: Q1 three checkpoints a few hundred metres apart in Rīga; Q2 in order; Q3 one checkpoint in
-- Liepāja (for the travel flag); QD a draft; QE ended yesterday.
begin;

create extension if not exists pgtap with schema extensions;

select plan(49);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', 'aal1')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.id(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000066' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
create function pg_temp.point(lng float, lat float) returns extensions.geography language sql immutable as $$
  select extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
$$;
-- Check in at a checkpoint and keep the answer's check-in as `key`.
create function pg_temp.check_in(key text, checkpoint uuid, lat float, lng float) returns text
language plpgsql as $$
declare
  answer record;
begin
  select * into answer from public.start_checkin(checkpoint, lat, lng, 10);
  if answer.checkin is not null then
    perform set_config('t.' || key, answer.checkin::text, true);
  end if;
  return answer.result;
end;
$$;
create function pg_temp.upload(key text) returns void language sql as $$
  insert into storage.objects (bucket_id, name)
  values ('checkin-photos', '00000000-0000-4000-8000-000000006601/' || current_setting('t.' || key) || '.webp')
$$;

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.quest_runs'::regclass, 'public.checkins'::regclass, 'private.checkin_tries'::regclass))
  and not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.checkin_tries', p)
  )
  and not has_table_privilege('authenticated', 'public.checkins', 'insert')
  and not has_table_privilege('authenticated', 'public.checkins', 'update')
  and not has_table_privilege('authenticated', 'public.quest_runs', 'update'),
  'Runs and check-ins are written only by the functions'
);
select is_empty(
  $$ select column_name from information_schema.columns
     where table_schema in ('public', 'private') and table_name in ('checkins', 'checkin_tries', 'quest_runs')
       and (udt_name in ('geography', 'geometry') or column_name ~ '(lat|lng|lon|position|location)') $$,
  'No position is kept anywhere: only the distance and accuracy'
);
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'checkin-photos' $$,
  $$ values (false, 1572864::bigint, array['image/webp', 'image/jpeg']) $$,
  'The photos'' bucket is private, WebP or JPEG up to 1.5 MB'
);
select ok(
  not has_function_privilege('anon', 'public.start_checkin(uuid, double precision, double precision, double precision)', 'execute')
  and not has_function_privilege('anon', 'public.finish_checkin(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.start_quest(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.try_complete_run(uuid)', 'execute'),
  'Visitors check in nowhere; riders don''t reach the inner functions'
);
select is((select count(*)::integer from cron.job where jobname = 'checkin-tick'), 1,
  'Ended slots and old tries are tidied every night');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006601', 'qa@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006602', 'qb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006603', 'qc@example.test', '{"full_name": "Cilda"}');

insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'riga-test', '{"en": "Rīga", "lv": "Rīga"}', 'compass', 'published');
insert into public.quests (id, kind, theme_id, title, route, in_order, available_until) values
  (pg_temp.id('a1'), 'thematic', pg_temp.id('e1'), '{"en": "Old town", "lv": "Vecrīga"}',
   'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', false, null),
  (pg_temp.id('a2'), 'thematic', pg_temp.id('e1'), '{"en": "In order", "lv": "Pēc kārtas"}',
   'SRID=4326;LINESTRING(24.200 56.950, 24.205 56.950)', true, null),
  (pg_temp.id('a3'), 'thematic', pg_temp.id('e1'), '{"en": "Liepāja", "lv": "Liepāja"}',
   'SRID=4326;LINESTRING(21.010 56.510, 21.020 56.510)', false, null),
  (pg_temp.id('ad'), 'thematic', pg_temp.id('e1'), '{"en": "Draft", "lv": "Melnraksts"}',
   'SRID=4326;LINESTRING(24.300 56.950, 24.305 56.950)', false, null),
  (pg_temp.id('ae'), 'thematic', pg_temp.id('e1'), '{"en": "Ended", "lv": "Beidzies"}',
   'SRID=4326;LINESTRING(24.400 56.950, 24.405 56.950)', false, (now() at time zone 'Europe/Riga')::date - 1);
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location) values
  (pg_temp.id('c1'), pg_temp.id('a1'), 1, '{"en": "1", "lv": "1"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.100, 56.950)),
  (pg_temp.id('c2'), pg_temp.id('a1'), 2, '{"en": "2", "lv": "2"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.105, 56.950)),
  (pg_temp.id('c3'), pg_temp.id('a1'), 3, '{"en": "3", "lv": "3"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.110, 56.950)),
  (pg_temp.id('b1'), pg_temp.id('a2'), 1, '{"en": "1", "lv": "1"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.200, 56.950)),
  (pg_temp.id('b2'), pg_temp.id('a2'), 2, '{"en": "2", "lv": "2"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.205, 56.950)),
  (pg_temp.id('f1'), pg_temp.id('a3'), 1, '{"en": "1", "lv": "1"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(21.010, 56.510)),
  (pg_temp.id('d1'), pg_temp.id('ad'), 1, '{"en": "1", "lv": "1"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.300, 56.950)),
  (pg_temp.id('e2'), pg_temp.id('ae'), 1, '{"en": "1", "lv": "1"}', '{"en": "Bike", "lv": "Moto"}', pg_temp.point(24.400, 56.950));
update public.quests set status = 'published' where id in (pg_temp.id('a1'), pg_temp.id('a2'), pg_temp.id('a3'), pg_temp.id('ae'));

-- ---------- one reading, decided on the server ----------
set local role authenticated;
select pg_temp.act_as('6601');
select results_eq(
  $$ select result, distance_m between 490 and 510 from public.start_checkin(pg_temp.id('c1'), 56.9545, 24.100, 10) $$,
  $$ values ('too_far'::text, true) $$,
  'About 500 m away: too far, with how far'
);
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.950, 24.100, 101)), 'poor_accuracy',
  'Accurate only to 101 m: not good enough');
-- 0.0021 degrees of latitude are about 234 m; the radius is 200 m.
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.9521, 24.100, 20)), 'too_far',
  '234 m away and accurate to 20 m: surely outside the 200 m');
-- 0.0024 degrees are about 267 m.
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.9524, 24.100, 100)), 'too_far',
  '267 m away and accurate to 100 m: at most 50 m are allowed for the error');
select is_empty($$ select 1 from public.checkins $$, '...and neither kept anything');
select throws_ok($$ select * from public.start_checkin(pg_temp.id('c1'), 91, 24.1, 10) $$,
  '22023', 'checkin.place', 'No reading off the globe');
select is(pg_temp.check_in('k1', pg_temp.id('c1'), 56.9500, 24.1000), 'ok', 'At the checkpoint: checked in');
select results_eq(
  $$ select distance_m::integer, accuracy_m::integer, status, photo_due_by = now() + interval '10 minutes'
     from public.checkins where id = pg_temp.v('k1') $$,
  $$ values (0, 10, 'awaiting_photo'::text, true) $$,
  'It keeps the distance and accuracy, and 10 minutes for the photo'
);

-- The same reading with a poorer accuracy: the rider may well be within the 200 m.
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.9521, 24.100, 100)), 'ok',
  '234 m away and accurate to 100 m: there');
select results_eq(
  $$ select distance_m::integer between 230 and 238, accuracy_m::integer from public.checkins
     where status = 'awaiting_photo' $$,
  $$ values (true, 100) $$,
  '...keeping the distance as it was read, and the accuracy'
);
select is(pg_temp.check_in('k1', pg_temp.id('c1'), 56.9500, 24.1000), 'ok', 'Read again, it is the live one');

-- ---------- the photo ----------
select lives_ok($$ select pg_temp.upload('k1') $$, 'A uploads the photo into their own folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('checkin-photos', '00000000-0000-4000-8000-000000006601/' || current_setting('t.k1') || '.jpg') $$,
  '42501', null, 'One photo per check-in');
select pg_temp.act_as('6602');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('checkin-photos', '00000000-0000-4000-8000-000000006602/' || current_setting('t.k1') || '.webp') $$,
  '42501', null, 'B can''t add a photo to A''s check-in');
select is_empty($$ select name from storage.objects where bucket_id = 'checkin-photos' $$,
  '...nor see A''s photo');
select is(public.finish_checkin(pg_temp.v('k1')), 'not_found', '...nor finish A''s check-in');
select is_empty($$ select 1 from public.checkins union all select 1 from public.quest_runs $$,
  '...nor read A''s runs or check-ins');
select pg_temp.act_as('6601');
select is(public.finish_checkin(pg_temp.v('k1')), 'done', 'With the photo, A''s check-in is done');
select results_eq(
  $$ select status, photo_path from public.checkins where id = pg_temp.v('k1') $$,
  $$ values ('done'::text, '00000000-0000-4000-8000-000000006601/' || current_setting('t.k1') || '.webp') $$,
  '...and keeps where its photo is'
);
select is(pg_temp.check_in('k1b', pg_temp.id('c1'), 56.9500, 24.1000), 'already', 'A checkpoint is checked in once');

-- ---------- no photo, a late photo ----------
select is(pg_temp.check_in('k2', pg_temp.id('c2'), 56.9500, 24.1050), 'ok', 'A checks in at the second checkpoint');
select is(public.finish_checkin(pg_temp.v('k2')), 'photo_missing', '...and can''t finish without the photo');
select pg_temp.act_as(null);
reset role;
update public.checkins set photo_due_by = now() - interval '1 second' where id = pg_temp.v('k2');
set local role authenticated;
select pg_temp.act_as('6601');
select throws_ok($$ select pg_temp.upload('k2') $$, '42501', null, 'After 10 minutes the photo is refused');
select is(public.finish_checkin(pg_temp.v('k2')), 'expired', '...and the check-in has expired');
select is(pg_temp.check_in('k2', pg_temp.id('c2'), 56.9500, 24.1050), 'ok', 'A checks in there again');
select pg_temp.upload('k2');
select is(public.finish_checkin(pg_temp.v('k2')), 'done', '...and this time sends the photo in time');
select is((select status from public.quest_runs where quest_id = pg_temp.id('a1')), 'active',
  'One checkpoint to go: the run is still going');

-- ---------- the run completes ----------
-- (Not a bare select: pg_prove would read its answer, ok, as a test.)
select pg_temp.check_in('k3', pg_temp.id('c3'), 56.9500, 24.1100) = 'ok' as checked_in;
select pg_temp.upload('k3');
select public.finish_checkin(pg_temp.v('k3'));
select results_eq(
  $$ select status, completed_at is not null, review from public.quest_runs where quest_id = pg_temp.id('a1') $$,
  $$ values ('completed'::text, true, 'none'::text) $$,
  'All three checkpoints done: the quest is complete'
);
select throws_ok($$ select public.start_quest(pg_temp.id('a1')) $$, '22023', 'quest.done',
  'A completed quest isn''t started again: its points come once');

-- ---------- order, closed quests ----------
select is(pg_temp.check_in('o2', pg_temp.id('b2'), 56.9500, 24.2050), 'out_of_order',
  'A quest in order: the second checkpoint waits for the first');
select is(pg_temp.check_in('d1', pg_temp.id('d1'), 56.9500, 24.3000), 'closed', 'A draft takes no check-ins');
select is(pg_temp.check_in('x1', pg_temp.id('e2'), 56.9500, 24.4000), 'closed', '...nor a quest that ended yesterday');

-- ---------- the flags ----------
select is(pg_temp.check_in('l1', pg_temp.id('f1'), 56.5100, 21.0100), 'ok',
  'Liepāja right after Rīga is still a check-in...');
select is((select flags from public.checkins where id = pg_temp.v('l1')), array['travel'],
  '...flagged travel, as no motorcycle covers that in no time');
select pg_temp.upload('l1');
select public.finish_checkin(pg_temp.v('l1'));
select results_eq(
  $$ select c.status, r.status, r.review from public.checkins c join public.quest_runs r on r.id = c.run_id
     where c.id = pg_temp.v('l1') $$,
  $$ values ('flagged'::text, 'active'::text, 'pending'::text) $$,
  'Its quest waits for review instead of completing'
);

-- ---------- tries ----------
select pg_temp.act_as(null);
reset role;
select is(
  (select count(*)::integer from private.checkin_tries where rider_id = pg_temp.rider('6601')), 3,
  'Only A''s three far tries were counted: no poor reading, no check-in');
insert into private.checkin_tries (rider_id, checkpoint_id, ok)
select pg_temp.rider('6602'), pg_temp.id('c1'), false from generate_series(1, 300);
insert into private.checkin_tries (rider_id, checkpoint_id, ok)
select pg_temp.rider('6603'), pg_temp.id('c1'), false from generate_series(1, 299);
set local role authenticated;
select pg_temp.act_as('6602');
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.950, 24.100, 10)), 'too_many_tries',
  '300 far tries in an hour: no more for now');
select pg_temp.act_as('6603');
-- Separate statements: one statement doesn't see what its own function calls wrote.
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.950, 24.100, 10)), 'ok',
  'After 299 far tries at a checkpoint, C still checks in...');
select is((select flags from public.checkins where rider_id = pg_temp.rider('6603')), '{}'::text[],
  '...and tries alone flag nothing');
select throws_ok(
  $$ select * from public.checkin_reviews_stuck() $$, '42501', 'moderation.forbidden',
  'A rider can''t ask about reviews');

-- ---------- leaving, and the account ----------
select set_config('t.r2', public.start_quest(pg_temp.id('a2'))::text, true);
select is(public.start_quest(pg_temp.id('a2')), pg_temp.v('r2'), 'C starts a quest, once');
select is(public.abandon_quest(pg_temp.id('a2')), 'left', '...and leaves it');
select is(
  (select status from public.quest_runs where quest_id = pg_temp.id('a2') and rider_id = pg_temp.rider('6603')),
  'abandoned', '...keeping its run, left for now'
);
select pg_temp.act_as(null);
reset role;
select ok(
  (select count(*) from public.rider_storage_objects(pg_temp.rider('6601')) o
   where o.bucket_id = 'checkin-photos') = 4,
  'Deleting A''s account finds A''s check-in photos (in A''s own folder)'
);

select * from finish();
rollback;
