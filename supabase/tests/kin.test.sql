-- Kin links (RK-155): invites, looking and opening, the shared limit on failed code tries,
-- Kin seeing each other's profiles, removing Kin, and the nightly cleanup. Since M3.4 an invite
-- is opened with open_kin_invite (it becomes a request from the inviter, decision T);
-- accept_kin_invite, which made Kin at once, is gone.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). Everything happens in
-- one transaction that is rolled back, so now() is the same throughout.
--
-- Riders (all profiles private, the default): A invites, B accepts, C is a stranger,
-- D and E guess codes. Codes are kept for later tests with set_config('kin.<name>', …).
begin;

create extension if not exists pgtap with schema extensions;

select plan(70);

-- ---------- structure ----------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.kin_links'::regclass),
  'Row Level Security is on for kin_links'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.kin_invites'::regclass),
  'Row Level Security is on for kin_invites'
);
select ok(
  (
    select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'public.create_kin_invite()'::regprocedure,
      'public.peek_kin_invite(text)'::regprocedure,
      'public.open_kin_invite(text)'::regprocedure,
      'public.remove_kin(uuid)'::regprocedure
    )
  ),
  'The Kin functions are SECURITY DEFINER with an empty search_path'
);
select is(
  (select prosecdef from pg_proc where oid = 'public.my_kin()'::regprocedure),
  false,
  'my_kin() runs with the rider''s own rights'
);
select ok(
  not has_table_privilege('authenticated', 'private.kin_code_failures', 'select')
  and not has_table_privilege('anon', 'private.kin_code_failures', 'select'),
  'Riders can''t read the failed tries'
);
select isnt_empty(
  $$ select 1 from cron.job where jobname = 'delete-expired-kin-invites' and active $$,
  'The nightly cleanup job is scheduled'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000001a1', 'a@example.test', '{"full_name": "Andris Ozols"}'),
  ('00000000-0000-4000-8000-0000000001b1', 'b@example.test', '{"full_name": "Elīna"}'),
  ('00000000-0000-4000-8000-0000000001c1', 'c@example.test', '{"full_name": "Kristaps"}'),
  ('00000000-0000-4000-8000-0000000001d1', 'd@example.test', '{"full_name": "Guesser D"}'),
  ('00000000-0000-4000-8000-0000000001e1', 'e@example.test', '{"full_name": "Guesser E"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- A's main bike (M4.1), shown to A's friends only.
insert into public.bikes (owner_id, model) values ('00000000-0000-4000-8000-0000000001a1', 'Africa Twin');
update public.profiles set bikes_visibility = 'kin' where id = '00000000-0000-4000-8000-0000000001a1';

-- A's photo, as the Storage API records it.
insert into storage.objects (bucket_id, name, owner_id) values (
  'avatars',
  '00000000-0000-4000-8000-0000000001a1/avatar-1764000000000.webp',
  '00000000-0000-4000-8000-0000000001a1'
);

-- ---------- not signed in ----------
set local role anon;

select throws_ok('select * from public.create_kin_invite()', '42501', null,
  'Visitors who are not signed in cannot make invites');
select throws_ok($$ select * from public.peek_kin_invite('K7QM4XPA') $$, '42501', null,
  '...cannot look at a code (looking needs sign-in)');
select throws_ok($$ select * from public.open_kin_invite('K7QM4XPA') $$, '42501', null,
  '...cannot open one');
select throws_ok($$ select public.remove_kin('00000000-0000-4000-8000-0000000001a1') $$,
  '42501', null, '...cannot remove Kin');
select throws_ok('select * from public.my_kin()', '42501', null, '...cannot list Kin');
select throws_ok('select 1 from public.kin_links', '42501', null, '...cannot read Kin links');

reset role;

-- ---------- A invites ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001a1", "role": "authenticated"}';

select ok(
  set_config('kin.a1', (select code from public.create_kin_invite()), true) is not null,
  'A makes an invite'
);
select ok(
  current_setting('kin.a1') ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$',
  'The code is 8 characters, none of them 0, 1, I, L or O'
);
select is(
  (select count(*)::int from public.kin_invites
   where expires_at between now() + interval '7 days' - interval '1 minute'
                        and now() + interval '7 days' + interval '1 minute'),
  1,
  'A sees their open invite, which expires in 7 days'
);
select throws_ok('select code_hash from public.kin_invites', '42501', null,
  'A rider cannot read a code''s hash, not even their own');

reset role;

select is(
  (select count(*)::int from public.kin_invites
   where code_hash = sha256(convert_to(current_setting('kin.a1'), 'UTF8'))),
  1,
  'Only the code''s SHA-256 is stored'
);

-- ---------- B looks, opens, then accepts ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001b1", "role": "authenticated"}';

select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000001a1' $$,
  'Before they are Kin, B cannot see A''s private profile'
);
select results_eq(
  $$ select result, rider_id, display_name, bike_model
     from public.peek_kin_invite(
       lower(substr(current_setting('kin.a1'), 1, 4) || '-' || substr(current_setting('kin.a1'), 5))
     ) $$,
  $$ values ('ok'::text, '00000000-0000-4000-8000-0000000001a1'::uuid, 'Andris Ozols'::text,
             null::text) $$,
  'Looking at the code (typed in lower case with a dash) shows who sent it: the name, not the bike, which A shows to friends only'
);
select is_empty('select 1 from public.kin_links', 'Looking makes no one Kin');
select results_eq(
  $$ select result, rider_id, display_name
     from public.open_kin_invite(' ' || current_setting('kin.a1') || ' ') $$,
  $$ values ('ok'::text, '00000000-0000-4000-8000-0000000001a1'::uuid, 'Andris Ozols'::text) $$,
  'B opens the code: it becomes a friend request from A'
);
select is(
  public.answer_kin_request('00000000-0000-4000-8000-0000000001a1', true),
  'kin',
  '...which B accepts'
);
select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000001a1' $$,
  'Now B sees A''s private profile'
);
select isnt_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000001a1/avatar-1764000000000.webp' $$,
  '...and A''s photo'
);
select results_eq(
  'select rider_id, display_name, bike_model from public.my_kin()',
  $$ values ('00000000-0000-4000-8000-0000000001a1'::uuid, 'Andris Ozols'::text, 'Africa Twin'::text) $$,
  'B''s Kin list shows A'
);

