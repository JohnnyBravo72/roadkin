-- Kin requests, @handles, "Who can find me" and Block (M2.4; RK-155…RK-162, RK-106).
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout.
--
-- Riders (09xx; findable_by 'link' and private unless said):
--   A  Jānis Bērziņš   @janis.b, public, everyone      B  Bruno Kalniņš  @bruno.k, public
--   C  Cilda Ozola     @cilda, nobody                  D  Dace Liepa     @dace.l, everyone
--   E  Edgars Vītols   @edgars, public, everyone       F  Frīdis Krūms   @fridis
--   L  Liene           @liene, leads rides             X  Xenija         @xenija
--   Y  Ģirts           @girts                          Z  Zane           @zane, nobody
--   S  Sandis          @sandis (daily limit)           Q  Inese          @inese (search limit)
--   R01…R21            everyone (daily limit)
-- Rides: 901 L, left 2 days ago (X, Y, Z joined; D only asked); 902 L, left 40 days ago (X, F);
-- 903 A, tomorrow (E joined); 904 E, tomorrow (A joined); 905 L, tomorrow (A, E joined);
-- 906 L, in 2 days (X, B joined).
begin;

create extension if not exists pgtap with schema extensions;

select plan(131);

-- ---------- structure ----------
select ok(
  (
    select bool_and(relrowsecurity)
    from pg_class
    where oid in (
      'public.kin_requests'::regclass,
      'public.rider_blocks'::regclass,
      'private.rider_link_tokens'::regclass,
      'private.kin_searches'::regclass
    )
  ),
  'Row Level Security is on for kin_requests, rider_blocks and the two private tables'
);
select ok(
  (
    select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'public.open_kin_invite(text)'::regprocedure,
      'public.set_handle(text)'::regprocedure,
      'public.search_riders(text)'::regprocedure,
      'public.rider_profile(uuid, text)'::regprocedure,
      'public.rider_by_link(text)'::regprocedure,
      'public.my_rider_link()'::regprocedure,
      'public.reset_rider_link()'::regprocedure,
      'public.send_kin_request(uuid, text)'::regprocedure,
      'public.answer_kin_request(uuid, boolean)'::regprocedure,
      'public.withdraw_kin_request(uuid)'::regprocedure,
      'public.my_kin_requests()'::regprocedure,
      'public.kin_suggestions()'::regprocedure,
      'public.block_rider(uuid)'::regprocedure,
      'public.unblock_rider(uuid)'::regprocedure,
      'public.my_blocked_riders()'::regprocedure
    )
  ),
  'The Kin request functions are SECURITY DEFINER with an empty search_path'
);
select is_empty(
  $$
    select f
    from unnest(array[
      'public.open_kin_invite(text)', 'public.set_handle(text)', 'public.search_riders(text)',
      'public.rider_profile(uuid, text)', 'public.rider_by_link(text)', 'public.my_rider_link()',
      'public.reset_rider_link()', 'public.send_kin_request(uuid, text)',
      'public.answer_kin_request(uuid, boolean)', 'public.withdraw_kin_request(uuid)',
      'public.my_kin_requests()', 'public.kin_suggestions()', 'public.block_rider(uuid)',
      'public.unblock_rider(uuid)', 'public.my_blocked_riders()'
    ]) f
    where has_function_privilege('anon', f, 'execute')
       or not has_function_privilege('authenticated', f, 'execute')
  $$,
  'Only signed-in riders can call them'
);
select ok(
  not has_table_privilege('authenticated', 'private.rider_link_tokens', 'select')
  and not has_table_privilege('authenticated', 'private.kin_searches', 'select')
  and not has_table_privilege('anon', 'public.kin_requests', 'select')
  and not has_table_privilege('authenticated', 'public.kin_requests', 'insert')
  and not has_table_privilege('authenticated', 'public.rider_blocks', 'insert'),
  'Riders can''t read link tokens or searches, and can''t write requests or blocks directly'
);
select has_extension('unaccent', 'unaccent is enabled (search ignores accents)');

