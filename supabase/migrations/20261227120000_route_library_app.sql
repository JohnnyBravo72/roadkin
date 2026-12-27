-- Route library: the app (M12 task 4, part 1; RK-044, RK-045, D57, D61): a light outline of each
-- route for the list's cards, and Pitstop › Top › Routes. Additive: two functions, nothing else
-- changes. docs/ARCHITECTURE.md §3, Route library.

-- ---------- the outline on a card ----------
-- The line simplified to about 200 m and five decimals, as [[lng, lat], …]: a few dozen points
-- that draw the route's shape on a card, where the full line (up to 2 000 points) would be heavy.
-- A computed column (select=…,route_sketch) that sees only the rows the caller may read.
create function public.route_sketch(route public.routes)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when route_sketch.route.line is null then null
    else extensions.st_asgeojson(
      extensions.st_simplify(route_sketch.route.line::extensions.geometry, 0.002), 5
    )::jsonb -> 'coordinates'
  end
$$;

-- ---------- Top routes ----------
-- The 10 published routes saved most in the last 30 days, with their place (ties share one) and
-- the count. Counts only: never who saved (D61). For everyone, a visitor too (D32).
create function public.top_routes()
returns table (place integer, route_id uuid, title jsonb, saves integer)
language sql
stable
security definer
set search_path = ''
as $$
  select (rank() over (order by count(*) desc))::integer, r.id, r.title, count(*)::integer
  from public.saved_routes s
  join public.routes r on r.id = s.route_id
  where s.saved_at > now() - interval '30 days'
    and r.status = 'published'
  group by r.id, r.title
  order by count(*) desc, r.title ->> 'en', r.id
  limit 10
$$;

comment on function public.top_routes() is
  'Pitstop › Top › Routes (D61): published routes by saves in 30 days, never who saved. For everyone.';

revoke all on function public.route_sketch(public.routes) from public;
grant execute on function public.route_sketch(public.routes) to anon, authenticated;
revoke all on function public.top_routes() from public;
grant execute on function public.top_routes() to anon, authenticated;
