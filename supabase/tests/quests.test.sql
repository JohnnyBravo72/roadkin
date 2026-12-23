-- Quests: database (supabase/migrations/*_quests.sql; M9 task 2): who reads and writes themes,
-- quests and checkpoints, what publishing needs, what a published quest keeps, and the audit log.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled
-- back.
--
-- Riders (57xx, which no other test file uses): R is a rider, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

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
-- A 3-point route along the coast north of Riga, about 30 km.
create function pg_temp.route() returns extensions.geography language sql immutable as $$
  select 'SRID=4326;LINESTRING(24.105 56.949, 24.20 57.10, 24.30 57.20)'::extensions.geography
$$;
create function pg_temp.point(lng float, lat float) returns extensions.geography language sql immutable as $$
  select extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005701', 'qr@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000005702', 'qa@example.test', '{"full_name": "Anita"}');
insert into private.staff (user_id, role) values (pg_temp.rider('5702'), 'admin');

insert into public.quest_themes (id, slug, name, icon, status) values
  ('00000000-0000-4000-8000-0000000057e1', 'coast', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, route) values
  ('00000000-0000-4000-8000-0000000057f1', 'thematic', '00000000-0000-4000-8000-0000000057e1',
    '{"en": "Lighthouses", "lv": "Bākas"}', pg_temp.route()),
  ('00000000-0000-4000-8000-0000000057f2', 'thematic', '00000000-0000-4000-8000-0000000057e1',
    '{"en": "Draft", "lv": "Melnraksts"}', null);
insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location) values
  ('00000000-0000-4000-8000-0000000057f1', 1, '{"en": "Daugavgrīva", "lv": "Daugavgrīva"}',
    '{"en": "Your bike with the lighthouse", "lv": "Tavs motocikls ar bāku"}', pg_temp.point(24.03, 57.06)),
  ('00000000-0000-4000-8000-0000000057f1', 2, '{"en": "Saulkrasti", "lv": "Saulkrasti"}',
    '{"en": "The white dune", "lv": "Baltā kāpa"}', pg_temp.point(24.39, 57.26)),
  ('00000000-0000-4000-8000-0000000057f1', 3, '{"en": "Salacgrīva", "lv": "Salacgrīva"}',
    '{"en": "The harbour", "lv": "Osta"}', pg_temp.point(24.36, 57.75));

-- ---------- structure ----------
select ok((select bool_and(relrowsecurity) from pg_class where oid in (
  'public.quest_themes'::regclass, 'public.quests'::regclass, 'public.quest_checkpoints'::regclass)),
  'All three tables have row level security');
select is((select count(*)::int from pg_trigger
           where tgname in ('quest_themes_audit', 'quests_audit', 'quest_checkpoints_audit')), 3,
  'All three are in the audit log');
select hasnt_column('public', 'quests', 'created_by', 'No staff id that riders could read');
select is((select route_km from public.quests where id = '00000000-0000-4000-8000-0000000057f1'),
  round((extensions.st_length(pg_temp.route()) / 1000)::numeric, 1),
  'The route''s length is worked out from the route');

-- ---------- writing, and publishing ----------
set local role authenticated;
select pg_temp.act_as('5701');
select throws_ok($$ insert into public.quests (kind, theme_id) values ('thematic', '00000000-0000-4000-8000-0000000057e1') $$,
  '42501', null, 'A rider can''t add a quest');
select throws_ok($$ insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location)
                   values ('00000000-0000-4000-8000-0000000057f1', 4, '{"en": "x"}', '{"en": "x"}', pg_temp.point(24.1, 57)) $$,
  '42501', null, '...nor a checkpoint');
select pg_temp.act_as('5702', 'aal1');
select throws_ok($$ insert into public.quests (kind, theme_id) values ('thematic', '00000000-0000-4000-8000-0000000057e1') $$,
  '42501', null, 'Nor an admin without the code');
select pg_temp.act_as('5702', 'aal2');
select throws_ok($$ update public.quests set status = 'published' where id = '00000000-0000-4000-8000-0000000057f2' $$,
  '22023', 'quest.no_checkpoints', 'A draft without checkpoints (or a route) can''t be published');
select lives_ok($$ update public.quests set status = 'published' where id = '00000000-0000-4000-8000-0000000057f1' $$,
  'An admin with the code publishes a quest with a route and three checkpoints');
select isnt((select published_at from public.quests where id = '00000000-0000-4000-8000-0000000057f1'), null,
  '...and when is kept');

-- ---------- reading ----------
set local role anon;
select pg_temp.act_as(null);
select is((select count(*)::int from public.quests), 1, 'A visitor reads the published quest, not the draft');
select is((select count(*)::int from public.quest_checkpoints), 3, '...and its three checkpoints');
set local role authenticated;
select pg_temp.act_as('5701');
select is((select count(*)::int from public.quests), 1, 'So does a rider');
select pg_temp.act_as('5702', 'aal2');
select is((select count(*)::int from public.quests), 2, 'An admin with the code reads drafts too');

-- ---------- what a published quest keeps ----------
select throws_ok($$ update public.quests set points = 200 where id = '00000000-0000-4000-8000-0000000057f1' $$,
  '22023', 'quest.published', 'Its points stay');
select throws_ok($$ update public.quest_checkpoints set location = pg_temp.point(24.5, 57.3)
                   where quest_id = '00000000-0000-4000-8000-0000000057f1' and position = 2 $$,
  '22023', 'quest.published', '...and its checkpoints'' places');
select throws_ok($$ insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location)
                   values ('00000000-0000-4000-8000-0000000057f1', 4, '{"en": "x", "lv": "x"}', '{"en": "x", "lv": "x"}', pg_temp.point(24.1, 57)) $$,
  '22023', 'quest.published', '...and no checkpoint is added');
select lives_ok($$ update public.quest_checkpoints set photo_rule = '{"en": "Your bike by the lighthouse", "lv": "Motocikls pie bākas"}'
                   where quest_id = '00000000-0000-4000-8000-0000000057f1' and position = 1 $$,
  'Its photo rules may still change');
select throws_ok($$ delete from public.quests where id = '00000000-0000-4000-8000-0000000057f1' $$,
  '22023', 'quest.published', 'A published quest is archived, never deleted');
select throws_ok($$ update public.quests set status = 'draft' where id = '00000000-0000-4000-8000-0000000057f1' $$,
  '22023', 'quest.status', '...and never goes back to a draft');
select lives_ok($$ update public.quests set status = 'archived' where id = '00000000-0000-4000-8000-0000000057f1' $$,
  'Archiving it works');
reset role;
select is((select count(*)::int from public.admin_audit_log
           where table_name = 'quests' and actor_id = pg_temp.rider('5702')), 2,
  'Publishing and archiving are in the audit log, with who did them');

-- ---------- the checks ----------
select throws_ok($$ insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location, radius_m)
                   values ('00000000-0000-4000-8000-0000000057f2', 1, '{"en": "x"}', '{"en": "x"}', pg_temp.point(24.1, 57), 250) $$,
  '23514', null, 'A checkpoint''s radius is 200 m at most');
select throws_ok($$ insert into public.quests (kind, title) values ('partner', '{"en": "x"}') $$,
  '23514', null, 'A partner quest needs its partner');

select * from finish();
rollback;
