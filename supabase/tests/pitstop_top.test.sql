-- Pitstop's Top lists (M12 task 2, part 2; supabase/migrations/*_pitstop_top.sql): Top quests by
-- completions in 30 days, for everyone, without riders who show quest progress to nobody; Top
-- bikers among the signed-in rider's friends by quests completed this Riga month, only friends who
-- show quest progress to friends, never across a block; places shared by ties; counts only, never
-- km or times. Runs in CI on every push (npm run test:db locally, which needs Docker). One
-- transaction, rolled back.
--
-- Riders (72xx, which no other test file uses): A looks; B and G are A's friends; C is a friend who
-- shows quest progress to nobody; D isn't a friend; E is a friend who blocked A; F is a friend whose
-- only completion was last month.
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.id(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000072' || suffix)::uuid
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007201', 'ta@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000007202', 'tb@example.test', '{"full_name": "Bruno"}'),
  ('00000000-0000-4000-8000-000000007203', 'tc@example.test', '{"full_name": "Cilda"}'),
  ('00000000-0000-4000-8000-000000007204', 'td@example.test', '{"full_name": "Dace"}'),
  ('00000000-0000-4000-8000-000000007205', 'te@example.test', '{"full_name": "Edgars"}'),
  ('00000000-0000-4000-8000-000000007206', 'tf@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000007207', 'tg@example.test', '{"full_name": "Gints"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set quest_progress_visibility = 'nobody' where id = pg_temp.rider('7203');
update public.profiles set quest_progress_visibility = 'everyone'
where id in (pg_temp.rider('7204'), pg_temp.rider('7207'));
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('7201'), pg_temp.rider('7202'), 'accepted', now()),
  (pg_temp.rider('7203'), pg_temp.rider('7201'), 'accepted', now()),
  (pg_temp.rider('7201'), pg_temp.rider('7205'), 'accepted', now()),
  (pg_temp.rider('7201'), pg_temp.rider('7206'), 'accepted', now()),
  (pg_temp.rider('7207'), pg_temp.rider('7201'), 'accepted', now());
insert into public.rider_blocks (blocker_id, blocked_id) values (pg_temp.rider('7205'), pg_temp.rider('7201'));

insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'top-test', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, route, points)
select pg_temp.id('a' || n), 'thematic', pg_temp.id('e1'),
  jsonb_build_object('en', 'Quest ' || n, 'lv', 'Misija ' || n),
  'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 100
from generate_series(1, 5) n;
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location)
select pg_temp.id('c' || n), pg_temp.id('a' || n), 1, '{"en": "Tower", "lv": "Tornis"}',
  '{"en": "Bike", "lv": "Moto"}',
  extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography
from generate_series(1, 5) n;
update public.quests set status = 'published' where id in (select pg_temp.id('a' || n) from generate_series(1, 4) n);

-- Completed runs (who, which quest), all now unless said; quest 5 stays a draft.
insert into public.quest_runs (quest_id, rider_id, status, completed_at)
select pg_temp.id('a' || q), pg_temp.rider(r), 'completed', now()
from (values
  ('7202', 1), ('7202', 2),
  ('7203', 1), ('7203', 2), ('7203', 3),
  ('7204', 1), ('7204', 2), ('7204', 3), ('7204', 4), ('7204', 5),
  ('7205', 1), ('7205', 2),
  ('7207', 1), ('7207', 3),
  ('7201', 1)
) as x (r, q);
-- F completed quest 1 forty days ago: before this month and outside the 30 days.
insert into public.quest_runs (quest_id, rider_id, status, completed_at, started_at)
values (pg_temp.id('a1'), pg_temp.rider('7206'), 'completed', now() - interval '40 days', now() - interval '41 days');
-- B is still riding quest 4: not completed, not counted.
insert into public.quest_runs (quest_id, rider_id) values (pg_temp.id('a4'), pg_temp.rider('7202'));

-- ---------- who may call what ----------
select ok(
  has_function_privilege('anon', 'public.top_quests()', 'execute')
  and not has_function_privilege('anon', 'public.top_bikers()', 'execute')
  and has_function_privilege('authenticated', 'public.top_bikers()', 'execute'),
  'Everyone reads Top quests; only a signed-in rider reads Top bikers'
);
select is(
  pg_get_function_result('public.top_bikers()'::regprocedure),
  'TABLE(place integer, rider_id uuid, display_name text, avatar_path text, quests integer, me boolean)',
  'Top bikers says a place, a name, a photo and how many quests: no km, no times'
);
select is(
  pg_get_function_result('public.top_quests()'::regprocedure),
  'TABLE(place integer, quest_id uuid, title jsonb, kind text, completions integer)',
  'Top quests says a place, the quest and how many completions'
);

-- ---------- Top quests ----------
set local role anon;
select results_eq(
  $$ select place, quest_id, completions from public.top_quests() $$,
  $$ values (1, pg_temp.id('a1'), 5), (2, pg_temp.id('a2'), 3), (3, pg_temp.id('a3'), 2), (4, pg_temp.id('a4'), 1) $$,
  'A visitor sees published quests by completions in 30 days: not a draft, not a run still going, not one 40 days ago, not a rider who shows progress to nobody'
);
reset role;

-- ---------- Top bikers ----------
set local role authenticated;
select pg_temp.act_as('7201');
select results_eq(
  $$ select place, display_name, quests, me from public.top_bikers() $$,
  $$ values (1, 'Bruno'::text, 2, false), (1, 'Gints'::text, 2, false), (3, 'Anna'::text, 1, true) $$,
  'A sees themselves and friends by quests this month, ties sharing a place'
);
select is_empty(
  $$ select 1 from public.top_bikers() where rider_id = pg_temp.rider('7203') $$,
  '...never a friend who shows quest progress to nobody'
);
select is_empty(
  $$ select 1 from public.top_bikers() where rider_id = pg_temp.rider('7204') $$,
  '...nor a rider who isn''t a friend, even one who shows progress to everyone'
);
select is_empty(
  $$ select 1 from public.top_bikers() where rider_id = pg_temp.rider('7205') $$,
  '...nor a friend across a block'
);
select is_empty(
  $$ select 1 from public.top_bikers() where rider_id = pg_temp.rider('7206') $$,
  '...nor a friend whose only completion was last month'
);

select pg_temp.act_as('7204');
select results_eq(
  $$ select place, display_name, quests, me from public.top_bikers() $$,
  $$ values (1, 'Dace'::text, 4, true) $$,
  'A rider without friends sees only themselves (a draft quest''s run not counted)'
);

-- A turns quest progress to nobody: Bruno no longer sees A, and A's completion leaves Top quests.
select pg_temp.act_as(null);
reset role;
update public.profiles set quest_progress_visibility = 'nobody' where id = pg_temp.rider('7201');
set local role authenticated;
select pg_temp.act_as('7202');
select results_eq(
  $$ select display_name, me from public.top_bikers() $$,
  $$ values ('Bruno'::text, true) $$,
  'Once A shows quest progress to nobody, their friend B no longer sees A'
);
select is(
  (select completions from public.top_quests() where quest_id = pg_temp.id('a1')),
  4,
  '...and A no longer counts in Top quests'
);

select * from finish();
rollback;