-- ---------- riders and rides ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000009a1', 'a@example.test', '{"full_name": "Jānis Bērziņš"}'),
  ('00000000-0000-4000-8000-0000000009b1', 'b@example.test', '{"full_name": "Bruno Kalniņš"}'),
  ('00000000-0000-4000-8000-0000000009c1', 'c@example.test', '{"full_name": "Cilda Ozola"}'),
  ('00000000-0000-4000-8000-0000000009d1', 'd@example.test', '{"full_name": "Dace Liepa"}'),
  ('00000000-0000-4000-8000-0000000009e1', 'e@example.test', '{"full_name": "Edgars Vītols"}'),
  ('00000000-0000-4000-8000-0000000009f1', 'f@example.test', '{"full_name": "Frīdis Krūms"}'),
  ('00000000-0000-4000-8000-0000000009a2', 'l@example.test', '{"full_name": "Liene"}'),
  ('00000000-0000-4000-8000-0000000009b2', 'x@example.test', '{"full_name": "Xenija"}'),
  ('00000000-0000-4000-8000-0000000009c2', 'y@example.test', '{"full_name": "Ģirts"}'),
  ('00000000-0000-4000-8000-0000000009d2', 'z@example.test', '{"full_name": "Zane"}'),
  ('00000000-0000-4000-8000-0000000009e2', 's@example.test', '{"full_name": "Sandis"}'),
  ('00000000-0000-4000-8000-0000000009f2', 'q@example.test', '{"full_name": "Inese"}');

insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-4000-8000-0000000099' || lpad(g::text, 2, '0'))::uuid,
       'r' || g || '@example.test',
       jsonb_build_object('full_name', 'Rider ' || g)
from generate_series(1, 21) g;
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

update public.profiles set handle = 'bruno.k', profile_visibility = 'public'
where id = '00000000-0000-4000-8000-0000000009b1';
update public.profiles set handle = 'cilda', findable_by = 'nobody'
where id = '00000000-0000-4000-8000-0000000009c1';
update public.profiles set handle = 'dace.l', findable_by = 'everyone'
where id = '00000000-0000-4000-8000-0000000009d1';
insert into public.bikes (owner_id, model) values ('00000000-0000-4000-8000-0000000009d1', 'MT-07');
update public.profiles set handle = 'edgars', findable_by = 'everyone', profile_visibility = 'public'
where id = '00000000-0000-4000-8000-0000000009e1';
update public.profiles set handle = 'fridis' where id = '00000000-0000-4000-8000-0000000009f1';
update public.profiles set handle = 'liene' where id = '00000000-0000-4000-8000-0000000009a2';
update public.profiles set handle = 'xenija' where id = '00000000-0000-4000-8000-0000000009b2';
update public.profiles set handle = 'girts' where id = '00000000-0000-4000-8000-0000000009c2';
update public.profiles set handle = 'zane', findable_by = 'nobody'
where id = '00000000-0000-4000-8000-0000000009d2';
update public.profiles set handle = 'sandis' where id = '00000000-0000-4000-8000-0000000009e2';
update public.profiles set handle = 'inese' where id = '00000000-0000-4000-8000-0000000009f2';
-- A's handle and settings come later (A picks the handle with set_handle).
update public.profiles
set findable_by = 'everyone', profile_visibility = 'public', bikes_visibility = 'everyone'
where id = '00000000-0000-4000-8000-0000000009a1';
insert into public.bikes (owner_id, model) values ('00000000-0000-4000-8000-0000000009a1', 'Ténéré 700');
update public.profiles set findable_by = 'everyone'
where id::text like '00000000-0000-4000-8000-0000000099%';

insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders) values
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-0000000009a2',
   'Sigulda', now() - interval '2 days', 'nearby', 8),
  ('00000000-0000-4000-8000-000000000902', '00000000-0000-4000-8000-0000000009a2',
   'Cēsis', now() - interval '40 days', 'nearby', 8),
  ('00000000-0000-4000-8000-000000000903', '00000000-0000-4000-8000-0000000009a1',
   'Kolka', now() + interval '1 day', 'nearby', 8),
  ('00000000-0000-4000-8000-000000000904', '00000000-0000-4000-8000-0000000009e1',
   'Talsi', now() + interval '1 day', 'nearby', 8),
  ('00000000-0000-4000-8000-000000000905', '00000000-0000-4000-8000-0000000009a2',
   'Kuldīga', now() + interval '1 day', 'nearby', 8),
  ('00000000-0000-4000-8000-000000000906', '00000000-0000-4000-8000-0000000009a2',
   'Tukums', now() + interval '2 days', 'nearby', 8);

insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
select r.id, 'Fuel stop', extensions.st_setsrid(extensions.st_makepoint(24.1, 56.95), 4326)::extensions.geography
from public.ride_outs r
where r.id::text like '00000000-0000-4000-8000-00000000090%';

