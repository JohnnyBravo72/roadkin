-- M5 task 12: the town a ride-out starts in or near (D73, RK-249). docs/ARCHITECTURE.md §5
-- Ride-outs, PROJECT_PLAN.md M5 task 12.
--
-- Whoever can see a ride now sees "Starts in Ogre" or "Starts near Talsi" before joining. The
-- meeting point's name and pin stay as they were: only the leader and joined riders read them
-- (ride_meeting_points and its read rule aren't touched here).
--
-- Privacy: the town is worked out from meeting_area, the 2 km cell that whoever can see the ride
-- can already read, never from the pin. So it tells them nothing they couldn't work out before.
--
-- The app has the same list of towns and shows the leader the town before posting; the leader can
-- pick another one nearby. The database has the last word: only a town from its list, within
-- reach of the ride, is stored, and whether the ride starts in it or near it is worked out here.
--
-- The app that is live while this is applied (0.5.10, 0.5.11) keeps working: nothing it sends or
-- reads is renamed, removed or moved. post_ride_out and move_meeting_point take one more argument
-- that may be left out, and the ride card and the link preview get two more fields at the end. A
-- ride posted or moved by the older app gets its town here. Three functions are dropped and made
-- again in this transaction, because Postgres can't add an argument or a result column in place.

-- ---------- the towns ----------
create table private.towns (
  country text not null check (country in ('LV', 'LT', 'EE')),
  name text primary key check (char_length(name) between 1 and 60 and name = btrim(name)),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- A ride whose area is at most this far from the town's middle starts in it.
  radius_km double precision not null check (radius_km > 0)
);

comment on table private.towns is
  'Towns and villages of 2,000 people or more in Latvia, Lithuania and Estonia, for "Starts in" and "Starts near" (D73). The same list as src/features/rideOut/towns.ts. Positions: GeoNames, CC BY 4.0.';

-- Only the functions below read it, with their owner's rights: no policy, no grants.
alter table private.towns enable row level security;
revoke all on table private.towns from public, anon, authenticated;

insert into private.towns (country, name, lat, lng, radius_km) values
  ('LV', 'Rīga', 56.946, 24.106, 10.5),
  ('LV', 'Daugavpils', 55.883, 26.533, 4.6),
  ('LV', 'Liepāja', 56.505, 21.011, 4.3),
  ('LV', 'Jelgava', 56.65, 23.713, 4),
  ('LV', 'Jūrmala', 56.968, 23.77, 8),
  ('LV', 'Ventspils', 57.395, 21.561, 3.4),
  ('LV', 'Rēzekne', 56.51, 27.34, 3.1),
  ('LV', 'Valmiera', 57.541, 25.428, 3),
  ('LV', 'Ogre', 56.816, 24.614, 3),
  ('LV', 'Jēkabpils', 56.499, 25.857, 2.9),
  ('LV', 'Salaspils', 56.86, 24.365, 2.8),
  ('LV', 'Mārupe', 56.905, 24.051, 2.8),
  ('LV', 'Tukums', 56.968, 23.156, 2.7),
  ('LV', 'Cēsis', 57.312, 25.275, 2.7),
  ('LV', 'Sigulda', 57.154, 24.86, 2.7),
  ('LV', 'Kuldīga', 56.974, 21.957, 2.4),
  ('LV', 'Olaine', 56.796, 23.937, 2.4),
  ('LV', 'Bauska', 56.407, 24.187, 2.4),
  ('LV', 'Saldus', 56.664, 22.488, 2.4),
  ('LV', 'Talsi', 57.246, 22.581, 2.3),
  ('LV', 'Dobele', 56.624, 23.275, 2.3),
  ('LV', 'Ādaži', 57.071, 24.337, 2.3),
  ('LV', 'Ikšķile', 56.834, 24.497, 2.2),
  ('LV', 'Ludza', 56.534, 27.722, 2.2),
  ('LV', 'Baloži', 56.876, 24.118, 2.2),
  ('LV', 'Krāslava', 55.895, 27.168, 2.2),
  ('LV', 'Gulbene', 57.178, 26.753, 2.2),
  ('LV', 'Līvāni', 56.354, 26.176, 2.2),
  ('LV', 'Aizkraukle', 56.605, 25.255, 2.2),
  ('LV', 'Madona', 56.853, 26.217, 2.2),
  ('LV', 'Limbaži', 57.513, 24.719, 2.2),
  ('LV', 'Alūksne', 57.422, 27.047, 2.1),
  ('LV', 'Lielvārde', 56.721, 24.807, 2.1),
  ('LV', 'Ulbroka', 56.936, 24.304, 2.1),
  ('LV', 'Preiļi', 56.294, 26.725, 2.1),
  ('LV', 'Balvi', 57.131, 27.266, 2.1),
  ('LV', 'Iecava', 56.598, 24.208, 2.1),
  ('LV', 'Saulkrasti', 57.262, 24.415, 2.1),
  ('LV', 'Carnikava', 57.129, 24.284, 2.1),
  ('LV', 'Smiltene', 57.424, 25.902, 2.1),
  ('LV', 'Ķekava', 56.827, 24.23, 2),
  ('LV', 'Valka', 57.775, 26.01, 2),
  ('LV', 'Ozolnieki', 56.69, 23.776, 2),
  ('LV', 'Aizpute', 56.721, 21.602, 1.9),
  ('LV', 'Baldone', 56.745, 24.401, 1.9),
  ('LV', 'Grobiņa', 56.535, 21.168, 1.9),
  ('LV', 'Jaunolaine', 56.803, 23.986, 1.9),
  ('LV', 'Piņķi', 56.942, 23.914, 1.9),
  ('LV', 'Jaunmārupe', 56.875, 23.939, 1.9),
  ('LV', 'Kandava', 57.041, 22.775, 1.9),
  ('LV', 'Vangaži', 57.094, 24.545, 1.9),
  ('LV', 'Brocēni', 56.679, 22.569, 1.8),
  ('LV', 'Pļaviņas', 56.618, 25.726, 1.8),
  ('LV', 'Viļāni', 56.553, 26.924, 1.8),
  ('LV', 'Valmiermuiža', 57.561, 25.428, 1.8),
  ('LV', 'Rūjiena', 57.898, 25.332, 1.8),
  ('LV', 'Katlakalns', 56.885, 24.187, 1.8),
  ('LV', 'Kadaga', 57.095, 24.366, 1.8),
  ('LV', 'Salacgrīva', 57.753, 24.359, 1.8),
  ('LV', 'Koknese', 56.652, 25.436, 1.8),
  ('LV', 'Skrīveri', 56.645, 25.121, 1.8),
  ('LV', 'Auce', 56.46, 22.902, 1.8),
  ('LV', 'Inčukalns', 57.099, 24.686, 1.7),
  ('LV', 'Liepa', 57.384, 25.426, 1.7),
  ('LV', 'Ķegums', 56.745, 24.724, 1.7),
  ('LT', 'Vilnius', 54.689, 25.28, 10.6),
  ('LT', 'Kaunas', 54.902, 23.909, 7.8),
  ('LT', 'Klaipėda', 55.707, 21.139, 6.2),
  ('LT', 'Šiauliai', 55.933, 23.317, 5.1),
  ('LT', 'Panevėžys', 55.732, 24.36, 4.8),
  ('LT', 'Alytus', 54.396, 24.039, 3.9),
  ('LT', 'Marijampolė', 54.558, 23.35, 3.5),
  ('LT', 'Mažeikiai', 56.317, 22.333, 3.4),
  ('LT', 'Jonava', 55.08, 24.275, 3.2),
  ('LT', 'Utena', 55.498, 25.605, 3.1),
  ('LT', 'Kėdainiai', 55.288, 23.973, 3),
  ('LT', 'Telšiai', 55.981, 22.247, 3),
  ('LT', 'Ukmergė', 55.25, 24.75, 3),
  ('LT', 'Tauragė', 55.252, 22.29, 3),
  ('LT', 'Palanga', 55.917, 21.069, 2.8),
  ('LT', 'Visaginas', 55.597, 26.44, 2.8),
  ('LT', 'Plungė', 55.911, 21.844, 2.8),
  ('LT', 'Kretinga', 55.889, 21.244, 2.8),
  ('LT', 'Gargždai', 55.71, 21.394, 2.7),
  ('LT', 'Šilutė', 55.349, 21.483, 2.7),
  ('LT', 'Radviliškis', 55.817, 23.533, 2.7),
  ('LT', 'Druskininkai', 54.016, 23.987, 2.6),
  ('LT', 'Elektrėnai', 54.785, 24.663, 2.5),
  ('LT', 'Rokiškis', 55.959, 25.595, 2.5),
  ('LT', 'Kuršėnai', 56.003, 22.937, 2.4),
  ('LT', 'Jurbarkas', 55.076, 22.764, 2.4),
  ('LT', 'Biržai', 56.2, 24.75, 2.4),
  ('LT', 'Vilkaviškis', 54.652, 23.032, 2.4),
  ('LT', 'Garliava', 54.821, 23.871, 2.4),
  ('LT', 'Raseiniai', 55.38, 23.124, 2.4),
  ('LT', 'Lentvaris', 54.644, 25.052, 2.4),
  ('LT', 'Prienai', 54.636, 23.946, 2.3),
  ('LT', 'Anykščiai', 55.526, 25.103, 2.3),
  ('LT', 'Kaišiadorys', 54.865, 24.468, 2.3),
  ('LT', 'Joniškis', 56.239, 23.615, 2.3),
  ('LT', 'Kelmė', 55.63, 22.935, 2.3),
  ('LT', 'Naujoji Akmenė', 56.317, 22.9, 2.3),
  ('LT', 'Varėna', 54.215, 24.575, 2.3),
  ('LT', 'Šalčininkai', 54.309, 25.387, 2.2),
  ('LT', 'Pasvalys', 56.063, 24.4, 2.2),
  ('LT', 'Kupiškis', 55.84, 24.98, 2.1),
  ('LT', 'Zarasai', 55.732, 26.251, 2.1),
  ('LT', 'Trakai', 54.638, 24.934, 2.1),
  ('LT', 'Širvintos', 55.044, 24.954, 2.1),
  ('LT', 'Molėtai', 55.225, 25.417, 2.1),
  ('LT', 'Kazlų Rūda', 54.749, 23.49, 2.1),
  ('LT', 'Šakiai', 54.953, 23.048, 2.1),
  ('LT', 'Skuodas', 56.271, 21.532, 2.1),
  ('LT', 'Domeikava', 54.968, 23.916, 2),
  ('LT', 'Ignalina', 55.341, 26.16, 2),
  ('LT', 'Pabradė', 54.981, 25.761, 2),
  ('LT', 'Šilalė', 55.49, 22.187, 2),
  ('LT', 'Švenčionėliai', 55.162, 26.002, 2),
  ('LT', 'Nemenčinė', 54.848, 25.47, 2),
  ('LT', 'Pakruojis', 55.979, 23.855, 2),
  ('LT', 'Švenčionys', 55.135, 26.159, 2),
  ('LT', 'Vievis', 54.773, 24.811, 2),
  ('LT', 'Raudondvaris', 54.944, 23.771, 2),
  ('LT', 'Skaidiškės', 54.614, 25.396, 2),
  ('LT', 'Kalvarija', 54.417, 23.223, 2),
  ('LT', 'Kybartai', 54.639, 22.763, 2),
  ('LT', 'Lazdijai', 54.233, 23.515, 1.9),
  ('LT', 'Rudamina', 54.593, 25.35, 1.9),
  ('LT', 'Rietavas', 55.727, 21.923, 1.9),
  ('LT', 'Birštonas', 54.608, 24.034, 1.9),
  ('LT', 'Žiežmariai', 54.807, 24.441, 1.9),
  ('LT', 'Eišiškės', 54.174, 24.999, 1.8),
  ('LT', 'Akademija', 54.896, 23.824, 1.8),
  ('LT', 'Šventoji', 56.026, 21.084, 1.8),
  ('LT', 'Ariogala', 55.262, 23.477, 1.8),
  ('LT', 'Nida', 55.309, 20.997, 1.8),
  ('LT', 'Ramučiai', 54.948, 24.03, 1.8),
  ('LT', 'Šeduva', 55.749, 23.756, 1.8),
  ('LT', 'Akmenė', 56.25, 22.75, 1.8),
  ('LT', 'Nemėžis', 54.636, 25.355, 1.8),
  ('LT', 'Viekšniai', 56.236, 22.517, 1.8),
  ('LT', 'Venta', 56.192, 22.695, 1.8),
  ('LT', 'Baisogala', 55.64, 23.733, 1.7),
  ('LT', 'Juodupė', 56.087, 25.607, 1.7),
  ('EE', 'Tallinn', 59.437, 24.754, 9.3),
  ('EE', 'Tartu', 58.381, 26.725, 5),
  ('EE', 'Narva', 59.377, 28.19, 4),
  ('EE', 'Pärnu', 58.386, 24.497, 3.6),
  ('EE', 'Kohtla-Järve', 59.399, 27.273, 3.4),
  ('EE', 'Viljandi', 58.363, 25.592, 2.8),
  ('EE', 'Maardu', 59.465, 24.982, 2.8),
  ('EE', 'Rakvere', 59.348, 26.358, 2.7),
  ('EE', 'Kuressaare', 58.254, 22.492, 2.6),
  ('EE', 'Sillamäe', 59.397, 27.763, 2.5),
  ('EE', 'Valga', 57.778, 26.047, 2.5),
  ('EE', 'Võru', 57.834, 27.019, 2.5),
  ('EE', 'Keila', 59.304, 24.413, 2.5),
  ('EE', 'Jõhvi', 59.359, 27.421, 2.5),
  ('EE', 'Haapsalu', 58.939, 23.541, 2.4),
  ('EE', 'Paide', 58.888, 25.54, 2.3),
  ('EE', 'Haabneeme', 59.514, 24.822, 2.2),
  ('EE', 'Peetri', 59.395, 24.815, 2.2),
  ('EE', 'Saue', 59.323, 24.55, 2.1),
  ('EE', 'Laagri', 59.351, 24.614, 2.1),
  ('EE', 'Elva', 58.222, 26.421, 2.1),
  ('EE', 'Põlva', 58.06, 27.069, 2.1),
  ('EE', 'Tapa', 59.261, 25.959, 2.1),
  ('EE', 'Rapla', 59.008, 24.794, 2.1),
  ('EE', 'Türi', 58.809, 25.433, 2.1),
  ('EE', 'Jõgeva', 58.747, 26.394, 2.1),
  ('EE', 'Kiviõli', 59.353, 26.971, 2),
  ('EE', 'Saku', 59.304, 24.664, 2),
  ('EE', 'Paldiski', 59.357, 24.053, 2),
  ('EE', 'Põltsamaa', 58.653, 25.971, 2),
  ('EE', 'Tabasalu', 59.426, 24.553, 2),
  ('EE', 'Sindi', 58.401, 24.668, 1.9),
  ('EE', 'Jüri', 59.357, 24.897, 1.9),
  ('EE', 'Kohila', 59.168, 24.758, 1.9),
  ('EE', 'Kunda', 59.499, 26.526, 1.9),
  ('EE', 'Kärdla', 58.998, 22.749, 1.8),
  ('EE', 'Paikuse', 58.379, 24.634, 1.8),
  ('EE', 'Järveküla', 59.38, 24.808, 1.8),
  ('EE', 'Kehra', 59.336, 25.321, 1.8),
  ('EE', 'Viimsi', 59.505, 24.848, 1.8),
  ('EE', 'Tõrva', 58.003, 25.935, 1.8),
  ('EE', 'Narva-Jõesuu', 59.459, 28.041, 1.8),
  ('EE', 'Märjamaa', 58.904, 24.431, 1.8),
  ('EE', 'Loksa', 59.576, 25.721, 1.8),
  ('EE', 'Ülenurme', 58.316, 26.725, 1.8),
  ('EE', 'Tamsalu', 59.159, 26.115, 1.8),
  ('EE', 'Loo', 59.431, 24.949, 1.8),
  ('EE', 'Aruküla', 59.367, 25.076, 1.8),
  ('EE', 'Otepää', 58.058, 26.497, 1.8),
  ('EE', 'Vändra', 58.648, 25.036, 1.8),
  ('EE', 'Räpina', 58.098, 27.464, 1.8),
  ('EE', 'Kadrina', 59.335, 26.145, 1.8);

-- ---------- which town ----------
-- The town for a ride's approximate area, or no row when none is within 80 km:
--   in    the area's middle is within a town's radius. Within several (Mārupe lies inside Rīga's
--         circle), the one whose middle is nearest for its size.
--   near  otherwise the town whose edge is nearest. A town outside Latvia must be at least 10 km
--         nearer than a Latvian one: Kolka is near Talsi, not near Kuressaare across the sea.
-- With chosen, the leader's pick: that town, or no row when it isn't in the list or is too far.
-- src/features/rideOut/startTown.ts has the same rule, with the same distance formula (a sphere),
-- and start_town.test.sql and startTown.test.ts check the same places.
create function private.start_town_at(area extensions.geography, chosen text default null)
returns table (town text, near boolean)
language sql
stable
set search_path = ''
as $$
  with place as (
    select
      extensions.st_y(area::extensions.geometry) as lat,
      extensions.st_x(area::extensions.geometry) as lng
  ),
  away as (
    select
      t.name,
      t.country,
      t.radius_km,
      2 * 6371 * asin(sqrt(least(1,
        power(sin(radians(t.lat - place.lat) / 2), 2)
        + cos(radians(place.lat)) * cos(radians(t.lat))
          * power(sin(radians(t.lng - place.lng) / 2), 2)
      ))) as km
    from private.towns t
    cross join place
  )
  select away.name, away.km > away.radius_km
  from away
  where away.km - away.radius_km <= 80
    and (chosen is null or away.name = chosen)
  order by
    (away.km <= away.radius_km) desc,
    case
      when away.km <= away.radius_km then away.km / away.radius_km
      else away.km - away.radius_km + case when away.country = 'LV' then 0 else 10 end
    end,
    away.name
  limit 1
$$;

revoke all on function private.start_town_at(extensions.geography, text)
  from public, anon, authenticated;

-- ---------- the ride's town ----------
alter table public.ride_outs
  add column start_town text
    check (start_town is null or char_length(start_town) between 1 and 60),
  add column start_town_near boolean,
  add constraint ride_outs_start_town_both check ((start_town is null) = (start_town_near is null));

comment on column public.ride_outs.start_town is
  'The town the ride starts in or near (D73), from private.towns and meeting_area, never from the pin. Whoever can see the ride sees it. Null when no town is within 80 km.';
comment on column public.ride_outs.start_town_near is
  'True: the ride starts near start_town. False: in it. Null without a town.';

-- The approximate area follows the exact point, as before; the town follows the area. While the
-- area stays the same (a new name, or a pin moved a few metres) the town stays too, so it doesn't
-- undo the leader's pick.
create or replace function private.set_ride_meeting_area()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  new_area extensions.geography := private.meeting_area(new.meeting_point);
begin
  update public.ride_outs r
  set (start_town, start_town_near) = (
    select s.town, s.near from private.start_town_at(new_area) s
  )
  where r.id = new.ride_out_id
    and (r.start_town is null or r.meeting_area::text is distinct from new_area::text);

  update public.ride_outs
  set meeting_area = new_area
  where id = new.ride_out_id;
  return null;
end;
$$;

-- The leader's pick, after the meeting point is saved. A town that isn't in the list or is too far
-- away changes nothing: the ride keeps the town worked out for it.
create function private.pick_start_town(ride uuid, chosen text)
returns void
language sql
volatile
set search_path = ''
as $$
  update public.ride_outs r
  set start_town = s.town, start_town_near = s.near
  from public.ride_outs o
  cross join lateral private.start_town_at(o.meeting_area, pick_start_town.chosen) s
  where o.id = pick_start_town.ride
    and r.id = o.id
    and pick_start_town.chosen is not null
$$;

revoke all on function private.pick_start_town(uuid, text) from public, anon, authenticated;

-- The rides that are already there.
update public.ride_outs r
set (start_town, start_town_near) = (
  select s.town, s.near from private.start_town_at(r.meeting_area) s
)
where r.meeting_area is not null;

-- ---------- the leader ----------
drop function public.post_ride_out(text, timestamptz, text, double precision, double precision,
  text, text, integer, boolean, text, text, timestamptz, uuid);

-- Posts a ride-out and its meeting point. Returns the ride's id. As in
-- 20261211100000_ride_out_kinds.sql, with the town the leader picked (null: the one worked out).
create function public.post_ride_out(
  destination_name text,
  departs_at timestamptz,
  meeting_name text,
  meeting_lat double precision,
  meeting_lng double precision,
  visibility text default 'nearby',
  pace text default 'steady',
  max_riders integer default 6,
  learners_welcome boolean default false,
  note text default null,
  kind text default 'short',
  returns_at timestamptz default null,
  bike_id uuid default null,
  start_town text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  new_destination text := private.ride_text(post_ride_out.destination_name, 'destination', 80);
  place_name text := private.ride_text(post_ride_out.meeting_name, 'meeting_name', 80);
  place extensions.geography := private.ride_meeting_point(post_ride_out.meeting_lat, post_ride_out.meeting_lng);
  clean_note text := private.ride_note(post_ride_out.note);
  ride_bike uuid;
  new_ride uuid;
begin
  perform private.check_ride_times(post_ride_out.kind, post_ride_out.departs_at, post_ride_out.returns_at);
  perform private.check_ride_choices(post_ride_out.visibility, post_ride_out.pace, post_ride_out.max_riders);
  ride_bike := private.ride_bike(me, post_ride_out.bike_id);

  -- One post at a time per leader, so two at the same moment can't both pass the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride-out-post:' || me::text, 0));

  -- Short and long rides both count (D18).
  if (
    select count(*) from public.ride_outs r
    where r.leader_id = me and r.status = 'open' and r.departs_at > now()
  ) >= 3 then
    raise exception 'ride_out.too_many_upcoming' using errcode = '22023';
  end if;

  insert into public.ride_outs (
    leader_id, destination_name, departs_at, visibility, pace, max_riders, learners_welcome, note,
    kind, returns_at, leader_bike_id
  )
  values (
    me,
    new_destination,
    post_ride_out.departs_at,
    post_ride_out.visibility,
    post_ride_out.pace,
    post_ride_out.max_riders,
    coalesce(post_ride_out.learners_welcome, false),
    clean_note,
    post_ride_out.kind,
    post_ride_out.returns_at,
    ride_bike
  )
  returning public.ride_outs.id into new_ride;

  insert into public.ride_meeting_points (ride_out_id, meeting_name, meeting_point)
  values (new_ride, place_name, place);
  perform private.pick_start_town(new_ride, post_ride_out.start_town);

  return new_ride;
