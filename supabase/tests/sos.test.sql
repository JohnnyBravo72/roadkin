-- SOS to the friends a rider picked (M6 task 6; supabase/migrations/*_sos_friends.sql): the project
-- owner's six rules of 22 Dec 2026, each checked here. Runs in CI on every push (npm run test:db
-- locally, which needs Docker). One transaction, rolled back, so now() is one moment throughout.
--
-- Riders (48xx, which no other test file uses): S sends; F1, F2, F3 and F4 are S's friends. S picks
-- F1, F2 and F4; F2 says no; F4 blocks S; F3 isn't picked. F1 turned the Friends and Ride-outs
-- switches off and is riding. X is a stranger; M is a moderator.
begin;

create extension if not exists pgtap with schema extensions;

select plan(39);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
      -- When the code was typed, as a real token says (D80: it counts for 12 hours).
      'amr', json_build_array(json_build_object(
        'method', case when level = 'aal2' then 'totp' else 'password' end,
        'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
create function pg_temp.v(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid
$$;
-- The notices a rider has of a kind, as their actors' suffixes.
create function pg_temp.told(suffix text, entry_kind text, sos text default null) returns text[] language sql as $$
  select coalesce(array_agg(right(n.actor_id::text, 4) order by n.created_at), '{}')
  from public.notifications n
  where n.rider_id = pg_temp.rider(suffix) and n.kind = entry_kind
    and (sos is null or n.sos_id = pg_temp.v(sos))
$$;
-- S sends an SOS (a breakdown in Rīga, or what is given) and keeps its id.
create function pg_temp.send(key text, what text default 'breakdown') returns void language plpgsql as $$
begin
  set local role authenticated;
  perform pg_temp.act_as('4801');
  perform set_config('t.' || key,
    public.request_help(what, false, 56.9496, 24.1052, 12, '9G86WXX2+22', false)::text, true);
  perform pg_temp.act_as(null);
  reset role;
end;
$$;
create function pg_temp.ok_again() returns void language plpgsql as $$
begin
  set local role authenticated;
  perform pg_temp.act_as('4801');
  perform public.end_sos();
  perform pg_temp.act_as(null);
  reset role;
end;
$$;

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.sos_friends'::regclass, 'public.sos_events'::regclass, 'public.sos_recipients'::regclass))
  and not exists (
    select 1
    from unnest(array['public.sos_friends', 'public.sos_events', 'public.sos_recipients']) t,
      unnest(array['insert', 'update', 'delete']) p
    where has_table_privilege('authenticated', t, p) or has_table_privilege('anon', t, p)
  )
  and not has_table_privilege('authenticated', 'public.sos_events', 'select')
  and not has_table_privilege('authenticated', 'public.sos_recipients', 'select'),
  'Nobody writes an SOS but the functions, and nobody reads one directly'
);
select ok(
  not exists (
    select 1 from unnest(array[
      'public.add_sos_friend(uuid)'::regprocedure,
      'public.opt_out_of_sos(uuid)'::regprocedure,
      'public.request_help(text, boolean, double precision, double precision, integer, text, boolean)'::regprocedure,
      'public.help_request(uuid)'::regprocedure,
      'public.answer_help_request(uuid, text, integer)'::regprocedure,
      'public.end_sos()'::regprocedure,
      'public.my_sos()'::regprocedure
    ]) f
    where has_function_privilege('anon', f, 'execute')
  )
  and not has_function_privilege('authenticated', 'public.push_reached(uuid, integer)', 'execute')
  and has_function_privilege('service_role', 'public.push_reached(uuid, integer)', 'execute'),
  'Visitors reach none of it; only the function notify reports the phones reached'
);
select results_eq(
  $$ select schedule, command from cron.job where jobname = 'sos-tick' $$,
  $$ values ('*/10 * * * *'::text, 'select private.sos_tick()'::text) $$,
  'A job every 10 minutes ends what is 24 hours old'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004801', 'ss@example.test', '{"full_name": "Sanita"}'),
  ('00000000-0000-4000-8000-000000004802', 's1@example.test', '{"full_name": "Fēlikss"}'),
  ('00000000-0000-4000-8000-000000004803', 's2@example.test', '{"full_name": "Frīda"}'),
  ('00000000-0000-4000-8000-000000004804', 's3@example.test', '{"full_name": "Filips"}'),
  ('00000000-0000-4000-8000-000000004805', 's4@example.test', '{"full_name": "Flora"}'),
  ('00000000-0000-4000-8000-000000004806', 'sx@example.test', '{"full_name": "Xavjers"}'),
  ('00000000-0000-4000-8000-000000004807', 'sm@example.test', '{"full_name": "Mareks"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
select pg_temp.rider('4801'), pg_temp.rider(s), 'accepted', now()
from unnest(array['4802', '4803', '4804', '4805']) s;
insert into private.staff (user_id, role) values (pg_temp.rider('4807'), 'moderator');
insert into public.bikes (owner_id, model, is_main) values (pg_temp.rider('4801'), 'Ténéré 700', true);
-- F1: a phone, the switches off, and riding.
insert into public.push_subscriptions (rider_id, endpoint, p256dh, auth)
values (pg_temp.rider('4802'), 'https://push.example.test/4802', repeat('a', 87), repeat('b', 22));
insert into public.notification_prefs (rider_id, friends, ride_outs, groups)
values (pg_temp.rider('4802'), false, false, false);
insert into public.riding_sessions (rider_id, source, started_at, ends_at)
values (pg_temp.rider('4802'), 'start_ride', now() - interval '1 hour', now() + interval '5 hours');

-- ---------- rule 2: picked friends, told, free to say no ----------
set local role authenticated;
select pg_temp.act_as('4801');
select is(public.add_sos_friend(pg_temp.rider('4806')), 'not_found', 'Only a friend can be picked');
select is(public.add_sos_friend(pg_temp.rider('4802')), 'added', 'S picks F1');
select is(public.add_sos_friend(pg_temp.rider('4802')), 'already', '...once');
select public.add_sos_friend(pg_temp.rider('4803'));
select public.add_sos_friend(pg_temp.rider('4805'));
select pg_temp.act_as('4803');
select is(public.opt_out_of_sos(pg_temp.rider('4801')), 'done', 'F2 says no');
select results_eq(
  $$ select right(rider_id::text, 4), opted_out from public.my_sos_riders() $$,
  $$ values ('4801'::text, true) $$,
  '...and sees whose SOS it was'
);
select pg_temp.act_as('4801');
select is(public.add_sos_friend(pg_temp.rider('4803')), 'opted_out', 'S can''t pick F2 again');
select is(public.remove_sos_friend(pg_temp.rider('4803')), false, '...nor take the no off the list');
select pg_temp.act_as(null);
reset role;
select is(pg_temp.told('4802', 'safety_friend_added'), array['4801'], 'A picked friend is told who picked them');
select is(pg_temp.told('4801', 'safety_friend_opted_out'), array['4803'], 'S is told that F2 said no');
select ok(private.wants_push(pg_temp.rider('4802'), 'safety_friend_added'),
  '...always pushed, whatever the switches say');

-- ---------- rule 3: never across a block ----------
set local role authenticated;
select pg_temp.act_as('4805');
select public.block_rider(pg_temp.rider('4801'));
select pg_temp.act_as('4801');
select is_empty($$ select 1 from public.sos_friends where friend_id = pg_temp.rider('4805') $$,
  'A block takes a pick off the list');
select pg_temp.act_as(null);
reset role;

-- ---------- rule 4: a suspended rider sends one ----------
insert into private.suspensions (rider_id, reason) values (pg_temp.rider('4801'), 'Test');
set local role authenticated;
select pg_temp.act_as('4801');
select throws_ok($$ select public.add_sos_friend(pg_temp.rider('4804')) $$,
  '42501', 'account.suspended', 'A suspended rider picks nobody new');
select pg_temp.act_as(null);
reset role;
select pg_temp.send('e1');
select isnt(pg_temp.v('e1'), null::uuid, '...but still sends an SOS');

-- ---------- rule 1: it gets through ----------
select set_eq(
  $$ select right(rider_id::text, 4) from public.sos_recipients where sos_id = pg_temp.v('e1') $$,
  $$ values ('4802') $$,
  'It goes to the picked friends who didn''t say no, never across a block, nobody unpicked'
);
select results_eq(
  $$ select held from public.notifications where rider_id = pg_temp.rider('4802') and kind = 'sos_help' $$,
  $$ values (false) $$,
  'It gets through riding mode'
);
select ok(private.wants_push(pg_temp.rider('4802'), 'sos_help')
  and private.wants_push(pg_temp.rider('4802'), 'sos_urgent'),
  '...and the Friends and Ride-outs switches'
);
select set_config('t.n1', (select id from public.notifications where rider_id = pg_temp.rider('4802') and kind = 'sos_help')::text, true);
set local role service_role;
select public.push_reached(pg_temp.v('n1'), 2);
reset role;
set local role authenticated;
select pg_temp.act_as('4801');
select results_eq(
  $$ select status, friends, phones from public.my_sos() $$,
  $$ values ('active'::text, 1, 2) $$,
  'The sender sees how many phones it really reached, as notify counted them'
);

-- ---------- rule 5: the place, only to them, only while active ----------
select pg_temp.act_as('4802');
select results_eq(
  $$ select display_name, bike_model, status, round(lat::numeric, 4), round(lng::numeric, 4), plus_code
     from public.help_request(pg_temp.v('e1')) $$,
  $$ values ('Sanita'::text, 'Ténéré 700'::text, 'active'::text, 56.9496, 24.1052, '9G86WXX2+22'::text) $$,
  'F1 reads who, their bike, and the exact place'
);
select pg_temp.act_as('4804');
select is_empty($$ select * from public.help_request(pg_temp.v('e1')) $$, 'A friend it wasn''t sent to reads nothing');
select pg_temp.act_as('4806');
select is_empty($$ select * from public.help_request(pg_temp.v('e1')) $$, '...nor a stranger');
select pg_temp.act_as('4807', 'aal2');
select is_empty($$ select * from public.help_request(pg_temp.v('e1')) $$, '...nor staff');

-- ---------- answers ----------
select pg_temp.act_as('4804');
select is(public.answer_help_request(pg_temp.v('e1'), 'coming', 15), 'not_found', 'Only a friend it reached answers');
select pg_temp.act_as('4802');
select is(public.answer_help_request(pg_temp.v('e1'), 'coming', 15), 'done', 'F1 is coming, in about 15 minutes');
select pg_temp.act_as('4801');
select results_eq(
  $$ select display_name, answer, eta_min::integer from public.sos_answers(pg_temp.v('e1')) $$,
  $$ values ('Fēlikss'::text, 'coming'::text, 15) $$,
  'The sender reads the answer'
);

-- ---------- rule 6, and rule 5 again: I'm OK ----------
select is(public.end_sos(), 'ended', 'I''m OK');
select pg_temp.act_as('4802');
select results_eq(
  $$ select status, lat, plus_code from public.help_request(pg_temp.v('e1')) $$,
  $$ values ('ok'::text, null::double precision, null::text) $$,
  'Afterwards F1 reads that it ended, without the place'
);
select is(public.answer_help_request(pg_temp.v('e1'), 'cant_help'), 'ended', '...and can''t answer any more');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select location is null and accuracy_m is null and plus_code is null from public.sos_events where id = pg_temp.v('e1') $$,
  $$ values (true) $$,
  'The place is deleted when it ends'
);
select is(pg_temp.told('4802', 'sos_ok', 'e1'), array['4801'], 'Everyone it reached is told S is OK');

-- ---------- D77: by itself after 24 hours ----------
select pg_temp.send('e2', 'accident');
update public.sos_events set created_at = now() - interval '25 hours' where id = pg_temp.v('e2');
select private.sos_tick();
select results_eq(
  $$ select status, location is null from public.sos_events where id = pg_temp.v('e2') $$,
  $$ values ('expired'::text, true) $$,
  'An SOS ends by itself after 24 hours, and its place goes'
);
select set_eq(
  $$ select kind from public.notifications where rider_id = pg_temp.rider('4802') and sos_id = pg_temp.v('e2') $$,
  $$ values ('sos_urgent'), ('sos_expired') $$,
  '...and everyone it reached is told it ended by itself, never "I''m OK"'
);

-- ---------- D76: never refused for a daily limit ----------
select pg_temp.ok_again();
select pg_temp.send('e3');
select pg_temp.ok_again();
select pg_temp.send('e4');
select pg_temp.ok_again();
select pg_temp.send('e5');
select pg_temp.ok_again();
select pg_temp.send('e6');
select pg_temp.ok_again();
select pg_temp.send('e7');
select pg_temp.ok_again();
select pg_temp.send('e8');
select ok(pg_temp.v('e8') is not null, 'The seventh in a day still goes');
select is(
  (select count(*)::integer from public.reports
   where target_rider_id = pg_temp.rider('4801') and context = 'help_request'),
  1,
  '...and the sixth flagged the account for a moderator, once'
);

-- ---------- rule 3 again: a block while it is active ----------
set local role authenticated;
select pg_temp.act_as('4801');
select public.block_rider(pg_temp.rider('4802'));
select pg_temp.act_as('4802');
select is_empty($$ select * from public.help_request(pg_temp.v('e8')) $$, 'A block mid-SOS: F1 reads it no more');
select pg_temp.act_as('4801');
select results_eq($$ select friends from public.my_sos() $$, $$ values (0) $$,
  '...and S no longer counts F1');
select pg_temp.act_as(null);
reset role;

-- ---------- 30 days ----------
update public.sos_events set ended_at = now() - interval '31 days' where id = pg_temp.v('e1');
select private.sos_tick();
select ok(not exists (select 1 from public.sos_events where id = pg_temp.v('e1')),
  'An SOS is forgotten 30 days after it ended');

select * from finish();
rollback;