insert into public.ride_members (ride_out_id, user_id, status) values
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-0000000009b2', 'joined'),
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-0000000009c2', 'joined'),
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-0000000009d2', 'joined'),
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-0000000009d1', 'requested'),
  ('00000000-0000-4000-8000-000000000902', '00000000-0000-4000-8000-0000000009b2', 'joined'),
  ('00000000-0000-4000-8000-000000000902', '00000000-0000-4000-8000-0000000009f1', 'joined'),
  ('00000000-0000-4000-8000-000000000903', '00000000-0000-4000-8000-0000000009e1', 'joined'),
  ('00000000-0000-4000-8000-000000000904', '00000000-0000-4000-8000-0000000009a1', 'joined'),
  ('00000000-0000-4000-8000-000000000905', '00000000-0000-4000-8000-0000000009a1', 'joined'),
  ('00000000-0000-4000-8000-000000000905', '00000000-0000-4000-8000-0000000009e1', 'joined'),
  ('00000000-0000-4000-8000-000000000906', '00000000-0000-4000-8000-0000000009b2', 'joined'),
  ('00000000-0000-4000-8000-000000000906', '00000000-0000-4000-8000-0000000009b1', 'joined');

-- ---------- handles: generated, then picked ----------
select is(
  (select count(*)::int from public.profiles where handle is null),
  0,
  'Every rider has a handle'
);
select ok(
  (select handle ~ '^rider_[23456789abcdefghjkmnpqrstuvwxyz]{6}$' from public.profiles
   where id = '00000000-0000-4000-8000-000000009901'),
  'A new sign-up gets a generated handle (rider_ and 6 characters)'
);
select is(
  (select findable_by from public.profiles where id = '00000000-0000-4000-8000-0000000009f1'),
  'link',
  'Riders start findable by their full @handle, link or QR only (link)'
);
select throws_ok(
  $$ insert into public.kin_links (requester_id, addressee_id, status)
     values ('00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009b1', 'pending') $$,
  '23514', null,
  'Kin links are accepted Kin only (requests live in kin_requests)'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009a1", "role": "authenticated"}';

select is(public.set_handle(' @Janis.B '), 'janis.b',
  'A picks a handle: lower case, spaces and a leading @ dropped');
select ok(
  (select handle = 'janis.b' and handle_changed_at = now() from public.my_profile()),
  '...and my_profile() shows it with when it changed'
);
select is(public.set_handle('JANIS.B'), 'janis.b', 'The same handle again changes nothing');
select throws_ok($$ select public.set_handle('janis_b') $$, '22023', 'profile.handle_too_soon',
  'A handle changes at most once per 30 days');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';

select throws_ok($$ select public.set_handle('ab') $$, '22023', 'profile.handle_format',
  'At least 3 characters');
select throws_ok($$ select public.set_handle('1rider') $$, '22023', 'profile.handle_format',
  'Starts with a letter');
select throws_ok($$ select public.set_handle('fri..dis') $$, '22023', 'profile.handle_format',
  'No two dots in a row');
select throws_ok($$ select public.set_handle('fridis.') $$, '22023', 'profile.handle_format',
  'Doesn''t end with a dot');
select throws_ok($$ select public.set_handle(repeat('a', 21)) $$, '22023', 'profile.handle_format',
  'At most 20 characters');
select throws_ok($$ select public.set_handle('frīdis') $$, '22023', 'profile.handle_format',
  'Only a–z, 0–9, _ and . (no accented letters)');
select throws_ok($$ select public.set_handle('admin') $$, '22023', 'profile.handle_reserved',
  'Reserved names are refused');
select throws_ok($$ select public.set_handle('the_roadkin_team') $$, '22023', 'profile.handle_reserved',
  '...and so is anything with the app''s name in it');
select throws_ok($$ select public.set_handle('janis.b') $$, '22023', 'profile.handle_taken',
  'A handle someone has is taken');
select throws_ok(
  $$ update public.profiles set handle = 'fridis2' where id = '00000000-0000-4000-8000-0000000009f1' $$,
  '42501', null,
  'Riders can''t change their handle directly (only set_handle)'
);
select lives_ok(
  $$ update public.profiles set findable_by = 'link' where id = '00000000-0000-4000-8000-0000000009f1' $$,
  'Riders change "Who can find me" directly'
);
select throws_ok(
  $$ update public.profiles set findable_by = 'strangers' where id = '00000000-0000-4000-8000-0000000009f1' $$,
  '23514', null,
  '...to everyone, link or nobody only'
);
select throws_ok(
  $$ select findable_by from public.profiles where id = '00000000-0000-4000-8000-0000000009a1' $$,
  '42501', null,
  'Other riders can''t read "Who can find me"'
);
select is(
  (select handle from public.profiles where id = '00000000-0000-4000-8000-0000000009a1'),
  'janis.b',
  '...but can read the handle of a profile they may see'
);

-- ---------- search (F) ----------
select throws_ok($$ select * from public.search_riders('j') $$, '22023', 'kin.query',
  'A search needs at least 2 characters');
select results_eq(
  $$ select rider_id from public.search_riders('janis') $$,
  $$ values ('00000000-0000-4000-8000-0000000009a1'::uuid) $$,
  'Searching "janis" finds Jānis (accents ignored)'
);
select results_eq(
  $$ select rider_id from public.search_riders('BĒRZ') $$,
  $$ values ('00000000-0000-4000-8000-0000000009a1'::uuid) $$,
  '...and so does the start of the surname, in any case'
);
select results_eq(
  $$ select rider_id from public.search_riders('jan') $$,
  $$ values ('00000000-0000-4000-8000-0000000009a1'::uuid) $$,
  '...and the start of the handle (one row per rider)'
);
select results_eq(
  $$ select bike_model from public.search_riders('janis') $$,
  $$ values ('Ténéré 700'::text) $$,
  'A public profile findable by everyone shows its main bike, when My bikes is everyone (M4.1)'
);
select results_eq(
  $$ select display_name, handle, bike_model, avatar_path from public.search_riders('dace') $$,
  $$ values ('Dace Liepa'::text, 'dace.l'::text, null::text, null::text) $$,
  'A private profile findable by everyone shows name and handle, not photo or motorcycle'
);
select is_empty($$ select 1 from public.search_riders('brun') $$,
  'A rider findable by link is not found by part of their name');
select results_eq(
  $$ select rider_id, display_name, relationship, can_request from public.search_riders('@bruno.k') $$,
  $$ values ('00000000-0000-4000-8000-0000000009b1'::uuid, 'Bruno Kalniņš'::text, 'none'::text, true) $$,
  '...but is found by their full @handle, ready for a request'
);
select is_empty($$ select 1 from public.search_riders('cilda') $$,
  'A rider findable by nobody is not found, not even by their full handle');
select is_empty($$ select 1 from public.search_riders('fridis') $$, 'Search never shows yourself');
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000009b1' $$,
  'A public profile is not listed to strangers unless its owner is findable by everyone'
);
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000009a1' $$,
  '...and is when they are'
);

