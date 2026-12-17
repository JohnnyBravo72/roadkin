-- M5.6: nightly cleanup of old ride-outs (decision M, changed 17 Dec 2026). docs/ARCHITECTURE.md §6.
--
-- A ride-out is kept 30 days after it left, or after it was cancelled if that came first. Then a
-- pg_cron job deletes it, and its riders and its meeting point go with it (on delete cascade).
--
-- Never while riders can still see it, so never before 12 hours after the planned departure: a ride
-- can be posted 60 days ahead and cancelled early, and a rider who joined must still find that it
-- was cancelled, also on a new phone.
--
-- Nobody is told: the triggers of *_ride_outs_live.sql only signal while riders see a ride.
--
-- This migration deletes nothing itself. The first run is the next night.

-- Returns how many ride-outs it deleted. Writes no ids anywhere.
create function private.delete_old_ride_outs()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.ride_outs r
  where r.departs_at <= now() - interval '12 hours'
    -- least() skips a null: an open ride counts from its departure alone.
    and least(r.departs_at, r.cancelled_at) <= now() - interval '30 days';

  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

comment on function private.delete_old_ride_outs() is
  'Deletes ride-outs, with their riders and meeting point, 30 days after departure or cancellation, never before 12 hours after the planned departure. Run nightly by pg_cron (job delete-old-ride-outs).';

-- Only the database owner (and so the cron job) may run it.
revoke all on function private.delete_old_ride_outs()
  from public, anon, authenticated, service_role;

-- Every night at 03:37 UTC. A job of the same name is replaced, so running this again changes nothing.
select cron.schedule(
  'delete-old-ride-outs',
  '37 3 * * *',
  'select private.delete_old_ride_outs()'
);
