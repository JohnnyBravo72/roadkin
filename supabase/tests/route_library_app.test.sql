-- Route library: the app (supabase/migrations/*_route_library_app.sql; M12 task 4, part 1): the
-- outline on a card and Top › Routes. Runs in CI on every push (npm run test:db locally, which
-- needs Docker). One transaction, rolled back.
--
-- Riders (74xx, which no other test file uses): R, S and T save routes.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

create function pg_temp.act_as(suffix text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when suffix is null then ''
      else json_build_object('sub', '00000000-0000-4000-8000-00000000' || suffix,
                             'role', 'authenticated')::text end, true);
$$;
create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000007401', 'lr@example.test', '{"full_name": "Roberts"}'),
  ('00000000-0000-4000-8000-000000007402', 'ls@example.test', '{"full_name": "Sanita"}'),
  ('00000000-0000-4000-8000-000000007403', 'lt@example.test', '{"full_name": "Toms"}');

-- Coast: a long, wavy line of 400 points; Forest and Castles: short ones; a draft.
insert into public.routes (id, title, line) values
  ('00000000-0000-4000-8000-0000000074a1', '{"en": "Coast", "lv": "Piekraste"}',
    (select ('SRID=4326;LINESTRING(' || string_agg(
       (24.1 + i * 0.001)::text || ' ' || (57.0 + 0.0005 * sin(i))::text, ', ' order by i) || ')')::extensions.geography
     from generate_series(1, 400) i)),
  ('00000000-0000-4000-8000-0000000074a2', '{"en": "Forest", "lv": "Mežs"}',
    'SRID=4326;LINESTRING(25.0 57.0, 25.1 57.1)'),
  ('00000000-0000-4000-8000-0000000074a3', '{"en": "Castles", "lv": "Pilis"}',
    'SRID=4326;LINESTRING(26.0 57.0, 26.1 57.1)'),
  ('00000000-0000-4000-8000-0000000074a4', '{"en": "Draft", "lv": "Melnraksts"}',
    'SRID=4326;LINESTRING(26.0 56.5, 26.1 56.6)');
update public.routes set status = 'published' where id <> '00000000-0000-4000-8000-0000000074a4';
-- A route saved by three riders, one by two (one of them 40 days ago), one by one; the draft
-- was saved while it was published. Written as the database owner.
insert into public.saved_routes (rider_id, route_id, saved_at) values
  (pg_temp.rider('7401'), '00000000-0000-4000-8000-0000000074a1', now()),
  (pg_temp.rider('7402'), '00000000-0000-4000-8000-0000000074a1', now() - interval '2 days'),
  (pg_temp.rider('7403'), '00000000-0000-4000-8000-0000000074a1', now() - interval '29 days'),
  (pg_temp.rider('7401'), '00000000-0000-4000-8000-0000000074a2', now()),
  (pg_temp.rider('7402'), '00000000-0000-4000-8000-0000000074a2', now() - interval '40 days'),
  (pg_temp.rider('7401'), '00000000-0000-4000-8000-0000000074a3', now()),
  (pg_temp.rider('7401'), '00000000-0000-4000-8000-0000000074a4', now()),
  (pg_temp.rider('7402'), '00000000-0000-4000-8000-0000000074a4', now()),
  (pg_temp.rider('7403'), '00000000-0000-4000-8000-0000000074a4', now()),
  (pg_temp.rider('7403'), '00000000-0000-4000-8000-0000000074a3', now());

-- ---------- the outline ----------
set local role anon;
select pg_temp.act_as(null);
select cmp_ok((select jsonb_array_length(public.route_sketch(r)) from public.routes r
               where r.id = '00000000-0000-4000-8000-0000000074a1'), '<', 40,
  'A visitor reads a 400-point line''s outline in a few dozen points');
select is((select public.route_sketch(r) -> 0 from public.routes r
           where r.id = '00000000-0000-4000-8000-0000000074a1'),
  '[24.101, 57.00042]'::jsonb, '...that starts where the line does, to five decimals');
select is((select count(*)::int from public.routes r where public.route_sketch(r) is not null), 3,
  '...and only for the published routes');

-- ---------- Top routes ----------
select results_eq('select place, route_id, saves from public.top_routes()',
  $$ values (1, '00000000-0000-4000-8000-0000000074a1'::uuid, 3),
            (2, '00000000-0000-4000-8000-0000000074a3'::uuid, 2),
            (3, '00000000-0000-4000-8000-0000000074a2'::uuid, 1) $$,
  'A visitor reads Top routes: saves in the last 30 days, a draft never');
select is((select proargnames from pg_proc where oid = 'public.top_routes()'::regprocedure),
  array['place', 'route_id', 'title', 'saves'],
  '...a place, the route and a count: never who saved');
set local role authenticated;
select pg_temp.act_as('7403');
select is((select count(*)::int from public.top_routes()), 3, 'A rider reads the same list');
select is((select count(*)::int from public.saved_routes), 3,
  '...and still only their own saves');

-- Ties share a place.
reset role;
insert into public.saved_routes (rider_id, route_id, saved_at) values
  (pg_temp.rider('7402'), '00000000-0000-4000-8000-0000000074a3', now());
select results_eq('select place, route_id from public.top_routes()',
  $$ values (1, '00000000-0000-4000-8000-0000000074a3'::uuid),
            (1, '00000000-0000-4000-8000-0000000074a1'::uuid),
            (3, '00000000-0000-4000-8000-0000000074a2'::uuid) $$,
  'Routes saved as often share a place, by title within it');
select is((select prosecdef from pg_proc where oid = 'public.route_sketch(public.routes)'::regprocedure),
  false, 'The outline runs with the caller''s rights, so it sees only what they may read');

select * from finish();
rollback;