-- ---------- a request, declined silently ----------
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b1')),
  'unavailable', 'F can''t reach B (findable by link) without B''s handle or link');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b1', '@Bruno.K')),
  'requested', 'With B''s full handle, one tap sends a request');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b1', '@bruno.k')),
  'already_requested', 'Sending again says it is already sent');
select is_empty('select 1 from public.kin_requests', 'The sender can''t read requests from the table');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b1", "role": "authenticated"}';

select results_eq(
  'select direction, rider_id, handle from public.my_kin_requests()',
  $$ values ('incoming'::text, '00000000-0000-4000-8000-0000000009f1'::uuid, 'fridis'::text) $$,
  'B sees the request from F'
);
select is((select count(*)::int from public.kin_requests), 1, '...and can count it for the badge');
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000009f1' $$,
  '...and sees F''s private profile while the request waits'
);
select results_eq(
  $$ select relationship, can_request from public.rider_profile('00000000-0000-4000-8000-0000000009f1') $$,
  $$ values ('asks_you'::text, false) $$,
  'F''s profile says F asks B (Accept, not Add)'
);
select is(public.answer_kin_request('00000000-0000-4000-8000-0000000009f1', false), 'declined',
  'B declines');
select is_empty('select 1 from public.my_kin_requests()', 'The request is gone from B''s list');
select is((select count(*)::int from public.kin_requests), 0, '...and from the badge');
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000009f1' $$,
  '...and F''s private profile is hidden again'
);
select is(public.answer_kin_request('00000000-0000-4000-8000-0000000009f1', true), 'not_pending',
  'A declined request can''t be answered again');
select throws_ok(
  $$ select public.answer_kin_request('00000000-0000-4000-8000-0000000009f1', null) $$,
  '22023', 'kin.accept', 'Answering needs yes or no'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';

select results_eq(
  'select direction, rider_id from public.my_kin_requests()',
  $$ values ('outgoing'::text, '00000000-0000-4000-8000-0000000009b1'::uuid) $$,
  'F still sees the request as sent: a decline is silent'
);
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b1', 'bruno.k')),
  'already_requested', '...sending again answers exactly as for a waiting request');
