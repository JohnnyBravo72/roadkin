-- Badges and limited editions (M11 task 1; supabase/migrations/*_badges.sql): who reads and writes
-- the catalogue, what a published badge keeps, what earns a badge (once, with its points), that a
-- limited edition counts only its days and is never awarded after them, and what the rider reads.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled
-- back.
--
-- Riders (69xx, which no other test file uses): R earns badges, F is R's friend and rides with
-- them, A is an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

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
  select ('00000000-0000-4000-8000-0000000069' || suffix)::uuid
$$;
create function pg_temp.today() returns date language sql stable as $$
  select (now() at time zone 'Europe/Riga')::date
$$;
-- The slugs of a rider's badges, in order.
create function pg_temp.earned(suffix text) returns text language sql stable as $$
  select coalesce(string_agg(b.slug, ',' order by b.slug), '')
  from public.rider_badges rb join public.badges b on b.id = rb.badge_id
  where rb.rider_id = pg_temp.rider(suffix)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006901', 'br@example.test', '{"full_name": "Rita"}'),
  ('00000000-0000-4000-8000-000000006902', 'bf@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000006903', 'ba@example.test', '{"full_name": "Aina"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into private.staff (user_id, role) values (pg_temp.rider('6903'), 'admin');

insert into public.quest_themes (id, slug, name, icon, status) values
  (pg_temp.id('e1'), 'badge-test', '{"en": "Castles", "lv": "Pilis"}', 'flag', 'published');
insert into public.quests (id, kind, theme_id, title, route, points) values
  (pg_temp.id('a1'), 'thematic', pg_temp.id('e1'), '{"en": "Turaida", "lv": "Turaida"}',
   'SRID=4326;LINESTRING(24.100 56.950, 24.110 56.950)', 100);
insert into public.quest_checkpoints (id, quest_id, position, name, photo_rule, location) values
  (pg_temp.id('c1'), pg_temp.id('a1'), 1, '{"en": "Tower", "lv": "Tornis"}', '{"en": "Bike", "lv": "Moto"}',
   extensions.st_setsrid(extensions.st_makepoint(24.100, 56.950), 4326)::extensions.geography);
update public.quests set status = 'published' where id = pg_temp.id('a1');

insert into public.badges (id, slug, category, name, how, icon, rule, threshold, theme_id, points, starts_on, ends_on, status) values
  (pg_temp.id('b1'), 'first-quest', 'quests', '{"en": "First quest", "lv": "Pirmais"}', '{"en": "Complete a quest.", "lv": "Pabeidz."}', 'trophy', 'quests', 1, null, 50, null, null, 'published'),
  (pg_temp.id('b2'), 'castles', 'themes', '{"en": "Castles", "lv": "Pilis"}', '{"en": "A castle quest.", "lv": "Pils."}', 'flag', 'theme', 1, pg_temp.id('e1'), 0, null, null, 'published'),
  (pg_temp.id('b3'), 'check-in', 'quests', '{"en": "Checked in", "lv": "Atzīmējies"}', '{"en": "Check in once.", "lv": "Atzīmējies."}', 'pin', 'checkins', 1, null, 0, null, null, 'published'),
  (pg_temp.id('b4'), 'garage', 'garage', '{"en": "Garage", "lv": "Garāža"}', '{"en": "Add a bike.", "lv": "Pievieno."}', 'moto', 'bikes', 1, null, 0, null, null, 'published'),
  (pg_temp.id('b5'), 'friend', 'community', '{"en": "Friend", "lv": "Draugs"}', '{"en": "A friend.", "lv": "Draugs."}', 'users', 'friends', 1, null, 0, null, null, 'published'),
  (pg_temp.id('b6'), 'thousand', 'distance', '{"en": "1 000 km", "lv": "1 000 km"}', '{"en": "Record 1 000 km.", "lv": "1 000 km."}', 'route', 'km', 1000, null, 100, null, null, 'published'),
  (pg_temp.id('b7'), 'this-week', 'season', '{"en": "This week", "lv": "Šonedēļ"}', '{"en": "A quest this week.", "lv": "Šonedēļ."}', 'sun', 'quests', 1, null, 25, pg_temp.today() - 3, pg_temp.today() + 4, 'published'),
  (pg_temp.id('b8'), 'last-month', 'season', '{"en": "Last month", "lv": "Pagājušais"}', '{"en": "A quest then.", "lv": "Toreiz."}', 'sun', 'quests', 1, null, 25, pg_temp.today() - 20, pg_temp.today() - 10, 'published'),
  (pg_temp.id('b9'), 'draft', 'garage', '{"en": "Draft", "lv": "Melnraksts"}', '{"en": "Not yet.", "lv": "Vēl ne."}', 'moto', 'bikes', 1, null, 0, null, null, 'draft');

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.badges'::regclass, 'public.rider_badges'::regclass))
  and not exists (
    select 1 from unnest(array['anon', 'authenticated']) r
    cross join unnest(array['insert', 'update', 'delete']) p
    where has_table_privilege(r, 'public.rider_badges', p)
  )
  and exists (select 1 from pg_trigger where tgname = 'badges_audit'),
  'Both tables have row rules; nobody writes earned badges but the database; the catalogue is in the audit log'
);
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule, starts_on, ends_on)
     values ('short', 'season', '{"en": "S", "lv": "S"}', '{"en": "S", "lv": "S"}', 'sun', 'quests',
             current_date, current_date + 6) $$,
  '23514', null, 'A limited edition is open for at least a week'
);
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule, points)
     values ('ten', 'quests', '{"en": "T", "lv": "T"}', '{"en": "T", "lv": "T"}', 'sun', 'quests', 10) $$,
  '23514', null, 'A badge pays nothing or 25 to 250 points'
);
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule, points)
     values ('bikes-paid', 'garage', '{"en": "B", "lv": "B"}', '{"en": "B", "lv": "B"}', 'moto', 'bikes', 50) $$,
  '23514', null, 'A badge for bikes, friends or ride-outs pays no points'
);
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule)
     values ('one', 'quests', '{"en": "O", "lv": "O"}', '{"en": "O", "lv": "O"}', 'sun', 'quest') $$,
  '23514', null, 'A badge for one quest names it'
);
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule)
     values ('fast', 'distance', '{"en": "F", "lv": "F"}', '{"en": "F", "lv": "F"}', 'sun', 'speed') $$,
  '23514', null, 'Nothing counts speed: there is no such rule'
);

-- ---------- who writes the catalogue ----------
set local role authenticated;
select pg_temp.act_as('6901');
select is_empty($$ select 1 from public.badges where status = 'draft' $$, 'A rider sees no draft');
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule)
     values ('mine', 'quests', '{"en": "M", "lv": "M"}', '{"en": "M", "lv": "M"}', 'sun', 'quests') $$,
  '42501', null, '...and writes no badge'
);
select pg_temp.act_as('6903', 'aal1');
select throws_ok(
  $$ insert into public.badges (slug, category, name, how, icon, rule)
     values ('aal1', 'quests', '{"en": "M", "lv": "M"}', '{"en": "M", "lv": "M"}', 'sun', 'quests') $$,
  '42501', null, 'Nor does an admin without the second factor'
);
select pg_temp.act_as('6903', 'aal2');
select lives_ok(
  $$ insert into public.badges (id, slug, category, name, how, icon, rule, threshold)
     values (pg_temp.id('ba'), 'two-bikes', 'garage', '{"en": "Two", "lv": "Divi"}', '{"en": "Two bikes.", "lv": "Divi."}', 'moto', 'bikes', 2) $$,
  'An admin with it adds a badge'
);
select lives_ok($$ update public.badges set threshold = 3 where id = pg_temp.id('ba') $$,
  '...changes a draft as they like');
update public.badges set status = 'published' where id = pg_temp.id('ba');
select throws_ok($$ update public.badges set threshold = 1 where id = pg_temp.id('ba') $$,
  '22023', 'badge.locked', 'Once published, what earns it stays');
select throws_ok($$ update public.badges set points = 50 where id = pg_temp.id('ba') $$,
  '22023', 'badge.locked', '...and what it pays');
select lives_ok(
  $$ update public.badges set name = '{"en": "Two of them", "lv": "Divi"}', status = 'retired' where id = pg_temp.id('ba') $$,
  '...while its words may change, and it may be retired'
);
select throws_ok($$ delete from public.badges where id = pg_temp.id('ba') $$,
  '22023', 'badge.locked', 'Only a draft is deleted');
select pg_temp.act_as(null);
reset role;
select ok(
  (select count(*) from public.admin_audit_log where table_name = 'badges' and row_id = pg_temp.id('ba')::text) >= 4,
  'Each change is in the audit log'
);

-- ---------- earning ----------
set local role authenticated;
select pg_temp.act_as('6901');
select results_eq(
  $$ select r.result from public.start_checkin(pg_temp.id('c1'), 56.950, 24.100, 10) r $$,
  $$ values ('ok'::text) $$, 'R checks in at the quest''s only checkpoint'
);
select pg_temp.act_as(null);
reset role;
insert into storage.objects (bucket_id, name)
select 'checkin-photos', c.rider_id::text || '/' || c.id::text || '.webp' from public.checkins c
where c.rider_id = pg_temp.rider('6901');
set local role authenticated;
select pg_temp.act_as('6901');
select is(public.finish_checkin((select id from public.checkins where rider_id = pg_temp.rider('6901'))), 'done',
  '...sends the photo, and the quest is complete');
select pg_temp.act_as(null);
reset role;
select is(pg_temp.earned('6901'), 'castles,check-in,first-quest,this-week',
  'R earns the first-quest, theme, check-in and this week''s badges; not last month''s, the km one or a draft');
select results_eq(
  $$ select kind, amount from public.points_ledger where rider_id = pg_temp.rider('6901') order by amount desc $$,
  $$ values ('quest'::text, 100), ('badge'::text, 50), ('badge'::text, 25) $$,
  'The quest pays, and the badges that pay do'
);
select is(private.award_badges(pg_temp.rider('6901')), 0, 'Nothing is earned twice');

-- The run was in last month's days: still nothing after them.
update public.quest_runs set completed_at = now() - interval '15 days' where rider_id = pg_temp.rider('6901');
select is(private.badge_count(pg_temp.rider('6901'), (select b from public.badges b where b.id = pg_temp.id('b8'))), 1,
  'Last month''s badge would count that quest');
select is(private.award_badges(pg_temp.rider('6901')), 0,
  '...but a limited edition is never awarded after its last day');
update public.quest_runs set completed_at = now() where rider_id = pg_temp.rider('6901');

insert into public.bikes (owner_id, manufacturer, model, type) values (pg_temp.rider('6901'), 'Honda', 'Africa Twin', 'adventure');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('6901'), pg_temp.rider('6902'), 'accepted', now());
select is(pg_temp.earned('6901'), 'castles,check-in,first-quest,friend,garage,this-week',
  'A bike and a friend earn theirs');
select is(pg_temp.earned('6902'), 'friend', '...for the friend too');

-- Ride-outs count once they set off.
insert into public.badges (id, slug, category, name, how, icon, rule, status) values
  (pg_temp.id('bb'), 'rode-along', 'community', '{"en": "Rode along", "lv": "Līdzi"}', '{"en": "Join a ride-out.", "lv": "Pievienojies."}', 'users', 'ride_outs_joined', 'published');
insert into public.ride_outs (id, leader_id, destination_name, departs_at, visibility, max_riders) values
  (pg_temp.id('f1'), pg_temp.rider('6901'), 'Sigulda', now() + interval '1 day', 'nearby', 5),
  (pg_temp.id('f2'), pg_temp.rider('6901'), 'Cēsis', now() - interval '30 minutes', 'nearby', 5);
insert into public.ride_members (ride_out_id, user_id, status) values
  (pg_temp.id('f1'), pg_temp.rider('6902'), 'joined')
on conflict (ride_out_id, user_id) do update set status = 'joined';
select private.badges_ride_outs_tick();
select is(pg_temp.earned('6902'), 'friend', 'Joining a ride-out that hasn''t set off earns nothing yet');
insert into public.ride_members (ride_out_id, user_id, status) values
  (pg_temp.id('f2'), pg_temp.rider('6902'), 'joined')
on conflict (ride_out_id, user_id) do update set status = 'joined';
select private.badges_ride_outs_tick();
select is(pg_temp.earned('6902'), 'friend,rode-along', '...and once it has, the hourly look awards it');

-- A badge published now goes to whoever has already earned it.
insert into public.badges (id, slug, category, name, how, icon, rule, status) values
  (pg_temp.id('bc'), 'late', 'quests', '{"en": "Late", "lv": "Vēlu"}', '{"en": "A quest.", "lv": "Uzdevums."}', 'trophy', 'quests', 'draft');
update public.badges set status = 'published' where id = pg_temp.id('bc');
select ok(pg_temp.earned('6901') like '%late%', 'Publishing a badge awards it to riders who have done it');

-- ---------- reading ----------
update public.badges set status = 'retired' where id = pg_temp.id('b3');
set local role authenticated;
select pg_temp.act_as('6901');
select results_eq(
  $$ select slug, progress, threshold, earned_at is not null from public.my_badges()
     where slug in ('check-in', 'thousand', 'last-month', 'two-bikes') order by slug $$,
  $$ values ('check-in'::text, 1, 1, true), ('last-month'::text, 0, 1, false), ('thousand'::text, 0, 1000, false) $$,
  'R reads each badge with how far they are: a retired one only once earned'
);
select is(public.mark_badges_seen(), 7, 'The New badge moment covers what R earned');
select is_empty($$ select 1 from public.my_badges() where earned_at is not null and seen_at is null $$,
  '...and then nothing is new');
select results_eq(
  $$ select badge_name ->> 'en', amount from public.my_points_history() where kind = 'badge' order by amount desc $$,
  $$ values ('First quest'::text, 50), ('This week'::text, 25) $$,
  'Points history names the badge'
);
select pg_temp.act_as('6902');
select is_empty($$ select 1 from public.my_badges() where slug = 'check-in' $$,
  'F, who never earned the retired badge, doesn''t see it');
select pg_temp.act_as(null);
reset role;

select * from finish();
rollback;
