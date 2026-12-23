-- Report group by part, and a moderator's reset with its review (M7 task 9, part 2;
-- supabase/migrations/*_group_resets.sql). Runs in CI on every push (npm run test:db locally, which
-- needs Docker). One transaction, rolled back.
--
-- Riders (41xx, which no other test file uses): O owns a listed group with a photo; M is a
-- moderator; R reports the group, and so does X.
begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

-- Groups and chat for the tester list only, as when these checks were written (*_groups_for_everyone.sql).
update private.app_switches set is_on = false;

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
create function pg_temp.told(suffix text, entry_kind text) returns text[] language sql as $$
  select coalesce(array_agg(n.destination_name), '{}') from public.notifications n
  where n.rider_id = pg_temp.rider(suffix) and n.kind = entry_kind
$$;

select ok(
  not has_function_privilege('anon', 'public.reset_group_detail(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.ask_group_reset_review(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'private.notify_reset(uuid, text, text)', 'execute')
  and not has_table_privilege('authenticated', 'private.group_resets', 'select'),
  'Visitors reach none of it; riders can''t read the resets'
);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000004101', 'eo@example.test', '{"full_name": "Olita"}'),
  ('00000000-0000-4000-8000-000000004102', 'em@example.test', '{"full_name": "Mareks"}'),
  ('00000000-0000-4000-8000-000000004103', 'er@example.test', '{"full_name": "Renāte"}'),
  ('00000000-0000-4000-8000-000000004104', 'ex@example.test', '{"full_name": "Xenija"}');
update public.profiles
set age_confirmed_at = now(), avatar_path = id::text || '/avatar-1.webp', created_at = now() - interval '10 days'
where id::text like '00000000-0000-4000-8000-0000000041%';
insert into private.testers (rider_id)
select id from public.profiles where id::text like '00000000-0000-4000-8000-0000000041%';
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000004102', 'moderator');
-- O turned group pushes off: a reset's notice comes anyway.
insert into public.notification_prefs (rider_id, groups) values ('00000000-0000-4000-8000-000000004101', false);

set local role authenticated;
select pg_temp.act_as('4101');
select set_config('t.g', public.create_group('Melnie vilki', 'Naktīs pa šoseju', 'latgale', 'ask')::text, true);
select set_config('t.photo', pg_temp.rider('4101')::text || '/' || pg_temp.v('g')::text || '/1.webp', true);
insert into storage.objects (bucket_id, name) values ('group-photos', current_setting('t.photo'));
select is(public.set_group_photo(pg_temp.v('g'), current_setting('t.photo')), 'done', 'O gives the group a photo');

-- ---------- Report group by part ----------
select pg_temp.act_as('4103');
select throws_ok($$ select public.report_group(pg_temp.v('g'), 'spam', null, 'colour') $$,
  '22023', 'report.part', 'A part from the list');
select is(public.report_group(pg_temp.v('g'), 'harassment', 'Insulting name', 'name'), 'sent',
  'R reports the group''s name');
reset role;
select set_config('t.r1', (select id::text from public.reports where reporter_id = pg_temp.rider('4103')), true);
select results_eq(
  $$ select evidence ->> 'group_part', evidence ->> 'group_name', evidence ->> 'group_photo'
     from public.reports where id = pg_temp.v('r1') $$,
  $$ values ('name'::text, 'Melnie vilki'::text, current_setting('t.photo')) $$,
  'The evidence keeps the part, the name and the photo'
);

-- ---------- a reset ----------
set local role authenticated;
select pg_temp.act_as('4102', 'aal1');
select throws_ok($$ select public.reset_group_detail(pg_temp.v('r1'), 'name', 'Insults') $$,
  '42501', 'moderation.forbidden', 'A moderator needs the second factor');
select pg_temp.act_as('4102', 'aal2');
select throws_ok($$ select public.reset_group_detail(pg_temp.v('r1'), 'name', '  ') $$,
  '22023', 'moderation.reason', '...and a reason');
select is(public.reset_group_detail(pg_temp.v('r1'), 'name', 'Insults in the name'), 'done', 'M resets the name');
select is(public.reset_group_detail(pg_temp.v('r1'), 'description', 'Again'), 'not_open', '...once per report');
reset role;
select matches((select name from public.groups where id = pg_temp.v('g')), '^#[0-9A-F]{6}$',
  'The name is now neutral');
select is((select status from public.reports where id = pg_temp.v('r1')), 'actioned', 'The report is actioned');
select is(pg_temp.told('4103', 'report_actioned'), array[null::text], '...so R hears action was taken');
select is(pg_temp.told('4101', 'group_reset'), array['Melnie vilki'], 'O is told, by the name O knows');
select ok(private.wants_push(pg_temp.rider('4101'), 'group_reset'), '...always pushed, Groups switch or not');
select ok(exists (
  select 1 from public.admin_audit_log a
  where a.table_name = 'group_resets' and a.action = 'insert' and a.actor_id = pg_temp.rider('4102')
), 'The reset is in the audit log, as M''s');

-- ---------- the owner asks for a review ----------
set local role authenticated;
select pg_temp.act_as('4103');
select is_empty($$ select 1 from public.my_group_resets(pg_temp.v('g')) $$, 'Only the owner reads the resets');
select pg_temp.act_as('4101');
select results_eq($$ select part, reason from public.my_group_resets(pg_temp.v('g')) $$,
  $$ values ('name'::text, 'Insults in the name'::text) $$, 'O reads why');
select set_config('t.z1', (select id::text from public.my_group_resets(pg_temp.v('g'))), true);
select is(public.ask_group_reset_review(pg_temp.v('z1'), 'It is a band name'), 'sent', 'O asks for a review');
select is(public.ask_group_reset_review(pg_temp.v('z1')), 'already', '...once');
select pg_temp.act_as('4102', 'aal2');
select results_eq(
  $$ select before, review_note, mine from public.moderation_group_resets() where id = pg_temp.v('z1') $$,
  $$ values ('Melnie vilki'::text, 'It is a band name'::text, true) $$,
  'M sees the request, what the reset replaced and that the reset was M''s'
);
select is(public.answer_group_reset_review(pg_temp.v('z1'), true), 'restored', 'M puts the name back');
select is(public.answer_group_reset_review(pg_temp.v('z1'), false), 'not_asked', '...once');
reset role;
select is((select name from public.groups where id = pg_temp.v('g')), 'Melnie vilki', 'The name is back');
select is(pg_temp.told('4101', 'group_reset_restored'), array['Melnie vilki'], 'O is told');

-- ---------- a photo ----------
set local role authenticated;
select pg_temp.act_as('4104');
select is(public.report_group(pg_temp.v('g'), 'unsafe', null, 'photo'), 'sent', 'X reports the photo');
reset role;
select set_config('t.r2', (select id::text from public.reports
  where reporter_id = pg_temp.rider('4104')), true);
set local role authenticated;
select pg_temp.act_as('4102', 'aal2');
select is(public.reset_group_detail(pg_temp.v('r2'), 'photo', 'Not for a group'), 'done', 'M takes the photo down');
reset role;
select is((select photo_path from public.groups where id = pg_temp.v('g')), null, '...and the group shows its initials');

select * from finish();
rollback;