select results_eq(
  $$ select relationship from public.rider_profile('00000000-0000-4000-8000-0000000009b1', '@bruno.k') $$,
  $$ values ('requested'::text) $$,
  '...and B''s profile still says "Requested"'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b1", "role": "authenticated"}';

select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009f1')),
  'kin', 'B changes their mind and asks F: F''s request still stands, so they are Kin at once');
select results_eq(
  'select rider_id from public.my_kin()',
  $$ values ('00000000-0000-4000-8000-0000000009f1'::uuid) $$,
  'B''s Kin list shows F'
);

reset role;

select is(
  (select count(*)::int from public.kin_requests
   where '00000000-0000-4000-8000-0000000009f1' in (sender_id, recipient_id)
     and '00000000-0000-4000-8000-0000000009b1' in (sender_id, recipient_id)),
  0,
  'Becoming Kin clears their requests'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';

select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b1')),
  'already_kin', 'Asking Kin says so');

-- ---------- withdraw, the 30-day wait, expiry ----------
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009a1')),
  'requested', 'F asks A (findable by everyone, so no handle needed)');
select is(public.withdraw_kin_request('00000000-0000-4000-8000-0000000009a1'), true, 'F withdraws it');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009a1", "role": "authenticated"}';
select is_empty('select 1 from public.my_kin_requests()', 'A no longer sees it');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';
select results_eq(
  $$ select result, ask_again_at from public.send_kin_request('00000000-0000-4000-8000-0000000009a1') $$,
  $$ values ('wait'::text, now() + interval '30 days') $$,
  'F may ask A again 30 days after the first request'
);
select is(public.withdraw_kin_request('00000000-0000-4000-8000-0000000009a1'), false,
  'Withdrawing twice changes nothing');

reset role;
update public.kin_requests set created_at = now() - interval '31 days'
where sender_id = '00000000-0000-4000-8000-0000000009f1'
  and recipient_id = '00000000-0000-4000-8000-0000000009a1';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';

select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009a1')),
  'requested', 'After 30 days F may ask again');

reset role;
update public.kin_requests set created_at = now() - interval '31 days'
where sender_id = '00000000-0000-4000-8000-0000000009f1'
  and recipient_id = '00000000-0000-4000-8000-0000000009a1';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009a1", "role": "authenticated"}';

select ok(
  not exists (select 1 from public.my_kin_requests())
  and (select count(*) from public.kin_requests) = 0,
  'A request expires after 30 days: gone from the list and the badge'
);
select is(public.answer_kin_request('00000000-0000-4000-8000-0000000009f1', true), 'not_pending',
  '...and can''t be accepted');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';
select is_empty('select 1 from public.my_kin_requests()', '...nor is it listed for its sender');

-- ---------- findable by nobody ----------
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009c1', '@cilda')),
  'unavailable', 'Nobody can send a request to a rider findable by nobody, not even with their handle');
select is_empty(
  $$ select 1 from public.rider_profile('00000000-0000-4000-8000-0000000009c1', '@cilda') $$,
  '...or open their profile'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009c1", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009f1', '@fridis')),
  'requested', 'A rider findable by nobody can still send requests');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f1", "role": "authenticated"}';
select results_eq(
  $$ select display_name, relationship from public.rider_profile('00000000-0000-4000-8000-0000000009c1') $$,
  $$ values ('Cilda Ozola'::text, 'asks_you'::text) $$,
  '...and the rider they asked sees who they are'
);

-- ---------- personal link and QR ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b2", "role": "authenticated"}';
select set_config('k.xlink', public.my_rider_link(), true);
select ok(
  current_setting('k.xlink') ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$'
  and public.my_rider_link() = current_setting('k.xlink'),
  'X''s link token is 16 characters and stays the same'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f2", "role": "authenticated"}';
select results_eq(
  $$ select rider_id, relationship, can_request
     from public.rider_by_link(lower(substr(current_setting('k.xlink'), 1, 8) || '-'
                                     || substr(current_setting('k.xlink'), 9))) $$,
  $$ values ('00000000-0000-4000-8000-0000000009b2'::uuid, 'none'::text, true) $$,
  'Q opens X''s link (any case, with a dash) and may send a request'
);
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b2')),
  'unavailable', 'Without the link Q can''t reach X (findable by link)');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b2',
                                                        current_setting('k.xlink'))),
  'requested', 'With it, Q''s request goes through');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b2", "role": "authenticated"}';
