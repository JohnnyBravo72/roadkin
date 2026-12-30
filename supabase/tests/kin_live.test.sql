-- Friends requests arrive live (M3.3a; supabase/migrations/*_kin_live.sql). Proves that a silent
-- decline and a block never reach the sender or the blocked rider: no table is in Realtime's
-- publication, only private.kin_signal sends, the triggers call it only for the riders they
-- should, and the sender's own view (their list, their profile card of the other rider, the
-- table's read rule) is the same before and after.
-- Runs in CI on every push (npm run test:db locally, which needs Docker). One transaction,
-- rolled back.
--
-- Riders (0bxx; findable by link, private profiles): A Aija @aija; B Biruta @biruta (declined);
-- C Centis @centis (withdraws); D Dainis @dainis (blocked with his request open); E Elza @elza
-- (accepted); F Fricis @fricis (A's friend, blocked); G Gunta @gunta (A's friend, removes A);
-- H Hugo @hugo (blocked, no request); I Ilze @ilze (opens A's invite).
begin;

create extension if not exists pgtap with schema extensions;

select plan(66);

-- ---------- structure ----------
select is_empty(
  $$ select tablename from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public'
       and tablename in ('kin_requests', 'kin_links', 'rider_blocks', 'kin_invites', 'profiles') $$,
  'No Friends table is in Realtime''s publication (its delete events would reach every subscriber)'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'realtime.messages'::regclass),
  'Row Level Security is on for realtime.messages'
);
select ok(
  (
    select count(*) = 1
      and bool_and(
        cmd = 'SELECT'
        and roles = array['authenticated']::name[]
        and qual ~ 'private\.hears_topic\('
        and qual ~ 'realtime\.topic\(\)'
        and qual ~ '''broadcast'''
      )
    from pg_policies
    where schemaname = 'realtime' and tablename = 'messages'
  ),
  'realtime.messages has one rule: signed-in riders hear broadcasts on a topic hears_topic allows; nobody may send'
);
select ok(
  (
    select bool_and(prosecdef and array_to_string(proconfig, ',') like '%search_path=""%')
    from pg_proc
    where oid in (
      'private.hears_topic(text)'::regprocedure,
      'private.kin_signal(uuid)'::regprocedure,
      'private.kin_requests_signal()'::regprocedure,
      'private.kin_links_signal()'::regprocedure,
      'private.rider_blocks_signal()'::regprocedure
    )
  ),
  'The live-update functions are SECURITY DEFINER with an empty search_path'
);
select ok(
  has_function_privilege('authenticated', 'private.hears_topic(text)', 'execute')
  and not has_function_privilege('anon', 'private.hears_topic(text)', 'execute')
  and not has_function_privilege('authenticated', 'private.kin_signal(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.kin_signal(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.rider_topic(uuid)', 'execute'),
  'Riders may run only the read rule''s check; nobody can signal another rider'
);
select is(
  private.rider_topic('00000000-0000-4000-8000-000000000b01'),
  'rider:00000000-0000-4000-8000-000000000b01',
  'A rider''s topic is rider:<id>'
);
select ok(
  pg_get_functiondef('private.kin_signal(uuid)'::regprocedure)
    ~ 'realtime\.send\(''\{\}''::jsonb, ''kin'', private\.rider_topic\(kin_signal\.rider\), true\)',
  'kin_signal sends a private broadcast with an empty payload on the rider''s own topic'
);
select has_trigger('public', 'kin_requests', 'kin_requests_signal', 'Requests tell riders');
select has_trigger('public', 'kin_links', 'kin_links_signal', 'Friends tell riders');
select has_trigger('public', 'rider_blocks', 'rider_blocks_signal', 'Blocks tell the blocker');

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000b01', 'a@example.test', '{"full_name": "Aija"}'),
  ('00000000-0000-4000-8000-000000000b02', 'b@example.test', '{"full_name": "Biruta"}'),
  ('00000000-0000-4000-8000-000000000b03', 'c@example.test', '{"full_name": "Centis"}'),
  ('00000000-0000-4000-8000-000000000b04', 'd@example.test', '{"full_name": "Dainis"}'),
  ('00000000-0000-4000-8000-000000000b05', 'e@example.test', '{"full_name": "Elza"}'),
  ('00000000-0000-4000-8000-000000000b06', 'f@example.test', '{"full_name": "Fricis"}'),
  ('00000000-0000-4000-8000-000000000b07', 'g@example.test', '{"full_name": "Gunta"}'),
  ('00000000-0000-4000-8000-000000000b08', 'h@example.test', '{"full_name": "Hugo"}'),
  ('00000000-0000-4000-8000-000000000b09', 'i@example.test', '{"full_name": "Ilze"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

update public.profiles p set handle = h.handle
from (values
  ('00000000-0000-4000-8000-000000000b01'::uuid, 'aija'),
  ('00000000-0000-4000-8000-000000000b02', 'biruta'),
  ('00000000-0000-4000-8000-000000000b03', 'centis'),
  ('00000000-0000-4000-8000-000000000b04', 'dainis'),
  ('00000000-0000-4000-8000-000000000b05', 'elza'),
  ('00000000-0000-4000-8000-000000000b06', 'fricis'),
  ('00000000-0000-4000-8000-000000000b07', 'gunta'),
  ('00000000-0000-4000-8000-000000000b08', 'hugo'),
  ('00000000-0000-4000-8000-000000000b09', 'ilze')
) as h (id, handle)
where p.id = h.id;

-- F and G are A's friends already.
insert into public.kin_links (requester_id, addressee_id, status, accepted_at) values
  ('00000000-0000-4000-8000-000000000b06', '00000000-0000-4000-8000-000000000b01', 'accepted', now()),
  ('00000000-0000-4000-8000-000000000b07', '00000000-0000-4000-8000-000000000b01', 'accepted', now());

-- ---------- who may hear what ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select ok(private.hears_topic('rider:00000000-0000-4000-8000-000000000b01'), 'A may hear her own topic');
select ok(not private.hears_topic('rider:00000000-0000-4000-8000-000000000b02'), '...not B''s');
select ok(not private.hears_topic('rider:'), '...not an empty one');
select ok(not private.hears_topic(null), '...and nothing without a topic');
select ok(
  not private.hears_topic('rider:00000000-0000-4000-8000-000000000b01 '),
  '...nor a look-alike'
);
set local request.jwt.claims to '';
select ok(
  not private.hears_topic('rider:00000000-0000-4000-8000-000000000b01'),
  'Without a signed-in rider no topic can be heard'
);
set local role anon;
select throws_ok(
  $$ select private.hears_topic('rider:00000000-0000-4000-8000-000000000b01') $$,
  '42501', null,
  'Signed-out visitors can''t even ask'
);
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b02", "role": "authenticated"}';
select throws_ok(
  $$ select private.kin_signal('00000000-0000-4000-8000-000000000b01') $$,
  '42501', null,
  'B can''t signal A herself'
);
reset role;

-- ---------- record who is told ----------
-- From here kin_signal writes down whom it would tell (rolled back with the test).
create temp table signals (rider uuid not null);
create or replace function private.kin_signal(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if kin_signal.rider is not null then
    insert into pg_temp.signals values (kin_signal.rider);
  end if;
end;
$$;

-- ---------- a request: both are told ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b02", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'requested', 'B asks A (by her full @handle)');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid), ('00000000-0000-4000-8000-000000000b02') $$,
  '...A and B are told (A: a new request; B: her other devices)');
delete from pg_temp.signals;

-- ---------- a silent decline ----------
-- B's view before: her list, her card of A, what the table shows her.
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b02", "role": "authenticated"}';
select set_config('k.b_list', (select coalesce(jsonb_agg(to_jsonb(r) order by r.rider_id), '[]')::text
                               from public.my_kin_requests() r), true);
select set_config('k.b_card', (select coalesce(jsonb_agg(to_jsonb(c)), '[]')::text
                               from public.rider_profile('00000000-0000-4000-8000-000000000b01') c), true);
select is(
  (select count(*)::int from public.kin_requests),
  0,
  'Before the answer, the requests table shows B nothing (senders have no read rule)'
);

set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is(public.answer_kin_request('00000000-0000-4000-8000-000000000b02', false), 'declined',
  'A declines B''s request');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid) $$,
  '...only A is told (her other devices)');
select is_empty(
  $$ select 1 from pg_temp.signals where rider = '00000000-0000-4000-8000-000000000b02' $$,
  '...B hears nothing'
);
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b02", "role": "authenticated"}';
select is(
  (select coalesce(jsonb_agg(to_jsonb(r) order by r.rider_id), '[]')::text from public.my_kin_requests() r),
  current_setting('k.b_list'),
  'B''s list is exactly as before: her request still looks open'
);
select ok(
  (select count(*) = 1 from public.my_kin_requests() r
   where r.direction = 'outgoing' and r.rider_id = '00000000-0000-4000-8000-000000000b01'),
  '...listed as sent to A'
);
select is(
  (select coalesce(jsonb_agg(to_jsonb(c)), '[]')::text
   from public.rider_profile('00000000-0000-4000-8000-000000000b01') c),
  current_setting('k.b_card'),
  'B''s card of A is exactly as before (relationship: requested)'
);
select is((select count(*)::int from public.kin_requests), 0,
  'The requests table still shows B nothing');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'already_requested', 'Asking again answers as for an open request');
reset role;
select is_empty('select 1 from pg_temp.signals', '...and tells nobody');

-- ---------- a withdrawal: only the sender ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b03", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'requested', 'C asks A');
reset role;
delete from pg_temp.signals;
set local role authenticated;
select is(public.withdraw_kin_request('00000000-0000-4000-8000-000000000b01'), true, 'C withdraws');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b03'::uuid) $$,
  '...only C is told');
delete from pg_temp.signals;

-- ---------- accepting: both ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b05", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'requested', 'E asks A');
reset role;
delete from pg_temp.signals;
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is(public.answer_kin_request('00000000-0000-4000-8000-000000000b05', true), 'kin', 'A accepts E');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid), ('00000000-0000-4000-8000-000000000b05') $$,
  '...both are told (new friends)');
delete from pg_temp.signals;

-- ---------- a block, with the blocked rider's request open ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b04", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'requested', 'D asks A');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b08', 'hugo')),
  'requested', 'A asks H');
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b04", "role": "authenticated"}';
select set_config('k.d_list', (select coalesce(jsonb_agg(to_jsonb(r) order by r.rider_id), '[]')::text
                               from public.my_kin_requests() r), true);
reset role;
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is(public.block_rider('00000000-0000-4000-8000-000000000b04'), true, 'A blocks D');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid) $$,
  '...only A is told');
select is_empty(
  $$ select 1 from pg_temp.signals where rider = '00000000-0000-4000-8000-000000000b04' $$,
  '...D hears nothing'
);
select results_eq(
  $$ select status from public.kin_requests
     where sender_id = '00000000-0000-4000-8000-000000000b04'
       and recipient_id = '00000000-0000-4000-8000-000000000b01' $$,
  $$ values ('declined'::text) $$,
  'D''s request is declined, not deleted'
);
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b04", "role": "authenticated"}';
select is(
  (select coalesce(jsonb_agg(to_jsonb(r) order by r.rider_id), '[]')::text from public.my_kin_requests() r),
  current_setting('k.d_list'),
  'D''s list is exactly as before: his request still looks open'
);
select is((select count(*)::int from public.kin_requests), 0,
  'The requests table shows D nothing, as before');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'already_requested', 'Asking A again answers as for an open request, not "unavailable"');
select is(public.withdraw_kin_request('00000000-0000-4000-8000-000000000b01'), true,
  'D can withdraw it, as any open request');
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'wait', '...and then has to wait, as after any withdrawal');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b04'::uuid) $$,
  'D''s own withdrawal tells only D; A hears nothing');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is_empty(
  $$ select 1 from public.my_kin_requests() where rider_id = '00000000-0000-4000-8000-000000000b04' $$,
  'A doesn''t see D''s request any more'
);
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b04', 'dainis')),
  'unavailable', 'A can''t ask D while D is blocked');
reset role;
select ok(
  not exists (
    select 1 from public.kin_links
    where '00000000-0000-4000-8000-000000000b04' in (requester_id, addressee_id)
  ),
  '...and that didn''t make them friends through D''s old request'
);

-- ---------- a block without a request ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is(public.block_rider('00000000-0000-4000-8000-000000000b08'), true,
  'A blocks H, to whom she had sent a request');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid) $$,
  '...only A is told; H hears nothing');
delete from pg_temp.signals;
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b08", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'unavailable', 'H, without a request of his own, gets the answer for any rider out of reach');
reset role;

-- ---------- friends: a block and a removal ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is(public.block_rider('00000000-0000-4000-8000-000000000b06'), true, 'A blocks F, her friend');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid) $$,
  '...only A is told; F hears nothing');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b07", "role": "authenticated"}';
select lives_ok($$ select public.remove_kin('00000000-0000-4000-8000-000000000b01') $$, 'G removes A');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b07'::uuid) $$,
  '...only G is told: a removal looks the same as a block');
delete from pg_temp.signals;

set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select is(public.unblock_rider('00000000-0000-4000-8000-000000000b06'), true, 'A unblocks F');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid) $$,
  '...only A is told');
delete from pg_temp.signals;

-- ---------- an invite, and a request sent again after 30 days ----------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b01", "role": "authenticated"}';
select set_config('k.invite', (select code from public.create_kin_invite()), true);
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b09", "role": "authenticated"}';
select is((select result from public.open_kin_invite(current_setting('k.invite'))), 'ok',
  'I opens A''s invite: a request from A, waiting for I');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid), ('00000000-0000-4000-8000-000000000b09') $$,
  '...both are told');

set local request.jwt.claims to '';
update public.kin_requests set created_at = now() - interval '31 days'
where sender_id = '00000000-0000-4000-8000-000000000b02';
delete from pg_temp.signals;
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000b02", "role": "authenticated"}';
select is((select result from public.send_kin_request('00000000-0000-4000-8000-000000000b01', 'aija')),
  'requested', 'B asks A again, 31 days after the declined request');
reset role;
select set_eq('select rider from pg_temp.signals',
  $$ values ('00000000-0000-4000-8000-000000000b01'::uuid), ('00000000-0000-4000-8000-000000000b02') $$,
  '...a new request: both are told');
delete from pg_temp.signals;

-- ---------- the nightly cleanup tells nobody ----------
set local request.jwt.claims to '';
insert into public.kin_requests (sender_id, recipient_id, created_at) values
  ('00000000-0000-4000-8000-000000000b05', '00000000-0000-4000-8000-000000000b09', now() - interval '31 days');
delete from pg_temp.signals;
select ok(private.delete_expired_kin_invites() >= 1, 'The nightly cleanup deletes an old request');
select is_empty('select 1 from pg_temp.signals', '...and tells nobody');

select * from finish();
rollback;
