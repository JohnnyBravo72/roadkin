-- A place's latitude and longitude (supabase/migrations/*_partner_place_points.sql): right, and
-- only for places the caller may read. Runs in CI on every push. One transaction, rolled back.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

insert into public.partners (id, category, name, description, status) values
  ('00000000-0000-4000-8000-0000000056a1', 'eat', 'Ceļmalas kafejnīca', '{"en": "Coffee", "lv": "Kafija"}', 'published'),
  ('00000000-0000-4000-8000-0000000056a2', 'eat', 'Melnraksts', '{}', 'draft');
insert into public.partner_locations (partner_id, address, location) values
  ('00000000-0000-4000-8000-0000000056a1', 'Brīvības iela 1, Rīga', 'SRID=4326;POINT(24.105 56.949)'),
  ('00000000-0000-4000-8000-0000000056a2', 'Ganību dambis 2, Rīga', 'SRID=4326;POINT(24.11 56.97)');

select results_eq(
  $$ select round(l.lat::numeric, 3), round(l.lng::numeric, 3) from public.partner_locations l
     where l.partner_id = '00000000-0000-4000-8000-0000000056a1' $$,
  $$ values (56.949::numeric, 24.105::numeric) $$,
  'A place written as text comes back as its latitude and longitude'
);

set local role anon;
select set_config('request.jwt.claims', '', true);
select results_eq(
  $$ select round(l.lat::numeric, 2) from public.partner_locations l $$,
  $$ values (56.95::numeric) $$,
  'A visitor gets the published place''s point, and no draft''s'
);
select ok(has_function_privilege('anon', 'public.lat(public.partner_locations)', 'execute'),
  'Visitors may read the numbers of what they may read');

select * from finish();
rollback;
