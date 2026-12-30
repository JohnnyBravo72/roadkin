-- Emergency contacts (M6 task 2, RK-089, D76; supabase/migrations/*_emergency_contacts.sql): only
-- the rider sees theirs, a contact can opt out without an account, and opting out erases the number
-- and holds. Runs in CI on every push (npm run test:db locally, which needs Docker). One
-- transaction, rolled back.
--
-- Riders (1fxx, which no other test file uses): I Ilze has contacts; K Kārlis tries to get at them.
begin;

create extension if not exists pgtap with schema extensions;

select plan(41);

-- ---------- structure ----------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.emergency_contacts'::regclass, 'private.contact_opt_outs'::regclass)),
  'Row Level Security is on'
);
select is(
  (select string_agg(r || ' ' || p, ', ' order by r, p)
   from unnest(array['anon', 'authenticated']) r
   cross join unnest(array['select', 'insert', 'update', 'delete']) p
   where has_table_privilege(r, 'public.emergency_contacts', p)),
  'authenticated select', 'Signed-in riders may only read the table; visitors nothing'
);
select ok(
  not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
    where has_table_privilege(r, 'private.contact_opt_outs', 'select')
  ),
  'Nobody reads who opted out'
);
select set_eq(
  $$ select p.proname::text from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and (p.proname like '%contact%' or p.proname = 'take_back_opt_out')
       and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ values ('contact_notice'), ('opt_out_as_contact'), ('take_back_opt_out') $$,
  'Without an account only the three functions behind the link work'
);

-- ---------- riders ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000001f01', 'ei@example.test', '{"full_name": "Ilze"}'),
  ('00000000-0000-4000-8000-000000001f02', 'ek@example.test', '{"full_name": "Kārlis"}');
-- They have said they are 16 or older (age_16.test.sql tests those who haven't).
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-000000001' || suffix,
                             'role', 'authenticated')::text end, true);
$$;

-- ---------- adding ----------
set local role authenticated;
select pg_temp.act_as('f01');
select is(
  (select result from public.add_emergency_contact('  Mamma ', '+37126000001', 'lv')), 'added',
  'I adds her mother'
);
select results_eq(
  $$ select name, phone, language, char_length(token), notice_opened_at, opted_out_at
     from public.emergency_contacts $$,
  $$ values ('Mamma'::text, '+37126000001'::text, 'lv'::text, 16, null::timestamptz, null::timestamptz) $$,
  'The contact is tidy, with a link of their own, and not told yet'
);
select is(
  (select result from public.add_emergency_contact('Mother', '+37126000001')), 'already',
  'The same number once only'
);
select throws_ok(
  $$ select * from public.add_emergency_contact('Mamma', '26000001') $$, '22023', 'contact.phone',
  'A number needs its country code'
);
select throws_ok(
  $$ select * from public.add_emergency_contact('112', '+112') $$, '22023', 'contact.phone',
  '112 is nobody''s contact'
);
select throws_ok(
  $$ select * from public.add_emergency_contact('   ', '+37126000002') $$, '22023', 'contact.name',
  'A contact needs a name'
);
select throws_ok(
  $$ select * from public.add_emergency_contact('Ojārs', '+37126000002', 'et') $$, '22023',
  'contact.language', '...and a language we write in'
);
select throws_ok(
  $$ insert into public.emergency_contacts (owner_id, name, phone, token)
     values ('00000000-0000-4000-8000-000000001f01', 'X', '+37126000009', 'ABCDEFGHJKMNPQRT') $$,
  '42501', null, 'Nobody writes to the table itself'
);
select is(
  (select string_agg(a.result, ',') from generate_series(2, 5) n
   cross join lateral public.add_emergency_contact('Draugs ' || n, '+3712600000' || n) a),
  'added,added,added,added', 'Five fit'
);
select is(
  (select result from public.add_emergency_contact('Sestais', '+37126000006')), 'full', '...not six'
);

select lives_ok(
  $$ select public.contact_notice_opened((select id from public.emergency_contacts where name = 'Mamma')) $$,
  'I opens the text to her mother'
);
select ok(
  (select notice_opened_at is not null from public.emergency_contacts where name = 'Mamma'),
  '...and the app can show that'
);

-- ---------- only hers ----------
reset role;
select set_config('t.token', (select token from public.emergency_contacts where name = 'Mamma'), true);
select set_config('t.id', (select id from public.emergency_contacts where name = 'Mamma')::text, true);
set local role authenticated;
select pg_temp.act_as('f02');
select is_empty('select 1 from public.emergency_contacts', 'K sees none of I''s contacts');
select ok(not public.remove_emergency_contact(current_setting('t.id')::uuid), 'K can''t remove one');
reset role;
select pg_temp.act_as(null);

-- ---------- the link, without an account ----------
set local role anon;
select throws_ok('select 1 from public.emergency_contacts', '42501', null, 'A visitor reads no contacts');
select results_eq(
  $$ select * from public.contact_notice(current_setting('t.token')) $$,
  $$ values ('Ilze'::text, false) $$, 'The link says who added the contact, and nothing else'
);
select results_eq(
  $$ select * from public.contact_notice(lower(current_setting('t.token'))) $$,
  $$ values ('Ilze'::text, false) $$, '...also typed in small letters'
);
select is_empty($$ select * from public.contact_notice('ABCDEFGHJKMNPQRT') $$, 'A made-up link says nothing');
select ok(not public.opt_out_as_contact('ABCDEFGHJKMNPQRT'), '...and does nothing');
select ok(public.opt_out_as_contact(current_setting('t.token')), 'The mother opts out');
select ok(public.opt_out_as_contact(current_setting('t.token')), 'Tapped twice, it stays so');
select results_eq(
  $$ select * from public.contact_notice(current_setting('t.token')) $$,
  $$ values ('Ilze'::text, true) $$, 'The link says so from now on'
);
reset role;

select results_eq(
  $$ select name, phone, opted_out_at is not null from public.emergency_contacts
     where id = current_setting('t.id')::uuid $$,
  $$ values ('Mamma'::text, null::text, true) $$, 'Her number is erased; I still sees who it was'
);
select ok(
  not exists (select 1 from private.contact_opt_outs o where o::text like '%26000001%'),
  'What is kept doesn''t hold the number'
);
select results_eq(
  $$ select n.rider_id, n.kind, n.actor_id from public.notifications n $$,
  $$ values ('00000000-0000-4000-8000-000000001f01'::uuid, 'contact_opted_out'::text, null::uuid) $$,
  'I is told, once'
);
insert into public.notification_prefs (rider_id, friends, ride_outs)
values ('00000000-0000-4000-8000-000000001f01', false, false);
select ok(
  private.wants_push('00000000-0000-4000-8000-000000001f01', 'contact_opted_out')
  and not private.wants_push('00000000-0000-4000-8000-000000001f01', 'ride_removed')
  and not private.wants_push('00000000-0000-4000-8000-000000001f01', 'friend_request'),
  '...with a push even when the other kinds are off'
);

-- ---------- it holds ----------
set local role authenticated;
select pg_temp.act_as('f01');
select is(
  (select result from public.add_emergency_contact('Mamma', '+37126000001')), 'opted_out',
  'I can''t add her again'
);
select ok(public.remove_emergency_contact(current_setting('t.id')::uuid), 'I removes the note');
select is(
  (select result from public.add_emergency_contact('Cits vārds', '+37126000001')), 'opted_out',
  '...and still can''t, under any name'
);
select is(
  (select result from public.add_emergency_contact('Sestais', '+37126000006')), 'added',
  'Someone who opted out leaves room for another'
);
select pg_temp.act_as('f02');
select is(
  (select result from public.add_emergency_contact('Ilzes mamma', '+37126000001')), 'added',
  'Another rider may ask her: she decides for each'
);
reset role;
select pg_temp.act_as(null);

-- ---------- taken back ----------
set local role anon;
select is_empty($$ select * from public.contact_notice(current_setting('t.token')) $$,
  'Once I removed the note, the link leads nowhere');
select ok(public.take_back_opt_out(current_setting('t.token')), '...but a mistake can still be taken back');
select ok(not public.take_back_opt_out(current_setting('t.token')), 'Once');
reset role;
set local role authenticated;
select pg_temp.act_as('f01');
select public.remove_emergency_contact((select id from public.emergency_contacts where name = 'Sestais'));
select is(
  (select result from public.add_emergency_contact('Mamma', '+37126000001')), 'added',
  'Then I may add her again'
);
reset role;
select pg_temp.act_as(null);

-- ---------- the account goes, and so do they ----------
delete from auth.users where id = '00000000-0000-4000-8000-000000001f01';
select is_empty(
  $$ select 1 from public.emergency_contacts
     where owner_id = '00000000-0000-4000-8000-000000001f01' $$,
  'Deleting the account deletes its contacts'
);
select is_empty(
  $$ select 1 from private.contact_opt_outs
     where owner_id = '00000000-0000-4000-8000-000000001f01' $$,
  '...and what was kept about opting out'
);

select * from finish();
rollback;