reset role;

select is(
  (select count(*)::int from public.kin_invites
   where code_hash = sha256(convert_to(current_setting('kin.a1'), 'UTF8'))),
  0,
  'Opening uses up the invite'
);
select results_eq(
  'select requester_id, addressee_id, status from public.kin_links',
  $$ values ('00000000-0000-4000-8000-0000000001a1'::uuid, '00000000-0000-4000-8000-0000000001b1'::uuid,
             'accepted'::text) $$,
  'One accepted link: A invited, B accepted'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001a1", "role": "authenticated"}';

select isnt_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000001b1' $$,
  'A sees B''s private profile too'
);

-- ---------- C, a stranger ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001c1", "role": "authenticated"}';

select is_empty(
  $$ select 1 from public.profiles
     where id in ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001b1') $$,
  'A stranger still sees neither private profile'
);
select is_empty(
  $$ select 1 from storage.objects
     where name = '00000000-0000-4000-8000-0000000001a1/avatar-1764000000000.webp' $$,
  '...nor A''s photo'
);
select is_empty('select 1 from public.kin_links', '...nor their Kin link');
select is(
  (select result from public.open_kin_invite(current_setting('kin.a1'))),
  'invalid',
  'A used code doesn''t work again'
);
select throws_ok(
  $$ insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
     values ('00000000-0000-4000-8000-0000000001c1', '00000000-0000-4000-8000-0000000001a1',
             'accepted', now()) $$,
  '42501', null,
  'Riders cannot write Kin links directly'
);
select throws_ok(
  $$ select private.check_kin_code('00000000-0000-4000-8000-0000000001c1', 'K7QM4XPA') $$,
  '42501', null,
  'Riders cannot call the private helpers'
);
select throws_ok('select private.delete_expired_kin_invites()', '42501', null,
  '...nor the cleanup');

-- ---------- own code, already Kin ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001a1", "role": "authenticated"}';

