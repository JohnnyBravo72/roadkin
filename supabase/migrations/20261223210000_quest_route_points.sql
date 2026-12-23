-- A quest's route and checkpoints as numbers (M9 task 3, parts 3b and 3c): computed columns that
-- PostgREST serves (select=…,route_line on quests; …,lat,lng on quest_checkpoints), for the admin
-- editor now and the Quest tab later. They see only the rows the caller may read, and add nothing.

-- The route's points as [[lng, lat], …], or null without a route.
create function public.route_line(quest public.quests)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when route_line.quest.route is null then null
    else extensions.st_asgeojson(route_line.quest.route::extensions.geometry)::jsonb -> 'coordinates'
  end
$$;

create function public.lat(checkpoint public.quest_checkpoints)
returns double precision
language sql
stable
set search_path = ''
as $$
  select extensions.st_y(lat.checkpoint.location::extensions.geometry)
$$;

create function public.lng(checkpoint public.quest_checkpoints)
returns double precision
language sql
stable
set search_path = ''
as $$
  select extensions.st_x(lng.checkpoint.location::extensions.geometry)
$$;

revoke all on function public.route_line(public.quests) from public;
revoke all on function public.lat(public.quest_checkpoints) from public;
revoke all on function public.lng(public.quest_checkpoints) from public;
grant execute on function public.route_line(public.quests) to anon, authenticated;
grant execute on function public.lat(public.quest_checkpoints) to anon, authenticated;
grant execute on function public.lng(public.quest_checkpoints) to anon, authenticated;
