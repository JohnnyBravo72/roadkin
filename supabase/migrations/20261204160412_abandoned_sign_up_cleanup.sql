-- M1.7: nightly cleanup of abandoned sign-ups (RK-154). docs/ARCHITECTURE.md §6.
--
-- Someone who signs up with email and never types the code leaves an account that can't be
-- used: it was never confirmed and never signed in. Seven days after their latest sign-up, a
-- pg_cron job (built into Supabase, no extra service) deletes it; the empty profile goes with it
-- (on delete cascade), and so do its identities and one-time codes. Signing up again later starts
-- a new account.
--
-- Never deleted, however old:
--   - a confirmed account (email or phone), or anyone who has ever signed in;
--   - an account with any sign-in other than email (Google, and any provider added later);
--   - an invited, company-login (SSO) or anonymous account;
--   - an account that owns a Storage file (deleting it here would leave the stored bytes behind;
--     an unconfirmed account can't upload, so this should never happen).
--
-- The 7 days count from the latest sign-up: signing up again with the same address reuses the
-- account (RK-154) and sends a new code, so it restarts the clock. The created date alone would
-- let the job delete an account while its owner is typing a fresh code.

-- ---------- pg_cron ----------
-- Supabase loads pg_cron at start-up for the postgres database; this only switches it on.
-- Jobs run as the role that scheduled them: postgres, the owner of the function below.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- ---------- the cleanup ----------
-- Returns how many accounts it deleted. Writes no ids or addresses anywhere: pg_cron's run
-- history keeps only the command and its status.
create function private.delete_abandoned_sign_ups()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from auth.users u
  where u.email_confirmed_at is null
    and u.phone_confirmed_at is null
    and u.last_sign_in_at is null
    and u.invited_at is null
    and not u.is_sso_user
    and not u.is_anonymous
    -- greatest() skips a null; with no dates at all the account stays.
    and greatest(u.created_at, u.confirmation_sent_at) < now() - interval '7 days'
    -- Signed up with email, and with nothing else.
    and exists (
      select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email'
    )
    and not exists (
      select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'email'
    )
    -- No Storage file in their folder or stored by them (the list account deletion uses).
    and not exists (select 1 from public.rider_storage_objects(u.id));

  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

comment on function private.delete_abandoned_sign_ups() is
  'Deletes email sign-ups never confirmed and never signed in, 7 days after the latest sign-up. Run nightly by pg_cron (job delete-abandoned-sign-ups).';

-- Only the database owner (and so the cron job) may run it.
revoke all on function private.delete_abandoned_sign_ups()
  from public, anon, authenticated, service_role;

-- ---------- the nightly jobs (UTC) ----------
-- cron.schedule replaces a job of the same name, so running this again changes nothing.
select cron.schedule(
  'delete-abandoned-sign-ups',
  '17 3 * * *',
  'select private.delete_abandoned_sign_ups()'
);

-- pg_cron keeps a row for every run, forever; keep 30 days of them.
select cron.schedule(
  'trim-cron-history',
  '47 3 * * *',
  $$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '30 days'$$
);