select ok(
  set_config('kin.a2', (select code from public.create_kin_invite()), true) is not null,
  'A makes a second invite'
);
select ok(
  (select result = 'own' and rider_id is null
   from public.peek_kin_invite(current_setting('kin.a2'))),
  'Looking at your own code says so'
);
select is(
  (select result from public.open_kin_invite(current_setting('kin.a2'))),
  'own',
  '...and so does opening it'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001b1", "role": "authenticated"}';

select results_eq(
  $$ select result, rider_id from public.open_kin_invite(current_setting('kin.a2')) $$,
  $$ values ('already_kin'::text, '00000000-0000-4000-8000-0000000001a1'::uuid) $$,
  'A code from someone who is already Kin says so'
);

reset role;

select is(
  (select count(*)::int from public.kin_invites
   where code_hash = sha256(convert_to(current_setting('kin.a2'), 'UTF8'))),
  1,
  '...and the invite stays usable'
);

-- ---------- expired and blocked ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001a1", "role": "authenticated"}';

select ok(
  set_config('kin.a3', (select code from public.create_kin_invite()), true) is not null,
  'A makes a third invite'
);

reset role;
update public.kin_invites set expires_at = now() - interval '1 second'
where code_hash = sha256(convert_to(current_setting('kin.a3'), 'UTF8'));
-- A blocks C (block_rider() in M2.4; here by the database owner).
insert into public.rider_blocks (blocker_id, blocked_id)
values ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001c1');

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001c1", "role": "authenticated"}';

select is(
  (select result from public.open_kin_invite(current_setting('kin.a3'))),
  'invalid',
  'An expired code doesn''t work'
);
select is(
  (select result from public.open_kin_invite(current_setting('kin.a2'))),
  'invalid',
  'A rider blocked by the inviter gets the same answer as for any code that doesn''t work'
);

reset role;

select ok(
  exists (
    select 1 from public.rider_blocks
    where blocker_id = '00000000-0000-4000-8000-0000000001a1'
      and blocked_id = '00000000-0000-4000-8000-0000000001c1'
  )
  and not exists (
    select 1 from public.kin_links
    where '00000000-0000-4000-8000-0000000001c1' in (requester_id, addressee_id)
  ),
  '...and the block stays a block (no Kin link)'
);
delete from public.rider_blocks where blocked_id = '00000000-0000-4000-8000-0000000001c1';

-- ---------- the shared limit: looking and opening count together ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001d1", "role": "authenticated"}';

select is(
  (select array_agg(r.result)
   from generate_series(2, 7) g, lateral public.peek_kin_invite('ZZZZZZZ' || g) r),
  array['invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'invalid'],
  'D looks at 6 codes that don''t exist'
);
select is(
  (select array_agg(r.result)
   from generate_series(2, 5) g, lateral public.open_kin_invite('YYYYYYY' || g) r),
  array['invalid', 'invalid', 'invalid', 'invalid'],
  '...and tries to open 4 more'
);
select ok(
  (select result = 'too_many_tries' and rider_id is null
   from public.peek_kin_invite(current_setting('kin.a2'))),
  'After 10 failed tries (6 looks + 4 opens), looking refuses even a valid code and shows no one'
);
select is(
  (select result from public.open_kin_invite(current_setting('kin.a2'))),
  'too_many_tries',
  '...and so does opening it'
);

reset role;

select is(
  (select count(*)::int from private.kin_code_failures
   where rider_id = '00000000-0000-4000-8000-0000000001d1'),
  10,
  'Refused tries at the limit are not recorded again'
);
select is_empty(
  $$ select 1 from public.kin_links
     where '00000000-0000-4000-8000-0000000001d1' in (requester_id, addressee_id) $$,
  'D became no one''s Kin'
);

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001e1", "role": "authenticated"}';

select is(
  (select count(*)::int
   from generate_series(2, 9) g, lateral public.peek_kin_invite('XXXXXXX' || g) r
   where r.result = 'invalid')
  + (select count(*)::int
     from generate_series(2, 3) g, lateral public.peek_kin_invite('WWWWWWW' || g) r
     where r.result = 'invalid'),
  10,
  'E looks at 10 codes that don''t exist'
);
select is(
  (select result from public.open_kin_invite(current_setting('kin.a2'))),
  'too_many_tries',
  'Failed looks alone use up the limit, so looking can''t be used to guess codes'
);
select is(
  (select result from public.peek_kin_invite(current_setting('kin.a2'))),
  'too_many_tries',
  '...and looking is refused too'
);

reset role;

select is(
  (select count(*)::int from private.kin_code_failures
   where rider_id in ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001b1')),
  0,
  'Own codes, codes that worked and codes of riders already Kin don''t count as failed tries'
);

-- An hour later D may try again.
update private.kin_code_failures set failed_at = now() - interval '61 minutes'
where rider_id = '00000000-0000-4000-8000-0000000001d1';

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001d1", "role": "authenticated"}';

select is(
  (select result from public.open_kin_invite(current_setting('kin.a2'))),
  'ok',
  'Failed tries older than an hour no longer count'
);
select is(
  public.answer_kin_request('00000000-0000-4000-8000-0000000001a1', true),
  'kin',
  '...and D accepts A''s request'
);

-- ---------- at most 5 open invites ----------
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001a1", "role": "authenticated"}';

select ok(
  set_config('kin.first', (select code from public.create_kin_invite()), true) is not null,
  'A makes another invite'
);
-- ...and 5 more, one call each. (In a single query, a function call that takes nothing from
-- the row may be run once and its answer reused for every row.)
do $$
begin
  for i in 1 .. 5 loop
    perform public.create_kin_invite();
  end loop;
end
$$;
select is(
  (select count(*)::int from public.kin_invites),
  5,
  'A rider keeps at most 5 open invites (the expired one went too)'
);

reset role;

select is(
  (select count(*)::int from public.kin_invites
   where code_hash = sha256(convert_to(current_setting('kin.first'), 'UTF8'))),
  0,
  'The oldest invite made room'
);

-- ---------- removing Kin ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001b1", "role": "authenticated"}';

select throws_ok('delete from public.kin_links', '42501', null,
  'Riders cannot delete Kin links directly');
select is(
  public.remove_kin('00000000-0000-4000-8000-0000000001a1'),
  true,
  'B removes A from their Kin'
);
select is_empty(
  $$ select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000001a1' $$,
  'B no longer sees A''s private profile'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001a1", "role": "authenticated"}';

select results_eq(
  'select rider_id from public.my_kin()',
  $$ values ('00000000-0000-4000-8000-0000000001d1'::uuid) $$,
  'The link is gone for A too (A''s Kin is now only D)'
);
select is(
  public.remove_kin('00000000-0000-4000-8000-0000000001b1'),
  false,
  'Removing someone who isn''t Kin changes nothing'
);

reset role;

-- ---------- deleted accounts ----------
delete from auth.users where id = '00000000-0000-4000-8000-0000000001e1';

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-0000000001e1", "role": "authenticated"}';

select throws_ok('select * from public.create_kin_invite()', '42501', null,
  'A deleted account''s last token cannot make invites');
select throws_ok($$ select * from public.open_kin_invite('K7QM4XPA') $$, '42501', null,
  '...or open one');

reset role;

delete from auth.users where id = '00000000-0000-4000-8000-0000000001a1';

select is(
  (select count(*)::int from public.kin_links
   where '00000000-0000-4000-8000-0000000001a1' in (requester_id, addressee_id))
  + (select count(*)::int from public.kin_invites
     where inviter_id = '00000000-0000-4000-8000-0000000001a1'),
  0,
  'Deleting an account deletes its Kin links and invites'
);
select is(
  (select count(*)::int from private.kin_code_failures
   where rider_id = '00000000-0000-4000-8000-0000000001e1'),
  0,
  '...and its failed tries'
);

-- ---------- nightly cleanup ----------
-- Nobody is signed in now: the job and the database owner act.
set local request.jwt.claims to '';
insert into public.kin_invites (inviter_id, code_hash, expires_at) values
  ('00000000-0000-4000-8000-0000000001d1', sha256('expired'), now() - interval '1 minute'),
  ('00000000-0000-4000-8000-0000000001d1', sha256('open'), now() + interval '1 day');
-- C's 2 failed tries become old; D's 10 are 61 minutes old.
update private.kin_code_failures set failed_at = now() - interval '2 days'
where rider_id = '00000000-0000-4000-8000-0000000001c1';

select is(
  private.delete_expired_kin_invites(),
  3,
  'The cleanup deletes the expired invite and the failed tries older than a day'
);
select ok(
  (select count(*) from public.kin_invites
   where inviter_id = '00000000-0000-4000-8000-0000000001d1') = 1
  and (select count(*) from private.kin_code_failures
       where rider_id = '00000000-0000-4000-8000-0000000001d1') = 10,
  '...and keeps open invites and recent tries'
);

select * from finish();
rollback;