select ok(
  set_config('k.xlink2', public.reset_rider_link(), true) <> current_setting('k.xlink'),
  'X resets their link'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f2", "role": "authenticated"}';
select is_empty($$ select 1 from public.rider_by_link(current_setting('k.xlink')) $$,
  'The old link no longer works');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009d2", "role": "authenticated"}';
select set_config('k.zlink', public.my_rider_link(), true);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f2", "role": "authenticated"}';
select is_empty($$ select 1 from public.rider_by_link(current_setting('k.zlink')) $$,
  'The link of a rider findable by nobody shows no one');

-- ---------- rides: suggestions and rider lists (X) ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b2", "role": "authenticated"}';

select results_eq(
  'select rider_id from public.kin_suggestions()',
  $$ values ('00000000-0000-4000-8000-0000000009a2'::uuid), ('00000000-0000-4000-8000-0000000009c2'::uuid) $$,
  'X''s suggestions: the leader and riders of a ride 2 days ago (not one findable by nobody, not one who only asked, not a ride 40 days ago)'
);
select ok(
  (select can_request from public.kin_suggestions() where rider_id = '00000000-0000-4000-8000-0000000009c2'),
  '...and X may ask them, though they are findable by link'
);
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009c2')),
  'requested', 'X asks Ģirts, whom X rode with');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009b1')),
  'requested', 'X asks B, who has joined the same coming ride');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009d2')),
  'unavailable', 'X can''t ask Zane (findable by nobody), though they rode together');

-- ---------- the daily limit (S) ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009e2", "role": "authenticated"}';

do $$
begin
  for g in 1 .. 20 loop
    perform * from public.send_kin_request(('00000000-0000-4000-8000-0000000099' || lpad(g::text, 2, '0'))::uuid);
  end loop;
end
$$;
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000009921')),
  'daily_limit', 'After 20 requests in 24 hours the 21st is refused');

reset role;
select is(
  (select count(*)::int from public.kin_requests where sender_id = '00000000-0000-4000-8000-0000000009e2'),
  20,
  '...and S has sent exactly 20'
);
update public.kin_requests set created_at = now() - interval '25 hours'
where sender_id = '00000000-0000-4000-8000-0000000009e2';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009e2", "role": "authenticated"}';

select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000009921')),
  'requested', 'A day later S may send again');

-- ---------- the search limit (Q) ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f2", "role": "authenticated"}';

do $$
begin
  for g in 1 .. 60 loop
    perform * from public.search_riders('zz');
  end loop;
end
$$;
select throws_ok($$ select * from public.search_riders('zz') $$, '22023', 'kin.too_many_searches',
  'The 61st search in an hour is refused');

reset role;
select is(
  (select count(*)::int from private.kin_searches where rider_id = '00000000-0000-4000-8000-0000000009f2'),
  60,
  '...and isn''t recorded'
);

-- ---------- block: A blocks E ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009e1", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009a1')),
  'requested', 'E asks A');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009a1", "role": "authenticated"}';
select set_config('k.ainvite', (select code from public.create_kin_invite()), true);
select set_config('k.alink', public.my_rider_link(), true);

select is(public.block_rider('00000000-0000-4000-8000-0000000009e1'), true, 'A blocks E');
select is(public.block_rider('00000000-0000-4000-8000-0000000009e1'), false, 'Blocking again changes nothing');
select throws_ok($$ select public.block_rider('00000000-0000-4000-8000-0000000009a1') $$,
  '22023', 'kin.own', 'Nobody blocks themselves');
select throws_ok($$ select public.block_rider('00000000-0000-4000-8000-000000000000') $$,
  'P0002', 'kin.not_found', 'Blocking a rider who doesn''t exist says so');

reset role;

