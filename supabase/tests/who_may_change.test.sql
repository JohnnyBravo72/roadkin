-- The project owner's rules of 30 Dec 2026 (supabase/migrations/*_who_may_change.sql): what a
-- suspended rider can't change, the last admin, and 16 or older before reaching other riders.
-- The rule for check-in photos is in checkin_review.test.sql, moderators and staff in
-- moderation_queue.test.sql. Runs in CI on every push. One transaction, rolled back.
--
-- Riders (86xx, which no other test file uses): S gets suspended; Y hasn't said they are 16; F and G
-- have, and G is Y's friend; A and B are admins.
begin;

create extension if not exists pgtap with schema extensions;

select plan(37);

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

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.rider('8601'), 'ws@example.test', '{"full_name": "Sanda"}'),
  (pg_temp.rider('8602'), 'wy@example.test', '{"full_name": "Yvo"}'),
  (pg_temp.rider('8603'), 'wf@example.test', '{"full_name": "Fricis"}'),
  (pg_temp.rider('8604'), 'wg@example.test', '{"full_name": "Gita"}'),
  (pg_temp.rider('8605'), 'wa@example.test', '{"full_name": "Aija"}'),
  (pg_temp.rider('8606'), 'wb@example.test', '{"full_name": "Bruno"}');
update public.profiles set age_confirmed_at = now(), findable_by = 'everyone', profile_visibility = 'public'
where id::text like '00000000-0000-4000-8000-00000000860%' and id <> pg_temp.rider('8602');
update public.profiles set avatar_path = id::text || '/avatar-1.webp' where id = pg_temp.rider('8601');
insert into public.bikes (id, owner_id, manufacturer, model) values
  (pg_temp.rider('8691'), pg_temp.rider('8601'), 'Yamaha', 'MT-07'),
  (pg_temp.rider('8692'), pg_temp.rider('8601'), 'Honda', 'CB500X');
insert into public.bike_photos (id, bike_id, owner_id, path, position) values
  (pg_temp.rider('8693'), pg_temp.rider('8691'), pg_temp.rider('8601'),
   pg_temp.rider('8601')::text || '/' || pg_temp.rider('8691')::text || '/1.webp', 0);

-- ---------- 1. a suspended rider ----------
insert into private.suspensions (rider_id, reason) values (pg_temp.rider('8601'), 'Test');
set local role authenticated;
select pg_temp.act_as('8601');
select throws_ok($$ insert into public.bikes (owner_id, model) values (pg_temp.rider('8601'), 'Rude words') $$,
  '42501', 'account.suspended', 'S can''t add a bike');
select throws_ok($$ update public.bikes set model = 'Rude words' where id = pg_temp.rider('8691') $$,
  '42501', 'account.suspended', '...or rename one');
select throws_ok($$ select public.set_main_bike(pg_temp.rider('8692')) $$,
  '42501', 'account.suspended', '...or make another one main');
select throws_ok(
  $$ insert into public.bike_photos (bike_id, owner_id, path, position) values
       (pg_temp.rider('8691'), pg_temp.rider('8601'),
        pg_temp.rider('8601')::text || '/' || pg_temp.rider('8691')::text || '/2.webp', 1) $$,
  '42501', 'account.suspended', '...or add a photo');
select throws_ok($$ update public.profiles set display_name = 'Rude' where id = pg_temp.rider('8601') $$,
  '42501', 'account.suspended', '...or change the name');
select lives_ok($$ update public.profiles set avatar_path = null where id = pg_temp.rider('8601') $$,
  'S can take their own photo away');
select lives_ok($$ insert into public.odometer_readings (bike_id, km) values (pg_temp.rider('8691'), 1200) $$,
  '...write down the odometer, which nobody else sees');
select lives_ok($$ delete from public.bike_photos where id = pg_temp.rider('8693') $$, '...delete a bike''s photo');
select lives_ok($$ delete from public.bikes where id = pg_temp.rider('8691') $$, '...and delete the main bike');
select ok((select is_main from public.bikes where id = pg_temp.rider('8692')), '...and the other one becomes main');
select is((select reason from public.my_suspension()), 'Test', 'S reads why');
select is(public.ask_review('Please look again'), 'sent', '...asks for a review');
select lives_ok($$ select * from public.request_help('breakdown', false, 56.95, 24.1, 10, null, false) $$,
  '...and SOS works');
select pg_temp.act_as(null);
reset role;

-- ---------- 2. staff ----------
insert into private.staff (user_id, role) values (pg_temp.rider('8605'), 'admin');
select throws_ok($$ insert into private.suspensions (rider_id, reason) values (pg_temp.rider('8605'), 'Test') $$,
  '42501', 'staff.last_admin', 'The only admin can''t be suspended, also not from the dashboard');
select throws_ok($$ delete from private.staff where user_id = pg_temp.rider('8605') $$,
  '42501', 'staff.last_admin', '...or removed');
