-- Partner covers, photos and "Sponsored" (supabase/migrations/*_partner_photos.sql; D87, D88). Runs
-- in CI on every push. One transaction, rolled back.
--
-- Riders (78xx, which no other test file uses): R is a rider, A an admin.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

create function pg_temp.act_as(suffix text, level text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated', 'aal', level,
                             'amr', json_build_array(json_build_object(
                               'method', case when level = 'aal2' then 'totp' else 'password' end,
                               'timestamp', floor(extract(epoch from now()))::bigint)))::text end, true);
$$;
create function pg_temp.photos(n integer) returns text[] language sql immutable as $$
  select array_agg('partners/00000000-0000-4000-8000-0000000078a1/' || (1766000000000 + i)::text || '.webp' order by i)
  from generate_series(1, n) i
$$;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007801', 'hr@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000007802', 'ha@example.test', '{"full_name": "Anita"}');
insert into private.staff (user_id, role) values ('00000000-0000-4000-8000-000000007802', 'admin');
insert into public.partners (id, category, name, description, status) values
  ('00000000-0000-4000-8000-0000000078a1', 'stay', 'Viesu nams', '{"en": "Rooms", "lv": "Istabas"}', 'published');

select is((select row(sponsored, cover_path, cardinality(photo_paths))::text from public.partners
           where id = '00000000-0000-4000-8000-0000000078a1'), '(f,,0)',
  'A partner starts not sponsored, without a cover or photos');

set local role authenticated;
select pg_temp.act_as('7802', 'aal2');
select lives_ok($$ update public.partners set photo_paths = pg_temp.photos(6), cover_path = (pg_temp.photos(1))[1], sponsored = true
                   where id = '00000000-0000-4000-8000-0000000078a1' $$, 'An admin with the code adds a cover, six photos and Sponsored');
select throws_ok($$ update public.partners set photo_paths = pg_temp.photos(7) where id = '00000000-0000-4000-8000-0000000078a1' $$,
  '23514', null, 'Seven are refused');
select throws_ok($$ update public.partners set photo_paths = array['quests/x.webp'] where id = '00000000-0000-4000-8000-0000000078a1' $$,
  '23514', null, 'So is a file that isn''t a partner''s');
select throws_ok($$ update public.partners set photo_paths = array[null]::text[] where id = '00000000-0000-4000-8000-0000000078a1' $$,
  '23514', null, '...or none at all');
select throws_ok($$ update public.partners set cover_path = 'https://elsewhere.test/a.webp' where id = '00000000-0000-4000-8000-0000000078a1' $$,
  '23514', null, '...or a cover from elsewhere');

select pg_temp.act_as('7801');
update public.partners set sponsored = false;
set local role anon;
select pg_temp.act_as(null);
select ok((select sponsored from public.partners where id = '00000000-0000-4000-8000-0000000078a1'),
  'A rider can''t take the label off, and a visitor reads it');
select is((select cardinality(photo_paths) from public.partners where id = '00000000-0000-4000-8000-0000000078a1'), 6,
  '...and the photos');
reset role;
select ok(exists (select 1 from public.admin_audit_log where table_name = 'partners' and after ? 'sponsored'
                  and actor_id = '00000000-0000-4000-8000-000000007802'), 'Turning Sponsored on is in the audit log');

select * from finish();
rollback;
