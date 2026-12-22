-- Reporting a rider whose card the reporter can open (supabase/migrations/*_report_found_rider.sql;
-- the project owner's OK of 22 Dec 2026): the same rule as the rider's screen. Runs in CI on every
-- push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (49xx, which no other test file uses), all private: S reports; R can be found by @handle
-- or link; E by everyone; N by nobody; K by @handle, and has blocked S.
begin;

create extension if not exists pgtap with schema extensions;

select plan(8);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', 'aal1')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004901', 'fs@example.test', '{"full_name": "Sandra"}'),
  ('00000000-0000-4000-8000-000000004902', 'fr@example.test', '{"full_name": "Rita"}'),
  ('00000000-0000-4000-8000-000000004903', 'fe@example.test', '{"full_name": "Edgars"}'),
  ('00000000-0000-4000-8000-000000004904', 'fn@example.test', '{"full_name": "Nora"}'),
  ('00000000-0000-4000-8000-000000004905', 'fk@example.test', '{"full_name": "Kārlis"}');
update public.profiles set profile_visibility = 'private', findable_by = 'link'
where id::text like '00000000-0000-4000-8000-0000000049%';
update public.profiles set handle = 'rita.test' where id = pg_temp.rider('4902');
update public.profiles set findable_by = 'everyone' where id = pg_temp.rider('4903');
update public.profiles set handle = 'nora.test', findable_by = 'nobody' where id = pg_temp.rider('4904');
update public.profiles set handle = 'karlis.test' where id = pg_temp.rider('4905');
insert into public.rider_blocks (blocker_id, blocked_id) values (pg_temp.rider('4905'), pg_temp.rider('4901'));

select ok(
  has_function_privilege('authenticated', 'public.report_rider(uuid, text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.report_rider(uuid, text, text, text)', 'execute'),
  'Reporting is for signed-in riders'
);

set local role authenticated;
select pg_temp.act_as('4901');
select is(public.report_rider(pg_temp.rider('4902'), 'harassment'), 'not_found',
  'A private rider S has never come across: no card, no report');
select is(public.report_rider(pg_temp.rider('4902'), 'harassment', null, '@someone.else'), 'not_found',
  '...nor with the wrong @handle');
select is(public.report_rider(pg_temp.rider('4902'), 'harassment', 'Test', '@rita.test'), 'sent',
  'Found by @handle, the card opens, and so a report is taken');
select is(public.report_rider(pg_temp.rider('4903'), 'spam'), 'sent',
  'A rider findable by everyone has a card for anyone, and can be reported');
select is(public.report_rider(pg_temp.rider('4904'), 'spam', null, '@nora.test'), 'not_found',
  'A rider findable by nobody: no card, no report');
select is(public.report_rider(pg_temp.rider('4905'), 'spam', null, '@karlis.test'), 'not_found',
  'A rider who blocked the reporter: no card across the block');
select is(public.report_rider(pg_temp.rider('4901'), 'spam', null, '@whoever'), 'not_found',
  'Never about oneself');

select * from finish();
rollback;
