-- Friend challenges (M11 task 2; supabase/migrations/*_friend_challenges.sql): who may challenge
-- whom, the invitation in the inbox, answering, what members see of each other (never a decline,
-- never across a block; only progress on the challenge's quest, never other quests, km or times),
-- the bonus for finishing in time (at most 3 in 7 days), the limits, a suspended rider, reporting
-- and closing. Runs in CI on every push (npm run test:db locally, which needs Docker). One
-- transaction, rolled back.
--
-- Riders (70xx, which no other test file uses): A challenges; B and C are A's friends; D isn't; E
-- is a friend who blocked A.
begin;

create extension if not exists pgtap with schema extensions;

select plan(43);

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
  select ('00000000-0000-4000-8000-0000000070' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
-- The signed-in rider checks in at a checkpoint and sends the photo.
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
-- The members the signed-in rider sees in a challenge: name:done[:done], alphabetical.
create function pg_temp.members(challenge uuid) returns text language sql as $$
  select coalesce(string_agg(
    (m ->> 'display_name') || ':' || (m ->> 'done') || case when (m ->> 'completed')::boolean then ':done' else '' end,
    ',' order by ord), '')
  from public.my_challenges() c, jsonb_array_elements(c.members) with ordinality as x (m, ord)
  where c.id = challenge
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007001', 'ca@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000007002', 'cb@example.test', '{"full_name": "Bruno"}'),
  ('00000000-0000-4000-8000-000000007003', 'cc@example.test', '{"full_name": "Cilda"}'),
  ('00000000-0000-4000-8000-000000007004', 'cd@example.test', '{"full_name": "Dace"}'),
  ('00000000-0000-4000-8000-000000007005', 'ce@example.test', '{"full_name": "Edgars"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('7001'), pg_temp.rider('7002'), 'accepted', now()),
  (pg_temp.rider('7001'), pg_temp.rider('7003'), 'accepted', now()),
  (pg_temp.rider('7005'), pg_temp.rider('7001'), 'accepted', now());
insert into public.rider_blocks (blocker_id, blocked_id) values (pg_temp.rider('7005'), pg_temp.rider('7001'));

insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'challenge-test', '{"en": "Coast", "lv": "Piekraste"}', 'wave', 'published');
insert into public.quests (id, kind, theme_id, title, route, points) values
  (pg_temp.id('a1'), 'thematic', pg_temp.id('e1'), '{"en": "Lighthouses", "lv": "Bākas"}',
   'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 100),
  (pg_temp.id('a2'), 'thematic', pg_temp.id('e1'), '{"en": "Harbours", "lv": "Ostas"}',
   'SRID=4326;LINESTRING(24.105 56.950, 24.115 56.950)', 100),
  (pg_temp.id('a3'), 'thematic', pg_temp.id('e1'), '{"en": "Bridges", "lv": "Tilti"}',
   'SRID=4326;LINESTRING(24.107 56.951, 24.117 56.951)', 100);
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location) values
  (pg_temp.id('c1'), pg_temp.id('a1'), 1, '{"en": "Tower", "lv": "Tornis"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography),
  (pg_temp.id('c2'), pg_temp.id('a2'), 1, '{"en": "Pier", "lv": "Mols"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.105, 56.950), 4326)::extensions.geography),
  (pg_temp.id('c3'), pg_temp.id('a3'), 1, '{"en": "Arch", "lv": "Arka"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.107, 56.951), 4326)::extensions.geography);
update public.quests set status = 'published'
where id in (pg_temp.id('a1'), pg_temp.id('a2'), pg_temp.id('a3'));

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.challenges'::regclass, 'public.challenge_members'::regclass))
  and not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['public.challenges', 'public.challenge_members']) t
    cross join unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, t, p)
  )
  and (select count(*) from pg_trigger
       where tgname in ('challenges_suspended', 'challenge_members_suspended')) = 2,
  'Riders reach challenges only through the functions, and a suspended rider is refused'
);
select ok(not has_function_privilege('anon', 'public.create_challenge(uuid, uuid[], integer)', 'execute'),
  'Visitors challenge nobody');

-- ---------- who may be challenged ----------
set local role authenticated;
select pg_temp.act_as('7001');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7004')], 7) $$,
  '22023', 'challenge.friends', 'Only friends are challenged');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7005')], 7) $$,
  '22023', 'challenge.friends', '...never across a block');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7001')], 7) $$,
  '22023', 'challenge.friends', '...never oneself');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), '{}', 7) $$,
  '22023', 'challenge.friends', '...and at least one');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7002')], 31) $$,
  '22023', 'challenge.days', 'The deadline is 1 to 30 days away');
select throws_ok($$ select public.create_challenge(pg_temp.id('e1'), array[pg_temp.rider('7002')], 7) $$,
  '22023', 'challenge.quest', 'A challenge is to a published quest');
select set_config('t.ch', public.create_challenge(pg_temp.id('a1'),
  array[pg_temp.rider('7002'), pg_temp.rider('7003'), pg_temp.rider('7002')], 7)::text, true);
select results_eq(
  $$ select my_status, mine, ends_at - starts_at from public.my_challenges() where id = pg_temp.v('ch') $$,
  $$ values ('accepted'::text, true, interval '7 days') $$,
  'A creates a challenge for B and C (B named twice counts once), 7 days, and is in it'
);

-- ---------- the invitation ----------
select pg_temp.act_as('7002');
select results_eq(
  $$ select kind, display_name, destination_name from public.my_notifications() where kind = 'challenge_invite' $$,
  $$ values ('challenge_invite'::text, 'Anna'::text, 'Lighthouses'::text) $$,
  'B is told who and which quest'
);
select results_eq(
  $$ select my_status, creator_name, mine, members from public.my_challenges() where id = pg_temp.v('ch') $$,
  $$ values ('invited'::text, 'Anna'::text, false, '[]'::jsonb) $$,
  '...and sees the challenge, but not its members before accepting'
);
select pg_temp.act_as(null);
reset role;
select ok(private.wants_push(pg_temp.rider('7002'), 'challenge_invite'), 'It is pushed');
insert into public.notification_prefs (rider_id, friends) values (pg_temp.rider('7002'), false);
select ok(not private.wants_push(pg_temp.rider('7002'), 'challenge_invite'),
  '...unless the rider turned Friends off');
set local role authenticated;

select pg_temp.act_as('7004');
select is(public.answer_challenge(pg_temp.v('ch'), true), 'none', 'D, not asked, can''t join');
select is_empty($$ select 1 from public.my_challenges() $$, '...nor sees it');

-- ---------- answering ----------
select pg_temp.act_as('7003');
select is(public.answer_challenge(pg_temp.v('ch'), false), 'declined', 'C declines');
select is_empty($$ select 1 from public.my_notifications() where kind = 'challenge_invite' $$,
  '...and the invitation leaves C''s inbox');
select is_empty($$ select 1 from public.my_challenges() $$, '...and the challenge C''s list');
select pg_temp.act_as('7001');
select is(pg_temp.members(pg_temp.v('ch')), 'Anna:0', 'A sees only the members who accepted: never a decline');
select pg_temp.act_as('7002');
select is(public.answer_challenge(pg_temp.v('ch'), true), 'accepted', 'B accepts');
select is(public.answer_challenge(pg_temp.v('ch'), true), 'none', '...once');
select is(pg_temp.members(pg_temp.v('ch')), 'Anna:0,Bruno:0', '...and sees the members, alphabetically');

-- ---------- finishing in time ----------
select is(pg_temp.check_in(pg_temp.id('c1'), 56.950, 24.100), 'done', 'B checks in at the quest''s checkpoint');
select pg_temp.act_as('7001');
select is(pg_temp.members(pg_temp.v('ch')), 'Anna:0,Bruno:1:done', 'A sees B done, in time');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select kind, amount from public.points_ledger where rider_id = pg_temp.rider('7002') order by kind desc $$,
  $$ values ('quest'::text, 100), ('challenge'::text, 50) $$,
  'B gets the quest''s points and the bonus'
);

-- Three bonuses in 7 days at most.
insert into public.points_ledger (rider_id, amount, kind, source_id) values
  (pg_temp.rider('7002'), 50, 'challenge', gen_random_uuid()),
  (pg_temp.rider('7002'), 50, 'challenge', gen_random_uuid());
set local role authenticated;
select pg_temp.act_as('7001');
select set_config('t.ch2', public.create_challenge(pg_temp.id('a2'), array[pg_temp.rider('7002')], 3)::text, true);
select pg_temp.act_as('7002');
select is(public.answer_challenge(pg_temp.v('ch2'), true), 'accepted', 'B accepts a second challenge');
select is(pg_temp.check_in(pg_temp.id('c2'), 56.950, 24.105), 'done', '...and completes its quest');
select pg_temp.act_as(null);
reset role;
select is(
  (select status from public.challenge_members where challenge_id = pg_temp.v('ch2') and rider_id = pg_temp.rider('7002')),
  'completed', 'B finished it in time'
);
select is_empty(
  $$ select 1 from public.points_ledger where kind = 'challenge' and source_id = pg_temp.v('ch2') $$,
  '...but with 3 bonuses in 7 days, no fourth'
);

-- ---------- what accepting shares, and what it never does ----------
-- B shows quest progress to nobody, completes Bridges (a quest in no challenge) and notes a
-- bike's km. Accepting shares B's progress on each challenge's quest with its members, and nothing
-- else: no other quest, no km, no times (owner's decision, 25 Dec 2026).
update public.profiles set quest_progress_visibility = 'nobody' where id = pg_temp.rider('7002');
insert into public.bikes (id, owner_id, manufacturer, model, type) values
  (pg_temp.id('b1'), pg_temp.rider('7002'), 'Honda', 'Africa Twin', 'adventure');
insert into public.odometer_readings (bike_id, km) values (pg_temp.id('b1'), 12345);
set local role authenticated;
select pg_temp.act_as('7002');
select is(pg_temp.check_in(pg_temp.id('c3'), 56.951, 24.107), 'done',
  'B completes Bridges, a quest in no challenge');
select pg_temp.act_as('7001');
select is(
  (select array_agg(distinct k order by k)
   from public.my_challenges() c, jsonb_array_elements(c.members) m, jsonb_object_keys(m) k),
  array['avatar_path', 'completed', 'display_name', 'done', 'me', 'rider_id'],
  'A member shows a name, a photo, the checkpoints done on the challenge''s quest and whether done: no km, no times'
);
select set_eq(
  $$ select c.quest_id, (m ->> 'done')::integer
     from public.my_challenges() c, jsonb_array_elements(c.members) m
     where m ->> 'rider_id' = pg_temp.rider('7002')::text $$,
  $$ values (pg_temp.id('a1'), 1), (pg_temp.id('a2'), 1) $$,
  'A sees B''s progress only on the two challenges'' quests, though B shows quest progress to nobody: never on Bridges'
);
select is_empty(
  $$ select 1 from public.quest_runs where rider_id = pg_temp.rider('7002')
     union all
     select 1 from public.checkins where rider_id = pg_temp.rider('7002') $$,
  '...and reads none of B''s quest runs or check-ins, nor their times'
);
select is_empty($$ select 1 from public.odometer_readings where bike_id = pg_temp.id('b1') $$,
  '...nor B''s km');
select pg_temp.act_as(null);
reset role;

-- ---------- reporting ----------
set local role authenticated;
select pg_temp.act_as('7003');
select is(public.report_challenge(pg_temp.v('ch'), 'spam'), 'sent', 'C, who was asked, reports the challenge');
select pg_temp.act_as('7001');
select is(public.report_challenge(pg_temp.v('ch'), 'spam'), 'not_found', '...A can''t report their own');

-- ---------- limits, suspension, blocks ----------
select pg_temp.act_as('7001');
select lives_ok($$
  select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7003')], 2)
  from generate_series(1, 3)
$$, 'A challenges three more times today');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7003')], 2) $$,
  '22023', 'challenge.daily_limit', '...and a sixth is too many');
select pg_temp.act_as(null);
reset role;
insert into private.suspensions (rider_id, reason) values (pg_temp.rider('7003'), 'Test');
set local role authenticated;
select pg_temp.act_as('7003');
select throws_ok($$ select public.create_challenge(pg_temp.id('a1'), array[pg_temp.rider('7001')], 2) $$,
  '42501', 'account.suspended', 'A suspended rider challenges nobody');
select throws_ok(
  $$ select public.answer_challenge((select id from public.my_challenges() where my_status = 'invited' limit 1), true) $$,
  '42501', 'account.suspended', '...nor joins one'
);
select pg_temp.act_as(null);
reset role;
insert into public.rider_blocks (blocker_id, blocked_id) values (pg_temp.rider('7002'), pg_temp.rider('7001'));
set local role authenticated;
select pg_temp.act_as('7001');
select is(pg_temp.members(pg_temp.v('ch')), 'Anna:0', 'Once B blocks A, A no longer sees B');
select pg_temp.act_as('7002');
select is_empty($$ select 1 from public.my_challenges() $$, '...and B no longer sees A''s challenges');

-- ---------- closing ----------
select pg_temp.act_as(null);
reset role;
update public.challenges set starts_at = now() - interval '10 days', ends_at = now() - interval '1 hour'
where created_by = pg_temp.rider('7001');
select private.challenges_close();
select is_empty($$ select 1 from public.challenges where status = 'open' $$,
  'After the deadline, every challenge closes at night');

select * from finish();
rollback;