end;
$$;

revoke all on function public.post_ride_out(text, timestamptz, text, double precision,
  double precision, text, text, integer, boolean, text, text, timestamptz, uuid, text) from public, anon;
grant execute on function public.post_ride_out(text, timestamptz, text, double precision,
  double precision, text, text, integer, boolean, text, text, timestamptz, uuid, text) to authenticated;

drop function public.move_meeting_point(uuid, text, double precision, double precision);

-- Moves the meeting point, until 12 h after departure (decision: "Move meeting point"). Moving
-- the point is a plan change; renaming it alone, or picking another town, is not. As in
-- 20261204220000_ride_out_writes.sql, with the town the leader picked (null: it follows the pin).
create function public.move_meeting_point(
  ride_id uuid,
  meeting_name text,
  meeting_lat double precision,
  meeting_lng double precision,
  start_town text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  ride public.ride_outs%rowtype;
  place_name text;
  place extensions.geography;
  old_place extensions.geography;
begin
  select * into ride from public.ride_outs r
  where r.id = move_meeting_point.ride_id and r.leader_id = me
  for update;
  if not found then
    raise exception 'ride_out.not_found' using errcode = 'P0002';
  end if;
  if ride.status <> 'open' or ride.departs_at <= now() - interval '12 hours' then
    raise exception 'ride_out.closed' using errcode = '55000';
  end if;

  place_name := private.ride_text(move_meeting_point.meeting_name, 'meeting_name', 80);
  place := private.ride_meeting_point(move_meeting_point.meeting_lat, move_meeting_point.meeting_lng);

  select mp.meeting_point into old_place
  from public.ride_meeting_points mp where mp.ride_out_id = ride.id;

  insert into public.ride_meeting_points as mp (ride_out_id, meeting_name, meeting_point)
  values (ride.id, place_name, place)
  on conflict on constraint ride_meeting_points_pkey do update
    set meeting_name = excluded.meeting_name, meeting_point = excluded.meeting_point;
  perform private.pick_start_town(ride.id, move_meeting_point.start_town);

  if old_place is null
     or not extensions.st_equals(old_place::extensions.geometry, place::extensions.geometry) then
    perform private.mark_plan_changed(ride.id);
  end if;
end;
$$;

revoke all on function public.move_meeting_point(uuid, text, double precision, double precision, text)
  from public, anon;
grant execute on function public.move_meeting_point(uuid, text, double precision, double precision, text)
  to authenticated;

-- ---------- the cards ----------
alter type public.ride_out_card
  add attribute start_town text,
  add attribute start_town_near boolean;

-- As in 20261211120000_ride_out_feed.sql, with the town.
create or replace function private.ride_out_cards(ride_ids uuid[], lat double precision, lng double precision)
returns setof public.ride_out_card
language sql
stable
set search_path = ''
as $$
  select
    r.id,
    r.leader_id,
    p.display_name,
    p.avatar_path,
    case
      when p.id is not null and private.can_see_bikes(r.leader_id)
        then private.bike_label(r.leader_id, r.leader_bike_id)
    end,
    exists (
      select 1 from public.kin_links k
      where k.status = 'accepted'
        and (
          (k.requester_id = r.leader_id and k.addressee_id = (select auth.uid()))
          or (k.addressee_id = r.leader_id and k.requester_id = (select auth.uid()))
        )
    ),
    r.destination_name,
    r.departs_at,
    r.pace,
    r.max_riders,
    private.ride_joined_count(r.id) + 1,
    r.learners_welcome,
    r.note,
    r.visibility,
    r.status,
    r.cancelled_at,
    r.plan_changed_at,
    extensions.st_y(r.meeting_area::extensions.geometry),
    extensions.st_x(r.meeting_area::extensions.geometry),
    round(extensions.st_distance(r.meeting_area, private.reader_point(lat, lng)) / 1000)::integer,
    case when r.leader_id = (select auth.uid()) then 'leader' else m.status end,
    m.plan_confirmed_at,
    mp.meeting_name,
    extensions.st_y(mp.meeting_point::extensions.geometry),
    extensions.st_x(mp.meeting_point::extensions.geometry),
    r.kind,
    r.returns_at,
    r.start_town,
    r.start_town_near
  from public.ride_outs r
  left join public.profiles p on p.id = r.leader_id
  left join public.ride_meeting_points mp on mp.ride_out_id = r.id
  left join public.ride_members m on m.ride_out_id = r.id and m.user_id = (select auth.uid())
  where r.id = any (ride_ids)
$$;

-- ---------- the link preview ----------
-- As in 20261211120000_ride_out_feed.sql, with the town.
drop function public.public_ride_out(uuid);

create function public.public_ride_out(ride_id uuid)
returns table (
  id uuid,
  leader_first_name text,
  destination_name text,
  departs_at timestamptz,
  pace text,
  max_riders smallint,
  rider_count integer,
  learners_welcome boolean,
  note text,
  area_lat double precision,
  area_lng double precision,
  kind text,
  returns_at timestamptz,
  start_town text,
  start_town_near boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    case
      when p.findable_by = 'everyone' then nullif(split_part(p.display_name, ' ', 1), '')
    end,
    r.destination_name,
    r.departs_at,
    r.pace,
    r.max_riders,
    (
      select count(*)::integer from public.ride_members m
      where m.ride_out_id = r.id and m.status = 'joined'
    ) + 1,
    r.learners_welcome,
    r.note,
    extensions.st_y(r.meeting_area::extensions.geometry),
    extensions.st_x(r.meeting_area::extensions.geometry),
    r.kind,
    r.returns_at,
    r.start_town,
    r.start_town_near
  from public.ride_outs r
  join public.profiles p on p.id = r.leader_id
  where r.id = public_ride_out.ride_id
    and r.visibility = 'everyone'
    and r.status = 'open'
    and r.departs_at > now() - interval '30 minutes'
    and r.meeting_area is not null
$$;

revoke all on function public.public_ride_out(uuid) from public;
grant execute on function public.public_ride_out(uuid) to anon, authenticated;
