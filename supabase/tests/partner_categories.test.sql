-- Pitstop's categories (supabase/migrations/*_partner_categories.sql; D86): the eight that were
-- fixed, who reads and writes them, their order, and what can't be deleted. Runs in CI on every
-- push. One transaction, rolled back.
--
-- Riders (77xx, which no other test file uses): R is a rider, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007701', 'cr@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000007702', 'ca@example.test', '{"full_name": "Anita"}');
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000007702', 'admin');
insert into public.partners (category, name) values ('school', 'Moto skola');

-- ---------- the eight there were ----------
set local role anon;
select pg_temp.act_as(null);
select is((select string_agg(slug, ',' order by position) from public.partner_categories),
  'eat,stay,school,instructor,shop,rent,service,tow', 'A visitor reads the eight categories, in their order');
select is((select string_agg(slug || '=' || osm_kind, ',' order by position) from public.partner_categories where osm_kind is not null),
  'eat=eat,stay=stay,shop=shop,rent=rent,service=service', '...with their OpenStreetMap fallback');
select is((select count(*)::int from public.partner_categories where not (name ? 'en' and name ? 'lv' and name ? 'ru')), 0,
  '...each named in three languages');
select throws_ok($$ insert into public.partner_categories (slug, name, icon, position) values ('x', '{"en": "X", "lv": "X"}', 'cup', 9) $$,
  '42501', null, 'A visitor can''t add one');

-- ---------- who writes ----------
set local role authenticated;
select pg_temp.act_as('7701');
select throws_ok($$ insert into public.partner_categories (slug, name, icon, position) values ('x', '{"en": "X", "lv": "X"}', 'cup', 9) $$,
  '42501', null, 'Nor can a rider');
select throws_ok($$ select public.move_partner_category('eat', false) $$, '42501', 'admin.forbidden', '...nor move one');
select pg_temp.act_as('7702', 'aal1');
select throws_ok($$ insert into public.partner_categories (slug, name, icon, position) values ('x', '{"en": "X", "lv": "X"}', 'cup', 9) $$,
  '42501', null, 'Nor an admin without the code');
select pg_temp.act_as('7702', 'aal2');
select lives_ok($$ insert into public.partner_categories (slug, name, icon, position)
                   values ('tyres', '{"en": "Tyres", "lv": "Riepas"}', 'moto', 9) $$, 'An admin with the code adds one');
select throws_ok($$ insert into public.partner_categories (slug, name, icon, position) values ('x', '{"en": "X"}', 'cup', 10) $$,
  '23514', null, 'A category needs its name in English and Latvian');
select lives_ok($$ insert into public.partners (category, name) values ('tyres', 'Riepu serviss') $$, 'A partner joins the new category');
select throws_ok($$ insert into public.partners (category, name) values ('nowhere', 'Nekur') $$,
  '23503', null, '...but not one that isn''t there');
select throws_ok($$ insert into public.partners (category, name) values ('tow', 'Bez numura') $$,
  '23514', null, 'Bike evacuation still needs a phone number');

-- ---------- order ----------
select ok(public.move_partner_category('tyres', true), 'A category moves up');
select is((select string_agg(slug, ',' order by position) from public.partner_categories where position >= 7),
  'service,tyres,tow', '...past the one before it');
select ok(not public.move_partner_category('eat', true), 'The first can''t go further up');

-- ---------- hidden, not deleted ----------
select throws_ok($$ delete from public.partner_categories where slug = 'tyres' $$, '23503', null,
  'A category with partners can''t be deleted');
select throws_ok($$ delete from public.partner_categories where slug = 'school' $$, '23503', null,
  '...also when they are only drafts');
select lives_ok($$ update public.partner_categories set hidden = true where slug = 'tyres' $$, '...only hidden');
select throws_ok($$ delete from public.partner_categories where slug = 'tow' $$, '22023', 'category.kept',
  'Bike evacuation stays for the breakdown help, even without partners');
select throws_ok($$ update public.partner_categories set slug = 'food' where slug = 'eat' $$, '22023', 'category.slug',
  'A category keeps its address');
select lives_ok($$ delete from public.partner_categories where slug = 'instructor' $$, 'One without partners is deleted');
select pg_temp.act_as('7701');
select is((select string_agg(slug, ',' order by position) from public.partner_categories),
  'eat,stay,school,shop,rent,service,tow', 'Riders see neither the hidden one nor the deleted one');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('partner-media', 'categories/eat/1766000000000.webp') $$,
  '42501', null, 'A rider can''t add a category''s cover');
reset role;
select is((select count(*)::int from public.admin_audit_log
           where table_name = 'partner_categories' and actor_id = '00000000-0000-4000-8000-000000007702'
             and row_id = 'tyres' and action in ('insert', 'update')), 3,
  'Adding, moving and hiding are in the audit log');

select * from finish();
rollback;
