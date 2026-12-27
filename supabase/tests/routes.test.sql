-- Route library: database (supabase/migrations/*_routes.sql; M12 task 3): who reads and writes
-- routes and saved routes, what publishing needs, what the line gives, the routes the quest editor
-- makes, and the audit log. Runs in CI on every push (npm run test:db locally, which needs
-- Docker). One transaction, rolled back.
--
-- Riders (73xx, which no other test file uses): R and S are riders, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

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
create function pg_temp.line(points text) returns extensions.geography language sql immutable as $$
  select ('SRID=4326;LINESTRING(' || points || ')')::extensions.geography
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007301', 'rr@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000007302', 'ra@example.test', '{"full_name": "Anita"}'),
  ('00000000-0000-4000-8000-000000007303', 'rs@example.test', '{"full_name": "Sanita"}');
insert into private.staff (user_id, role) values (pg_temp.rider('7302'), 'admin');

-- A published quest on a theme whose short name is a kind, and a draft one.
insert into public.quest_themes (id, slug, name, icon, status) values
  ('00000000-0000-4000-8000-0000000073e1', 'coast', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, summary, beginner_friendly, route) values
  ('00000000-0000-4000-8000-0000000073f1', 'thematic', '00000000-0000-4000-8000-0000000073e1',
    '{"en": "Lighthouses", "lv": "Bākas"}', '{"en": "Along the gulf", "lv": "Gar līci"}', true,
    pg_temp.line('24.105 56.949, 24.20 57.10, 24.30 57.20')),
  ('00000000-0000-4000-8000-0000000073f2', 'thematic', '00000000-0000-4000-8000-0000000073e1',
    '{"en": "Draft", "lv": "Melnraksts"}', '{}', false, null);
insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location) values
  ('00000000-0000-4000-8000-0000000073f1', 1, '{"en": "Saulkrasti", "lv": "Saulkrasti"}',
    '{"en": "The white dune", "lv": "Baltā kāpa"}',
    extensions.st_setsrid(extensions.st_makepoint(24.39, 57.26), 4326)::extensions.geography);
update public.quests set status = 'published' where id = '00000000-0000-4000-8000-0000000073f1';

-- ---------- structure ----------
select ok((select bool_and(relrowsecurity) from pg_class where oid in (
  'public.routes'::regclass, 'public.saved_routes'::regclass)),
  'Both tables have row level security');
select is((select count(*)::int from pg_trigger where tgname = 'routes_audit'), 1,
  'Routes are in the audit log');
select hasnt_column('public', 'routes', 'created_by', 'No staff id that riders could read');

-- ---------- writing ----------
set local role authenticated;
select pg_temp.act_as('7301');
select throws_ok($$ insert into public.routes (title) values ('{"en": "Mine"}') $$,
  '42501', null, 'A rider can''t add a route');
select pg_temp.act_as('7302', 'aal1');
select throws_ok($$ insert into public.routes (title) values ('{"en": "Mine"}') $$,
  '42501', null, 'Nor an admin without the code');
select pg_temp.act_as('7302', 'aal2');
select lives_ok($$ insert into public.routes (id, title, kinds, line) values
  ('00000000-0000-4000-8000-0000000073a1',
   '{"en": "Coast north of Riga", "lv": "Piekraste uz ziemeļiem no Rīgas"}',
   array['forest', 'coast', 'coast'],
   pg_temp.line('24.105 56.949, 24.20 57.10, 24.30 57.20')) $$,
  'An admin with the code adds a draft route');
select is((select route_km from public.routes where id = '00000000-0000-4000-8000-0000000073a1'),
  round((extensions.st_length(pg_temp.line('24.105 56.949, 24.20 57.10, 24.30 57.20')) / 1000)::numeric, 1),
  'Its length comes from the line');
select is((select start_town || ' ' || start_near from public.routes where id = '00000000-0000-4000-8000-0000000073a1'),
  'Rīga false', '...and so does the town it starts in, from the ride-outs'' town list');
select is((select kinds from public.routes where id = '00000000-0000-4000-8000-0000000073a1'),
  array['coast', 'forest'], 'Kinds are kept in their order, each once');
update public.routes set start_town = 'Valmiera', route_km = 1
where id = '00000000-0000-4000-8000-0000000073a1';
select is((select start_town || ' ' || route_km from public.routes where id = '00000000-0000-4000-8000-0000000073a1'),
  'Rīga ' || round((extensions.st_length(pg_temp.line('24.105 56.949, 24.20 57.10, 24.30 57.20')) / 1000)::numeric, 1),
  'Neither can be set by hand');
update public.routes set line = pg_temp.line('24.415 57.262, 24.50 57.40')
where id = '00000000-0000-4000-8000-0000000073a1';
select is((select start_town from public.routes where id = '00000000-0000-4000-8000-0000000073a1'),
  'Saulkrasti', 'A new line gives its own town');
update public.routes set line = pg_temp.line('24.105 56.949, 24.20 57.10, 24.30 57.20')
where id = '00000000-0000-4000-8000-0000000073a1';
select throws_ok($$ insert into public.routes (title, status) values ('{"en": "x", "lv": "x"}', 'published') $$,
  '22023', 'route.status', 'A route starts as a draft');
select throws_ok($$ insert into public.routes (title, kinds) values ('{"en": "x"}', array['fast']) $$,
  '23514', null, 'There is no "fast" kind (RK-150), nor any other not in the list');
select throws_ok($$ insert into public.routes (title, line) values ('{"en": "x"}', pg_temp.line('2.35 48.85, 2.36 48.86')) $$,
  '23514', null, 'A line outside the Baltics is refused');
select throws_ok($$ insert into public.routes (title, line) values ('{"en": "x"}', pg_temp.line('56.949 24.105, 57.10 24.20')) $$,
  '23514', null, '...and so is one with its coordinates swapped');
insert into public.routes (id, title, line) values
  ('00000000-0000-4000-8000-0000000073a2', '{"en": "Only English"}', pg_temp.line('24.105 56.949, 24.20 57.10')),
  ('00000000-0000-4000-8000-0000000073a3', '{"en": "No line", "lv": "Bez līnijas"}', null);
select throws_ok($$ update public.routes set status = 'published' where id = '00000000-0000-4000-8000-0000000073a2' $$,
  '23514', null, 'Publishing needs the title in English and Latvian');
select throws_ok($$ update public.routes set status = 'published' where id = '00000000-0000-4000-8000-0000000073a3' $$,
  '23514', null, '...and a line');
select lives_ok($$ update public.routes set status = 'published' where id = '00000000-0000-4000-8000-0000000073a1' $$,
  'A route with both titles and a line is published');
select isnt((select published_at from public.routes where id = '00000000-0000-4000-8000-0000000073a1'), null,
  '...and when is kept');

-- ---------- reading ----------
set local role anon;
select pg_temp.act_as(null);
select is((select count(*)::int from public.routes), 1, 'A visitor reads the published route, not the drafts');
select is((select jsonb_array_length(public.route_line(r)) from public.routes r), 3,
  '...with its line as points');
set local role authenticated;
select pg_temp.act_as('7301');
select is((select count(*)::int from public.routes), 1, 'So does a rider');
select pg_temp.act_as('7302', 'aal2');
select is((select count(*)::int from public.routes), 3, 'An admin with the code reads drafts too');

-- ---------- taking a route down ----------
select throws_ok($$ delete from public.routes where id = '00000000-0000-4000-8000-0000000073a1' $$,
  '22023', 'route.published', 'A published route is never deleted: riders may have saved it');
select throws_ok($$ update public.routes set status = 'draft' where id = '00000000-0000-4000-8000-0000000073a1' $$,
  '22023', 'route.status', '...and never goes back to a draft');
reset role;
update public.routes set published_at = '2026-12-01 10:00:00+00'
where id = '00000000-0000-4000-8000-0000000073a1';
set local role authenticated;
select lives_ok($$ update public.routes set status = 'archived' where id = '00000000-0000-4000-8000-0000000073a1' $$,
  'It is archived instead');
select pg_temp.act_as('7301');
select is((select count(*)::int from public.routes), 0, '...and riders no longer see it');
select pg_temp.act_as('7302', 'aal2');
select lives_ok($$ update public.routes set status = 'published' where id = '00000000-0000-4000-8000-0000000073a1' $$,
  'An archived route may be put back');
select is((select published_at from public.routes where id = '00000000-0000-4000-8000-0000000073a1'),
  '2026-12-01 10:00:00+00'::timestamptz, '...and keeps when it was first published');
select lives_ok($$ delete from public.routes where id = '00000000-0000-4000-8000-0000000073a2' $$,
  'A draft is deleted');
reset role;
select cmp_ok((select count(*)::int from public.admin_audit_log
               where table_name = 'routes' and actor_id = pg_temp.rider('7302')
                 and row_id = '00000000-0000-4000-8000-0000000073a1'), '>=', 6,
  'Every change is in the audit log, with who made it');
set local role authenticated;

-- ---------- the quest editor makes routes too ----------
select pg_temp.act_as('7301');
select throws_ok($$ select public.route_from_quest('00000000-0000-4000-8000-0000000073f1') $$,
  '42501', 'admin.forbidden', 'A rider can''t make a route from a quest');
select pg_temp.act_as('7302', 'aal2');
select set_config('t.made', public.route_from_quest('00000000-0000-4000-8000-0000000073f1')::text, true);
select ok((select r.title = q.title and r.summary = q.summary and r.kinds = array['coast']
                  and r.learner_friendly and r.status = 'draft' and r.cover_path is null
                  and extensions.st_equals(r.line::extensions.geometry, q.route::extensions.geometry)
           from public.routes r join public.quests q on q.id = r.quest_id
           where r.id = current_setting('t.made')::uuid),
  'An admin makes a draft route from a quest: its texts, line, learner flag, its theme as the kind');
select is(public.route_from_quest('00000000-0000-4000-8000-0000000073f1'), current_setting('t.made')::uuid,
  'Asked again, it answers the same route');
select throws_ok($$ select public.route_from_quest('00000000-0000-4000-8000-0000000073ff') $$,
  'P0002', 'quest.not_found', 'A quest that isn''t there makes nothing');
select set_config('t.copy', public.copy_quest('00000000-0000-4000-8000-0000000073f1')::text, true);
update public.quests set status = 'published' where id = current_setting('t.copy')::uuid;
select is((select quest_id from public.routes where id = current_setting('t.made')::uuid),
  current_setting('t.copy')::uuid, 'A quest''s new version, once published, takes over its route');
select set_config('t.draft', public.route_from_quest('00000000-0000-4000-8000-0000000073f2')::text, true);
delete from public.quests where id = '00000000-0000-4000-8000-0000000073f2';
select ok(exists (select 1 from public.routes where id = current_setting('t.draft')::uuid and quest_id is null),
  'A route stays when its draft quest is deleted, without the quest');

-- ---------- saved routes ----------
select pg_temp.act_as('7301');
select lives_ok($$ insert into public.saved_routes (route_id) values ('00000000-0000-4000-8000-0000000073a1') $$,
  'A rider saves a published route');
select throws_ok($$ insert into public.saved_routes (route_id) values ('00000000-0000-4000-8000-0000000073a3') $$,
  '42501', null, '...never a draft');
select throws_ok($$ insert into public.saved_routes (rider_id, route_id)
                   values ('00000000-0000-4000-8000-000000007303', '00000000-0000-4000-8000-0000000073a1') $$,
  '42501', null, '...nor for another rider');
select throws_ok($$ insert into public.saved_routes (route_id, saved_at)
                   values ('00000000-0000-4000-8000-0000000073a1', '2026-11-01') $$,
  '42501', null, 'When it was saved is the database''s, so a save can''t be dated back');
select pg_temp.act_as('7303');
select is_empty('select 1 from public.saved_routes', 'Another rider sees none of their saves');
select pg_temp.act_as('7302', 'aal2');
select is_empty('select 1 from public.saved_routes', '...nor does an admin');
set local role anon;
select pg_temp.act_as(null);
select throws_ok('select 1 from public.saved_routes', '42501', null, '...nor a visitor');
set local role authenticated;
select pg_temp.act_as('7301');
delete from public.saved_routes where route_id = '00000000-0000-4000-8000-0000000073a1';
select is_empty('select 1 from public.saved_routes', 'The rider takes it off their list');

-- ---------- covers ----------
select pg_temp.act_as('7301');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                   values ('partner-media', 'routes/00000000-0000-4000-8000-0000000073a1/1766000000000.webp') $$,
  '42501', null, 'A rider can''t add a route''s cover');
select pg_temp.act_as('7302', 'aal2');
select lives_ok($$ insert into storage.objects (bucket_id, name)
                   values ('partner-media', 'routes/00000000-0000-4000-8000-0000000073a1/1766000000000.webp') $$,
  'An admin with the code can');

select * from finish();
rollback;
