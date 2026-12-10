-- Contract step for profiles.bike_model and profiles.fuel_range_km (M4 task 4, RK-026, D15).
-- Since M4 task 3 (version 0.4.0, on main since 9 Dec 2026) the app reads and writes neither:
-- bikes replaced the motorcycle text (*_bikes.sql made each text its rider's first bike) and the
-- fuel range went with RK-026. The trigger that carried a changed text over to the bike made from
-- it goes too. my_profile() returns the row type, so it follows; dropping a column also drops its
-- column grants and its check constraint. The read functions keep their bike_model output
-- column: it is the bike label from private.bike_label(), not this column.

drop trigger profiles_sync_bike_model on public.profiles;
drop function private.sync_bike_model();

alter table public.profiles
  drop column bike_model,
  drop column fuel_range_km;