select results_eq(
  $$ select sender_id, status from public.kin_requests
     where '00000000-0000-4000-8000-0000000009a1' in (sender_id, recipient_id)
       and '00000000-0000-4000-8000-0000000009e1' in (sender_id, recipient_id) $$,
  $$ values ('00000000-0000-4000-8000-0000000009e1'::uuid, 'declined'::text) $$,
  'Blocking declines E''s request to A, silently (M3.3a: it still looks open to E)'
);
select results_eq(
  $$ select ride_out_id, user_id, status from public.ride_members
     where ride_out_id in ('00000000-0000-4000-8000-000000000903', '00000000-0000-4000-8000-000000000904',
                           '00000000-0000-4000-8000-000000000905')
     order by ride_out_id, user_id $$,
  $$ values
       ('00000000-0000-4000-8000-000000000903'::uuid, '00000000-0000-4000-8000-0000000009e1'::uuid, 'declined'::text),
       ('00000000-0000-4000-8000-000000000904', '00000000-0000-4000-8000-0000000009a1', 'left'),
       ('00000000-0000-4000-8000-000000000905', '00000000-0000-4000-8000-0000000009a1', 'joined'),
       ('00000000-0000-4000-8000-000000000905', '00000000-0000-4000-8000-0000000009e1', 'joined') $$,
  'E is off A''s ride (declined), A is off E''s ride (left), and another leader''s ride is unchanged'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009e1", "role": "authenticated"}';

select is_empty($$ select 1 from public.search_riders('janis') $$, 'E can''t find A by name');
select is_empty($$ select 1 from public.search_riders('@janis.b') $$, '...or by handle');
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000009a1' $$,
  '...or read A''s public profile'
);
select is_empty($$ select 1 from public.rider_profile('00000000-0000-4000-8000-0000000009a1') $$,
  '...or open it');
select is_empty($$ select 1 from public.rider_by_link(current_setting('k.alink')) $$,
  '...or open A''s link');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009a1', '@janis.b')),
  'already_requested', '...and asking A again answers as for E''s request, which looks open (M3.3a)');
select is((select result from public.open_kin_invite(current_setting('k.ainvite'))),
  'invalid', '...or use A''s invite');
select is_empty($$ select 1 from public.ride_out('00000000-0000-4000-8000-000000000903') $$,
  'E no longer sees A''s ride');
select is(public.request_to_join('00000000-0000-4000-8000-000000000903'), 'closed',
  '...and can''t ask to join it');
