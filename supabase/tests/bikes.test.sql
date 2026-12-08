-- Bikes (M4.1, RK-165…RK-167, RK-209, RK-220, RK-221; D15, D38, D41): the main bike, Privacy ›
-- My bikes, photos, service items and the service status, the old motorcycle text, and account
-- deletion. bikes_races.test.sql has the two-connection races for the main bike.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back.
--
-- Riders: A keeps the bikes, F is A's friend, S a stranger, B a rider A blocks, N a rider who
-- still edits the old motorcycle text.
begin;

create extension if not exists pgtap with schema extensions;

select plan(52);

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.bikes'::regclass, 'public.bike_photos'::regclass,
                 'public.bike_service_items'::regclass, 'public.odometer_readings'::regclass)),
  'Row Level Security is on for bikes, bike_photos, bike_service_items and odometer_readings'
);
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'bike-photos' $$,
  $$ values (false, 1048576::bigint, array['image/webp', 'image/jpeg']) $$,
  'The bike-photos bucket is private, 1 MB at most, WebP or JPEG'
);
select ok(
  (select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
   from pg_proc where oid in ('public.set_main_bike(uuid)'::regprocedure,
                              'private.can_see_bikes(uuid)'::regprocedure,
                              'private.bike_label(uuid, uuid)'::regprocedure)),
  'set_main_bike, can_see_bikes and bike_label are SECURITY DEFINER with an empty search_path'
);
select ok(
  not has_column_privilege('authenticated', 'public.bikes', 'is_main', 'insert')
  and not has_column_privilege('authenticated', 'public.bikes', 'is_main', 'update')
  and not has_column_privilege('authenticated', 'public.bikes', 'owner_id', 'update'),
  'Riders can''t write is_main, nor move a bike to another rider'
);
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'bikes_visibility', 'select')
  and has_column_privilege('authenticated', 'public.profiles', 'bikes_visibility', 'update'),
  'My bikes is private, and the owner may change it'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000006a1', 'a@example.test', '{"full_name": "Anna Bērziņa"}'),
  ('00000000-0000-4000-8000-0000000006b1', 'f@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-0000000006c1', 's@example.test', '{"full_name": "Sandra"}'),
  ('00000000-0000-4000-8000-0000000006d1', 'b@example.test', '{"full_name": "Boriss"}'),
  ('00000000-0000-4000-8000-0000000006e1', 'n@example.test', '{"full_name": "Nora"}');

update public.profiles set handle = 'anna.b' where id = '00000000-0000-4000-8000-0000000006a1';
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006b1', 'accepted', now());

select is(
  (select bikes_visibility from public.profiles where id = '00000000-0000-4000-8000-0000000006a1'),
  'nobody',
  'My bikes is only me by default (D38)'
);

-- ---------- A's bikes and the main bike ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006a1", "role": "authenticated"}';

with ins as (
  insert into public.bikes (manufacturer, model, type, cc)
  values ('Honda', 'Africa Twin', 'adventure', 1084)
  returning id, is_main
)
select ok(set_config('bk.one', ins.id::text, true) is not null and ins.is_main,
  'A''s first bike becomes the main bike') from ins;

with ins as (
  insert into public.bikes (manufacturer, model, type) values ('Yamaha', 'MT-07', 'naked')
  returning id, is_main
)
select ok(set_config('bk.two', ins.id::text, true) is not null and not ins.is_main,
  'A second bike doesn''t') from ins;

select is(public.set_main_bike(current_setting('bk.two')::uuid), true, 'A makes the second one Main');
select results_eq(
  $$ select id::text, is_main from public.bikes order by is_main $$,
  $$ values (current_setting('bk.one'), false), (current_setting('bk.two'), true) $$,
  '...so it is the only main bike'
);
select is(public.set_main_bike(current_setting('bk.two')::uuid), false,
  'Making the main bike Main again changes nothing');