select throws_ok($$ update private.staff set role = 'moderator' where user_id = pg_temp.rider('8605') $$,
  '42501', 'staff.last_admin', '...or made a moderator');
select throws_ok($$ delete from auth.users where id = pg_temp.rider('8605') $$,
  '42501', 'staff.last_admin', '...or deleted');
select throws_ok($$ select * from public.rider_storage_objects(pg_temp.rider('8605')) $$,
  '42501', 'staff.last_admin', '...and the deletion stops before any file goes');
set local role authenticated;
select pg_temp.act_as('8605', 'aal2');
select ok(public.am_i_last_admin(), 'The app can tell them');
select pg_temp.act_as('8603');
select ok(not public.am_i_last_admin(), 'A rider isn''t one');
select pg_temp.act_as(null);
reset role;
insert into private.staff (user_id, role) values (pg_temp.rider('8606'), 'admin');
select lives_ok($$ insert into private.suspensions (rider_id, reason) values (pg_temp.rider('8606'), 'Test') $$,
  'With two admins, one can be suspended');
select throws_ok($$ delete from private.staff where user_id = pg_temp.rider('8605') $$,
  '42501', 'staff.last_admin', '...and then the other is the last active one');
update private.suspensions set lifted_at = now() where rider_id = pg_temp.rider('8606');
select lives_ok($$ delete from private.staff where user_id = pg_temp.rider('8605') $$,
  'Once the second is active again, the first can be removed');

-- ---------- 3. 16 or older ----------
insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.rider('8681'), 'age-test', '{"en": "Age", "lv": "Vecums"}', 'compass', 'published');
insert into public.quests (id, kind, theme_id, title, points) values
  (pg_temp.rider('8682'), 'thematic', pg_temp.rider('8681'), '{"en": "Age", "lv": "Vecums"}', 100);
insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location) values
  (pg_temp.rider('8682'), 1, '{"en": "A", "lv": "A"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.1, 56.95), 4326)::extensions.geography);
update public.quests set status = 'published' where id = pg_temp.rider('8682');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('8604'), pg_temp.rider('8602'), 'accepted', now());
insert into public.kin_requests (sender_id, recipient_id) values (pg_temp.rider('8603'), pg_temp.rider('8602'));
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders) values
  (pg_temp.rider('8683'), pg_temp.rider('8604'), 'Sigulda', now() + interval '1 day', 'kin', 6);
set local role authenticated;
select pg_temp.act_as('8602');
select throws_ok(
  $$ select public.post_ride_out('Cēsis', now() + interval '2 days', 'Lidl', 57.31, 25.27, 'everyone', 'steady', 6, false, null) $$,
  '42501', 'account.age', 'Y, who hasn''t said they are 16, can''t post a ride-out');
select throws_ok($$ select public.request_to_join(pg_temp.rider('8683')) $$, '42501', 'account.age', '...or join one');
select throws_ok($$ select * from public.send_kin_request(pg_temp.rider('8606')) $$, '42501', 'account.age',
  '...or ask anyone to be friends');
select throws_ok($$ select public.answer_kin_request(pg_temp.rider('8603'), true) $$, '42501', 'account.age',
  '...or accept a request');
select throws_ok($$ select * from public.create_kin_invite() $$, '42501', 'account.age', '...or make an invite');
select throws_ok($$ select public.create_challenge(pg_temp.rider('8682'), array[pg_temp.rider('8604')], 3) $$,
  '42501', 'account.age', '...or challenge a friend');
select lives_ok($$ select * from public.request_help('accident', true, 56.95, 24.1, 10, null, false) $$,
  'SOS never asks');
select lives_ok($$ select public.answer_kin_request(pg_temp.rider('8603'), false) $$, 'Y can decline');
select pg_temp.act_as('8604');
select set_config('t.c', public.create_challenge(pg_temp.rider('8682'), array[pg_temp.rider('8602')], 3)::text, true);
select pg_temp.act_as('8602');
select throws_ok($$ select public.answer_challenge(current_setting('t.c')::uuid, true) $$, '42501', 'account.age',
  '...but not accept a challenge');
select public.confirm_age();
select is(public.request_to_join(pg_temp.rider('8683')), 'joined', 'Once Y has said so, joining works');
select lives_ok($$ select * from public.send_kin_request(pg_temp.rider('8606')) $$, '...and asking to be friends');
select lives_ok($$ select public.answer_challenge(current_setting('t.c')::uuid, true) $$, '...and the challenge');
select pg_temp.act_as(null);
reset role;

-- ---------- nobody calls the rules themselves ----------
select ok(
  not has_function_privilege('authenticated', 'private.is_last_admin(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.is_staff(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.am_i_last_admin()', 'execute'),
  'Nobody asks who is staff'
);
select ok(
  has_function_privilege('service_role', 'public.rider_storage_objects(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.rider_storage_objects(uuid)', 'execute'),
  'Only the deletion function lists a rider''s files'
);

select * from finish();
rollback;
