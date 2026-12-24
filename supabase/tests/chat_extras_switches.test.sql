-- The admin area's switches for location pins and photos in chat (M9b task 6, part 1, D83;
-- supabase/migrations/*_chat_extras_switches.sql): only an admin with the second factor reads or
-- changes them, each change is in the audit log, and off stops new pins at once. Runs in CI on
-- every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (63xx, which no other test file uses): A and B are friends; M is a moderator; D an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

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

select ok(
  not has_function_privilege('anon', 'public.chat_extras_switches()', 'execute')
  and not has_function_privilege('anon', 'public.set_chat_extras(text, boolean)', 'execute'),
  'Visitors neither read nor change the switches'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000006301', 'sa@example.test', '{"full_name": "Anna"}'),
  ('00000000-0000-4000-8000-000000006302', 'sb@example.test', '{"full_name": "Baiba"}'),
  ('00000000-0000-4000-8000-000000006303', 'sm@example.test', '{"full_name": "Mārtiņš"}'),
  ('00000000-0000-4000-8000-000000006304', 'sd@example.test', '{"full_name": "Dace"}');
update public.profiles set age_confirmed_at = now()
where id::text like '00000000-0000-4000-8000-0000000063%';
insert into private.staff (user_id, role) values
  (pg_temp.rider('6303'), 'moderator'), (pg_temp.rider('6304'), 'admin');
insert into public.kin_links (requester_id, addressee_id, status, accepted_at)
values (pg_temp.rider('6301'), pg_temp.rider('6302'), 'accepted', now());

set local role authenticated;
select pg_temp.act_as('6301');
select set_config('t.ab', public.open_direct_chat(pg_temp.rider('6302'))::text, true);

-- ---------- who ----------
select throws_ok($$ select * from public.chat_extras_switches() $$, '42501', 'admin.forbidden',
  'A rider doesn''t read the switches');
select throws_ok($$ select public.set_chat_extras('direct', false) $$, '42501', 'admin.forbidden',
  '...nor turns one off');
select pg_temp.act_as('6303', 'aal2');
select throws_ok($$ select public.set_chat_extras('direct', false) $$, '42501', 'admin.forbidden',
  '...nor does a moderator');
select pg_temp.act_as('6304', 'aal1');
select throws_ok($$ select public.set_chat_extras('direct', false) $$, '42501', 'admin.forbidden',
  '...nor an admin without the second factor');
select pg_temp.act_as('6304', 'aal2');
select results_eq($$ select direct, groups from public.chat_extras_switches() $$,
  $$ values (true, false) $$, 'An admin with it reads them: direct messages on, groups off');
select throws_ok($$ select public.set_chat_extras('everywhere', true) $$, '22023', 'admin.switch',
  'Only direct messages and groups have one');

-- ---------- off in one click ----------
select is(public.set_chat_extras('direct', false), false, 'The admin turns direct messages off');
select pg_temp.act_as('6301');
select is(public.chat_extras(current_setting('t.ab')::uuid), false, 'A rider''s chat no longer offers pins');
select throws_ok($$ select public.send_pin(current_setting('t.ab')::uuid, 56.95, 24.11, 20) $$,
  '42501', 'chat.pins_off', '...and none is sent');
select ok(public.send_message(current_setting('t.ab')::uuid, 'Vēl var rakstīt') > 0, 'Text still is');
select pg_temp.act_as(null);
reset role;
select results_eq(
  $$ select action, actor_id, row_id, after ->> 'is_on' from public.admin_audit_log
     where table_name = 'app_switches' $$,
  $$ values ('update'::text, pg_temp.rider('6304'), 'pins_photos_direct'::text, 'false'::text) $$,
  'Turning it off is in the audit log, with who did it'
);

-- ---------- on again ----------
set local role authenticated;
select pg_temp.act_as('6304', 'aal2');
select is(public.set_chat_extras('direct', true), true, 'On again');
select pg_temp.act_as('6301');
select is(public.chat_extras(current_setting('t.ab')::uuid), true, '...and the chat offers pins again');

select * from finish();
rollback;
