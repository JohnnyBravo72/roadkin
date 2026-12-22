-- A group's name, description and photo (M7 task 9, part 1; supabase/migrations/*_group_details.sql):
-- only the owner changes them; the photo's file rules (own folder, the owner, two at most); who
-- may read it (whoever may see the group, never across a block with its owner); a suspended owner;
-- the photo gone with its uploader's account. Runs in CI on every push (npm run test:db locally,
-- which needs Docker). One transaction, rolled back.
--
-- Riders (40xx, which no other test file uses): O owns a listed group, A is its admin, M a member,
-- S a stranger who finds it, X is blocked by O; P owns an invite-only group and gets suspended.
begin;

create extension if not exists pgtap with schema extensions;
-- The account deletion below removes files as the Storage API would (allowed in tests only).
set local storage.allow_delete_query to 'true';

select plan(23);

-- Groups and chat for the tester list only, as when these checks were written (*_groups_for_everyone.sql).
update private.app_switches set is_on = false;

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', 'aal1')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.g(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
-- A photo's name in the bucket: <rider>/<group>/<n>.webp.
create function pg_temp.photo(suffix text, key text, n text) returns text language sql as $$
  select pg_temp.rider(suffix)::text || '/' || pg_temp.g(key)::text || '/' || n || '.webp'
$$;
create function pg_temp.add_file(suffix text, key text, n text) returns void language sql as $$
  insert into storage.objects (bucket_id, name) values ('group-photos', pg_temp.photo(suffix, key, n))
$$;
-- Whether the signed-in rider may read the file.
create function pg_temp.reads(name text) returns boolean language sql as $$
  select exists (select 1 from storage.objects where bucket_id = 'group-photos' and objects.name = reads.name)
$$;

select ok(
  not has_function_privilege('anon', 'public.edit_group(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.set_group_photo(uuid, text)', 'execute'),
  'Visitors reach none of it'
);
select is((select public from storage.buckets where id = 'group-photos'), false, 'The photos'' bucket is private');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004001', 'do@example.test', '{"full_name": "Odrija"}'),
  ('00000000-0000-4000-8000-000000004002', 'da@example.test', '{"full_name": "Aigars"}'),
  ('00000000-0000-4000-8000-000000004003', 'dm@example.test', '{"full_name": "Madara"}'),
  ('00000000-0000-4000-8000-000000004004', 'ds@example.test', '{"full_name": "Sabīne"}'),
  ('00000000-0000-4000-8000-000000004005', 'dx@example.test', '{"full_name": "Xavers"}'),
  ('00000000-0000-4000-8000-000000004006', 'dp@example.test', '{"full_name": "Pēteris"}');
update public.profiles
set age_confirmed_at = now(), avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
where id::text like '00000000-0000-4000-8000-0000000040%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000040%';

set local role authenticated;
select pg_temp.act_as('4001');
select set_config('t.g', public.create_group('Saule', null, 'kurzeme', 'ask')::text, true);
select ok(public.block_rider(pg_temp.rider('4005')), 'O blocks X');
select pg_temp.act_as('4006');
select set_config('t.p', public.create_group('Pētera draugi', null, 'riga', 'invite')::text, true);
reset role;
insert into public.group_members (group_id, rider_id, role, status, joined_at) values
  (pg_temp.g('g'), pg_temp.rider('4002'), 'admin', 'member', now()),
  (pg_temp.g('g'), pg_temp.rider('4003'), 'member', 'member', now());
set local role authenticated;

-- ---------- name and description ----------
select pg_temp.act_as('4001');
select is(public.edit_group(pg_temp.g('g'), '  Saules   braucēji ', 'Rīta brauciens pa krastu'), 'done',
  'O renames the group and says what it is about');
reset role;
select results_eq($$ select name, description from public.groups where id = pg_temp.g('g') $$,
  $$ values ('Saules braucēji'::text, 'Rīta brauciens pa krastu'::text) $$, '...tidied');
set local role authenticated;
select throws_ok($$ select public.edit_group(pg_temp.g('g'), 'SOS braucēji', null) $$,
  '22023', 'group.name_reserved', 'A name still can''t look like an emergency service');
select throws_ok($$ select public.edit_group(pg_temp.g('g'), 'ab', null) $$,
  '22023', 'group.name', '...and has 3 to 40 characters');
select pg_temp.act_as('4002');
select throws_ok($$ select public.edit_group(pg_temp.g('g'), 'Adminu grupa', null) $$,
  '42501', 'group.not_owner', 'An admin can''t change them');

-- ---------- the photo's file ----------
select pg_temp.act_as('4001');
select lives_ok($$ select pg_temp.add_file('4001', 'g', '1') $$, 'O adds a photo to their folder for the group');
select lives_ok($$ select pg_temp.add_file('4001', 'g', '2') $$, '...and a second, replacing it');
select throws_ok($$ select pg_temp.add_file('4001', 'g', '3') $$, '42501', null, '...but not a third');
select pg_temp.act_as('4002');
select throws_ok($$ select pg_temp.add_file('4002', 'g', '4') $$, '42501', null, 'An admin adds none');
select pg_temp.act_as('4001');
select throws_ok($$ select public.set_group_photo(pg_temp.g('g'), pg_temp.photo('4001', 'g', '9')) $$,
  '22023', 'group.photo', 'A photo that isn''t there can''t be the group''s');
select is(public.set_group_photo(pg_temp.g('g'), pg_temp.photo('4001', 'g', '1')), 'done', 'O sets the photo');

-- ---------- who sees it ----------
select pg_temp.act_as('4003');
select ok(pg_temp.reads(pg_temp.photo('4001', 'g', '1')), 'A member sees the photo');
select pg_temp.act_as('4004');
select ok(pg_temp.reads(pg_temp.photo('4001', 'g', '1')), '...and so does a stranger who finds the listed group');
select is((select photo_path from public.find_groups('Saules')), pg_temp.photo('4001', 'g', '1'),
  '...with its name in what Find answers');
select pg_temp.act_as('4005');
select ok(not pg_temp.reads(pg_temp.photo('4001', 'g', '1')), '...but never a rider blocked by its owner');

-- ---------- a suspended owner ----------
select pg_temp.act_as('4006');
select lives_ok($$ select pg_temp.add_file('4006', 'p', '1') $$, 'P adds a photo');
select is(public.set_group_photo(pg_temp.g('p'), pg_temp.photo('4006', 'p', '1')), 'done', '...and sets it');
reset role;
insert into private.suspensions (rider_id, reason) values (pg_temp.rider('4006'), 'Test');
set local role authenticated;
select pg_temp.act_as('4006');
select throws_ok($$ select public.edit_group(pg_temp.g('p'), 'Jauns nosaukums', null) $$,
  '42501', 'account.suspended', 'Suspended, P can''t rename the group');
select is(public.set_group_photo(pg_temp.g('p'), null), 'done', '...but can take the photo down');

-- ---------- gone with the account ----------
reset role;
select pg_temp.act_as(null);
-- As delete-account does: the files first, then the account.
delete from storage.objects
where (bucket_id, name) in (select bucket_id, name from public.rider_storage_objects(pg_temp.rider('4001')));
delete from auth.users where id = pg_temp.rider('4001');
select is((select photo_path from public.groups where id = pg_temp.g('g')), null,
  'When O''s account goes, the group shows its initials (A owns it now)');

select * from finish();
rollback;
