-- Pick back for SOS (D82; supabase/migrations/*_sos_pick_back.sql): a rider picked for someone's
-- SOS picks them back with one tap, through add_sos_friend, only while they are friends and
-- neither has blocked the other. Runs in CI on every push (npm run test:db locally, which needs
-- Docker). One transaction, rolled back.
--
-- Riders (55xx, which no other test file uses): F is everyone's friend. R picks F and is picked
-- back; G and H pick F, then G blocks F and F blocks H.
begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix, 'role', 'authenticated')::text,
    true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
-- F's list: who picked F, and whether F picked them back.
create function pg_temp.list() returns setof text language sql as $$
  select r.display_name || ': ' || r.my_pick from public.my_sos_riders() r order by 1
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005501', 'pbr@example.test', '{"full_name": "Rūta"}'),
  ('00000000-0000-4000-8000-000000005502', 'pbf@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000005503', 'pbg@example.test', '{"full_name": "Gints"}'),
  ('00000000-0000-4000-8000-000000005504', 'pbh@example.test', '{"full_name": "Helēna"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  (pg_temp.rider('5501'), pg_temp.rider('5502'), 'accepted', now()),
  (pg_temp.rider('5503'), pg_temp.rider('5502'), 'accepted', now()),
  (pg_temp.rider('5504'), pg_temp.rider('5502'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('5501');
select is(public.add_sos_friend(pg_temp.rider('5502')), 'added', 'R picks F');
select pg_temp.act_as('5503');
select public.add_sos_friend(pg_temp.rider('5502'));
select pg_temp.act_as('5504');
select public.add_sos_friend(pg_temp.rider('5502'));

-- ---------- picking back ----------
select pg_temp.act_as('5502');
select results_eq('select * from pg_temp.list()',
  $$ values ('Gints: none'), ('Helēna: none'), ('Rūta: none') $$,
  'F sees who picked them, none picked back: nothing happens by itself');
select is(public.add_sos_friend(pg_temp.rider('5501')), 'added', 'One tap picks R back');
select results_eq($$ select l from pg_temp.list() l where starts_with(l, 'Rūta') $$,
  $$ values ('Rūta: picked') $$, '...and the list says R gets F''s SOS');
select is(public.add_sos_friend(pg_temp.rider('5501')), 'already', 'A second tap changes nothing');
reset role;
select is((select count(*)::int from public.notifications
           where rider_id = pg_temp.rider('5501') and kind = 'safety_friend_added'
             and actor_id = pg_temp.rider('5502')), 1,
  'R is told, as for any pick');

-- R says no to getting F's SOS: F's list says so.
set local role authenticated;
select pg_temp.act_as('5501');
select public.opt_out_of_sos(pg_temp.rider('5502'));
select pg_temp.act_as('5502');
select results_eq($$ select l from pg_temp.list() l where starts_with(l, 'Rūta') $$,
  $$ values ('Rūta: said_no') $$, 'R said no to F''s SOS: F''s list says so');

-- ---------- blocks, either way ----------
reset role;
insert into public.rider_blocks (blocker_id, blocked_id) values
  (pg_temp.rider('5503'), pg_temp.rider('5502')),
  (pg_temp.rider('5502'), pg_temp.rider('5504'));
set local role authenticated;
select pg_temp.act_as('5502');
select is(public.add_sos_friend(pg_temp.rider('5503')), 'not_found', 'Not back to a rider who blocked F');
select is(public.add_sos_friend(pg_temp.rider('5504')), 'not_found', '...nor to one F blocked');
select results_eq('select * from pg_temp.list()', $$ values ('Rūta: said_no') $$,
  '...and neither is on F''s list any more');

-- ---------- an ended friendship ----------
select pg_temp.act_as('5501');
select public.remove_kin(pg_temp.rider('5502'));
select pg_temp.act_as('5502');
select is(public.add_sos_friend(pg_temp.rider('5501')), 'not_found', 'Not back to a former friend');
select is_empty('select * from pg_temp.list()', 'A former friend is off the list');
select ok(not has_function_privilege('anon', 'public.my_sos_riders()', 'execute'), 'Visitors can''t ask');

select * from finish();
rollback;