select is_empty(
  $$ select 1 from public.ride_meeting_points where ride_out_id = '00000000-0000-4000-8000-000000000903' $$,
  '...nor read its meeting point'
);
select results_eq(
  $$ select rider_id from public.ride_out_members('00000000-0000-4000-8000-000000000905') $$,
  $$ values ('00000000-0000-4000-8000-0000000009e1'::uuid) $$,
  'On another leader''s ride, E doesn''t see A in the member list'
);
select is(
  (select rider_count from public.ride_out('00000000-0000-4000-8000-000000000905')),
  3,
  '...though A still counts ("+N riders")'
);
select is_empty('select 1 from public.rider_blocks', 'E can''t see that A blocked them');
select throws_ok(
  $$ insert into public.rider_blocks (blocker_id, blocked_id)
     values ('00000000-0000-4000-8000-0000000009e1', '00000000-0000-4000-8000-0000000009a1') $$,
  '42501', null,
  'Riders can''t write blocks directly'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009a1", "role": "authenticated"}';

select is_empty(
  $$ select 1 from public.ride_outs where id = '00000000-0000-4000-8000-000000000904' $$,
  'A doesn''t see E''s ride either'
);
select set_eq(
  $$ select rider_id from public.ride_out_members('00000000-0000-4000-8000-000000000905') $$,
  $$ values ('00000000-0000-4000-8000-0000000009a1'::uuid), ('00000000-0000-4000-8000-0000000009e1'::uuid) $$,
  'On another leader''s ride, A still sees E (to avoid them)'
);
select results_eq(
  'select rider_id, handle from public.my_blocked_riders()',
  $$ values ('00000000-0000-4000-8000-0000000009e1'::uuid, 'edgars'::text) $$,
  'A''s blocked list shows E'
);
select is((select result from public.send_kin_request('00000000-0000-4000-8000-0000000009e1')),
  'unavailable', 'A can''t send E a request');
select results_eq(
  $$ select relationship, can_request from public.rider_profile('00000000-0000-4000-8000-0000000009e1') $$,
  $$ values ('blocked'::text, false) $$,
  'E''s profile shows A that E is blocked (to unblock)'
);
select is(public.unblock_rider('00000000-0000-4000-8000-0000000009e1'), true, 'A unblocks E');

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009e1", "role": "authenticated"}';

select isnt_empty($$ select 1 from public.search_riders('@janis.b') $$, 'E can find A again');
select is(public.request_to_join('00000000-0000-4000-8000-000000000903'), 'closed',
  '...but places don''t come back: E can''t ask to join A''s ride again');

-- ---------- block ends Kin ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b1", "role": "authenticated"}';
select is(public.block_rider('00000000-0000-4000-8000-0000000009f1'), true, 'B blocks F, their Kin');

reset role;
select is(
  (select count(*)::int from public.kin_links
   where '00000000-0000-4000-8000-0000000009b1' in (requester_id, addressee_id)
     and '00000000-0000-4000-8000-0000000009f1' in (requester_id, addressee_id)),
  0,
  'Blocking ends the Kin link'
);

-- ---------- invite links start a request ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009b2", "role": "authenticated"}';
select set_config('k.xinvite', (select code from public.create_kin_invite()), true);
select set_config('k.xinvite2', (select code from public.create_kin_invite()), true);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009f2", "role": "authenticated"}';
select results_eq(
  $$ select result, rider_id, handle from public.open_kin_invite(current_setting('k.xinvite')) $$,
  $$ values ('kin'::text, '00000000-0000-4000-8000-0000000009b2'::uuid, 'xenija'::text) $$,
  'Q had asked X already, so X''s invite makes them Kin at once'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009d1", "role": "authenticated"}';
select results_eq(
  $$ select result, rider_id, handle from public.open_kin_invite(current_setting('k.xinvite2')) $$,
  $$ values ('ok'::text, '00000000-0000-4000-8000-0000000009b2'::uuid, 'xenija'::text) $$,
  'D opens X''s invite link'
);
select results_eq(
  'select direction, rider_id from public.my_kin_requests()',
  $$ values ('incoming'::text, '00000000-0000-4000-8000-0000000009b2'::uuid) $$,
  '...which is now X''s request, waiting for D like any other'
);
select is(public.answer_kin_request('00000000-0000-4000-8000-0000000009b2', true), 'kin',
  'D accepts: Kin');

reset role;

select ok(
  exists (
    select 1 from public.kin_links
    where '00000000-0000-4000-8000-0000000009b2' in (requester_id, addressee_id)
      and '00000000-0000-4000-8000-0000000009f2' in (requester_id, addressee_id)
  )
  and not exists (
    select 1 from public.kin_invites where inviter_id = '00000000-0000-4000-8000-0000000009b2'
  ),
  'X and Q are Kin, and both invites are used up'
);

-- ---------- deleted accounts, nightly cleanup ----------
delete from auth.users
where id in ('00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009f2');

select ok(
  not exists (
    select 1 from public.kin_requests
    where sender_id in ('00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009f2')
       or recipient_id in ('00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009f2')
  )
  and not exists (
    select 1 from public.rider_blocks where blocker_id = '00000000-0000-4000-8000-0000000009b1'
  )
  and not exists (
    select 1 from private.kin_searches where rider_id = '00000000-0000-4000-8000-0000000009f2'
  ),
  'Deleting an account deletes its requests, blocks and searches'
);

insert into public.kin_requests (sender_id, recipient_id, created_at) values
  ('00000000-0000-4000-8000-000000009901', '00000000-0000-4000-8000-000000009902', now() - interval '31 days'),
  ('00000000-0000-4000-8000-000000009901', '00000000-0000-4000-8000-000000009903', now() - interval '29 days');
insert into private.kin_searches (rider_id, searched_at) values
  ('00000000-0000-4000-8000-000000009901', now() - interval '2 days');

select ok(private.delete_expired_kin_invites() >= 2, 'The nightly cleanup runs');
select ok(
  not exists (
    select 1 from public.kin_requests
    where sender_id = '00000000-0000-4000-8000-000000009901'
      and recipient_id = '00000000-0000-4000-8000-000000009902'
  )
  and exists (
    select 1 from public.kin_requests
    where sender_id = '00000000-0000-4000-8000-000000009901'
      and recipient_id = '00000000-0000-4000-8000-000000009903'
  )
  and not exists (
    select 1 from private.kin_searches where rider_id = '00000000-0000-4000-8000-000000009901'
  ),
  '...deleting requests older than 30 days and searches older than a day, keeping newer ones'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000009a1", "role": "authenticated"}';

select throws_ok(
  $$ select private.can_reach('00000000-0000-4000-8000-0000000009d1', null) $$,
  '42501', null,
  'Riders can''t call the private helpers'
);
select throws_ok(
  $$ select private.blocks_between('00000000-0000-4000-8000-0000000009d1', '00000000-0000-4000-8000-0000000009a1') $$,
  '42501', null,
  '...including the one that tells who blocked whom'
);

reset role;

select * from finish();
rollback;
