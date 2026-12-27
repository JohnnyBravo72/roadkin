-- Quests from spots marked on the map (supabase/migrations/*_quest_spots.sql): the new defaults,
-- the optional route, and saving a draft's marks at once. Runs in CI on every push. One
-- transaction, rolled back.
--
-- Riders (75xx, which no other test file uses): R is a rider, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(19);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                      'role', 'authenticated', 'aal', level,
                      'amr', json_build_array(json_build_object(
                        'method', case when level = 'aal2' then 'totp' else 'password' end,
                        'timestamp', floor(extract(epoch from now()))::bigint)))::text, true);
$$;
create function pg_temp.id(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000075' || suffix)::uuid
$$;
-- A quest's marks in order: name (or -), longitude.
create function pg_temp.marks(quest uuid) returns text language sql stable as $$
  select string_agg(coalesce(c.name ->> 'en', '-') || ' ' || round(public.lng(c)::numeric, 3), ', ' order by c.position)
  from public.quest_checkpoints c where c.quest_id = marks.quest
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('01'), 'sr@example.test', '{"full_name": "Roberts"}'),
  (pg_temp.id('02'), 'sa@example.test', '{"full_name": "Anita"}');
insert into private.staff (user_id, role) values (pg_temp.id('02'), 'admin');
insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'spots', '{"en": "Spots", "lv": "Vietas"}', 'wave', 'published');

set local role authenticated;
select pg_temp.act_as('7502', 'aal2');
insert into public.quests (id, kind, theme_id, title) values
  (pg_temp.id('f1'), 'thematic', pg_temp.id('e1'), '{"en": "Towers", "lv": "Torņi"}');
select ok((select q.in_order from public.quests q where q.id = pg_temp.id('f1')), 'A new quest is done in order');

-- ---------- marks ----------
select is(public.save_quest_spots(pg_temp.id('f1'),
  '[{"lat": 57.0, "lng": 24.1}, {"lat": 57.1, "lng": 24.2}, {"lat": 57.2, "lng": 24.3}]'), 3,
  'Three marks are saved at once');
select is(pg_temp.marks(pg_temp.id('f1')), '- 24.100, - 24.200, - 24.300', '...in the order they were put down');
select is((select array_agg(distinct c.radius_m::integer) from public.quest_checkpoints c where c.quest_id = pg_temp.id('f1')),
  array[50], '...each with a 50 m radius');
select throws_ok($$ update public.quests set status = 'published' where id = pg_temp.id('f1') $$,
  '22023', 'quest.checkpoint_texts', 'Marks without their texts can''t be published');
update public.quest_checkpoints set name = '{"en": "First", "lv": "Pirmais"}', photo_rule = '{"en": "Bike", "lv": "Moto"}', radius_m = 150
where quest_id = pg_temp.id('f1') and position = 1;
update public.quest_checkpoints set name = '{"en": "Last", "lv": "Pēdējais"}', photo_rule = '{"en": "Bike", "lv": "Moto"}'
where quest_id = pg_temp.id('f1') and position = 3;
select lives_ok($$ select public.save_quest_spots(pg_temp.id('f1'), jsonb_build_array(
    jsonb_build_object('id', (select c.id from public.quest_checkpoints c where c.quest_id = pg_temp.id('f1') and c.position = 3), 'lat', 57.2, 'lng', 24.3),
    jsonb_build_object('id', (select c.id from public.quest_checkpoints c where c.quest_id = pg_temp.id('f1') and c.position = 1), 'lat', 57.0, 'lng', 24.15))) $$,
  'Saved again: one left out, one moved, the order turned round');
select is(pg_temp.marks(pg_temp.id('f1')), 'Last 24.300, First 24.150', '...and the marks kept have their texts');
select is((select c.radius_m::integer from public.quest_checkpoints c where c.quest_id = pg_temp.id('f1') and c.position = 2), 150,
  '...and their radius');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('f1'), '[{"lat": 57.0, "lng": 24.1}, {"lat": 48.85, "lng": 2.35}]') $$,
  '23514', null, 'A mark outside the Baltics is refused');
select is(pg_temp.marks(pg_temp.id('f1')), 'Last 24.300, First 24.150', '...and nothing of that save stays');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('f1'),
    (select jsonb_agg(jsonb_build_object('lat', 57, 'lng', 24)) from generate_series(1, 31))) $$,
  '22023', 'quest.spots', 'Thirty marks at most');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('f1'), jsonb_build_array(jsonb_build_object('id', pg_temp.id('cc'), 'lat', 57, 'lng', 24))) $$,
  '22023', 'quest.spots', 'A checkpoint of no such quest is refused');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('ff'), '[]') $$, 'P0002', 'quest.not_found', 'So is a quest that isn''t there');

-- ---------- who ----------
select pg_temp.act_as('7501');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('f1'), '[]') $$,
  '42501', 'admin.forbidden', 'A rider can''t save marks');
select pg_temp.act_as('7502', 'aal1');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('f1'), '[]') $$,
  '42501', 'admin.forbidden', 'Nor an admin without the code');

-- ---------- without a route ----------
select pg_temp.act_as('7502', 'aal2');
select lives_ok($$ update public.quests set status = 'published' where id = pg_temp.id('f1') $$,
  'A quest without a route is published');
select throws_ok($$ select public.save_quest_spots(pg_temp.id('f1'), '[]') $$,
  '22023', 'quest.published', 'Published, its marks stay');
select throws_ok($$ update public.quests set route = 'SRID=4326;LINESTRING(24.1 57, 24.2 57.1)' where id = pg_temp.id('f1') $$,
  '22023', 'quest.published', '...and so does being without a route');
insert into public.quests (id, kind, theme_id, title) values
  (pg_temp.id('f2'), 'thematic', pg_temp.id('e1'), '{"en": "Only English"}');
select public.save_quest_spots(pg_temp.id('f2'), '[{"lat": 57.0, "lng": 24.1}]');
update public.quest_checkpoints set name = '{"en": "A", "lv": "A"}', photo_rule = '{"en": "a", "lv": "a"}' where quest_id = pg_temp.id('f2');
select throws_ok($$ update public.quests set status = 'published' where id = pg_temp.id('f2') $$,
  '23514', null, 'Publishing still needs both titles');

select * from finish();
rollback;
