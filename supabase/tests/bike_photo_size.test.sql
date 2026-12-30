-- A bike photo's width and height (F7, M5 task 10; 20261214100000_bike_photo_size.sql): set by
-- the owner with the photo or later, both or neither, within sense; nobody else changes them.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back.
--
-- Riders: A owns the bike, F is A's friend (who may see A's bikes).
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

select ok(
  has_column_privilege('authenticated', 'public.bike_photos', 'width', 'insert')
  and has_column_privilege('authenticated', 'public.bike_photos', 'height', 'update')
  and not has_column_privilege('anon', 'public.bike_photos', 'width', 'select'),
  'Riders may set a photo''s size; visitors who aren''t signed in read nothing'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000007a1', 'a@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-0000000007b1', 'f@example.test', '{"full_name": "Fricis"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007b1', 'accepted', now());
update public.profiles set bikes_visibility = 'kin' where id = '00000000-0000-4000-8000-0000000007a1';
insert into public.bikes (id, owner_id, model, is_main)
values ('00000000-0000-4000-8000-00000000b7a1', '00000000-0000-4000-8000-0000000007a1', 'Africa Twin', true);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007a1", "role": "authenticated"}';

select lives_ok(
  $$ insert into public.bike_photos (bike_id, path, position, width, height)
     values ('00000000-0000-4000-8000-00000000b7a1',
             '00000000-0000-4000-8000-0000000007a1/00000000-0000-4000-8000-00000000b7a1/1765000000000.webp',
             0, 1200, 1600) $$,
  'The owner records a photo with its size'
);
select lives_ok(
  $$ insert into public.bike_photos (bike_id, path, position)
     values ('00000000-0000-4000-8000-00000000b7a1',
             '00000000-0000-4000-8000-0000000007a1/00000000-0000-4000-8000-00000000b7a1/1765000000001.webp', 1) $$,
  '...or without one, as photos uploaded before had'
);
select throws_ok(
  $$ insert into public.bike_photos (bike_id, path, position, width)
     values ('00000000-0000-4000-8000-00000000b7a1',
             '00000000-0000-4000-8000-0000000007a1/00000000-0000-4000-8000-00000000b7a1/1765000000002.webp', 2, 1200) $$,
  '23514', null, 'A width needs its height'
);
select throws_ok(
  $$ insert into public.bike_photos (bike_id, path, position, width, height)
     values ('00000000-0000-4000-8000-00000000b7a1',
             '00000000-0000-4000-8000-0000000007a1/00000000-0000-4000-8000-00000000b7a1/1765000000003.webp', 3, 0, 900) $$,
  '23514', null, 'A size is at least 1 px...'
);
select throws_ok(
  $$ insert into public.bike_photos (bike_id, path, position, width, height)
     values ('00000000-0000-4000-8000-00000000b7a1',
             '00000000-0000-4000-8000-0000000007a1/00000000-0000-4000-8000-00000000b7a1/1765000000004.webp', 4, 5000, 900) $$,
  '23514', null, '...and at most 4096 px'
);

update public.bike_photos set width = 1600, height = 900 where position = 1;
select results_eq(
  $$ select width, height from public.bike_photos where position = 1 $$,
  $$ values (1600::smallint, 900::smallint) $$,
  'The owner fills in the size of a photo uploaded before'
);

-- The friend sees A's photos (My bikes: friends) but can't change them.
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000007b1", "role": "authenticated"}';

select is(
  (select count(*)::int from public.bike_photos where width is not null),
  2,
  'A''s friend sees the photos with their size'
);
update public.bike_photos set width = 10, height = 10;
reset role;
select results_eq(
  $$ select width, height from public.bike_photos order by position $$,
  $$ values (1200::smallint, 1600::smallint), (1600::smallint, 900::smallint) $$,
  '...and can''t change anyone''s'
);

select * from finish();
rollback;
