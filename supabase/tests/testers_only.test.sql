-- "Only for testers" (project owner, 30 Dec 2026; supabase/migrations/*_testers_only.sql): a published
-- quest, badge, partner, route, official challenge or quest theme that only the tester list and admins see. For everybody else it is
-- in no list, no Top, no challenge and no name in the points history, and nothing starts on it.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (87xx, which no other test file uses): R is a rider; T is on the tester list; A is an admin;
-- F is a second tester and T's friend; R is T's friend too.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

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
  select ('00000000-0000-4000-8000-0000000087' || suffix)::uuid
$$;
-- What the caller reads of this file's rows, all four tables and what hangs on them.
create function pg_temp.seen() returns text language sql as $$
  select concat_ws(' ',
    (select 'quests:' || count(*) from public.quests where id in (pg_temp.id('a1'), pg_temp.id('a2'))),
    (select 'stops:' || count(*) from public.quest_checkpoints where id in (pg_temp.id('c1'), pg_temp.id('c2'))),
    (select 'badges:' || count(*) from public.badges where id in (pg_temp.id('b1'), pg_temp.id('b2'))),
    (select 'partners:' || count(*) from public.partners where id in (pg_temp.id('f1'), pg_temp.id('f2'))),
    (select 'routes:' || count(*) from public.routes where id in (pg_temp.id('d1'), pg_temp.id('d2'))))
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000008701', 'tor@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000008702', 'tot@example.test', '{"full_name": "Tekla"}'),
  ('00000000-0000-4000-8000-000000008703', 'toa@example.test', '{"full_name": "Artis"}'),
  ('00000000-0000-4000-8000-000000008704', 'tof@example.test', '{"full_name": "Fricis"}');
update public.profiles set age_confirmed_at = now(), quest_progress_visibility = 'kin'
where id::text like '00000000-0000-4000-8000-00000000870%';
insert into private.testers (rider_id) values (pg_temp.rider('8702')), (pg_temp.rider('8704'));
insert into private.staff (user_id, role) values (pg_temp.rider('8703'), 'admin');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('8702'), pg_temp.rider('8701'), 'accepted', now()),
  (pg_temp.rider('8702'), pg_temp.rider('8704'), 'accepted', now());

-- 1 is for everyone, 2 is only for testers.
insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'testers-test', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, route, points)
select pg_temp.id('a' || n), 'thematic', pg_temp.id('e1'),
  jsonb_build_object('en', 'Quest ' || n, 'lv', 'Misija ' || n),
  'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 100
from generate_series(1, 2) n;
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location)
select pg_temp.id('c' || n), pg_temp.id('a' || n), 1, '{"en": "Tower", "lv": "Tornis"}',
  '{"en": "Bike", "lv": "Moto"}',
  extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography
from generate_series(1, 2) n;
update public.quests set status = 'published' where id in (pg_temp.id('a1'), pg_temp.id('a2'));
insert into public.partners (id, category, name, description, status)
select pg_temp.id('f' || n), 'stay', 'Partner ' || n, '{"en": "Rooms", "lv": "Istabas"}', 'published'
from generate_series(1, 2) n;
insert into public.routes (id, title, line)
select pg_temp.id('d' || n), jsonb_build_object('en', 'Route ' || n, 'lv', 'Maršruts ' || n),
  'SRID=4326;LINESTRING(24.105 56.949, 24.30 57.20)'
from generate_series(1, 2) n;
update public.routes set status = 'published' where id in (pg_temp.id('d1'), pg_temp.id('d2'));

select is(
  (select count(*)::int from public.quests where testers_only) + (select count(*)::int from public.badges where testers_only)
  + (select count(*)::int from public.partners where testers_only) + (select count(*)::int from public.routes where testers_only),
  0, 'Everything is for everyone until an admin says otherwise'
);
-- A published quest, partner and route can be switched at any time.
select lives_ok($$ update public.quests set testers_only = true where id = pg_temp.id('a2') $$, 'A published quest can be switched');
update public.partners set testers_only = true where id = pg_temp.id('f2');
update public.routes set testers_only = true where id = pg_temp.id('d2');

-- R and T each completed both quests and have both routes saved.
insert into public.quest_runs (quest_id, rider_id, status, completed_at)
select pg_temp.id('a' || n), pg_temp.rider(r), 'completed', now()
from generate_series(1, 2) n, unnest(array['8701', '8702']) r;
insert into public.saved_routes (rider_id, route_id)
select pg_temp.rider(r), pg_temp.id('d' || n) from generate_series(1, 2) n, unnest(array['8701', '8702']) r;
insert into public.badges (id, slug, category, name, how, icon, rule, threshold, status, testers_only) values
  (pg_temp.id('b1'), 'tt-open', 'quests', '{"en": "Open", "lv": "Atvērts"}', '{"en": "One.", "lv": "Viena."}', 'trophy', 'quests', 1, 'published', false),
  (pg_temp.id('b2'), 'tt-tests', 'quests', '{"en": "Tests", "lv": "Testi"}', '{"en": "One.", "lv": "Viena."}', 'trophy', 'quests', 1, 'published', true);

-- ---------- reading ----------
set local role anon;
select pg_temp.act_as(null);
select is(pg_temp.seen(), 'quests:1 stops:1 badges:1 partners:1 routes:1', 'A visitor sees only what is for everyone');
select is((select string_agg(title ->> 'en', ',') from public.top_quests() where quest_id in (pg_temp.id('a1'), pg_temp.id('a2'))),
  'Quest 1', '...also in Top quests');
select is((select string_agg(title ->> 'en', ',') from public.top_routes() where route_id in (pg_temp.id('d1'), pg_temp.id('d2'))),
  'Route 1', '...and in Top routes');
set local role authenticated;
select pg_temp.act_as('8701');
select is(pg_temp.seen(), 'quests:1 stops:1 badges:1 partners:1 routes:1', 'A rider sees the same');
select is((select count(*)::int from public.top_quests() where quest_id = pg_temp.id('a2')), 0, '...no test quest in Top quests');
select is((select count(*)::int from public.top_routes() where route_id = pg_temp.id('d2')), 0, '...no test route in Top routes');
select is((select quests from public.top_bikers() where me), 1, '...and Top bikers doesn''t count one');
select is((select count(*)::int from public.my_badges() where id = pg_temp.id('b2')), 0, '...nor is the test badge among the awards');
select pg_temp.act_as('8702');
select is(pg_temp.seen(), 'quests:2 stops:2 badges:2 partners:2 routes:2', 'A tester sees everything');
select is((select count(*)::int from public.top_quests() where quest_id = pg_temp.id('a2')), 1, '...also in Top quests');
select is((select count(*)::int from public.top_routes() where route_id = pg_temp.id('d2')), 1, '...and Top routes');
select is((select quests from public.top_bikers() where me), 2, '...and Top bikers counts both');
select is((select count(*)::int from public.my_badges() where id = pg_temp.id('b2')), 1, '...and the test badge is among the awards');
select pg_temp.act_as('8703');
select is(pg_temp.seen(), 'quests:2 stops:2 badges:2 partners:2 routes:2', 'An admin sees everything too, without typing the code');

-- ---------- nobody opens it for themselves ----------
select pg_temp.act_as('8702');
update public.quests set testers_only = false where id = pg_temp.id('a2');
reset role;
select ok((select testers_only from public.quests where id = pg_temp.id('a2')), 'A tester can''t switch it');
select ok(
  not has_function_privilege('authenticated', 'private.sees_tests(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.sees_tests()', 'execute'),
  'Nobody asks whether another rider is a tester'
);

-- ---------- badges ----------
select ok(exists (select 1 from public.rider_badges where rider_id = pg_temp.rider('8702') and badge_id = pg_temp.id('b2')), 'A tester earns the test badge');
select ok(not exists (select 1 from public.rider_badges where rider_id = pg_temp.rider('8701') and badge_id = pg_temp.id('b2')), 'A rider doesn''t');
select ok(exists (select 1 from public.rider_badges where rider_id = pg_temp.rider('8701') and badge_id = pg_temp.id('b1')), '...but earns the one for everyone');

-- ---------- the points history ----------
insert into public.points_ledger (rider_id, amount, kind, source_id)
select r.rider_id, 100, 'quest', r.id from public.quest_runs r where r.quest_id = pg_temp.id('a2');
set local role authenticated;
select pg_temp.act_as('8701');
select is((select row(amount, quest_title)::text from public.my_points_history() where kind = 'quest'), '(100,)', 'The points stay, without the test quest''s name');
select pg_temp.act_as('8702');
select is((select quest_title ->> 'en' from public.my_points_history() where kind = 'quest'), 'Quest 2', 'A tester reads the name');

-- ---------- check-ins ----------
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000008705', 'ton@example.test', '{"full_name": "Nora"}');
update public.profiles set age_confirmed_at = now() where id = pg_temp.rider('8705');
insert into public.quest_runs (quest_id, rider_id) values (pg_temp.id('a2'), pg_temp.rider('8705'));
set local role authenticated;
select pg_temp.act_as('8705');
select is((select result from public.start_checkin(pg_temp.id('c2'), 56.950, 24.100, 10)), 'closed', 'A rider can''t check in on a test quest, also one they had started');
select is((select result from public.start_checkin(pg_temp.id('c1'), 56.950, 24.100, 10)), 'ok', '...but can on the open one');
select pg_temp.act_as('8704');
select is((select result from public.start_checkin(pg_temp.id('c2'), 56.950, 24.100, 10)), 'ok', 'A tester can');

-- ---------- challenges ----------
select pg_temp.act_as('8701');
select throws_ok($$ select public.create_challenge(pg_temp.id('a2'), array[pg_temp.rider('8702')], 7) $$, '22023', 'challenge.quest', 'A rider can''t challenge on a test quest');
select pg_temp.act_as('8702');
select throws_ok($$ select public.create_challenge(pg_temp.id('a2'), array[pg_temp.rider('8701')], 7) $$, '22023', 'challenge.friends', 'A tester can''t challenge a friend who can''t open it');
select lives_ok($$ select public.create_challenge(pg_temp.id('a2'), array[pg_temp.rider('8704')], 7) $$, '...but can challenge another tester');
select pg_temp.act_as('8704');
select is((select count(*)::int from public.my_challenges() where quest_id = pg_temp.id('a2')), 1, 'Who sees it');
reset role;
delete from private.testers where rider_id = pg_temp.rider('8704');
set local role authenticated;
select pg_temp.act_as('8704');
select is((select count(*)::int from public.my_challenges() where quest_id = pg_temp.id('a2')), 0, '...and no longer does once off the list');

-- ---------- opened to everyone ----------
reset role;
select pg_temp.act_as(null);
update public.badges set testers_only = false where id = pg_temp.id('b2');
select ok(exists (select 1 from public.rider_badges where rider_id = pg_temp.rider('8701') and badge_id = pg_temp.id('b2')), 'Opened to everyone, the badge reaches a rider who earned it meanwhile');
update public.quests set testers_only = false where id = pg_temp.id('a2');
set local role anon;
select is((select count(*)::int from public.quests where id = pg_temp.id('a2')), 1, '...and the quest is there for a visitor again');

-- ---------- quest themes and official challenges (*_testers_only_more.sql) ----------
reset role;
insert into public.official_challenges (id, slug, title, summary, goal, goal_value, points, starts_on, ends_on, status, testers_only)
select pg_temp.id('9' || n), 'tt-challenge-' || n, jsonb_build_object('en', 'Challenge ' || n, 'lv', 'Izaicinājums ' || n),
  '{"en": "One quest.", "lv": "Viena misija."}', 'quests', 1, 25,
  (now() at time zone 'Europe/Riga')::date - 1, (now() at time zone 'Europe/Riga')::date + 10, 'published', n = 2
from generate_series(1, 2) n;
update public.quest_themes set testers_only = true where id = pg_temp.id('e1');
-- R joined the second one before it was only for testers, and has since completed a quest.
insert into public.official_challenge_riders (challenge_id, rider_id) values (pg_temp.id('92'), pg_temp.rider('8701'));
select private.official_challenges_check(pg_temp.rider('8701'));
select ok((select completed_at is null from public.official_challenge_riders where challenge_id = pg_temp.id('92') and rider_id = pg_temp.rider('8701')),
  'Nobody but a tester finishes a challenge only for testers');

set local role anon;
select pg_temp.act_as(null);
select is((select count(*)::int from public.quest_themes where id = pg_temp.id('e1')), 0, 'A visitor doesn''t see the theme');
select is((select count(*)::int from public.quests where id = pg_temp.id('a1')), 1, '...but still sees the quest in it that is for everyone');
select is((select count(*)::int from public.official_challenges where id in (pg_temp.id('91'), pg_temp.id('92'))), 1, '...and only the challenge for everyone');
set local role authenticated;
select pg_temp.act_as('8701');
select is(
  (select row(q.id, t.name)::text from public.quests q left join public.quest_themes t on t.id = q.theme_id where q.id = pg_temp.id('a1')),
  '(' || pg_temp.id('a1') || ',)', 'A rider sees the quest without the theme''s name'
);
select is((select string_agg(title ->> 'en', ',') from public.my_official_challenges() where id in (pg_temp.id('91'), pg_temp.id('92'))),
  'Challenge 1', '...and in Challenges only the one for everyone');
select is(public.join_official_challenge(pg_temp.id('91')), 'joined', '...which they can join');
select pg_temp.act_as('8704');
select is(public.join_official_challenge(pg_temp.id('92')), 'none', '...but nobody else joins the other');
select pg_temp.act_as('8702');
select is((select count(*)::int from public.quest_themes where id = pg_temp.id('e1')), 1, 'A tester sees the theme');
select is((select count(*)::int from public.my_official_challenges() where id in (pg_temp.id('91'), pg_temp.id('92'))), 2, '...and both challenges');
select is(public.join_official_challenge(pg_temp.id('92')), 'joined', '...and joins the one for testers');
select ok((select completed_at is not null from public.my_official_challenges() where id = pg_temp.id('92')), '...and finishes it');
update public.quest_themes set testers_only = false where id = pg_temp.id('e1');
reset role;
select ok((select testers_only from public.quest_themes where id = pg_temp.id('e1')), '...but can''t open the theme to everyone');
select pg_temp.act_as(null);
update public.official_challenges set testers_only = false where id = pg_temp.id('92');
select ok((select completed_at is not null from public.official_challenge_riders where challenge_id = pg_temp.id('92') and rider_id = pg_temp.rider('8701')),
  'Opened to everyone, a rider who had joined and reached the goal finishes it');

select * from finish();
rollback;
