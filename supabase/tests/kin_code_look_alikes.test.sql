-- Invite codes without look-alikes (RK-155, 11 Dec 2026): migration *_kin_code_look_alikes.sql.
-- New codes leave out 5/S, 8/B and 2/Z's letters (and, as before, 0, 1, I, L, O); codes given
-- out earlier keep working; a new code typed with S, B or Z for 5, 8 or 2 still opens.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back.
--
-- Riders (ids 0axx, which no other test file uses): A invites, R opens codes.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000000a1', 'la@example.test', '{"full_name": "Anda"}'),
  ('00000000-0000-4000-8000-0000000000a2', 'lr@example.test', '{"full_name": "Roberts"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- ---------- new codes ----------
create temporary table generated on commit drop as
  select private.new_kin_code() as code from generate_series(1, 400);

select is(
  (select count(*)::int from generated where code !~ '^[23456789ACDEFGHJKMNPQRTUVWXY]{8}$'),
  0,
  'New codes are 8 characters from 23456789ACDEFGHJKMNPQRTUVWXY'
);
select is(
  (select count(*)::int from generated where code ~ '[SBZ01ILO]'),
  0,
  '...never S, B or Z (look like 5, 8, 2), nor 0, 1, I, L or O'
);
select is(
  (select count(distinct c)::int from generated, regexp_split_to_table(code, '') as c),
  28,
  '...and every one of the 28 characters turns up'
);
select ok(
  (select bool_and(t ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$')
   from (select private.new_kin_code() || private.new_kin_code() as t from generate_series(1, 20)) x),
  'Rider-link tokens made from them still fit the token check'
);

-- ---------- opening codes ----------
-- An invite from before the change, with S, B and Z in its code, and a new one with 5, 8, 2.
insert into public.kin_invites (inviter_id, code_hash) values
  ('00000000-0000-4000-8000-0000000000a1', private.kin_code_hash('K7QS4BZA')),
  ('00000000-0000-4000-8000-0000000000a1', private.kin_code_hash('H5R8V2NQ'));

select is(
  (select result from private.check_kin_code('00000000-0000-4000-8000-0000000000a2', 'k7qs-4bza')),
  'ok',
  'A code given out before still opens as it was given'
);
select is(
  (select result from private.check_kin_code('00000000-0000-4000-8000-0000000000a2', 'H5R8-V2NQ')),
  'ok',
  'A new code opens as given'
);
select is(
  (select result from private.check_kin_code('00000000-0000-4000-8000-0000000000a2', 'hsrb vznq')),
  'ok',
  '...and also typed with S, B and Z for its 5, 8 and 2'
);
select is(
  (select result from private.check_kin_code('00000000-0000-4000-8000-0000000000a2', 'HSRBVZNA')),
  'invalid',
  'A code that matches neither way doesn''t open'
);
select is(
  (select count(*)::int from private.kin_code_failures
   where rider_id = '00000000-0000-4000-8000-0000000000a2'),
  1,
  '...and counts as one failed try, not two'
);

select * from finish();
rollback;
