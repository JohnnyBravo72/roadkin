-- Quest editor, part 3d (supabase/migrations/*_quest_versions.sql): copy as a new version, the old
-- one archived when the copy is published, and moving checkpoints. Runs in CI on every push. One
-- transaction, rolled back.
--
-- Riders (59xx, which no other test file uses): R is a rider, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                      'role', 'authenticated', 'aal', level,
                      'amr', json_build_array(json_build_object(
                        'method', case when level = 'aal2' then 'totp' else 'password' end,
                        'timestamp', floor(extract(epoch from now()))::bigint)))::text, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
-- The names of a quest's checkpoints, in their order.
create function pg_temp.order_of(quest uuid) returns text language sql as $$
  select string_agg(c.name ->> 'en', ',' order by c.position) from public.quest_checkpoints c where c.quest_id = quest
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005901', 'vr@example.test', '{"full_name": "Valdis"}'),
  ('00000000-0000-4000-8000-000000005902', 'va@example.test', '{"full_name": "Vija"}');
insert into private.staff (user_id, role) values (pg_temp.rider('5902'), 'admin');
insert into public.quest_themes (id, slug, name, icon, status) values
  ('00000000-0000-4000-8000-0000000059e1', 'versions', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, route, points) values
  ('00000000-0000-4000-8000-0000000059f1', 'thematic', '00000000-0000-4000-8000-0000000059e1',
    '{"en": "Lighthouses", "lv": "Bākas"}', 'SRID=4326;LINESTRING(24.1 56.9, 24.3 57.2)', 150);
insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location) values
  ('00000000-0000-4000-8000-0000000059f1', 1, '{"en": "A", "lv": "A"}', '{"en": "a", "lv": "a"}', 'SRID=4326;POINT(24.1 56.95)'),
  ('00000000-0000-4000-8000-0000000059f1', 2, '{"en": "B", "lv": "B"}', '{"en": "b", "lv": "b"}', 'SRID=4326;POINT(24.2 57.05)'),
  ('00000000-0000-4000-8000-0000000059f1', 3, '{"en": "C", "lv": "C"}', '{"en": "c", "lv": "c"}', 'SRID=4326;POINT(24.3 57.15)');

set local role authenticated;
-- ---------- moving checkpoints, in a draft ----------
select pg_temp.act_as('5902', 'aal2');
select ok(public.move_quest_checkpoint(
  (select id from public.quest_checkpoints where quest_id = '00000000-0000-4000-8000-0000000059f1' and position = 3), true),
  'An admin moves C up');
select is(pg_temp.order_of('00000000-0000-4000-8000-0000000059f1'), 'A,C,B', '...and it swaps places with B');
select ok(not public.move_quest_checkpoint(
  (select id from public.quest_checkpoints where quest_id = '00000000-0000-4000-8000-0000000059f1' and position = 1), true),
  'The first can''t go further up');

update public.quests set status = 'published' where id = '00000000-0000-4000-8000-0000000059f1';
select throws_ok($$ select public.move_quest_checkpoint(
  (select id from public.quest_checkpoints where quest_id = '00000000-0000-4000-8000-0000000059f1' and position = 2), true) $$,
  '22023', 'quest.published', 'A published quest''s checkpoints keep their order');

-- ---------- a new version ----------
select pg_temp.act_as('5901');
select throws_ok($$ select public.copy_quest('00000000-0000-4000-8000-0000000059f1') $$,
  '42501', 'admin.forbidden', 'A rider can''t copy a quest');
select pg_temp.act_as('5902', 'aal2');
select set_config('test.copy', public.copy_quest('00000000-0000-4000-8000-0000000059f1')::text, true);
select results_eq($$ select status, points, replaces, cover_path is null from public.quests
                     where id = current_setting('test.copy')::uuid $$,
  $$ values ('draft'::text, 150, '00000000-0000-4000-8000-0000000059f1'::uuid, true) $$,
  'The copy is a draft with the same points, saying which quest it replaces, without a cover');
select is(pg_temp.order_of(current_setting('test.copy')::uuid), 'A,C,B', '...and the same checkpoints in order');
select is((select route_km from public.quests where id = current_setting('test.copy')::uuid),
  (select route_km from public.quests where id = '00000000-0000-4000-8000-0000000059f1'), '...and route');
select is((select status from public.quests where id = '00000000-0000-4000-8000-0000000059f1'), 'published',
  'The old one stays published while the copy is a draft');

update public.quests set points = 200 where id = current_setting('test.copy')::uuid;
update public.quests set status = 'published' where id = current_setting('test.copy')::uuid;
select is((select status from public.quests where id = current_setting('test.copy')::uuid), 'published',
  'The copy, with new points, is published');
select is((select status from public.quests where id = '00000000-0000-4000-8000-0000000059f1'), 'archived',
  '...and the old one is archived at once: riders never see both');
select ok(not has_function_privilege('anon', 'public.copy_quest(uuid)', 'execute'), 'Visitors can''t ask');

select * from finish();
rollback;
