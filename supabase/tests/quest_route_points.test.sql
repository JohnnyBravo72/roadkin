-- A quest's route and checkpoints as numbers (supabase/migrations/*_quest_route_points.sql): right,
-- and only for what the caller may read. Runs in CI on every push. One transaction, rolled back.
begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

insert into public.quest_themes (id, slug, name, icon, status) values
  ('00000000-0000-4000-8000-0000000058e1', 'coast-test', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, route) values
  ('00000000-0000-4000-8000-0000000058f1', 'thematic', '00000000-0000-4000-8000-0000000058e1',
    '{"en": "Lighthouses", "lv": "Bākas"}', 'SRID=4326;LINESTRING(24.1 56.9, 24.2 57.1)'),
  ('00000000-0000-4000-8000-0000000058f2', 'thematic', '00000000-0000-4000-8000-0000000058e1',
    '{"en": "Draft", "lv": "Melnraksts"}', null);
insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location) values
  ('00000000-0000-4000-8000-0000000058f1', 1, '{"en": "A", "lv": "A"}', '{"en": "x", "lv": "x"}',
    'SRID=4326;POINT(24.15 57.0)');
update public.quests set status = 'published' where id = '00000000-0000-4000-8000-0000000058f1';

select is((select q.route_line from public.quests q where q.id = '00000000-0000-4000-8000-0000000058f1'),
  '[[24.1, 56.9], [24.2, 57.1]]'::jsonb, 'The route comes back as its points, longitude first');
select is((select q.route_line from public.quests q where q.id = '00000000-0000-4000-8000-0000000058f2'),
  null, '...and as nothing without a route');
select results_eq($$ select c.lat, c.lng from public.quest_checkpoints c
                     where c.quest_id = '00000000-0000-4000-8000-0000000058f1' $$,
  $$ values (57.0::float8, 24.15::float8) $$, 'A checkpoint''s latitude and longitude');

set local role anon;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.quests q where q.route_line is not null), 1,
  'A visitor gets the published quest''s route, not a draft''s');

select * from finish();
rollback;
