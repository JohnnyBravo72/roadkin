-- Partners (supabase/migrations/*_partners.sql; M9 task 1, RK-189): admins with the code write,
-- everyone reads what is published, every change is logged, and the checks keep the data tidy. Runs
-- in CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (54xx, which no other test file uses): R is a rider, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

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
-- A place in Riga.
create function pg_temp.riga() returns extensions.geography language sql immutable as $$
  select extensions.st_setsrid(extensions.st_makepoint(24.105, 56.949), 4326)::extensions.geography
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005401', 'pr@example.test', '{"full_name": "Reinis"}'),
  ('00000000-0000-4000-8000-000000005402', 'pa@example.test', '{"full_name": "Agnese"}');
insert into private.staff (user_id, role) values (pg_temp.rider('5402'), 'admin');

insert into public.partners (id, category, name, description, phone, status) values
  ('00000000-0000-4000-8000-0000000054a1', 'eat', 'Kafejnīca Ceļš',
    '{"en": "Soup and coffee for riders", "lv": "Zupa un kafija braucējiem"}', null, 'published'),
  ('00000000-0000-4000-8000-0000000054a2', 'service', 'Moto Serviss', '{}', null, 'draft'),
  ('00000000-0000-4000-8000-0000000054a3', 'tow', 'Evakuators', '{}', '+371 20000000', 'hidden');
insert into public.partner_locations (partner_id, address, location, opening_hours) values
  ('00000000-0000-4000-8000-0000000054a1', 'Brīvības iela 1, Rīga', pg_temp.riga(),
    '{"mon": [["09:00", "18:00"]], "sat": [["10:00", "14:00"]]}'),
  ('00000000-0000-4000-8000-0000000054a2', 'Ganību dambis 2, Rīga', pg_temp.riga(), null);

-- ---------- structure ----------
select ok((select bool_and(relrowsecurity) from pg_class
           where oid in ('public.partners'::regclass, 'public.partner_locations'::regclass)),
  'Both tables have row level security');
select is((select count(*)::int from pg_trigger
           where tgname in ('partners_audit', 'partner_locations_audit')), 2,
  'Both are in the audit log');
select ok((select public from storage.buckets where id = 'partner-media'),
  'Logos are in a public bucket');
select hasnt_column('public', 'partners', 'created_by', 'No staff id that riders could read');

-- ---------- reading ----------
set local role anon;
select pg_temp.act_as(null);
select is((select count(*)::int from public.partners), 1, 'A visitor reads only the published partner');
select is((select count(*)::int from public.partner_locations), 1, '...and only its place');
set local role authenticated;
select pg_temp.act_as('5401');
select is((select array_agg(name)::text from public.partners), '{"Kafejnīca Ceļš"}', 'So does a rider');
select pg_temp.act_as('5402', 'aal1');
select is((select count(*)::int from public.partners), 1, 'An admin without the code too');
select pg_temp.act_as('5402', 'aal2');
select is((select count(*)::int from public.partners), 3, 'With it, an admin reads drafts and hidden ones');

-- ---------- writing ----------
select pg_temp.act_as('5401');
select throws_ok($$ insert into public.partners (category, name) values ('shop', 'Mans veikals') $$,
  '42501', null, 'A rider can''t add a partner');
update public.partners set name = 'Cits';
select is((select count(*)::int from public.partners where name = 'Cits'), 0, '...nor change one');
select pg_temp.act_as('5402', 'aal1');
select throws_ok($$ insert into public.partners (category, name) values ('shop', 'Moto veikals') $$,
  '42501', null, 'Nor can an admin without the code');
select pg_temp.act_as('5402', 'aal2');
select lives_ok($$ insert into public.partners (id, category, name, website, languages)
                   values ('00000000-0000-4000-8000-0000000054a4', 'shop', 'Moto veikals',
                           'https://moto.example.test', '{lv,en}') $$,
  'An admin with the code adds one');
select lives_ok($$ update public.partners set status = 'published',
                     description = '{"en": "Gear", "lv": "Ekipējums"}'
                   where id = '00000000-0000-4000-8000-0000000054a4' $$,
  '...and publishes it');
reset role;
select results_eq(
  $$ select action, actor_id from public.admin_audit_log
     where table_name = 'partners' and row_id = '00000000-0000-4000-8000-0000000054a4' order by id $$,
  $$ values ('insert'::text, pg_temp.rider('5402')), ('update'::text, pg_temp.rider('5402')) $$,
  'Both are in the audit log, with who did them'
);

-- ---------- the checks ----------
select throws_ok($$ insert into public.partners (category, name) values ('tow', 'Bez numura') $$,
  '23514', null, 'Tow needs a phone number');
select throws_ok($$ insert into public.partners (category, name, description, status)
                   values ('eat', 'Tikai angliski', '{"en": "English only"}', 'published') $$,
  '23514', null, 'Published needs English and Latvian');
select throws_ok($$ insert into public.partners (category, name, description)
                   values ('eat', 'Vācu', '{"de": "Kaffee"}') $$,
  '23514', null, 'Only en, lv and ru texts');
select throws_ok($$ insert into public.partner_locations (partner_id, address, location, opening_hours)
                   values ('00000000-0000-4000-8000-0000000054a2', 'Iela 3', pg_temp.riga(),
                           '{"mon": [["18:00", "09:00"]]}') $$,
  '23514', null, 'Opening hours open before they close');
select throws_ok($$ insert into public.partner_locations (partner_id, address, location)
                   values ('00000000-0000-4000-8000-0000000054a2', 'Iela 4',
                           extensions.st_setsrid(extensions.st_makepoint(56.949, 24.105), 4326)::extensions.geography) $$,
  '23514', null, 'A place with latitude and longitude swapped is refused');

-- ---------- deleting ----------
delete from public.partners where id = '00000000-0000-4000-8000-0000000054a1';
select is((select count(*)::int from public.partner_locations
           where partner_id = '00000000-0000-4000-8000-0000000054a1'), 0,
  'A deleted partner takes its places with it');
select is((select count(*)::int from pg_policies
           where schemaname = 'storage' and tablename = 'objects' and policyname like '%partner media'), 2,
  'Only admins add and delete logos');

select * from finish();
rollback;
