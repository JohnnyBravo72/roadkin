-- A partner's place as numbers (M9 task 1, part 2b): latitude and longitude, which PostgREST serves
-- as columns of partner_locations (select=…,lat,lng), for the admin area now and Pitstop later.
-- They see only the rows the caller may read (the table's own rules), and add nothing to them.
create function public.lat(place public.partner_locations)
returns double precision
language sql
stable
set search_path = ''
as $$
  select extensions.st_y(lat.place.location::extensions.geometry)
$$;

create function public.lng(place public.partner_locations)
returns double precision
language sql
stable
set search_path = ''
as $$
  select extensions.st_x(lng.place.location::extensions.geometry)
$$;

revoke all on function public.lat(public.partner_locations) from public;
revoke all on function public.lng(public.partner_locations) from public;
grant execute on function public.lat(public.partner_locations) to anon, authenticated;
grant execute on function public.lng(public.partner_locations) to anon, authenticated;
