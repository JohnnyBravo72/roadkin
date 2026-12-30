-- Changing a library route's line never touches a ride-out already posted from it (project owner,
-- 27 Dec 2026, D89): its meeting point is the leader's pin, kept with the ride and nowhere else.
-- Runs in CI on every push. One transaction, rolled back.
--
-- Riders (76xx, which no other test file uses): L posts the ride-out, A is an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                      'role', 'authenticated', 'aal', level,
                      'amr', json_build_array(json_build_object(
                        'method', case when level = 'aal2' then 'totp' else 'password' end,
                        'timestamp', floor(extract(epoch from now()))::bigint)))::text, true);
$$;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007601', 'll@example.test', '{"full_name": "Liene"}'),
  ('00000000-0000-4000-8000-000000007602', 'la@example.test', '{"full_name": "Anita"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000007602', 'admin');
insert into public.routes (id, title, line) values
  ('00000000-0000-4000-8000-0000000076a1', '{"en": "Coast road", "lv": "Piekraste"}',
   'SRID=4326;LINESTRING(24.105 56.949, 24.30 57.20)');
update public.routes set status = 'published' where id = '00000000-0000-4000-8000-0000000076a1';

-- L posts it as a ride-out, meeting where the route starts.
set local role authenticated;
select pg_temp.act_as('7601');
select set_config('t.ride', public.post_ride_out(
  (select r.title ->> 'en' from public.routes r), now() + interval '1 day', 'At the start', 56.949, 24.105)::text, true);
reset role;
create temp table before as
  select to_jsonb(r) as ride, to_jsonb(m) as meeting
  from public.ride_outs r join public.ride_meeting_points m on m.ride_out_id = r.id
  where r.id = current_setting('t.ride')::uuid;
select is((select count(*)::int from before), 1, 'A ride-out is posted from the route');
select is_empty(
  $$ select 1 from pg_constraint
     where confrelid = 'public.routes'::regclass
       and conrelid in ('public.ride_outs'::regclass, 'public.ride_meeting_points'::regclass) $$,
  'Nothing ties a ride-out to a route');

set local role authenticated;
select pg_temp.act_as('7602', 'aal2');
select lives_ok($$ update public.routes set line = 'SRID=4326;LINESTRING(21.01 56.51, 21.30 56.90)',
                     title = '{"en": "Liepāja road", "lv": "Liepājas ceļš"}'
                   where id = '00000000-0000-4000-8000-0000000076a1' $$,
  'An admin gives the published route another line, starting 200 km away');
select isnt((select start_town from public.routes where id = '00000000-0000-4000-8000-0000000076a1'), 'Rīga',
  '...so the route itself starts elsewhere');
reset role;
select is((select to_jsonb(m) from public.ride_meeting_points m where m.ride_out_id = current_setting('t.ride')::uuid),
  (select b.meeting from before b), 'The ride-out''s meeting point hasn''t moved');
select is((select to_jsonb(r) from public.ride_outs r where r.id = current_setting('t.ride')::uuid),
  (select b.ride from before b), '...and neither has anything else about it, "Plan changed" included');

select * from finish();
rollback;
