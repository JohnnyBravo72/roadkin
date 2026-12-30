-- Official and monthly challenges (M11 task 3; supabase/migrations/*_official_challenges.sql): who
-- writes the catalogue and what a published one keeps; joining on its days; earlier work counting;
-- finishing with its points and its badge; each rider seeing only their own. Runs in CI on every
-- push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (71xx, which no other test file uses): R rides, F is another rider, A is an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(26);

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
create function pg_temp.id(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000071' || suffix)::uuid
$$;
create function pg_temp.today() returns date language sql stable as $$
  select (now() at time zone 'Europe/Riga')::date
$$;
create function pg_temp.check_in(checkpoint uuid, lat float, lng float) returns text
language plpgsql as $$
declare
  answer record;
begin
  select * into answer from public.start_checkin(checkpoint, lat, lng, 10);
  if answer.result <> 'ok' then
    return answer.result;
  end if;
  insert into storage.objects (bucket_id, name)
  values ('checkin-photos', (select auth.uid())::text || '/' || answer.checkin::text || '.webp');
  return public.finish_checkin(answer.checkin);
end;
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007101', 'or@example.test', '{"full_name": "Rūta"}'),
  ('00000000-0000-4000-8000-000000007102', 'of@example.test', '{"full_name": "Fēlikss"}'),
  ('00000000-0000-4000-8000-000000007103', 'oa@example.test', '{"full_name": "Alise"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into private.staff (user_id, role) values (pg_temp.rider('7103'), 'admin');

insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'official-test', '{"en": "Castles", "lv": "Pilis"}', 'flag', 'published');
insert into public.quests (id, kind, theme_id, title, route, points) values
  (pg_temp.id('a1'), 'thematic', pg_temp.id('e1'), '{"en": "Turaida", "lv": "Turaida"}',
   'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 100),
  (pg_temp.id('a2'), 'thematic', pg_temp.id('e1'), '{"en": "Sigulda", "lv": "Sigulda"}',
   'SRID=4326;LINESTRING(24.105 56.950, 24.115 56.950)', 100);
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location) values
  (pg_temp.id('c1'), pg_temp.id('a1'), 1, '{"en": "Tower", "lv": "Tornis"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography),
  (pg_temp.id('c2'), pg_temp.id('a2'), 1, '{"en": "Gate", "lv": "Vārti"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.105, 56.950), 4326)::extensions.geography);
update public.quests set status = 'published' where id in (pg_temp.id('a1'), pg_temp.id('a2'));
insert into public.badges (id, slug, category, name, how, icon, rule, status) values
  (pg_temp.id('b1'), 'castle-month', 'season', '{"en": "Castle month", "lv": "Piļu mēnesis"}',
   '{"en": "Finish the castle challenge.", "lv": "Pabeidz piļu izaicinājumu."}', 'flag', 'challenge', 'published');
insert into public.official_challenges (id, slug, title, summary, goal, goal_value, theme_id, badge_id, points, starts_on, ends_on, status) values
  (pg_temp.id('d1'), 'castles', '{"en": "Two castles", "lv": "Divas pilis"}', '{"en": "Two castle quests.", "lv": "Divi piļu uzdevumi."}',
   'quests_in_theme', 2, pg_temp.id('e1'), pg_temp.id('b1'), 100, pg_temp.today() - 3, pg_temp.today() + 4, 'published'),
  (pg_temp.id('d2'), 'next-month', '{"en": "Next month", "lv": "Nākammēnes"}', '{"en": "Later.", "lv": "Vēlāk."}',
   'quests', 1, null, null, 0, pg_temp.today() + 10, pg_temp.today() + 17, 'published'),
  (pg_temp.id('d3'), 'draft', '{"en": "Draft", "lv": "Melnraksts"}', '{"en": "Not yet.", "lv": "Vēl ne."}',
   'quests', 1, null, null, 0, pg_temp.today() - 3, pg_temp.today() + 4, 'draft'),
  (pg_temp.id('d4'), 'one-checkpoint', '{"en": "One checkpoint", "lv": "Viens punkts"}', '{"en": "Check in once.", "lv": "Atzīmējies."}',
   'checkpoints', 1, null, null, 25, pg_temp.today() - 3, pg_temp.today() + 4, 'published');

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.official_challenges'::regclass, 'public.official_challenge_riders'::regclass))
  and not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['insert', 'update', 'delete']) p
    where has_table_privilege(r, 'public.official_challenge_riders', p)
  )
  and exists (select 1 from pg_trigger where tgname = 'official_challenges_audit'),
  'Joins are written only by the functions; the catalogue is in the audit log'
);
select throws_ok(
  $$ insert into public.official_challenges (slug, title, summary, goal, goal_value, starts_on, ends_on)
     values ('short', '{"en": "S", "lv": "S"}', '{"en": "S", "lv": "S"}', 'km', 100, current_date, current_date + 6) $$,
  '23514', null, 'A challenge runs at least a week'
);
select throws_ok(
  $$ insert into public.official_challenges (slug, title, summary, goal, goal_value, starts_on, ends_on)
     values ('theme', '{"en": "T", "lv": "T"}', '{"en": "T", "lv": "T"}', 'quests_in_theme', 2, current_date, current_date + 7) $$,
  '23514', null, 'Quests in a theme names the theme'
);
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule, points)
     values ('paid-challenge', 'season', '{"en": "P", "lv": "P"}', '{"en": "P", "lv": "P"}', 'flag', 'challenge', 50) $$,
  '23514', null, 'A challenge''s badge pays nothing of its own: the challenge pays'
);

-- ---------- who writes the catalogue ----------
set local role authenticated;
select pg_temp.act_as('7101');
select is_empty($$ select 1 from public.official_challenges where status = 'draft' $$, 'A rider sees no draft');
select throws_ok(
  $$ insert into public.official_challenges (slug, title, summary, goal, goal_value, starts_on, ends_on)
     values ('mine', '{"en": "M", "lv": "M"}', '{"en": "M", "lv": "M"}', 'quests', 1, current_date, current_date + 7) $$,
  '42501', null, '...and writes none'
);
select pg_temp.act_as('7103', 'aal2');
select lives_ok(
  $$ update public.official_challenges set title = '{"en": "Two castles!", "lv": "Divas pilis!"}' where id = pg_temp.id('d1') $$,
  'An admin with the code changes a published challenge''s words'
);
select throws_ok($$ update public.official_challenges set goal_value = 1 where id = pg_temp.id('d1') $$,
  '22023', 'challenge.locked', '...but never its goal');
select throws_ok($$ update public.official_challenges set ends_on = ends_on + 1 where id = pg_temp.id('d1') $$,
  '22023', 'challenge.locked', '...nor its days');
select throws_ok($$ delete from public.official_challenges where id = pg_temp.id('d1') $$,
  '22023', 'challenge.locked', 'Only a draft is deleted');
select lives_ok($$ delete from public.official_challenges where id = pg_temp.id('d3') $$, '...as this one');

-- ---------- joining, and earlier work ----------
select pg_temp.act_as('7101');
select is(pg_temp.check_in(pg_temp.id('c1'), 56.950, 24.100), 'done', 'R completes a castle quest before joining');
select results_eq(
  $$ select slug, joined, progress, goal_value from public.my_official_challenges() order by slug $$,
  $$ values ('castles'::text, false, 1, 2), ('next-month'::text, false, 0, 1), ('one-checkpoint'::text, false, 1, 1) $$,
  'R sees what is on and coming, with how far they already are'
);
select is(public.join_official_challenge(pg_temp.id('d2')), 'none', 'A challenge not started yet can''t be joined');
select is(public.join_official_challenge(pg_temp.id('d1')), 'joined', 'R joins the castle challenge');
select is(public.join_official_challenge(pg_temp.id('d1')), 'already', '...once');
select is(public.join_official_challenge(pg_temp.id('d4')), 'joined', 'R joins the checkpoint challenge...');
select isnt((select completed_at from public.my_official_challenges() where slug = 'one-checkpoint'), null,
  '...and, having checked in already, has finished it at once');

-- ---------- finishing ----------
select is(pg_temp.check_in(pg_temp.id('c2'), 56.950, 24.105), 'done', 'R completes a second castle quest');
select results_eq(
  $$ select joined, progress, completed_at is not null from public.my_official_challenges() where slug = 'castles' $$,
  $$ values (true, 2, true) $$,
  'R has finished the castle challenge'
);
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select kind, amount from public.points_ledger
     where rider_id = pg_temp.rider('7101') and kind = 'official_challenge' order by amount desc $$,
  $$ values ('official_challenge'::text, 100), ('official_challenge'::text, 25) $$,
  'Each finished challenge pays its points, once'
);
select ok(exists (
  select 1 from public.rider_badges where rider_id = pg_temp.rider('7101') and badge_id = pg_temp.id('b1')
), '...and the castle challenge''s badge is earned');
select is(private.badge_count(pg_temp.rider('7102'), (select b from public.badges b where b.id = pg_temp.id('b1'))), 0,
  'F, who didn''t finish it, has no such badge to count');

-- ---------- each rider their own ----------
set local role authenticated;
select pg_temp.act_as('7102');
select is_empty($$ select 1 from public.official_challenge_riders $$, 'F sees nobody''s joins');
select results_eq(
  $$ select joined, progress from public.my_official_challenges() where slug = 'castles' $$,
  $$ values (false, 0) $$,
  '...and only their own progress'
);
select pg_temp.act_as(null);
reset role;
select ok(not has_function_privilege('anon', 'public.my_official_challenges()', 'execute'),
  'Visitors read no progress');

select * from finish();
rollback;
