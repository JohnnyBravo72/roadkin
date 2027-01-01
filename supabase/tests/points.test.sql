-- Points (M10 task 3; supabase/migrations/*_points.sql): an append-only ledger written only by the
-- functions, a completed quest paying once, at most 1 000 a Riga day, and what the rider reads.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled
-- back.
--
-- Riders (67xx, which no other test file uses): A completes a quest; B is another rider; D an admin
-- whose account goes.
begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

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
  select ('00000000-0000-4000-8000-0000000067' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.points_ledger'::regclass)
  and not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    cross join unnest(array['insert', 'update', 'delete', 'truncate']) p
    where has_table_privilege(r, 'public.points_ledger', p)
  )
  and not has_table_privilege('anon', 'public.points_ledger', 'select'),
  'Nobody writes points but the functions; riders only read'
);
select ok(
  not has_function_privilege('authenticated', 'private.award_points(uuid, integer, text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.award_points(uuid, integer, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_points()', 'execute'),
  'Riders can''t award themselves points; visitors have none'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006701', 'pa@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006702', 'pb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006704', 'pd@example.test', '{"full_name": "Dace"}');
insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'points-test', '{"en": "Points", "lv": "Punkti"}', 'trophy', 'published');
insert into public.quests (id, kind, theme_id, title, route, points) values
  (pg_temp.id('a1'), 'thematic', pg_temp.id('e1'), '{"en": "One stop", "lv": "Viena pietura"}',
   'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 150);
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location) values
  (pg_temp.id('c1'), pg_temp.id('a1'), 1, '{"en": "1", "lv": "1"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography);
update public.quests set status = 'published' where id = pg_temp.id('a1');
-- Yesterday's points don't count towards today's 1 000.
insert into public.points_ledger (rider_id, amount, kind, source_id, created_at)
values (pg_temp.rider('6701'), 500, 'badge', pg_temp.id('b0'), now() - interval '1 day');

-- ---------- a completed quest pays once ----------
set local role authenticated;
select pg_temp.act_as('6701');
select set_config('t.k', (select checkin::text from public.start_checkin(pg_temp.id('c1'), 56.950, 24.100, 10)), true);
insert into storage.objects (bucket_id, name)
values ('checkin-photos', '00000000-0000-4000-8000-000000006701/' || current_setting('t.k') || '.webp');
select is(public.finish_checkin(pg_temp.v('k')), 'done', 'A checks in at the quest''s only checkpoint');
select set_config('t.run', (select id::text from public.quest_runs where quest_id = pg_temp.id('a1')), true);
select results_eq(
  $$ select amount, kind, source_id from public.points_ledger where kind = 'quest' $$,
  $$ values (150, 'quest'::text, pg_temp.v('run')) $$,
  'The quest is complete, and pays its 150 points'
);
select results_eq($$ select balance, earned, season from public.my_points() $$,
  -- On 1 January yesterday's 500 are last year's.
  $$ values (650, 650, case when extract(year from now() at time zone 'Europe/Riga')
    = extract(year from (now() - interval '1 day') at time zone 'Europe/Riga') then 650 else 150 end) $$,
  'A''s balance, earned and this year''s points');
select results_eq(
  $$ select amount, kind, quest_title ->> 'en' from public.my_points_history() $$,
  $$ values (150, 'quest'::text, 'One stop'::text), (500, 'badge'::text, null::text) $$,
  'The history, newest first, names the quest'
);
select pg_temp.act_as('6702');
select is_empty($$ select 1 from public.points_ledger $$, 'B reads nothing of A''s points');
select results_eq($$ select balance, earned, season from public.my_points() $$,
  $$ values (0, 0, 0) $$, '...and has none');

select pg_temp.act_as(null);
reset role;
select is(private.award_points(pg_temp.rider('6701'), 150, 'quest', pg_temp.v('run')), 0,
  'The same quest never pays twice');
select is((select count(*)::integer from public.points_ledger where kind = 'quest'), 1, '...so it has one row');

-- ---------- 1 000 a day ----------
select is(private.award_points(pg_temp.rider('6701'), 800, 'badge', pg_temp.id('b1')), 800,
  'A badge''s 800 points count: 950 today');
select is(private.award_points(pg_temp.rider('6701'), 200, 'challenge', pg_temp.id('b2')), 50,
  'Of the next 200, only 50 fit in today''s 1 000');
select is(private.award_points(pg_temp.rider('6701'), 10, 'challenge', pg_temp.id('b3')), 0,
  '...and nothing more counts today');
select is(private.award_points(pg_temp.rider('6701'), 100, 'spend', pg_temp.id('b4')), 0,
  'Only earning counts as earning');

-- ---------- append only ----------
select throws_ok($$ update public.points_ledger set amount = 1 where rider_id = pg_temp.rider('6701') $$,
  '42501', 'points.append_only', 'No row is ever changed, not even by the database owner');
select throws_ok($$ delete from public.points_ledger where rider_id = pg_temp.rider('6701') $$,
  '42501', 'points.append_only', '...nor deleted');
select throws_ok($$ truncate public.points_ledger $$, '42501', 'points.append_only', '...nor emptied');

-- ---------- accounts that go ----------
insert into public.points_ledger (rider_id, amount, kind, note, created_by)
values (pg_temp.rider('6701'), -50, 'adjustment', 'Counted twice by mistake', pg_temp.rider('6704'));
delete from auth.users where id = pg_temp.rider('6704');
select results_eq(
  $$ select amount, note, created_by from public.points_ledger where kind = 'adjustment' $$,
  $$ values (-50, 'Counted twice by mistake'::text, null::uuid) $$,
  'An admin''s account goes: the correction stays, without their name'
);
set local role authenticated;
select pg_temp.act_as('6701');
select results_eq($$ select balance, earned from public.my_points() $$,
  $$ values (1450, 1450) $$, 'A correction counts in the balance and what was earned');
select pg_temp.act_as(null);
reset role;
select lives_ok($$ delete from auth.users where id = pg_temp.rider('6701') $$,
  'A''s account goes...');
select is_empty($$ select 1 from public.points_ledger where rider_id = pg_temp.rider('6701') $$,
  '...and its points with it');
select ok(
  exists (select 1 from pg_indexes where indexname = 'points_ledger_once_idx'),
  'One row per rider, kind and source for what is earned'
);

select * from finish();
rollback;