select throws_ok(
  $$ update public.bikes set is_main = true where id = current_setting('bk.one')::uuid $$,
  '42501', null, 'A can''t set is_main directly'
);
select throws_ok(
  $$ insert into public.bikes (manufacturer, model, is_main) values ('KTM', 'Duke', true) $$,
  '42501', null, '...nor add a bike as Main'
);
select throws_ok(
  $$ insert into public.bikes (owner_id, model) values ('00000000-0000-4000-8000-0000000006c1', 'Gift') $$,
  '42501', null, 'A can''t add a bike for another rider'
);
select throws_ok(
  $$ insert into public.bikes (model, type) values ('Hayabusa', 'superbike') $$,
  '23514', null, 'Only the nine bike types are allowed'
);

-- ---------- what the others see (Privacy › My bikes) ----------
reset role;
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders)
values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006a1', 'Kolka',
        now() + interval '2 days', 'nearby', 5);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006b1", "role": "authenticated"}';

select is_empty('select 1 from public.bikes', 'With My bikes on only me, A''s friend sees none of A''s bikes');
select results_eq(
  'select bike_model from public.my_kin()',
  $$ values (null::text) $$,
  '...and no bike in the friends list'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006c1", "role": "authenticated"}';

select results_eq(
  $$ select leader_bike_model from public.ride_out('00000000-0000-4000-8000-0000000006f1') $$,
  $$ values ('Yamaha MT-07'::text) $$,
  'A ride-out shows its leader''s bike (the main bike until M5) to whoever sees the ride, whatever My bikes says (D38)'
);

reset role;
-- The ride would let every rider see A's profile (decision I), so it goes before the tests of
-- "everyone who may see my profile".
delete from public.ride_outs where id = '00000000-0000-4000-8000-0000000006f1';
update public.profiles set bikes_visibility = 'kin' where id = '00000000-0000-4000-8000-0000000006a1';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006b1", "role": "authenticated"}';

select is((select count(*)::int from public.bikes), 2, 'With friends, A''s friend sees both bikes');
select results_eq(
  'select bike_model from public.my_kin()',
  $$ values ('Yamaha MT-07'::text) $$,
  '...and the main bike in the friends list'
);
select results_eq(
  $$ select bike_model from public.rider_profile('00000000-0000-4000-8000-0000000006a1') $$,
  $$ values ('Yamaha MT-07'::text) $$,
  '...and on A''s rider card'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006c1", "role": "authenticated"}';

select is_empty('select 1 from public.bikes', 'A stranger still sees none');

reset role;
update public.profiles set bikes_visibility = 'everyone' where id = '00000000-0000-4000-8000-0000000006a1';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006c1", "role": "authenticated"}';

select is_empty('select 1 from public.bikes',
  'With everyone, a stranger still sees none while A''s profile is private');

reset role;
update public.profiles set profile_visibility = 'public', findable_by = 'everyone'
where id = '00000000-0000-4000-8000-0000000006a1';
insert into public.rider_blocks (blocker_id, blocked_id)
values ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006d1');
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006c1", "role": "authenticated"}';

select is((select count(*)::int from public.bikes), 2,
  '...and sees both once A''s profile is public and findable by everyone');
select results_eq(
  $$ select bike_model from public.search_riders('anna') $$,
  $$ values ('Yamaha MT-07'::text) $$,
  '...with the main bike on A''s card in search'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006d1", "role": "authenticated"}';

select is_empty('select 1 from public.bikes', 'A rider A blocked sees none of A''s bikes');

reset role;
insert into public.rider_blocks (blocker_id, blocked_id)
values ('00000000-0000-4000-8000-0000000006c1', '00000000-0000-4000-8000-0000000006a1');
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006c1", "role": "authenticated"}';

select is_empty('select 1 from public.bikes', '...nor does a rider who blocked A: never across a block');

reset role;
delete from public.rider_blocks where blocker_id = '00000000-0000-4000-8000-0000000006c1';
update public.profiles set bikes_visibility = 'kin' where id = '00000000-0000-4000-8000-0000000006a1';

-- ---------- photos ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006a1", "role": "authenticated"}';

select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('bike-photos', '%s/%s/1764000000000.webp') $$,
         '00000000-0000-4000-8000-0000000006a1', current_setting('bk.one')),
  'A adds a photo file to one of their bikes'' folders'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('bike-photos', '%s/%s/1764000000001.webp') $$,
         '00000000-0000-4000-8000-0000000006c1', current_setting('bk.one')),
  '42501', null, '...not to another rider''s folder'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('bike-photos', '%s/%s/1764000000002.webp') $$,
         '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006f1'),
  '42501', null, '...nor to a folder that isn''t one of their bikes'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('bike-photos', 'not/a/photo.png') $$,
  '42501', null, '...and a malformed name is refused, not an error'
);
select lives_ok(
  format($$ insert into public.bike_photos (bike_id, path, position) values ('%s', '%s/%s/1764000000000.webp', 0) $$,
         current_setting('bk.one'), '00000000-0000-4000-8000-0000000006a1', current_setting('bk.one')),
  'A records the photo as the bike''s cover'
);
select throws_ok(
  format($$ insert into public.bike_photos (bike_id, path, position) values ('%s', '%s/%s/1764000000003.webp', 1) $$,
         current_setting('bk.one'), '00000000-0000-4000-8000-0000000006c1', current_setting('bk.one')),
  '23514', null, 'A photo''s path must be in the rider''s own folder for that bike'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006b1", "role": "authenticated"}';

select is(
  (select count(*)::int from public.bike_photos) + (select count(*)::int from storage.objects where bucket_id = 'bike-photos'),
  2,
  'A''s friend sees the photo and its file (My bikes: friends)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006c1", "role": "authenticated"}';

select is(
  (select count(*)::int from public.bike_photos) + (select count(*)::int from storage.objects where bucket_id = 'bike-photos'),
  0,
  'A stranger sees neither'
);

-- ---------- service items, odometer and status: owner only ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006a1", "role": "authenticated"}';

select lives_ok(
  format($$
    insert into public.bike_service_items (bike_id, kind, last_done_on, last_done_km, interval_km, interval_months) values
      ('%1$s', 'oil', null, 10000, 6000, null),
      ('%1$s', 'chain', null, 12500, 1000, null),
      ('%1$s', 'brakes', current_date - interval '13 months', null, null, 12)
  $$, current_setting('bk.one')),
  'A adds service items: oil, chain, brakes'
);
select lives_ok(
  format($$ insert into public.odometer_readings (bike_id, km) values ('%s', 13000) $$, current_setting('bk.one')),
  '...and the odometer now'
);
select results_eq(
  format($$ select kind, estimated_km, km_left, due, odometer_check from public.bike_status('%s') $$, current_setting('bk.one')),
  $$ values ('brakes'::text, 13000, null::integer, 'due'::text, false),
            ('chain'::text, 13000, 500, 'soon'::text, false),
            ('oil'::text, 13000, 3000, 'ok'::text, false) $$,
  'The status puts the brakes (13 months, every 12) first as due, the chain (500 km left) soon, the oil fine'
);
select throws_ok(
  format($$ insert into public.bike_service_items (bike_id, kind, last_done_km) values ('%s', 'tyres', 9000) $$,
         current_setting('bk.one')),
  '23514', null, 'A service item needs an interval in km or months'
);
select throws_ok(
  format($$ insert into public.bike_service_items (bike_id, kind, interval_km) values ('%s', 'other', 5000) $$,
         current_setting('bk.one')),
  '23514', null, '...and "other" needs a name'
);
select throws_ok(
  format($$ do $do$ begin for i in 1 .. 8 loop insert into public.bike_service_items (bike_id, kind, interval_km) values ('%s', 'service', 5000); end loop; end $do$ $$,
         current_setting('bk.one')),
  '22023', 'bike.too_many_service_items', 'At most 10 service items a bike'
);
select throws_ok(
  format($$ update public.odometer_readings set km = 1 where bike_id = '%s' $$, current_setting('bk.one')),
  '42501', null, 'A reading is never changed (a wrong one is deleted and entered again)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006b1", "role": "authenticated"}';

select is(
  (select count(*)::int from public.bike_service_items) + (select count(*)::int from public.odometer_readings),
  0,
  'Even a friend who sees A''s bikes sees no service items or readings'
);
select is_empty(
  format($$ select 1 from public.bike_status('%s') $$, current_setting('bk.one')),
  '...and no status'
);
select throws_ok(
  format($$ insert into public.odometer_readings (bike_id, km) values ('%s', 99) $$, current_setting('bk.one')),
  '42501', null, '...and can''t add a reading to A''s bike'
);

-- ---------- deleting the main bike, and the limit of 10 ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000006a1", "role": "authenticated"}';

delete from public.bikes where id = current_setting('bk.two')::uuid;
select results_eq(
  $$ select id::text, is_main from public.bikes $$,
  $$ values (current_setting('bk.one'), true) $$,
  'Deleting the main bike makes the bike left Main'
);
select throws_ok(
  $$ do $do$ begin for i in 1 .. 10 loop insert into public.bikes (model) values ('Bike ' || i); end loop; end $do$ $$,
  '22023', 'bike.too_many', 'At most 10 bikes a rider'
);

-- ---------- the old motorcycle text (until task 4) ----------
reset role;
update public.profiles set bike_model = 'Vespa GTS' where id = '00000000-0000-4000-8000-0000000006e1';
select results_eq(
  $$ select model, manufacturer, is_main from public.bikes where owner_id = '00000000-0000-4000-8000-0000000006e1' $$,
  $$ values ('Vespa GTS'::text, null::text, true) $$,
  'A rider without bikes who types a motorcycle in Edit profile gets it as their first bike'
);
update public.profiles set bike_model = 'Vespa GTS 300' where id = '00000000-0000-4000-8000-0000000006e1';
select results_eq(
  $$ select model from public.bikes where owner_id = '00000000-0000-4000-8000-0000000006e1' $$,
  $$ values ('Vespa GTS 300'::text) $$,
  'Changing the text changes that bike while it is still the one made from the text'
);
update public.bikes set manufacturer = 'Piaggio', type = 'scooter'
where owner_id = '00000000-0000-4000-8000-0000000006e1';
update public.profiles set bike_model = 'Something else' where id = '00000000-0000-4000-8000-0000000006e1';
select results_eq(
  $$ select concat_ws(' ', manufacturer, model) from public.bikes where owner_id = '00000000-0000-4000-8000-0000000006e1' $$,
  $$ values ('Piaggio Vespa GTS 300'::text) $$,
  '...but not once the rider has completed the bike in the Garage'
);

-- ---------- account deletion ----------
select ok(
  exists (
    select 1 from public.rider_storage_objects('00000000-0000-4000-8000-0000000006a1') o
    where o.bucket_id = 'bike-photos'
  ),
  'Account deletion finds A''s bike photo files (they are in A''s folder)'
);
delete from auth.users where id = '00000000-0000-4000-8000-0000000006a1';
select is(
  (select count(*)::int from public.bikes where owner_id = '00000000-0000-4000-8000-0000000006a1')
  + (select count(*)::int from public.bike_photos where owner_id = '00000000-0000-4000-8000-0000000006a1')
  + (select count(*)::int from public.bike_service_items i where not exists (select 1 from public.bikes b where b.id = i.bike_id))
  + (select count(*)::int from public.odometer_readings r where not exists (select 1 from public.bikes b where b.id = r.bike_id)),
  0,
  'Deleting the account deletes A''s bikes, photo records, service items and readings'
);

select * from finish();
rollback;
